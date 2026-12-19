// Drape reference library: public/refs/<drape>/<build>-<view>.jpg (made with scripts/make-references.mjs and approved by hand).
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { DRAPE_IDS, BUILDS, VIEWS } from './drapes.js';

export async function loadRef(drape, build, view) {
  if (!DRAPE_IDS.includes(drape) || !VIEWS.includes(view)) return null;
  const order = [build, 'average', ...BUILDS].filter((b, i, a) => BUILDS.includes(b) && a.indexOf(b) === i);
  for (const b of order) {
    try {
      const buf = await readFile(path.join(process.cwd(), 'public', 'refs', drape, `${b}-${view}.jpg`));
      return { mime: 'image/jpeg', data: buf.toString('base64') };
    } catch { /* not made yet */ }
  }
  return null;
}
