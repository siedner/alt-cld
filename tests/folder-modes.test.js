import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import router from '../server/routes/cloudinary.js';
import { pool } from '../server/db.js';
import { assetFolder, folderExpression } from '../src/lib/cloudinaryFolders.js';
import { targetPublicId } from '../src/lib/cloudinaryApi.js';

test('folder searches select immediate contents in each mode, including root and literal names', () => {
  assert.equal(folderExpression('photos', 'fixed'), 'folder="photos"');
  assert.equal(folderExpression('photos/2026', 'dynamic'), 'asset_folder="photos/2026"');
  assert.equal(folderExpression('', 'dynamic'), 'asset_folder=""');
  assert.equal(folderExpression('', 'fixed'), 'folder=""');
  assert.equal(folderExpression('a "quoted" * folder', 'dynamic'), 'asset_folder="a \\"quoted\\" \\* folder"');
  const assets = [
    { public_id: 'photos/direct' },
    { public_id: 'photos/nested/child' },
    { public_id: 'unrelated/path/id', asset_folder: 'photos' },
    { public_id: 'photos/root', asset_folder: '' },
    { public_id: 'photos/id', asset_folder: 'photos/nested' },
  ];
  assert.deepEqual(assets.filter((a) => assetFolder(a) === 'photos').map((a) => a.public_id), [
    'photos/direct', 'unrelated/path/id',
  ]);
  assert.equal(assetFolder(assets[3]), '');
  assert.equal(targetPublicId('photos', 'cat.jpg', 'dynamic'), 'cat');
  assert.equal(targetPublicId('photos', 'cat.jpg', 'fixed'), 'photos/cat');
});

test('mode-aware routes sign placement and move dynamic assets without renaming them', async () => {
  const originalQuery = pool.query;
  const realFetch = globalThis.fetch;
  const calls = [];
  pool.query = async (_sql, [id]) => ({ rowCount: 1, rows: [{
    cloud_name: `folder-test-${id}`, api_key: 'key', api_secret: 'secret',
  }] });
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    if (url.endsWith('/config?settings=true')) {
      if (url.includes('unknown')) return Response.json({ settings: {} });
      return Response.json({ settings: { folder_mode: url.includes('fixed') ? 'fixed' : 'dynamic' } });
    }
    if (url.endsWith('/explicit')) return Response.json({ eager: [{ secure_url: 'https://example.test/rendered' }] });
    if (url === 'https://example.test/rendered') return new Response('rendered');
    if (url.endsWith('/upload')) return Response.json({ public_id: 'delivered/id', asset_folder: 'library' });
    if (url.includes('/resources/')) return Response.json({ public_id: 'delivered/id', secure_url: 'https://example.test/original' });
    throw new Error(`Unexpected Cloudinary request: ${url}`);
  };
  const post = (action, profileId, extra = {}) => new Promise((resolve, reject) => {
    router.handle({ method: 'POST', url: '/', body: { action, profileId, ...extra } }, {
      json: resolve,
    }, reject);
  });
  try {
    assert.deepEqual(await post('folderMode', 'dynamic'), { folder_mode: 'dynamic' });
    assert.deepEqual(await post('folderMode', 'fixed'), { folder_mode: 'fixed' });
    await assert.rejects(post('folderMode', 'unknown'), /did not return its folder mode/);
    const signed = await post('signUpload', 'dynamic', { folder: 'library', public_id: 'cat', timestamp: 123 });
    assert.equal(signed.asset_folder, 'library');
    assert.equal(signed.folder, undefined);
    assert.equal(signed.signature, createHash('sha1').update('asset_folder=library&public_id=cat&timestamp=123secret').digest('hex'));
    assert.equal((await post('signUpload', 'dynamic', { folder: '' })).asset_folder, '');
    const fixed = await post('signUpload', 'fixed', { folder: 'library' });
    assert.equal(fixed.folder, 'library');
    assert.equal(fixed.asset_folder, undefined);
    // A cached mode for one cloud must never leak to another cloud.
    assert.equal(calls.filter((c) => c.url.includes('folder-test-dynamic/config')).length, 1);
    await post('move', 'dynamic', { public_id: 'delivered/id', resource_type: 'video', type: 'authenticated', folder: '' });
    const move = calls.at(-1);
    assert.ok(move.url.endsWith('/resources/video/authenticated/delivered%2Fid'));
    assert.equal(new URLSearchParams(move.options.body).get('asset_folder'), '');
    assert.ok(!calls.some((c) => c.url.endsWith('/rename')));
    await assert.rejects(post('move', 'fixed', { public_id: 'id', folder: '' }), /fixed folder mode/);
    await post('uploadUrl', 'dynamic', { url: 'https://example.test/cat.jpg', public_id: 'cat', folder: 'library' });
    const remoteUpload = new URLSearchParams(calls.at(-1).options.body);
    assert.equal(remoteUpload.get('asset_folder'), 'library');
    assert.equal(remoteUpload.get('folder'), null);
    await post('applyTransform', 'dynamic', {
      source_public_id: 'delivered/id', public_id: 'copy', transformation: 'c_fill,w_10,h_10', folder: 'library',
    });
    assert.equal(calls.at(-1).options.body.get('asset_folder'), 'library');
  } finally {
    globalThis.fetch = realFetch;
    pool.query = originalQuery;
    await pool.end();
  }
});
