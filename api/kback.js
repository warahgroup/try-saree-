// Called only by the Kaggle worker: GET fetches her input crops, POST reports progress and finished pictures. Per-job token.
import { BadRequest } from '../lib/http.js';
import { meta, sameSecret, readBlob, writeStatus, putImage, cleanup } from '../lib/jobs.js';

export default async function handler(req, res) {
  try {
    const q = req.method === 'GET' ? (req.query || Object.fromEntries(new URL(req.url, 'http://x').searchParams)) : (typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {});
    const id = q.job, m = await meta(id);
    if (!m || !sameSecret(q.token, m.tokenHash)) return res.status(404).json({ error: 'not found' });
    if (req.method === 'GET') {
      const f = q.file === 'saree' ? 'saree' : 'body';
      const b = await readBlob(`jobs/${id}/in/${f}.jpg`);
      if (!b) return res.status(404).json({ error: 'gone' });
      res.setHeader('content-type', b.type); res.setHeader('cache-control', 'no-store');
      res.statusCode = 200; return res.end(b.buf);
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
    const kind = String(q.kind || '');
    if (kind === 'view') {
      const view = ['front', 'back', 'side'].includes(q.view) ? q.view : null;
      if (!view) throw new BadRequest('view');
      await putImage(`jobs/${id}/out/${view}.jpg`, q.image);
      await writeStatus(id, { views: { [view]: { passed: !!q.passed, v: Date.now() } } });
    } else if (['progress', 'rejected', 'failed', 'done'].includes(kind)) {
      await writeStatus(id, { kind, stage: String(q.stage || '').slice(0, 30), pct: Math.max(0, Math.min(100, Number(q.pct) || 0)), note: String(q.note || q.problem || '').slice(0, 200) });
      if (kind !== 'progress') await cleanup(id).catch(() => {});
    } else throw new BadRequest('kind');
    return res.status(200).json({ ok: true });
  } catch (e) {
    return res.status(e.status || 500).json({ error: e.message });
  }
}
