import * as THREE from 'three';

// Procedural CanvasTextures: stone, aged hinoki wood, lacquer, roof tiles, lattice, bronze.
// Everything is drawn with 2D canvas primitives + scaled noise layers (fast startup, zero downloads).

let seed = 1337;
export function rand() {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d')!;
  return { c, ctx };
}

/** Low-frequency blotch layer: tiny random canvas scaled up with smoothing. */
function blotch(ctx: CanvasRenderingContext2D, w: number, h: number, cells: number, alpha: number, dark = '#000', light = '#fff') {
  const { c: n, ctx: nx } = canvas(cells, cells);
  for (let y = 0; y < cells; y++) for (let x = 0; x < cells; x++) {
    nx.fillStyle = rand() > 0.5 ? dark : light;
    nx.globalAlpha = rand();
    nx.fillRect(x, y, 1, 1);
  }
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(n, 0, 0, w, h);
  ctx.restore();
}

function speckle(ctx: CanvasRenderingContext2D, w: number, h: number, amt: number) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rand() - 0.5) * amt;
    d[i] += n; d[i + 1] += n; d[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
}

function toTex(c: HTMLCanvasElement, color = true, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** Derive a grayscale bump/roughness map from a color canvas with contrast/bias. */
function deriveGray(src: HTMLCanvasElement, contrast: number, bias: number) {
  const { c, ctx } = canvas(src.width, src.height);
  ctx.drawImage(src, 0, 0);
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    let l = (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) / 255;
    l = Math.min(1, Math.max(0, (l - 0.5) * contrast + 0.5 + bias));
    d[i] = d[i + 1] = d[i + 2] = l * 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

export interface TexSet { map: THREE.Texture; bump: THREE.Texture; rough?: THREE.Texture }

/** Pale warm limestone / bluestone slabs in running bond (4m x 4m per repeat). */
export function stoneTiles(size = 1024): TexSet {
  const { c, ctx } = canvas(size, size);
  const { c: b, ctx: bx } = canvas(size, size);
  const px = size / 4; // px per meter
  ctx.fillStyle = '#6d6a63'; ctx.fillRect(0, 0, size, size);
  bx.fillStyle = '#000'; bx.fillRect(0, 0, size, size);
  const rowH = 0.5 * px;
  for (let r = 0; r < 8; r++) {
    const off = (r % 2) * 0.5 * px + (rand() - 0.5) * 6;
    for (let s = -1; s < 5; s++) {
      const len = 1.0 * px;
      const x = s * len + off;
      const y = r * rowH;
      const g = 3;
      const tone = 0.9 + rand() * 0.14;
      const warm = rand() * 10;
      ctx.fillStyle = `rgb(${(176 + warm) * tone | 0},${(171 + warm * 0.6) * tone | 0},${161 * tone | 0})`;
      ctx.fillRect(x + g, y + g, len - g * 2, rowH - g * 2);
      const v = 200 + rand() * 40 | 0;
      bx.fillStyle = `rgb(${v},${v},${v})`;
      bx.fillRect(x + g, y + g, len - g * 2, rowH - g * 2);
      // worn soft edge
      ctx.strokeStyle = 'rgba(60,55,48,0.18)'; ctx.lineWidth = 3;
      ctx.strokeRect(x + g + 1, y + g + 1, len - g * 2 - 2, rowH - g * 2 - 2);
    }
  }
  blotch(ctx, size, size, 24, 0.10, '#3a352d', '#e8e2d4');
  blotch(ctx, size, size, 96, 0.06, '#2a2620', '#ffffff');
  speckle(ctx, size, size, 26);
  blotch(bx, size, size, 128, 0.12);
  speckle(bx, size, size, 30);
  return { map: toTex(c), bump: toTex(b, false), rough: toTex(deriveGray(c, -1.2, 0.35), false) };
}

/** Aged dark hinoki wood with vertical grain. */
export function woodGrain(base = '#3d2b1f', size = 512): TexSet {
  const { c, ctx } = canvas(size, size);
  ctx.fillStyle = base; ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 220; i++) {
    const x0 = rand() * size;
    const w = 0.5 + rand() * 2.2;
    const a = 0.05 + rand() * 0.16;
    ctx.strokeStyle = rand() > 0.5 ? `rgba(15,8,4,${a})` : `rgba(150,110,80,${a * 0.6})`;
    ctx.lineWidth = w;
    ctx.beginPath();
    const amp = 2 + rand() * 6, freq = 0.004 + rand() * 0.01, ph = rand() * 6;
    for (let y = 0; y <= size; y += 8) ctx.lineTo(x0 + Math.sin(y * freq + ph) * amp, y);
    ctx.stroke();
  }
  blotch(ctx, size, size, 16, 0.12, '#120a05', '#7a5a40');
  speckle(ctx, size, size, 10);
  return { map: toTex(c), bump: toTex(deriveGray(c, 2.2, 0), false) };
}

/** Deep vermilion lacquer with gentle wear streaks (not neon). */
export function lacquer(size = 256): TexSet {
  const { c, ctx } = canvas(size, size * 2);
  ctx.fillStyle = '#8c3b2b'; ctx.fillRect(0, 0, size, size * 2);
  for (let i = 0; i < 70; i++) {
    const x = rand() * size;
    ctx.fillStyle = rand() > 0.5 ? `rgba(60,18,12,${0.04 + rand() * 0.08})` : `rgba(170,90,70,${0.03 + rand() * 0.06})`;
    ctx.fillRect(x, 0, 1 + rand() * 4, size * 2);
  }
  blotch(ctx, size, size * 2, 12, 0.14, '#3a120c', '#b0604a');
  speckle(ctx, size, size * 2, 8);
  return { map: toTex(c), bump: toTex(deriveGray(c, 2.0, 0), false) };
}

/** Dark glazed barrel-tile courses: channels along the slope (2m x 2m per repeat). */
export function roofTiles(size = 512): TexSet {
  const { c, ctx } = canvas(size, size);
  const { c: b, ctx: bx } = canvas(size, size);
  const cols = 8;
  const cw = size / cols;
  for (let i = 0; i < cols; i++) {
    const x = i * cw;
    const g = ctx.createLinearGradient(x, 0, x + cw, 0);
    g.addColorStop(0.0, '#151211');
    g.addColorStop(0.18, '#2c2725');
    g.addColorStop(0.45, '#4a4340');
    g.addColorStop(0.62, '#3a3431');
    g.addColorStop(0.85, '#221e1c');
    g.addColorStop(1.0, '#141110');
    ctx.fillStyle = g; ctx.fillRect(x, 0, cw, size);
    const gb = bx.createLinearGradient(x, 0, x + cw, 0);
    gb.addColorStop(0, '#000'); gb.addColorStop(0.45, '#fff'); gb.addColorStop(1, '#000');
    bx.fillStyle = gb; bx.fillRect(x, 0, cw, size);
  }
  const rows = 6;
  for (let r = 0; r < rows; r++) {
    const y = r * size / rows;
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(0, y, size, 3);
    ctx.fillStyle = 'rgba(255,240,220,0.05)'; ctx.fillRect(0, y + 3, size, 2);
    bx.fillStyle = 'rgba(0,0,0,0.6)'; bx.fillRect(0, y, size, 3);
  }
  blotch(ctx, size, size, 10, 0.14, '#000', '#6b5f55');
  speckle(ctx, size, size, 12);
  return { map: toTex(c), bump: toTex(b, false) };
}

/** Lattice door panel (木格門): wood frame + square lattice, warm paper behind; returns emissive mask too. */
export function latticeDoor(size = 512) {
  const { c, ctx } = canvas(size, size * 2);
  const { c: e, ctx: ex } = canvas(size, size * 2);
  const W = size, H = size * 2;
  ctx.fillStyle = '#3a271b'; ctx.fillRect(0, 0, W, H);
  ex.fillStyle = '#000'; ex.fillRect(0, 0, W, H);
  const fr = 34;
  const lx0 = fr, lx1 = W - fr, ly0 = fr, ly1 = H * 0.6;
  ctx.fillStyle = '#d8b884'; ctx.fillRect(lx0, ly0, lx1 - lx0, ly1 - ly0);
  ex.fillStyle = '#fff'; ex.fillRect(lx0, ly0, lx1 - lx0, ly1 - ly0);
  // lattice bars: square grid with inset double lines
  ctx.fillStyle = '#3a271b'; ex.fillStyle = '#000';
  const n = 7, m = 12;
  for (let i = 0; i <= n; i++) {
    const x = lx0 + (i / n) * (lx1 - lx0) - 5;
    ctx.fillRect(x, ly0, 10, ly1 - ly0); ex.fillRect(x, ly0, 10, ly1 - ly0);
  }
  for (let j = 0; j <= m; j++) {
    const y = ly0 + (j / m) * (ly1 - ly0) - 5;
    ctx.fillRect(lx0, y, lx1 - lx0, 10); ex.fillRect(lx0, y, lx1 - lx0, 10);
  }
  // central medallion frame
  const cx = W / 2, cy = (ly0 + ly1) / 2;
  ctx.strokeStyle = '#3a271b'; ex.strokeStyle = '#000'; ctx.lineWidth = ex.lineWidth = 12;
  ctx.strokeRect(cx - 70, cy - 90, 140, 180); ex.strokeRect(cx - 70, cy - 90, 140, 180);
  // lower solid panel with carved recess
  ctx.fillStyle = '#2f1f15'; ctx.fillRect(fr, ly1 + 24, W - fr * 2, H - ly1 - 24 - fr);
  ctx.strokeStyle = 'rgba(140,100,60,0.35)'; ctx.lineWidth = 3;
  ctx.strokeRect(fr + 24, ly1 + 48, W - fr * 2 - 48, H - ly1 - 96 - fr);
  ctx.strokeRect(fr + 40, ly1 + 64, W - fr * 2 - 80, H - ly1 - 128 - fr);
  // light grain over all wood
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = `rgba(10,5,2,${rand() * 0.08})`;
    ctx.fillRect(rand() * W, 0, 1 + rand() * 2, H);
  }
  speckle(ctx, W, H, 8);
  const map = toTex(c, true, false);
  const emis = toTex(e, true, false);
  return { map, emis };
}

/** Bronze with soft patina (verdigris) mottling. */
export function bronze(size = 256): TexSet {
  const { c, ctx } = canvas(size, size);
  ctx.fillStyle = '#7d6446'; ctx.fillRect(0, 0, size, size);
  blotch(ctx, size, size, 12, 0.35, '#3e2f1e', '#9a7c54');
  blotch(ctx, size, size, 40, 0.18, '#3d5a4a', '#5a4630');
  speckle(ctx, size, size, 18);
  return { map: toTex(c), bump: toTex(deriveGray(c, 2.0, 0), false), rough: toTex(deriveGray(c, -1.5, 0.1), false) };
}

/** Rough grey-brown masonry blocks for walls/plinths (2m x 2m per repeat). */
export function masonry(size = 512): TexSet {
  const { c, ctx } = canvas(size, size);
  const { c: b, ctx: bx } = canvas(size, size);
  ctx.fillStyle = '#4a433c'; ctx.fillRect(0, 0, size, size);
  bx.fillStyle = '#000'; bx.fillRect(0, 0, size, size);
  const rows = 6, rh = size / rows;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * rh;
    for (let s = -1; s < 5; s++) {
      const x = s * rh * 2 + off, y = r * rh;
      const t = 0.85 + rand() * 0.2;
      ctx.fillStyle = `rgb(${120 * t | 0},${110 * t | 0},${100 * t | 0})`;
      ctx.fillRect(x + 2, y + 2, rh * 2 - 4, rh - 4);
      const v = 190 + rand() * 50 | 0;
      bx.fillStyle = `rgb(${v},${v},${v})`; bx.fillRect(x + 2, y + 2, rh * 2 - 4, rh - 4);
    }
  }
  blotch(ctx, size, size, 20, 0.14, '#1d1a16', '#a09484');
  speckle(ctx, size, size, 22);
  speckle(bx, size, size, 40);
  return { map: toTex(c), bump: toTex(b, false) };
}

/** Plaque (匾額) with gilt characters on dark wood. */
export function plaque(text: string, w = 1024, h = 320) {
  const { c, ctx } = canvas(w, h);
  ctx.fillStyle = '#21160f'; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 14; ctx.strokeRect(18, 18, w - 36, h - 36);
  ctx.strokeStyle = 'rgba(138,106,58,0.5)'; ctx.lineWidth = 3; ctx.strokeRect(44, 44, w - 88, h - 88);
  ctx.fillStyle = '#c9a463';
  ctx.font = `${h * 0.56}px "LXGW WenKai TC", "Noto Serif TC", "Noto Serif CJK TC", serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const chars = [...text];
  const step = (w - 200) / chars.length;
  chars.forEach((ch, i) => ctx.fillText(ch, 100 + step * (i + 0.5), h * 0.53));
  speckle(ctx, w, h, 10);
  return toTex(c, true, false);
}

/** Exterior ground: dark compacted earth + gravel. */
export function earth(size = 512): TexSet {
  const { c, ctx } = canvas(size, size);
  ctx.fillStyle = '#7a7266'; ctx.fillRect(0, 0, size, size);
  blotch(ctx, size, size, 16, 0.22, '#4a443a', '#8f877a');
  blotch(ctx, size, size, 64, 0.14, '#4a443a', '#9a9284');
  speckle(ctx, size, size, 30);
  return { map: toTex(c), bump: toTex(deriveGray(c, 2, 0), false) };
}

/** Red lantern skin: vertical ribs + darker top/bottom falloff. */
export function lanternSkin(size = 256) {
  const { c, ctx } = canvas(size, size);
  const g = ctx.createLinearGradient(0, 0, 0, size);
  g.addColorStop(0, '#5a1a10'); g.addColorStop(0.25, '#b0402a'); g.addColorStop(0.5, '#c04a30');
  g.addColorStop(0.75, '#b0402a'); g.addColorStop(1, '#5a1a10');
  ctx.fillStyle = g; ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 16; i++) {
    ctx.fillStyle = 'rgba(40,8,4,0.35)';
    ctx.fillRect(i * size / 16, 0, 2, size);
  }
  speckle(ctx, size, size, 6);
  return toTex(c, true, true);
}

/** Illuminated silk shrine curtain (神帳): soft warm glow from below, vertical folds. */
export function silkGlow(w = 256, h = 320) {
  const { c, ctx } = canvas(w, h);
  const g = ctx.createRadialGradient(w / 2, h * 0.85, 10, w / 2, h * 0.7, h * 0.8);
  g.addColorStop(0, '#f2c27a'); g.addColorStop(0.45, '#9a5a2c'); g.addColorStop(1, '#1e120a');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  for (let x = 0; x < w; x += 6) {
    const a = 0.08 + 0.1 * Math.abs(Math.sin(x * 0.11));
    ctx.fillStyle = `rgba(20,10,4,${a})`; ctx.fillRect(x, 0, 3, h);
  }
  ctx.strokeStyle = 'rgba(200,160,90,0.5)'; ctx.lineWidth = 6; ctx.strokeRect(10, 10, w - 20, h - 20);
  speckle(ctx, w, h, 6);
  return toTex(c, true, false);
}
