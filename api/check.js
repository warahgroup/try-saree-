import { handle, isDemo, settings, parseImage, pick, cleanText, BadRequest } from '../lib/http.js';
import { callGemini } from '../lib/gemini.js';
import { checkPrompt, decide } from '../lib/prompts.js';
import { demoCheck } from '../lib/demo.js';
import { DRAPE_IDS, VIEWS, SLEEVES } from '../lib/drapes.js';

export default function handler(req, res) {
  return handle(req, res, async (b) => {
    const view = pick(b.view, VIEWS, null);
    if (!view) throw new BadRequest('Unknown view');
    const attempt = Number.isInteger(b.attempt) ? b.attempt : 1;
    const o = { drape: pick(b.drape, DRAPE_IDS, 'nivi'), sleeves: pick(b.sleeves, Object.keys(SLEEVES), 'elbow'), blouseName: cleanText(b.blouseName, 30) };
    if (isDemo()) return decide(demoCheck({ view, attempt, showRetry: b.showRetry !== false }));
    const body = parseImage(b.body, 'body photo');
    const saree = parseImage(b.saree, 'saree photo');
    const image = parseImage(b.image, 'new picture');
    const images = [{ ...body, label: 'Image 1 (original):' }, { ...saree, label: 'Image 2 (saree):' }, { ...image, label: 'Image 3 (new picture):' }];
    if (view !== 'front') images.push({ ...parseImage(b.front, 'front view'), label: 'Image 4 (approved front):' });
    const r = await callGemini({ model: settings().checkModel, json: true, prompt: checkPrompt(o, view), images });
    return decide(r);
  });
}
