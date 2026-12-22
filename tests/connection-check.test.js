import test from 'node:test';
import assert from 'node:assert/strict';
import { checkConnection } from '../server/cloudinary-connection.js';

const creds = { cloudName: 'my-cloud', apiKey: '1', apiSecret: 's' };
const answer = (routes) => async (url) => {
  const [body, status = 200] = routes[Object.keys(routes).find((path) => url.includes(path))];
  return Response.json(body, { status });
};
const fails = (message, status = 401) => answer({ '/ping': [{ error: { message } }, status] });

test('a working key reports what was connected', async () => {
  const result = await checkConnection(creds, answer({
    '/ping': [{ status: 'ok' }],
    '/config': [{ settings: { folder_mode: 'fixed' } }],
    '/usage': [{ plan: 'Free', credits: { usage: 46.6, limit: 67 }, resources: 412 }],
  }));
  assert.deepEqual(result, { ok: true, folder_mode: 'fixed', plan: 'Free', credits: { usage: 46.6, limit: 67 }, assets: 412 });
});

test('each mistake points at the value to fix', async () => {
  await assert.rejects(checkConnection(creds, fails('cloud_name mismatch')), { field: 'cloud_name', status: 400 });
  await assert.rejects(checkConnection(creds, fails('api_secret mismatch')), { field: 'api_secret', status: 400 });
  await assert.rejects(checkConnection(creds, fails('not allowed', 403)), { field: 'role', status: 400 });
  await assert.rejects(checkConnection(creds, async () => { throw new TypeError('offline'); }), /reach Cloudinary/);
});

test('a key that cannot read folder settings is refused, but one that cannot see usage is fine', async () => {
  const base = { '/ping': [{ status: 'ok' }] };
  await assert.rejects(checkConnection(creds, answer({ ...base, '/config': [{}, 403], '/usage': [{}, 403] })), { field: 'role' });
  const result = await checkConnection(creds, answer({ ...base, '/config': [{ settings: { folder_mode: 'dynamic' } }], '/usage': [{}, 403] }));
  assert.equal(result.credits, null);
});
