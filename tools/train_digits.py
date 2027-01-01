"""Trains the small digit reader in js/digit-model.js on generated text (numpy and Pillow only).

    python3 tools/train_digits.py

Dot matrix print is what matters, so most samples are digits drawn as dots in several patterns.
The cleaning in glyphs() must match js/digits.js.
"""
import base64, glob, os, subprocess, sys
from multiprocessing import Pool
import numpy as np
from PIL import Image, ImageDraw, ImageFont

H, W = 24, 20
CLASSES = '0123456789.-/:'  # one more class, "other", is last
OTHER = len(CLASSES)
LETTERS = 'ABCDEFGHJKMNPRSTUVWXYZ()'  # without O, I, L and Q, which look like digits
DOTS = {
    '0': ['01110 10001 10001 10001 10001 10001 01110', '01110 10001 10011 10101 11001 10001 01110'],
    '1': ['00100 01100 00100 00100 00100 00100 01110', '00100 01100 10100 00100 00100 00100 11111', '00100 01100 00100 00100 00100 00100 00100'],
    '2': ['01110 10001 00001 00010 00100 01000 11111', '01110 10001 00001 01110 10000 10000 11111', '01110 10001 00001 00110 01000 10000 11111'],
    '3': ['11111 00010 00100 00010 00001 10001 01110', '01110 10001 00001 00110 00001 10001 01110', '11110 00001 00001 01110 00001 00001 11110'],
    '4': ['00010 00110 01010 10010 11111 00010 00010', '10001 10001 10001 11111 00001 00001 00001', '10000 10010 10010 11111 00010 00010 00010'],
    '5': ['11111 10000 11110 00001 00001 10001 01110', '11111 10000 10000 11110 00001 00001 11110'],
    '6': ['00110 01000 10000 11110 10001 10001 01110', '01110 10001 10000 11110 10001 10001 01110'],
    '7': ['11111 00001 00010 00100 01000 01000 01000', '11111 00001 00001 00010 00100 00100 00100', '11111 10001 00001 00010 00100 00100 00100'],
    '8': ['01110 10001 10001 01110 10001 10001 01110'],
    '9': ['01110 10001 10001 01111 00001 00010 01100', '01110 10001 10001 01111 00001 10001 01110'],
    '.': ['00 00 00 00 00 11 11', '0 0 0 0 0 0 1'],
    '-': ['00000 00000 00000 11111 00000 00000 00000', '000 000 000 111 000 000 000'],
    '/': ['00001 00001 00010 00100 01000 10000 10000', '00000 00001 00010 00100 01000 10000 00000'],
    ':': ['0 0 1 0 1 0 0', '00 11 11 00 11 11 00'],
}
FONTS = [f for f in sorted(subprocess.run(['fc-list', '--format', '%{file}\n'], capture_output=True, text=True).stdout.split())
         if any(n in f for n in ('DejaVuSans', 'FreeSans', 'FreeMono', 'Liberation', 'Carlito', 'JetBrainsMono', 'Inter-')) and 'Thin' not in f]


def blur(a, r):
    if r < 1:
        return a
    for axis in (0, 1):
        n = a.shape[axis]
        c = np.concatenate([np.zeros_like(a.take([0], axis)), np.cumsum(a, axis)], axis)
        lo, hi = np.maximum(np.arange(n) - r, 0), np.minimum(np.arange(n) + r + 1, n)
        size = (hi - lo).reshape(-1, 1) if axis == 0 else (hi - lo)
        a = (c.take(hi, axis) - c.take(lo, axis)) / size
    return a


def resize(a, h, w):
    """Area average, the same as shrink() in js/digits.js."""
    def along(a, n):  # first axis
        m = a.shape[0]
        c = np.concatenate([np.zeros((1, a.shape[1])), np.cumsum(a, 0)])
        e = np.linspace(0, m, n + 1)
        i = np.minimum(e.astype(int), m - 1)
        v = c[i] + (e - i)[:, None] * a[i]
        return np.diff(v, axis=0) * n / m
    return along(along(a, h).T, w).T


def font_mask(font, ch, size):
    f = ImageFont.truetype(font, size)
    box = f.getbbox(ch)
    im = Image.new('L', (max(1, box[2] - box[0]), f.getbbox('0')[3] - f.getbbox('0')[1]))
    ImageDraw.Draw(im).text((-box[0], -f.getbbox('0')[1]), ch, font=f, fill=255)
    return np.asarray(im, float) / 255


def line(rng):
    """Returns an ink picture of a line of text and the left and right edge of each character."""
    n = rng.integers(3, 9)
    text = ''.join(rng.choice(list('0123456789' * 3 + '.-/:' * 2 + LETTERS)) for _ in range(n))
    height = int(rng.integers(26, 110))
    dotted = rng.random() < 0.75
    font = FONTS[rng.integers(len(FONTS))]
    masks = []
    if dotted:
        rows = 7 if rng.random() < 0.6 else int(rng.integers(7, 13))
        pitch = (height - 1) / (rows - 0.3)
        px, rad = pitch * rng.uniform(0.6, 1.1), pitch * rng.uniform(0.3, 0.55)
        variant = int(rng.integers(6))
        for ch in text:
            if rows == 7 and ch in DOTS:
                v = DOTS[ch]
                grid = np.array([[int(c) for c in r] for r in v[variant % len(v)].split()])
            else:
                size = rows
                while font_mask(font, '0', size).shape[0] < rows:
                    size += 1
                grid = font_mask(font, ch, size)[:rows] > 0.45
            g = np.zeros((height, int(np.ceil((grid.shape[1] - 1) * px + 2 * rad)) + 1))
            yy, xx = np.mgrid[:g.shape[0], :g.shape[1]]
            for r, c in zip(*np.nonzero(grid)):
                if rng.random() < 0.02:
                    continue
                cy, cx = r * pitch + rad + rng.normal(0, 0.06) * pitch, c * px + rad + rng.normal(0, 0.06) * pitch
                d = np.hypot(yy - cy, xx - cx)
                g = np.maximum(g, np.clip(rad - d + 0.5, 0, 1) * rng.uniform(0.6, 1))
            masks.append(g)
        gap = px * rng.uniform(0.9, 2.2)
    else:
        size = height
        while font_mask(font, '0', size).shape[0] < height:
            size += 2
        masks = [font_mask(font, ch, size)[:height] for ch in text]
        gap = height * rng.uniform(0.06, 0.2)
    edges, x = [], gap
    for m in masks:
        edges.append((x, x + m.shape[1]))
        x += m.shape[1] + gap
    a = np.zeros((height, int(x) + 2))
    for m, (x0, _) in zip(masks, edges):
        part = a[:m.shape[0], int(x0):int(x0) + m.shape[1]]
        np.maximum(part, m[:, :part.shape[1]], out=part)
    slant = rng.normal(0, 0.05)
    for y in range(height):
        a[y] = np.roll(a[y], round(slant * (height / 2 - y)))
    a = blur(a, int(round(height * rng.uniform(0, 0.03))))
    a = a * (1 + rng.normal(0, 0.25) * np.linspace(-1, 1, a.shape[1]))
    a = a + blur(rng.normal(0, rng.uniform(0, 0.25), a.shape), 1)
    # The found line is never cut exactly at the edge of the text.
    top, bottom = rng.integers(-round(height * 0.05) - 1, round(height * 0.07) + 2, 2)
    a = np.pad(a, ((max(0, top), max(0, bottom)), (0, 0)))[max(0, -top):]
    return text, a[:a.shape[0] - max(0, -bottom)], edges


def clean(ink):
    r = int(np.floor(ink.shape[0] * 0.05 + 0.5))
    soft = blur(blur(ink, r), r)
    strong = np.sort(soft, None)[int(soft.size * 0.95)]
    v = np.clip((soft / max(strong, 1e-6) - 0.1) / 0.5, 0, 1)
    return resize(v, H, max(4, int(np.floor(ink.shape[1] * H / ink.shape[0] + 0.5))))


def cut(v, x0, x1):
    x0, x1 = max(0, int(x0)), min(v.shape[1], int(x1))
    if x1 - x0 < 2 or x1 - x0 > W:
        return None
    out = np.zeros((H, W))
    left = (W - (x1 - x0)) // 2
    out[:, left:left + x1 - x0] = v[:, x0:x1]
    return out


def samples(seed):
    rng = np.random.default_rng(seed)
    xs, ys = [], []
    for _ in range(400):
        text, ink, edges = line(rng)
        v = clean(ink)
        s = v.shape[1] / ink.shape[1]
        e = [(a * s, b * s) for a, b in edges]
        def add(a, b, label):
            c = cut(v, a, b)
            if c is not None:
                xs.append(np.round(c * 255).astype(np.uint8)); ys.append(label)
        for i, (a, b) in enumerate(e):
            j = rng.uniform(-1, 1.6, 2)
            add(np.round(a - j[0]), np.round(b + j[1]), CLASSES.index(text[i]) if text[i] in CLASSES else OTHER)
            kind = rng.random()
            if b - a > 7 and kind < 0.35 and text[i] not in '1.-/:':  # a part of a character
                m = a + (b - a) * rng.uniform(0.3, 0.7)
                add(*((a, m) if rng.random() < 0.5 else (m, b)), OTHER)
            elif i + 1 < len(e) and kind < 0.7:  # more than one character
                c, d = e[i + 1]
                add(a + (b - a) * rng.choice([0, 0, 0.5]), c + (d - c) * rng.uniform(0.35, 1), OTHER)
    return np.array(xs), np.array(ys)


def forward(p, x):
    h = np.maximum(0, x @ p[0] + p[1])
    z = h @ p[2] + p[3]
    z -= z.max(1, keepdims=True)
    e = np.exp(z)
    return h, e / e.sum(1, keepdims=True)


def main():
    with Pool(os.cpu_count()) as pool:
        parts = pool.map(samples, range(int(sys.argv[1]) if len(sys.argv) > 1 else 100))
    x = np.concatenate([p[0] for p in parts]).reshape(-1, H * W).astype(np.float32) / 255
    y = np.concatenate([p[1] for p in parts])
    n = len(x) // 20
    tx, ty, x, y = x[:n], y[:n], x[n:], y[n:]
    print(len(x), 'samples', np.bincount(y))
    rng = np.random.default_rng(1)
    hidden = 128
    p = [rng.normal(0, 0.05, (H * W, hidden)), np.zeros(hidden), rng.normal(0, 0.05, (hidden, OTHER + 1)), np.zeros(OTHER + 1)]
    p = [a.astype(np.float32) for a in p]
    m, v, step, epochs, batch = [0 * a for a in p], [0 * a for a in p], 0, 14, 256
    for epoch in range(epochs):
        order = rng.permutation(len(x))
        for i in range(0, len(x) - batch, batch):
            b = order[i:i + batch]
            xb = x[b] * (rng.random((batch, H * W)) > 0.05)
            h, q = forward(p, xb)
            d = q.copy(); d[np.arange(batch), y[b]] -= 1; d /= batch
            dh = (d @ p[2].T) * (h > 0)
            g = [xb.T @ dh, dh.sum(0), h.T @ d, d.sum(0)]
            step += 1
            lr = 0.002 * 0.5 * (1 + np.cos(np.pi * step * batch / (len(x) * epochs)))
            for k in range(4):
                m[k] = 0.9 * m[k] + 0.1 * g[k]
                v[k] = 0.999 * v[k] + 0.001 * g[k] ** 2
                p[k] -= (lr * m[k] / (1 - 0.9 ** step) / (np.sqrt(v[k] / (1 - 0.999 ** step)) + 1e-8)).astype(np.float32)
        q = forward(p, tx)[1]
        digit = ty < 10
        wrong = (q.argmax(1) != ty) & digit & (q.argmax(1) < 10) & (q.max(1) > 0.9)
        print(epoch, 'correct %.4f' % (q.argmax(1) == ty).mean(), 'digits %.4f' % (q.argmax(1) == ty)[digit].mean(),
              'sure but wrong digit %.5f' % (wrong.sum() / digit.sum()), flush=True)
    layers = []
    for a in p:
        s = np.abs(a).max() / 127
        layers.append("  [%.8g, '%s']," % (s, base64.b64encode(np.round(a / s).astype(np.int8).tobytes()).decode()))
    out = os.path.join(os.path.dirname(__file__), '..', 'js', 'digit-model.js')
    with open(out, 'w') as f:
        f.write("// Made by tools/train_digits.py. Layers as [scale, int8 values in base64].\n"
                f"export const CLASSES = '{CLASSES}';\nexport const HEIGHT = {H}, WIDTH = {W}, HIDDEN = {hidden};\nexport const LAYERS = [\n"
                + '\n'.join(layers) + '\n];\n')


if __name__ == '__main__':
    main()
