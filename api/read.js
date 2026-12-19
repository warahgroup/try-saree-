import { handle, isDemo, settings, parseImage } from '../lib/http.js';
import { callGemini } from '../lib/gemini.js';
import { readPrompt } from '../lib/prompts.js';
import { demoRead } from '../lib/demo.js';
import { cleanReadResult } from '../lib/facts.js';

export default function handler(req, res) {
  return handle(req, res, async (b) => {
    const saree = parseImage(b.saree, 'saree photo');
    const body = parseImage(b.body, 'body photo');
    if (isDemo()) return cleanReadResult(demoRead(b.colors));
    const r = await callGemini({
      model: settings().checkModel, json: true, prompt: readPrompt(),
      images: [{ ...saree, label: 'Image A (saree):' }, { ...body, label: 'Image B (customer):' }]
    });
    return cleanReadResult(r);
  });
}
