// Small helpers shared by the API routes (Vercel Node functions and the local dev server).
export class BadRequest extends Error { constructor(msg) { super(msg); this.status = 400; } }

const MAX_IMAGE_CHARS = 3_000_000; // about 2.2 MB of picture per image
const DATA_URL = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/;
const DEMO_SVG = /^data:(image\/svg\+xml);base64,([A-Za-z0-9+/=]+)$/;

export function parseImage(value, name, { optional = false, allowDemoSvg = false } = {}) {
  if (value == null || value === '') {
    if (optional) return null;
    throw new BadRequest(`Missing ${name}`);
  }
  if (typeof value !== 'string' || value.length > MAX_IMAGE_CHARS) throw new BadRequest(`${name} is too large or not a picture`);
  const m = DATA_URL.exec(value) || (allowDemoSvg ? DEMO_SVG.exec(value) : null);
  if (!m) throw new BadRequest(`${name} is not a JPEG, PNG or WebP picture`);
  return { mime: m[1], data: m[2] };
}

export function pick(value, allowed, fallback) {
  return allowed.includes(value) ? value : fallback;
}

export function cleanText(value, max = 80) {
  if (typeof value !== 'string') return '';
  return value.replace(/[^\p{L}\p{N} #,.()'-]/gu, '').slice(0, max);
}

export function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true; // same-origin fetches from older browsers may omit it
  try { return new URL(origin).host === req.headers.host; } catch { return false; }
}

export async function handle(req, res, fn) {
  try {
    if (req.method !== 'POST' && req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
    if (!sameOrigin(req)) return res.status(403).json({ error: 'This app only answers its own page.' });
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const out = await fn(body);
    return res.status(200).json(out);
  } catch (err) {
    const status = err.status || (err.code === 'busy' ? 429 : err.code === 'no_key' ? 500 : 502);
    return res.status(status).json({ error: err.message, code: err.code || 'error' });
  }
}

export const isDemo = () => !process.env.GEMINI_API_KEY;
export const settings = () => ({
  imageModel: process.env.IMAGE_MODEL || 'gemini-nano-banana-2.1',
  checkModel: process.env.CHECK_MODEL || 'gemini-3.1-flash-lite',
  imageSize: ['1K', '2K', '4K'].includes(process.env.IMAGE_SIZE) ? process.env.IMAGE_SIZE : '1K'
});
