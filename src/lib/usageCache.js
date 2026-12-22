import { cld } from './cloudinaryApi.js';

export const USAGE_TTL_MS = 5 * 60 * 1000;
const LIVE_QUOTA_GRACE_MS = 2 * 60 * 1000;

export const EMPTY_USAGE_ENTRY = Object.freeze({
  status: 'idle', // idle | loading | ready | error
  data: null,
  error: null,
  updatedAt: 0,
  generationQuota: null,
});

const store = new Map(); // cacheKey -> { status, data, error, updatedAt, generationQuota }
const inFlight = new Map(); // cacheKey -> Promise
const listeners = new Set();
let version = 0;

function notify() {
  version += 1;
  listeners.forEach((listener) => listener());
}

export function subscribeUsage(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getUsageVersion() {
  return version;
}

export function profileUsageKey(profile) {
  if (!profile?.id) return '';
  const versionToken = profile.updated_date || profile.api_secret || '';
  return `${profile.id}|${profile.cloud_name || ''}|${profile.api_key || ''}|${versionToken}`;
}

export function getProfileUsageSnapshot(profile) {
  const key = profileUsageKey(profile);
  if (!key) return EMPTY_USAGE_ENTRY;
  return store.get(key) || EMPTY_USAGE_ENTRY;
}

export function isUsageFresh(entry, now = Date.now()) {
  return entry?.status === 'ready' && now - entry.updatedAt < USAGE_TTL_MS;
}

export function creditColor(percent) {
  if (percent >= 90) return 'rgb(var(--danger))';
  if (percent >= 70) return 'rgb(var(--warning))';
  return 'rgb(var(--brand))';
}

export function generationCreditColor(remainingPercent, remaining = null) {
  if (remaining !== null && remaining <= 0) return 'rgb(var(--danger))';
  if (remainingPercent !== null && remainingPercent <= 10) return 'rgb(var(--danger))';
  if (remainingPercent !== null && remainingPercent <= 30) return 'rgb(var(--warning))';
  return 'rgb(var(--brand))';
}

export function extractCreditStats(usage) {
  const credits = usage?.credits;
  if (!credits) return null;
  const used = Number.isFinite(credits.usage) ? credits.usage : null;
  const limit = Number.isFinite(credits.limit) ? credits.limit : null;
  const rawPercent = Number.isFinite(credits.used_percent)
    ? credits.used_percent
    : (used !== null && limit ? (used / limit) * 100 : null);
  return {
    usage: used,
    limit,
    percent: Number.isFinite(rawPercent) ? rawPercent : null,
    plan: usage?.plan || null,
    lastUpdated: usage?.last_updated || null,
  };
}

export function extractGenerationCreditStats(usage, liveQuota = null) {
  const liveLimit = Number.isFinite(liveQuota?.limit) ? liveQuota.limit : null;
  const liveRemaining = Number.isFinite(liveQuota?.remaining) ? Math.max(0, liveQuota.remaining) : null;
  const liveUsed = Number.isFinite(liveQuota?.usage)
    ? liveQuota.usage
    : (liveLimit !== null && liveRemaining !== null ? Math.max(0, liveLimit - liveRemaining) : null);

  if (liveQuota && (liveLimit !== null || liveRemaining !== null || liveUsed !== null)) {
    const usedPercent = liveLimit && liveUsed !== null ? (liveUsed / liveLimit) * 100 : null;
    const remainingPercent = liveLimit && liveRemaining !== null
      ? Math.min(100, Math.max(0, (liveRemaining / liveLimit) * 100))
      : null;
    return {
      usage: liveUsed,
      limit: liveLimit,
      remaining: liveRemaining,
      usedPercent: Number.isFinite(usedPercent) ? usedPercent : null,
      remainingPercent: Number.isFinite(remainingPercent) ? remainingPercent : null,
      usedByRequest: Number.isFinite(liveQuota.usedByRequest)
        ? liveQuota.usedByRequest
        : (Number.isFinite(liveQuota.used_by_request) ? liveQuota.used_by_request : null),
      source: 'live',
    };
  }

  const gen = usage?.image_generation;
  if (!gen || typeof gen !== 'object') return null;
  const used = Number.isFinite(gen.usage) ? gen.usage : null;
  const limit = Number.isFinite(gen.limit) ? gen.limit : null;
  if (used === null && limit === null) return null;
  const remaining = used !== null && limit !== null ? Math.max(0, limit - used) : null;
  const usedPercent = Number.isFinite(gen.used_percent)
    ? gen.used_percent
    : (used !== null && limit ? (used / limit) * 100 : null);
  const remainingPercent = remaining !== null && limit
    ? Math.min(100, Math.max(0, (remaining / limit) * 100))
    : null;
  return {
    usage: used,
    limit,
    remaining,
    usedPercent: Number.isFinite(usedPercent) ? usedPercent : null,
    remainingPercent: Number.isFinite(remainingPercent) ? remainingPercent : null,
    usedByRequest: null,
    source: 'usage',
  };
}

export function formatCreditCount(value) {
  if (!Number.isFinite(value)) return '—';
  return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

export function formatCreditTooltip(stats) {
  if (!stats) return null;
  const parts = [];
  if (stats.plan) parts.push(stats.plan);
  if (stats.usage !== null && stats.limit !== null) {
    parts.push(`${formatCreditCount(stats.usage)} / ${formatCreditCount(stats.limit)} credits`);
  } else if (stats.usage !== null) {
    parts.push(`${formatCreditCount(stats.usage)} credits used`);
  }
  if (stats.percent !== null) {
    const pct = `${stats.percent.toFixed(1)}%`;
    if (parts.length && parts[parts.length - 1].includes('credits')) {
      parts[parts.length - 1] = `${parts[parts.length - 1]} (${pct})`;
    } else {
      parts.push(`${pct} used`);
    }
  }
  return parts.length ? parts.join(' · ') : null;
}

export function formatGenerationCreditTooltip(genStats, accountStats = null) {
  const parts = [];
  if (genStats) {
    if (genStats.remaining !== null && genStats.limit !== null) {
      const usedPart = genStats.usage !== null ? ` (${formatCreditCount(genStats.usage)} used)` : '';
      parts.push(`Image generation: ${formatCreditCount(genStats.remaining)} of ${formatCreditCount(genStats.limit)} credits left${usedPart}`);
    } else if (genStats.usage !== null) {
      parts.push(`Image generation: ${formatCreditCount(genStats.usage)} credits used`);
    }
    if (genStats.usedByRequest !== null) {
      parts.push(`last generation used ${formatCreditCount(genStats.usedByRequest)}`);
    }
  } else {
    parts.push('Image generation quota not active on this account yet (activates on first generation or in Cloudinary Add-ons)');
  }
  const accountSummary = formatCreditTooltip(accountStats);
  if (accountSummary) {
    parts.push(`Account: ${accountSummary}`);
  }
  return parts.join(' · ');
}

export function recordGenerationQuota(profile, quotaInfo, now = Date.now()) {
  const key = profileUsageKey(profile);
  if (!key || !quotaInfo || typeof quotaInfo !== 'object') return;
  const limit = Number.isFinite(quotaInfo.limit) ? quotaInfo.limit : null;
  const remaining = Number.isFinite(quotaInfo.remaining) ? Math.max(0, quotaInfo.remaining) : null;
  const usage = limit !== null && remaining !== null ? Math.max(0, limit - remaining) : null;
  if (limit === null && remaining === null) return;

  const existing = store.get(key) || EMPTY_USAGE_ENTRY;
  store.set(key, {
    ...existing,
    generationQuota: {
      usage,
      limit,
      remaining,
      usedByRequest: Number.isFinite(quotaInfo.used_by_request) ? quotaInfo.used_by_request : null,
      recordedAt: now,
    },
  });
  notify();
}

function resolveGenerationQuota(previousQuota, freshData, { force, preserveRecentQuota, now }) {
  if (!previousQuota) return null;
  if (force && !preserveRecentQuota) return null;
  if (now - previousQuota.recordedAt > LIVE_QUOTA_GRACE_MS) return null;

  const fresh = freshData?.image_generation;
  if (!fresh || typeof fresh !== 'object') return previousQuota;
  const freshUsage = Number.isFinite(fresh.usage) ? fresh.usage : null;
  const freshLimit = Number.isFinite(fresh.limit) ? fresh.limit : null;
  if (freshLimit !== null && previousQuota.limit !== null && freshLimit !== previousQuota.limit) {
    return null;
  }
  if (freshUsage !== null && previousQuota.usage !== null && freshUsage >= previousQuota.usage) {
    return null;
  }
  return previousQuota;
}

export function loadProfileUsage(
  profile,
  { force = false, preserveRecentQuota = false, fetcher = cld } = {},
) {
  const key = profileUsageKey(profile);
  if (!key) return Promise.resolve(null);

  const existing = store.get(key);
  if (!force && isUsageFresh(existing)) return Promise.resolve(existing.data);
  if (!force && inFlight.has(key)) return inFlight.get(key);

  store.set(key, {
    status: 'loading',
    data: existing?.data ?? null,
    error: null,
    updatedAt: existing?.updatedAt ?? 0,
    generationQuota: force && !preserveRecentQuota ? null : (existing?.generationQuota ?? null),
  });
  notify();

  const request = Promise.resolve()
    .then(() => fetcher('usage', profile.id, force ? { refresh: true } : {}))
    .then((data) => {
      if (inFlight.get(key) !== request) return data;
      inFlight.delete(key);
      const current = store.get(key);
      const now = Date.now();
      store.set(key, {
        status: 'ready',
        data,
        error: null,
        updatedAt: now,
        generationQuota: resolveGenerationQuota(current?.generationQuota ?? null, data, {
          force,
          preserveRecentQuota,
          now,
        }),
      });
      notify();
      return data;
    })
    .catch((error) => {
      if (inFlight.get(key) === request) {
        inFlight.delete(key);
        const current = store.get(key);
        store.set(key, {
          status: 'error',
          data: existing?.data ?? null,
          error: error?.message || 'Failed to load usage.',
          updatedAt: Date.now(),
          generationQuota: current?.generationQuota ?? null,
        });
        notify();
      }
      return null;
    });

  inFlight.set(key, request);
  return request;
}

export async function prefetchProfilesUsage(profiles, { force = false, concurrency = 4, fetcher = cld } = {}) {
  const queue = (profiles || []).filter((profile) => {
    const key = profileUsageKey(profile);
    if (!key) return false;
    if (force) return true;
    const entry = store.get(key);
    return !isUsageFresh(entry) && !inFlight.has(key);
  });
  if (!queue.length) return;

  let cursor = 0;
  const workerCount = Math.min(Math.max(1, concurrency), queue.length);
  const worker = async () => {
    while (cursor < queue.length) {
      const next = queue[cursor];
      cursor += 1;
      await loadProfileUsage(next, { force, fetcher });
    }
  };
  await Promise.all(Array.from({ length: workerCount }, worker));
}

export function invalidateProfileUsage(profileId) {
  if (!profileId) return;
  const prefix = `${profileId}|`;
  let changed = false;
  for (const key of [...store.keys()]) {
    if (key.startsWith(prefix)) {
      store.delete(key);
      changed = true;
    }
  }
  for (const key of [...inFlight.keys()]) {
    if (key.startsWith(prefix)) inFlight.delete(key);
  }
  if (changed) notify();
}

export function resetUsageCache() {
  store.clear();
  inFlight.clear();
  notify();
}
