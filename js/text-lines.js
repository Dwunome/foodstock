// Finds lines of text in a picture: evens out the light, finds the lines and straightens them.
// A picture here is { ink, w, h }, where ink is how much each pixel stands out from its surroundings.

// Mean over a (2rx+1) x (2ry+1) window, with the window cut at the edges.
export function boxBlur(src, w, h, rx, ry = rx) {
  if (rx < 1 && ry < 1) return src;
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
  for (let y = 0; y < h; y++) {
    let sum = 0, n = 0;
    for (let x = -rx; x < w; x++) {
      if (x + rx < w) { sum += src[y * w + x + rx]; n++; }
      if (x - rx - 1 >= 0) { sum -= src[y * w + x - rx - 1]; n--; }
      if (x >= 0) tmp[y * w + x] = sum / n;
    }
  }
  for (let x = 0; x < w; x++) {
    let sum = 0, n = 0;
    for (let y = -ry; y < h; y++) {
      if (y + ry < h) { sum += tmp[(y + ry) * w + x]; n++; }
      if (y - ry - 1 >= 0) { sum -= tmp[(y - ry - 1) * w + x]; n--; }
      if (y >= 0) out[y * w + x] = sum / n;
    }
  }
  return out;
}

// light: look for light text on a dark background instead.
export function inkMap({ data, width: w, height: h }, light = false) {
  const gray = new Float32Array(w * h);
  for (let i = 0; i < gray.length; i++) gray[i] = 0.3 * data[i * 4] + 0.59 * data[i * 4 + 1] + 0.11 * data[i * 4 + 2];
  const soft = boxBlur(gray, w, h, 1);
  const around = boxBlur(gray, w, h, Math.round(h / 5));
  return { ink: soft.map((v, i) => light ? v - around[i] : around[i] - v), w, h };
}

// Returns the lines that look most like text, straightened and cut to the height of the text.
export function findLines(picture) {
  const { ink, w, h } = picture;
  let sum = 0;
  for (const v of ink) sum += v * v;
  const limit = Math.max(8, 1.5 * Math.sqrt(sum / ink.length));
  const mask = Float32Array.from(ink, v => v > limit ? 1 : 0);
  // Joins dots to characters and characters to words; single specks are too thin to remain.
  const joined = boxBlur(mask, w, h, Math.round(h / 22), Math.round(h / 60));
  const seen = new Uint8Array(w * h), stack = [];
  let words = [];
  for (let start = 0; start < joined.length; start++) {
    if (seen[start] || joined[start] < 0.12) continue;
    const box = { x0: w, x1: 0, y0: h, y1: 0, amount: 0 };
    seen[start] = 1;
    stack.push(start);
    const visit = j => { if (!seen[j] && joined[j] >= 0.12) { seen[j] = 1; stack.push(j); } };
    while (stack.length) {
      const i = stack.pop(), x = i % w, y = (i - x) / w;
      if (mask[i]) {
        box.amount++;
        box.x0 = Math.min(box.x0, x); box.x1 = Math.max(box.x1, x + 1);
        box.y0 = Math.min(box.y0, y); box.y1 = Math.max(box.y1, y + 1);
      }
      if (x > 0) visit(i - 1);
      if (x < w - 1) visit(i + 1);
      if (y > 0) visit(i - w);
      if (y < h - 1) visit(i + w);
    }
    const height = box.y1 - box.y0;
    if (height >= h * 0.05 && height <= h * 0.6) words.push(box);
  }
  return joinWords(words)
    .filter(b => b.x1 - b.x0 >= 2 * (b.y1 - b.y0))
    .sort((a, b) => b.amount - a.amount).slice(0, 4)
    .map(b => straighten(picture, b));
}

// Words next to each other with about the same height belong to the same line.
function joinWords(words) {
  const lines = [];
  for (const b of words.sort((a, b) => a.x0 - b.x0)) {
    const size = b.y1 - b.y0;
    const line = lines.find(l => {
      const last = l.last, other = last.y1 - last.y0;
      return b.x0 - last.x1 < 1.2 * Math.max(size, other) && Math.min(size, other) > 0.6 * Math.max(size, other)
        && Math.min(b.y1, last.y1) - Math.max(b.y0, last.y0) > 0.6 * Math.min(size, other);
    });
    if (!line) { lines.push({ ...b, last: b }); continue; }
    line.x1 = Math.max(line.x1, b.x1);
    line.y0 = Math.min(line.y0, b.y0);
    line.y1 = Math.max(line.y1, b.y1);
    line.amount += b.amount;
    line.last = b;
  }
  return lines;
}

function straighten({ ink, w, h }, { x0, x1, y0, y1 }) {
  const bw = x1 - x0, tall = y1 - y0;
  // The slope that gathers the ink in as few rows as possible.
  let best = { score: -1 };
  for (let slope = -0.12; slope <= 0.121; slope += 0.01) {
    const rows = new Float32Array(h + 2 * tall);
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x += 2) {
        const v = ink[y * w + x];
        if (v > 0) rows[Math.round(y - slope * (x - x0 - bw / 2)) + tall] += v;
      }
    }
    const score = rows.reduce((s, v) => s + v * v, 0);
    if (score > best.score) best = { score, slope, rows };
  }
  const { slope, rows } = best;
  const limit = 0.12 * rows.toSorted().at(-Math.ceil(tall / 4));
  let top = rows.findIndex(v => v > limit), bottom = rows.findLastIndex(v => v > limit) + 1;
  top -= tall; bottom -= tall;
  const pad = Math.round((bottom - top) * 0.2);
  const lw = bw + 2 * pad, lh = bottom - top;
  const out = new Float32Array(lw * lh);
  for (let x = 0; x < lw; x++) {
    const sx = x0 - pad + x, shift = slope * (x - pad - bw / 2);
    if (sx < 0 || sx >= w) continue;
    for (let y = 0; y < lh; y++) {
      const sy = top + y + shift, i = Math.floor(sy), f = sy - i;
      if (i >= 0 && i < h - 1) out[y * lw + x] = ink[i * w + sx] * (1 - f) + ink[(i + 1) * w + sx] * f;
    }
  }
  return { ink: out, w: lw, h: lh };
}

// Joins the dots and gives every line the same contrast: 0 is background and 1 is text.
export function clean({ ink, w, h }) {
  const r = Math.round(h * 0.05);
  const soft = boxBlur(boxBlur(ink, w, h, r), w, h, r);
  const strong = Math.max(soft.toSorted()[Math.floor(soft.length * 0.95)], 1e-6);
  return { ink: soft.map(v => Math.min(1, Math.max(0, (v / strong - 0.1) / 0.5))), w, h };
}

// Draws a cleaned line as dark text on white, in a size that suits Tesseract.
export function toCanvas({ ink, w, h }) {
  const image = new ImageData(w, h);
  ink.forEach((v, i) => image.data.set([255 - 255 * v, 255 - 255 * v, 255 - 255 * v, 255], i * 4));
  const from = new OffscreenCanvas(w, h);
  from.getContext('2d').putImageData(image, 0, 0);
  const scale = 40 / h, margin = 16;
  const out = document.createElement('canvas');
  out.width = Math.round(w * scale) + 2 * margin;
  out.height = 40 + 2 * margin;
  const ctx = out.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(from, margin, margin, w * scale, 40);
  return out;
}
