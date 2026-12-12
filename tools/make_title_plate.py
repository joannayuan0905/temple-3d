#!/usr/bin/env python3
"""Generate a dry-brush (kasure) calligraphy master plate: jet-black ink on pure #FFFFFF.
Rendered from a Traditional-Chinese capable kai font, then roughened + line-integral-convolved
bristle streaks along local stroke direction so the result reads as hand-brushed.
Output feeds MengTo ink-brush-heading/scripts/extract_ink_alpha.py.
usage: python3 make_title_plate.py font.ttf out.png
"""
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont

rng = np.random.default_rng(7)

def blur(a, r):
    r = int(r)
    if r < 1:
        return a
    out = a
    for _ in range(3):
        for ax in (0, 1):
            pad = np.pad(out, [(r + 1, r)] if False else [(r + 1, r) if i == ax else (0, 0) for i in range(2)], mode='edge')
            c = np.cumsum(pad, axis=ax)
            if ax == 0:
                out = (c[2 * r + 1:] - c[:-2 * r - 1]) / (2 * r + 1)
            else:
                out = (c[:, 2 * r + 1:] - c[:, :-2 * r - 1]) / (2 * r + 1)
    return out

def noise(h, w, scale):
    sh, sw = max(2, h // scale), max(2, w // scale)
    small = rng.random((sh, sw)).astype(np.float32)
    im = Image.fromarray((small * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC)
    return np.asarray(im, dtype=np.float32) / 255.0

def fbm(h, w, base):
    n = np.zeros((h, w), np.float32); amp = 0.5; tot = 0
    for o in range(4):
        n += noise(h, w, max(2, base >> o)) * amp; tot += amp; amp *= 0.5
    return n / tot

def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)

def main():
    font_path, out = sys.argv[1], sys.argv[2]
    W, H = 2600, 1500
    img = Image.new('L', (W, H), 0)
    d = ImageDraw.Draw(img)
    f1 = ImageFont.truetype(font_path, 640)
    f2 = ImageFont.truetype(font_path, 330)
    # line 1: 靜檐 (slight per-glyph rotation/offset for hand-set rhythm)
    def glyph(ch, font, x, y, rot, scale=1.0):
        g = Image.new('L', (int(font.size * 1.6), int(font.size * 1.6)), 0)
        ImageDraw.Draw(g).text((font.size * 0.3, font.size * 0.2), ch, font=font, fill=255)
        g = g.rotate(rot, resample=Image.BICUBIC)
        if scale != 1.0:
            g = g.resize((int(g.width * scale), int(g.height * scale)), Image.BICUBIC)
        img.paste(255, (int(x), int(y)), g)
    glyph('靜', f1, 40, 20, 2.2)
    glyph('檐', f1, 640, 60, -1.6, 0.97)
    x = 120
    for i, ch in enumerate('歸心之所'):
        glyph(ch, f2, x, 830 + (i % 2) * 18, (-1.5, 1.2, -0.6, 1.8)[i], (1.0, 0.94, 0.9, 0.98)[i])
        x += 305
    m = np.asarray(img, dtype=np.float32) / 255.0

    # Wet-edge organic silhouette: blur + fbm-perturbed threshold
    b = blur(m, 5)
    n = fbm(H, W, 64)
    m2 = smooth(0.47, 0.53, b + (n - 0.5) * 0.26 + (noise(H, W, 3) - 0.5) * 0.10)

    # Stroke orientation via structure tensor of a softer field
    s = blur(m, 9)
    gy, gx = np.gradient(s)
    jxx = blur(gx * gx, 14); jyy = blur(gy * gy, 14); jxy = blur(gx * gy, 14)
    theta = 0.5 * np.arctan2(2 * jxy, jxx - jyy)  # normal direction
    dx = -np.sin(theta); dy = np.cos(theta)      # stroke direction (perpendicular)

    # Line Integral Convolution of hair noise along the stroke direction -> bristle streaks
    hair = (rng.random((H, W)) > 0.5).astype(np.float32)
    
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    acc = np.zeros((H, W), np.float32)
    steps = 26
    for sgn in (1, -1):
        px, py = xx.copy(), yy.copy()
        for _ in range(steps):
            ix = np.clip(px.astype(np.int32), 0, W - 1); iy = np.clip(py.astype(np.int32), 0, H - 1)
            acc += hair[iy, ix]
            px += sgn * dx[iy, ix] * 2.2; py += sgn * dy[iy, ix] * 2.2
    streak = acc / (2 * steps)
    streak = (streak - streak.mean()) / (streak.std() + 1e-5)

    # Dryness: patchy low-frequency field, stronger toward thin edges of strokes
    depth = blur(m2, 10)
    dry_field = smooth(0.44, 0.64, fbm(H, W, 200))
    edge = 1.0 - smooth(0.55, 0.95, depth)
    dry = np.clip(dry_field * (0.45 + 1.0 * edge), 0, 1) * 0.85
    thr = 1.6 - 1.9 * dry  # drier -> more of the noise tail becomes white bristle gaps
    gap = smooth(thr - 0.25, thr + 0.25, streak)
    ink = m2 * (1.0 - gap * np.clip(dry * 1.6, 0, 1))
    # subtle ink density variation (no full-ink everywhere)
    ink *= 0.9 + 0.1 * fbm(H, W, 90)
    ink = np.clip(ink, 0, 1)
    plate = (255 * (1.0 - ink)).astype(np.uint8)
    Image.fromarray(plate, 'L').convert('RGB').save(out)
    print('plate saved', out, W, H)

if __name__ == '__main__':
    main()
