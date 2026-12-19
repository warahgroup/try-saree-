import { cleanText, pick } from './http.js';
import { BUILDS } from './drapes.js';
// Saree facts come back from the browser, so they are cleaned before going into a prompt.
export function cleanFacts(f) {
  if (!f || typeof f !== 'object') return null;
  const out = {};
  for (const k of ['body_colour', 'body_pattern', 'border_colour', 'border_motifs', 'pallu_colour', 'pallu_motifs', 'fabric', 'sheen', 'zari']) out[k] = cleanText(f[k], 80);
  out.border_width = pick(f.border_width, ['thin', 'medium', 'wide'], 'medium');
  out.build = pick(f.build, BUILDS, 'average');
  return out;
}
export function cleanReadResult(r) {
  const f = cleanFacts(r) || {};
  f.saree_visible = r?.saree_visible !== false;
  const sug = Array.isArray(r?.suggested_blouse_colours) ? r.suggested_blouse_colours : [];
  f.suggested_blouse_colours = sug.slice(0, 6).map((c) => ({
    name: cleanText(c?.name, 30) || 'Colour',
    hex: /^#[0-9a-fA-F]{6}$/.test(c?.hex || '') ? c.hex : '#888888',
    why: c?.why === 'matching' ? 'matching' : 'contrast'
  }));
  return f;
}
