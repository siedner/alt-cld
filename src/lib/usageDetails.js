const CORE_USAGE_KEYS = new Set([
  'plan',
  'last_updated',
  'date_requested',
  'transformations',
  'objects',
  'bandwidth',
  'storage',
  'impressions',
  'seconds_delivered',
  'credits',
  'resources',
  'derived_resources',
  'requests',
  'media_limits',
]);

const KNOWN_LABELS = {
  transformation: 'Standard transformations',
  background_removal: 'Background removal',
  sd_video_second: 'SD video seconds',
  hd_video_second: 'HD video seconds',
  audio_second: 'Audio seconds',
  extra_avif_mp_encoding: 'AVIF MP encoding',
  extra_mp_encoding: 'Extra MP encoding',
  generative_remove: 'Generative remove',
  generative_replace: 'Generative replace',
  generative_fill: 'Generative fill',
  generative_restore: 'Generative restore',
  generative_recolor: 'Generative recolor',
  generative_background_replace: 'Gen background replace',
  upscale: 'AI upscale',
  image_generation: 'Image generation',
  adv_face: 'Advanced facial attributes',
  imagga_tagging: 'Imagga auto-tagging',
  google_tagging: 'Google auto-tagging',
  google_video_moderation: 'Google video moderation',
  object_detection: 'Object detection',
  aws_rek_tagging: 'AWS Rekognition tagging',
  aws_rek_face: 'AWS Rekognition celebrity',
  remove_the_background: 'Remove background add-on',
  url2png: 'URL2PNG screenshots',
};

export function formatUsageKeyLabel(key) {
  if (!key) return '';
  if (KNOWN_LABELS[key]) return KNOWN_LABELS[key];
  return String(key)
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
    .replace(/\bAi\b/g, 'AI');
}

export function extractTransformationBreakdown(usage) {
  const breakdown = usage?.transformations?.breakdown;
  if (!breakdown || typeof breakdown !== 'object') return [];
  return Object.entries(breakdown)
    .map(([key, value]) => ({
      key,
      label: formatUsageKeyLabel(key),
      count: Number(value) || 0,
    }))
    .filter((item) => item.count > 0)
    .sort((a, b) => b.count - a.count);
}

export function extractAddons(usage) {
  if (!usage || typeof usage !== 'object') return [];
  const items = [];
  for (const [key, value] of Object.entries(usage)) {
    if (CORE_USAGE_KEYS.has(key)) continue;
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
    const hasUsage = Number.isFinite(value.usage);
    const hasLimit = Number.isFinite(value.limit);
    if (!hasUsage && !hasLimit) continue;
    const used = hasUsage ? value.usage : null;
    const limit = hasLimit ? value.limit : null;
    const usedPercent = Number.isFinite(value.used_percent)
      ? value.used_percent
      : (used !== null && limit > 0 ? (used / limit) * 100 : null);
    items.push({
      key,
      label: formatUsageKeyLabel(key),
      usage: used,
      limit,
      usedPercent,
    });
  }
  return items.sort((a, b) => {
    const aActive = (a.usage || 0) > 0 ? 1 : 0;
    const bActive = (b.usage || 0) > 0 ? 1 : 0;
    if (aActive !== bActive) return bActive - aActive;
    return a.label.localeCompare(b.label);
  });
}

export function formatMegapixels(px) {
  if (!Number.isFinite(px) || px <= 0) return '—';
  const mp = px / 1_000_000;
  return `${Number.isInteger(mp) ? mp : mp.toFixed(1)} MP`;
}

export function formatDurationSeconds(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '—';
  const total = Math.round(seconds);
  if (total < 60) return `${total}s`;
  const hours = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hours > 0) return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
}

function clampTinyJitter(value, epsilon = 0.02) {
  if (!Number.isFinite(value)) return null;
  if (value < 0 && value >= -epsilon) return 0;
  return value;
}

export function summarizeHistory(days, liveUsage) {
  const valid = (days || []).filter((d) => d && !d.error);
  const failedCount = (days || []).length - valid.length;
  let transformations = 0;
  let transformationsCredits = 0;
  let bandwidthBytes = 0;
  let bandwidthCredits = 0;
  let impressions = 0;
  let requests = 0;
  let secondsDelivered = 0;
  let activeDays = 0;
  let peakDay = null;
  const breakdownTotals = {};

  for (const day of valid) {
    transformations += day.transformations || 0;
    transformationsCredits += day.transformations_credits || 0;
    bandwidthBytes += day.bandwidth_bytes || 0;
    bandwidthCredits += day.bandwidth_credits || 0;
    impressions += day.impressions || 0;
    requests += day.requests || 0;
    secondsDelivered += day.seconds_delivered || 0;
    if ((day.transformations || 0) > 0 || (day.bandwidth_bytes || 0) > 0 || (day.impressions || 0) > 0) {
      activeDays += 1;
    }
    const dayActivityCredits = (day.transformations_credits || 0) + (day.bandwidth_credits || 0);
    if (!peakDay || dayActivityCredits > peakDay.activityCredits) {
      peakDay = { ...day, activityCredits: dayActivityCredits };
    }
    for (const [k, v] of Object.entries(day.breakdown || {})) {
      breakdownTotals[k] = (breakdownTotals[k] || 0) + (Number(v) || 0);
    }
  }

  const latest = valid.length ? valid[valid.length - 1] : null;
  const storageBytes = latest?.storage_bytes ?? 0;
  const storageCredits = latest?.storage_credits ?? 0;
  const objects = latest?.objects ?? 0;
  const completedCredits = transformationsCredits + bandwidthCredits + storageCredits;

  let todayDelta = null;
  if (liveUsage && valid.length >= 28 && failedCount === 0) {
    const liveCredits = Number(liveUsage?.credits?.usage);
    const liveTx = Number(liveUsage?.transformations?.usage);
    const liveBw = Number(liveUsage?.bandwidth?.usage);
    const liveImp = Number(liveUsage?.impressions?.usage);
    const liveReq = Number(liveUsage?.requests);
    const liveObj = Number(liveUsage?.objects?.usage);
    const liveSt = Number(liveUsage?.storage?.usage);

    todayDelta = {
      credits: clampTinyJitter(liveCredits - completedCredits, 0.05),
      transformations: clampTinyJitter(liveTx - transformations, 5),
      bandwidthBytes: clampTinyJitter(liveBw - bandwidthBytes, 1024),
      impressions: clampTinyJitter(liveImp - impressions, 1),
      requests: clampTinyJitter(liveReq - requests, 1),
      objects: Number.isFinite(liveObj) ? liveObj - objects : null,
      storageBytes: Number.isFinite(liveSt) ? liveSt - storageBytes : null,
    };
  }

  return {
    validCount: valid.length,
    failedCount,
    activeDays,
    latestDate: latest?.date || null,
    peakDay: peakDay && peakDay.activityCredits > 0 ? peakDay : null,
    completed: {
      credits: completedCredits,
      transformations,
      transformationsCredits,
      bandwidthBytes,
      bandwidthCredits,
      storageBytes,
      storageCredits,
      impressions,
      requests,
      secondsDelivered,
      objects,
      breakdownTotals,
    },
    todayDelta,
  };
}
