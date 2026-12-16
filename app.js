import { BRUSHES } from './brushes.js';

const $ = (id) => document.getElementById(id);
const canvas = $('canvas');
const ctx = canvas.getContext('2d');
const stage = $('stage');

const { instance } = await WebAssembly.instantiateStreaming(fetch('szkicownik.wasm'));
const wasm = instance.exports;
const mem = () => wasm.memory.buffer;

// ---------- stan ----------
let doc = null; // {id, w, h, created}
let tool = 'brush'; // brush | erase | fill | pick
let current = 4; // indeks w BRUSHES
const slider = (px) => Math.round(1000 * Math.cbrt((px - 1) / 399));
const sizes = BRUSHES.map((b) => slider(b.size));
let color = { h: 220, s: 0.2, v: 0.1 };
let view = { x: 0, y: 0, s: 1, r: 0 };
let symmetry = false;

// ---------- rysowanie na ekran ----------
let scheduled = false;
function render() {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(flush);
}
function flush() {
  scheduled = false;
  const p = wasm.composite() >>> 0;
  if (!p) return;
  const [x, y, w, h] = new Uint32Array(mem(), p, 4);
  const data = new Uint8ClampedArray(mem(), wasm.out_ptr() >>> 0, doc.w * doc.h * 4);
  ctx.putImageData(new ImageData(data, doc.w, doc.h), 0, 0, x, y, w, h);
}

function applyView() {
  canvas.style.transform = `translate(${view.x}px, ${view.y}px) rotate(${view.r}rad) scale(${view.s})`;
  canvas.style.imageRendering = view.s > 3 ? 'pixelated' : 'auto';
}
function fitView() {
  const s = Math.min((innerWidth - 120) / doc.w, (innerHeight - 90) / doc.h);
  view = { s, r: 0, x: (innerWidth - doc.w * s) / 2 + 20, y: (innerHeight - doc.h * s) / 2 + 25 };
  applyView();
}
function toDoc(cx, cy) {
  const dx = cx - view.x, dy = cy - view.y;
  const c = Math.cos(-view.r), s = Math.sin(-view.r);
  return [(dx * c - dy * s) / view.s, (dx * s + dy * c) / view.s];
}

// ---------- kolor ----------
function hsvToRgb({ h, s, v }) {
  const f = (n) => {
    const k = (n + h / 60) % 6;
    return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))));
  };
  return [f(5), f(3), f(1)];
}
function rgbToHsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  let h = 0;
  if (d) h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s: max ? d / max : 0, v: max };
}
const toHex = (rgb) => '#' + rgb.map((c) => c.toString(16).padStart(2, '0')).join('');
const fromHex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));

const sv = $('sv'), svCtx = sv.getContext('2d');
function updateColor() {
  const rgb = hsvToRgb(color);
  wasm.set_color(...rgb);
  $('swatch').style.background = toHex(rgb);
  if (document.activeElement !== $('hex')) $('hex').value = toHex(rgb);
  $('hue').value = color.h;
  svCtx.fillStyle = `hsl(${color.h} 100% 50%)`;
  svCtx.fillRect(0, 0, 220, 220);
  for (const [x1, y1, from, to] of [[220, 0, '#fff', '#fff0'], [0, 220, '#0000', '#000']]) {
    const g = svCtx.createLinearGradient(0, 0, x1, y1);
    g.addColorStop(0, from);
    g.addColorStop(1, to);
    svCtx.fillStyle = g;
    svCtx.fillRect(0, 0, 220, 220);
  }
  svCtx.beginPath();
  svCtx.arc(color.s * 220, (1 - color.v) * 220, 7, 0, 7);
  svCtx.strokeStyle = color.v > 0.5 ? '#000' : '#fff';
  svCtx.lineWidth = 2;
  svCtx.stroke();
}
function pickSv(e) {
  const r = sv.getBoundingClientRect();
  color.s = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
  color.v = 1 - Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
  updateColor();
}
sv.onpointerdown = (e) => { sv.setPointerCapture(e.pointerId); pickSv(e); };
sv.onpointermove = (e) => { if (e.buttons) pickSv(e); };
$('hue').oninput = (e) => { color.h = +e.target.value; updateColor(); };
$('hex').onchange = (e) => {
  const v = e.target.value.trim().replace(/^#?/, '#');
  if (/^#[0-9a-f]{6}$/i.test(v)) color = rgbToHsv(...fromHex(v));
  e.target.blur();
  updateColor();
};
for (const hex of ['#141419', '#ffffff', '#8a8f99', '#e5383b', '#ff8c1a', '#ffd23f', '#5cc85c', '#1fa37a',
  '#2ec5e8', '#3d7eff', '#2b3a8f', '#8b4fd6', '#ff6fae', '#f2c7a5', '#a0663f', '#4e3226']) {
  const b = document.createElement('button');
  b.style.background = hex;
  b.title = hex;
  b.onclick = () => { color = rgbToHsv(...fromHex(hex)); updateColor(); };
  $('palette').append(b);
}

// ---------- pędzle ----------
const brushPx = () => Math.max(1, Math.round(1 + 399 * ($('size').value / 1000) ** 3));
function updateBrush() {
  const b = BRUSHES[current];
  wasm.set_shape(...Object.values(b.shape));
  wasm.set_brush(brushPx(), $('opacity').value / 100, $('smooth').value / 100, tool === 'erase');
  $('sizeOut').textContent = brushPx();
  $('opacityOut').textContent = $('opacity').value + '%';
  $('smoothOut').textContent = $('smooth').value + '%';
  document.querySelector('[data-tool="brush"]').textContent = b.name;
}
function setTool(t) {
  tool = t;
  for (const el of document.querySelectorAll('[data-tool]')) el.classList.toggle('on', el.dataset.tool === t);
  updateBrush();
}
function setPreset(i) {
  sizes[current] = +$('size').value;
  current = i;
  $('size').value = sizes[i];
  for (const el of document.querySelectorAll('[data-brush]')) el.classList.toggle('on', +el.dataset.brush === i);
  setTool(tool === 'erase' ? 'erase' : 'brush');
}
for (const el of document.querySelectorAll('[data-tool]')) {
  el.onclick = () => {
    const again = tool === 'brush' && el.dataset.tool === 'brush';
    setTool(el.dataset.tool);
    if (again || (el.dataset.tool === 'brush' && $('brushPanel').hidden)) toggle('brushPanel');
  };
}
for (const id of ['size', 'opacity', 'smooth']) $(id).oninput = updateBrush;

let group = '';
BRUSHES.forEach((b, i) => {
  if (b.group !== group) {
    const h = document.createElement('h3');
    h.textContent = group = b.group;
    $('brushList').append(h);
  }
  const el = document.createElement('button');
  el.textContent = b.name;
  el.dataset.brush = i;
  el.onclick = () => {
    if (b.shape.customTip && !localStorage.getItem('tip')) $('tipFile').click();
    setPreset(i);
  };
  $('brushList').append(el);
});

// ---------- własny stempel ----------
const TIP = 256;
let tipMask = null;
async function readTip(source) {
  const bmp = await createImageBitmap(source);
  const c = document.createElement('canvas');
  c.width = c.height = TIP;
  const g = c.getContext('2d');
  const k = TIP / Math.max(bmp.width, bmp.height);
  g.drawImage(bmp, (TIP - bmp.width * k) / 2, (TIP - bmp.height * k) / 2, bmp.width * k, bmp.height * k);
  const d = g.getImageData(0, 0, TIP, TIP).data;
  // obrazek z przezroczystością: kształt to alfa; bez niej: ciemne kryje
  let transparent = false;
  const x0 = Math.ceil((TIP - bmp.width * k) / 2), y0 = Math.ceil((TIP - bmp.height * k) / 2);
  for (let y = y0; y < TIP - y0 && !transparent; y++) {
    for (let x = x0; x < TIP - x0; x++) if (d[(y * TIP + x) * 4 + 3] < 250) { transparent = true; break; }
  }
  const mask = new Uint8Array(TIP * TIP);
  for (let i = 0; i < mask.length; i++) {
    const o = i * 4;
    const dark = 255 - (d[o] * 0.299 + d[o + 1] * 0.587 + d[o + 2] * 0.114);
    mask[i] = transparent ? d[o + 3] : d[o + 3] ? dark : 0;
  }
  return mask;
}
function loadTip() {
  if (!tipMask) return;
  const ptr = wasm.tip_alloc(TIP) >>> 0;
  new Uint8Array(mem(), ptr, TIP * TIP).set(tipMask);
}
$('btnTip').onclick = () => $('tipFile').click();
$('tipFile').onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    tipMask = await readTip(f);
    let bin = '';
    for (const v of tipMask) bin += String.fromCharCode(v);
    localStorage.setItem('tip', btoa(bin));
    loadTip();
    setPreset(BRUSHES.findIndex((b) => b.shape.customTip));
  } catch {
    toast('Nie udało się wczytać stempla');
  }
};
const savedTip = localStorage.getItem('tip');
if (savedTip) tipMask = Uint8Array.from(atob(savedTip), (c) => c.charCodeAt(0));

// ---------- historia ----------
function updateHistory() {
  $('btnUndo').disabled = !wasm.can_undo();
  $('btnRedo').disabled = !wasm.can_redo();
}
function changed() {
  render();
  updateHistory();
  if (!$('layerPanel').hidden) buildLayers();
  scheduleSave();
}
const undo = () => { if (!drawing) { wasm.undo(); changed(); } };
const redo = () => { if (!drawing) { wasm.redo(); changed(); } };
$('btnUndo').onclick = undo;
$('btnRedo').onclick = redo;

// ---------- wejście: rysik, palce, mysz ----------
const pointers = new Map();
let drawing = null; // {id, x, y, timer, snapped}
let gesture = null;
let pan = null;
let penSeen = false;
let spaceDown = false;

const pressure = (e) => (e.pointerType === 'pen' ? Math.max(0.02, e.pressure) : e.pointerType === 'touch' ? 0.7 : 1);

function sample(x, y) {
  wasm.composite(); // aktualny obraz przed odczytem
  if (x < 0 || y < 0 || x >= doc.w || y >= doc.h) return;
  wasm.invalidate();
  flush();
  const [r, g, b, a] = ctx.getImageData(x | 0, y | 0, 1, 1).data;
  if (a) { color = rgbToHsv(r, g, b); updateColor(); }
}

function startStroke(e) {
  const [x, y] = toDoc(e.clientX, e.clientY);
  if (tool === 'pick') { sample(x, y); return; }
  if (tool === 'fill') {
    if (x >= 0 && y >= 0 && x < doc.w && y < doc.h) { wasm.fill(x | 0, y | 0, 40); changed(); }
    return;
  }
  drawing = { id: e.pointerId, x: e.clientX, y: e.clientY, timer: 0, snapped: false };
  wasm.stroke_begin(x, y, pressure(e));
  armSnap(e);
  render();
}
function armSnap(e) {
  clearTimeout(drawing.timer);
  const start = drawing.start ?? (drawing.start = [e.clientX, e.clientY]);
  if (Math.hypot(e.clientX - start[0], e.clientY - start[1]) < 30) return;
  const [cx, cy] = [e.clientX, e.clientY];
  drawing.timer = setTimeout(() => {
    drawing.snapped = true;
    wasm.stroke_snap(...toDoc(cx, cy));
    render();
  }, 600);
}
function endStroke(commit) {
  if (!drawing) return;
  clearTimeout(drawing.timer);
  drawing = null;
  if (commit) { wasm.stroke_end(); changed(); } else { wasm.stroke_cancel(); render(); }
}

function gestureState() {
  const pts = [...pointers.values()].filter((p) => p.type === 'touch');
  const [a, b] = pts;
  return b && {
    cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2,
    d: Math.hypot(b.x - a.x, b.y - a.y), a: Math.atan2(b.y - a.y, b.x - a.x),
  };
}

stage.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  closePanels();
  stage.setPointerCapture(e.pointerId);
  if (e.pointerType === 'pen') penSeen = true;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });

  if (e.pointerType === 'touch') {
    const touches = [...pointers.values()].filter((p) => p.type === 'touch').length;
    if (touches >= 2) {
      // rysik w trakcie kreski: ignorujemy dłoń
      if (drawing && pointers.get(drawing.id)?.type === 'pen') return;
      endStroke(false);
      gesture ??= { start: performance.now(), moved: 0, fingers: 0, last: null };
      gesture.fingers = Math.max(gesture.fingers, touches);
      gesture.last = gestureState();
      return;
    }
    if (penSeen) { pan = { id: e.pointerId, x: e.clientX, y: e.clientY }; return; }
  }
  if (e.button === 1 || e.button === 2 || spaceDown) { pan = { id: e.pointerId, x: e.clientX, y: e.clientY }; return; }
  if (!drawing && !gesture) startStroke(e);
});

stage.addEventListener('pointermove', (e) => {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  const moved = Math.hypot(e.clientX - p.x, e.clientY - p.y);
  p.x = e.clientX;
  p.y = e.clientY;

  if (gesture && p.type === 'touch') {
    gesture.moved += moved;
    const now = gestureState(), last = gesture.last;
    if (now && last) {
      const k = Math.min(32, Math.max(0.05, view.s * (now.d / (last.d || 1)))) / view.s;
      const da = now.a - last.a;
      const c = Math.cos(da), s = Math.sin(da);
      const dx = view.x - last.cx, dy = view.y - last.cy;
      view = { x: now.cx + (dx * c - dy * s) * k, y: now.cy + (dx * s + dy * c) * k, s: view.s * k, r: view.r + da };
      applyView();
    }
    gesture.last = now;
    return;
  }
  if (pan?.id === e.pointerId) {
    view.x += e.clientX - pan.x;
    view.y += e.clientY - pan.y;
    pan.x = e.clientX;
    pan.y = e.clientY;
    applyView();
    return;
  }
  if (drawing?.id === e.pointerId) {
    const jitter = Math.hypot(e.clientX - drawing.x, e.clientY - drawing.y) < 4;
    if (drawing.snapped) {
      wasm.stroke_snap(...toDoc(e.clientX, e.clientY));
    } else {
      const events = e.getCoalescedEvents?.() ?? [];
      for (const c of events.length ? events : [e]) wasm.stroke_move(...toDoc(c.clientX, c.clientY), pressure(c));
      if (!jitter) { drawing.x = e.clientX; drawing.y = e.clientY; armSnap(e); }
    }
    render();
  } else if (tool === 'pick' && e.buttons) {
    sample(...toDoc(e.clientX, e.clientY));
  }
});

function release(e, cancelled) {
  if (!pointers.delete(e.pointerId)) return;
  if (pan?.id === e.pointerId) pan = null;
  if (drawing?.id === e.pointerId) endStroke(!cancelled);
  if (gesture) {
    gesture.last = gestureState();
    if (![...pointers.values()].some((p) => p.type === 'touch')) {
      if (!cancelled && performance.now() - gesture.start < 300 && gesture.moved < 24) {
        if (gesture.fingers === 2) undo(), toast('Cofnięto');
        if (gesture.fingers === 3) redo(), toast('Ponowiono');
      }
      gesture = null;
    }
  }
}
stage.addEventListener('pointerup', (e) => release(e, false));
stage.addEventListener('pointercancel', (e) => release(e, true));
stage.addEventListener('contextmenu', (e) => e.preventDefault());
stage.addEventListener('wheel', (e) => {
  e.preventDefault();
  const k = Math.min(32, Math.max(0.05, view.s * Math.exp(-e.deltaY * 0.0015))) / view.s;
  view = { ...view, s: view.s * k, x: e.clientX + (view.x - e.clientX) * k, y: e.clientY + (view.y - e.clientY) * k };
  applyView();
}, { passive: false });

addEventListener('keydown', (e) => {
  if (e.target.matches('input[type=text]')) return;
  const k = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); (e.shiftKey ? redo : undo)(); return; }
  if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); redo(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (k === ' ') { spaceDown = true; e.preventDefault(); return; }
  const tools = { b: 'brush', e: 'erase', g: 'fill', i: 'pick' };
  if (k in tools) setTool(tools[k]);
  const quick = { p: 'Ołówek', t: 'Tusz', m: 'Marker', a: 'Aerograf' };
  if (k in quick) setPreset(BRUSHES.findIndex((b) => b.name === quick[k]));
  if (k === '0') fitView();
  if (k === '[' || k === ']') {
    $('size').value = +$('size').value + (k === ']' ? 30 : -30);
    updateBrush();
  }
});
addEventListener('keyup', (e) => { if (e.key === ' ') spaceDown = false; });

// ---------- panele ----------
const panels = ['brushPanel', 'colorPanel', 'layerPanel', 'menuPanel'];
function closePanels(except) {
  for (const id of panels) if (id !== except) $(id).hidden = true;
}
function toggle(id) {
  closePanels(id);
  $(id).hidden = !$(id).hidden;
}
$('btnColor').onclick = () => toggle('colorPanel');
$('btnMenu').onclick = () => toggle('menuPanel');
$('btnLayers').onclick = () => { toggle('layerPanel'); if (!$('layerPanel').hidden) buildLayers(); };
$('btnFit').onclick = fitView;
$('btnSym').onclick = () => {
  symmetry = !symmetry;
  wasm.set_symmetry(symmetry);
  $('btnSym').classList.toggle('on', symmetry);
};

// ---------- warstwy ----------
const layerBytes = (i) => new Uint8Array(mem(), wasm.layer_ptr(i) >>> 0, doc.w * doc.h * 4);
const layerProps = (i) => ({
  opacity: wasm.layer_opacity(i), visible: !!wasm.layer_visible(i),
  blend: wasm.layer_blend(i), locked: !!wasm.layer_locked(i),
});
function setLayer(i, patch) {
  const p = { ...layerProps(i), ...patch };
  wasm.set_layer(i, p.opacity, p.visible, p.blend, p.locked);
  changed();
}

function thumbnail(i) {
  const c = document.createElement('canvas');
  const k = Math.min(108 / doc.w, 80 / doc.h);
  c.width = Math.max(1, doc.w * k | 0);
  c.height = Math.max(1, doc.h * k | 0);
  const img = new ImageData(c.width, c.height);
  const src = layerBytes(i);
  for (let y = 0; y < c.height; y++) {
    for (let x = 0; x < c.width; x++) {
      const o = (((y + 0.5) / k | 0) * doc.w + ((x + 0.5) / k | 0)) * 4;
      const t = (y * c.width + x) * 4, a = src[o + 3];
      for (let j = 0; j < 3; j++) img.data[t + j] = a ? src[o + j] * 255 / a : 0;
      img.data[t + 3] = a;
    }
  }
  c.getContext('2d').putImageData(img, 0, 0);
  return c;
}

function buildLayers() {
  const active = wasm.active_layer();
  const list = $('layerList');
  list.textContent = '';
  for (let i = wasm.layer_count() - 1; i >= 0; i--) {
    const p = layerProps(i);
    const row = document.createElement('div');
    row.className = 'layer' + (i === active ? ' on' : '');
    const name = document.createElement('span');
    name.textContent = `Warstwa ${i + 1}`;
    const eye = document.createElement('input');
    eye.type = 'checkbox';
    eye.checked = p.visible;
    eye.title = 'Widoczność';
    eye.onclick = (e) => e.stopPropagation();
    eye.onchange = () => setLayer(i, { visible: eye.checked });
    row.onclick = () => { wasm.select_layer(i); buildLayers(); };
    row.append(thumbnail(i), name, eye);
    list.append(row);
  }
  const p = layerProps(active);
  $('layerOpacity').value = Math.round(p.opacity * 100);
  $('layerBlend').value = p.blend;
  $('layerLock').checked = p.locked;
}
$('layerOpacity').oninput = (e) => { const i = wasm.active_layer(); wasm.set_layer(i, e.target.value / 100, layerProps(i).visible, layerProps(i).blend, layerProps(i).locked); render(); scheduleSave(); };
$('layerBlend').onchange = (e) => setLayer(wasm.active_layer(), { blend: +e.target.value });
$('layerLock').onchange = (e) => setLayer(wasm.active_layer(), { locked: e.target.checked });
const actions = {
  add: () => wasm.add_layer(), dup: () => wasm.duplicate_layer(), remove: () => wasm.remove_layer(),
  up: () => wasm.move_layer(1), down: () => wasm.move_layer(0), merge: () => wasm.merge_down(), clear: () => wasm.clear_layer(),
};
for (const b of document.querySelectorAll('[data-act]')) b.onclick = () => { actions[b.dataset.act](); changed(); };

function updateBackground() {
  wasm.set_background(...fromHex($('bgColor').value), $('bgVisible').checked);
  render();
  scheduleSave();
}
$('bgColor').oninput = updateBackground;
$('bgVisible').onchange = updateBackground;

// ---------- zapis w IndexedDB ----------
const db = await new Promise((ok, fail) => {
  const req = indexedDB.open('szkicownik', 1);
  req.onupgradeneeded = () => req.result.createObjectStore('docs', { keyPath: 'id' });
  req.onsuccess = () => ok(req.result);
  req.onerror = () => fail(req.error);
});
function store(mode, fn) {
  return new Promise((ok, fail) => {
    const tx = db.transaction('docs', mode);
    const req = fn(tx.objectStore('docs'));
    tx.oncomplete = () => ok(req.result);
    tx.onerror = tx.onabort = () => fail(tx.error);
  });
}
const pipe = async (data, stream) => new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(stream)).arrayBuffer());

function thumbUrl() {
  const c = document.createElement('canvas');
  const k = 400 / Math.max(doc.w, doc.h);
  c.width = doc.w * k;
  c.height = doc.h * k;
  c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height);
  return c.toDataURL('image/png');
}

let saveTimer = 0;
let saving = Promise.resolve();
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 1200);
}
function save() {
  clearTimeout(saveTimer);
  saveTimer = 0;
  if (drawing) { scheduleSave(); return saving; }
  flush();
  // kopie robimy od razu, kompresja idzie w tle
  const layers = [];
  for (let i = 0; i < wasm.layer_count(); i++) layers.push({ ...layerProps(i), data: layerBytes(i).slice() });
  const record = {
    ...doc, updated: Date.now(), thumb: thumbUrl(), active: wasm.active_layer(),
    bg: $('bgColor').value, bgVisible: $('bgVisible').checked,
  };
  saving = saving.then(async () => {
    for (const l of layers) l.data = await pipe(l.data, new CompressionStream('deflate-raw'));
    await store('readwrite', (s) => s.put({ ...record, layers }));
  }).catch((err) => toast('Nie udało się zapisać: ' + err.message));
  return saving;
}
// Safari: blokada systemowego powiększania strony
for (const t of ['gesturestart', 'gesturechange']) document.addEventListener(t, (e) => e.preventDefault());
addEventListener('pagehide', () => { if (saveTimer) save(); });
// obrót tabletu
screen.orientation?.addEventListener('change', () => setTimeout(fitView, 200));
addEventListener('visibilitychange', () => { if (document.hidden && saveTimer) save(); });

function setupDoc(d) {
  doc = { id: d.id, w: d.w, h: d.h, created: d.created };
  wasm.init(d.w, d.h);
  canvas.width = d.w;
  canvas.height = d.h;
  wasm.set_symmetry(symmetry);
  loadTip();
  updateBrush();
  updateColor();
  localStorage.setItem('last', d.id);
}

async function openDoc(record) {
  const raw = [];
  for (const l of record.layers) raw.push(await pipe(l.data, new DecompressionStream('deflate-raw')));
  setupDoc(record);
  wasm.reset_layers(record.layers.length);
  record.layers.forEach((l, i) => {
    layerBytes(i).set(raw[i]);
    wasm.set_layer(i, l.opacity, l.visible, l.blend, l.locked);
  });
  wasm.select_layer(record.active);
  $('bgColor').value = record.bg;
  $('bgVisible').checked = record.bgVisible;
  wasm.set_background(...fromHex(record.bg), record.bgVisible);
  finishOpen();
}
function newDoc(w, h) {
  setupDoc({ id: crypto.randomUUID?.() ?? String(Date.now()), w, h, created: Date.now() });
  $('bgColor').value = '#ffffff';
  $('bgVisible').checked = true;
  finishOpen();
  return save();
}
function finishOpen() {
  fitView();
  flush();
  updateHistory();
  closePanels();
}

// ---------- galeria ----------
async function showGallery() {
  closePanels();
  await save();
  const docs = (await store('readonly', (s) => s.getAll())).sort((a, b) => b.updated - a.updated);
  const items = $('items');
  items.textContent = '';
  for (const d of docs) {
    const item = document.createElement('div');
    item.className = 'item' + (d.id === doc.id ? ' on' : '');
    const img = document.createElement('img');
    img.src = d.thumb;
    img.onclick = async () => { await openDoc(d); $('gallery').hidden = true; };
    const row = document.createElement('div');
    row.className = 'row';
    const info = document.createElement('span');
    info.textContent = `${d.w}×${d.h} · ${new Date(d.updated).toLocaleDateString('pl')}`;
    const del = document.createElement('button');
    del.textContent = 'Usuń';
    del.disabled = d.id === doc.id;
    del.onclick = async () => {
      if (!confirm('Usunąć tę pracę na zawsze?')) return;
      await store('readwrite', (s) => s.delete(d.id));
      showGallery();
    };
    row.append(info, del);
    item.append(img, row);
    items.append(item);
  }
  $('gallery').hidden = false;
}
$('btnGallery').onclick = showGallery;
$('btnClose').onclick = () => { $('gallery').hidden = true; };
$('btnNew').onclick = async () => {
  const [w, h] = $('newSize').value.split('x').map(Number);
  await newDoc(w, h);
  $('gallery').hidden = true;
};

// ---------- eksport / import ----------
$('btnExport').onclick = () => {
  flush();
  canvas.toBlob(async (blob) => {
    const file = new File([blob], `szkic-${new Date().toISOString().slice(0, 10)}.png`, { type: 'image/png' });
    // na iPadzie/telefonie arkusz udostępniania pozwala zapisać do Zdjęć
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; } catch (err) { if (err.name === 'AbortError') return; }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
};
$('btnImport').onclick = () => $('file').click();
$('file').onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const bmp = await createImageBitmap(f);
    const c = document.createElement('canvas');
    c.width = doc.w;
    c.height = doc.h;
    const g = c.getContext('2d');
    const k = Math.min(1, doc.w / bmp.width, doc.h / bmp.height);
    g.drawImage(bmp, (doc.w - bmp.width * k) / 2, (doc.h - bmp.height * k) / 2, bmp.width * k, bmp.height * k);
    const data = g.getImageData(0, 0, doc.w, doc.h).data;
    for (let o = 0; o < data.length; o += 4) {
      for (let j = 0; j < 3; j++) data[o + j] = data[o + j] * data[o + 3] / 255;
    }
    wasm.add_layer();
    layerBytes(wasm.active_layer()).set(data);
    wasm.invalidate();
    changed();
    closePanels();
  } catch {
    toast('Nie udało się wczytać obrazu');
  }
};

// ---------- aplikacja (PWA) ----------
let installPrompt = null;
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e;
  $('btnInstall').hidden = false;
});
$('btnInstall').onclick = async () => {
  await installPrompt?.prompt();
  installPrompt = null;
  $('btnInstall').hidden = true;
};
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
navigator.storage?.persist?.();

let toastTimer = 0;
function toast(text) {
  $('toast').textContent = text;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 1500);
}

// ---------- start ----------
$('size').value = sizes[current];
setPreset(current);
const last = await store('readonly', (s) => s.get(localStorage.getItem('last') ?? ''));
if (last) await openDoc(last);
else await newDoc(2048, 1536);
