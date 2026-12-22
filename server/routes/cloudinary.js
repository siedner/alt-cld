import { createHash } from 'node:crypto';
import { Router } from 'express';
import { pool } from '../db.js';
import { decryptSecret } from '../crypto.js';
import { getFolderMode, uploadFolderParams } from '../cloudinary-folder-mode.js';
import { getStorageSummary, getUsage, getUsageHistory } from '../cloudinary-usage.js';

const router = Router();
const resourceTypes = new Set(['image', 'video', 'raw']);
const uploadResourceTypes = new Set([...resourceTypes, 'auto']);

function requestError(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function requireString(value, name) {
  if (typeof value !== 'string' || !value) throw requestError(`Missing ${name}.`);
  return value;
}

function resourceType(value, allowAuto = false) {
  const allowed = allowAuto ? uploadResourceTypes : resourceTypes;
  const resolved = value ?? 'image';
  if (!allowed.has(resolved)) throw requestError('Invalid resource_type.');
  return resolved;
}

function withCopySuffix(baseId, suffix, preserveExtension) {
  if (preserveExtension) {
    const slash = baseId.lastIndexOf('/');
    const dot = baseId.lastIndexOf('.');
    if (dot > slash + 1) {
      return `${baseId.slice(0, dot)}${suffix}${baseId.slice(dot)}`;
    }
  }
  return `${baseId}${suffix}`;
}

function copyPrefix(baseId, preserveExtension) {
  if (preserveExtension) {
    const slash = baseId.lastIndexOf('/');
    const dot = baseId.lastIndexOf('.');
    if (dot > slash + 1) return baseId.slice(0, dot);
  }
  return baseId;
}

function signParams(params, apiSecret) {
  const toSign = Object.keys(params)
    .filter((key) => params[key] !== undefined && params[key] !== null && params[key] !== '')
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join('&');
  return createHash('sha1').update(toSign + apiSecret).digest('hex');
}

function basicAuth(apiKey, apiSecret) {
  return `Basic ${Buffer.from(`${apiKey}:${apiSecret}`, 'utf8').toString('base64')}`;
}

function parseCloudinaryUrl(url) {
  const match = url.match(/^https?:\/\/res\.cloudinary\.com\/([^/]+)\/([^/]+)\/([^/]+)\/(.+)$/i);
  if (!match) return null;
  const [, cloud_name, resource_type, type, rest] = match;
  const segments = rest.split('/');
  const transformParts = [];
  while (segments.length > 1 && /^[a-z]{1,3}_[^/]+(,[a-z]{1,3}_[^,/]+)*$/i.test(segments[0])) {
    transformParts.push(segments.shift());
  }
  const transformation = transformParts.length ? transformParts.join('/') : null;
  if (segments.length > 1 && /^v\d+$/i.test(segments[0])) segments.shift();
  const publicIdWithExt = segments.join('/');
  const dot = publicIdWithExt.lastIndexOf('.');
  const public_id = dot > 0 ? publicIdWithExt.slice(0, dot) : publicIdWithExt;
  return { cloud_name, resource_type, type, transformation, public_id };
}

function extractErrorMessage(json, status) {
  if (typeof json?.error === 'string' && json.error) return json.error;
  if (typeof json?.error?.message === 'string' && json.error.message) return json.error.message;
  if (typeof json?.errors?.[0]?.message === 'string' && json.errors[0].message) return json.errors[0].message;
  if (typeof json?.detail === 'string' && json.detail) return json.detail;
  if (typeof json?.message === 'string' && json.message) return json.message;
  return `Cloudinary error ${status}`;
}

async function cldFetch(url, options = {}) {
  const { timeout = 60_000, ...fetchOptions } = options;
  let response;
  try {
    response = await fetch(url, { ...fetchOptions, signal: fetchOptions.signal ?? AbortSignal.timeout(timeout) });
  } catch (error) {
    if (error?.name === 'TimeoutError') {
      throw requestError('Cloudinary request timed out — please try again.', 504);
    }
    if (error?.name === 'AbortError') {
      throw error;
    }
    throw requestError(`Could not reach Cloudinary (${error?.cause?.code || error?.message || 'network error'}).`, 502);
  }
  const text = await response.text();
  let json;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { raw: text };
  }
  if (response.status === 401) {
    // Our own 401 means "sign in to alt.cld"; bad Cloudinary keys must not look like that.
    throw requestError(`Cloudinary rejected this account's API key or secret (${extractErrorMessage(json, 401)}).`, 502);
  }
  if (!response.ok) throw requestError(extractErrorMessage(json, response.status), response.status);
  return json;
}

router.post('/', async (request, response, next) => {
  try {
    const { action, profileId } = request.body;
    if (typeof action !== 'string') throw requestError('Missing action.');
    if (typeof profileId !== 'string') throw requestError('Missing profileId.');

    const profileResult = await pool.query('SELECT * FROM cloud_profiles WHERE id = $1', [profileId]);
    if (!profileResult.rowCount) throw requestError('Cloud profile not found.', 404);

    const profile = profileResult.rows[0];
    if (profile.is_disabled) {
      throw requestError(`Cloud account "${profile.label}" is disabled. Re-enable it in Manage accounts to use it.`, 403);
    }
    const { cloud_name: cloudName, api_key: apiKey } = profile;
    const apiSecret = decryptSecret(profile.api_secret);
    const adminBase = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}`;
    const auth = basicAuth(apiKey, apiSecret);
    const jsonHeaders = { Authorization: auth, 'Content-Type': 'application/json' };
    const folderMode = () => getFolderMode(adminBase, auth, cldFetch);
    const uploadFolder = async () => request.body.folder === undefined
      ? {} : uploadFolderParams(await folderMode(), request.body.folder);

    switch (action) {
      case 'folderMode': {
        response.json({ folder_mode: await folderMode() });
        return;
      }
      case 'ping': {
        response.json(await cldFetch(`${adminBase}/ping`, { headers: { Authorization: auth } }));
        return;
      }
      case 'usage': {
        response.json(await getUsage(adminBase, auth, cldFetch, {
          date: request.body.date,
          refresh: request.body.refresh === true,
        }));
        return;
      }
      case 'usageHistory': {
        response.json(await getUsageHistory(adminBase, auth, cldFetch, {
          days: request.body.days,
          refresh: request.body.refresh === true,
        }));
        return;
      }
      case 'storageSummary': {
        response.json(await getStorageSummary(adminBase, auth, cldFetch, {
          refresh: request.body.refresh === true,
        }));
        return;
      }
      case 'transformations': {
        const maxResults = Math.min(Math.max(Number(request.body.max_results ?? 100) || 100, 1), 500);
        const params = new URLSearchParams({ max_results: String(maxResults) });
        if (typeof request.body.next_cursor === 'string' && request.body.next_cursor) {
          params.set('next_cursor', request.body.next_cursor);
        }
        response.json(await cldFetch(`${adminBase}/transformations?${params}`, {
          headers: { Authorization: auth }, timeout: 20_000,
        }));
        return;
      }
      case 'transformationDetail': {
        const transformation = requireString(request.body.transformation, 'transformation');
        const maxResults = Math.min(Math.max(Number(request.body.max_results ?? 50) || 50, 1), 500);
        const params = new URLSearchParams({ transformation, max_results: String(maxResults) });
        if (typeof request.body.next_cursor === 'string' && request.body.next_cursor) {
          params.set('next_cursor', request.body.next_cursor);
        }
        response.json(await cldFetch(`${adminBase}/transformations?${params}`, {
          headers: { Authorization: auth }, timeout: 20_000,
        }));
        return;
      }
      case 'search': {
        const maxResults = Math.min(Math.max(Number(request.body.max_results ?? 60) || 60, 1), 500);
        const payload = {
          expression: typeof request.body.expression === 'string' ? request.body.expression : '',
          max_results: maxResults,
          with_field: ['context', 'metadata'],
        };
        if (request.body.next_cursor) payload.next_cursor = request.body.next_cursor;
        if (request.body.sort_by) payload.sort_by = request.body.sort_by;
        response.json(await cldFetch(`${adminBase}/resources/search`, {
          method: 'POST', headers: jsonHeaders, body: JSON.stringify(payload),
        }));
        return;
      }
      case 'folders': {
        const folder = request.body.folder;
        const url = folder ? `${adminBase}/folders/${encodeURIComponent(folder)}` : `${adminBase}/folders`;
        response.json(await cldFetch(url, { headers: { Authorization: auth } }));
        return;
      }
      case 'createFolder': {
        const folder = requireString(request.body.folder, 'folder');
        response.json(await cldFetch(`${adminBase}/folders/${encodeURIComponent(folder)}`, {
          method: 'POST', headers: { Authorization: auth },
        }));
        return;
      }
      case 'deleteFolder': {
        const folder = requireString(request.body.folder, 'folder');
        response.json(await cldFetch(`${adminBase}/folders/${encodeURIComponent(folder)}`, {
          method: 'DELETE', headers: { Authorization: auth },
        }));
        return;
      }
      case 'rename': {
        const fromPublicId = requireString(request.body.from_public_id, 'from_public_id');
        const toPublicId = requireString(request.body.to_public_id, 'to_public_id');
        const type = resourceType(request.body.resource_type);
        const timestamp = Math.round(Date.now() / 1000);
        const signed = { from_public_id: fromPublicId, to_public_id: toPublicId, overwrite: 'true', timestamp };
        const params = new URLSearchParams({
          from_public_id: fromPublicId, to_public_id: toPublicId, overwrite: 'true', timestamp: String(timestamp), api_key: apiKey,
          signature: signParams(signed, apiSecret),
        });
        response.json(await cldFetch(`${adminBase}/${type}/rename`, {
          method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: params.toString(),
        }));
        return;
      }
      case 'move': {
        const publicId = requireString(request.body.public_id, 'public_id');
        if (typeof request.body.folder !== 'string') throw requestError('Missing folder.');
        if (await folderMode() !== 'dynamic') throw requestError('Use rename to move assets in fixed folder mode.');
        const type = resourceType(request.body.resource_type);
        const deliveryType = request.body.type ?? 'upload';
        if (!['upload', 'private', 'authenticated'].includes(deliveryType)) throw requestError('This delivery type cannot be moved.');
        const params = new URLSearchParams({ asset_folder: request.body.folder });
        response.json(await cldFetch(`${adminBase}/resources/${type}/${deliveryType}/${encodeURIComponent(publicId)}`, {
          method: 'POST', headers: { Authorization: auth, 'Content-Type': 'application/x-www-form-urlencoded' }, body: params.toString(),
        }));
        return;
      }
      case 'delete': {
        const type = resourceType(request.body.resource_type);
        const publicIds = Array.isArray(request.body.public_ids) ? request.body.public_ids : [];
        if (publicIds.some((id) => typeof id !== 'string' || !id)) throw requestError('public_ids must contain non-empty strings.');
        const deleted = {};
        for (let index = 0; index < publicIds.length; index += 100) {
          const params = new URLSearchParams();
          publicIds.slice(index, index + 100).forEach((id) => params.append('public_ids[]', id));
          const data = await cldFetch(`${adminBase}/resources/${type}/upload?${params}`, {
            method: 'DELETE', headers: { Authorization: auth },
          });
          Object.assign(deleted, data.deleted || {});
        }
        response.json({ deleted });
        return;
      }
      case 'copyToFolder': {
        const assetId = requireString(request.body.assetId, 'assetId');
        if (!/^[a-zA-Z0-9_-]+$/.test(assetId)) throw requestError('Invalid asset ID.');
        if (typeof request.body.folder !== 'string') throw requestError('Missing folder.');
        const targetFolder = request.body.folder.replace(/^\/+|\/+$/g, '');
        const mode = await folderMode();
        const source = await cldFetch(`${adminBase}/resources/${assetId}`, { headers: { Authorization: auth } });
        if (source.type !== 'upload' || source.access_control?.length || source.access_mode === 'authenticated' || !source.secure_url) {
          throw requestError('Only public uploads can be copied.');
        }
        const type = resourceType(source.resource_type);
        const preserveExtension = type === 'raw';
        const leafName = source.public_id.split('/').pop() || source.public_id;
        const desiredBaseId = mode === 'fixed'
          ? (targetFolder ? `${targetFolder}/${leafName}` : leafName)
          : leafName;

        const uploadCopy = async (candidateId) => {
          const timestamp = Math.floor(Date.now() / 1000);
          const signed = {
            public_id: candidateId,
            overwrite: 'false',
            timestamp,
          };
          if (mode === 'dynamic') signed.asset_folder = targetFolder;
          if (Array.isArray(source.tags) && source.tags.length) signed.tags = source.tags.join(',');
          const params = new URLSearchParams({
            file: source.secure_url,
            api_key: apiKey,
            signature: signParams(signed, apiSecret),
          });
          Object.entries(signed).forEach(([key, value]) => params.set(key, String(value)));
          return cldFetch(`${adminBase}/${type}/upload`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: params.toString(),
            timeout: 120_000,
          });
        };

        const findAvailableCopyId = async () => {
          const prefixParams = new URLSearchParams({
            prefix: copyPrefix(desiredBaseId, preserveExtension),
            max_results: '500',
          });
          const listed = await cldFetch(`${adminBase}/resources/${type}/upload?${prefixParams}`, {
            headers: { Authorization: auth },
          });
          const taken = new Set((listed.resources || []).map((r) => r.public_id));
          taken.add(source.public_id);
          if (!taken.has(desiredBaseId)) return desiredBaseId;
          let candidate = withCopySuffix(desiredBaseId, '-copy', preserveExtension);
          let n = 2;
          while (taken.has(candidate)) {
            candidate = withCopySuffix(desiredBaseId, `-copy-${n}`, preserveExtension);
            n += 1;
          }
          return candidate;
        };

        let result;
        if (desiredBaseId !== source.public_id) {
          result = await uploadCopy(desiredBaseId);
        }
        if (!result || result.existing === true) {
          const nextId = await findAvailableCopyId();
          result = await uploadCopy(nextId);
          if (result.existing === true) {
            result = await uploadCopy(withCopySuffix(desiredBaseId, `-copy-${Date.now()}`, preserveExtension));
          }
        }
        if (!result?.public_id) throw requestError('Cloudinary did not confirm the copy.', 502);
        response.json(result);
        return;
      }
      case 'copyToAccount': {
        const destinationId = requireString(request.body.destinationId, 'destinationId');
        const assetId = requireString(request.body.assetId, 'assetId');
        if (!/^[a-zA-Z0-9_-]+$/.test(assetId)) throw requestError('Invalid asset ID.');
        const { rows: [target] } = await pool.query('SELECT * FROM cloud_profiles WHERE id = $1', [destinationId]);
        if (!target || target.is_disabled || target.cloud_name === cloudName) {
          throw requestError('Choose a different enabled account.');
        }
        const source = await cldFetch(`${adminBase}/resources/${assetId}`, { headers: { Authorization: auth } });
        if (source.type !== 'upload' || source.access_control?.length || source.access_mode === 'authenticated' || !source.secure_url) {
          throw requestError('Only public uploads can be copied.');
        }
        const type = resourceType(source.resource_type);
        const targetSecret = decryptSecret(target.api_secret);
        const signed = { public_id: source.public_id, overwrite: 'false', timestamp: Math.floor(Date.now() / 1000) };
        const body = new URLSearchParams({
          ...signed, file: source.secure_url, api_key: target.api_key,
          signature: signParams(signed, targetSecret),
        });
        const result = await cldFetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(target.cloud_name)}/${type}/upload`, {
          method: 'POST', body, timeout: 120_000,
        });
        if (!result.public_id) throw requestError('Destination did not confirm upload.', 502);
        response.json({ skipped: result.existing === true });
        break;
      }
      case 'uploadUrl': {
        const remoteUrl = requireString(request.body.url, 'url');
        const type = resourceType(request.body.resource_type ?? 'auto', true);
        const timestamp = Math.round(Date.now() / 1000);
        const signed = { timestamp };
        Object.assign(signed, await uploadFolder());
        if (request.body.public_id) signed.public_id = request.body.public_id;
        if (request.body.overwrite !== undefined) signed.overwrite = String(request.body.overwrite);
        if (request.body.invalidate !== undefined) signed.invalidate = String(request.body.invalidate);
        const params = new URLSearchParams({ file: remoteUrl, timestamp: String(timestamp), api_key: apiKey, signature: signParams(signed, apiSecret) });
        Object.entries(signed).forEach(([key, value]) => {
          if (key !== 'timestamp') params.set(key, String(value));
        });
        try {
          response.json(await cldFetch(`${adminBase}/${type}/upload`, {
            method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: params.toString(),
          }));
        } catch (error) {
          if (/resource not found|not found|invalid/i.test(error.message)) throw requestError("Couldn't fetch that URL - the source asset wasn't reachable.");
          throw error;
        }
        return;
      }
      case 'applyTransform': {
        const sourcePublicId = requireString(request.body.source_public_id, 'source_public_id');
        const transformation = requireString(request.body.transformation, 'transformation');
        const type = resourceType(request.body.resource_type);
        const targetId = !request.body.public_id || request.body.public_id === sourcePublicId ? sourcePublicId : request.body.public_id;
        const overwriting = targetId === sourcePublicId;
        if (request.body.overwrite === false && overwriting) throw requestError('Choose a different name to save a copy.');
        const outputFormat = request.body.output_format ?? 'png';
        if (type === 'image' && !['png', 'webp', 'original'].includes(outputFormat)) throw requestError('Invalid image output format.');
        const hasFormatSuffix = outputFormat !== 'original'
          && new RegExp(`(?:^|[/,])f_${outputFormat}$`, 'i').test(transformation);
        const eager = type === 'video'
          ? `${transformation}/f_mp4`
          : type === 'image' && outputFormat !== 'original' && !hasFormatSuffix
            ? `${transformation}/f_${outputFormat}`
            : transformation;
        const timestamp = Math.round(Date.now() / 1000);
        const explicitSigned = { eager, public_id: sourcePublicId, timestamp, type: 'upload' };
        const explicitParams = new URLSearchParams({
          public_id: sourcePublicId, type: 'upload', eager, timestamp: String(timestamp), api_key: apiKey,
          signature: signParams(explicitSigned, apiSecret),
        });
        const explicitData = await cldFetch(`${adminBase}/${type}/explicit`, {
          method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: explicitParams.toString(),
        });
        const eagerUrl = explicitData?.eager?.[0]?.secure_url;
        if (!eagerUrl) throw requestError(explicitData?.eager?.[0]?.reason || 'Failed to generate transformed asset.', 502);
        const transformed = await fetch(eagerUrl, { signal: AbortSignal.timeout(60_000) });
        if (!transformed.ok) throw requestError(`Failed to download transformed asset (${transformed.status}).`, 502);
        const timestamp2 = Math.round(Date.now() / 1000);
        const uploadSigned = { public_id: targetId, timestamp: timestamp2, overwrite: overwriting ? 'true' : 'false' };
        Object.assign(uploadSigned, await uploadFolder());
        if (overwriting) Object.assign(uploadSigned, { invalidate: 'true', overwrite: 'true' });
        if (request.body.tags) uploadSigned.tags = request.body.tags;
        const form = new FormData();
        const eagerFormat = explicitData?.eager?.[0]?.format || explicitData?.format;
        const resolvedImageFormat = outputFormat === 'original'
          ? (typeof eagerFormat === 'string' && /^[a-z0-9]+$/i.test(eagerFormat) ? eagerFormat.toLowerCase() : 'bin')
          : outputFormat;
        const extension = type === 'image' ? resolvedImageFormat : type === 'video' ? 'mp4' : 'bin';
        form.append('file', await transformed.blob(), `${targetId.split('/').pop()}.${extension}`);
        form.append('public_id', targetId);
        form.append('timestamp', String(timestamp2));
        form.append('api_key', apiKey);
        form.append('signature', signParams(uploadSigned, apiSecret));
        Object.entries(uploadSigned).forEach(([key, value]) => {
          if (!['public_id', 'timestamp'].includes(key)) form.append(key, String(value));
        });
        response.json(await cldFetch(`${adminBase}/${type}/upload`, { method: 'POST', body: form }));
        return;
      }
      case 'checkExists': {
        const ids = Array.isArray(request.body.ids) ? request.body.ids : [];
        if (!ids.length) {
          response.json({ existing: [] });
          return;
        }
        const byType = new Map();
        for (const item of ids) {
          const type = resourceType(item.resource_type);
          const publicId = requireString(item.public_id, 'public_id');
          byType.set(type, [...(byType.get(type) ?? []), publicId]);
        }
        const existing = [];
        for (const [type, publicIds] of byType) {
          for (let index = 0; index < publicIds.length; index += 100) {
            const params = new URLSearchParams();
            publicIds.slice(index, index + 100).forEach((id) => params.append('public_ids[]', id));
            const data = await cldFetch(`${adminBase}/resources/${type}/upload?${params}`, { headers: { Authorization: auth } });
            (data.resources || []).forEach((asset) => existing.push({ public_id: asset.public_id, resource_type: type }));
          }
        }
        response.json({ existing });
        return;
      }
      case 'signUpload': {
        const timestamp = request.body.timestamp || Math.round(Date.now() / 1000);
        const signed = { timestamp };
        Object.assign(signed, await uploadFolder());
        for (const key of ['public_id', 'overwrite', 'invalidate', 'use_filename', 'unique_filename']) {
          if (request.body[key] !== undefined && request.body[key] !== '') signed[key] = String(request.body[key]);
        }
        response.json({
          signature: signParams(signed, apiSecret), timestamp, api_key: apiKey, cloud_name: cloudName,
          ...Object.fromEntries(Object.entries(signed).filter(([key]) => key !== 'timestamp')),
        });
        return;
      }
      case 'invalidateUrls': {
        const urls = Array.isArray(request.body.urls) ? request.body.urls : [];
        if (!urls.length) throw requestError('No URLs provided.');
        const groups = new Map();
        const results = [];
        for (const url of urls) {
          const parsed = parseCloudinaryUrl(url);
          if (!parsed) {
            results.push({ url, success: false, error: 'Not a recognized Cloudinary delivery URL.' });
            continue;
          }
          if (parsed.cloud_name !== cloudName) {
            results.push({ url, success: false, error: `Belongs to cloud "${parsed.cloud_name}", not "${cloudName}".` });
            continue;
          }
          const key = `${parsed.resource_type}|${parsed.type}|${parsed.public_id}`;
          if (!groups.has(key)) groups.set(key, { ...parsed, transformations: new Set(), urls: [] });
          const group = groups.get(key);
          if (parsed.transformation) group.transformations.add(parsed.transformation);
          group.urls.push(url);
        }
        for (const group of groups.values()) {
          try {
            const timestamp = Math.round(Date.now() / 1000);
            const eager = group.transformations.size ? [...group.transformations].join('|') : undefined;
            const signed = { public_id: group.public_id, timestamp, type: group.type, invalidate: 'true' };
            if (eager) signed.eager = eager;
            const params = new URLSearchParams({
              public_id: group.public_id, type: group.type, timestamp: String(timestamp), invalidate: 'true', api_key: apiKey,
              signature: signParams(signed, apiSecret),
            });
            if (eager) params.set('eager', eager);
            await cldFetch(`${adminBase}/${resourceType(group.resource_type)}/explicit`, {
              method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: params.toString(),
            });
            group.urls.forEach((url) => results.push({ url, success: true }));
          } catch (error) {
            group.urls.forEach((url) => results.push({ url, success: false, error: error.message }));
          }
        }
        response.json({ results });
        return;
      }
      case 'generateImage': {
        // Cloudinary Image Generation API (v2) — text-to-image or, when
        // reference images are present, image-to-image. Sync generations can
        // take minutes, so this gets a much longer timeout than Admin calls.
        const payload = request.body.payload;
        if (!payload || typeof payload !== 'object') throw requestError('Missing payload.');
        if (typeof payload.prompt !== 'string' || !payload.prompt.trim()) throw requestError('Missing prompt.');
        const hasRefs = Array.isArray(payload.reference_images) && payload.reference_images.length > 0;
        const endpoint = hasRefs ? 'image_to_image' : 'text_to_image';
        const url = `https://api.cloudinary.com/v2/generate/${encodeURIComponent(cloudName)}/${endpoint}`;
        const clientAbort = new AbortController();
        const onClose = () => {
          if (!response.writableEnded) clientAbort.abort();
        };
        request.once('close', onClose);
        try {
          const signal = AbortSignal.any([AbortSignal.timeout(300_000), clientAbort.signal]);
          const data = await cldFetch(url, {
            method: 'POST', headers: jsonHeaders, body: JSON.stringify(payload), signal,
          });
          if (!response.writableEnded) response.json(data);
        } catch (error) {
          if (clientAbort.signal.aborted && error?.name === 'AbortError') return;
          throw error;
        } finally {
          request.off('close', onClose);
        }
        return;
      }
      default:
        throw requestError(`Unknown action: ${action}`);
    }
  } catch (error) {
    next(error);
  }
});

export default router;
