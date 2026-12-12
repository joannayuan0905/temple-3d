#!/usr/bin/env python3
"""Brush-wipe reveal mask: opaque left third, ragged dry-bristle transition, transparent right.
Used as CSS mask-image and slid via mask-position for ink reveal of headings."""
import sys, numpy as np
from PIL import Image
rng = np.random.default_rng(3)
W, H = 1536, 256
y = np.arange(H)
low = np.interp(np.arange(H), np.linspace(0, H, 9), rng.normal(0, 26, 9))
hair = rng.normal(0, 1, H)
for _ in range(2): hair = np.convolve(hair, [0.25, 0.5, 0.25], 'same')
offset = low + hair * 22
x = np.arange(W)[None, :]
edge = W * 0.5 + offset[:, None]
t = np.clip((edge - x) / 150.0 + 0.5, 0, 1)
dry = rng.random((H, W)) < (1 - t) * 0.5
t = np.where(dry & (t > 0.05) & (t < 0.95), t * 0.35, t)
a = (t * t * (3 - 2 * t) * 255).astype(np.uint8)
img = Image.new('LA', (W, H)); img.putdata([(0, v) for v in a.flatten()])
img.save(sys.argv[1], optimize=True); print('mask', sys.argv[1])
