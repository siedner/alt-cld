import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import profilesRouter from '../server/routes/cloud-profiles.js';
import cloudinaryRouter from '../server/routes/cloudinary.js';
import { clearUsageCache } from '../server/cloudinary-usage.js';
import { pool } from '../server/db.js';
import {
  creditColor,
  extractCreditStats,
  extractGenerationCreditStats,
  formatCreditTooltip,
  formatGenerationCreditTooltip,
  generationCreditColor,
  getProfileUsageSnapshot,
  loadProfileUsage,
  prefetchProfilesUsage,
  recordGenerationQuota,
  resetUsageCache,
} from '../src/lib/usageCache.js';

function startApp(path, router) {
  const app = express();
  app.use(express.json());
  app.use(path, router);
  app.use((error, _request, response, _next) => response.status(error.status || 500).json({ error: error.message }));
  const server = app.listen(0, '127.0.0.1');
  return new Promise((resolve) => server.once('listening', () => resolve(server)));
}

test('cloud profile routes validate, trim, and clear optional email', async () => {
  const originalConnect = pool.connect;
  const queries = [];
  pool.connect = async () => ({
    query: async (sql, params) => {
      queries.push({ sql, params });
      if (sql.includes('SELECT count(*)::int')) return { rows: [{ count: 1 }] };
      if (sql.includes('INSERT INTO cloud_profiles')) {
        return { rows: [{ id: 'p-1', label: params[0], cloud_name: params[1], email: params[2] }] };
      }
      if (sql.includes('FOR UPDATE')) {
        return { rowCount: 1, rows: [{ id: 'p-1', is_default: false, email: 'old@example.com' }] };
      }
      if (sql.includes('UPDATE cloud_profiles SET')) {
        return { rows: [{ id: 'p-1', email: params[0] }] };
      }
      return { rows: [] };
    },
    release: () => {},
  });

  const server = await startApp('/profiles', profilesRouter);
  const base = `http://127.0.0.1:${server.address().port}/profiles`;
  try {
    const createRes = await fetch(base, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        label: 'Main', cloud_name: 'demo', api_key: 'k', api_secret: 's', email: '  Team@Example.com ',
      }),
    });
    assert.equal(createRes.status, 201);
    assert.equal((await createRes.json()).email, 'Team@Example.com');

    const badRes = await fetch(base, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        label: 'Bad', cloud_name: 'demo2', api_key: 'k', api_secret: 's', email: 'not-an-email',
      }),
    });
    assert.equal(badRes.status, 400);

    const clearRes = await fetch(`${base}/p-1`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: '   ' }),
    });
    assert.equal(clearRes.status, 200);
    assert.equal((await clearRes.json()).email, null);

    const badPatch = await fetch(`${base}/p-1`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'bad@' }),
    });
    assert.equal(badPatch.status, 400);
    assert.ok(queries.some((q) => q.sql.includes('INSERT INTO cloud_profiles')));
  } finally {
    pool.connect = originalConnect;
    await new Promise((resolve) => server.close(resolve));
  }
});

test('usage action caches per credential, supports refresh, and drops failures', async () => {
  clearUsageCache();
  const originalQuery = pool.query;
  const realFetch = globalThis.fetch;
  let upstreamCalls = 0;
  let secret = 's1';
  let shouldFail = false;

  pool.query = async () => ({
    rowCount: 1,
    rows: [{ id: 'p-1', cloud_name: 'demo', api_key: 'k1', api_secret: secret }],
  });
  globalThis.fetch = async (url) => {
    upstreamCalls += 1;
    if (shouldFail) return Response.json({ error: { message: 'boom' } }, { status: 500 });
    return Response.json({ plan: 'Free', credits: { usage: upstreamCalls, limit: 25, used_percent: upstreamCalls * 4 } });
  };

  const server = await startApp('/cloudinary', cloudinaryRouter);
  const post = (extra = {}) => realFetch(`http://127.0.0.1:${server.address().port}/cloudinary`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'usage', profileId: 'p-1', ...extra }),
  });

  try {
    const first = await (await post()).json();
    const second = await (await post()).json();
    assert.equal(upstreamCalls, 1);
    assert.equal(second.credits.usage, first.credits.usage);

    const refreshed = await (await post({ refresh: true })).json();
    assert.equal(upstreamCalls, 2);
    assert.equal(refreshed.credits.usage, 2);

    secret = 's2';
    shouldFail = true;
    assert.equal((await post()).status, 500);
    assert.equal(upstreamCalls, 3);

    shouldFail = false;
    const recovered = await (await post()).json();
    assert.equal(upstreamCalls, 4);
    assert.equal(recovered.credits.usage, 4);
  } finally {
    globalThis.fetch = realFetch;
    pool.query = originalQuery;
    clearUsageCache();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('client usage cache formats credits, deduplicates in-flight calls, and respects concurrency', async () => {
  resetUsageCache();
  assert.equal(creditColor(40), 'rgb(var(--brand))');
  assert.equal(creditColor(75), 'rgb(var(--warning))');
  assert.equal(creditColor(95), 'rgb(var(--danger))');

  const stats = extractCreditStats({ plan: 'Free', credits: { usage: 10.7, limit: 25 } });
  assert.equal(stats.percent.toFixed(1), '42.8');
  assert.match(formatCreditTooltip(stats), /Free · 10\.7 \/ 25 credits \(42\.8%\)/);

  const p1 = { id: '1', cloud_name: 'c1', api_key: 'k', api_secret: 's' };
  let calls = 0;
  const fetcher = async (_action, id) => {
    calls += 1;
    await new Promise((r) => setTimeout(r, 10));
    return { credits: { used_percent: Number(id) * 10 } };
  };
  await Promise.all([loadProfileUsage(p1, { fetcher }), loadProfileUsage(p1, { fetcher })]);
  assert.equal(calls, 1);
  assert.equal(getProfileUsageSnapshot(p1).status, 'ready');

  const edited = { ...p1, api_secret: 's-new' };
  assert.equal(getProfileUsageSnapshot(edited).status, 'idle');

  let active = 0;
  let maxActive = 0;
  const many = Array.from({ length: 6 }, (_, i) => ({ id: `m-${i}`, cloud_name: `c-${i}`, api_key: 'k', api_secret: 's' }));
  await prefetchProfilesUsage(many, {
    concurrency: 2,
    fetcher: async () => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((r) => setTimeout(r, 15));
      active -= 1;
      return { credits: { used_percent: 12 } };
    },
  });
  assert.ok(maxActive <= 2);
  resetUsageCache();
});

test('generation credit helpers parse usage, merge live quota, and preserve newer quota on lagging refresh', async () => {
  resetUsageCache();
  assert.equal(generationCreditColor(80, 40), 'rgb(var(--brand))');
  assert.equal(generationCreditColor(24, 12), 'rgb(var(--warning))');
  assert.equal(generationCreditColor(8, 4), 'rgb(var(--danger))');
  assert.equal(generationCreditColor(100, 0), 'rgb(var(--danger))');

  assert.equal(extractGenerationCreditStats({ credits: { usage: 10, limit: 25 } }), null);

  const fromUsage = extractGenerationCreditStats({ image_generation: { usage: 12, limit: 50 } });
  assert.equal(fromUsage.remaining, 38);
  assert.equal(fromUsage.limit, 50);
  assert.equal(fromUsage.remainingPercent, 76);
  assert.equal(fromUsage.source, 'usage');

  const accountStats = extractCreditStats({ plan: 'Free', credits: { usage: 10, limit: 25 } });
  assert.match(formatGenerationCreditTooltip(fromUsage, accountStats), /38 of 50 credits left \(12 used\).*Account: Free/);
  assert.match(formatGenerationCreditTooltip(null, accountStats), /not active on this account yet.*Account: Free/);

  const profile = { id: 'gen-1', cloud_name: 'demo', api_key: 'k', api_secret: 's' };
  await loadProfileUsage(profile, {
    fetcher: async () => ({ plan: 'Free', credits: { usage: 0.2, limit: 25 }, image_generation: { usage: 0, limit: 50 } }),
  });

  recordGenerationQuota(profile, { remaining: 48, limit: 50, used_by_request: 2 });
  const snap1 = getProfileUsageSnapshot(profile);
  const liveStats = extractGenerationCreditStats(snap1.data, snap1.generationQuota);
  assert.equal(liveStats.remaining, 48);
  assert.equal(liveStats.usage, 2);
  assert.equal(liveStats.usedByRequest, 2);
  assert.equal(liveStats.source, 'live');

  // Automatic post-generate refresh returning lagging usage=0 preserves the live quota.
  await loadProfileUsage(profile, {
    force: true,
    preserveRecentQuota: true,
    fetcher: async () => ({ plan: 'Free', credits: { usage: 0.2, limit: 25 }, image_generation: { usage: 0, limit: 50 } }),
  });
  const snap2 = getProfileUsageSnapshot(profile);
  assert.equal(extractGenerationCreditStats(snap2.data, snap2.generationQuota).remaining, 48);

  // Once /usage catches up (usage >= 2), live override clears cleanly.
  await loadProfileUsage(profile, {
    force: true,
    preserveRecentQuota: true,
    fetcher: async () => ({ plan: 'Free', credits: { usage: 0.2, limit: 25 }, image_generation: { usage: 2, limit: 50 } }),
  });
  const snap3 = getProfileUsageSnapshot(profile);
  assert.equal(snap3.generationQuota, null);
  assert.equal(extractGenerationCreditStats(snap3.data, snap3.generationQuota).remaining, 48);

  // Manual force refresh clears live override immediately.
  recordGenerationQuota(profile, { remaining: 45, limit: 50, used_by_request: 3 });
  await loadProfileUsage(profile, {
    force: true,
    fetcher: async () => ({ plan: 'Free', credits: { usage: 0.2, limit: 25 }, image_generation: { usage: 4, limit: 50 } }),
  });
  const snap4 = getProfileUsageSnapshot(profile);
  assert.equal(snap4.generationQuota, null);
  assert.equal(extractGenerationCreditStats(snap4.data, snap4.generationQuota).remaining, 46);
  resetUsageCache();
});

test('disabled profiles promote defaults safely and block Cloudinary API calls', async () => {
  const originalConnect = pool.connect;
  const originalQuery = pool.query;
  const realFetch = globalThis.fetch;
  let upstreamCalls = 0;
  const sqlLog = [];
  let rowState = { id: 'p-1', label: 'Main', is_default: true, is_disabled: false };

  pool.connect = async () => ({
    query: async (sql, params) => {
      sqlLog.push({ sql: sql.replace(/\s+/g, ' ').trim(), params });
      if (sql.includes('FOR UPDATE')) return { rowCount: 1, rows: [{ ...rowState }] };
      if (sql.includes('SELECT 1 FROM cloud_profiles WHERE is_default')) return { rowCount: 0, rows: [] };
      if (sql.includes('UPDATE cloud_profiles SET') && sql.includes('RETURNING *')) {
        return { rows: [{ ...rowState, is_disabled: params.includes(true) && sql.includes('is_disabled'), is_default: params.includes(true) && sql.includes('is_default') }] };
      }
      return { rowCount: 1, rows: [] };
    },
    release: () => {},
  });
  pool.query = async () => ({
    rowCount: 1,
    rows: [{ id: 'p-1', label: 'Main', cloud_name: 'demo', api_key: 'k', api_secret: 's', is_disabled: true }],
  });
  globalThis.fetch = async () => {
    upstreamCalls += 1;
    return Response.json({});
  };

  const pServer = await startApp('/profiles', profilesRouter);
  const cServer = await startApp('/cloudinary', cloudinaryRouter);
  try {
    // Disabling default clears is_default and promotes next enabled profile.
    const disableRes = await realFetch(`http://127.0.0.1:${pServer.address().port}/profiles/p-1`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_disabled: true }),
    });
    assert.equal(disableRes.status, 200);
    assert.ok(sqlLog.some((q) => q.sql.includes('WHERE NOT is_disabled AND id <> $1')));

    // Setting a disabled profile as default returns 400.
    rowState = { id: 'p-1', label: 'Main', is_default: false, is_disabled: true };
    const defaultRes = await realFetch(`http://127.0.0.1:${pServer.address().port}/profiles/p-1/default`, { method: 'PUT' });
    assert.equal(defaultRes.status, 400);

    // Non-boolean is_disabled returns 400.
    const badRes = await realFetch(`http://127.0.0.1:${pServer.address().port}/profiles/p-1`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_disabled: 'yes' }),
    });
    assert.equal(badRes.status, 400);

    // Cloudinary proxy rejects disabled profiles with 403 and zero upstream calls.
    const cldRes = await realFetch(`http://127.0.0.1:${cServer.address().port}/cloudinary`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'usage', profileId: 'p-1' }),
    });
    assert.equal(cldRes.status, 403);
    assert.equal(upstreamCalls, 0);
  } finally {
    pool.connect = originalConnect;
    pool.query = originalQuery;
    globalThis.fetch = realFetch;
    await Promise.all([
      new Promise((resolve) => pServer.close(resolve)),
      new Promise((resolve) => cServer.close(resolve)),
    ]);
  }
});

test.after(async () => {
  await pool.end();
});
