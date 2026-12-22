import test from 'node:test';
import assert from 'node:assert/strict';
import router from '../server/routes/cloudinary.js';
import { pool } from '../server/db.js';

test('account copy uses the source record and never overwrites or publishes restricted files', async t => {
  const handler = router.stack.find(layer => layer.route?.path === '/').route.stack[0].handle;
  t.mock.method(pool, 'query', async (_, [id]) => ({
    rowCount: 1, rows: [{ cloud_name: id, api_key: id, api_secret: 'test', is_disabled: id === 'disabled' }],
  }));
  const source = { type: 'upload', resource_type: 'video', public_id: 'folder/movie', secure_url: 'https://example.org/movie.mp4' };
  const uploads = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url.endsWith('/from/resources/abc')) return Response.json(source);
    uploads.push({ url, body: options.body });
    return Response.json({ public_id: source.public_id, existing: true });
  });
  const copy = destinationId => new Promise((resolve, reject) => {
    handler({ body: { action: 'copyToAccount', profileId: 'from', destinationId, assetId: 'abc' } }, { json: resolve }, reject);
  });
  await assert.rejects(copy('from'), /different enabled/);
  await assert.rejects(copy('disabled'), /different enabled/);
  assert.deepEqual(await copy('to'), { skipped: true });
  assert.ok(uploads[0].url.endsWith('/to/video/upload'));
  assert.equal(uploads[0].body.get('file'), source.secure_url);
  assert.equal(uploads[0].body.get('overwrite'), 'false');
  assert.equal(uploads[0].body.get('public_id'), source.public_id);
  source.type = 'authenticated';
  await assert.rejects(copy('to'), /public uploads/);
  assert.equal(uploads.length, 1);
});
