import test from 'node:test';
import assert from 'node:assert/strict';
import router from '../server/routes/cloudinary.js';
import { pool } from '../server/db.js';

function createInvoker() {
  const handler = router.stack.find((layer) => layer.route?.path === '/').route.stack[0].handle;
  return (profileId, extra) => new Promise((resolve, reject) => {
    handler({ body: { action: 'copyToFolder', profileId, ...extra } }, { json: resolve }, reject);
  });
}

test('copyToFolder copies in fixed mode, avoids overwrites, and preserves raw extensions', async (t) => {
  const invoke = createInvoker();
  t.mock.method(pool, 'query', async (_sql, [id]) => ({
    rowCount: 1,
    rows: [{ cloud_name: `copy-fixed-${id}`, api_key: 'k', api_secret: 's', is_disabled: false }],
  }));

  const uploads = [];
  const sources = {
    img1: { type: 'upload', resource_type: 'image', public_id: 'src/hero', secure_url: 'https://res.cloudinary.com/demo/image/upload/src/hero.jpg', tags: ['featured', 'web'] },
    raw1: { type: 'upload', resource_type: 'raw', public_id: 'docs/report.pdf', secure_url: 'https://res.cloudinary.com/demo/raw/upload/docs/report.pdf' },
    priv1: { type: 'authenticated', resource_type: 'image', public_id: 'secret/pic', secure_url: 'https://res.cloudinary.com/demo/image/authenticated/secret/pic.jpg' },
  };
  const existingIds = new Set(['dest/hero', 'docs/report.pdf', 'docs/report-copy.pdf']);

  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    if (url.endsWith('/config?settings=true')) return Response.json({ settings: { folder_mode: 'fixed' } });
    if (url.includes('/resources/img1')) return Response.json(sources.img1);
    if (url.includes('/resources/raw1')) return Response.json(sources.raw1);
    if (url.includes('/resources/priv1')) return Response.json(sources.priv1);
    if (url.includes('/resources/image/upload?')) {
      return Response.json({ resources: [...existingIds].map((id) => ({ public_id: id })) });
    }
    if (url.includes('/resources/raw/upload?')) {
      return Response.json({ resources: [...existingIds].map((id) => ({ public_id: id })) });
    }
    if (url.endsWith('/upload')) {
      const params = new URLSearchParams(options.body);
      const pid = params.get('public_id');
      uploads.push({ url, params });
      if (existingIds.has(pid)) return Response.json({ public_id: pid, existing: true });
      existingIds.add(pid);
      return Response.json({ public_id: pid, asset_id: `new_${uploads.length}`, secure_url: `https://example.test/${pid}` });
    }
    throw new Error(`Unexpected fetch: ${url}`);
  });

  // Copying to a different folder where dest/hero already exists falls back to dest/hero-copy
  const copied = await invoke('fixed1', { assetId: 'img1', folder: 'dest' });
  assert.equal(copied.public_id, 'dest/hero-copy');
  assert.equal(uploads.at(-1).params.get('overwrite'), 'false');
  assert.equal(uploads.at(-1).params.get('asset_folder'), null);
  assert.equal(uploads.at(-1).params.get('folder'), null);
  assert.equal(uploads.at(-1).params.get('tags'), 'featured,web');

  // Copying a raw file into the same folder preserves the .pdf extension and increments copy counter
  const rawCopied = await invoke('fixed1', { assetId: 'raw1', folder: 'docs' });
  assert.equal(rawCopied.public_id, 'docs/report-copy-2.pdf');
  assert.ok(uploads.at(-1).url.endsWith('/raw/upload'));

  // Copying to root uses clean top-level public_id
  const rootCopied = await invoke('fixed1', { assetId: 'img1', folder: '' });
  assert.equal(rootCopied.public_id, 'hero');

  // Authenticated assets are rejected
  await assert.rejects(invoke('fixed1', { assetId: 'priv1', folder: 'dest' }), /public uploads/);
});

test('copyToFolder copies in dynamic mode with asset_folder and a unique public_id', async (t) => {
  const invoke = createInvoker();
  t.mock.method(pool, 'query', async (_sql, [id]) => ({
    rowCount: 1,
    rows: [{ cloud_name: `copy-dyn-${id}`, api_key: 'k', api_secret: 's', is_disabled: false }],
  }));

  const uploads = [];
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    if (url.endsWith('/config?settings=true')) return Response.json({ settings: { folder_mode: 'dynamic' } });
    if (url.includes('/resources/dyn1')) {
      return Response.json({
        type: 'upload',
        resource_type: 'image',
        public_id: 'banner',
        asset_folder: 'campaigns/q1',
        secure_url: 'https://res.cloudinary.com/demo/image/upload/banner.png',
      });
    }
    if (url.includes('/resources/image/upload?')) {
      return Response.json({ resources: [{ public_id: 'banner' }] });
    }
    if (url.endsWith('/upload')) {
      const params = new URLSearchParams(options.body);
      uploads.push({ url, params });
      return Response.json({
        public_id: params.get('public_id'),
        asset_folder: params.get('asset_folder'),
        asset_id: 'dyn_copy_1',
      });
    }
    throw new Error(`Unexpected fetch: ${url}`);
  });

  const copied = await invoke('dyn1', { assetId: 'dyn1', folder: 'campaigns/q2' });
  assert.equal(copied.public_id, 'banner-copy');
  assert.equal(copied.asset_folder, 'campaigns/q2');
  assert.equal(uploads.length, 1);
  assert.equal(uploads[0].params.get('asset_folder'), 'campaigns/q2');
  assert.equal(uploads[0].params.get('overwrite'), 'false');

  const rootCopied = await invoke('dyn1', { assetId: 'dyn1', folder: '' });
  assert.equal(rootCopied.asset_folder, '');
  assert.equal(uploads[1].params.get('asset_folder'), '');
});
