#!/usr/bin/env node
// Zero-dependency CLI helper for the alt.cld API (Node 20+).
import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';

const DEFAULT_URLS = ['http://127.0.0.1:4310', 'http://127.0.0.1:4311'];
let authToken = '';
const MULTI_FLAGS = new Set(['public-id', 'ref-id', 'ref-url', 'url']);
const BOOL_FLAGS = new Set([
  'help', 'h', 'json', 'all', 'refresh', 'reveal', 'env', 'yes', 'overwrite',
  'dry-run', 'download', 'temporary', 'no-history', 'disable', 'enable', 'active-only',
]);

function die(message, code = 1) {
  console.error(`Error: ${message}`);
  process.exit(code);
}

function parseArgs(argv) {
  const positionals = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--') {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (arg === '-h') {
      flags.help = true;
      continue;
    }
    if (!arg.startsWith('--')) {
      positionals.push(arg);
      continue;
    }
    const eq = arg.indexOf('=');
    const key = eq >= 0 ? arg.slice(2, eq) : arg.slice(2);
    let value;
    if (eq >= 0) {
      value = arg.slice(eq + 1);
    } else if (BOOL_FLAGS.has(key)) {
      value = true;
    } else {
      if (i + 1 >= argv.length) die(`Flag --${key} requires a value.`);
      value = argv[i + 1];
      i += 1;
    }
    if (MULTI_FLAGS.has(key)) {
      flags[key] = [...(flags[key] || []), String(value)];
    } else {
      flags[key] = value;
    }
  }
  return { command: positionals[0] || '', positionals: positionals.slice(1), flags };
}

function hasFlag(flags, key) {
  return Object.hasOwn(flags, key) && flags[key] !== undefined && flags[key] !== false;
}

function strFlag(flags, key, fallback = undefined) {
  const val = flags[key];
  if (val === undefined || val === false || val === true) return fallback;
  return Array.isArray(val) ? val[val.length - 1] : String(val);
}

function listFlag(flags, key) {
  const val = flags[key];
  if (!val) return [];
  return Array.isArray(val) ? val : [String(val)];
}

function collectPublicIds(flags) {
  const ids = [...listFlag(flags, 'public-id')];
  const csv = strFlag(flags, 'public-ids');
  if (csv) {
    for (const part of csv.split(',')) {
      const trimmed = part.trim();
      if (trimmed) ids.push(trimmed);
    }
  }
  return [...new Set(ids)];
}

function cleanFolder(folder) {
  return String(folder || '').trim().replace(/^\/+|\/+$/g, '');
}

function escapeSearch(input) {
  return String(input || '').trim().replace(/[\\+\-!(){}[\]^"~*?:/\s]/g, '\\$&');
}

function escapeQuoted(input) {
  return String(input || '').replace(/[\\"*?]/g, '\\$&');
}

function folderExpression(folder, mode) {
  const field = mode === 'dynamic' ? 'asset_folder' : 'folder';
  return `${field}="${escapeQuoted(folder)}"`;
}

function assetFolder(asset) {
  if (typeof asset?.asset_folder === 'string') return asset.asset_folder;
  if (typeof asset?.folder === 'string') return asset.folder;
  return (asset?.public_id || '').split('/').slice(0, -1).join('/');
}

function resourceTypeFromName(filename) {
  const ext = (filename || '').split('.').pop()?.toLowerCase() || '';
  const media = new Set(['mp4', 'webm', 'mov', 'mkv', 'avi', 'm4v', 'mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac']);
  const images = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif', 'svg', 'bmp', 'tiff', 'tif', 'heic', 'ico']);
  if (media.has(ext)) return 'video';
  if (images.has(ext)) return 'image';
  return 'raw';
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) return '-';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function formatDelta(before, after) {
  if (!Number.isFinite(before) || !Number.isFinite(after) || before <= 0) return null;
  const pct = Math.round(((after - before) / before) * 100);
  return `${pct > 0 ? '+' : ''}${pct}%`;
}

function buildDeliveryUrl({ cloud_name, public_id, resource_type = 'image', format, version }, { transform = '', download = false } = {}) {
  const type = resource_type === 'raw' ? 'raw' : resource_type;
  const ext = format ? `.${format}` : '';
  const parts = [];
  if (transform && type !== 'raw') parts.push(transform.replace(/^\/+|\/+$/g, ''));
  if (download && type !== 'raw') parts.push('fl_attachment');
  const t = parts.length ? `${parts.join('/')}/` : '';
  const v = version ? `v${version}/` : '';
  return `https://res.cloudinary.com/${cloud_name}/${type}/upload/${t}${v}${public_id}${ext}`;
}

function splitTopLevel(input, separator) {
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

function planStoredTransform(transform, outputFormat = 'original') {
  const raw = String(transform || '').trim();
  if (!['original', 'webp', 'png'].includes(outputFormat)) {
    die('Invalid --format. Allowed values for stored transforms: original, webp, png.');
  }
  let hasAutoFormat = false;
  let hasBgRemoval = false;
  let lastExplicitFormat = null;
  const keptComponents = [];
  for (const component of raw ? splitTopLevel(raw, '/') : []) {
    const keptTokens = [];
    for (const token of splitTopLevel(component, ',').map((t) => t.trim()).filter(Boolean)) {
      if (/^e_(?:background_removal|make_transparent)(?::|$)/i.test(token)) hasBgRemoval = true;
      if (/^f_[^,/\s]+$/i.test(token)) {
        const val = token.slice(2).split(':')[0].toLowerCase();
        if (val === 'auto') {
          hasAutoFormat = true;
          continue;
        }
        lastExplicitFormat = val === 'jpeg' ? 'jpg' : val;
        if (outputFormat !== 'original') continue;
      }
      keptTokens.push(token);
    }
    if (keptTokens.length) keptComponents.push(keptTokens.join(','));
  }
  let storedTransform = keptComponents.join('/');
  if (!storedTransform && outputFormat !== 'original' && raw) storedTransform = `f_${outputFormat}`;
  if (!storedTransform) {
    die(hasAutoFormat
      ? 'f_auto is delivery-time only. Add another transformation or pass --format webp|png.'
      : 'Transformation is empty.');
  }
  const hasSuffix = outputFormat !== 'original' && new RegExp(`(?:^|[/,])f_${outputFormat}$`, 'i').test(storedTransform);
  const effectiveChain = outputFormat === 'original' || hasSuffix ? storedTransform : `${storedTransform}/f_${outputFormat}`;
  return { outputFormat, hasAutoFormat, hasBgRemoval, lastExplicitFormat, storedTransform, effectiveChain };
}

function normalizeFmt(fmt) {
  const v = String(fmt || '').trim().toLowerCase();
  return v === 'jpeg' ? 'jpg' : v || null;
}

function targetFmt(asset, plan) {
  if (plan.outputFormat !== 'original') return plan.outputFormat;
  return plan.lastExplicitFormat || normalizeFmt(asset.format);
}

async function detectBaseUrl() {
  const explicit = process.env.ALTCLD_URL?.trim();
  const candidates = explicit ? [explicit.replace(/\/+$/, '')] : DEFAULT_URLS;
  for (const base of candidates) {
    try {
      const res = await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(3000) });
      if (!res.ok) continue;
      const data = await res.json().catch(() => null);
      if (data?.name === 'alt.cld') return { base, health: data };
    } catch {
      // try next candidate
    }
  }
  die(`Cannot reach alt.cld at ${candidates.join(' or ')}. Start alt.cld with "npm run dev", "npm start", or "docker compose up -d", or set ALTCLD_URL.`);
}

async function api(base, path, options = {}) {
  const { headers, timeout = 60_000, ...rest } = options;
  const authHeaders = authToken ? { Authorization: `Bearer ${authToken}` } : {};
  const res = await fetch(`${base}${path}`, {
    ...rest,
    headers: { 'Content-Type': 'application/json', ...authHeaders, ...headers },
    signal: AbortSignal.timeout(timeout),
  });
  const data = res.status === 204 ? null : await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
  return data;
}

async function cld(base, action, profileId, extra = {}, timeout = 60_000) {
  return api(base, '/api/cloudinary', {
    method: 'POST',
    body: JSON.stringify({ action, profileId, ...extra }),
    timeout,
  });
}

async function resolveProfile(base, selector, { required = false, allowDisabled = false } = {}) {
  const profiles = await api(base, '/api/cloud-profiles');
  if (!profiles.length) die('No cloud profiles are configured in alt.cld.');
  const enabled = profiles.filter((p) => !p.is_disabled);
  if (!selector) {
    if (required) {
      const names = enabled.map((p) => `${p.cloud_name} (${p.label})`).join(', ');
      die(`This command requires --account. Active: ${names || '(none — all accounts are disabled)'}`);
    }
    if (!enabled.length) die('All saved cloud accounts are disabled. Enable one with "update-account --account <name> --enable".');
    return enabled.find((p) => p.is_default) || enabled[0];
  }
  const needle = selector.trim().toLowerCase();
  const exact = profiles.filter((p) => [p.id, p.cloud_name, p.label, p.email]
    .some((v) => typeof v === 'string' && v.trim().toLowerCase() === needle));
  if (exact.length === 1) {
    const match = exact[0];
    if (match.is_disabled && !allowDisabled) {
      die(`Account "${match.label}" (${match.cloud_name}) is disabled. Re-enable it with "update-account --account ${match.cloud_name} --enable" first.`);
    }
    return match;
  }
  if (exact.length > 1) {
    die(`Account "${selector}" matched multiple profiles: ${exact.map((p) => `${p.label} (${p.cloud_name})`).join(', ')}. Use cloud_name or id.`);
  }
  die(`Account "${selector}" not found. Available: ${profiles.map((p) => `${p.cloud_name} (${p.label}${p.is_disabled ? ', disabled' : ''})`).join(', ')}`);
}

function sanitizeProfile(p) {
  return {
    id: p.id,
    label: p.label,
    cloud_name: p.cloud_name,
    email: p.email ?? null,
    is_default: Boolean(p.is_default),
    is_disabled: Boolean(p.is_disabled),
    sort_order: p.sort_order,
  };
}

function printTable(rows, columns) {
  if (!rows.length) {
    console.log('(none)');
    return;
  }
  const widths = columns.map(([key, label]) => Math.max(
    label.length,
    ...rows.map((r) => String(r[key] ?? '').length),
  ));
  console.log(columns.map(([, label], i) => label.padEnd(widths[i])).join('  '));
  console.log(widths.map((w) => '-'.repeat(w)).join('  '));
  for (const row of rows) {
    console.log(columns.map(([key], i) => String(row[key] ?? '').padEnd(widths[i])).join('  '));
  }
}

function summarizeUsage(profile, usage) {
  const c = usage?.credits || {};
  const used = Number.isFinite(c.usage) ? c.usage : null;
  const limit = Number.isFinite(c.limit) ? c.limit : null;
  const pct = Number.isFinite(c.used_percent)
    ? c.used_percent
    : (used !== null && limit ? (used / limit) * 100 : null);
  const remaining = used !== null && limit !== null ? Math.max(0, limit - used) : null;
  const gen = usage?.image_generation && typeof usage.image_generation === 'object' ? usage.image_generation : null;
  const genUsed = Number.isFinite(gen?.usage) ? gen.usage : null;
  const genLimit = Number.isFinite(gen?.limit) ? gen.limit : null;
  const genRemaining = genUsed !== null && genLimit !== null ? Math.max(0, genLimit - genUsed) : null;
  return {
    id: profile.id,
    label: profile.label,
    cloud_name: profile.cloud_name,
    email: profile.email ?? null,
    plan: usage?.plan || null,
    last_updated: usage?.last_updated || null,
    credits_used: used,
    credits_limit: limit,
    credits_remaining: remaining,
    credits_used_percent: pct,
    image_generation_used: genUsed,
    image_generation_limit: genLimit,
    image_generation_remaining: genRemaining,
    storage_bytes: usage?.storage?.usage ?? null,
    bandwidth_bytes: usage?.bandwidth?.usage ?? null,
    transformations: usage?.transformations?.usage ?? null,
    objects: usage?.objects?.usage ?? null,
    requests: usage?.requests ?? null,
    resources: usage?.resources ?? null,
  };
}

async function mapConcurrent(items, limit, fn) {
  const results = new Array(items.length);
  let cursor = 0;
  const worker = async () => {
    while (cursor < items.length) {
      const idx = cursor;
      cursor += 1;
      results[idx] = await fn(items[idx], idx);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

const AUDIO_FORMATS = new Set(['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac']);

function isImageAsset(asset) {
  return asset?.resource_type === 'image' && !AUDIO_FORMATS.has(String(asset?.format || '').toLowerCase());
}

async function fetchAssetsByQuery(base, profile, flags, { allowFormatFilter = false } = {}) {
  const modeData = await cld(base, 'folderMode', profile.id);
  const folderMode = modeData.folder_mode;
  const explicitIds = collectPublicIds(flags);
  if (explicitIds.length) {
    const found = new Map();
    for (let i = 0; i < explicitIds.length; i += 40) {
      const chunk = explicitIds.slice(i, i + 40);
      const expr = chunk.map((id) => `public_id="${escapeQuoted(id)}"`).join(' OR ');
      const data = await cld(base, 'search', profile.id, { expression: expr, max_results: Math.max(chunk.length, 40) });
      for (const res of data.resources || []) found.set(res.public_id, res);
    }
    const resources = [];
    const missing = [];
    for (const id of explicitIds) {
      if (found.has(id)) resources.push(found.get(id));
      else missing.push(id);
    }
    return { resources, missing, folderMode, next_cursor: null, total_count: resources.length };
  }

  const rawExpr = strFlag(flags, 'expression');
  let expression = rawExpr || '';
  if (!rawExpr) {
    const parts = [];
    if (Object.hasOwn(flags, 'folder') && flags.folder !== false) {
      parts.push(folderExpression(cleanFolder(flags.folder === true ? '' : flags.folder), folderMode));
    }
    const query = strFlag(flags, 'query');
    if (query) {
      const esc = escapeSearch(query);
      parts.push(`(filename:${esc}* OR public_id:${esc}*)`);
    }
    const type = strFlag(flags, 'type');
    if (type) parts.push(`resource_type:${escapeSearch(type)}`);
    const fmt = allowFormatFilter ? strFlag(flags, 'format') : undefined;
    if (fmt) {
      parts.push(`format:${escapeSearch(fmt)}`);
    }
    expression = parts.map((p) => `(${p})`).join(' AND ');
  }
  const max = Math.min(Math.max(Number(strFlag(flags, 'max', '100')) || 100, 1), 500);
  const payload = { expression, max_results: max, sort_by: [{ created_at: 'desc' }] };
  const cursor = strFlag(flags, 'cursor');
  if (cursor) payload.next_cursor = cursor;
  const data = await cld(base, 'search', profile.id, payload);
  return {
    resources: data.resources || [],
    missing: [],
    folderMode,
    next_cursor: data.next_cursor || null,
    total_count: data.total_count ?? (data.resources || []).length,
  };
}

function printHelp() {
  console.log(`altcld — CLI for the alt.cld API (auto-detects 127.0.0.1:4310 or :4311, or $ALTCLD_URL)

Global flags:
  --json           Emit machine-readable JSON
  --token <value>  Bearer token for password-protected instances (or $ALTCLD_TOKEN)

Commands:
  health
  accounts        [--active-only]
  creds           --account <name> --reveal [--env]
  update-account  --account <name> [--label <str>] [--email <str>] [--disable | --enable]
  usage           [--account <name> | --all] [--refresh] [--date <dd-mm-yyyy>]
  folder-mode     --account <name>
  folders         [--account <name>] [--folder <path>]
  create-folder   --account <name> --folder <path>
  delete-folder   --account <name> --folder <path> [--yes]
  search          [--account <name>] [--folder <path>] [--query <text>] [--type image|video|raw]
                  [--format <ext>] [--expression <expr>] [--max <1-500>] [--cursor <token>]
  urls            [--account <name>] (--public-ids a,b | --folder <path> | --expression <expr>)
                  [--transform <chain>] [--download] [--output text|json|csv] [--max <1-500>]
  upload-file     --account <name> --file <path> [--folder <path>] [--public-id <id>]
                  [--resource-type auto|image|video|raw] [--overwrite --yes]
  upload-url      --account <name> --url <url> [--folder <path>] [--public-id <id>]
                  [--resource-type auto|image|video|raw] [--overwrite --yes]
  generate        --account <name> --prompt <text> [--ref-id <asset_id>]... [--ref-url <url>]...
                  [--folder <path>] [--public-id <id>]
                  [--auto economy|balanced|quality|economy_fast|balanced_fast|quality_fast]
                  [--family nano-banana --tier premium | --model-id <exact_id>]
                  [--aspect 1:1] [--resolution 1K] [--width <px> --height <px>]
                  [--format png|jpeg|webp] [--seed <int>] [--temporary] [--no-history]
  costs           (observed generation credit costs from recorded history across accounts)
  transform       --account <name> --public-id <id> --transform <chain> [--format original|webp|png]
                  [--resource-type image|video] (--to <new_id> [--folder <path>] | --overwrite [--yes])
  bulk-transform  --account <name> (--public-ids a,b | --public-id <id>... | --folder <path> | --expression <expr>)
                  --transform <chain> [--format original|webp|png] [--suffix <str> | --overwrite]
                  [--max <1-500>] [--yes]   (dry-run unless --yes is passed)
  move            --account <name> --public-id <id> --folder <path> [--resource-type image|video|raw] [--delivery-type upload]
  rename          --account <name> --from <id> --to <id> [--resource-type image|video|raw]
  delete          --account <name> (--public-ids a,b | --public-id <id>...) [--resource-type image|video|raw] [--yes]
  invalidate      --account <name> (--url <url>... | --file <urls.txt>)
  history         [--account <name>]`);
}

async function main() {
  const { command, flags } = parseArgs(process.argv.slice(2));
  const asJson = hasFlag(flags, 'json');
  authToken = strFlag(flags, 'token')
    || process.env.ALTCLD_TOKEN?.trim()
    || process.env.ALTCLD_API_TOKEN?.trim()
    || process.env.ALTCLD_AUTH_PASSWORD?.trim()
    || '';
  if (!command || command === 'help' || hasFlag(flags, 'help')) {
    printHelp();
    return;
  }

  const { base, health } = await detectBaseUrl();

  switch (command) {
    case 'health': {
      const out = { url: base, ...health };
      if (asJson) console.log(JSON.stringify(out, null, 2));
      else {
        const storage = health.storage ? `, storage: ${health.storage}` : '';
        console.log(`OK ${base} (database: ${health.database || 'unknown'}${storage})`);
      }
      return;
    }

    case 'accounts': {
      let profiles = (await api(base, '/api/cloud-profiles')).map(sanitizeProfile);
      if (hasFlag(flags, 'active-only')) profiles = profiles.filter((p) => !p.is_disabled);
      if (asJson) console.log(JSON.stringify(profiles, null, 2));
      else {
        printTable(
          profiles.map((p) => ({
            default: p.is_default && !p.is_disabled ? '*' : '',
            status: p.is_disabled ? 'disabled' : 'active',
            cloud_name: p.cloud_name,
            label: p.label,
            email: p.email || '-',
            id: p.id,
          })),
          [['default', ''], ['status', 'STATUS'], ['cloud_name', 'CLOUD'], ['label', 'LABEL'], ['email', 'EMAIL'], ['id', 'ID']],
        );
      }
      return;
    }

    case 'creds': {
      if (!hasFlag(flags, 'reveal')) die('Pass --reveal to output API credentials (use --env with shell sourcing or write to a gitignored .env file; do not echo api_secret in chat unless asked).');
      const profile = await resolveProfile(base, strFlag(flags, 'account'), { required: true, allowDisabled: true });
      const creds = profile.api_secret
        ? profile
        : await api(base, `/api/cloud-profiles/${profile.id}/credentials`);
      const cloudinaryUrl = creds.cloudinary_url
        || `cloudinary://${encodeURIComponent(creds.api_key)}:${encodeURIComponent(creds.api_secret)}@${encodeURIComponent(creds.cloud_name)}`;
      if (creds.is_disabled) {
        console.error(`Warning: account "${creds.label}" (${creds.cloud_name}) is currently disabled in alt.cld.`);
      }
      if (hasFlag(flags, 'env')) {
        console.log(`CLOUDINARY_CLOUD_NAME=${creds.cloud_name}`);
        console.log(`CLOUDINARY_API_KEY=${creds.api_key}`);
        console.log(`CLOUDINARY_API_SECRET=${creds.api_secret}`);
        console.log(`CLOUDINARY_URL=${cloudinaryUrl}`);
        return;
      }
      const out = {
        id: creds.id,
        label: creds.label,
        cloud_name: creds.cloud_name,
        email: creds.email ?? null,
        is_default: Boolean(creds.is_default),
        is_disabled: Boolean(creds.is_disabled),
        api_key: creds.api_key,
        api_secret: creds.api_secret,
        cloudinary_url: cloudinaryUrl,
      };
      if (asJson) console.log(JSON.stringify(out, null, 2));
      else {
        console.log(`label:          ${out.label}`);
        console.log(`cloud_name:     ${out.cloud_name}`);
        if (out.email) console.log(`email:          ${out.email}`);
        if (out.is_disabled) console.log('status:         disabled');
        console.log(`api_key:        ${out.api_key}`);
        console.log(`api_secret:     ${out.api_secret}`);
        console.log(`cloudinary_url: ${out.cloudinary_url}`);
      }
      return;
    }

    case 'update-account': {
      const profile = await resolveProfile(base, strFlag(flags, 'account'), { required: true, allowDisabled: true });
      const patch = {};
      if (hasFlag(flags, 'disable') && hasFlag(flags, 'enable')) die('Use either --disable or --enable, not both.');
      if (hasFlag(flags, 'disable')) patch.is_disabled = true;
      if (hasFlag(flags, 'enable')) patch.is_disabled = false;
      if (Object.hasOwn(flags, 'label')) patch.label = strFlag(flags, 'label');
      if (Object.hasOwn(flags, 'email')) patch.email = flags.email === '' ? null : strFlag(flags, 'email', '');
      if (!Object.keys(patch).length) die('Provide --label, --email, --disable, or --enable.');
      const updated = sanitizeProfile(await api(base, `/api/cloud-profiles/${profile.id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }));
      if (asJson) console.log(JSON.stringify(updated, null, 2));
      else console.log(`Updated ${updated.cloud_name} (${updated.label}) — status: ${updated.is_disabled ? 'disabled' : 'active'}, email: ${updated.email || '(none)'}`);
      return;
    }

    case 'usage': {
      const refresh = hasFlag(flags, 'refresh');
      const date = strFlag(flags, 'date');
      if (hasFlag(flags, 'all')) {
        const profiles = await api(base, '/api/cloud-profiles');
        const activeProfiles = profiles.filter((p) => !p.is_disabled);
        const disabledProfiles = profiles.filter((p) => p.is_disabled);
        const rows = await mapConcurrent(activeProfiles, 4, async (p) => {
          try {
            const u = await cld(base, 'usage', p.id, { refresh, ...(date ? { date } : {}) }, 20_000);
            return { ok: true, ...summarizeUsage(p, u) };
          } catch (error) {
            return { ok: false, id: p.id, label: p.label, cloud_name: p.cloud_name, email: p.email ?? null, error: error.message };
          }
        });
        if (asJson) {
          console.log(JSON.stringify([
            ...rows,
            ...disabledProfiles.map((p) => ({ ok: false, disabled: true, skipped: true, id: p.id, label: p.label, cloud_name: p.cloud_name, email: p.email ?? null })),
          ], null, 2));
        } else {
          printTable(
            rows.map((r) => ({
              cloud: r.cloud_name,
              label: r.label,
              plan: r.ok ? (r.plan || '-') : 'ERROR',
              used: r.ok && r.credits_used !== null ? `${r.credits_used.toFixed(2)}/${r.credits_limit ?? '?'}` : '-',
              left: r.ok && r.credits_remaining !== null ? r.credits_remaining.toFixed(2) : '-',
              pct: r.ok && r.credits_used_percent !== null ? `${r.credits_used_percent.toFixed(1)}%` : (r.error || '-'),
              gen: r.ok && r.image_generation_remaining !== null && r.image_generation_limit !== null
                ? `${r.image_generation_remaining}/${r.image_generation_limit}`
                : '-',
              storage: r.ok ? formatBytes(r.storage_bytes) : '-',
            })),
            [['cloud', 'CLOUD'], ['label', 'LABEL'], ['plan', 'PLAN'], ['used', 'CREDITS'], ['left', 'LEFT'], ['pct', 'USED%'], ['gen', 'GEN LEFT'], ['storage', 'STORAGE']],
          );
          if (disabledProfiles.length) {
            console.log(`\nSkipped ${disabledProfiles.length} disabled account(s): ${disabledProfiles.map((p) => p.cloud_name).join(', ')}`);
          }
        }
        return;
      }
      const profile = await resolveProfile(base, strFlag(flags, 'account'));
      const usage = await cld(base, 'usage', profile.id, { refresh, ...(date ? { date } : {}) }, 20_000);
      const summary = summarizeUsage(profile, usage);
      if (asJson) console.log(JSON.stringify(summary, null, 2));
      else {
        console.log(`${summary.label} (${summary.cloud_name})${summary.email ? ` · ${summary.email}` : ''}`);
        console.log(`Plan:            ${summary.plan || '-'}`);
        if (summary.credits_used !== null || summary.credits_used_percent !== null) {
          console.log(`Credits:         ${summary.credits_used?.toFixed(2) ?? '-'} / ${summary.credits_limit ?? '-'} (${summary.credits_used_percent?.toFixed(2) ?? '-'}% used, ${summary.credits_remaining?.toFixed(2) ?? '-'} left)`);
        }
        if (summary.image_generation_limit !== null || summary.image_generation_used !== null) {
          console.log(`Gen credits:     ${summary.image_generation_remaining ?? '-'} / ${summary.image_generation_limit ?? '-'} left (${summary.image_generation_used ?? '-'} used)`);
        }
        console.log(`Storage:         ${formatBytes(summary.storage_bytes)}`);
        console.log(`Bandwidth:       ${formatBytes(summary.bandwidth_bytes)}`);
        console.log(`Transformations: ${summary.transformations ?? '-'}`);
        console.log(`Resources:       ${summary.resources ?? '-'}`);
        if (summary.last_updated) console.log(`Updated:         ${summary.last_updated}`);
      }
      return;
    }

    case 'folder-mode': {
      const profile = await resolveProfile(base, strFlag(flags, 'account'), { required: true });
      const data = await cld(base, 'folderMode', profile.id);
      if (asJson) console.log(JSON.stringify({ cloud_name: profile.cloud_name, ...data }, null, 2));
      else console.log(`${profile.cloud_name}: ${data.folder_mode}`);
      return;
    }

    case 'folders': {
      const profile = await resolveProfile(base, strFlag(flags, 'account'));
      const folder = cleanFolder(strFlag(flags, 'folder', ''));
      const data = await cld(base, 'folders', profile.id, folder ? { folder } : {});
      if (asJson) console.log(JSON.stringify(data.folders || [], null, 2));
      else {
        for (const f of data.folders || []) console.log(f.path || f.name);
        if (!(data.folders || []).length) console.log('(no folders)');
      }
      return;
    }

    case 'create-folder': {
      const profile = await resolveProfile(base, strFlag(flags, 'account'), { required: true });
      const folder = cleanFolder(strFlag(flags, 'folder', ''));
      if (!folder) die('--folder is required.');
      const data = await cld(base, 'createFolder', profile.id, { folder });
      if (asJson) console.log(JSON.stringify(data, null, 2));
      else console.log(`Created folder ${folder} in ${profile.cloud_name}`);
      return;
    }

    case 'delete-folder': {
      const profile = await resolveProfile(base, strFlag(flags, 'account'), { required: true });
      const folder = cleanFolder(strFlag(flags, 'folder', ''));
      if (!folder) die('--folder is required.');
      if (!hasFlag(flags, 'yes')) {
        const preview = { dry_run: true, action: 'delete-folder', cloud_name: profile.cloud_name, folder };
        if (asJson) console.log(JSON.stringify(preview, null, 2));
        else console.log(`DRY RUN: would delete empty folder "${folder}" in ${profile.cloud_name}. Re-run with --yes to execute.`);
        return;
      }
      const data = await cld(base, 'deleteFolder', profile.id, { folder });
      if (asJson) console.log(JSON.stringify(data, null, 2));
      else console.log(`Deleted folder ${folder} in ${profile.cloud_name}`);
      return;
    }

    case 'search': {
      const profile = await resolveProfile(base, strFlag(flags, 'account'));
      const result = await fetchAssetsByQuery(base, profile, flags, { allowFormatFilter: true });
      if (asJson) console.log(JSON.stringify(result, null, 2));
      else {
        printTable(
          result.resources.map((a) => ({
            public_id: a.public_id,
            type: a.resource_type,
            fmt: a.format || '-',
            dims: a.width && a.height ? `${a.width}x${a.height}` : '-',
            size: formatBytes(a.bytes),
            folder: assetFolder(a) || '/',
          })),
          [['public_id', 'PUBLIC ID'], ['type', 'TYPE'], ['fmt', 'FMT'], ['dims', 'DIMS'], ['size', 'SIZE'], ['folder', 'FOLDER']],
        );
        console.log(`\nShowing ${result.resources.length} of ${result.total_count}${result.next_cursor ? ` (next_cursor: ${result.next_cursor})` : ''}`);
      }
      return;
    }

    case 'urls': {
      const profile = await resolveProfile(base, strFlag(flags, 'account'));
      const transform = strFlag(flags, 'transform', '');
      const download = hasFlag(flags, 'download');
      const output = strFlag(flags, 'output', asJson ? 'json' : 'text');
      const { resources, missing } = await fetchAssetsByQuery(base, profile, flags, { allowFormatFilter: true });
      const rows = resources.map((a) => ({
        public_id: a.public_id,
        format: a.format || '',
        resource_type: a.resource_type || 'image',
        width: a.width || null,
        height: a.height || null,
        bytes: a.bytes || null,
        url: buildDeliveryUrl({
          cloud_name: profile.cloud_name,
          public_id: a.public_id,
          resource_type: a.resource_type || 'image',
          format: a.format,
          version: a.version,
        }, { transform, download }),
      }));
      if (output === 'json') {
        console.log(JSON.stringify({ cloud_name: profile.cloud_name, count: rows.length, missing, items: rows }, null, 2));
      } else if (output === 'csv') {
        const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
        console.log(['public_id', 'resource_type', 'format', 'width', 'height', 'bytes', 'url'].join(','));
        for (const r of rows) console.log([r.public_id, r.resource_type, r.format, r.width, r.height, r.bytes, r.url].map(esc).join(','));
      } else {
        for (const r of rows) console.log(r.url);
      }
      if (missing.length) console.error(`Warning: ${missing.length} public_id(s) not found: ${missing.join(', ')}`);
      return;
    }

    case 'upload-file':
    case 'upload-url': {
      const profile = await resolveProfile(base, strFlag(flags, 'account'), { required: true });
      const overwrite = hasFlag(flags, 'overwrite');
      if (overwrite && !hasFlag(flags, 'yes')) die('--overwrite requires --yes.');
      const folder = Object.hasOwn(flags, 'folder') ? cleanFolder(strFlag(flags, 'folder', '')) : undefined;
      const customId = strFlag(flags, 'public-id')?.replace(/^\/+|\/+$/g, '');
      const rt = strFlag(flags, 'resource-type', 'auto');
      const { folder_mode: mode } = await cld(base, 'folderMode', profile.id);

      let targetId = customId;
      let signFolder = mode === 'dynamic' ? folder : undefined;
      if (targetId && mode === 'fixed' && folder && !targetId.startsWith(`${folder}/`)) {
        targetId = `${folder}/${targetId}`;
      } else if (!targetId && mode === 'fixed' && folder) {
        signFolder = folder;
      }

      if (targetId && !overwrite) {
        const sourceName = command === 'upload-file' ? strFlag(flags, 'file') : listFlag(flags, 'url')[0];
        const checkRt = rt === 'auto' ? resourceTypeFromName(sourceName) : rt;
        const { existing } = await cld(base, 'checkExists', profile.id, {
          ids: [{ public_id: targetId, resource_type: checkRt }],
        });
        if (existing?.length) {
          die(`Asset "${targetId}" already exists in ${profile.cloud_name}. Choose another --public-id or pass --overwrite --yes.`);
        }
      }

      let result;
      if (command === 'upload-url') {
        const remoteUrls = listFlag(flags, 'url');
        if (remoteUrls.length !== 1) die('Provide exactly one --url.');
        result = await cld(base, 'uploadUrl', profile.id, {
          url: remoteUrls[0],
          resource_type: rt,
          ...(signFolder !== undefined ? { folder: signFolder } : {}),
          ...(targetId ? { public_id: targetId } : {}),
          overwrite,
          ...(overwrite ? { invalidate: true } : {}),
        }, 120_000);
      } else {
        const filePath = strFlag(flags, 'file');
        if (!filePath) die('--file is required.');
        const bytes = await readFile(filePath);
        const filename = basename(filePath);
        // When --public-id is omitted, let Cloudinary assign use_filename + unique_filename
        // instead of passing public_id (which would disable unique_filename suffixing).
        const signData = await cld(base, 'signUpload', profile.id, {
          ...(signFolder !== undefined ? { folder: signFolder } : {}),
          ...(targetId ? { public_id: targetId, use_filename: false, unique_filename: false } : { use_filename: true, unique_filename: !overwrite }),
          overwrite,
          ...(overwrite ? { invalidate: true } : {}),
        });
        const form = new FormData();
        form.append('file', new Blob([bytes]), filename);
        form.append('api_key', signData.api_key);
        form.append('timestamp', String(signData.timestamp));
        form.append('signature', signData.signature);
        for (const key of ['folder', 'asset_folder', 'public_id', 'overwrite', 'invalidate', 'use_filename', 'unique_filename']) {
          if (signData[key] !== undefined) form.append(key, String(signData[key]));
        }
        const upRes = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(signData.cloud_name)}/${rt}/upload`, {
          method: 'POST',
          body: form,
          signal: AbortSignal.timeout(180_000),
        });
        result = await upRes.json().catch(() => ({}));
        if (!upRes.ok) die(result?.error?.message || `Upload failed (${upRes.status}).`);
      }

      if (asJson) console.log(JSON.stringify(result, null, 2));
      else console.log(`Uploaded ${result.public_id} (${result.format || result.resource_type}, ${formatBytes(result.bytes)})\n${result.secure_url}`);
      return;
    }

    case 'generate': {
      const profile = await resolveProfile(base, strFlag(flags, 'account'), { required: true });
      const prompt = strFlag(flags, 'prompt', '').trim();
      if (!prompt) die('--prompt is required.');
      const refIds = listFlag(flags, 'ref-id');
      const refUrls = listFlag(flags, 'ref-url');
      const refs = [
        ...refIds.map((asset_id) => ({ source_type: 'managed_asset', asset_id })),
        ...refUrls.map((url) => ({ source_type: 'url', url })),
      ];
      const autoPref = strFlag(flags, 'auto');
      const explicitFamily = strFlag(flags, 'family');
      const explicitTier = strFlag(flags, 'tier');
      const modelId = strFlag(flags, 'model-id');
      const allowedAuto = new Set(['economy', 'balanced', 'quality', 'economy_fast', 'balanced_fast', 'quality_fast']);
      if (autoPref) {
        if (!allowedAuto.has(autoPref)) {
          die(`Invalid --auto value "${autoPref}". Allowed: ${[...allowedAuto].join(', ')}.`);
        }
        if (modelId || explicitFamily || explicitTier) {
          die('--auto cannot be combined with --model-id, --family, or --tier.');
        }
      }
      const family = explicitFamily || 'nano-banana';
      const tier = explicitTier || 'premium';
      const width = strFlag(flags, 'width');
      const height = strFlag(flags, 'height');
      const aspect = strFlag(flags, 'aspect', '1:1');
      const resolution = strFlag(flags, 'resolution', '1K');
      const format = strFlag(flags, 'format', 'png');
      const seed = strFlag(flags, 'seed');
      const temporary = hasFlag(flags, 'temporary');
      const folder = Object.hasOwn(flags, 'folder') ? cleanFolder(strFlag(flags, 'folder', '')) : undefined;
      const defaultName = `generated-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}`;
      const rawName = (strFlag(flags, 'public-id') || defaultName).replace(/^\/+|\/+$/g, '');
      const { folder_mode: mode } = await cld(base, 'folderMode', profile.id);
      const targetPublicId = folder && !rawName.startsWith(`${folder}/`) && mode !== 'dynamic' ? `${folder}/${rawName}` : rawName;

      const model = autoPref
        ? { mode: 'auto', preference: autoPref }
        : modelId
          ? { id: modelId }
          : { family, tier };

      const payload = {
        prompt,
        model,
        image_size: width && height
          ? { width: Number(width), height: Number(height) }
          : { aspect_ratio: aspect, resolution },
        target: temporary ? { target_type: 'temporary' } : { target_type: 'managed_asset', public_id: targetPublicId },
      };
      const omitFormat = !autoPref && (
        (!modelId && family === 'recraft')
        || /^(?:recraft|seedream-5-lite)/i.test(modelId || '')
      );
      if (!omitFormat) payload.format = format;
      if (seed !== undefined && seed !== '') payload.seed = Number(seed);
      if (refs.length) payload.reference_images = refs;

      const data = await cld(base, 'generateImage', profile.id, { payload }, 310_000);
      const gen = data?.data?.assets?.[0];
      if (!gen?.storage?.secure_url) die('Image generation returned no asset.');
      const storage = gen.storage;
      const managed = storage.storage_type === 'managed_asset';
      const quotaInfo = data?.limits?.addons_quota?.find((q) => q.type === 'image_generation') || null;
      const creditsUsed = Number.isFinite(quotaInfo?.used_by_request) && quotaInfo.used_by_request > 0
        ? quotaInfo.used_by_request
        : null;
      let folderWarning = null;
      if (managed && mode === 'dynamic' && folder !== undefined) {
        try {
          await cld(base, 'move', profile.id, { public_id: storage.public_id, resource_type: 'image', folder });
        } catch (error) {
          folderWarning = `Generated, but moving to folder "${folder}" failed: ${error.message}`;
        }
      }

      const autoBase = autoPref ? autoPref.replace(/_fast$/, '') : null;
      const autoFast = Boolean(autoPref && autoPref.endsWith('_fast'));
      const historyChoice = autoBase
        ? `auto:${autoBase}`
        : modelId
          ? `id:${modelId.replace(/-edit$/, '')}`
          : `${family}:${tier}`;

      if (!hasFlag(flags, 'no-history')) {
        await api(base, '/api/generations', {
          method: 'POST',
          body: JSON.stringify({
            profileId: profile.id,
            prompt,
            settings: {
              choice: historyChoice,
              pinned: Boolean(modelId),
              autoFast,
              sizeMode: width && height ? 'pixels' : 'ratio',
              aspectRatio: aspect,
              resolution,
              width: width || '1024',
              height: height || '1024',
              format,
              seed: seed ?? '',
              refs: refs.map((r) => (r.source_type === 'managed_asset' ? { kind: 'asset', asset_id: r.asset_id } : { kind: 'url', url: r.url })),
            },
            result: {
              managed,
              model_id: gen.model?.id || null,
              public_id: storage.public_id || null,
              asset_id: storage.asset_id || null,
              secure_url: storage.secure_url,
              width: gen.width,
              height: gen.height,
              bytes: gen.bytes,
              format: gen.format,
              seed: gen.seed,
              credits_used: creditsUsed,
              expires_at: storage.expires_at || null,
            },
          }),
        }).catch(() => {});
      }

      const out = {
        cloud_name: profile.cloud_name,
        managed,
        folder_mode: mode,
        folder: managed && mode === 'dynamic' && folder !== undefined && !folderWarning ? folder : assetFolder({ public_id: storage.public_id }),
        folder_warning: folderWarning,
        model_id: gen.model?.id || null,
        credits_used: creditsUsed,
        quota_remaining: Number.isFinite(quotaInfo?.remaining) ? quotaInfo.remaining : null,
        quota_limit: Number.isFinite(quotaInfo?.limit) ? quotaInfo.limit : null,
        asset: {
          asset_id: storage.asset_id || null,
          public_id: storage.public_id || null,
          version: storage.version || null,
          secure_url: storage.secure_url,
          width: gen.width,
          height: gen.height,
          format: gen.format,
          bytes: gen.bytes,
          seed: gen.seed ?? null,
          expires_at: storage.expires_at || null,
        },
        limits: data?.limits || null,
      };
      if (asJson) console.log(JSON.stringify(out, null, 2));
      else {
        console.log(`Generated ${out.asset.public_id || '(temporary)'} via ${out.model_id || (autoPref ? `auto:${autoPref}` : modelId || `${family}:${tier}`)} (${out.asset.width}x${out.asset.height} ${out.asset.format}, ${formatBytes(out.asset.bytes)})`);
        if (creditsUsed !== null) {
          const leftStr = out.quota_remaining !== null && out.quota_limit !== null
            ? ` (${out.quota_remaining}/${out.quota_limit} left)`
            : '';
          console.log(`credits:  ${creditsUsed} gen credit${creditsUsed === 1 ? '' : 's'}${leftStr}`);
        }
        if (out.asset.asset_id) console.log(`asset_id: ${out.asset.asset_id}`);
        console.log(`url:      ${out.asset.secure_url}`);
        if (folderWarning) console.error(`Warning: ${folderWarning}`);
      }
      return;
    }

    case 'costs': {
      const data = await api(base, '/api/generations/costs');
      const samples = Array.isArray(data?.samples) ? data.samples : [];
      const groups = new Map();
      for (const s of samples) {
        const model = s.model_id || s.choice || '(unknown)';
        const mode = s.is_edit ? 'edit' : 't2i';
        const res = s.size_mode === 'pixels' && s.width && s.height
          ? `${s.width}x${s.height}`
          : (s.resolution || '-');
        const key = `${model}|${mode}|${res}`;
        const cost = Number(s.credits_used);
        if (!Number.isFinite(cost) || cost <= 0) continue;
        const cur = groups.get(key);
        if (!cur) {
          groups.set(key, { model, mode, res, min: cost, max: cost, last: cost, runs: 1 });
        } else {
          cur.min = Math.min(cur.min, cost);
          cur.max = Math.max(cur.max, cost);
          cur.runs += 1;
        }
      }
      const rows = [...groups.values()].sort((a, b) => a.model.localeCompare(b.model) || a.res.localeCompare(b.res));
      if (asJson) console.log(JSON.stringify({ summary: rows, sample_count: samples.length }, null, 2));
      else {
        printTable(
          rows.map((r) => ({
            model: r.model,
            mode: r.mode,
            res: r.res,
            credits: r.min === r.max ? `${r.last} cr` : `${r.min}-${r.max} cr (last ${r.last})`,
            runs: r.runs,
          })),
          [['model', 'MODEL'], ['mode', 'MODE'], ['res', 'SIZE'], ['credits', 'OBSERVED'], ['runs', 'RUNS']],
        );
      }
      return;
    }

    case 'transform': {
      const profile = await resolveProfile(base, strFlag(flags, 'account'), { required: true });
      const sourceId = listFlag(flags, 'public-id')[0];
      if (!sourceId) die('--public-id is required.');
      const rawTransform = strFlag(flags, 'transform', '');
      const rt = strFlag(flags, 'resource-type', 'image');
      const outputFormat = strFlag(flags, 'format', 'original');
      const overwrite = hasFlag(flags, 'overwrite');
      const toId = strFlag(flags, 'to');
      if (!overwrite && !toId) die('Pass --to <new_public_id> to save a copy, or --overwrite --yes to replace in place.');
      const plan = rt === 'image'
        ? planStoredTransform(rawTransform, outputFormat)
        : { storedTransform: rawTransform.trim(), effectiveChain: rawTransform.trim(), outputFormat: 'original', hasAutoFormat: false };
      if (!plan.storedTransform) die('--transform is required.');
      const targetId = overwrite ? sourceId : toId.replace(/^\/+|\/+$/g, '');
      const { folder_mode: mode } = await cld(base, 'folderMode', profile.id);
      let folder = Object.hasOwn(flags, 'folder') ? cleanFolder(strFlag(flags, 'folder', '')) : undefined;

      if (overwrite && !hasFlag(flags, 'yes')) {
        const preview = {
          dry_run: true,
          action: 'transform-overwrite',
          cloud_name: profile.cloud_name,
          source_public_id: sourceId,
          stored_transform: plan.storedTransform,
          effective_chain: plan.effectiveChain,
          output_format: plan.outputFormat,
          stripped_f_auto: plan.hasAutoFormat,
          preview_url: buildDeliveryUrl({ cloud_name: profile.cloud_name, public_id: sourceId, resource_type: rt }, { transform: plan.effectiveChain }),
        };
        if (asJson) console.log(JSON.stringify(preview, null, 2));
        else {
          console.log(`DRY RUN: would overwrite ${sourceId} in ${profile.label} (${profile.cloud_name}) with "${plan.effectiveChain}".`);
          console.log(`Preview: ${preview.preview_url}`);
          console.log('Re-run with --yes to execute.');
        }
        return;
      }

      if (mode === 'dynamic' && folder === undefined) {
        const { resources } = await fetchAssetsByQuery(base, profile, { 'public-id': [sourceId] });
        if (resources[0]) folder = assetFolder(resources[0]);
      }

      const result = await cld(base, 'applyTransform', profile.id, {
        source_public_id: sourceId,
        public_id: targetId,
        resource_type: rt,
        transformation: plan.storedTransform,
        ...(rt === 'image' ? { output_format: plan.outputFormat } : {}),
        ...(mode === 'dynamic' && folder !== undefined ? { folder } : {}),
        overwrite,
      }, 120_000);
      if (asJson) console.log(JSON.stringify(result, null, 2));
      else console.log(`${overwrite ? 'Overwrote' : 'Saved'} ${result.public_id} (${result.width}x${result.height} ${result.format}, ${formatBytes(result.bytes)})\n${result.secure_url}`);
      return;
    }

    case 'bulk-transform': {
      const profile = await resolveProfile(base, strFlag(flags, 'account'), { required: true });
      const rawTransform = strFlag(flags, 'transform', '');
      if (!rawTransform.trim()) die('--transform is required.');
      const outputFormat = strFlag(flags, 'format', 'original');
      const overwrite = hasFlag(flags, 'overwrite');
      const suffix = strFlag(flags, 'suffix');
      if (!overwrite && !suffix) die('Specify --suffix <str> (to save copies) or --overwrite (to replace originals in place).');
      if (overwrite && suffix) die('Use either --overwrite or --suffix, not both.');
      const hasSelector = collectPublicIds(flags).length > 0 || Object.hasOwn(flags, 'folder') || Boolean(strFlag(flags, 'expression'));
      if (!hasSelector) die('Select targets with --public-ids, --public-id, --folder, or --expression.');

      const plan = planStoredTransform(rawTransform, outputFormat);
      const { resources, missing, folderMode } = await fetchAssetsByQuery(base, profile, flags);
      const images = resources.filter(isImageAsset);
      const nonImages = resources.filter((a) => !isImageAsset(a));
      const eligible = images.filter((a) => !a.type || a.type === 'upload');
      const ineligible = images.filter((a) => a.type && a.type !== 'upload');

      const warnings = [];
      if (plan.hasAutoFormat) warnings.push('f_auto was stripped because it only applies to delivery URLs.');
      if (nonImages.length) warnings.push(`${nonImages.length} non-image asset(s) skipped.`);
      if (ineligible.length) warnings.push(`${ineligible.length} non-upload delivery-type asset(s) skipped.`);
      if (missing.length) warnings.push(`${missing.length} requested public_id(s) not found in search.`);

      const items = eligible.map((a) => {
        const fromFmt = normalizeFmt(a.format);
        const toFmt = targetFmt(a, plan);
        const targetId = overwrite ? a.public_id : `${a.public_id}${suffix}`;
        return {
          asset: a,
          public_id: a.public_id,
          target_public_id: targetId,
          from_format: fromFmt,
          to_format: toFmt,
          format_changed: Boolean(fromFmt && toFmt && fromFmt !== toFmt),
          bytes: a.bytes ?? null,
          dimensions: a.width && a.height ? `${a.width}x${a.height}` : null,
          preview_url: buildDeliveryUrl({
            cloud_name: profile.cloud_name,
            public_id: a.public_id,
            resource_type: 'image',
            format: a.format,
            version: a.version,
          }, { transform: plan.effectiveChain }),
        };
      });
      const formatChanges = items.filter((i) => i.format_changed).length;
      if (formatChanges) warnings.push(`${formatChanges} asset(s) will change stored format (hardcoded file extensions may change).`);
      if (plan.hasBgRemoval && items.some((i) => i.to_format === 'jpg')) {
        warnings.push('One or more JPEG assets keep JPG output and will lose transparency; use --format png or webp.');
      }

      if (!hasFlag(flags, 'yes') || hasFlag(flags, 'dry-run')) {
        const preview = {
          dry_run: true,
          mode: overwrite ? 'overwrite' : 'copy',
          account: { label: profile.label, cloud_name: profile.cloud_name, folder_mode: folderMode },
          stored_transform: plan.storedTransform,
          effective_chain: plan.effectiveChain,
          output_format: plan.outputFormat,
          count: items.length,
          warnings,
          skipped_ineligible: ineligible.map((a) => ({ public_id: a.public_id, type: a.type })),
          missing,
          items: items.map(({ asset: _asset, ...rest }) => rest),
        };
        if (asJson) console.log(JSON.stringify(preview, null, 2));
        else {
          console.log(`DRY RUN (${preview.mode.toUpperCase()}) — ${profile.label} (${profile.cloud_name})`);
          console.log(`Transform: ${plan.effectiveChain} (output_format: ${plan.outputFormat})`);
          console.log(`Targets:   ${items.length} eligible image(s)`);
          for (const w of warnings) console.log(`Warning:   ${w}`);
          console.log('');
          printTable(
            items.map((i) => ({
              public_id: i.public_id,
              target: overwrite ? '(overwrite)' : i.target_public_id,
              fmt: i.format_changed ? `${i.from_format}->${i.to_format}` : (i.from_format || '-'),
              dims: i.dimensions || '-',
              size: formatBytes(i.bytes),
              preview: i.preview_url,
            })),
            [['public_id', 'PUBLIC ID'], ['target', 'TARGET'], ['fmt', 'FMT'], ['dims', 'DIMS'], ['size', 'SIZE'], ['preview', 'PREVIEW URL']],
          );
          console.log('\nNo changes made. Review the plan and re-run with --yes to execute.');
        }
        return;
      }

      const results = [];
      let succeeded = 0;
      let failed = 0;
      let totalBefore = 0;
      let totalAfter = 0;
      for (const item of items) {
        try {
          const res = await cld(base, 'applyTransform', profile.id, {
            source_public_id: item.public_id,
            public_id: item.target_public_id,
            folder: folderMode === 'dynamic' ? assetFolder(item.asset) : undefined,
            transformation: plan.storedTransform,
            output_format: plan.outputFormat,
            overwrite,
            resource_type: 'image',
          }, 120_000);
          succeeded += 1;
          totalBefore += Number(item.bytes) || 0;
          totalAfter += Number(res.bytes) || 0;
          results.push({
            public_id: item.public_id,
            target_public_id: res.public_id,
            status: 'ok',
            before_bytes: item.bytes,
            after_bytes: res.bytes,
            delta: formatDelta(item.bytes, res.bytes),
            format: res.format,
            dimensions: res.width && res.height ? `${res.width}x${res.height}` : null,
            secure_url: res.secure_url,
          });
        } catch (error) {
          failed += 1;
          results.push({ public_id: item.public_id, status: 'error', error: error.message });
        }
      }
      const summary = {
        mode: overwrite ? 'overwrite' : 'copy',
        cloud_name: profile.cloud_name,
        succeeded,
        failed,
        total_before_bytes: totalBefore,
        total_after_bytes: totalAfter,
        total_delta: formatDelta(totalBefore, totalAfter),
        results,
      };
      if (asJson) console.log(JSON.stringify(summary, null, 2));
      else {
        console.log(`Done: ${succeeded} succeeded, ${failed} failed (${formatBytes(totalBefore)} -> ${formatBytes(totalAfter)}${summary.total_delta ? `, ${summary.total_delta}` : ''})`);
        for (const r of results) {
          if (r.status === 'ok') {
            console.log(`  OK   ${r.target_public_id}  ${r.format} ${r.dimensions || ''}  ${formatBytes(r.before_bytes)} -> ${formatBytes(r.after_bytes)}${r.delta ? ` (${r.delta})` : ''}`);
          } else {
            console.log(`  FAIL ${r.public_id}  ${r.error}`);
          }
        }
      }
      if (failed > 0) process.exitCode = 1;
      return;
    }

    case 'move': {
      const profile = await resolveProfile(base, strFlag(flags, 'account'), { required: true });
      const publicId = listFlag(flags, 'public-id')[0];
      if (!publicId) die('--public-id is required.');
      if (!Object.hasOwn(flags, 'folder')) die('--folder is required (use --folder "" for root).');
      const targetFolder = cleanFolder(flags.folder === true ? '' : flags.folder);
      const rt = strFlag(flags, 'resource-type', 'image');
      const { folder_mode: mode } = await cld(base, 'folderMode', profile.id);
      if (mode === 'dynamic') {
        const res = await cld(base, 'move', profile.id, {
          public_id: publicId,
          folder: targetFolder,
          resource_type: rt,
          type: strFlag(flags, 'delivery-type', 'upload'),
        });
        if (asJson) console.log(JSON.stringify(res, null, 2));
        else console.log(`Moved ${publicId} -> ${targetFolder || '/'} (dynamic folder)`);
      } else {
        const name = publicId.split('/').pop();
        const toId = targetFolder ? `${targetFolder}/${name}` : name;
        if (toId === publicId) {
          console.log(`${publicId} is already in ${targetFolder || '/'}.`);
          return;
        }
        const res = await cld(base, 'rename', profile.id, {
          from_public_id: publicId,
          to_public_id: toId,
          resource_type: rt,
        });
        if (asJson) console.log(JSON.stringify(res, null, 2));
        else console.log(`Moved ${publicId} -> ${toId} (fixed folder rename)`);
      }
      return;
    }

    case 'rename': {
      const profile = await resolveProfile(base, strFlag(flags, 'account'), { required: true });
      const fromId = strFlag(flags, 'from');
      const toId = strFlag(flags, 'to');
      if (!fromId || !toId) die('--from and --to are required.');
      const res = await cld(base, 'rename', profile.id, {
        from_public_id: fromId,
        to_public_id: toId,
        resource_type: strFlag(flags, 'resource-type', 'image'),
      });
      if (asJson) console.log(JSON.stringify(res, null, 2));
      else console.log(`Renamed ${fromId} -> ${toId}`);
      return;
    }

    case 'delete': {
      const profile = await resolveProfile(base, strFlag(flags, 'account'), { required: true });
      const ids = collectPublicIds(flags);
      if (!ids.length) die('Provide --public-id or --public-ids.');
      const rt = strFlag(flags, 'resource-type', 'image');
      if (!hasFlag(flags, 'yes')) {
        const preview = { dry_run: true, action: 'delete', cloud_name: profile.cloud_name, resource_type: rt, count: ids.length, public_ids: ids };
        if (asJson) console.log(JSON.stringify(preview, null, 2));
        else {
          console.log(`DRY RUN: would permanently delete ${ids.length} ${rt} asset(s) from ${profile.label} (${profile.cloud_name}):`);
          for (const id of ids) console.log(`  - ${id}`);
          console.log('Re-run with --yes to execute.');
        }
        return;
      }
      const res = await cld(base, 'delete', profile.id, { public_ids: ids, resource_type: rt });
      if (asJson) console.log(JSON.stringify(res, null, 2));
      else console.log(`Deleted ${ids.length} ${rt} asset(s) from ${profile.cloud_name}.`);
      return;
    }

    case 'invalidate': {
      const profile = await resolveProfile(base, strFlag(flags, 'account'), { required: true });
      const urls = [...listFlag(flags, 'url')];
      const filePath = strFlag(flags, 'file');
      if (filePath) {
        const text = await readFile(filePath, 'utf8');
        for (const line of text.split(/\r?\n/)) {
          const trimmed = line.trim();
          if (trimmed && !trimmed.startsWith('#')) urls.push(trimmed);
        }
      }
      if (!urls.length) die('Provide at least one --url (repeatable) or --file <urls.txt>.');
      const res = await cld(base, 'invalidateUrls', profile.id, { urls });
      if (asJson) console.log(JSON.stringify(res, null, 2));
      else {
        for (const r of res.results || []) {
          console.log(`${r.success ? 'OK  ' : 'FAIL'} ${r.url}${r.error ? ` — ${r.error}` : ''}`);
        }
      }
      return;
    }

    case 'history': {
      const profile = await resolveProfile(base, strFlag(flags, 'account'), { allowDisabled: true });
      const rows = await api(base, `/api/generations?profileId=${encodeURIComponent(profile.id)}`);
      if (asJson) console.log(JSON.stringify(rows, null, 2));
      else {
        printTable(
          rows.map((r) => ({
            date: String(r.created_date || '').slice(0, 19).replace('T', ' '),
            model: r.result?.model_id || '-',
            credits: Number.isFinite(Number(r.result?.credits_used)) && Number(r.result?.credits_used) > 0
              ? `${r.result.credits_used} cr`
              : '-',
            public_id: r.result?.public_id || '(temp)',
            prompt: String(r.prompt || '').slice(0, 56),
          })),
          [['date', 'DATE'], ['model', 'MODEL'], ['credits', 'CREDITS'], ['public_id', 'PUBLIC ID'], ['prompt', 'PROMPT']],
        );
      }
      return;
    }

    default:
      die(`Unknown command "${command}". Run with --help.`);
  }
}

main().catch((error) => die(error?.message || String(error)));
