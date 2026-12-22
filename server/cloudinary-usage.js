const usageCache = new Map();
const LIVE_TTL_MS = 5 * 60 * 1000;
const YESTERDAY_TTL_MS = 60 * 60 * 1000;
const ARCHIVE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 1500;

const AUDIO_FORMATS = new Set(['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac']);

function pruneExpired(now) {
  for (const [key, entry] of usageCache) {
    if (entry.expires <= now) usageCache.delete(key);
  }
  while (usageCache.size >= MAX_ENTRIES) {
    const oldestKey = usageCache.keys().next().value;
    if (oldestKey === undefined) break;
    usageCache.delete(oldestKey);
  }
}

export function formatUtcApiDate(date) {
  const dd = String(date.getUTCDate()).padStart(2, '0');
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = date.getUTCFullYear();
  return `${dd}-${mm}-${yyyy}`;
}

export function formatUtcIsoDate(date) {
  const dd = String(date.getUTCDate()).padStart(2, '0');
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = date.getUTCFullYear();
  return `${yyyy}-${mm}-${dd}`;
}

function ttlForDateKey(dateKey, now) {
  if (!dateKey) return LIVE_TTL_MS;
  const yesterday = new Date(now);
  yesterday.setUTCHours(0, 0, 0, 0);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  return dateKey === formatUtcApiDate(yesterday) ? YESTERDAY_TTL_MS : ARCHIVE_TTL_MS;
}

export async function getUsage(adminBase, authorization, cldFetch, { date, refresh = false } = {}) {
  // Include credentials so an edited profile never reuses another key's usage.
  const dateKey = typeof date === 'string' && date ? date : '';
  const key = `usage|${adminBase}|${authorization}|${dateKey}`;
  const now = Date.now();
  if (!refresh) {
    const cached = usageCache.get(key);
    if (cached && cached.expires > now) return cached.promise;
  }

  pruneExpired(now);
  const url = dateKey ? `${adminBase}/usage?date=${encodeURIComponent(dateKey)}` : `${adminBase}/usage`;
  const promise = cldFetch(url, { headers: { Authorization: authorization }, timeout: 15_000 });
  const entry = { promise, expires: now + ttlForDateKey(dateKey, now) };
  usageCache.set(key, entry);
  try {
    return await promise;
  } catch (error) {
    if (usageCache.get(key) === entry) usageCache.delete(key);
    throw error;
  }
}

export async function getUsageHistory(adminBase, authorization, cldFetch, { days = 30, refresh = false } = {}) {
  const count = Math.min(Math.max(Math.floor(Number(days) || 30), 1), 90);
  const now = new Date();
  const targets = [];
  for (let i = count; i >= 1; i -= 1) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - i));
    targets.push({
      iso: formatUtcIsoDate(d),
      apiDate: formatUtcApiDate(d),
      isYesterday: i === 1,
    });
  }

  const results = new Array(targets.length);
  let cursor = 0;
  let rateLimited = false;
  const concurrency = Math.min(5, targets.length);

  const worker = async () => {
    while (cursor < targets.length) {
      const idx = cursor;
      cursor += 1;
      const target = targets[idx];
      if (rateLimited) {
        results[idx] = { date: target.iso, api_date: target.apiDate, error: 'Rate limit reached' };
        continue;
      }
      try {
        // Older finalized UTC days are immutable; only force-refresh yesterday on manual refresh.
        const raw = await getUsage(adminBase, authorization, cldFetch, {
          date: target.apiDate,
          refresh: refresh && target.isYesterday,
        });
        results[idx] = {
          date: target.iso,
          api_date: target.apiDate,
          credits: Number(raw?.credits?.usage) || 0,
          transformations: Number(raw?.transformations?.usage) || 0,
          transformations_credits: Number(raw?.transformations?.credits_usage) || 0,
          breakdown: raw?.transformations?.breakdown && typeof raw.transformations.breakdown === 'object'
            ? raw.transformations.breakdown
            : {},
          bandwidth_bytes: Number(raw?.bandwidth?.usage) || 0,
          bandwidth_credits: Number(raw?.bandwidth?.credits_usage) || 0,
          storage_bytes: Number(raw?.storage?.usage) || 0,
          storage_credits: Number(raw?.storage?.credits_usage) || 0,
          impressions: Number(raw?.impressions?.usage) || 0,
          seconds_delivered: Number(raw?.seconds_delivered?.usage) || 0,
          requests: Number(raw?.requests) || 0,
          objects: Number(raw?.objects?.usage) || 0,
          error: null,
        };
      } catch (error) {
        if (error?.status === 420 || error?.status === 429) rateLimited = true;
        results[idx] = {
          date: target.iso,
          api_date: target.apiDate,
          error: error?.message || 'Failed to load day',
        };
      }
    }
  };

  await Promise.all(Array.from({ length: concurrency }, worker));
  const failedDays = results.filter((r) => r.error).length;
  return { days: results, failed_days: failedDays, rate_limited: rateLimited };
}

function classifyMediaType(asset) {
  const fmt = String(asset?.format || '').toLowerCase();
  if (AUDIO_FORMATS.has(fmt)) return 'audio';
  if (asset?.resource_type === 'video') return 'video';
  if (asset?.resource_type === 'image') return 'image';
  return 'raw';
}

export async function getStorageSummary(adminBase, authorization, cldFetch, { refresh = false } = {}) {
  const key = `storage|${adminBase}|${authorization}`;
  const now = Date.now();
  if (!refresh) {
    const cached = usageCache.get(key);
    if (cached && cached.expires > now) return cached.promise;
  }

  pruneExpired(now);
  const promise = cldFetch(`${adminBase}/resources/search`, {
    method: 'POST',
    headers: { Authorization: authorization, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      expression: '',
      max_results: 500,
      sort_by: [{ bytes: 'desc' }],
    }),
    timeout: 20_000,
  }).then((data) => {
    const resources = Array.isArray(data?.resources) ? data.resources : [];
    const totalCount = Number.isFinite(data?.total_count) ? data.total_count : resources.length;
    const typeMap = new Map();
    const formatMap = new Map();
    let sampledBytes = 0;

    for (const asset of resources) {
      const bytes = Number(asset?.bytes) || 0;
      sampledBytes += bytes;
      const type = classifyMediaType(asset);
      const tEntry = typeMap.get(type) || { type, count: 0, bytes: 0 };
      tEntry.count += 1;
      tEntry.bytes += bytes;
      typeMap.set(type, tEntry);

      const fmt = String(asset?.format || (asset?.resource_type === 'raw' ? 'raw' : 'unknown')).toLowerCase();
      const fEntry = formatMap.get(fmt) || { format: fmt, count: 0, bytes: 0 };
      fEntry.count += 1;
      fEntry.bytes += bytes;
      formatMap.set(fmt, fEntry);
    }

    const byType = [...typeMap.values()].sort((a, b) => b.bytes - a.bytes);
    const byFormat = [...formatMap.values()].sort((a, b) => b.bytes - a.bytes).slice(0, 12);
    const largest = resources.slice(0, 15).map((asset) => ({
      public_id: asset.public_id,
      resource_type: asset.resource_type,
      format: asset.format || null,
      bytes: Number(asset.bytes) || 0,
      width: asset.width || null,
      height: asset.height || null,
      secure_url: asset.secure_url || null,
      version: asset.version || null,
      asset_folder: typeof asset.asset_folder === 'string' ? asset.asset_folder : undefined,
      folder: typeof asset.folder === 'string' ? asset.folder : undefined,
    }));

    return {
      total_count: totalCount,
      sampled_count: resources.length,
      is_complete: resources.length >= totalCount,
      sampled_bytes: sampledBytes,
      by_type: byType,
      by_format: byFormat,
      largest,
    };
  });

  const entry = { promise, expires: now + LIVE_TTL_MS };
  usageCache.set(key, entry);
  try {
    return await promise;
  } catch (error) {
    if (usageCache.get(key) === entry) usageCache.delete(key);
    throw error;
  }
}

export function clearUsageCache() {
  usageCache.clear();
}
