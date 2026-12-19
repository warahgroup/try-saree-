import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { server } from '../dev-server.mjs';
import { frontPrompt, viewPrompt, checkPrompt, decide, readPrompt } from '../lib/prompts.js';
import { parseImage } from '../lib/http.js';
import { evaluate, layout } from '../public/camera.js';
import { callGemini } from '../lib/gemini.js';

delete process.env.GEMINI_API_KEY; // demo mode
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
let base;
before(async () => { await new Promise((r) => server.listen(0, r)); base = `http://127.0.0.1:${server.address().port}`; });
after(() => server.close());
const post = (p, b) => fetch(base + '/api/' + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });

test('config reports demo mode and the 8 South Indian drapes', async () => {
  const c = await (await fetch(base + '/api/config')).json();
  assert.equal(c.mode, 'demo');
  assert.equal(c.drapes.length, 8);
  assert.deepEqual(c.drapes.map((d) => d.id), ['nivi', 'madisar-iyengar', 'madisar-iyer', 'pin-kosuvam', 'saurashtra', 'coorg', 'gobbe', 'kerala']);
});

test('the whole demo flow: read, front, check, back retried once, side', async () => {
  const read = await (await post('read', { saree: PNG, body: PNG, colors: { saree: '#123456', border: '#abcdef' } })).json();
  assert.equal(read.saree_visible, true);
  assert.equal(read.suggested_blouse_colours.length, 5);
  const base = { drape: 'coorg', sleeves: 'full', blouseName: 'Mustard', blouseHex: '#C58B12', facts: read, saree: PNG, body: PNG, colors: { saree: '#123456', border: '#abcdef' } };
  const front = await (await post('generate', { ...base, view: 'front' })).json();
  assert.match(front.image, /^data:image\/svg\+xml;base64,/);
  assert.match(Buffer.from(front.image.split(',')[1], 'base64').toString(), /#123456/);
  const c1 = await (await post('check', { ...base, view: 'front', image: front.image, attempt: 1 })).json();
  assert.equal(c1.pass, true);
  const b1 = await (await post('check', { ...base, view: 'back', image: front.image, front: front.image, attempt: 1 })).json();
  assert.equal(b1.pass, false, 'demo rejects the first back view to show the retry');
  assert.match(b1.issues, /hand/);
  const b2 = await (await post('check', { ...base, view: 'back', image: front.image, front: front.image, attempt: 2 })).json();
  assert.equal(b2.pass, true);
  const side = await (await post('generate', { ...base, view: 'side', front: front.image })).json();
  assert.match(side.image, /^data:image\/svg/);
});

test('bad requests are refused', async () => {
  assert.equal((await post('generate', { view: 'top', saree: PNG, body: PNG })).status, 400);
  assert.equal((await post('generate', { view: 'front', saree: 'data:text/html;base64,PGh0bWw+', body: PNG })).status, 400);
  assert.equal((await post('generate', { view: 'back', saree: PNG, body: PNG })).status, 400, 'back needs the approved front');
  const r = await fetch(base + '/api/config', { headers: { origin: 'https://evil.example' } });
  assert.equal(r.status, 403);
});

test('prompts carry every hard rule', () => {
  const o = { drape: 'madisar-iyer', sleeves: 'elbow', blouseName: 'Ivory', blouseHex: '#F3EAD7', facts: { body_colour: 'maroon', border_colour: 'gold' }, hasRef: true };
  for (const p of [frontPrompt(o), viewPrompt(o, 'back'), viewPrompt(o, 'side')]) {
    assert.match(p, /cleavage/); assert.match(p, /no jewellery/); assert.match(p, /high round neckline|high neckline/);
  }
  assert.match(frontPrompt(o), /RIGHT shoulder/);
  assert.match(frontPrompt(o), /Never copy the reference model/);
  assert.match(frontPrompt(o), /lower that arm naturally/);
  assert.match(frontPrompt(o), /do not change any colour/);
  assert.match(readPrompt(), /about half of it/);
  assert.match(checkPrompt(o, 'side'), /approved front view/);
});

test('the checker decision is made in code: any hard fail rejects', () => {
  const all = (over = {}) => ({ checks: Object.fromEntries(['modesty', 'no_nudity', 'no_additions', 'identity', 'background', 'anatomy', 'saree_colour', 'saree_pattern', 'drape', 'blouse', 'consistency', 'quality'].map((k) => [k, { pass: true, reason: '' }]).concat(Object.entries(over))) });
  assert.equal(decide(all()).pass, true);
  assert.equal(decide(all({ modesty: { pass: false, reason: 'low neckline' } })).pass, false);
  assert.equal(decide(all({ no_additions: { pass: false, reason: 'necklace' } })).pass, false);
  assert.equal(decide(all({ quality: { pass: false, reason: 'blur' } })).pass, true, 'one soft fail is allowed');
  assert.equal(decide(all({ quality: { pass: false }, anatomy: { pass: false } })).pass, false);
  assert.equal(decide({}).pass, false, 'no answer means reject');
  assert.equal(decide({ checks: { modesty: { pass: 'yes' } } }).pass, false, 'only a real true passes');
});

test('picture validation', () => {
  assert.equal(parseImage(PNG, 'x').mime, 'image/png');
  assert.throws(() => parseImage('hello', 'x'));
  assert.throws(() => parseImage('data:image/png;base64,' + 'A'.repeat(3_000_001), 'x'));
});

test('camera guide check: green only with her whole body in the outline and the saree held in the box', () => {
  const L = layout('left');
  const p = (x, y) => ({ x, y, visibility: 0.9 });
  const lm = []; for (let i = 0; i < 33; i++) lm[i] = { x: 0, y: 0, visibility: 0 };
  Object.assign(lm, { 0: p(0.76, 0.14), 11: p(0.70, 0.27), 12: p(0.82, 0.27), 23: p(0.72, 0.55), 24: p(0.80, 0.55), 27: p(0.73, 0.94), 28: p(0.79, 0.94), 15: p(0.46, 0.14), 16: p(0.84, 0.6) });
  const tex = { std: 35, sat: 0.4 };
  assert.deepEqual(evaluate(lm, tex, L), { body: true, saree: true, hint: '' });
  assert.equal(evaluate(lm, { std: 3, sat: 0.02 }, L).hint, 'hintSaree', 'empty box');
  const noFeet = lm.map((x) => ({ ...x })); noFeet[27].visibility = 0; noFeet[28].visibility = 0;
  assert.equal(evaluate(noFeet, tex, L).hint, 'hintFeet');
  const outside = lm.map((x) => ({ ...x, x: x.x - 0.3 })); outside[15] = p(0.2, 0.14);
  assert.equal(evaluate(outside, tex, L).body, false);
  const R = layout('right');
  assert.ok(R.saree.x > 0.45 && R.body.x < 0.2, 'swap puts the saree on the right');
});

test('Gemini client sends the key in a header and returns the last image', async () => {
  let seen;
  const fake = async (url, init) => { seen = { url, init }; return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: 'AAA' } }, { inlineData: { mimeType: 'image/png', data: 'BBB' } }] } }] }), { status: 200 }); };
  const img = await callGemini({ model: 'm', prompt: 'p', images: [{ mime: 'image/png', data: 'x', label: 'L' }], wantImage: true, key: 'k', fetchImpl: fake });
  assert.equal(img.data, 'BBB');
  assert.equal(seen.init.headers['x-goog-api-key'], 'k');
  assert.ok(!seen.url.includes('k='), 'key never in the URL');
  const body = JSON.parse(seen.init.body);
  assert.deepEqual(body.generationConfig.responseModalities, ['IMAGE']);
  const refused = async () => new Response(JSON.stringify({ candidates: [{ finishReason: 'IMAGE_SAFETY', content: { parts: [] } }] }), { status: 200 });
  await assert.rejects(callGemini({ model: 'm', prompt: 'p', wantImage: true, key: 'k', fetchImpl: refused }), (e) => e.code === 'refused');
});
