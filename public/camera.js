// Guided camera: two plain frames (saree box + where she stands), live checks, auto-snap, crops.
import { t } from './i18n.js';

const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

// Layout in display coordinates (0..1). Saree box on one side, body outline on the other.
const BASE = { saree: { x: 0.04, y: 0.10, w: 0.46, h: 0.80 }, body: { x: 0.58, y: 0.20, w: 0.36, h: 0.78 }, head: { x: 0.76, y: 0.115, r: 0.085 } };
export function layout(sareeSide = 'left') {
  if (sareeSide === 'left') return BASE;
  const flip = (b) => ({ ...b, x: 1 - b.x - b.w });
  return { saree: flip(BASE.saree), body: flip(BASE.body), head: { ...BASE.head, x: 1 - BASE.head.x } };
}
const inBox = (p, b, pad = 0) => p.x >= b.x - pad && p.x <= b.x + b.w + pad && p.y >= b.y - pad && p.y <= b.y + b.h + pad;

// Pure check used live and in tests. lm: display-space landmarks or null; tex: saree-box texture score.
export function evaluate(lm, tex, L) {
  const sareeTex = tex.std > 20 || (tex.sat > 0.22 && tex.std > 10);
  if (!lm) return { body: null, saree: sareeTex, hint: sareeTex ? '' : 'hintSaree' };
  const vis = (i) => lm[i] && (lm[i].visibility ?? 1) > 0.5;
  const core = [0, 11, 12, 23, 24];
  if (!core.every(vis)) return { body: false, saree: sareeTex, hint: 'hintMoveIn' };
  if (!vis(27) && !vis(28)) return { body: false, saree: sareeTex, hint: 'hintFeet' };
  if (lm[0].y < 0.03) return { body: false, saree: sareeTex, hint: 'hintStepBack' };
  const pts = [0, 11, 12, 23, 24, 27, 28].filter(vis).map((i) => lm[i]);
  const tall = { x: L.body.x, y: 0, w: L.body.w, h: L.body.y + L.body.h }; // head sits above the body outline
  const body = pts.every((p) => inBox(p, tall, 0.04));
  const holding = [15, 16].some((i) => vis(i) && inBox(lm[i], L.saree, 0.10));
  const saree = sareeTex && holding;
  let hint = '';
  if (!body) hint = 'hintMoveIn';
  else if (!saree) hint = 'hintSaree';
  return { body, saree, hint };
}

export class GuidedCamera {
  constructor({ video, overlay, onState, onCapture }) {
    Object.assign(this, { video, overlay, onState, onCapture });
    this.side = 'left'; this.facing = 'user'; this.stream = null; this.landmarker = null; this.poseFailed = false;
    this.small = document.createElement('canvas'); this.small.width = 160; this.small.height = 90;
    this.prev = null; this.stillSince = 0; this.countStart = 0; this.running = false; this.lastPose = 0; this.lm = null;
  }
  get mirror() { return this.facing === 'user'; }
  async start() {
    this.stop();
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: this.facing, width: { ideal: 1920 }, height: { ideal: 1080 } } });
    this.video.srcObject = this.stream;
    this.video.classList.toggle('mirror', this.mirror);
    await this.video.play();
    await new Promise((r) => (this.video.videoWidth ? r() : this.video.addEventListener('loadedmetadata', r, { once: true })));
    this.video.parentElement.style.aspectRatio = `${this.video.videoWidth} / ${this.video.videoHeight}`;
    this.running = true; this.countStart = 0; this.stillSince = 0;
    if (!this.landmarker && !this.poseFailed) this.loadPose();
    requestAnimationFrame(() => this.tick());
  }
  stop() { this.running = false; if (this.stream) this.stream.getTracks().forEach((tr) => tr.stop()); this.stream = null; }
  async flip() { this.facing = this.facing === 'user' ? 'environment' : 'user'; await this.start(); }
  swap() { this.side = this.side === 'left' ? 'right' : 'left'; this.countStart = 0; }
  async loadPose() {
    try {
      const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error('pose timeout')), 15000));
      const load = (async () => {
        const vision = await import(MP);
        const files = await vision.FilesetResolver.forVisionTasks(MP + '/wasm');
        const opts = (delegate) => ({ baseOptions: { modelAssetPath: MODEL, delegate }, runningMode: 'VIDEO', numPoses: 1 });
        try { return await vision.PoseLandmarker.createFromOptions(files, opts('GPU')); }
        catch { return await vision.PoseLandmarker.createFromOptions(files, opts('CPU')); }
      })();
      this.landmarker = await Promise.race([load, timeout]);
    } catch (e) { this.poseFailed = true; console.warn('Pose detection unavailable, manual photo only', e); }
  }
  texture(L) {
    const c = this.small.getContext('2d', { willReadFrequently: true });
    c.save(); if (this.mirror) { c.translate(160, 0); c.scale(-1, 1); }
    c.drawImage(this.video, 0, 0, 160, 90); c.restore();
    const img = c.getImageData(0, 0, 160, 90).data;
    // motion over the whole frame
    let diff = 0, n = 0; const gray = new Uint8Array(160 * 90);
    for (let i = 0; i < gray.length; i++) { gray[i] = (img[i * 4] * 3 + img[i * 4 + 1] * 6 + img[i * 4 + 2]) / 10; if (this.prev) { diff += Math.abs(gray[i] - this.prev[i]); n++; } }
    this.prev = gray;
    const b = L.saree; let s = 0, s2 = 0, sat = 0, m = 0;
    for (let y = Math.floor(b.y * 90); y < (b.y + b.h) * 90; y += 2) for (let x = Math.floor(b.x * 160); x < (b.x + b.w) * 160; x += 2) {
      const i = y * 160 + x, r = img[i * 4], g = img[i * 4 + 1], bl = img[i * 4 + 2], mx = Math.max(r, g, bl), mn = Math.min(r, g, bl);
      s += gray[i]; s2 += gray[i] * gray[i]; sat += mx ? (mx - mn) / mx : 0; m++;
    }
    const mean = s / m;
    return { std: Math.sqrt(Math.max(0, s2 / m - mean * mean)), sat: sat / m, motion: n ? diff / n : 99 };
  }
  tick() {
    if (!this.running) return;
    const L = layout(this.side), now = performance.now();
    if (this.landmarker && now - this.lastPose > 90 && this.video.readyState >= 2) {
      this.lastPose = now;
      try {
        const r = this.landmarker.detectForVideo(this.video, now);
        const raw = r.landmarks && r.landmarks[0];
        this.lm = raw ? raw.map((p) => ({ x: this.mirror ? 1 - p.x : p.x, y: p.y, visibility: p.visibility })) : [];
      } catch { /* skip a frame */ }
    }
    const tex = this.texture(L);
    const usePose = !!this.landmarker;
    const ev = usePose ? evaluate(this.lm && this.lm.length ? this.lm : [], tex, L) : evaluate(null, tex, L);
    this.lastEv = ev;
    const ready = usePose ? ev.body && ev.saree : false; // without pose, the person presses the button
    if (tex.motion < 4) { if (!this.stillSince) this.stillSince = now; } else this.stillSince = 0;
    const still = this.stillSince && now - this.stillSince > 700;
    let hint = !usePose ? (this.poseFailed ? 'hintNoPose' : '') : ev.hint || (ready && !still ? 'hintStill' : '');
    let count = 0;
    if (ready && still) {
      if (!this.countStart) this.countStart = now;
      count = 3 - Math.floor((now - this.countStart) / 1000);
      hint = 'hintGood';
      if (count <= 0) { this.capture(ev); return; }
    } else this.countStart = 0;
    this.draw(L, ev, ready);
    this.onState({ hint: hint ? t(hint) : '', ok: ready, count: count > 0 ? count : 0 });
    requestAnimationFrame(() => this.tick());
  }
  // Plain frames, no body-shaped figure: corner brackets where she stands and around the saree box.
  draw(L, ev, ready) {
    const d = devicePixelRatio, cv = this.overlay, W = (cv.width = cv.clientWidth * d), H = (cv.height = cv.clientHeight * d);
    const c = cv.getContext('2d'); c.clearRect(0, 0, W, H); c.lineCap = 'square';
    const frame = (b, ok) => {
      const x = b.x * W, y = b.y * H, w = b.w * W, h = b.h * H, k = Math.min(w, h) * 0.18;
      c.strokeStyle = ok ? '#2F7D55' : 'rgba(255,255,255,.92)'; c.lineWidth = (ok ? 4 : 3) * d;
      c.beginPath();
      c.moveTo(x, y + k); c.lineTo(x, y); c.lineTo(x + k, y);
      c.moveTo(x + w - k, y); c.lineTo(x + w, y); c.lineTo(x + w, y + k);
      c.moveTo(x + w, y + h - k); c.lineTo(x + w, y + h); c.lineTo(x + w - k, y + h);
      c.moveTo(x + k, y + h); c.lineTo(x, y + h); c.lineTo(x, y + h - k);
      c.stroke();
      if (ok) { c.fillStyle = 'rgba(47,125,85,.10)'; c.fillRect(x, y, w, h); }
    };
    frame(L.saree, ready || ev.saree);
    frame({ x: L.body.x - 0.015, y: 0.04, w: L.body.w + 0.03, h: 0.94 }, ready || ev.body);
  }
  // Grab a full-resolution frame and cut the saree box and the body outline out of it.
  capture(ev = this.lastEv || {}) {
    this.running = false;
    const v = this.video, VW = v.videoWidth, VH = v.videoHeight, L = layout(this.side);
    const full = document.createElement('canvas'); full.width = VW; full.height = VH;
    full.getContext('2d').drawImage(v, 0, 0, VW, VH);
    const toRaw = (b) => ({ x: this.mirror ? 1 - b.x - b.w : b.x, y: b.y, w: b.w, h: b.h });
    const sb = toRaw(L.saree), bb = toRaw(L.body);
    // body crop: 3:4 portrait around the body outline, a little wider for the saree's flare
    const bh = Math.min(1, bb.h + 0.06) * VH, bw = Math.min(VW, bh * 0.75), cx = (bb.x + bb.w / 2) * VW;
    const bx = Math.max(0, Math.min(VW - bw, cx - bw / 2)), by = Math.max(0, Math.min(VH - bh, (bb.y - 0.04) * VH));
    const body = cut(full, bx, by, bw, bh, 1280);
    const saree = cut(full, sb.x * VW, sb.y * VH, sb.w * VW, sb.h * VH, 1280);
    const preview = cut(full, 0, 0, VW, VH, 1280, this.mirror);
    this.stop();
    this.onCapture({ full: preview.url, body: body.url, saree: saree.url, colors: sampleColours(saree.canvas), ticks: { body: ev.body !== false, saree: ev.saree !== false } });
  }
}

export function cut(src, x, y, w, h, maxSide, mirror = false) {
  const s = Math.min(1, maxSide / Math.max(w, h));
  const c = document.createElement('canvas'); c.width = Math.round(w * s); c.height = Math.round(h * s);
  const g = c.getContext('2d');
  if (mirror) { g.translate(c.width, 0); g.scale(-1, 1); }
  g.drawImage(src, x, y, w, h, 0, 0, c.width, c.height);
  let q = 0.88, url = c.toDataURL('image/jpeg', q);
  // Keep each picture under about 1 MB so both fit easily in one upload on a phone connection.
  while (url.length > 1_000_000 && q > 0.45) { q -= 0.08; url = c.toDataURL('image/jpeg', q); }
  return { url, canvas: c };
}

function hex(r, g, b) { return '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join(''); }
export function sampleColours(canvas) {
  const g = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
  const avg = (x0, y0, x1, y1) => {
    const d = g.getImageData(Math.floor(x0 * W), Math.floor(y0 * H), Math.max(1, Math.floor((x1 - x0) * W)), Math.max(1, Math.floor((y1 - y0) * H))).data;
    let r = 0, gg = 0, b = 0, n = 0; for (let i = 0; i < d.length; i += 16) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++; }
    return hex(r / n, gg / n, b / n);
  };
  return { saree: avg(0.25, 0.2, 0.75, 0.7), border: avg(0.1, 0.88, 0.9, 0.98) };
}

// Gallery fallback for shop staff (and testing): two photos (her, then the saree), or one sideways photo laid out like the camera guide.
export async function shotFromFiles(files) {
  const load = (f) => new Promise((ok, bad) => { const im = new Image(); im.onload = () => ok(im); im.onerror = bad; im.src = URL.createObjectURL(f); });
  const ims = await Promise.all([...files].slice(0, 2).map(load));
  let body, saree, full;
  if (ims.length === 2) {
    const [a, b] = ims;
    body = cut(a, 0, 0, a.naturalWidth, a.naturalHeight, 1280); // keep her whole photo: head and feet stay in
    saree = cut(b, 0, 0, b.naturalWidth, b.naturalHeight, 1280);
    full = cut(a, 0, 0, a.naturalWidth, a.naturalHeight, 1280);
  } else {
    const im = ims[0], VW = im.naturalWidth, VH = im.naturalHeight, L = layout('left');
    const bh = Math.min(1, L.body.h + 0.06) * VH, bw = Math.min(VW, bh * 0.75), cx = (L.body.x + L.body.w / 2) * VW;
    body = cut(im, Math.max(0, Math.min(VW - bw, cx - bw / 2)), Math.max(0, Math.min(VH - bh, (L.body.y - 0.04) * VH)), bw, bh, 1280);
    saree = cut(im, L.saree.x * VW, L.saree.y * VH, L.saree.w * VW, L.saree.h * VH, 1280);
    full = cut(im, 0, 0, VW, VH, 1280);
  }
  ims.forEach((im) => URL.revokeObjectURL(im.src));
  return { full: full.url, body: body.url, saree: saree.url, colors: sampleColours(saree.canvas), ticks: { body: true, saree: true } };
}

// A drawn stand-in photo for testing on a computer with no camera (open the app with ?sample=1).
export function sampleShot() {
  const W = 1600, H = 900, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#5b5048'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#8A1C2B'; g.fillRect(90, 110, 700, 600);
  g.fillStyle = '#7A1524'; g.fillRect(90, 110, 220, 520);
  g.fillStyle = '#C9982E'; for (let x = 100; x < 310; x += 28) g.fillRect(x, 110, 6, 520);
  g.fillRect(90, 630, 700, 80);
  for (let r = 0; r < 5; r++) for (let k = 0; k < 8; k++) { g.beginPath(); g.arc(350 + k * 55, 150 + r * 95, 7, 0, 7); g.fill(); }
  g.fillStyle = '#8D5A3B'; g.beginPath(); g.arc(1216, 120, 48, 0, 7); g.fill();
  g.fillStyle = '#2B1B14'; g.fillRect(1170, 70, 92, 30);
  g.fillStyle = '#6E7F8C'; g.fillRect(1140, 180, 152, 380);
  g.strokeStyle = '#6E7F8C'; g.lineWidth = 34; g.beginPath(); g.moveTo(1150, 200); g.lineTo(800, 112); g.stroke();
  g.fillStyle = '#3D3A38'; g.fillRect(1160, 560, 50, 300); g.fillRect(1222, 560, 50, 300);
  const body = cut(c, 1216 - 330, 140, 660, 880 > H - 140 ? H - 140 : 880, 1280);
  const saree = cut(c, 64, 90, 736, 720, 1280);
  const full = cut(c, 0, 0, W, H, 1280);
  return { full: full.url, body: body.url, saree: saree.url, colors: sampleColours(saree.canvas), ticks: { body: true, saree: true } };
}
