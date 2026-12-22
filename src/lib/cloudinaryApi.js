export async function cld(action, profileId, extra = {}, options = {}) {
  try {
    const response = await fetch('/api/cloudinary', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, profileId, ...extra }),
      signal: options.signal,
    });
    if (response.status === 401 && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('altcld:unauthorized'));
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.error) throw new Error(data.error || `Request failed (${response.status})`);
    return data;
  } catch (e) {
    if (e?.name === 'AbortError') throw e;
    if (e instanceof TypeError || /failed to fetch/i.test(e?.message || '')) {
      throw new Error('Could not reach the local server — check that alt.cld is running and try again.');
    }
    throw new Error(`${action}: ${e.message}`);
  }
}

// Build a delivery URL client-side from cloud_name + public_id + format.
// Escape user text before embedding it in a Cloudinary Search expression.
// The Search API uses a Lucene-style syntax where ( ) : " * ? / ~ ^ etc. are
// structural — a stray unescaped one yields a 400 or silently empty results.
// We backslash-escape every special char (and whitespace) so the input is
// matched literally; callers still append their own trailing `*` for prefix.
export function escapeSearch(input) {
  return (input || '').trim().replace(/[\\+\-!(){}[\]^"~*?:/\s]/g, '\\$&');
}

export function buildDeliveryUrl({ cloud_name, public_id, resource_type = 'image', format }) {
  const type = resource_type === 'raw' ? 'raw' : resource_type; // image|video|raw
  const ext = format ? `.${format}` : '';
  return `https://res.cloudinary.com/${cloud_name}/${type}/upload/${public_id}${ext}`;
}

// Delivery URL that forces a browser download. The <a download> attribute is
// ignored cross-origin, so the only reliable way is fl_attachment — it makes
// the CDN respond with Content-Disposition: attachment. Raw assets don't
// support URL transformations; they get the plain URL, which browsers
// download anyway since raw files are served with a non-renderable type.
export function buildDownloadUrl({ cloud_name, public_id, resource_type = 'image', format }) {
  const type = resource_type === 'raw' ? 'raw' : resource_type;
  const ext = format ? `.${format}` : '';
  const flag = type === 'raw' ? '' : 'fl_attachment/';
  return `https://res.cloudinary.com/${cloud_name}/${type}/upload/${flag}${public_id}${ext}`;
}

// Known Cloudinary transformation parameter short-codes. Used to tell a real
// transformation segment (e.g. "c_fill,w_300") apart from a public_id/folder
// name that happens to start with "word_" (e.g. "img_001", "team_photo").
const TRANSFORM_PREFIXES = new Set([
  'w', 'h', 'c', 'g', 'x', 'y', 'z', 'q', 'f', 'fl', 'e', 'r', 'bo', 'b', 'o', 'l', 'u', 't',
  'ar', 'dpr', 'a', 'so', 'eo', 'du', 'vc', 'ac', 'br', 'fps', 'co', 'dl', 'dn', 'sp', 'pg', 'if', 'cs', 'ki', 'sh',
]);

function looksLikeTransformation(segment) {
  return segment.split(',').every((part) => {
    const m = part.match(/^([a-z]+)_/i);
    return !!m && TRANSFORM_PREFIXES.has(m[1].toLowerCase());
  });
}

// Inject Cloudinary transformations into a delivery URL right after `/upload/`.
// Used to serve optimized previews (f_auto,q_auto) instead of the original file.
export function optimizedUrl(secureUrl, transformation = 'f_auto,q_auto') {
  if (!secureUrl || !secureUrl.includes('/upload/')) return secureUrl;
  // Don't double-apply if a transformation is already present.
  const [base, rest] = secureUrl.split('/upload/');
  const firstSegment = rest.split('/')[0];
  if (looksLikeTransformation(firstSegment)) return secureUrl;
  return `${base}/upload/${transformation}/${rest}`;
}

// Direct browser → Cloudinary signed upload, with progress callback.
export function uploadToCloudinary({ file, signData, resourceType = 'auto', onProgress }) {
  return new Promise((resolve, reject) => {
    const url = `https://api.cloudinary.com/v1_1/${signData.cloud_name}/${resourceType}/upload`;
    const form = new FormData();
    form.append('file', file);
    form.append('api_key', signData.api_key);
    form.append('timestamp', signData.timestamp);
    form.append('signature', signData.signature);
    // Forward EVERY signed param the backend returned — anything signed but not
    // sent (public_id, overwrite, use_filename, unique_filename) breaks the signature.
    if (signData.folder) form.append('folder', signData.folder);
    if (signData.asset_folder !== undefined) form.append('asset_folder', signData.asset_folder);
    if (signData.public_id !== undefined) form.append('public_id', signData.public_id);
    if (signData.overwrite !== undefined) form.append('overwrite', signData.overwrite);
    if (signData.invalidate !== undefined) form.append('invalidate', signData.invalidate);
    if (signData.use_filename !== undefined) form.append('use_filename', signData.use_filename);
    if (signData.unique_filename !== undefined) form.append('unique_filename', signData.unique_filename);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) {
        onProgress(Math.round((e.loaded / e.total) * 100));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(JSON.parse(xhr.responseText));
      } else {
        let msg = 'Upload failed';
        try { msg = JSON.parse(xhr.responseText)?.error?.message || msg; } catch { /* noop */ }
        reject(new Error(msg));
      }
    };
    xhr.onerror = () => reject(new Error('Network error during upload'));
    xhr.send(form);
  });
}

const AUDIO_EXT = ['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac'];
const VIDEO_EXT = ['mp4', 'webm', 'mov', 'mkv', 'avi', 'm4v'];
const IMAGE_EXT = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif', 'svg', 'bmp', 'tiff', 'tif', 'heic', 'ico'];

// Mirror Cloudinary's own public_id sanitization of a filename. When uploading
// with use_filename, Cloudinary replaces runs of characters it considers unsafe
// (spaces, commas, most punctuation) with a single underscore and trims leading/
// trailing underscores. We must apply the SAME normalization client-side so the
// target public_id we compute matches what Cloudinary actually stored — otherwise
// conflict detection misses files whose names contain spaces or punctuation.
function sanitizeForPublicId(name) {
  return name
    .normalize('NFKD')
    .replace(/[^a-zA-Z0-9\-_./]+/g, '_') // keep word chars, dash, dot, slash; collapse the rest
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
}

// Strip the extension from a filename → the base used as Cloudinary's public_id,
// sanitized the same way Cloudinary sanitizes it on upload.
export function baseName(filename) {
  const last = (filename || '').split('/').pop().split('?')[0];
  const dot = last.lastIndexOf('.');
  const raw = dot > 0 ? last.slice(0, dot) : last;
  return sanitizeForPublicId(raw);
}

// Best-effort resource_type from a filename's extension (audio counts as 'video'
// in Cloudinary's storage model, but for existence checks audio lives under 'video').
export function resourceTypeFromName(filename) {
  const ext = (filename || '').split('.').pop()?.toLowerCase() || '';
  if (VIDEO_EXT.includes(ext) || AUDIO_EXT.includes(ext)) return 'video';
  if (IMAGE_EXT.includes(ext)) return 'image';
  return 'raw';
}

// Fixed folders use a path in the public ID; dynamic placement is sent separately.
export function targetPublicId(folder, filename, folderMode = 'fixed') {
  const base = baseName(filename);
  return folder && folderMode !== 'dynamic' ? `${folder}/${base}` : base;
}

// Ask the backend which of the given target ids already exist.
export async function checkExisting(profileId, ids) {
  if (!ids.length) return [];
  const data = await cld('checkExists', profileId, { ids });
  return data.existing || [];
}

// Find a non-colliding public_id by appending -1, -2, … (mirrors OS "keep both").
export function uniqueName(publicId, taken) {
  if (!taken.has(publicId)) return publicId;
  let n = 1;
  let candidate = `${publicId}-${n}`;
  while (taken.has(candidate)) { n += 1; candidate = `${publicId}-${n}`; }
  return candidate;
}

function gcd(a, b) {
  while (b) { [a, b] = [b, a % b]; }
  return a || 1;
}

// Common photo/screen aspect ratios to snap to when a value is close.
const STANDARD_RATIOS = [
  [1, 1], [3, 2], [2, 3], [4, 3], [3, 4], [16, 9], [9, 16],
  [16, 10], [10, 16], [5, 4], [4, 5], [6, 5], [5, 6],
  [21, 9], [9, 21], [7, 5], [5, 7],
  [3, 1], [1, 3], [2, 1], [1, 2], [19, 9], [9, 19],
];

// Returns a clean, human-readable aspect ratio like "16:9" from width/height,
// or null. Snaps to a standard ratio within ~2.5%, uses exact reduced fractions
// when both numbers are small (<= 20), and otherwise formats a clean decimal
// ratio (e.g. "1.19:1") instead of noisy raw fractions like "476:401".
export function aspectRatio(width, height) {
  if (!width || !height) return null;
  const value = width / height;

  let best = null;
  let bestDiff = Infinity;
  for (const [w, h] of STANDARD_RATIOS) {
    const diff = Math.abs(value - w / h);
    if (diff < bestDiff) { bestDiff = diff; best = [w, h]; }
  }
  if (best && bestDiff / value <= 0.025) return `${best[0]}:${best[1]}`;

  const d = gcd(width, height);
  const rw = Math.round(width / d);
  const rh = Math.round(height / d);
  if (rw <= 20 && rh <= 20) return `${rw}:${rh}`;

  const fmt = (n) => Number(n.toFixed(2)).toString();
  return value >= 1 ? `${fmt(value)}:1` : `1:${fmt(1 / value)}`;
}

export function formatBytes(bytes) {
  if (!bytes && bytes !== 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}
