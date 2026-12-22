import test from 'node:test';
import assert from 'node:assert/strict';
import { isComplete, parseCredentials } from './credentials.js';

const KEY = '123456789012345';
const SECRET = 'aB3dE6gH9jK2mN5pQ8sT1vW4xYz';
const ALL = { cloud_name: 'my-cloud', api_key: KEY, api_secret: SECRET };

test('reads every form credentials are usually copied in', () => {
  for (const text of [
    `cloudinary://${KEY}:${SECRET}@my-cloud`,
    `CLOUDINARY_URL="cloudinary://${KEY}:${SECRET}@my-cloud?secure=true"`,
    `export CLOUDINARY_CLOUD_NAME=my-cloud\nCLOUDINARY_API_KEY=${KEY}\nCLOUDINARY_API_SECRET='${SECRET}'`,
    `cloudinary.config({ cloud_name: 'my-cloud', api_key: '${KEY}', api_secret: '${SECRET}' });`,
    JSON.stringify({ cloudName: 'my-cloud', apiKey: KEY, apiSecret: SECRET }),
    `Cloud name: my-cloud\nAPI Key: ${KEY}\nAPI Secret: ${SECRET}`,
  ]) assert.deepEqual(parseCredentials(text), { values: ALL, note: null }, text);
});

test('keeps the cloud name from the template Cloudinary shows, and says what is missing', () => {
  assert.deepEqual(
    parseCredentials('CLOUDINARY_URL=cloudinary://<your_api_key>:<your_api_secret>@my-cloud'),
    { values: { cloud_name: 'my-cloud' }, note: 'placeholder' },
  );
  assert.deepEqual(parseCredentials('*********************************'), { values: {}, note: 'masked' });
});

test('recognises single values by shape and leaves the rest alone', () => {
  assert.deepEqual(parseCredentials(` ${KEY}\n`).values, { api_key: KEY });
  assert.deepEqual(parseCredentials(SECRET).values, { api_secret: SECRET });
  assert.deepEqual(parseCredentials('https://res.cloudinary.com/my-cloud/image/upload/a.jpg').values, { cloud_name: 'my-cloud' });
  assert.deepEqual(parseCredentials('my-cloud'), { values: {}, note: null });
  assert.deepEqual(parseCredentials(undefined), { values: {}, note: null });
});

test('isComplete waits for plausible values before anything is sent', () => {
  assert.equal(isComplete(ALL), true);
  assert.equal(isComplete({ ...ALL, api_key: 'not-a-key' }), false);
  assert.equal(isComplete({ ...ALL, api_secret: '' }), false);
});
