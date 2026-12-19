import { handle, isDemo, settings, parseImage, pick, cleanText, BadRequest } from '../lib/http.js';
import { callGemini } from '../lib/gemini.js';
import { frontPrompt, viewPrompt } from '../lib/prompts.js';
import { demoImage } from '../lib/demo.js';
import { cleanFacts } from '../lib/facts.js';
import { DRAPE_IDS, VIEWS, SLEEVES } from '../lib/drapes.js';
import { loadRef } from '../lib/refs.js';

export default function handler(req, res) {
  return handle(req, res, async (b) => {
    const view = pick(b.view, VIEWS, null);
    if (!view) throw new BadRequest('Unknown view');
    const o = {
      drape: pick(b.drape, DRAPE_IDS, 'nivi'),
      sleeves: pick(b.sleeves, Object.keys(SLEEVES), 'elbow'),
      blouseName: cleanText(b.blouseName, 30),
      blouseHex: /^#[0-9a-fA-F]{6}$/.test(b.blouseHex || '') ? b.blouseHex : '',
      facts: cleanFacts(b.facts),
      retryIssues: cleanText(b.retryIssues, 200)
    };
    const saree = parseImage(b.saree, 'saree photo');
    const body = parseImage(b.body, 'body photo');
    const front = view === 'front' ? null : parseImage(b.front, 'front view', { allowDemoSvg: isDemo() });
    if (isDemo()) {
      await new Promise((r) => setTimeout(r, 600));
      const img = demoImage({ view, colors: b.colors, blouseHex: o.blouseHex, drape: o.drape });
      return { image: `data:${img.mime};base64,${img.data}`, demo: true };
    }
    const ref = await loadRef(o.drape, o.facts?.build || 'average', view);
    o.hasRef = !!ref;
    const images = [{ ...saree, label: 'SAREE photo:' }];
    if (ref) images.push({ ...ref, label: 'REFERENCE photo (drape only):' });
    if (view === 'front') {
      images.push({ ...body, label: 'BODY photo:' });
    } else {
      images.push({ ...body, label: 'BODY photo:' });
      images.push({ ...front, label: 'FRONT photo (approved):' });
    }
    const s = settings();
    const img = await callGemini({
      model: s.imageModel, wantImage: true, size: s.imageSize, aspect: '3:4',
      prompt: view === 'front' ? frontPrompt(o) : viewPrompt(o, view), images
    });
    return { image: `data:${img.mime};base64,${img.data}`, usedReference: o.hasRef };
  });
}
