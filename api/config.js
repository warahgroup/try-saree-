import { handle, isDemo, settings } from '../lib/http.js';
import { hasKaggle } from '../lib/jobs.js';
import { DRAPES } from '../lib/drapes.js';
export default function handler(req, res) {
  return handle(req, res, async () => ({
    provider: pickProvider(),
    mode: pickProvider() === 'demo' ? 'demo' : 'live',
    ...settings(),
    maxTries: 3,
    drapes: DRAPES.map(({ id, name, ta, region, short, shoulder }) => ({ id, name, ta, region, short, shoulder }))
  }));
}

// PROVIDER=kaggle|gemini forces one; otherwise the free Kaggle route wins when it is set up.
function pickProvider() {
  const p = process.env.PROVIDER;
  if (p === 'kaggle' && hasKaggle()) return 'kaggle';
  if (p === 'gemini' && !isDemo()) return 'gemini';
  if (hasKaggle()) return 'kaggle';
  return isDemo() ? 'demo' : 'gemini';
}
