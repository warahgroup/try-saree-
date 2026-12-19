import { handle, isDemo, settings } from '../lib/http.js';
import { DRAPES } from '../lib/drapes.js';
export default function handler(req, res) {
  return handle(req, res, async () => ({
    mode: isDemo() ? 'demo' : 'live',
    ...settings(),
    maxTries: 3,
    drapes: DRAPES.map(({ id, name, ta, region, short, shoulder }) => ({ id, name, ta, region, short, shoulder }))
  }));
}
