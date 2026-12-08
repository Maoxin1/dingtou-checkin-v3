import assert from 'node:assert/strict';
import test from 'node:test';
import { syncApi } from './sync-server.mjs';

test('sync API derives the account from the session and guards revision writes', async t => {
  const env = {
    NEON_AUTH_URL: 'https://auth.example.test/auth',
    DATABASE_URL: 'postgresql://app@db.example.test/app'
  };
  let signedIn = false;
  let dbCalls = 0;
  t.mock.method(globalThis, 'fetch', async (url, args) => {
    if (url.startsWith(env.NEON_AUTH_URL)) {
      assert.equal(args.headers.get('Cookie'), '__Secure-neon-auth.session_token=fixture');
      return Response.json(signedIn ? { user: { id: 'server-user', emailVerified: true } } : null);
    }
    dbCalls++;
    const { query, params } = JSON.parse(args.body);
    assert.match(query, /WHERE user_id = \$1 AND revision = \$3/);
    assert.equal(params[0], 'server-user');
    assert.equal(params[2], '3');
    return Response.json({ rows: [] });
  });
  const url = 'https://app.example.test/api/sync';
  const headers = { Cookie: 'app_cookie=ignore; __Secure-neon-auth.session_token=fixture' };
  const parse = JSON.parse;
  assert.equal((await syncApi(new Request(url, { headers }), env, parse)).status, 401);
  assert.equal(dbCalls, 0);
  signedIn = true;
  const body = JSON.stringify({ account: 'different-user', revision: 3, snapshot: {} });
  assert.equal((await syncApi(new Request(url, { method: 'POST', body, headers }), env, parse)).status, 403);
  const post = new Request(url, { method: 'POST', body, headers: { ...headers, Origin: new URL(url).origin } });
  assert.equal((await syncApi(post, env, parse)).status, 409);
  assert.equal(dbCalls, 1);
});
