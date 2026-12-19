// Makes the drape reference library with the picture model: 8 drapes x 4 builds x 3 views = 96 pictures,
// all made-up women (not real people) in a plain cream saree with a thin dark border, so only the drape's shape is learned.
// Cost at 1K: about $0.0336 each, about $3.25 in all. Run on a computer with Node 20+:
//   GEMINI_API_KEY=... node scripts/make-references.mjs            (all)
//   GEMINI_API_KEY=... node scripts/make-references.mjs nivi       (one drape)
// Then look at every picture in public/refs/, delete any that are wrong, and commit the rest.
import { mkdir, writeFile, access } from 'node:fs/promises';
import path from 'node:path';
import { DRAPES, BUILDS, VIEWS } from '../lib/drapes.js';
import { callGemini } from '../lib/gemini.js';

const model = process.env.IMAGE_MODEL || 'gemini-nano-banana-2.1';
const only = process.argv[2];
const BUILD_WORDS = { petite: 'a petite South Indian woman, about 150 cm tall, slim', average: 'a South Indian woman of average height and build', tall: 'a tall South Indian woman, about 172 cm, slender', fuller: 'a South Indian woman with a fuller, plus-size figure' };
const VIEW_WORDS = { front: 'seen from the front', back: 'seen directly from behind', side: 'seen from her left side, a 90-degree profile' };

for (const d of DRAPES) {
  if (only && d.id !== only) continue;
  const dir = path.join('public', 'refs', d.id);
  await mkdir(dir, { recursive: true });
  for (const b of BUILDS) for (const v of VIEWS) {
    const file = path.join(dir, `${b}-${v}.jpg`);
    try { await access(file); console.log('skip', file); continue; } catch { /* make it */ }
    const prompt = `A clean catalogue reference photo, full body, plain light-grey studio background, soft even light. ${BUILD_WORDS[b]} (an invented person, not a real or famous person), ${VIEW_WORDS[v]}, standing straight, arms relaxed at her sides.
She wears a plain cream cotton saree with a thin dark-brown border and no other pattern, in the ${d.name} drape. FRONT: ${d.front} BACK: ${d.back} SIDE: ${d.side}
Blouse: plain dark-brown, high round neckline at the base of the neck, elbow-length sleeves. The chest, midriff and back are fully covered by fabric. No jewellery, no flowers, no accessories.`;
    try {
      const img = await callGemini({ model, prompt, wantImage: true, aspect: '3:4', size: '1K' });
      await writeFile(file, Buffer.from(img.data, 'base64'));
      console.log('made', file);
    } catch (e) { console.log('failed', file, e.message); }
  }
}
