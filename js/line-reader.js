// Reads a cleaned line of text with the small network that tools/train_reader.py makes.
import { CHARS, LAYERS } from './line-model.js';

const HEIGHT = 32, MAX_WIDTH = 900;
// A wrong digit gives a wrong date. Separators and letters matter less, since the date must fit a known format.
const sureEnough = ({ char, p }) => p >= (/\d/.test(char) ? 0.85 : /[A-Z]/.test(char) ? 0.6 : 0.3);

const bytes = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));
const W = Object.fromEntries(Object.entries(LAYERS).map(([name, [scale, weights, biases]]) => [name, {
  w: Float32Array.from(new Int8Array(bytes(weights).buffer), v => v * scale),
  b: new Float32Array(bytes(biases).buffer),
}]));

// 3x3 convolution with padding 1 and ReLU. Values are ordered row, column, channel.
function conv2(x, h, w, ci, { w: k, b }, sy, sx) {
  const co = b.length, oh = Math.ceil(h / sy), ow = Math.ceil(w / sx), out = new Float32Array(oh * ow * co);
  for (let y = 0; y < oh; y++) {
    for (let u = 0; u < ow; u++) {
      const o = (y * ow + u) * co;
      for (let c = 0; c < co; c++) out[o + c] = b[c];
      for (let dy = 0; dy < 3; dy++) {
        const iy = y * sy + dy - 1;
        if (iy < 0 || iy >= h) continue;
        for (let dx = 0; dx < 3; dx++) {
          const ix = u * sx + dx - 1;
          if (ix < 0 || ix >= w) continue;
          for (let i = 0; i < ci; i++) {
            const v = x[(iy * w + ix) * ci + i];
            if (!v) continue;
            const q = ((dy * 3 + dx) * ci + i) * co;
            for (let c = 0; c < co; c++) out[o + c] += v * k[q + c];
          }
        }
      }
      for (let c = 0; c < co; c++) if (out[o + c] < 0) out[o + c] = 0;
    }
  }
  return out;
}

function conv1(x, n, ci, { w: k, b }, size, step = 1) {
  const co = b.length, out = new Float32Array(n * co), half = size >> 1;
  for (let u = 0; u < n; u++) {
    const o = u * co;
    for (let c = 0; c < co; c++) out[o + c] = b[c];
    for (let d = 0; d < size; d++) {
      const at = u + (d - half) * step;
      if (at < 0 || at >= n) continue;
      for (let i = 0; i < ci; i++) {
        const v = x[at * ci + i];
        if (!v) continue;
        const q = (d * ci + i) * co;
        for (let c = 0; c < co; c++) out[o + c] += v * k[q + c];
      }
    }
  }
  return out;
}

const addPositive = (x, more) => x.map((v, i) => v + Math.max(0, more[i]));

// Area average, the same as resize() in tools/train_reader.py.
function shrink({ ink, w, h }, nw, nh) {
  const along = (src, count, size, n, at, to) => {
    const out = new Float32Array(count * n);
    for (let c = 0; c < count; c++) {
      for (let i = 0; i < n; i++) {
        const a = i * size / n, b = (i + 1) * size / n;
        let sum = 0;
        for (let j = Math.floor(a); j < Math.min(size, Math.ceil(b)); j++) sum += src[at(c, j)] * (Math.min(b, j + 1) - Math.max(a, j));
        out[to(c, i)] = sum / (b - a);
      }
    }
    return out;
  };
  const rows = along(ink, w, h, nh, (x, y) => y * w + x, (x, y) => y * w + x);
  return along(rows, nh, w, nw, (y, x) => y * w + x, (y, x) => y * nw + x);
}

// Returns { text, sure }: the most likely text, and the same with ? for every character that is not sure.
export function readLine(line) {
  const w = Math.min(MAX_WIDTH, Math.max(8, Math.round(line.w * HEIGHT / line.h)));
  let x = shrink(line, w, HEIGHT);
  x = conv2(x, 32, w, 1, W.c1, 2, 1);
  x = conv2(x, 16, w, 12, W.c2, 2, 2);
  const n = Math.ceil(w / 2);
  x = conv2(x, 8, n, 24, W.c3, 2, 1);
  const columns = new Float32Array(n * 192);
  for (let y = 0; y < 4; y++) for (let u = 0; u < n; u++) for (let c = 0; c < 48; c++) columns[(u * 4 + y) * 48 + c] = x[(y * n + u) * 48 + c];
  x = conv1(columns, n, 192, W.d, 1).map(v => Math.max(0, v));
  x = addPositive(x, conv1(x, n, 96, W.e1, 5));
  x = addPositive(x, conv1(x, n, 96, W.e2, 5, 2));
  x = conv1(x, n, 96, W.o, 1);

  const size = CHARS.length + 1, found = [];
  let last = 0;
  for (let u = 0; u < n; u++) {
    const row = x.subarray(u * size, (u + 1) * size);
    let best = 0;
    for (let c = 1; c < size; c++) if (row[c] > row[best]) best = c;
    let total = 0;
    for (const v of row) total += Math.exp(v - row[best]);
    if (best && best !== last) found.push({ char: CHARS[best - 1], p: 1 / total });
    else if (best) found.at(-1).p = Math.max(found.at(-1).p, 1 / total);
    last = best;
  }
  const write = f => found.map(f).join('').replace(/ +/g, ' ').trim();
  return { text: write(f => f.char), sure: write(f => sureEnough(f) ? f.char : '?') };
}
