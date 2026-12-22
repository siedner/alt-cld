// Checks a set of credentials and, when they fail, says which value to look at.
// Cloudinary answers 401 for every mistake; the message is what tells them apart.

function failure(message, field = null, status = 400) {
  const error = new Error(message);
  error.status = status;
  error.field = field;
  return error;
}

function explain(status, message) {
  if (/cloud_name/i.test(message)) {
    return failure('This key belongs to a different cloud name. Copy all three from the same page.', 'cloud_name');
  }
  // Cloudinary reports an unknown key as a secret mismatch too, so this cannot blame one of them.
  if (/api_secret|api_key|signature/i.test(message)) {
    return failure("This key and secret don't belong together. Copy both from the same row.", 'api_secret');
  }
  if (status === 401) return failure('Cloudinary rejected these credentials.');
  if (status === 403) return failure('This key is not allowed to use the Admin API. Give it the Master Admin role in Cloudinary.', 'role');
  if (status === 420 || status === 429) return failure('Cloudinary is limiting requests to this account. Try again in a while.', null, 429);
  return failure(message ? `Cloudinary said: ${message}` : `Cloudinary answered with an error (${status}).`, null, 502);
}

export async function checkConnection({ cloudName, apiKey, apiSecret }, fetchImpl = fetch) {
  const base = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}`;
  const headers = { Authorization: `Basic ${Buffer.from(`${apiKey}:${apiSecret}`, 'utf8').toString('base64')}` };

  const get = async (path) => {
    let response;
    try {
      response = await fetchImpl(`${base}${path}`, { headers, signal: AbortSignal.timeout(15_000) });
    } catch {
      throw failure("Couldn't reach Cloudinary. Check this server's internet connection.", null, 502);
    }
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw explain(response.status, String(body?.error?.message ?? ''));
    return body;
  };

  await get('/ping');
  // The folder mode is required to browse, so a key that can't read it would only fail later.
  // Usage is a nicety: some roles can't see it.
  const [config, usage] = await Promise.all([get('/config?settings=true'), get('/usage').catch(() => null)]);
  return {
    ok: true,
    folder_mode: config?.settings?.folder_mode ?? null,
    plan: usage?.plan ?? null,
    credits: Number.isFinite(usage?.credits?.limit)
      ? { usage: Number(usage.credits.usage) || 0, limit: usage.credits.limit }
      : null,
    assets: Number.isFinite(usage?.resources) ? usage.resources : null,
  };
}
