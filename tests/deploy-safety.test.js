import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.js';
import { getAuthConfig } from '../server/auth.js';
import { pool } from '../server/db.js';
import { resetLoginRateLimit } from '../server/routes/auth.js';

async function withServer(fn) {
  const server = createApp({ serveStatic: false, autoMigrate: false }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    await fn(`http://127.0.0.1:${server.address().port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('a network-reachable bind address requires a password', () => {
  assert.equal(getAuthConfig({}).misconfigured, false);
  assert.equal(getAuthConfig({ LISTEN_HOST: '127.0.0.1' }).misconfigured, false);
  assert.deepEqual(getAuthConfig({ LISTEN_HOST: '0.0.0.0' }).missingEnv, ['ALTCLD_AUTH_PASSWORD']);
  // Compose: the container listens everywhere, but the host publishes on loopback only.
  assert.equal(getAuthConfig({ LISTEN_HOST: '0.0.0.0', ALTCLD_BIND_HOST: '127.0.0.1' }).misconfigured, false);
  assert.equal(getAuthConfig({ LISTEN_HOST: '0.0.0.0', ALTCLD_BIND_HOST: '192.168.1.20' }).misconfigured, true);
  assert.equal(getAuthConfig({ LISTEN_HOST: '0.0.0.0', ALTCLD_AUTH_PASSWORD: 'x' }).misconfigured, false);
  assert.equal(getAuthConfig({ LISTEN_HOST: '0.0.0.0', ALTCLD_TRUST_PROXY_AUTH: 'true' }).misconfigured, false);
});

test('rejected Cloudinary keys do not look like a signed-out alt.cld session', async (t) => {
  const realFetch = globalThis.fetch;
  t.mock.method(pool, 'query', async () => ({
    rowCount: 1,
    rows: [{ id: 'p1', label: 'Prod', cloud_name: 'demo', api_key: 'k', api_secret: 's', is_disabled: false }],
  }));
  t.mock.method(globalThis, 'fetch', (url, options) => (String(url).startsWith('https://api.cloudinary.com')
    ? Promise.resolve(Response.json({ error: { message: 'Invalid Signature' } }, { status: 401 }))
    : realFetch(url, options)));

  await withServer(async (base) => {
    const response = await fetch(`${base}/api/cloudinary`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'ping', profileId: 'p1' }),
    });
    assert.equal(response.status, 502);
    assert.match((await response.json()).error, /API key or secret/);

    const empty = await fetch(`${base}/api/cloudinary`, { method: 'POST' });
    assert.equal(empty.status, 400);
    assert.equal(empty.headers.get('x-frame-options'), 'DENY');
  });
});

test('login rate limit cannot be dodged with a forged X-Forwarded-For', async () => {
  resetLoginRateLimit();
  process.env.ALTCLD_AUTH_PASSWORD = 'right-password';
  try {
    await withServer(async (base) => {
      const attempt = (n) => fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `10.0.0.${n}` },
        body: JSON.stringify({ password: 'wrong' }),
      });
      for (let n = 1; n <= 10; n += 1) assert.equal((await attempt(n)).status, 401);
      assert.equal((await attempt(11)).status, 429);
    });
  } finally {
    delete process.env.ALTCLD_AUTH_PASSWORD;
    resetLoginRateLimit();
  }
});
