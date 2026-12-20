// Streams a finished picture to the phone that started the job.
import { meta, sameSecret, readBlob } from '../lib/jobs.js';
export default async function handler(req, res) {
  const q = req.query || Object.fromEntries(new URL(req.url, 'http://x').searchParams);
  const m = await meta(q.job).catch(() => null);
  if (!m || !sameSecret(q.key, m.keyHash) || !['front', 'back', 'side'].includes(q.view)) { res.statusCode = 404; return res.end('not found'); }
  const b = await readBlob(`jobs/${q.job}/out/${q.view}.jpg`);
  if (!b) { res.statusCode = 404; return res.end('not ready'); }
  res.setHeader('content-type', b.type); res.setHeader('cache-control', 'private, max-age=3600');
  res.statusCode = 200; return res.end(b.buf);
}
