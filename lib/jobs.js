// Free Kaggle route: job records in a private Vercel Blob store, Kaggle API to start the GPU worker.
import { put, get, del } from '@vercel/blob';
import crypto from 'node:crypto';

export const hasKaggle = () => !!(process.env.KAGGLE_USERNAME && process.env.KAGGLE_KEY && (process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID));
export const KERNEL = () => `${process.env.KAGGLE_USERNAME}/${process.env.KAGGLE_KERNEL || 'saree-tryon-worker'}`;
const rand = () => crypto.randomBytes(18).toString('base64url');
const hash = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
export const sameSecret = (a, b) => { const x = Buffer.from(hash(a)), y = Buffer.from(b || ''); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const opts = (type) => ({ access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: type, ttlDays: 1 });

export async function newJob() {
  return { id: rand(), token: rand(), key: rand() };
}
export async function putJson(path, obj) { return put(path, JSON.stringify(obj), opts('application/json')); }
export async function putImage(path, dataUrl) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(dataUrl || '');
  if (!m) throw Object.assign(new Error('not a picture'), { status: 400 });
  return put(path, Buffer.from(m[2], 'base64'), opts(m[1]));
}
export async function readBlob(path) {
  const r = await get(path, { access: 'private', useCache: false }).catch(() => null);
  if (!r || !r.stream) return null;
  const chunks = []; for await (const c of r.stream) chunks.push(Buffer.from(c));
  return { buf: Buffer.concat(chunks), type: r.blob?.contentType || r.headers?.get?.('content-type') || 'application/octet-stream' };
}
export async function readJson(path) { const b = await readBlob(path); return b ? JSON.parse(b.buf.toString('utf8')) : null; }
export async function meta(id) { if (!/^[A-Za-z0-9_-]{20,40}$/.test(id || '')) return null; return readJson(`jobs/${id}/meta.json`); }
// One status file per job, overwritten by each callback. Keeps Blob "advanced operations" low (free tier: 2,000 a month).
export async function readStatus(id) { return (await readJson(`jobs/${id}/status.json`)) || { kind: 'progress', stage: 'queued', pct: 1, views: {} }; }
export async function writeStatus(id, patch) {
  const cur = await readStatus(id);
  const next = { ...cur, ...patch, views: { ...(cur.views || {}), ...(patch.views || {}) }, at: Date.now() };
  await putJson(`jobs/${id}/status.json`, next);
  return next;
}
export async function cleanup(id) {
  await del([`jobs/${id}/in/body.jpg`, `jobs/${id}/in/saree.jpg`]).catch(() => {});
}
export { rand, hash };

// ---------- Kaggle API ----------
function auth() {
  const k = process.env.KAGGLE_KEY;
  return k.startsWith('KGAT_') ? `Bearer ${k}` : 'Basic ' + Buffer.from(`${process.env.KAGGLE_USERNAME}:${k}`).toString('base64');
}
async function kaggle(path, init = {}) {
  const r = await fetch('https://www.kaggle.com/api/v1/' + path, { ...init, headers: { authorization: auth(), 'content-type': 'application/json', accept: 'application/json', ...(init.headers || {}) } });
  const text = await r.text(); let data = {}; try { data = JSON.parse(text); } catch { data = { raw: text.slice(0, 300) }; }
  if (!r.ok) throw Object.assign(new Error(`Kaggle ${r.status}: ${data.message || data.raw || ''}`.slice(0, 200)), { code: r.status === 401 || r.status === 403 ? 'kaggle_auth' : r.status === 429 ? 'kaggle_busy' : 'kaggle', status: 502 });
  // kernels/push can answer 200 with an error inside (for example a GPU limit or quota).
  if (data && typeof data.error === 'string' && data.error) throw Object.assign(new Error(`Kaggle: ${data.error}`.slice(0, 200)), { code: /quota|limit|exceed|concurrent|busy|maximum|reached|session count/i.test(data.error) ? 'kaggle_busy' : 'kaggle', status: 502 });
  return data;
}
export function workerScript(job, repoRef) {
  const raw = `https://raw.githubusercontent.com/${process.env.WORKER_REPO || 'warahgroup/try-saree-'}/${repoRef}/kaggle`;
  return `# Saree try-on worker run, started by the app. Code: ${raw}
import os, json, subprocess, urllib.request
for f in ["worker.py", "drapes.py"]:
    urllib.request.urlretrieve("${raw}/" + f, f)
os.environ["SAREE_JOB"] = ${JSON.stringify(JSON.stringify(job)).replace(/[\u0080-\uffff]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"))}
subprocess.run(["python", "worker.py"], check=False)
`;
}
export async function pushKernel(job) {
  const body = {
    slug: KERNEL(), newTitle: 'saree-tryon-worker', text: workerScript(job, process.env.WORKER_REF || process.env.VERCEL_GIT_COMMIT_SHA || 'main'), language: 'python', kernelType: 'script',
    isPrivate: true, enableGpu: true, enableTpu: false, enableInternet: true, datasetDataSources: [], competitionDataSources: [], kernelDataSources: [], modelDataSources: [], categoryIds: [],
    machineShape: process.env.KAGGLE_MACHINE || 'NvidiaTeslaT4'
  };
  return kaggle('kernels/push', { method: 'POST', body: JSON.stringify(body) });
}
export async function kernelStatus() {
  const [u, s] = KERNEL().split('/');
  return kaggle(`kernels/status?userName=${encodeURIComponent(u)}&kernelSlug=${encodeURIComponent(s)}`);
}
