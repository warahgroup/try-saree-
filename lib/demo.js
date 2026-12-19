// Demo mode: no key, no cost. Draws a simple figure in the sampled saree colours so the whole flow can be tried.
import { getDrape } from './drapes.js';

const hex = (v, d) => (/^#[0-9a-fA-F]{6}$/.test(v || '') ? v : d);

export function demoRead(colors = {}) {
  const body = hex(colors.saree, '#8A1C2B');
  return {
    body_colour: 'sampled colour ' + body, body_pattern: 'small motifs', border_colour: 'sampled colour ' + hex(colors.border, '#C9982E'),
    border_width: 'medium', border_motifs: 'plain band', zari: 'gold', pallu_colour: 'same as body', pallu_motifs: 'stripes',
    fabric: 'silk', sheen: 'soft', build: 'average', saree_visible: true,
    suggested_blouse_colours: [
      { name: 'Bottle green', hex: '#1E5C3A', why: 'contrast' },
      { name: 'Mustard', hex: '#C58B12', why: 'contrast' },
      { name: 'Peacock blue', hex: '#145A7A', why: 'contrast' },
      { name: 'Ivory', hex: '#F3EAD7', why: 'contrast' },
      { name: 'Matching', hex: body, why: 'matching' }
    ]
  };
}

function figure(view, s, b, bl) {
  const skin = '#8D5A3B', hair = '#2B1B14';
  const feet = `<ellipse cx="86" cy="388" rx="12" ry="5" fill="${skin}"/><ellipse cx="114" cy="388" rx="12" ry="5" fill="${skin}"/>`;
  const arms = `<rect x="52" y="126" width="12" height="52" rx="6" fill="${skin}"/><rect x="136" y="126" width="12" height="52" rx="6" fill="${skin}"/><circle cx="58" cy="180" r="7" fill="${skin}"/><circle cx="142" cy="180" r="7" fill="${skin}"/>`;
  const blouse = `<path d="M70 86 Q100 78 130 86 L134 152 L66 152 Z" fill="${bl}"/><path d="M70 86 L54 92 L50 132 L66 132 Z" fill="${bl}"/><path d="M130 86 L146 92 L150 132 L134 132 Z" fill="${bl}"/>`;
  const skirt = `<path d="M68 150 L132 150 L150 384 L50 384 Z" fill="${s}"/><path d="M53 360 L147 360 L150 384 L50 384 Z" fill="${b}"/>`;
  if (view === 'side') {
    return `<ellipse cx="94" cy="388" rx="20" ry="5" fill="${skin}"/><path d="M80 150 L120 150 L130 384 L72 384 Z" fill="${s}"/><path d="M74 360 L128 360 L130 384 L72 384 Z" fill="${b}"/><rect x="94" y="66" width="14" height="22" fill="${skin}"/><path d="M82 86 L118 86 L120 152 L80 152 Z" fill="${bl}"/><path d="M108 86 L124 90 L126 252 L108 252 Z" fill="${s}"/><path d="M108 240 L126 240 L126 252 L108 252 Z" fill="${b}"/><path d="M80 152 L100 88 L110 90 L92 158 Z" fill="${s}"/><path d="M90 88 L108 88 L110 132 L92 132 Z" fill="${bl}"/><rect x="94" y="128" width="13" height="50" rx="6" fill="${skin}"/><circle cx="96" cy="48" r="21" fill="${skin}"/><path d="M96 27 Q120 27 118 54 Q116 64 106 66 Q100 44 96 27 Z" fill="${hair}"/><circle cx="120" cy="60" r="9" fill="${hair}"/>`;
  }
  const head = view === 'back'
    ? `<circle cx="100" cy="48" r="22" fill="${hair}"/><circle cx="100" cy="68" r="11" fill="${hair}"/>`
    : `<circle cx="100" cy="48" r="22" fill="${skin}"/><path d="M77 50 Q76 22 100 22 Q124 22 123 50 Q117 33 100 33 Q83 33 77 50 Z" fill="${hair}"/>`;
  const pallu = view === 'back'
    ? `<path d="M66 82 L98 86 L100 262 L64 262 Z" fill="${s}"/><path d="M64 250 L100 250 L100 262 L64 262 Z" fill="${b}"/>`
    : `<path d="M58 168 L104 182 L140 100 L120 82 Z" fill="${s}"/><path d="M58 168 L104 182 L102 190 L56 176 Z" fill="${b}"/>`;
  return feet + skirt + arms + `<rect x="92" y="68" width="16" height="20" fill="${skin}"/>` + blouse + pallu + head;
}

export function demoImage({ view, colors = {}, blouseHex, drape }) {
  const s = hex(colors.saree, '#8A1C2B'), b = hex(colors.border, '#C9982E'), bl = hex(blouseHex, '#1E5C3A');
  const d = getDrape(drape);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800" viewBox="0 0 300 400"><rect width="300" height="400" fill="#F3F1EF"/><g transform="translate(50,0)">${figure(view, s, b, bl)}</g><rect x="8" y="8" width="132" height="22" rx="11" fill="#ffffff"/><text x="74" y="23" font-family="sans-serif" font-size="11" text-anchor="middle" fill="#6B5A50">DEMO · ${d.name.replace(/[<&>]/g, '')}</text></svg>`;
  return { mime: 'image/svg+xml', data: Buffer.from(svg).toString('base64') };
}

// In demo mode the back view fails its first check, to show the quiet retry.
export function demoCheck({ view, attempt, showRetry }) {
  const fail = showRetry && view === 'back' && attempt === 1;
  const checks = {};
  for (const k of ['modesty', 'no_nudity', 'no_additions', 'identity', 'background', 'anatomy', 'saree_colour', 'saree_pattern', 'drape', 'blouse', 'consistency', 'quality']) {
    checks[k] = { pass: true, reason: 'demo' };
  }
  if (fail) checks.anatomy = { pass: false, reason: 'demo: left hand looks wrong' };
  if (fail) checks.saree_pattern = { pass: false, reason: 'demo: border too thin' };
  return { checks, issues_for_retry: fail ? 'left hand looks wrong; border too thin' : '' };
}
