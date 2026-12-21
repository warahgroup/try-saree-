// Free route: store her two crops privately, then start the Kaggle GPU worker. Returns a job id and a viewing key.
import { handle, parseImage, pick, cleanText, BadRequest } from '../lib/http.js';
import { DRAPE_IDS } from '../lib/drapes.js';
import { hasKaggle, newJob, putImage, putJson, writeStatus, hash, pushKernel } from '../lib/jobs.js';

export default function handler(req, res) {
  return handle(req, res, async (b) => {
    if (req.method !== 'POST') throw new BadRequest('POST only');
    if (!hasKaggle()) throw Object.assign(new Error('The free picture service is not set up yet.'), { code: 'no_key', status: 500 });
    parseImage(b.body, 'body'); parseImage(b.saree, 'saree');
    const { id, token, key } = await newJob();
    await putImage(`jobs/${id}/in/body.jpg`, b.body);
    await putImage(`jobs/${id}/in/saree.jpg`, b.saree);
    const host = `https://${req.headers['x-forwarded-host'] || req.headers.host}`;
    const job = {
      id, token, callback: `${host}/api/kback`,
      body: `${host}/api/kback?job=${id}&token=${token}&file=body`, saree: `${host}/api/kback?job=${id}&token=${token}&file=saree`,
      drape: pick(b.drape, DRAPE_IDS, 'nivi'), sleeves: pick(b.sleeves, ['elbow', 'threequarter', 'full'], 'elbow'),
      blouse_name: cleanText(b.blouseName, 40) || 'matching', blouse_hex: /^#[0-9a-fA-F]{6}$/.test(b.blouseHex || '') ? b.blouseHex : '',
      views: ['front', 'back', 'side'], candidates: Number(process.env.KAGGLE_CANDIDATES || 1), tries: 2, upscale: true
    };
    await putJson(`jobs/${id}/meta.json`, { id, tokenHash: hash(token), keyHash: hash(key), drape: job.drape, created: Date.now() });
    await writeStatus(id, { kind: 'progress', stage: 'queued', pct: 1, note: 'Waiting for a free GPU' });
    try { await pushKernel(job); }
    catch (e) { await writeStatus(id, { kind: 'failed', stage: 'queued', note: e.message }).catch(() => {}); console.error('kstart: Kaggle push failed', e.message); throw e; }
    return { job: id, key };
  });
}
