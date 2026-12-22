import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createApp } from '../server/app.js';

const execFileAsync = promisify(execFile);
import { decryptSecret, encryptSecret, serializeProfile } from '../server/crypto.js';
import { pool } from '../server/db.js';
import { resetMigrationState } from '../server/migrate-runner.js';
import { resetLoginRateLimit } from '../server/routes/auth.js';

function startServer(app) {
  const server = app.listen(0, '127.0.0.1');
  return new Promise((resolve) => server.once('listening', () => resolve(server)));
}

function withEnv(overrides, fn) {
  const previous = {};
  for (const [key, value] of Object.entries(overrides)) {
    previous[key] = process.env[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      for (const [key, value] of Object.entries(previous)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    });
}

test('crypto encrypts/decrypts with AES-256-GCM and masks serialized profiles', () => {
  const plainEnv = {};
  assert.equal(encryptSecret('my-secret-1234', plainEnv), 'my-secret-1234');
  assert.equal(decryptSecret('my-secret-1234', plainEnv), 'my-secret-1234');

  const encEnv = { ALTCLD_ENCRYPTION_KEY: 'super-strong-test-passphrase' };
  const c1 = encryptSecret('my-secret-1234', encEnv);
  const c2 = encryptSecret('my-secret-1234', encEnv);
  assert.ok(c1.startsWith('enc:v1:'));
  assert.notEqual(c1, c2); // unique random IV
  assert.equal(decryptSecret(c1, encEnv), 'my-secret-1234');
  assert.equal(decryptSecret('legacy-plaintext', encEnv), 'legacy-plaintext');

  assert.throws(() => decryptSecret(c1, {}), /ALTCLD_ENCRYPTION_KEY/);
  assert.throws(() => decryptSecret(c1, { ALTCLD_ENCRYPTION_KEY: 'wrong-key' }), /decrypt/i);

  const serialized = serializeProfile({ id: '1', label: 'Prod', api_secret: c1 }, encEnv);
  assert.equal('api_secret' in serialized, false);
  assert.equal(serialized.has_api_secret, true);
  assert.equal(serialized.api_secret_hint, '••••1234');
});

test('auth middleware enforces fail-closed public mode, cookie login, bearer token, and loopback CSRF', async () => {
  resetLoginRateLimit();
  const originalQuery = pool.query;
  pool.query = async () => ({ rows: [{ database: 'mock' }], rowCount: 1 });

  const app = createApp({ serveStatic: false, autoMigrate: false });
  const server = await startServer(app);
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    // 1. Vercel without password/DB fails closed with 503
    await withEnv({ VERCEL: '1', DATABASE_URL: undefined, ALTCLD_AUTH_PASSWORD: undefined, ALTCLD_REQUIRE_AUTH: undefined }, async () => {
      const status = await (await fetch(`${base}/api/auth/status`)).json();
      assert.equal(status.misconfigured, true);
      assert.deepEqual(status.missingEnv.sort(), ['ALTCLD_AUTH_PASSWORD', 'DATABASE_URL']);

      const blocked = await fetch(`${base}/api/cloud-profiles`);
      assert.equal(blocked.status, 503);
    });

    // 2. Password auth mode: 401 -> cookie login -> 200 -> logout -> 401; Bearer works
    await withEnv({
      VERCEL: undefined,
      ALTCLD_AUTH_PASSWORD: 'correct-horse-battery',
      ALTCLD_API_TOKEN: 'agent-bearer-token',
      ALTCLD_REQUIRE_AUTH: undefined,
    }, async () => {
      const statusBefore = await (await fetch(`${base}/api/auth/status`)).json();
      assert.equal(statusBefore.authRequired, true);
      assert.equal(statusBefore.authenticated, false);

      assert.equal((await fetch(`${base}/api/cloud-profiles`)).status, 401);

      const badLogin = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'wrong' }),
      });
      assert.equal(badLogin.status, 401);

      const okLogin = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'correct-horse-battery' }),
      });
      assert.equal(okLogin.status, 200);
      const setCookie = okLogin.headers.get('set-cookie') || '';
      assert.match(setCookie, /altcld_session=/);
      assert.match(setCookie, /HttpOnly/i);
      const cookiePair = setCookie.split(';')[0];

      const authed = await fetch(`${base}/api/cloud-profiles`, { headers: { Cookie: cookiePair } });
      assert.equal(authed.status, 200);

      // Cross-origin mutation with cookie is rejected
      const csrf = await fetch(`${base}/api/cloud-profiles`, {
        method: 'POST',
        headers: { Cookie: cookiePair, Origin: 'https://evil.example', 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.equal(csrf.status, 403);

      // Bearer token works for CLI/agents
      const viaBearer = await fetch(`${base}/api/cloud-profiles`, {
        headers: { Authorization: 'Bearer agent-bearer-token' },
      });
      assert.equal(viaBearer.status, 200);
    });

    // 3. Loopback mode without password blocks cross-origin browser mutations
    await withEnv({
      VERCEL: undefined,
      ALTCLD_AUTH_PASSWORD: undefined,
      ALTCLD_REQUIRE_AUTH: undefined,
      ALTCLD_TRUST_PROXY_AUTH: undefined,
    }, async () => {
      const crossOrigin = await fetch(`${base}/api/cloud-profiles`, {
        method: 'POST',
        headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.equal(crossOrigin.status, 403);
    });
  } finally {
    pool.query = originalQuery;
    await new Promise((resolve) => server.close(resolve));
  }
});

test('embedded PGlite runs full migrations, encrypts secrets, masks list responses, and supports credential reveal', async () => {
  await withEnv({
    DATABASE_URL: undefined,
    VERCEL: undefined,
    ALTCLD_DATA_DIR: 'memory://',
    ALTCLD_ENCRYPTION_KEY: 'local-test-encryption-key',
    ALTCLD_AUTH_PASSWORD: undefined,
    ALTCLD_DISABLE_CREDENTIAL_REVEAL: undefined,
  }, async () => {
    resetMigrationState();
    const app = createApp({ serveStatic: false, autoMigrate: true });
    const server = await startServer(app);
    const base = `http://127.0.0.1:${server.address().port}`;

    try {
      const health = await (await fetch(`${base}/api/health`)).json();
      assert.equal(health.name, 'alt.cld');
      assert.equal(health.storage, 'pglite');
      assert.equal(health.encryptionEnabled, true);

      // Create profile
      const createRes = await fetch(`${base}/api/cloud-profiles`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          label: 'Staging',
          cloud_name: 'demo-staging',
          api_key: 'key-123',
          api_secret: 'super-secret-9876',
        }),
      });
      assert.equal(createRes.status, 201);
      const created = await createRes.json();
      assert.equal('api_secret' in created, false);
      assert.equal(created.has_api_secret, true);
      assert.equal(created.api_secret_hint, '••••9876');

      // Raw DB value is encrypted
      const rawRow = (await pool.query('SELECT api_secret FROM cloud_profiles WHERE id = $1', [created.id])).rows[0];
      assert.ok(rawRow.api_secret.startsWith('enc:v1:'));

      // PATCH with blank api_secret preserves existing secret
      const patchRes = await fetch(`${base}/api/cloud-profiles/${created.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label: 'Staging Updated', api_secret: '' }),
      });
      assert.equal(patchRes.status, 200);
      const patched = await patchRes.json();
      assert.equal(patched.label, 'Staging Updated');
      assert.equal(patched.api_secret_hint, '••••9876');

      // Dedicated credentials endpoint returns decrypted secret
      const credsRes = await fetch(`${base}/api/cloud-profiles/${created.id}/credentials`);
      assert.equal(credsRes.status, 200);
      const creds = await credsRes.json();
      assert.equal(creds.api_secret, 'super-secret-9876');
      assert.equal(creds.cloudinary_url, 'cloudinary://key-123:super-secret-9876@demo-staging');

      // Credential reveal can be disabled via env var
      process.env.ALTCLD_DISABLE_CREDENTIAL_REVEAL = 'true';
      const blockedCreds = await fetch(`${base}/api/cloud-profiles/${created.id}/credentials`);
      assert.equal(blockedCreds.status, 403);

      // Bundled Agent Skill CLI works with Bearer token auth and /credentials reveal
      delete process.env.ALTCLD_DISABLE_CREDENTIAL_REVEAL;
      process.env.ALTCLD_AUTH_PASSWORD = 'cli-test-password';
      const cliEnv = {
        ...process.env,
        ALTCLD_URL: base,
        ALTCLD_TOKEN: 'cli-test-password',
      };
      const { stdout: healthOut } = await execFileAsync(
        process.execPath,
        ['skills/alt-cld/scripts/altcld.mjs', 'health', '--json'],
        { env: cliEnv },
      );
      const cliHealth = JSON.parse(healthOut);
      assert.equal(cliHealth.storage, 'pglite');

      const { stdout: credsOut } = await execFileAsync(
        process.execPath,
        ['skills/alt-cld/scripts/altcld.mjs', 'creds', '--account', 'demo-staging', '--reveal', '--json'],
        { env: cliEnv },
      );
      const cliCreds = JSON.parse(credsOut);
      assert.equal(cliCreds.api_secret, 'super-secret-9876');
      assert.equal(cliCreds.cloudinary_url, 'cloudinary://key-123:super-secret-9876@demo-staging');
    } finally {
      await new Promise((resolve) => server.close(resolve));
      await pool.end();
      resetMigrationState();
    }
  });
});
