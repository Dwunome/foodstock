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

// Highest (or with sign -1, lowest) value within r steps along rows or columns.
function extreme(src, w, h, r, sign, along = 'both') {
  const pass = (from, count, size, at) => {
    const out = new Float32Array(from.length), queue = new Int32Array(size);
    for (let c = 0; c < count; c++) {
      let head = 0, tail = 0;
      for (let i = 0; i < size + r; i++) {
        if (i < size) {
          const v = sign * from[at(c, i)];
          while (tail > head && sign * from[at(c, queue[tail - 1])] <= v) tail--;
          queue[tail++] = i;
        }
        if (i >= r) {
          if (queue[head] < i - 2 * r) head++;
          out[at(c, i - r)] = from[at(c, queue[head])];
        }
      }
    }
    return out;
  };
  const rows = along === 'columns' ? src : pass(src, h, w, (y, x) => y * w + x);
  return along === 'rows' ? rows : pass(rows, w, h, (x, y) => y * w + x);
}

// How much each pixel stands out from its surroundings; positive is text. Two ways of looking:
// "thin" finds thin strokes only, which leaves out shadows, reflections and edges. Otherwise everything
// darker than the mean around it counts, which suits thick print. light looks for light text instead.
// metal is for fine dots on shiny, ribbed tins: bright and dark parts count the same, and long edges are left out.
export function inkMap({ data, width: w, height: h }, { light = false, thin = false, metal = false } = {}) {
  let gray = new Float32Array(w * h);
  const sign = light ? -1 : 1;
  for (let i = 0; i < gray.length; i++) gray[i] = sign * (0.3 * data[i * 4] + 0.59 * data[i * 4 + 1] + 0.11 * data[i * 4 + 2]);
  gray = boxBlur(gray, w, h, 1);
  if (metal) return { ink: withoutEdges(gray.map(v => 60 * Math.log(v + 10)), w, h), w, h, metal };
  const r = Math.round(h / 40);
  const around = thin ? extreme(extreme(gray, w, h, r, 1), w, h, r, -1) : boxBlur(gray, w, h, Math.round(h / 5));
  return { ink: gray.map((v, i) => around[i] - v), w, h };
}

function withoutEdges(gray, w, h) {
  const r = Math.round(h / 65), long = Math.round(h / 9);
  const closed = extreme(extreme(gray, w, h, r, 1), w, h, r, -1);
  const ink = gray.map((v, i) => closed[i] - v);
  // What goes on along a row for longer than a character is wide is an edge. Made a little thicker, to follow a slope.
  const thick = extreme(ink, w, h, 2, 1, 'columns');
  const edges = extreme(extreme(thick, w, h, long, -1, 'rows'), w, h, long, 1, 'rows');
  const left = ink.map((v, i) => Math.max(0, v - edges[i]));
  // Faint print in one place counts as much as strong print in another.
  const near = boxBlur(left, w, h, Math.round(h / 10));
  const mean = near.reduce((a, v) => a + v, 0) / near.length + 1e-6;
  return left.map((v, i) => 10 * v / (near[i] + mean));
}

const MAX_SLOPE = 0.12;

// Returns the lines that look most like text, straightened and cut to the height of the text.
export function findLines(picture) {
  const { ink, w, h, metal } = picture;
  let sum = 0;
  for (const v of ink) sum += v * v;
  const limit = Math.max(6, 1.3 * Math.sqrt(sum / ink.length));
  const mask = Float32Array.from(ink, v => v > limit ? 1 : 0);
  // Joins dots to characters and characters to lines; single specks are too thin to remain.
  const joined = boxBlur(mask, w, h, Math.round(h / 16), Math.round(h / (metal ? 50 : 90)));
  const seen = new Uint8Array(w * h), stack = [], lines = [];
  for (let start = 0; start < joined.length; start++) {
    if (seen[start] || joined[start] < 0.1) continue;
    const pixels = [];
    seen[start] = 1;
    stack.push(start);
    const visit = j => { if (!seen[j] && joined[j] >= 0.1) { seen[j] = 1; stack.push(j); } };
    while (stack.length) {
      const i = stack.pop(), x = i % w;
      if (mask[i]) pixels.push(i);
      if (x > 0) visit(i - 1);
      if (x < w - 1) visit(i + 1);
      if (i >= w) visit(i - w);
      if (i < w * (h - 1)) visit(i + w);
    }
    if (pixels.length > 60) lines.push(...splitRows(pixels, w, h, metal ? Math.round(h / 90) : 1));
  }
  const best = joinParts(lines)
    .filter(l => l.x1 - l.x0 >= 2 * l.size)
    .sort((a, b) => b.amount - a.amount).slice(0, 5);
  // On metal, edges and shadows make lines too high, so try tighter cuts of the largest ones too.
  const cuts = !metal ? best : best.flatMap((l, i) => i > 1 || l.x1 - l.x0 < w / 2 ? [l]
    : [l, ...[-0.15, 0, 0.15].map(d => ({ ...l, y: l.y + d * l.size, size: Math.round(l.size * 0.7) }))]);
  return cuts.map(l => cutOut(picture, l));
}

// Splits connected ink into lines of text. y is the middle of the line at x = 0.
// softness evens out the rows, so that a line with dots far apart or a slight bend stays in one piece.
function splitRows(pixels, w, h, softness) {
  const edge = Math.ceil(MAX_SLOPE * w);
  // The slope that gathers the ink in as few rows as possible.
  let best = { score: -1 };
  for (let slope = -MAX_SLOPE; slope <= MAX_SLOPE + 0.001; slope += 0.01) {
    const rows = new Float32Array(h + 2 * edge);
    for (const i of pixels) { const x = i % w; rows[Math.round((i - x) / w - slope * x) + edge]++; }
    const score = rows.reduce((s, v) => s + v * v, 0);
    if (score > best.score) best = { score, slope, rows };
  }
  const { slope, rows } = best;
  const soft = softness > 1 ? boxBlur(boxBlur(rows, 1, rows.length, 0, softness), 1, rows.length, 0, softness) : rows.map((_, y) => (rows[y - 1] + 2 * rows[y] + rows[y + 1]) / 4 || 0);
  const peak = Math.max(...soft);
  const runs = [];
  for (let y = 0; y < soft.length; y++) {
    if (soft[y] <= 0.18 * peak) continue;
    const top = y;
    while (soft[y] > 0.18 * peak) y++;
    const last = runs.at(-1), size = y - top;
    // A row of dots may stand free from the rest of its line.
    const big = last && Math.max(size, last.end - last.top);
    if (last && top - last.end < 0.2 * big && Math.min(size, last.end - last.top) < 0.5 * big) last.end = y;
    else runs.push({ top, end: y });
  }
  const lines = [];
  for (const { top, end } of runs) {
    const size = end - top;
    if (size < h * 0.045 || size > h * 0.6) continue;
    const line = { slope, size, y: top + size / 2 - edge, x0: w, x1: 0, amount: 0 };
    for (const i of pixels) {
      const x = i % w, row = Math.round((i - x) / w - slope * x) + edge;
      if (row >= top && row < end) { line.amount++; line.x0 = Math.min(line.x0, x); line.x1 = Math.max(line.x1, x + 1); }
    }
    lines.push(line);
  }
  return lines;
}

// Parts next to each other at the same height belong to the same line.
function joinParts(parts) {
  const lines = [];
  for (const b of parts.sort((a, b) => a.x0 - b.x0)) {
    const line = lines.find(a => {
      const big = Math.max(a.size, b.size), small = Math.min(a.size, b.size);
      const { slope } = a.x1 - a.x0 > b.x1 - b.x0 ? a : b;
      const ya = a.y + a.slope * (a.x0 + a.x1) / 2, yb = b.y + b.slope * (b.x0 + b.x1) / 2;
      const off = yb - ya - slope * (b.x0 + b.x1 - a.x0 - a.x1) / 2;
      return b.x0 - a.x1 < 1.5 * big && b.x0 - a.x1 > -0.5 * big && small > 0.7 * big && Math.abs(off) < 0.25 * big;
    });
    if (!line) { lines.push({ ...b }); continue; }
    const wide = line.x1 - line.x0 > b.x1 - b.x0 ? line : b;
    Object.assign(line, { slope: wide.slope, y: wide.y, size: Math.max(line.size, b.size), x1: Math.max(line.x1, b.x1), amount: line.amount + b.amount });
  }
  return lines;
}

function cutOut({ ink, w, h }, { slope, y, size, x0, x1 }) {
  const pad = Math.round(size * 0.25), lw = x1 - x0 + 2 * pad, lh = size;
  const out = new Float32Array(lw * lh);
  for (let x = 0; x < lw; x++) {
    const sx = x0 - pad + x;
    if (sx < 0 || sx >= w) continue;
    for (let row = 0; row < lh; row++) {
      const sy = y - size / 2 + row + slope * sx, i = Math.floor(sy), f = sy - i;
      if (i >= 0 && i < h - 1) out[row * lw + x] = ink[i * w + sx] * (1 - f) + ink[(i + 1) * w + sx] * f;
    }
  }
  return { ink: out, w: lw, h: lh };
}

// Joins the dots and gives every line the same contrast: 0 is background and 1 is text.
export function clean({ ink, w, h }) {
  const r = Math.round(h * 0.04);
  const soft = boxBlur(boxBlur(ink, w, h, r), w, h, r);
  const strong = Math.max(soft.toSorted()[Math.floor(soft.length * 0.95)], 1e-6);
  return { ink: soft.map(v => Math.min(1, Math.max(0, (v / strong - 0.1) / 0.5))), w, h };
}
