import { t, setLang, getLang } from './i18n.js';
import { GuidedCamera, sampleShot } from './camera.js';

const $ = (id) => document.getElementById(id);
const S = { config: null, shot: null, facts: null, drape: 'nivi', blouse: null, sleeves: 'elbow', results: {}, looks: [], view: 'front', readPromise: null, runId: 0 };

// ---------- screens ----------
function show(id) {
  document.querySelectorAll('.screen').forEach((s) => { s.hidden = s.id !== id; });
  window.scrollTo(0, 0);
  if (id !== 's-camera') cam.stop();
}

// ---------- API ----------
async function api(path, body) {
  let res;
  try {
    res = await fetch('/api/' + path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {});
  } catch { const e = new Error(t('errNetwork')); e.code = 'network'; throw e; }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(data.error || 'Error'); e.code = data.code || 'error'; throw e; }
  return data;
}

// ---------- start ----------
$('langBtn').onclick = () => { setLang(getLang() === 'en' ? 'ta' : 'en'); $('langBtn').textContent = getLang() === 'en' ? 'தமிழ்' : 'English'; renderDrapes(); renderSwatches(); };
$('startBtn').onclick = () => openCamera();

// ---------- camera ----------
const cam = new GuidedCamera({
  video: $('video'), overlay: $('overlay'),
  onState: ({ hint, ok, count }) => {
    $('hint').textContent = hint; $('hint').classList.toggle('ok', ok);
    $('count').hidden = !count; $('count').textContent = count || '';
    $('snapBtn').style.borderColor = ok ? '#2E9E5E' : '#B8ADA5';
  },
  onCapture: (shot) => { S.shot = shot; S.facts = null; S.readPromise = null; showReview(); }
});
async function openCamera() {
  if (new URLSearchParams(location.search).has('sample')) { S.shot = sampleShot(); S.facts = null; S.readPromise = null; return showReview(); }
  show('s-camera');
  $('camError').hidden = true;
  const portrait = () => window.matchMedia('(orientation: portrait)').matches && window.innerWidth < 700;
  $('rotate').hidden = !portrait();
  window.onresize = () => { $('rotate').hidden = !portrait(); };
  try { await cam.start(); }
  catch (e) { $('camError').hidden = false; $('camError').textContent = t('camDenied'); console.warn(e); }
}
$('snapBtn').onclick = () => { if (cam.running) cam.capture(); };
$('swapBtn').onclick = () => cam.swap();
$('flipBtn').onclick = () => cam.flip().catch(() => {});

// ---------- review ----------
function showReview() {
  show('s-review');
  $('reviewImg').src = S.shot.full;
  $('tickBody').classList.toggle('bad', !S.shot.ticks.body);
  $('tickSaree').classList.toggle('bad', !S.shot.ticks.saree);
  // start reading the saree in the background while she chooses a drape
  S.readPromise = api('read', { saree: S.shot.saree, body: S.shot.body, colors: S.shot.colors }).then((f) => { S.facts = f; renderSwatches(); return f; });
  S.readPromise.catch(() => {});
}
$('retakeBtn').onclick = openCamera;
$('useBtn').onclick = () => { renderDrapes(); show('s-drape'); };

// ---------- drape ----------
function renderDrapes() {
  if (!S.config) return;
  const g = $('drapeGrid'); g.textContent = '';
  for (const d of S.config.drapes) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'drape'; b.setAttribute('aria-pressed', String(d.id === S.drape));
    const name = document.createElement('b'); name.textContent = getLang() === 'ta' ? d.ta : d.name;
    const reg = document.createElement('small'); reg.textContent = d.region;
    const sh = document.createElement('span'); sh.textContent = d.short;
    b.append(name, reg, sh);
    b.onclick = () => { S.drape = d.id; renderDrapes(); };
    g.append(b);
  }
}
$('drapeNext').onclick = () => { renderSwatches(); show('s-blouse'); };

// ---------- blouse ----------
function renderSwatches() {
  const box = $('swatches'); box.textContent = '';
  const note = $('readingNote');
  if (!S.facts) { note.textContent = t('reading'); return; }
  note.textContent = t('suggested');
  const list = S.facts.suggested_blouse_colours || [];
  if (!S.blouse && list[0]) S.blouse = { name: list[0].name, hex: list[0].hex };
  for (const c of list) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'swatch';
    b.setAttribute('aria-pressed', String(S.blouse && S.blouse.hex === c.hex));
    const dot = document.createElement('i'); dot.style.background = c.hex;
    b.append(dot, document.createTextNode(c.name));
    b.onclick = () => { S.blouse = { name: c.name, hex: c.hex }; renderSwatches(); };
    box.append(b);
  }
}
$('customColour').oninput = (e) => { S.blouse = { name: t('custom') + ' ' + e.target.value, hex: e.target.value }; renderSwatches(); };
document.querySelectorAll('#sleeveChips .chip').forEach((c) => c.onclick = () => {
  S.sleeves = c.dataset.sleeve;
  document.querySelectorAll('#sleeveChips .chip').forEach((x) => x.setAttribute('aria-pressed', String(x === c)));
});
$('makeBtn').onclick = () => makeAll();

// ---------- making: front first, then back and side together, each checked ----------
function step(name, state) { const li = document.querySelector(`#steps [data-step="${name}"]`); if (li) li.className = state; }
function payload(view, extra = {}) {
  return {
    view, drape: S.drape, sleeves: S.sleeves, blouseName: S.blouse?.name || '', blouseHex: S.blouse?.hex || '',
    facts: S.facts, saree: S.shot.saree, body: S.shot.body, colors: S.shot.colors, ...extra
  };
}
async function makeView(view, front, runId) {
  let issues = '';
  for (let attempt = 1; attempt <= (S.config?.maxTries || 3); attempt++) {
    if (runId !== S.runId) throw Object.assign(new Error('cancelled'), { code: 'cancelled' });
    let gen;
    try { gen = await api('generate', payload(view, { front, retryIssues: issues, attempt })); }
    catch (e) { if (e.code === 'refused' || e.code === 'no_image') { issues = 'the last picture was refused; keep it simple and fully covered'; continue; } throw e; }
    if (view === 'front') { step('front', 'done'); step('check', 'now'); }
    const chk = await api('check', { view, drape: S.drape, sleeves: S.sleeves, blouseName: S.blouse?.name || '', body: S.shot.body, saree: S.shot.saree, image: gen.image, front, attempt });
    if (chk.pass) return gen.image;
    issues = chk.issues; // the rejected picture is dropped here and never shown
    if (view === 'front') { step('front', 'now'); step('check', ''); }
  }
  throw Object.assign(new Error(t('errTooMany')), { code: 'too_many' });
}
function friendly(e) {
  if (e.code === 'busy') return t('errBusy');
  if (e.code === 'refused') return t('errRefused');
  if (e.code === 'network') return t('errNetwork');
  if (e.code === 'too_many') return t('errTooMany');
  return t('errTooMany');
}
async function makeAll() {
  const runId = ++S.runId;
  S.results = {}; S.view = 'front';
  show('s-making'); $('makeError').hidden = true;
  ['read', 'front', 'check', 'more'].forEach((n) => step(n, ''));
  step('read', 'now');
  try {
    if (!S.facts) S.facts = await (S.readPromise || api('read', { saree: S.shot.saree, body: S.shot.body, colors: S.shot.colors }));
    if (S.facts.saree_visible === false) throw Object.assign(new Error(t('noSaree')), { code: 'no_saree' });
    step('read', 'done'); step('front', 'now');
    const front = await makeView('front', null, runId);
    S.results.front = front; step('check', 'done'); step('more', 'now');
    const look = { drape: S.drape, blouse: S.blouse?.name || '', saree: S.shot.saree, body: S.shot.body, front, back: null, side: null };
    S.looks = [look, ...S.looks.filter((l) => l.saree !== S.shot.saree || l.drape !== S.drape)].slice(0, 3);
    showResult();
    for (const v of ['back', 'side']) {
      makeView(v, front, runId).then((img) => { S.results[v] = img; look[v] = img; if (S.view === v) renderResult(); })
        .catch((e) => { if (e.code !== 'cancelled') { S.results[v] = 'failed'; if (S.view === v) renderResult(); } });
    }
  } catch (e) {
    if (e.code === 'cancelled') return;
    $('makeError').hidden = false;
    $('makeErrorText').textContent = e.code === 'no_saree' ? t('noSaree') : friendly(e);
  }
}
$('errTry').onclick = () => makeAll();
$('errRetake').onclick = openCamera;

// ---------- result ----------
function showResult() { show('s-result'); renderResult(); }
function renderResult() {
  document.querySelectorAll('.tab').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.view === S.view)));
  const img = S.results[S.view];
  const wait = $('viewWait');
  if (img && img !== 'failed') { $('resultImg').src = img; $('resultImg').alt = `${t(S.view)}: ${t('drapeWord')} ${S.drape}`; wait.hidden = true; }
  else { wait.hidden = false; wait.textContent = img === 'failed' ? t('failedView') : t('waitingView'); }
  const d = S.config.drapes.find((x) => x.id === S.drape);
  $('lookLine').textContent = `${getLang() === 'ta' ? d.ta : d.name} · ${S.blouse?.name || ''} ${t('blouseWord')}`;
}
document.querySelectorAll('.tab').forEach((b) => b.onclick = () => {
  S.view = b.dataset.view;
  if (S.results[S.view] === 'failed') { // retry only this view
    S.results[S.view] = null; const runId = S.runId;
    makeView(S.view, S.results.front, runId).then((img) => { S.results[b.dataset.view] = img; renderResult(); }).catch(() => { S.results[b.dataset.view] = 'failed'; renderResult(); });
  }
  renderResult();
});
$('anotherDrape').onclick = () => { renderDrapes(); show('s-drape'); };
$('anotherSaree').onclick = openCamera;
$('compareAdd').onclick = openCamera;
$('newCustomer').onclick = () => { S.runId++; Object.assign(S, { shot: null, facts: null, blouse: null, results: {}, looks: [], drape: 'nivi', sleeves: 'elbow', readPromise: null }); show('s-start'); };

// before / after
$('baBtn').onclick = () => {
  $('baBefore').src = S.shot.body; $('baAfter').src = S.results.front; $('baRange').value = 50; $('baAfterWrap').style.clipPath = 'inset(0 0 0 50%)';
  show('s-ba');
};
$('baRange').oninput = (e) => { $('baAfterWrap').style.clipPath = `inset(0 0 0 ${e.target.value}%)`; };
$('baBack').onclick = showResult;

// compare
$('compareBtn').onclick = () => {
  const row = $('compareRow'); row.textContent = '';
  for (const l of S.looks) {
    const f = document.createElement('figure'); const im = document.createElement('img'); im.src = l.front; im.alt = `${l.drape}, ${l.blouse}`;
    const cap = document.createElement('figcaption'); const d = S.config.drapes.find((x) => x.id === l.drape);
    cap.textContent = `${d ? d.name : l.drape} · ${l.blouse}`; f.append(im, cap); row.append(f);
  }
  show('s-compare');
};
$('compareBack').onclick = showResult;

// share: the phone's own share sheet (WhatsApp etc.), else download
async function toFile(url, name) {
  const blob = await (await fetch(url)).blob();
  if (blob.type === 'image/svg+xml') { // demo pictures: turn into PNG so phones can share them
    const img = new Image(); img.src = url; await img.decode();
    const c = document.createElement('canvas'); c.width = img.naturalWidth || 600; c.height = img.naturalHeight || 800;
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const png = await new Promise((r) => c.toBlob(r, 'image/png'));
    return new File([png], name + '.png', { type: 'image/png' });
  }
  return new File([blob], name + (blob.type === 'image/png' ? '.png' : '.jpg'), { type: blob.type });
}
$('shareBtn').onclick = async () => {
  const files = [];
  for (const v of ['front', 'back', 'side']) if (S.results[v] && S.results[v] !== 'failed') files.push(await toFile(S.results[v], 'saree-' + v));
  if (navigator.canShare && navigator.canShare({ files })) {
    try { await navigator.share({ files, title: t('shareTitle'), text: t('shareText') }); } catch { /* she closed the share sheet */ }
    return;
  }
  for (const f of files) { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
};

// ---------- boot ----------
(async () => {
  setLang('en');
  try { S.config = await api('config'); } catch { S.config = { mode: 'demo', maxTries: 3, drapes: [] }; }
  $('demoBadge').hidden = S.config.mode !== 'demo';
  renderDrapes();
})();
