import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import router from '../server/routes/cloudinary.js';
import { pool } from '../server/db.js';

// Exercise the real route while mocking Cloudinary, so no user assets change.
test('Studio saves explicit encodings and protects copy targets', async () => {
  const originalQuery = pool.query;
  const realFetch = globalThis.fetch;
  const calls = [];
  pool.query = async () => ({ rowCount: 1, rows: [{ cloud_name: 'test-cloud', api_key: 'test-key', api_secret: 'test-secret' }] });
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    if (url.endsWith('/explicit')) return Response.json({ eager: [{ secure_url: 'https://example.test/rendered' }] });
    if (url === 'https://example.test/rendered') return new Response(new Uint8Array([1, 2, 3]), { headers: { 'Content-Type': 'image/webp' } });
    if (url.endsWith('/upload')) return Response.json({ public_id: options.body.get('public_id'), format: 'webp' });
    throw new Error(`Unexpected upstream URL: ${url}`);
  };
  const app = express();
  app.use(express.json());
  app.use('/cloudinary', router);
  app.use((error, _request, response, _next) => response.status(error.status || 500).json({ error: error.message }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const post = (patch) => realFetch(`http://127.0.0.1:${server.address().port}/cloudinary`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'applyTransform', profileId: 'test-profile', source_public_id: 'source', public_id: 'copy', resource_type: 'image', transformation: 'q_auto/f_webp', output_format: 'webp', overwrite: false, ...patch }),
  });
  try {
    assert.equal((await post({})).status, 200);
    const eager = new URLSearchParams(calls[0].options.body).get('eager');
    assert.ok(eager.endsWith('/f_webp'));
    const upload = calls[2].options.body;
    assert.equal(upload.get('overwrite'), 'false');
    assert.equal(upload.get('file').name, 'copy.webp');
    calls.length = 0;
    assert.equal((await post({ public_id: 'source' })).status, 400);
    assert.equal(calls.length, 0);
    assert.equal((await post({ output_format: 'jpg' })).status, 400);
    assert.equal(calls.length, 0);
    assert.equal((await post({ public_id: 'source', overwrite: true })).status, 200);
    assert.equal(calls[2].options.body.get('overwrite'), 'true');
    assert.equal(calls[2].options.body.get('invalidate'), 'true');
  } finally {
    globalThis.fetch = realFetch;
    pool.query = originalQuery;
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
  }
});
