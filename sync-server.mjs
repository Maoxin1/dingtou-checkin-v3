const endpoints = new Map([
  ['/api/auth/email-otp/send-verification-otp', 'POST'],
  ['/api/auth/sign-in/email-otp', 'POST'],
  ['/api/auth/get-session', 'GET'],
  ['/api/auth/sign-out', 'POST']
]);

const json = (data, status = 200) => Response.json(data, {
  status, headers: { 'Cache-Control': 'no-store' }
});

function authHeaders(request) {
  const requestURL = new URL(request.url);
  const headers = new Headers({ Origin: requestURL.origin });
  const cookies = request.headers.get('Cookie')?.split(';')
    .filter(cookie => /^\s*(?:__(?:Secure|Host)-)?(?:neon[-_]auth|better-auth)[._-]/i.test(cookie));
  if (cookies?.length) headers.set('Cookie', cookies.join(';'));
  return headers;
}

function authFetch(request, env, path, body = undefined) {
  const headers = authHeaders(request);
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  return fetch(env.NEON_AUTH_URL.replace(/\/$/, '') + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers, body, redirect: 'manual'
  });
}

async function requestText(request, maxBytes) {
  const reader = request.body?.getReader();
  if (!reader) return '';
  const decoder = new TextDecoder();
  let text = '';
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      size += value.byteLength;
      if (size > maxBytes) throw new RangeError('body too large');
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

async function sql(env, query, params) {
  const hostname = new URL(env.DATABASE_URL).hostname;
  const result = await fetch(`https://${hostname}/sql`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Neon-Connection-String': env.DATABASE_URL,
      'Neon-Raw-Text-Output': 'true',
      'Neon-Array-Mode': 'false'
    },
    body: JSON.stringify({ query, params })
  });
  if (!result.ok) throw new Error('sync database request failed');
  return (await result.json()).rows[0];
}

export async function syncApi(request, env, parseSnapshot) {
  const url = new URL(request.url);
  const method = request.method;
  const route = url.pathname;
  if (!env.NEON_AUTH_URL || !env.DATABASE_URL) return json({ error: 'unavailable' }, 503);
  if (method === 'POST' && request.headers.get('Origin') !== url.origin) {
    return json({ error: 'origin' }, 403);
  }
  try {
    if (endpoints.get(route) === method) {
      const body = method === 'POST' ? await requestText(request, 4096) : undefined;
      const upstream = await authFetch(request, env, route.slice('/api/auth'.length), body ?? undefined);
      const headers = new Headers({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      for (const cookie of upstream.headers.getSetCookie()) {
        headers.append('Set-Cookie', cookie.replace(/;\s*Domain=[^;]+/gi, ''));
      }
      return new Response(upstream.body, { status: upstream.status, headers });
    }
    if (route !== '/api/sync' || !['GET', 'POST'].includes(method)) return json({ error: 'not found' }, 404);
    const session = await authFetch(request, env, '/get-session?disableCookieCache=true');
    const account = session.ok ? (await session.json())?.user : null;
    if (!account?.id || account.emailVerified !== true) return json({ error: 'login required' }, 401);

    if (method === 'GET') {
      const row = await sql(env, 'SELECT revision, snapshot FROM dingtou.sync_records WHERE user_id = $1', [account.id]);
      return json(row ? { revision: Number(row.revision), snapshot: JSON.parse(row.snapshot) } :
        { revision: 0, snapshot: null });
    }

    let body;
    let snapshot;
    try {
      body = JSON.parse(await requestText(request, 2_000_000));
      const raw = JSON.stringify(body.snapshot);
      snapshot = parseSnapshot(raw);
      if (JSON.stringify(snapshot) !== raw) return json({ error: 'unexpected snapshot fields' }, 400);
      if (!Number.isSafeInteger(body.revision) || body.revision < 0 || body.revision >= 2147483647) {
        return json({ error: 'invalid revision' }, 400);
      }
    } catch {
      return json({ error: 'invalid snapshot' }, 400);
    }
    const row = body.revision === 0
      ? await sql(env, `INSERT INTO dingtou.sync_records (user_id, revision, snapshot)
          VALUES ($1, 1, $2::jsonb) ON CONFLICT (user_id) DO NOTHING RETURNING revision`,
        [account.id, JSON.stringify(snapshot)])
      : await sql(env, `UPDATE dingtou.sync_records SET snapshot = $2::jsonb, revision = revision + 1, updated_at = now()
          WHERE user_id = $1 AND revision = $3::integer RETURNING revision`,
        [account.id, JSON.stringify(snapshot), String(body.revision)]);
    return row ? json({ revision: Number(row.revision) }) : json({ error: 'revision conflict' }, 409);
  } catch (error) {
    if (error instanceof RangeError) return json({ error: 'request too large' }, 413);
    return json({ error: 'sync unavailable' }, 503);
  }
}
