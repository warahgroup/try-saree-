// Thin Gemini API client. The key stays on the server.
const BASE = 'https://generativelanguage.googleapis.com/v1beta/models/';

export class ModelError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

function part(img) { return { inline_data: { mime_type: img.mime, data: img.data } }; }

export async function callGemini({ model, prompt, images = [], wantImage = false, json = false, aspect = '3:4', size = '1K', key = process.env.GEMINI_API_KEY, fetchImpl = fetch }) {
  if (!key) throw new ModelError('no_key', 'GEMINI_API_KEY is not set');
  const parts = [];
  for (const img of images) {
    if (img.label) parts.push({ text: img.label });
    parts.push(part(img));
  }
  parts.push({ text: prompt });
  const generationConfig = {};
  if (wantImage) {
    generationConfig.responseModalities = ['IMAGE'];
    generationConfig.imageConfig = { aspectRatio: aspect, imageSize: size };
  }
  if (json) generationConfig.responseMimeType = 'application/json';
  const res = await fetchImpl(BASE + encodeURIComponent(model) + ':generateContent', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig })
  });
  const text = await res.text();
  let body;
  try { body = JSON.parse(text); } catch { body = null; }
  if (!res.ok) {
    const msg = body?.error?.message || text.slice(0, 300);
    throw new ModelError(res.status === 429 ? 'busy' : 'upstream', `Model error ${res.status}: ${msg}`);
  }
  if (body?.promptFeedback?.blockReason) throw new ModelError('refused', 'Request blocked: ' + body.promptFeedback.blockReason);
  const cand = body?.candidates?.[0];
  const outParts = cand?.content?.parts || [];
  if (wantImage) {
    // With thinking on, interim images can come first; the last image is the final render.
    const imgs = outParts.filter((p) => p.inlineData || p.inline_data).map((p) => p.inlineData || p.inline_data);
    const last = imgs[imgs.length - 1];
    if (!last) throw new ModelError(cand?.finishReason && /SAFETY|PROHIBITED|BLOCK/.test(cand.finishReason) ? 'refused' : 'no_image', 'No picture returned (' + (cand?.finishReason || 'unknown') + ')');
    return { mime: last.mimeType || last.mime_type || 'image/png', data: last.data };
  }
  const out = outParts.map((p) => p.text || '').join('');
  if (!json) return out;
  try { return JSON.parse(out.replace(/^```json\s*|```\s*$/g, '')); }
  catch { throw new ModelError('bad_json', 'Checker did not return JSON'); }
}
