"""Trains the reader in js/line-model.js on generated lines of text.

    pip install jax optax numpy pillow opencv-python-headless
    python3 tools/train_reader.py [lines per process seed] [steps] [folder] [surfaces]

folder is the unpacked Products-Real/train of the ExpDate dataset (Seker and Ahn 2022, KIST, CC BY 4.0,
https://felizang.github.io/expdate/). Its photos are then mixed with the generated lines. The photos in
Products-Real/evaluation are for measuring only. Training goes on from js/line-model.js when it exists.
surfaces is a folder with png pictures of packages without text, which generated text is then printed on.

It reads a whole line at once (a small convolutional network with CTC), so characters that touch or
have missing dots can be told apart by their surroundings. ink() and clean() must match js/text-lines.js.
"""
import base64, json, os, re, subprocess, sys, time
from multiprocessing import get_context
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

cv2.setNumThreads(1)

H = 32
MAXW = 640
# O is read as 0. # stands for everything that is not worth telling apart.
CHARS = '0123456789.-/:ABCDEFGHIJKLMNPRSTUVWXYZ# '
INDEX = {c: i + 1 for i, c in enumerate(CHARS)}  # 0 is the CTC blank
INDEX['O'] = INDEX['0']
INDEX['Q'] = INDEX['0']

# 5x7 dot patterns as columns, lowest bit at the top.
DOTS = {k: [bytes.fromhex(p) for p in v.split('|')] for k, v in {
    '0': '3E4141413E|7F4141417F|1C2241221C|3E5149453E|3E4141413E', '1': '00427F4000|0000047F00|02017F|00027F|44427F4040',
    '2': '4261514946|7249494946|6251494946|7949494946', '3': '2241494936|2141454B31|4149494936|2249494936', '4': '1814127F10|0F0808087F|181412117F10',
    '5': '2745454539|4F49494931|2F49494931', '6': '3C4A494930|3E49494932|3E49494930', '7': '0171090503|0101710907|0701710D03|0161190503',
    '8': '3649494936', '9': '064949291E|264949493E|064949493E', '.': '6060|40|0060600000|1818|08', '-': '0808080808|080808', '/': '2010080402|6010080403|402010080402',
    ':': '3636|24|0036360000|14', 'A': '7E1111117E|7C1211127C|7E0909097E', 'B': '7F49494936', 'C': '3E41414122|3E414141', 'D': '7F4141221C|7F4141413E',
    'E': '7F49494941', 'F': '7F09090901', 'G': '3E41495A|3E4149497A|3E41415132', 'H': '7F0808087F', 'I': '00417F4100|417F41', 'J': '2040413F01|304040403F',
    'K': '7F08142241', 'L': '7F40404040', 'M': '7F020C027F|7F0204027F', 'N': '7F0408107F|7F060C187F', 'O': '3E4141413E', 'P': '7F09090906', 'Q': '3E4151215E',
    'R': '7F09192946', 'S': '4649494931|2649494932', 'T': '01017F0101', 'U': '3F4040403F', 'V': '1F2040201F|0F3040300F', 'W': '3F4038403F|7F2018207F',
    'X': '6314081463', 'Y': '0708700807|0304780403', 'Z': '6151494543', '#': '147F147F14', '(': '1C2241', ')': '41221C', ' ': '000000',
}.items()}
ALL = subprocess.run(['fc-list', '--format', '%{file}\n'], capture_output=True, text=True).stdout.split()
FONTS = [f for f in sorted(ALL) if any(n in f for n in ('DejaVuSans', 'FreeSans', 'FreeMono', 'Liberation', 'Carlito', 'JetBrainsMono', 'Inter-'))
         and 'Thin' not in f and 'ExtraLight' not in f]
MONTHS = 'JAN FEB MAR APR MAJ MAY MAI JUN JUL AUG SEP OKT OCT NOV DEC'.split()


def some_text(rng):
    c = lambda *a: a[rng.integers(len(a))]
    two = lambda a, b: f'{rng.integers(a, b + 1):02d}'
    def date():
        d, m, y = two(1, 31), two(1, 12), two(0, 99)
        y = c(y, '20' + y, '20' + two(24, 33))
        s = c('.', '.', '-', '/', ' ', '')
        return c(d + s + m + s + y, d + s + m + s + y, y + s + m + s + d, m + c('/', '.', '-', ' ') + y, d + c(' ', '', '.') + c(*MONTHS) + c(' ', '', '.') + y,
                 c(*MONTHS) + ' ' + y, d + '.' + m, d + '. ' + m + '. ' + y)
    junk = lambda n: ''.join(rng.choice(list('0123456789' * 2 + 'ABCDEFGHIJKLMNPRSTUVWXYZ')) for _ in range(rng.integers(1, n)))
    digits = lambda n: ''.join(rng.choice(list('0123456789')) for _ in range(rng.integers(1, n)))
    label = lambda: c('BB', 'BB:', 'EXP', 'EXP:', 'EXP : DATE :', 'PKG : DATE :', 'PKG', 'PROD', 'MFG', 'BBE', 'BF', 'BEST BEFORE', 'BEST BEFORE END', 'BAST FORE',
                      'PACKED', 'LOT', 'LOT:', 'LOT : NO :', 'L', 'BATCH#', 'USE BY', '(DDMMYY)', 'E', 'MHD', 'TMC', 'EXPIRY')
    time_ = lambda: two(0, 23) + ':' + two(0, 59)
    parts = [c(date, date, date, label, lambda: junk(9), lambda: digits(9), time_, lambda: 'L' + digits(6))() for _ in range(rng.integers(1, 4))]
    if rng.random() < 0.5:
        parts = [label(), date()] + parts[:rng.integers(0, 2)]
    t = c(' ', ' ', ' ', '  ', '') .join(parts) if rng.random() < 0.95 else junk(25)
    if rng.random() < 0.06:
        t = ''.join(rng.choice(list('abcdefghijklmnoprstuvwxyzåäö    ')) for _ in range(rng.integers(5, 25))).strip() or 'a'
    return t[:int(rng.integers(8, 34))].strip() or '1'


def font_mask(font, ch, size):
    f = font_mask.cache.get((font, size))
    if f is None:
        if len(font_mask.cache) > 400:
            font_mask.cache.clear()
        f = font_mask.cache[font, size] = ImageFont.truetype(font, size)
    top, bottom = f.getbbox('0')[1], f.getbbox('0')[3]
    box, adv = f.getbbox(ch), f.getlength(ch)
    drop = (bottom - top) // 4
    im = Image.new('L', (max(1, int(round(adv))), bottom - top + drop))
    ImageDraw.Draw(im).text((0, -top), ch, font=f, fill=255)
    return np.asarray(im, np.float32) / 255
font_mask.cache = {}


def draw(rng, text, height, dots=0.75):
    """Text as a mask, where height is that of a digit. Lower case may reach a little further down."""
    dotted = rng.random() < dots and text.upper() == text
    font = FONTS[rng.integers(len(FONTS))]
    if not dotted:
        size = max(8, int(height / 0.72))
        return [font_mask(font, c, size) for c in text], rng.uniform(0, 0.08) * height
    rows = 7 if rng.random() < 0.75 else int(rng.integers(8, 15))
    rad = rng.uniform(0.3, 0.72) / 1.0
    py = height / (rows - 1 + 2 * rad)
    px = py * rng.uniform(0.55, 1.5)
    rad = rad * min(py, px) * rng.uniform(0.9, 1.15)
    variant, missing = int(rng.integers(20)), rng.choice([0, 0.01, 0.06])
    yy, xx = np.mgrid[-4:5, -4:5] if rad < 3.5 else np.mgrid[-int(rad) - 1:int(rad) + 2, -int(rad) - 1:int(rad) + 2]
    q = len(yy) // 2
    masks = []
    for c in text:
        if rows == 7:
            v = DOTS[c]
            col = v[variant % len(v)]
            grid = np.array([[b >> r & 1 for b in col] for r in range(7)])
        else:
            g = font_mask(font, c, max(6, int(rows / 0.72)))
            grid = (g[:rows] > 0.42)
            used = np.nonzero(grid.any(0))[0]
            grid = grid[:, used[0]:used[-1] + 1] if len(used) else np.zeros((rows, 2))
        m = np.zeros((int(height) + 2 * q + 4, int((grid.shape[1] - 1) * px + 2 * rad) + 2 * q + 4), np.float32)
        for r, k in zip(*np.nonzero(grid)):
            if rng.random() < missing:
                continue
            cy, cx = r * py + rad + rng.normal(0, 0.05) * py + q, k * px + rad + rng.normal(0, 0.05) * px + q
            iy, ix = np.clip(int(cy), q, m.shape[0] - q - 1), np.clip(int(cx), q, m.shape[1] - q - 1)
            d = np.clip(rad - np.hypot(yy - (cy - iy), xx - (cx - ix)) + 0.5, 0, 1) * rng.uniform(0.6, 1)
            part = m[iy - q:iy + q + 1, ix - q:ix + q + 1]
            np.maximum(part, d, out=part)
        masks.append(m[q:-q, q:-q])
    return masks, px * rng.uniform(0.5, 1.8)


def box(a, r):
    if r < 1:
        return a
    for axis in (0, 1):
        n = a.shape[axis]
        c = np.concatenate([np.zeros_like(a.take([0], axis)), np.cumsum(a, axis, dtype=np.float64)], axis)
        lo, hi = np.maximum(np.arange(n) - r, 0), np.minimum(np.arange(n) + r + 1, n)
        size = (hi - lo).reshape(-1, 1) if axis == 0 else (hi - lo)
        a = ((c.take(hi, axis) - c.take(lo, axis)) / size).astype(np.float32)
    return a


def resize(a, h, w):
    """Area average, the same as shrink() in js/line-reader.js."""
    def along(a, n):
        m = a.shape[0]
        c = np.concatenate([np.zeros((1, a.shape[1])), np.cumsum(a, 0, dtype=np.float64)])
        e = np.linspace(0, m, n + 1)
        i = np.minimum(e.astype(int), m - 1)
        return np.diff(c[i] + (e - i)[:, None] * a[i], axis=0) * n / m
    return along(along(a, h).T, w).T.astype(np.float32)


def metal_ink(image, rng, size):
    """As the metal look in js/text-lines.js, where size is how many pixels high the camera picture would be."""
    gray = 60 * np.log(np.maximum(image, 0) + 10)
    r, long = int(round(size / 65)), int(round(size / 9))
    ink = cv2.morphologyEx(gray, cv2.MORPH_CLOSE, np.ones((2 * r + 1, 2 * r + 1), np.uint8)) - gray
    thick = cv2.dilate(ink, np.ones((5, 1), np.uint8))
    left = np.maximum(0, ink - cv2.morphologyEx(thick, cv2.MORPH_OPEN, np.ones((1, 2 * long + 1), np.uint8)))
    near = box(left, int(round(size / 10)))
    return 10 * left / (near + near.mean() * rng.uniform(0.6, 1.3) + 1e-6)


def metal(shape, rng, height):
    """Brushed metal with ribs and reflections."""
    h, w = shape
    yy, xx = np.mgrid[:h, :w].astype(np.float32)
    bend = height * rng.uniform(0, 0.15) * np.sin(xx / (height * rng.uniform(0.5, 1.5)) + rng.uniform(0, 6))
    bg = rng.uniform(70, 150) + rng.uniform(5, 45) * np.tanh(rng.uniform(1, 4) * np.sin(xx / (height * rng.uniform(0.25, 1)) + rng.uniform(0, 6))) * (yy + bend > rng.uniform(-1, 0.8) * h)
    for _ in range(rng.integers(0, 4)):  # bright bands along the line, with a soft or a hard edge
        d = (yy + bend - rng.uniform(0, h) - (xx - w / 2) * rng.normal(0, 0.03)) / (height * rng.uniform(0.05, 0.8))
        bg += rng.uniform(-30, 100) / (1 + np.abs(d) ** rng.uniform(2, 8))
    grain = rng.normal(0, 1, (h, w)).astype(np.float32)
    along, across = (cv2.blur(grain, (1, int(rng.integers(5, 25)))), cv2.blur(grain, (int(rng.integers(5, 25)), 1)))
    brushed = along if rng.random() < 0.7 else across
    return np.clip(bg * (1 + brushed / brushed.std() * rng.uniform(0, 0.09)), 15, 255).astype(np.float32)


SURFACES = []


def surface(shape, rng, height):
    """A part of a photo of a real surface."""
    if not SURFACES:
        SURFACES.extend(cv2.imread(os.path.join(sys.argv[4], f), 0) for f in sorted(os.listdir(sys.argv[4])))
    h, w = shape
    photo = SURFACES[rng.integers(len(SURFACES))]
    s = height / rng.uniform(45, 80)
    m = np.array([[s * rng.choice([-1, 1]), 0, 0], [rng.normal(0, 0.02) * s, s * rng.choice([-1, 1, 1, 1]), 0]])
    half = min(photo.shape[1] / 2, w / 2 / s)
    at = [rng.uniform(half, photo.shape[1] - half), photo.shape[0] * np.clip(rng.normal(0.38, 0.15), 0.1, 0.9)]
    m[:, 2] = np.array([w / 2, h / 2]) - m[:, :2] @ at
    bg = cv2.warpAffine(photo, m.astype(np.float32), (w, h), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT).astype(np.float32)
    return np.clip(bg * rng.uniform(0.6, 1.3) + rng.uniform(-10, 20), 5, 255)


def sample(rng):
    """One cleaned line as the app would cut it out, with its text."""
    text = some_text(rng)
    height = rng.uniform(22, 85)
    tin = rng.random() < (0.45 if len(sys.argv) > 4 else 0.3)
    masks, gap = draw(rng, text, height, 0.95 if tin else 0.75)
    sides = rng.uniform(0, 3, 2) * height * (tin and rng.random() < 0.5)
    width = int(sum(m.shape[1] + gap for m in masks) + height * 1.5 + sides.sum())
    margin = int(height * 1.1)
    full = np.zeros((int(height * 1.4) + 2 * margin, width), np.float32)
    def put(masks, gap, x, y):
        for m in masks:
            part = full[max(0, y):y + m.shape[0], int(x):int(x) + m.shape[1]]
            if part.size:
                np.maximum(part, m[max(0, -y):][:part.shape[0], :part.shape[1]], out=part)
            x += m.shape[1] + gap
    put(masks, gap, height * rng.uniform(0.3, 1) + sides[0], margin)
    for side in (-1, 1):  # lines above and below
        if rng.random() < 0.35:
            more, g2 = draw(rng, some_text(rng), height)
            put(more, g2, 0, int(margin + side * height * rng.uniform(1.13, 1.5)))
    # Slanted characters and an uneven baseline.
    slant = rng.choice([0, 1]) * rng.normal(0, 0.16)
    wave = rng.choice([0, 0, 1]) * height * 0.06 * np.sin(np.arange(width) / width * rng.uniform(1, 6) + rng.uniform(0, 6)) + np.linspace(-1, 1, width) * rng.normal(0, 0.03) * height
    mid = margin + height / 2
    for y in range(full.shape[0]):
        full[y] = np.roll(full[y], int(round(slant * (mid - y))))
    idx = np.clip(np.arange(full.shape[0])[:, None] + np.round(wave).astype(int)[None], 0, full.shape[0] - 1)
    full = np.take_along_axis(full, idx, 0)
    full = box(full, int(round(height * rng.choice([0, 0.015, 0.03]))))

    # Background: shadows, stripes, hard edges, arcs and grain, as on cans and bags.
    h, w = full.shape
    yy, xx = np.mgrid[:h, :w].astype(np.float32)
    bg = np.full((h, w), rng.uniform(90, 210), np.float32) + rng.normal(0, 25) * (xx / w - 0.5) + rng.normal(0, 15) * (yy / h - 0.5)
    contrast = rng.uniform(25, 120)
    if rng.random() < 0.3:
        bg += rng.uniform(5, 45) * np.tanh(3 * np.sin(xx / (height * rng.uniform(0.3, 1.5)) + rng.uniform(0, 6)))
    for _ in range(rng.choice([0, 0, 1, 2])):
        a = rng.uniform(-0.3, 0.3) if rng.random() < 0.5 else rng.uniform(1.2, 1.9)
        d = (yy - rng.uniform(0, h)) * np.cos(a) - (xx - rng.uniform(0, w)) * np.sin(a)
        bg += rng.normal(0, 35) / (1 + np.exp(-np.clip(d / rng.uniform(1, 6), -30, 30))) if rng.random() < 0.6 else \
            rng.normal(0, 30) * (np.abs(d) < height * rng.uniform(0.02, 0.3))
    grain = rng.normal(0, 1, (h, w)).astype(np.float32)
    bg += rng.uniform(0, 0.22) * contrast * box(grain, 1) * 3 if rng.random() < 0.7 else rng.uniform(0, 0.15) * contrast * np.repeat(grain[:1], h, 0)
    fade = 1 - rng.uniform(0, 0.6) * (0.5 + 0.5 * np.sin(xx / w * rng.uniform(1, 8) + rng.uniform(0, 6)))
    image = np.clip(bg - contrast * fade * full, 0, 255)
    if tin:
        real = len(sys.argv) > 4 and rng.random() < 0.65
        bg = (surface if real else metal)((h, w), rng, height)
        image = bg * (1 - rng.uniform(0.2, 0.55) * fade * full)

    image = box(image, 1)
    if rng.random() < (0.85 if tin else 0.1):
        ink = metal_ink(image, rng, rng.uniform(380, 460))
    elif rng.random() < 0.6:
        r = int(np.clip(height * rng.uniform(0.1, 0.3), 5, 16))
        ink = cv2.morphologyEx(image, cv2.MORPH_CLOSE, np.ones((2 * r + 1, 2 * r + 1), np.uint8)) - image
    else:
        ink = box(image, int(height * rng.uniform(1, 2))) - image

    top = int(round(margin + height * rng.uniform(-0.22 if tin else -0.1, 0.07)))
    bottom = int(round(margin + height * rng.uniform(0.93, 1.25 if tin else 1.1)))
    ink = ink[top:bottom]
    v = clean(ink)
    label = [INDEX.get(c, INDEX['#']) for c in ' '.join(text.split())]
    return v, label


def clean(ink):
    r = int(np.floor(ink.shape[0] * 0.04 + 0.5))
    soft = box(box(ink, r), r)
    strong = np.sort(soft, None)[int(soft.size * 0.95)]
    v = np.clip((soft / max(strong, 1e-6) - 0.1) / 0.5, 0, 1)
    return resize(v, H, max(8, int(np.floor(ink.shape[1] * H / ink.shape[0] + 0.5))))


def samples(job):
    seed, count = job
    rng = np.random.default_rng(seed)
    out = []
    while len(out) < count:
        v, label = sample(rng)
        if v.shape[1] <= MAXW and len(label) <= 30:
            out.append((np.round(v * 255).astype(np.uint8), label))
    return out


def real_samples(job):
    """Lines cut out of real photos, each in several variants of light, sharpness, size and angle."""
    folder, names, count, seed = job
    rng = np.random.default_rng(seed)
    notes = json.load(open(os.path.join(folder, 'annotations.json')))
    out = []
    for name in names:
        photo = None
        for a in notes[name]['ann']:
            text = ' '.join((a.get('transcription') or '').upper().split())
            x0, y0, x1, y1 = a['bbox']
            w, h = x1 - x0, y1 - y0
            if not text or len(text) > 30 or h < 8 or w < 1.8 * h or w > 18 * h:
                continue
            if photo is None:
                photo = cv2.imread(os.path.join(folder, 'images', name))[:, :, ::-1]
                if photo.shape[:2] != (notes[name]['height'], notes[name]['width']):
                    break
                photo = (photo @ np.array([0.3, 0.59, 0.11])).astype(np.float32)
            label = [INDEX.get(c, INDEX['#']) for c in text]
            # Around the box there is mostly background, so the text is what differs the most from that.
            pad = max(2, int(h * 0.3))
            wide_part = photo[max(0, y0 - pad):y1 + pad, max(0, x0 - pad):x1 + pad]
            inner = photo[max(0, y0):y1, max(0, x0):x1]
            around = (wide_part.sum() - inner.sum()) / max(1, wide_part.size - inner.size)
            cut_at, _ = cv2.threshold(inner.clip(0, 255).astype(np.uint8), 0, 255, cv2.THRESH_OTSU)
            low, high = inner[inner <= cut_at], inner[inner > cut_at]
            if not len(low) or not len(high):
                continue
            dark = around - low.mean() > high.mean() - around
            for _ in range(count):
                height = rng.uniform(24, 85)
                s = height / h
                margin = height * 1.1
                size = int(w * s + 2 * margin), int(height + 2 * margin)
                angle = rng.normal(0, 0.012)
                shear = rng.choice([0, 1]) * rng.normal(0, 0.1)
                sx = s * rng.uniform(0.85, 1.18)
                m = np.array([[sx, shear * s, 0], [angle * s, s, 0]])
                m[:, 2] = np.array(size) / 2 - m[:, :2] @ [(x0 + x1) / 2, (y0 + y1) / 2]
                image = cv2.warpAffine(photo, m.astype(np.float32), size, flags=cv2.INTER_AREA if s < 0.6 else cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
                image = box(image, int(rng.choice([0, 0, 0, 1, round(height * 0.03)])))
                image = image * rng.uniform(0.45, 1.15) + rng.uniform(-10, 30)
                xx = np.arange(size[0]) / size[0]
                image = image * (1 + rng.normal(0, 0.15) * np.sin(xx * rng.uniform(1, 9) + rng.uniform(0, 6)))
                image = np.clip(image + box(rng.normal(0, rng.uniform(0, 7), image.shape).astype(np.float32), 1) * 2, 0, 255).astype(np.float32)
                image = box(image, 1)
                g = image if dark else -image
                if dark and rng.random() < 0.25:
                    ink = metal_ink(image, rng, rng.uniform(380, 460))
                elif rng.random() < 0.6:
                    r = int(np.clip(height * rng.uniform(0.1, 0.3), 5, 16))
                    ink = cv2.morphologyEx(g, cv2.MORPH_CLOSE, np.ones((2 * r + 1, 2 * r + 1), np.uint8)) - g
                else:
                    ink = box(g, int(height * rng.uniform(1, 2))) - g
                top, bottom = int(margin + height * rng.uniform(-0.1, 0.06)), int(margin + height * rng.uniform(0.94, 1.1))
                side = int(height * rng.uniform(0.1, 0.35))
                wide = (w * sx) / 2
                left, right = max(0, int(size[0] / 2 - wide - side)), int(size[0] / 2 + wide + side)
                v = clean(ink[top:bottom, left:right])
                if v.shape[1] <= MAXW:
                    out.append((np.round(v * 255).astype(np.uint8), label))
    return out


def load(path):
    text = open(path).read()
    if re.search("CHARS = '(.*)';", text)[1] != CHARS:
        return None
    return {n + s: v for n, scale, w, b in re.findall(r"(\w+): \[([^,]+), '([^']*)', '([^']*)'\]", text)
            for s, v in (('', np.frombuffer(base64.b64decode(w), np.int8).astype(np.float32) * float(scale)), ('b', np.frombuffer(base64.b64decode(b), '<f4')))}


def main():
    per_seed = int(sys.argv[1]) if len(sys.argv) > 1 else 400
    steps = int(sys.argv[2]) if len(sys.argv) > 2 else 9000
    start = time.time()
    with get_context('fork').Pool(os.cpu_count()) as pool:
        data = [s for part in pool.imap(samples, [(i, per_seed) for i in range(160 * 9, 160 * 10)]) for s in part]
        folder = sys.argv[3] if len(sys.argv) > 3 else None
        real = []
        if folder:
            names = sorted(json.load(open(os.path.join(folder, 'annotations.json'))))
            jobs = [(folder, names[i::40], 24, 5000 + i) for i in range(40)]
            real = [s for part in pool.imap(real_samples, jobs) for s in part]
            print(len(real), 'real lines', flush=True)
    print(len(data), 'lines', round(time.time() - start), 's', flush=True)

    import jax, jax.numpy as jnp, optax
    test, data = data[:1000], data[1000:] + real
    # Lines of about the same length go together.
    order = sorted(range(len(data)), key=lambda i: data[i][0].shape[1])
    batch = 32
    groups = [order[i:i + batch] for i in range(0, len(order) - batch + 1, batch)]

    def pack(items):
        w = int(np.ceil(max(v.shape[1] for v, _ in items) / 64) * 64)
        x, y = np.zeros((len(items), H, w, 1), np.float32), np.zeros((len(items), 30), np.int32)
        n, m = np.zeros((len(items), w // 2), np.float32), np.ones((len(items), 30), np.float32)
        for i, (v, label) in enumerate(items):
            x[i, :, :v.shape[1], 0] = v.astype(np.float32) / 255
            n[i, (v.shape[1] + 1) // 2:] = 1
            y[i, :len(label)] = label
            m[i, :len(label)] = 0
        return x, n, y, m

    def init(key):
        shapes = {'c1': (3, 3, 1, 12), 'c2': (3, 3, 12, 24), 'c3': (3, 3, 24, 48), 'd': (1, 4 * 48, 96), 'e1': (5, 96, 96), 'e2': (5, 96, 96), 'o': (1, 96, len(CHARS) + 1)}
        p = {}
        for k, s in shapes.items():
            key, sub = jax.random.split(key)
            p[k] = jax.random.normal(sub, s) * (2 / np.prod(s[:-1])) ** 0.5 * (0.5 if k in ('e1', 'e2', 'o') else 1)
            p[k + 'b'] = jnp.zeros(s[-1])
        return p

    def net(p, x, key=None):
        def conv2(x, k, stride):
            return jax.nn.relu(jax.lax.conv_general_dilated(x, p[k], stride, ((1, 1), (1, 1)), dimension_numbers=('NHWC', 'HWIO', 'NHWC')) + p[k + 'b'])
        def conv1(x, k, d=1):
            r = (p[k].shape[0] // 2) * d
            return jax.lax.conv_general_dilated(x, p[k], (1,), ((r, r),), rhs_dilation=(d,), dimension_numbers=('NWC', 'WIO', 'NWC')) + p[k + 'b']
        x = conv2(conv2(conv2(x, 'c1', (2, 1)), 'c2', (2, 2)), 'c3', (2, 1))
        x = jnp.transpose(x, (0, 2, 1, 3)).reshape(x.shape[0], x.shape[2], -1)
        x = jax.nn.relu(conv1(x, 'd'))
        if key is not None:
            x = x * jax.random.bernoulli(key, 0.9, x.shape) / 0.9
        x = x + jax.nn.relu(conv1(x, 'e1'))
        x = x + jax.nn.relu(conv1(x, 'e2', 2))
        return conv1(x, 'o')

    opt = optax.chain(optax.clip_by_global_norm(1.0), optax.adamw(optax.cosine_onecycle_schedule(steps, 2.5e-3, 0.1), weight_decay=1e-4))
    loss = lambda p, x, n, y, m, key: (optax.ctc_loss(net(p, x, key), n, y, m) / (1 - m).sum(1)).mean()

    @jax.jit
    def update(p, state, x, n, y, m, key):
        value, g = jax.value_and_grad(loss)(p, x, n, y, m, key)
        u, state = opt.update(g, state, p)
        return optax.apply_updates(p, u), state, value
    predict = jax.jit(lambda p, x: jax.nn.softmax(net(p, x)))

    def evaluate(p):
        right = digits = wrong = 0
        for i in range(0, len(test), 50):
            x, n, y, m = pack(test[i:i + 50])
            q = np.array(predict(p, x))
            for j, (_, label) in enumerate(test[i:i + 50]):
                best = q[j][:int((1 - n[j]).sum())]
                out, last, sure = [], 0, 1
                for row in best:
                    k = int(row.argmax())
                    if k and k != last:
                        out.append(k)
                    if k:
                        sure = min(sure, max(row[k], 0.9 if k == last else 0))
                    last = k
                right += out == label
                digits += sure >= 0.9
                wrong += sure >= 0.9 and out != label
        return f'lines right {right / len(test):.3f}, sure {digits / len(test):.3f}, sure but wrong {wrong / max(1, digits):.4f}'

    key = jax.random.PRNGKey(0)
    p = init(key)
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'js', 'line-model.js')
    old = load(path) if os.path.exists(path) else None
    if old:
        p = {k: jnp.array(old[k]).reshape(v.shape) for k, v in p.items()}
        print('goes on from the saved model', evaluate(p), flush=True)
    state = opt.init(p)
    rng = np.random.default_rng(0)
    for step in range(steps):
        key, sub = jax.random.split(key)
        p, state, value = update(p, state, *pack([data[i] for i in groups[rng.integers(len(groups))]]), sub)
        if step % 500 == 499:
            print(step + 1, 'loss %.3f' % value, evaluate(p), round(time.time() - start), 's', flush=True)
        if step % 2000 == 1999 or step == steps - 1:
            save(p)


def save(p):
    rows = []
    for k in ('c1', 'c2', 'c3', 'd', 'e1', 'e2', 'o'):
        a, b = np.asarray(p[k]), np.asarray(p[k + 'b'], '<f4')
        s = np.abs(a).max() / 127
        rows.append("  %s: [%.8g, '%s', '%s']," % (k, s, base64.b64encode(np.round(a / s).astype(np.int8).tobytes()).decode(), base64.b64encode(b.tobytes()).decode()))
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'js', 'line-model.js'), 'w') as f:
        f.write("// Made by tools/train_reader.py. Each layer: [scale, int8 weights, float32 biases], in base64.\n"
                f"export const CHARS = '{CHARS}';\nexport const LAYERS = {{\n" + '\n'.join(rows) + '\n};\n')


if __name__ == '__main__':
    main()
