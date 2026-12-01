import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.localStorage = { getItem: () => null, setItem() {} };
const { store } = await import('../js/store.js');
const { pushToDrive } = await import('../js/drive.js');

test('does nothing until a link and secret are set', async () => {
  assert.deepEqual(await pushToDrive(), { ok: false, error: 'Not set up' });
});

test('sends the four files with the secret and records success', async () => {
  store.updateSettings({ driveUrl: 'https://script.example/exec', driveKey: 'abc' });
  let sent;
  globalThis.fetch = async (url, init) => { sent = { url, init }; return { json: async () => ({ ok: true }) }; };
  const r = await pushToDrive({ force: true });
  assert.equal(r.ok, true);
  const body = JSON.parse(sent.init.body);
  assert.equal(body.key, 'abc');
  assert.deepEqual(body.files.map((f) => f.name), ['income-summary.md', 'shifts.csv', 'weeks.csv', 'data.json']);
  assert.equal(sent.init.headers['Content-Type'], 'text/plain;charset=utf-8');
  assert.ok(store.get().settings.driveAt);
});

test('skips when nothing changed, and reports a wrong key', async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls++; return { json: async () => ({ ok: true }) }; };
  assert.equal((await pushToDrive()).skipped, true);
  assert.equal(calls, 0);
  globalThis.fetch = async () => ({ json: async () => ({ ok: false, error: 'wrong key' }) });
  const r = await pushToDrive({ force: true });
  assert.deepEqual(r, { ok: false, error: 'wrong key' });
  assert.equal(store.get().settings.driveError, 'wrong key');
});

test('offline gives a friendly message', async () => {
  globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
  const r = await pushToDrive({ force: true });
  assert.match(r.error, /Couldn't reach Google/);
});

test('backup does not include the secret', () => {
  assert.equal(JSON.parse(store.backup()).settings.driveKey, '');
});
