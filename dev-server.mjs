// Local runner: serves public/ and the api/ routes the same way Vercel does. `npm run dev`, then open http://localhost:3000
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.dirname(fileURLToPath(import.meta.url));
try { for (const line of (await readFile(path.join(root, '.env'), 'utf8')).split('\n')) { const m = /^([A-Z_]+)=(.*)$/.exec(line.trim()); if (m && !process.env[m[1]]) process.env[m[1]] = m[2]; } } catch { /* no .env: demo mode */ }
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.jpg': 'image/jpeg', '.png': 'image/png' };
const ROUTES = ['config', 'read', 'generate', 'check', 'kstart', 'kstatus', 'kback', 'kimg'];

export function wrapRes(res) {
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (o) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(o)); return res; };
  return res;
}
export const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const m = /^\/api\/([a-z]+)$/.exec(url.pathname);
  if (m && ROUTES.includes(m[1])) {
    let raw = ''; for await (const chunk of req) { raw += chunk; if (raw.length > 12_000_000) { res.statusCode = 413; return res.end(); } }
    try { req.body = raw ? JSON.parse(raw) : {}; } catch { req.body = {}; }
    const mod = await import(path.join(root, 'api', m[1] + '.js'));
    return mod.default(req, wrapRes(res));
  }
  const file = path.normalize(path.join(root, 'public', url.pathname === '/' ? 'index.html' : url.pathname));
  if (!file.startsWith(path.join(root, 'public'))) { res.statusCode = 403; return res.end(); }
  try { const data = await readFile(file); res.setHeader('content-type', TYPES[path.extname(file)] || 'application/octet-stream'); res.end(data); }
  catch { res.statusCode = 404; res.end('Not found'); }
});
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 3000;
  server.listen(port, () => console.log(`Saree try-on on http://localhost:${port} (${process.env.GEMINI_API_KEY ? 'live' : 'demo'} mode)`));
}
