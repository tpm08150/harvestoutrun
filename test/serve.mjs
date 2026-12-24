/* The game with a working shared board, for trying things here:
     npm start      then http://localhost:5194
   The board lives in memory and is gone when this stops. The live one is
   never touched. */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import './blobs.mjs';
const { default: times } = await import('../netlify/functions/times.mjs');
const { default: race } = await import('../netlify/functions/race.mjs');
const API = { '/api/times': times, '/api/race': race };

const root = fileURLToPath(new URL('..', import.meta.url)), port = +process.env.PORT || 5194;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
createServer(async (q, s) => {
  const u = new URL(q.url, `http://localhost:${port}`);
  if (API[u.pathname]) {
    const parts = []; for await (const c of q) parts.push(c);
    const r = await API[u.pathname](new Request(u, { method: q.method, body: parts.length ? Buffer.concat(parts) : undefined }));
    s.writeHead(r.status, Object.fromEntries(r.headers)); return s.end(await r.text());
  }
  const f = normalize(join(root, u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname)));
  if (!f.startsWith(root) || f.includes(sep + '.')) { s.writeHead(404); return s.end(); }
  try { const b = await readFile(f); s.writeHead(200, { 'Content-Type': TYPES[extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); s.end(b); } catch { s.writeHead(404); s.end(); }
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
