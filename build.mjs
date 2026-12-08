import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const output = resolve(process.argv[2] ?? 'dist');
const files = {
  'index.html': 'text/html; charset=utf-8',
  'style.css': 'text/css; charset=utf-8',
  'app.js': 'text/javascript; charset=utf-8',
  'state.js': 'text/javascript; charset=utf-8',
  'sw.js': 'text/javascript; charset=utf-8',
  'sync-client.js': 'text/javascript; charset=utf-8',
  'sync-data.js': 'text/javascript; charset=utf-8',
  'manifest.webmanifest': 'application/manifest+json; charset=utf-8',
  'icon-192.png': 'image/png',
  'icon-512.png': 'image/png'
};

const source = name => new URL(name, import.meta.url);
const assets = Object.fromEntries(await Promise.all(Object.entries(files).map(async ([name, type]) => [
  '/' + name, [type, (await readFile(source(name))).toString('base64')]
])));
const modules = await Promise.all(['state.js', 'sync-data.js', 'sync-server.mjs'].map(name => readFile(source(name), 'utf8')));
const router = `
const embedded = ${JSON.stringify(assets)};
const parseSnapshot = raw => globalThis.DingtouSyncData.project(globalThis.Dingtou.readBackup(raw));

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path.startsWith('/api/')) return syncApi(request, env, parseSnapshot);
    const asset = embedded[path === '/' ? '/index.html' : path];
    if (!Object.hasOwn(embedded, path === '/' ? '/index.html' : path)) return new Response(null, { status: 404 });
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405 });
    const [type, base64] = asset;
    const bytes = request.method === 'HEAD' ? null : Uint8Array.from(atob(base64), c => c.charCodeAt(0));
    return new Response(bytes, { headers: { 'Content-Type': type, 'Cache-Control': 'no-cache' } });
  }
};
`;

await mkdir(resolve(output, 'server'), { recursive: true });
await writeFile(resolve(output, 'server/index.js'), modules.join('\n') + router);
