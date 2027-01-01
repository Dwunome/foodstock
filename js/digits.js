// Reads digits in a cleaned line, above all dot matrix print, which Tesseract often gets wrong.
import { CLASSES, HEIGHT, WIDTH, HIDDEN, LAYERS } from './digit-model.js';

const INPUT = HEIGHT * WIDTH, OTHER = CLASSES.length, OUT = OTHER + 1;
const SURE = 0.9;
const [W1, B1, W2, B2] = LAYERS.map(([scale, text]) =>
  Float32Array.from(atob(text), c => ((c.charCodeAt(0) << 24) >> 24) * scale));

// Log probability per class for columns x0 to x1, centered in the window.
function classify({ ink, w }, x0, x1) {
  const left = (WIDTH - (x1 - x0)) >> 1;
  const hidden = Float32Array.from(B1), out = Float32Array.from(B2);
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = x0; x < x1; x++) {
      const v = ink[y * w + x];
      if (v < 0.01) continue;
      const row = (y * WIDTH + left + x - x0) * HIDDEN;
      for (let k = 0; k < HIDDEN; k++) hidden[k] += v * W1[row + k];
    }
  }
  for (let k = 0; k < HIDDEN; k++) if (hidden[k] > 0) for (let c = 0; c < OUT; c++) out[c] += hidden[k] * W2[k * OUT + c];
  const max = Math.max(...out);
  const total = Math.log(out.reduce((s, v) => s + Math.exp(v - max), 0)) + max;
  return out.map(v => v - total);
}

// Area average, the same as resize() in tools/train_digits.py.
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
  return { ink: along(rows, nh, w, nw, (y, x) => y * w + x, (y, x) => y * nw + x), w: nw, h: nh };
}

// Returns { sure, guess }. X stands for anything that is not a digit or a date separator; in sure, also
// for what may be something else.
export function readDigits(line) {
  const small = shrink(line, Math.max(4, Math.round(line.w * HEIGHT / line.h)), HEIGHT);
  const { ink, w } = small;
  const columns = new Float32Array(w);
  for (let i = 0; i < ink.length; i++) columns[i % w] += ink[i];
  const blank = columns.map(v => v < 0.6 ? 1 : 0);
  const mayCut = x => x === 0 || x === w || blank[x - 1] || blank[x]
    || (columns[x] <= columns[x - 1] && columns[x] <= (columns[x + 1] ?? 0)) || columns[x - 1] < 4 || columns[x] < 4;

  // Finds the cuts between characters that give the most likely text.
  const best = [{ score: 0 }];
  for (let end = 1; end <= w; end++) {
    best[end] = { score: -Infinity };
    if (!mayCut(end)) continue;
    const from = best[end - 1];
    if (blank[end - 1] && from.score > -Infinity) best[end] = { score: from.score, from: end - 1, char: ' ', sure: true };
    for (let start = Math.max(0, end - WIDTH); start <= end - 2; start++) {
      if (best[start].score === -Infinity || blank[start] || blank[end - 1]) continue;
      const p = classify(small, start, end);
      p[OTHER] -= 1;
      const c = p.indexOf(Math.max(...p));
      const score = best[start].score + p[c] * (end - start);
      if (score > best[end].score) best[end] = { score, from: start, char: CLASSES[c] ?? 'X', sure: p[c] > Math.log(SURE) };
    }
    if (best[end].score === -Infinity && from.score > -Infinity) best[end] = { score: from.score - 3, from: end - 1, char: 'X' };
  }
  let sure = '', guess = '';
  for (let x = w; x > 0; x = best[x].from) {
    guess = best[x].char + guess;
    sure = (best[x].sure ? best[x].char : 'X') + sure;
  }
  // Small gaps separate characters, larger ones words.
  const tidy = text => text.replace(/ +/g, gap => gap.length > HEIGHT * 0.42 ? ' ' : '').trim();
  return { sure: tidy(sure), guess: tidy(guess) };
}
