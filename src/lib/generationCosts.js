// Pure helpers for aggregating and looking up real observed credit costs
// from generation_history records (limits.addons_quota[].used_by_request).
// Never fabricates or guesses costs for unmeasured models.

const KNOWN_RESOLUTIONS = new Set(['0.5K', '1K', '2K', '4K']);

export function normalizeModelBaseId(modelId) {
  if (typeof modelId !== 'string') return null;
  const trimmed = modelId.trim();
  if (!trimmed) return null;
  return trimmed.endsWith('-edit') ? trimmed.slice(0, -5) : trimmed;
}

export function resolutionBucket({ sizeMode, resolution, width, height } = {}) {
  if (sizeMode !== 'pixels' && typeof resolution === 'string' && KNOWN_RESOLUTIONS.has(resolution)) {
    return resolution;
  }
  const w = Number(width);
  const h = Number(height);
  if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
    const equiv = Math.sqrt(w * h);
    if (equiv <= 640) return '0.5K';
    if (equiv <= 1450) return '1K';
    if (equiv <= 2800) return '2K';
    return '4K';
  }
  if (typeof resolution === 'string' && KNOWN_RESOLUTIONS.has(resolution)) {
    return resolution;
  }
  return null;
}

export function formatCreditNumber(value) {
  if (!Number.isFinite(value)) return '—';
  if (Number.isInteger(value)) return String(value);
  return Number(value.toFixed(2)).toString();
}

function parseTimestamp(value) {
  if (!value) return 0;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : 0;
}

function addSampleToBucket(map, key, sample, resBucket) {
  if (!key) return;
  const cost = Number(sample.credits_used);
  if (!Number.isFinite(cost) || cost <= 0) return;
  const ts = parseTimestamp(sample.created_date);
  const existing = map.get(key);
  if (!existing) {
    map.set(key, {
      min: cost,
      max: cost,
      last: cost,
      lastTime: ts,
      count: 1,
      lastResolution: resBucket || null,
      lastModelId: sample.model_id || null,
      resolutions: new Set(resBucket ? [resBucket] : []),
    });
    return;
  }
  existing.min = Math.min(existing.min, cost);
  existing.max = Math.max(existing.max, cost);
  existing.count += 1;
  if (resBucket) existing.resolutions.add(resBucket);
  if (ts > existing.lastTime) {
    existing.last = cost;
    existing.lastTime = ts;
    existing.lastResolution = resBucket || existing.lastResolution;
    existing.lastModelId = sample.model_id || existing.lastModelId;
  }
}

export function summarizeCostSamples(samples = []) {
  const byModelRes = new Map();
  const byModelAny = new Map();
  const byBaseRes = new Map();
  const byBaseAny = new Map();
  const byAutoFastModeRes = new Map();
  const byAutoModeRes = new Map();
  const byAutoModeAny = new Map();
  const byAutoAny = new Map();

  for (const sample of Array.isArray(samples) ? samples : []) {
    const cost = Number(sample?.credits_used);
    if (!Number.isFinite(cost) || cost <= 0) continue;

    const res = resolutionBucket({
      sizeMode: sample.size_mode,
      resolution: sample.resolution,
      width: sample.width,
      height: sample.height,
    });
    const mode = sample.is_edit ? 'edit' : 't2i';
    const rawModelId = typeof sample.model_id === 'string' && sample.model_id.trim()
      ? sample.model_id.trim()
      : null;

    if (rawModelId) {
      const baseId = normalizeModelBaseId(rawModelId);
      const effectiveModelId = sample.is_edit && !rawModelId.endsWith('-edit')
        ? `${rawModelId}-edit`
        : rawModelId;
      if (res) {
        addSampleToBucket(byModelRes, `${effectiveModelId}|${res}`, sample, res);
        if (effectiveModelId !== rawModelId) {
          addSampleToBucket(byModelRes, `${rawModelId}|${res}`, sample, res);
        }
        if (baseId) addSampleToBucket(byBaseRes, `${baseId}|${res}`, sample, res);
      }
      addSampleToBucket(byModelAny, effectiveModelId, sample, res);
      if (effectiveModelId !== rawModelId) {
        addSampleToBucket(byModelAny, rawModelId, sample, res);
      }
      if (baseId) addSampleToBucket(byBaseAny, baseId, sample, res);
    }

    const choice = typeof sample.choice === 'string' ? sample.choice.trim() : '';
    if (choice.startsWith('auto:')) {
      const fastTag = sample.auto_fast ? 'fast' : 'std';
      if (res) {
        addSampleToBucket(byAutoFastModeRes, `${choice}|${fastTag}|${mode}|${res}`, sample, res);
        addSampleToBucket(byAutoModeRes, `${choice}|${mode}|${res}`, sample, res);
      }
      addSampleToBucket(byAutoModeAny, `${choice}|${mode}`, sample, res);
      addSampleToBucket(byAutoAny, choice, sample, res);
    }
  }

  return {
    byModelRes,
    byModelAny,
    byBaseRes,
    byBaseAny,
    byAutoFastModeRes,
    byAutoModeRes,
    byAutoModeAny,
    byAutoAny,
  };
}

export function formatCostBadge(estimate) {
  if (!estimate) return null;
  const prefix = estimate.exact ? '' : '~';
  if (estimate.min === estimate.max) {
    return `${prefix}${formatCreditNumber(estimate.last)} cr`;
  }
  return `${prefix}${formatCreditNumber(estimate.min)}–${formatCreditNumber(estimate.max)} cr`;
}

function pluralize(count, singular, plural = `${singular}s`) {
  return `${count} ${count === 1 ? singular : plural}`;
}

function buildEstimate(stat, { exact, basis, targetResolution, isEdit, sizeMode }) {
  if (!stat) return null;
  const isPixels = sizeMode === 'pixels';
  const effectiveExact = exact && !isPixels;
  const rangeText = stat.min === stat.max
    ? `${formatCreditNumber(stat.last)} gen ${stat.last === 1 ? 'credit' : 'credits'}`
    : `${formatCreditNumber(stat.min)}–${formatCreditNumber(stat.max)} gen credits (last: ${formatCreditNumber(stat.last)})`;
  const runsText = pluralize(stat.count, 'run');
  const matchedResolution = stat.lastResolution || (stat.resolutions.size === 1 ? [...stat.resolutions][0] : null);

  let detail = '';
  if (basis === 'exact') {
    if (isPixels) {
      detail = matchedResolution
        ? `Estimated from ${matchedResolution} observations (${runsText}) — exact pixel dimensions may vary`
        : `Observed across ${runsText} — exact pixel dimensions may vary`;
    } else {
      detail = targetResolution
        ? `at ${targetResolution} (${runsText})`
        : `(${runsText})`;
    }
  } else if (basis === 'other_speed') {
    detail = targetResolution
      ? `at ${targetResolution} (${runsText}; speed toggle not separately measured)`
      : `(${runsText}; speed toggle not separately measured)`;
  } else if (basis === 'other_resolution') {
    const fromRes = matchedResolution ? `at ${matchedResolution} ` : '';
    const missingRes = targetResolution ? ` — ${targetResolution} not measured yet` : '';
    detail = `${fromRes}(${runsText})${missingRes}`;
  } else if (basis === 'other_mode') {
    const otherLabel = isEdit ? 'text-to-image' : 'image-to-image';
    const currentLabel = isEdit ? 'image-to-image' : 'text-to-image';
    const atRes = targetResolution ? ` at ${targetResolution}` : '';
    detail = `in ${otherLabel}${atRes} (${runsText}) — ${currentLabel} not measured yet`;
  } else {
    const otherLabel = isEdit ? 'text-to-image' : 'image-to-image';
    const fromRes = matchedResolution ? ` at ${matchedResolution}` : '';
    detail = `in ${otherLabel}${fromRes} (${runsText})`;
  }

  const estimate = {
    min: stat.min,
    max: stat.max,
    last: stat.last,
    count: stat.count,
    exact: effectiveExact,
    basis,
    matchedResolution,
    lastModelId: stat.lastModelId || null,
    tooltip: `Observed ${rangeText} ${detail}`.trim(),
  };
  estimate.shortLabel = formatCostBadge(estimate);
  return estimate;
}

export function lookupObservedCost(
  index,
  {
    choiceInfo,
    autoFast = false,
    isEdit = false,
    sizeMode = 'ratio',
    resolution = '1K',
    width,
    height,
    exactResolutionOnly = false,
  } = {},
) {
  if (!index || !choiceInfo) return null;
  const targetRes = resolutionBucket({ sizeMode, resolution, width, height });
  const mode = isEdit ? 'edit' : 't2i';

  if (choiceInfo.kind === 'auto') {
    const fastTag = autoFast ? 'fast' : 'std';
    if (targetRes) {
      const exactAuto = index.byAutoFastModeRes.get(`${choiceInfo.key}|${fastTag}|${mode}|${targetRes}`);
      if (exactAuto) {
        return buildEstimate(exactAuto, { exact: true, basis: 'exact', targetResolution: targetRes, isEdit, sizeMode });
      }
      const sameResAuto = index.byAutoModeRes.get(`${choiceInfo.key}|${mode}|${targetRes}`);
      if (sameResAuto) {
        return buildEstimate(sameResAuto, { exact: false, basis: 'other_speed', targetResolution: targetRes, isEdit, sizeMode });
      }
    }
    if (exactResolutionOnly) return null;
    const anyResAuto = index.byAutoModeAny.get(`${choiceInfo.key}|${mode}`);
    if (anyResAuto) {
      return buildEstimate(anyResAuto, { exact: false, basis: 'other_resolution', targetResolution: targetRes, isEdit, sizeMode });
    }
    const anyModeAuto = index.byAutoAny.get(choiceInfo.key);
    if (anyModeAuto) {
      return buildEstimate(anyModeAuto, { exact: false, basis: 'other_mode', targetResolution: targetRes, isEdit, sizeMode });
    }
    return null;
  }

  const resolvedId = choiceInfo.resolvedId || choiceInfo.id;
  const baseId = normalizeModelBaseId(choiceInfo.id || resolvedId);

  if (resolvedId && targetRes) {
    const exact = index.byModelRes.get(`${resolvedId}|${targetRes}`);
    if (exact) {
      return buildEstimate(exact, { exact: true, basis: 'exact', targetResolution: targetRes, isEdit, sizeMode });
    }
  }
  if (exactResolutionOnly) {
    // Allow cross-mode exact resolution ONLY? Better: keep exactResolutionOnly strictly
    // matched to the current mode+resolution so resolution buttons stay crisp.
    return null;
  }
  if (resolvedId) {
    const anyRes = index.byModelAny.get(resolvedId);
    if (anyRes) {
      return buildEstimate(anyRes, { exact: false, basis: 'other_resolution', targetResolution: targetRes, isEdit, sizeMode });
    }
  }
  if (baseId && targetRes) {
    const otherModeSameRes = index.byBaseRes.get(`${baseId}|${targetRes}`);
    if (otherModeSameRes) {
      return buildEstimate(otherModeSameRes, { exact: false, basis: 'other_mode', targetResolution: targetRes, isEdit, sizeMode });
    }
  }
  if (baseId) {
    const otherModeAnyRes = index.byBaseAny.get(baseId);
    if (otherModeAnyRes) {
      return buildEstimate(otherModeAnyRes, { exact: false, basis: 'other_mode_and_resolution', targetResolution: targetRes, isEdit, sizeMode });
    }
  }
  return null;
}

export function buildCostSampleFromRun({
  modelId,
  choice,
  autoFast = false,
  sizeMode = 'ratio',
  resolution = '1K',
  width = null,
  height = null,
  isEdit = false,
  creditsUsed,
  createdDate = new Date().toISOString(),
}) {
  const cost = Number(creditsUsed);
  if (!Number.isFinite(cost) || cost <= 0) return null;
  return {
    model_id: modelId || null,
    choice: choice || null,
    auto_fast: Boolean(autoFast),
    size_mode: sizeMode === 'pixels' ? 'pixels' : 'ratio',
    resolution: resolution || null,
    width: Number.isFinite(Number(width)) && Number(width) > 0 ? Number(width) : null,
    height: Number.isFinite(Number(height)) && Number(height) > 0 ? Number(height) : null,
    is_edit: Boolean(isEdit),
    credits_used: cost,
    created_date: createdDate,
  };
}
