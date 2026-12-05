import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// Execute the actual auth helpers and interceptor with mocked transport/storage.
const source = fs.readFileSync(new URL('../services/realApi.js', import.meta.url), 'utf8');
const helpers = source.slice(source.indexOf('const AUTH_STORAGE_KEY'), source.indexOf('// ─── Adapter / Mapper'));
const setup = (refreshStatus, refreshToken = 'refresh') => {
  const values = new Map([['auth-storage', JSON.stringify({ state: { token: 'access', refreshToken } })]]);
  const events = [];
  let handleError;
  let refreshCalls = 0;
  const http = Object.assign(async request => ({ request }), { interceptors: {
    request: { use() {} }, response: { use(_success, failure) { handleError = failure; } },
  } });
  const window = { localStorage: {
    getItem: key => values.get(key), setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  }, dispatchEvent: event => events.push(event) };
  const axios = { post: async () => {
    refreshCalls++;
    if (refreshStatus === 200) return { data: { token: 'renewed' } };
    throw { response: { status: refreshStatus, data: { message: 'refresh failed' } } };
  } };
  Function('http', 'axios', 'window', 'CustomEvent', 'API_BASE', 'attachOperationIdentity', helpers)(
    http, axios, window, class { constructor(type) { this.type = type; } }, 'http://127.0.0.1', () => {},
  );
  const fail = (status, message = 'request failed', url = '/orders') => handleError({
    config: { url }, response: { status, data: { message } },
  });
  return { fail, values, events, refreshCalls: () => refreshCalls };
};

for (const status of [0, 404, 429, 500, 503]) {
  test(`refresh failure ${status} preserves the stored session`, async () => {
    const ctx = setup(status);
    await assert.rejects(ctx.fail(401));
    assert.ok(ctx.values.has('auth-storage'));
    assert.equal(ctx.events.length, 0);
  });
}
for (const status of [401, 403]) {
  test(`refresh rejection ${status} clears the session`, async () => {
    const ctx = setup(status);
    await assert.rejects(ctx.fail(401));
    assert.equal(ctx.values.has('auth-storage'), false);
    assert.equal(ctx.events.length, 1);
  });
}
for (const [status, message] of [[500, 'invalid token'], [403, 'Permission denied'], [429, 'token expired']]) {
  test(`unrelated ${status} error does not refresh or log out`, async () => {
    const ctx = setup(200);
    await assert.rejects(ctx.fail(status, message));
    assert.equal(ctx.refreshCalls(), 0);
    assert.ok(ctx.values.has('auth-storage'));
  });
}
test('403 with an expired token refreshes and retries with the new token', async () => {
  const ctx = setup(200);
  const result = await ctx.fail(403, 'jwt expired');
  assert.equal(result.request.headers.Authorization, 'Bearer renewed');
  assert.equal(ctx.refreshCalls(), 1);
});
test('401 without a refresh token clears the session', async () => {
  const ctx = setup(200, null);
  await assert.rejects(ctx.fail(401));
  assert.equal(ctx.values.has('auth-storage'), false);
});
test('public login rejection does not clear a stored session', async () => {
  const ctx = setup(401);
  await assert.rejects(ctx.fail(401, 'invalid credentials', '/auth/login'));
  assert.ok(ctx.values.has('auth-storage'));
  assert.equal(ctx.refreshCalls(), 0);
});
