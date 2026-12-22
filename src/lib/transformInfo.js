import { buildTransformedUrl } from './transform.js';

const CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_ENTRIES = 500;

const cache = new Map(); // deliveryUrl -> { data, expires }
const inFlight = new Map(); // deliveryUrl -> Promise<data | null>

function prune(now) {
  for (const [key, entry] of cache) {
    if (entry.expires <= now) cache.delete(key);
  }
  while (cache.size >= MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

export function parseServerTimingInfo(header) {
  if (!header || typeof header !== 'string') return {};
  const match = header.match(/content-info;desc="((?:\\.|[^"\\])*)"/i);
  if (!match) return {};
  const desc = match[1].replace(/\\"/g, '"');
  const num = (name) => {
    const m = desc.match(new RegExp(`(?:^|,)\\s*${name}=(\\d+)`));
    return m ? Number(m[1]) : null;
  };
  const fmtMatch = desc.match(/(?:^|,)\s*format="([^"]+)"/);
  const width = num('width');
  const height = num('height');
  const bytes = num('bytes');
  const format = fmtMatch ? fmtMatch[1].toLowerCase() : null;
  return {
    width: width && width > 0 ? width : null,
    height: height && height > 0 ? height : null,
    bytes: Number.isFinite(bytes) && bytes > 0 ? bytes : null,
    format,
  };
}

export function getCachedTransformInfo(parts, chain) {
  if (!parts?.cloud_name || !parts?.public_id || !chain) return undefined;
  const key = buildTransformedUrl(parts, chain);
  const entry = cache.get(key);
  if (!entry) return undefined;
  if (entry.expires <= Date.now()) {
    cache.delete(key);
    return undefined;
  }
  return entry.data;
}

export async function fetchTransformInfo(parts, chain, { fetchImpl = globalThis.fetch } = {}) {
  if (!parts?.cloud_name || !parts?.public_id || !chain) return null;
  const cleanChain = String(chain).trim().replace(/^\/+|\/+$/g, '');
  if (!cleanChain) return null;

  const deliveryUrl = buildTransformedUrl(parts, cleanChain);
  const now = Date.now();
  const cached = cache.get(deliveryUrl);
  if (cached && cached.expires > now) return cached.data;
  if (inFlight.has(deliveryUrl)) return inFlight.get(deliveryUrl);

  const infoUrl = buildTransformedUrl(parts, `${cleanChain}/fl_getinfo`);
  const request = (async () => {
    try {
      const res = await fetchImpl(infoUrl, { signal: AbortSignal.timeout(20_000) });
      if (res.ok) {
        const json = await res.json().catch(() => null);
        const out = json?.output;
        if (out && typeof out === 'object') {
          const width = Number(out.width);
          const height = Number(out.height);
          const bytes = out.bytes === null || out.bytes === undefined ? NaN : Number(out.bytes);
          const data = {
            width: Number.isFinite(width) && width > 0 ? width : null,
            height: Number.isFinite(height) && height > 0 ? height : null,
            bytes: Number.isFinite(bytes) && bytes >= 0 ? bytes : null,
            format: typeof out.format === 'string' && out.format ? out.format.toLowerCase() : null,
          };
          if (data.width || data.bytes !== null) {
            prune(Date.now());
            cache.set(deliveryUrl, { data, expires: Date.now() + CACHE_TTL_MS });
            return data;
          }
        }
      }

      // Fall back to HEAD when fl_getinfo is restricted on an account.
      if (res.status === 401 || res.status === 403) {
        const head = await fetchImpl(deliveryUrl, { method: 'HEAD', signal: AbortSignal.timeout(20_000) });
        if (head.ok) {
          const lenHeader = head.headers?.get?.('content-length');
          const headerBytes = lenHeader ? Number(lenHeader) : NaN;
          const timing = parseServerTimingInfo(head.headers?.get?.('server-timing'));
          const bytes = Number.isFinite(headerBytes) && headerBytes >= 0 ? headerBytes : timing.bytes;
          const data = {
            width: timing.width ?? null,
            height: timing.height ?? null,
            bytes: bytes ?? null,
            format: timing.format ?? null,
          };
          if (data.width || data.bytes !== null) {
            prune(Date.now());
            cache.set(deliveryUrl, { data, expires: Date.now() + CACHE_TTL_MS });
            return data;
          }
        }
      }
      return null;
    } catch {
      return null;
    } finally {
      inFlight.delete(deliveryUrl);
    }
  })();

  inFlight.set(deliveryUrl, request);
  return request;
}

export async function fetchTransformInfoBatch(entries, { concurrency = 4, onUpdate, signal, fetchImpl } = {}) {
  const pending = [];
  for (const entry of entries || []) {
    const cached = getCachedTransformInfo(entry.parts, entry.chain);
    if (cached !== undefined) {
      onUpdate?.(entry.key, entry.chain, { status: 'ok', data: cached });
    } else {
      onUpdate?.(entry.key, entry.chain, { status: 'loading', data: null });
      pending.push(entry);
    }
  }
  if (!pending.length || signal?.aborted) return;

  let cursor = 0;
  const workerCount = Math.min(Math.max(1, concurrency), pending.length);
  const worker = async () => {
    while (cursor < pending.length) {
      if (signal?.aborted) return;
      const item = pending[cursor];
      cursor += 1;
      const data = await fetchTransformInfo(item.parts, item.chain, { fetchImpl });
      if (signal?.aborted) return;
      onUpdate?.(item.key, item.chain, data ? { status: 'ok', data } : { status: 'unavailable', data: null });
    }
  };
  await Promise.all(Array.from({ length: workerCount }, worker));
}

export function resetTransformInfoCache() {
  cache.clear();
  inFlight.clear();
}
