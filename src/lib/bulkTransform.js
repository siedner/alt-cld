export const PREVIEW_MAX_EDGE = 600;
export const COMPOSE_PREVIEW_SUFFIX = `w_${PREVIEW_MAX_EDGE},c_limit,q_auto`;
export const REVIEW_PREVIEW_SUFFIX = `w_${PREVIEW_MAX_EDGE},c_limit`;
export const CONFIRM_PHRASE = 'OVERWRITE';

export const OUTPUT_FORMAT_OPTIONS = [
  { value: 'original', label: 'Keep original', desc: 'Preserve each asset format (or an explicit f_ in the chain)' },
  { value: 'webp', label: 'WebP', desc: 'Store every overwritten image as WebP' },
  { value: 'png', label: 'PNG', desc: 'Store every overwritten image as PNG' },
];

export function splitTopLevel(input, separator) {
  const str = input || '';
  const parts = [];
  let start = 0;
  let depth = 0;
  for (let i = 0; i < str.length; i += 1) {
    const ch = str[i];
    if (ch === '(') depth += 1;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (depth === 0 && ch === separator) {
      parts.push(str.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(str.slice(start));
  return parts;
}

function isFormatToken(token) {
  return /^f_[^,/\s]+$/i.test(token);
}

function formatValue(token) {
  return token.slice(2).split(':')[0].toLowerCase();
}

export function planStoredTransform(transform, outputFormat = 'original') {
  const raw = (transform || '').trim();
  const resolvedFormat = outputFormat === 'webp' || outputFormat === 'png' ? outputFormat : 'original';

  let hasAutoFormat = false;
  let hasBgRemoval = false;
  const explicitFormats = [];

  const components = raw ? splitTopLevel(raw, '/') : [];
  const keptComponents = [];

  for (const component of components) {
    const tokens = splitTopLevel(component, ',').map((t) => t.trim()).filter(Boolean);
    const keptTokens = [];
    for (const token of tokens) {
      if (/^e_(?:background_removal|make_transparent)(?::|$)/i.test(token)) {
        hasBgRemoval = true;
      }
      if (isFormatToken(token)) {
        const value = formatValue(token);
        if (value === 'auto') {
          hasAutoFormat = true;
          continue; // f_auto is delivery-time only; never bake it into a stored write.
        }
        explicitFormats.push(value);
        if (resolvedFormat !== 'original') {
          continue; // Explicit target outputFormat overrides embedded f_ tokens.
        }
      }
      keptTokens.push(token);
    }
    if (keptTokens.length) keptComponents.push(keptTokens.join(','));
  }

  let storedTransform = keptComponents.join('/');
  if (!storedTransform && resolvedFormat !== 'original' && raw) {
    storedTransform = `f_${resolvedFormat}`;
  }

  const canApply = storedTransform.length > 0;
  let noopReason = null;
  if (!canApply) {
    noopReason = hasAutoFormat
      ? 'f_auto only applies to delivery URLs. Add another transformation or pick WebP or PNG to overwrite stored files.'
      : 'Enter a transformation before overwriting assets.';
  }

  let effectiveDisplayChain = '';
  if (canApply) {
    if (resolvedFormat === 'original') {
      effectiveDisplayChain = storedTransform;
    } else if (new RegExp(`(?:^|[/,])f_${resolvedFormat}$`, 'i').test(storedTransform)) {
      effectiveDisplayChain = storedTransform;
    } else {
      effectiveDisplayChain = `${storedTransform}/f_${resolvedFormat}`;
    }
  }

  return {
    outputFormat: resolvedFormat,
    hasAutoFormat,
    strippedAutoFormat: hasAutoFormat,
    hasBgRemoval,
    explicitFormats,
    lastExplicitFormat: explicitFormats.length ? explicitFormats[explicitFormats.length - 1] : null,
    storedTransform,
    effectiveDisplayChain,
    reviewPreviewChain: effectiveDisplayChain
      ? `${effectiveDisplayChain}/${REVIEW_PREVIEW_SUFFIX}`
      : REVIEW_PREVIEW_SUFFIX,
    canApply,
    noopReason,
  };
}

export function defaultOutputFormat(transform) {
  const plan = planStoredTransform(transform, 'original');
  if (plan.lastExplicitFormat === 'webp' || plan.lastExplicitFormat === 'png') {
    return plan.lastExplicitFormat;
  }
  return 'original';
}

export function normalizeFormat(fmt) {
  const value = (fmt || '').trim().toLowerCase();
  return value === 'jpeg' ? 'jpg' : value || null;
}

export function targetFormatForAsset(asset, plan, outputFormat) {
  if (outputFormat === 'webp' || outputFormat === 'png') return outputFormat;
  if (plan?.lastExplicitFormat) return normalizeFormat(plan.lastExplicitFormat);
  return normalizeFormat(asset?.format);
}

export function isOverwriteEligible(asset) {
  return !asset?.type || asset.type === 'upload';
}

export function isPreviewCapped(dims) {
  return Boolean(dims?.w && dims.w >= PREVIEW_MAX_EDGE);
}

export function formatSizeDelta(beforeBytes, afterBytes) {
  if (!Number.isFinite(beforeBytes) || !Number.isFinite(afterBytes) || beforeBytes <= 0) return null;
  const diff = afterBytes - beforeBytes;
  const pct = Math.round((diff / beforeBytes) * 100);
  const sign = pct > 0 ? '+' : '';
  return { diff, pct, label: `${sign}${pct}%` };
}
