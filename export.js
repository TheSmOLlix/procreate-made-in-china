// Kodery plików bez zależności: GIF i ZIP.

// ---------- GIF ----------

/** Zmniejsza liczbę kolorów metodą median cut na histogramie 5 bitów na kanał. */
function buildPalette(frames, count) {
  const hist = new Map();
  for (const { data } of frames) {
    for (let i = 0; i < data.length; i += 28) {
      if (data[i + 3] < 128) continue;
      const key = ((data[i] >> 3) << 10) | ((data[i + 1] >> 3) << 5) | (data[i + 2] >> 3);
      hist.set(key, (hist.get(key) ?? 0) + 1);
    }
  }
  const items = [...hist].map(([k, n]) => [k >> 10, (k >> 5) & 31, k & 31, n]);
  if (!items.length) items.push([0, 0, 0, 1]);
  const spread = (box) => {
    const lo = [31, 31, 31], hi = [0, 0, 0];
    for (const c of box) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], c[k]); hi[k] = Math.max(hi[k], c[k]); }
    return hi.map((h, k) => h - lo[k]);
  };
  const weight = (box) => box.reduce((a, c) => a + c[3], 0);
  const boxes = [items];
  while (boxes.length < count) {
    let best = -1, bestScore = 0, channel = 0;
    boxes.forEach((box, i) => {
      if (box.length < 2) return;
      const r = spread(box);
      const k = r.indexOf(Math.max(...r));
      const score = r[k] * Math.sqrt(weight(box));
      if (score > bestScore) { best = i; bestScore = score; channel = k; }
    });
    if (best < 0) break;
    const box = boxes[best].sort((a, b) => a[channel] - b[channel]);
    const half = weight(box) / 2;
    let acc = 0, cut = 1;
    for (let i = 0; i < box.length; i++) {
      acc += box[i][3];
      if (acc >= half) { cut = Math.min(Math.max(i + 1, 1), box.length - 1); break; }
    }
    boxes.splice(best, 1, box.slice(0, cut), box.slice(cut));
  }
  return boxes.map((box) => {
    const w = weight(box);
    return [0, 1, 2].map((k) => Math.min(255, Math.round(box.reduce((a, c) => a + c[k] * c[3], 0) / w) * 8 + 4));
  });
}

function lzw(pixels, minCode) {
  const clear = 1 << minCode, eoi = clear + 1;
  const bytes = [];
  let acc = 0, bits = 0;
  const emit = (code, size) => {
    acc |= code << bits;
    bits += size;
    while (bits >= 8) { bytes.push(acc & 255); acc >>>= 8; bits -= 8; }
  };
  let size = minCode + 1, next = eoi + 1, dict = new Map();
  emit(clear, size);
  let cur = pixels[0];
  for (let i = 1; i < pixels.length; i++) {
    const k = pixels[i];
    const key = (cur << 8) | k;
    const hit = dict.get(key);
    if (hit !== undefined) { cur = hit; continue; }
    emit(cur, size);
    if (next === 4096) {
      emit(clear, size);
      next = eoi + 1;
      size = minCode + 1;
      dict = new Map();
    } else {
      if (next >= (1 << size)) size++;
      dict.set(key, next++);
    }
    cur = k;
  }
  emit(cur, size);
  emit(eoi, size);
  if (bits) bytes.push(acc & 255);
  return bytes;
}

/** frames: ImageData[], fps: liczba klatek na sekundę. Zwraca Uint8Array z plikiem GIF. */
export function encodeGif(frames, fps) {
  const { width: w, height: h } = frames[0];
  const transparent = frames.some((f) => {
    for (let i = 3; i < f.data.length; i += 4) if (f.data[i] < 128) return true;
    return false;
  });
  const offset = transparent ? 1 : 0;
  const palette = buildPalette(frames, 256 - offset);
  const cache = new Int16Array(32768).fill(-1);
  const nearest = (r, g, b) => {
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    if (cache[key] >= 0) return cache[key];
    let best = 0, bestD = Infinity;
    palette.forEach((c, i) => {
      const d = (c[0] - r) ** 2 + (c[1] - g) ** 2 + (c[2] - b) ** 2;
      if (d < bestD) { bestD = d; best = i; }
    });
    return (cache[key] = best);
  };

  const out = [];
  const u16 = (v) => out.push(v & 255, v >> 8);
  const text = (s) => { for (const ch of s) out.push(ch.charCodeAt(0)); };
  text('GIF89a');
  u16(w); u16(h);
  out.push(0xf7, 0, 0);
  for (let i = 0; i < 256; i++) out.push(...(palette[i - offset] ?? [0, 0, 0]));
  out.push(0x21, 0xff, 11); text('NETSCAPE2.0'); out.push(3, 1, 0, 0, 0);

  const delay = Math.max(2, Math.round(100 / fps));
  for (const { data } of frames) {
    out.push(0x21, 0xf9, 4, (2 << 2) | (transparent ? 1 : 0)); u16(delay); out.push(0, 0);
    out.push(0x2c); u16(0); u16(0); u16(w); u16(h); out.push(0);
    const px = new Uint8Array(w * h);
    for (let i = 0; i < px.length; i++) {
      const o = i * 4;
      px[i] = data[o + 3] < 128 ? 0 : nearest(data[o], data[o + 1], data[o + 2]) + offset;
    }
    out.push(8);
    const packed = lzw(px, 8);
    for (let i = 0; i < packed.length; i += 255) {
      const chunk = packed.slice(i, i + 255);
      out.push(chunk.length, ...chunk);
    }
    out.push(0);
  }
  out.push(0x3b);
  return new Uint8Array(out);
}

// ---------- ZIP (bez kompresji) ----------

const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = crcTable[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** files: [{name, data: Uint8Array}] */
export function makeZip(files) {
  const enc = new TextEncoder();
  const parts = [], central = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const crc = crc32(f.data), len = f.data.length;
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true);
    local.setUint16(12, 0x21, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, len, true);
    local.setUint32(22, len, true);
    local.setUint16(26, name.length, true);
    parts.push(new Uint8Array(local.buffer), name, f.data);

    const head = new DataView(new ArrayBuffer(46));
    head.setUint32(0, 0x02014b50, true);
    head.setUint16(4, 20, true);
    head.setUint16(6, 20, true);
    head.setUint16(8, 0x0800, true);
    head.setUint16(14, 0x21, true);
    head.setUint32(16, crc, true);
    head.setUint32(20, len, true);
    head.setUint32(24, len, true);
    head.setUint16(28, name.length, true);
    head.setUint32(42, offset, true);
    central.push(new Uint8Array(head.buffer), name);
    offset += 30 + name.length + len;
  }
  const size = central.reduce((a, p) => a + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: 'application/zip' });
}
