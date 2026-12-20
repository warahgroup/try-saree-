// The phone polls this: progress, finished views, or the reason a photo was rejected. Needs the job's viewing key.
import { handle } from '../lib/http.js';
import { meta, sameSecret, readStatus, kernelStatus } from '../lib/jobs.js';

export default function handler(req, res) {
  return handle(req, res, async (b) => {
    const q = req.method === 'GET' ? (req.query || {}) : b;
    const m = await meta(q.job);
    if (!m || !sameSecret(q.key, m.keyHash)) throw Object.assign(new Error('Unknown job'), { status: 404 });
    const last = await readStatus(q.job);
    const views = {};
    for (const [v, info] of Object.entries(last.views || {})) views[v] = { passed: info.passed, url: `/api/kimg?job=${q.job}&key=${encodeURIComponent(q.key)}&view=${v}&v=${info.v}` };
    let kaggle = null;
    if (!['done', 'rejected', 'failed'].includes(last.kind) && Date.now() - m.created > 60_000) {
      try { kaggle = (await kernelStatus()).status || null; } catch { kaggle = null; }
    }
    const crashed = kaggle && /error|cancel/i.test(kaggle);
    return { state: crashed ? 'failed' : (last.kind || 'progress'), stage: last.stage, pct: last.pct, note: crashed ? 'The free GPU stopped. Please try again.' : last.note, views, kaggle, elapsed: Math.round((Date.now() - m.created) / 1000) };
  });
}
