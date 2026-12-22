import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import router from '../server/routes/cloudinary.js';
import { pool } from '../server/db.js';
import {
  defaultOutputFormat,
  formatSizeDelta,
  isOverwriteEligible,
  planStoredTransform,
  targetFormatForAsset,
} from '../src/lib/bulkTransform.js';
import {
  fetchTransformInfo,
  parseServerTimingInfo,
  resetTransformInfoCache,
} from '../src/lib/transformInfo.js';

test('planStoredTransform handles f_auto, explicit formats, parentheses, and no-op chains', () => {
  const webOpt = planStoredTransform('c_limit,w_1600/f_auto/q_auto', 'original');
  assert.equal(webOpt.canApply, true);
  assert.equal(webOpt.strippedAutoFormat, true);
  assert.equal(webOpt.storedTransform, 'c_limit,w_1600/q_auto');
  assert.equal(webOpt.effectiveDisplayChain, 'c_limit,w_1600/q_auto');

  const webOptWebp = planStoredTransform('c_limit,w_1600/f_auto/q_auto', 'webp');
  assert.equal(webOptWebp.storedTransform, 'c_limit,w_1600/q_auto');
  assert.equal(webOptWebp.effectiveDisplayChain, 'c_limit,w_1600/q_auto/f_webp');

  const autoOnly = planStoredTransform('f_auto', 'original');
  assert.equal(autoOnly.canApply, false);
  assert.match(autoOnly.noopReason, /f_auto/);

  const autoOnlyWebp = planStoredTransform('f_auto', 'webp');
  assert.equal(autoOnlyWebp.canApply, true);
  assert.equal(autoOnlyWebp.storedTransform, 'f_webp');
  assert.equal(autoOnlyWebp.effectiveDisplayChain, 'f_webp');

  const genAi = planStoredTransform('e_gen_replace:from_(red,blue);to_(green),f_auto/w_800', 'original');
  assert.equal(genAi.storedTransform, 'e_gen_replace:from_(red,blue);to_(green)/w_800');

  const bg = planStoredTransform('e_background_removal/w_500', 'original');
  assert.equal(bg.hasBgRemoval, true);

  assert.equal(defaultOutputFormat('w_500/f_webp'), 'webp');
  assert.equal(defaultOutputFormat('w_500/f_png'), 'png');
  assert.equal(defaultOutputFormat('w_500/f_auto'), 'original');

  const explicitAvif = planStoredTransform('w_500/f_avif', 'original');
  assert.equal(targetFormatForAsset({ format: 'jpg' }, explicitAvif, 'original'), 'avif');
  assert.equal(targetFormatForAsset({ format: 'jpeg' }, bg, 'original'), 'jpg');
  assert.equal(targetFormatForAsset({ format: 'jpg' }, bg, 'webp'), 'webp');

  assert.equal(isOverwriteEligible({ type: 'upload' }), true);
  assert.equal(isOverwriteEligible({}), true);
  assert.equal(isOverwriteEligible({ type: 'private' }), false);

  assert.deepEqual(formatSizeDelta(1000, 250), { diff: -750, pct: -75, label: '-75%' });
  assert.deepEqual(formatSizeDelta(1000, 1200), { diff: 200, pct: 20, label: '+20%' });
  assert.equal(formatSizeDelta(0, 100), null);
});

test('fetchTransformInfo reads fl_getinfo, caches results, and falls back to HEAD on 403', async () => {
  resetTransformInfoCache();
  const parsed = parseServerTimingInfo('cld-fastly;dur=10,content-info;desc="width=800,height=600,bytes=12345,format=\\"webp\\""');
  assert.deepEqual(parsed, { width: 800, height: 600, bytes: 12345, format: 'webp' });

  let calls = 0;
  const parts = { cloud_name: 'demo', public_id: 'sample', resource_type: 'image', format: 'jpg', version: 1 };
  const info = await fetchTransformInfo(parts, 'q_auto/f_webp', {
    fetchImpl: async (url) => {
      calls += 1;
      assert.ok(url.includes('/q_auto/f_webp/fl_getinfo/v1/sample.jpg'));
      return Response.json({ output: { width: 1817, height: 2272, bytes: 312000, format: 'webp' } });
    },
  });
  assert.deepEqual(info, { width: 1817, height: 2272, bytes: 312000, format: 'webp' });
  const cached = await fetchTransformInfo(parts, 'q_auto/f_webp', {
    fetchImpl: async () => { throw new Error('should hit cache'); },
  });
  assert.deepEqual(cached, info);
  assert.equal(calls, 1);

  const fallback = await fetchTransformInfo({ ...parts, version: 2 }, 'q_auto/f_webp', {
    fetchImpl: async (_url, opts) => {
      if (opts?.method === 'HEAD') {
        return new Response(null, {
          status: 200,
          headers: {
            'content-length': '50000',
            'server-timing': 'content-info;desc="width=640,height=480,bytes=50000,format=\\"webp\\""',
          },
        });
      }
      return new Response(null, { status: 403 });
    },
  });
  assert.deepEqual(fallback, { width: 640, height: 480, bytes: 50000, format: 'webp' });
  resetTransformInfoCache();
});

test('applyTransform supports original output_format without duplicating or forcing png', async () => {
  const originalQuery = pool.query;
  const realFetch = globalThis.fetch;
  const calls = [];

  pool.query = async () => ({
    rowCount: 1,
    rows: [{ cloud_name: 'test-cloud', api_key: 'k', api_secret: 's' }],
  });
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    if (url.endsWith('/explicit')) {
      return Response.json({ eager: [{ secure_url: 'https://example.test/out.jpg', format: 'jpg' }] });
    }
    if (url === 'https://example.test/out.jpg') {
      return new Response(new Uint8Array([9, 8, 7]), { headers: { 'Content-Type': 'image/jpeg' } });
    }
    if (url.endsWith('/upload')) {
      return Response.json({ public_id: options.body.get('public_id'), format: 'jpg', version: 2 });
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  const app = express();
  app.use(express.json());
  app.use('/cloudinary', router);
  app.use((error, _request, response, _next) => response.status(error.status || 500).json({ error: error.message }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));

  try {
    const res = await realFetch(`http://127.0.0.1:${server.address().port}/cloudinary`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'applyTransform',
        profileId: 'p1',
        source_public_id: 'photos/hero',
        public_id: 'photos/hero',
        resource_type: 'image',
        transformation: 'c_limit,w_1200/q_auto',
        output_format: 'original',
        overwrite: true,
      }),
    });
    assert.equal(res.status, 200);
    const eager = new URLSearchParams(calls[0].options.body).get('eager');
    assert.equal(eager, 'c_limit,w_1200/q_auto');
    const upload = calls[2].options.body;
    assert.equal(upload.get('file').name, 'hero.jpg');
    assert.equal(upload.get('overwrite'), 'true');
    assert.equal(upload.get('invalidate'), 'true');

    calls.length = 0;
    const dedupeRes = await realFetch(`http://127.0.0.1:${server.address().port}/cloudinary`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'applyTransform',
        profileId: 'p1',
        source_public_id: 'photos/hero',
        public_id: 'photos/hero',
        resource_type: 'image',
        transformation: 'f_webp',
        output_format: 'webp',
        overwrite: true,
      }),
    });
    assert.equal(dedupeRes.status, 200);
    assert.equal(new URLSearchParams(calls[0].options.body).get('eager'), 'f_webp');
  } finally {
    globalThis.fetch = realFetch;
    pool.query = originalQuery;
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
  }
});
