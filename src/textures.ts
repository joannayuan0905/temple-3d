import * as THREE from 'three';
import { canvasTex, heightToNormal } from './pbr';
import { KAI } from './kai';

// Procedural CanvasTextures for the hand-crafted surfaces Poly Haven can't supply:
// lacquer, lattice doors, bronze, gilt carving, embroidery, beam painting, couplets, lanterns (匾額: scene/plaque.ts).
// Every set ships a colour map + a Sobel-derived normal map (+ roughness where it matters).

let seed = 1337;
export function rand() {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}

export const BRUSH_FONT = '"LXGW WenKai TC", "Noto Serif TC", "Noto Serif CJK TC", serif';

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  return { c, ctx };
}

/** Low-frequency blotch layer: tiny random canvas scaled up with smoothing. */
function blotch(ctx: CanvasRenderingContext2D, w: number, h: number, cells: number, alpha: number, dark = '#000', light = '#fff', cellsY = cells) {
  const { c: n, ctx: nx } = canvas(cells, cellsY);
  for (let y = 0; y < cellsY; y++) for (let x = 0; x < cells; x++) {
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

function blur(src: HTMLCanvasElement, px: number) {
  const { c, ctx } = canvas(src.width, src.height);
  ctx.filter = `blur(${px}px)`;
  ctx.drawImage(src, 0, 0);
  ctx.filter = 'none';
  return c;
}

/** Derive a grayscale roughness map from a color canvas with contrast/bias. */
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

export interface TexSet { map: THREE.Texture; normal: THREE.Texture; rough?: THREE.Texture; emis?: THREE.Texture }

/** Aged dark wood with vertical grain (used for bark & small turned pieces). */
export function woodGrain(base = '#3d2b1f', size = 512): TexSet {
  const { c, ctx } = canvas(size, size);
  ctx.fillStyle = base; ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 220; i++) {
    const x0 = rand() * size;
    const a = 0.05 + rand() * 0.16;
    ctx.strokeStyle = rand() > 0.5 ? `rgba(15,8,4,${a})` : `rgba(150,110,80,${a * 0.6})`;
    ctx.lineWidth = 0.5 + rand() * 2.2;
    ctx.beginPath();
    const amp = 2 + rand() * 6, freq = 0.004 + rand() * 0.01, ph = rand() * 6;
    for (let y = 0; y <= size; y += 8) ctx.lineTo(x0 + Math.sin(y * freq + ph) * amp, y);
    ctx.stroke();
  }
  blotch(ctx, size, size, 16, 0.12, '#120a05', '#7a5a40');
  speckle(ctx, size, size, 10);
  return { map: canvasTex(c, true), normal: canvasTex(heightToNormal(c, 3.0), false) };
}

/** Deep vermilion lacquer over cypress: brush streaks, fine crackle, edge wear (not neon). */
export function lacquer(size = 512): TexSet {
  const W = size, H = size * 2;
  const { c, ctx } = canvas(W, H);
  const { c: h, ctx: hx } = canvas(W, H);
  ctx.fillStyle = '#86382a'; ctx.fillRect(0, 0, W, H);
  hx.fillStyle = '#808080'; hx.fillRect(0, 0, W, H);
  for (let i = 0; i < 160; i++) {
    const x = rand() * W, w = 1 + rand() * 5;
    ctx.fillStyle = rand() > 0.5 ? `rgba(50,14,10,${0.03 + rand() * 0.07})` : `rgba(176,98,74,${0.03 + rand() * 0.05})`;
    ctx.fillRect(x, 0, w, H);
    hx.fillStyle = `rgba(${rand() > 0.5 ? 255 : 0},${0},${0},0.04)`;
    hx.fillRect(x, 0, w, H);
  }
  blotch(ctx, W, H, 10, 0.16, '#34100a', '#a85a44', 20);
  // crackle network (龜裂) — short jagged polylines, mostly vertical like aged lacquer on posts
  for (let i = 0; i < 420; i++) {
    let x = rand() * W, y = rand() * H;
    const len = 6 + rand() * 18;
    ctx.beginPath(); hx.beginPath(); ctx.moveTo(x, y); hx.moveTo(x, y);
    for (let k = 0; k < len; k++) {
      x += (rand() - 0.5) * 7; y += (rand() - 0.3) * 9;
      ctx.lineTo(x, y); hx.lineTo(x, y);
    }
    ctx.strokeStyle = `rgba(30,8,5,${0.12 + rand() * 0.18})`; ctx.lineWidth = 0.8;
    hx.strokeStyle = 'rgba(0,0,0,0.5)'; hx.lineWidth = 1.2;
    ctx.stroke(); hx.stroke();
  }
  // worn patches where the dark ground shows through
  for (let i = 0; i < 26; i++) {
    const x = rand() * W, y = rand() * H, r = 4 + rand() * 18;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(46,24,16,0.55)'); g.addColorStop(1, 'rgba(46,24,16,0)');
    ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    const gh = hx.createRadialGradient(x, y, 0, x, y, r);
    gh.addColorStop(0, 'rgba(0,0,0,0.35)'); gh.addColorStop(1, 'rgba(0,0,0,0)');
    hx.fillStyle = gh; hx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  speckle(ctx, W, H, 8);
  speckle(hx, W, H, 10);
  return {
    map: canvasTex(c, true),
    normal: canvasTex(heightToNormal(blur(h, 0.6), 1.6), false),
    rough: canvasTex(deriveGray(c, -1.4, 0.05), false),
  };
}

/** Lattice door panel (木格門): carved frame + 柺子紋-style lattice, paper behind; emissive mask too. */
export function latticeDoor(size = 512): TexSet {
  const W = size, H = size * 2;
  const s = size / 512;
  const { c, ctx } = canvas(W, H);
  const { c: e, ctx: ex } = canvas(W, H);
  const { c: h, ctx: hx } = canvas(W, H);
  ctx.fillStyle = '#3a271b'; ctx.fillRect(0, 0, W, H);
  ex.fillStyle = '#000'; ex.fillRect(0, 0, W, H);
  hx.fillStyle = '#b0b0b0'; hx.fillRect(0, 0, W, H);
  const fr = 34 * s;
  const lx0 = fr, lx1 = W - fr, ly0 = fr, ly1 = H * 0.6;
  ctx.fillStyle = '#d8b884'; ctx.fillRect(lx0, ly0, lx1 - lx0, ly1 - ly0);
  ex.fillStyle = '#fff'; ex.fillRect(lx0, ly0, lx1 - lx0, ly1 - ly0);
  hx.fillStyle = '#202020'; hx.fillRect(lx0, ly0, lx1 - lx0, ly1 - ly0);
  const bar = (x: number, y: number, w: number, hh: number) => {
    ctx.fillStyle = '#3a271b'; ctx.fillRect(x, y, w, hh);
    ex.fillStyle = '#000'; ex.fillRect(x, y, w, hh);
    hx.fillStyle = '#ffffff'; hx.fillRect(x, y, w, hh);
  };
  // 方格 lattice with an inner rectangular carved frame (身堵), no ornaments that read as faces
  const n = 6, m = 14, bw = 7 * s;
  for (let i = 0; i <= n; i++) bar(lx0 + (i / n) * (lx1 - lx0) - bw / 2, ly0, bw, ly1 - ly0);
  for (let j = 0; j <= m; j++) bar(lx0, ly0 + (j / m) * (ly1 - ly0) - bw / 2, lx1 - lx0, bw);
  const cx = W / 2, cy = (ly0 + ly1) / 2;
  const fw = (lx1 - lx0) * 0.56, fh = (ly1 - ly0) * 0.34;
  ctx.strokeStyle = '#3a271b'; ex.strokeStyle = '#000'; hx.strokeStyle = '#f4f4f4';
  ctx.lineWidth = ex.lineWidth = hx.lineWidth = 11 * s;
  for (const g of [ctx, ex, hx]) { g.beginPath(); g.roundRect(cx - fw / 2, cy - fh / 2, fw, fh, 14 * s); g.stroke(); }
  ctx.lineWidth = ex.lineWidth = hx.lineWidth = 5 * s;
  for (const g of [ctx, ex, hx]) { g.beginPath(); g.roundRect(cx - fw / 2 + 16 * s, cy - fh / 2 + 16 * s, fw - 32 * s, fh - 32 * s, 8 * s); g.stroke(); }
  // lower solid panel (裙板) with carved recess frames
  ctx.fillStyle = '#2f1f15'; ctx.fillRect(fr, ly1 + 24 * s, W - fr * 2, H - ly1 - 24 * s - fr);
  hx.fillStyle = '#909090'; hx.fillRect(fr, ly1 + 24 * s, W - fr * 2, H - ly1 - 24 * s - fr);
  for (const [k, v] of [[24, '#5a5a5a'], [40, '#c8c8c8']] as const) {
    ctx.strokeStyle = 'rgba(140,100,60,0.35)'; ctx.lineWidth = 3 * s;
    ctx.strokeRect(fr + k * s, ly1 + (24 + k) * s, W - fr * 2 - 2 * k * s, H - ly1 - (48 + 2 * k) * s - fr);
    hx.strokeStyle = v; hx.lineWidth = 6 * s;
    hx.strokeRect(fr + k * s, ly1 + (24 + k) * s, W - fr * 2 - 2 * k * s, H - ly1 - (48 + 2 * k) * s - fr);
  }
  // grain over wood
  for (let i = 0; i < 110; i++) {
    ctx.fillStyle = `rgba(10,5,2,${rand() * 0.08})`;
    ctx.fillRect(rand() * W, 0, (1 + rand() * 2) * Math.max(1, s), H);
  }
  blotch(ctx, W, H, 8, 0.1, '#140a05', '#6a4a30', 16);
  speckle(ctx, W, H, 8);
  speckle(hx, W, H, 8);
  return {
    map: canvasTex(c, true, false),
    emis: canvasTex(e, true, false),
    normal: canvasTex(heightToNormal(blur(h, 1.2 * s), 2.4, false), false, false),
  };
}

/** Cast bronze: warm brown metal, verdigris in mottled patches, casting pits. */
export function bronze(size = 512): TexSet {
  const { c, ctx } = canvas(size, size);
  const { c: h, ctx: hx } = canvas(size, size);
  ctx.fillStyle = '#4e3f2c'; ctx.fillRect(0, 0, size, size);
  hx.fillStyle = '#808080'; hx.fillRect(0, 0, size, size);
  blotch(ctx, size, size, 10, 0.45, '#261c12', '#7a6040');
  blotch(ctx, size, size, 36, 0.22, '#1e160e', '#6e5636');
  // verdigris (銅綠) blooms
  for (let i = 0; i < 90; i++) {
    const x = rand() * size, y = rand() * size, r = 6 + rand() * 34;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const a = 0.2 + rand() * 0.4;
    g.addColorStop(0, `rgba(78,112,92,${a})`); g.addColorStop(0.6, `rgba(70,100,84,${a * 0.5})`); g.addColorStop(1, 'rgba(70,100,84,0)');
    ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 500; i++) {
    const x = rand() * size, y = rand() * size, r = 0.4 + rand() * 0.9;
    hx.fillStyle = 'rgba(0,0,0,0.35)'; hx.beginPath(); hx.arc(x, y, r, 0, Math.PI * 2); hx.fill();
    ctx.fillStyle = 'rgba(40,30,20,0.12)'; ctx.beginPath(); ctx.arc(x, y, r * 0.8, 0, Math.PI * 2); ctx.fill();
  }
  blotch(hx, size, size, 24, 0.25);
  speckle(ctx, size, size, 12);
  return {
    map: canvasTex(c, true),
    normal: canvasTex(heightToNormal(blur(h, 0.8), 2.2), false),
    rough: canvasTex(deriveGray(c, -0.8, 0.2), false),
  };
}

/** Thunder-meander (雷紋) + cloud band in relief — height only, used as the censer belly band normal. */
export function reliefBand(w = 1024, hgt = 128): TexSet {
  const { c: h, ctx: hx } = canvas(w, hgt);
  const { c, ctx } = canvas(w, hgt);
  hx.fillStyle = '#404040'; hx.fillRect(0, 0, w, hgt);
  ctx.fillStyle = '#6e5639'; ctx.fillRect(0, 0, w, hgt);
  hx.strokeStyle = '#e8e8e8'; ctx.strokeStyle = '#a58758';
  hx.lineWidth = 5; ctx.lineWidth = 2;
  // border fillets
  for (const y of [8, hgt - 8]) {
    hx.beginPath(); hx.moveTo(0, y); hx.lineTo(w, y); hx.stroke();
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
  }
  // square spirals
  const cell = hgt - 28, n = Math.round(w / cell);
  const cw = w / n;
  for (let i = 0; i < n; i++) {
    const x0 = i * cw + 4, y0 = 16, s = cell - 6;
    const pts: [number, number][] = [];
    let l = x0, t = y0, r = x0 + s, b = y0 + s;
    const step = s / 7;
    for (let k = 0; k < 3; k++) {
      pts.push([l, b], [l, t], [r, t], [r, b - step], [l + step, b - step]);
      l += step; t += step; r -= step; b -= step * 2;
      if (r - l < step) break;
    }
    for (const g of [hx, ctx]) {
      g.beginPath();
      pts.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.stroke();
    }
  }
  speckle(hx, w, hgt, 14);
  blotch(ctx, w, hgt, 32, 0.25, '#3d5a4a', '#5a4630', 4);
  return { map: canvasTex(c, true), normal: canvasTex(heightToNormal(blur(h, 1.4), 3.0), false) };
}

/** Gilt woodcarving (金箔木雕): scrolling clouds & tendrils, gold on high relief, dark lacquer in recesses. */
export function giltCarving(size = 512): TexSet {
  const { c: h, ctx: hx } = canvas(size, size);
  hx.fillStyle = '#202020'; hx.fillRect(0, 0, size, size);
  const scroll = (x: number, y: number, r: number, turns: number, dir: number, width: number) => {
    hx.lineWidth = width; hx.lineCap = 'round';
    hx.strokeStyle = '#f0f0f0';
    hx.beginPath();
    const n = 40;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const a = dir * t * turns * Math.PI * 2;
      const rr = r * (1 - t * 0.85);
      const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
      if (i === 0) hx.moveTo(px, py); else hx.lineTo(px, py);
    }
    hx.stroke();
  };
  // draw with wraparound so the pattern tiles
  for (let i = 0; i < 46; i++) {
    const x = rand() * size, y = rand() * size, r = 14 + rand() * 30;
    const dir = rand() > 0.5 ? 1 : -1;
    for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
      scroll(x + ox, y + oy, r, 1.2 + rand() * 0.4, dir, 3 + r * 0.16);
    }
  }
  // leaf tendrils
  for (let i = 0; i < 60; i++) {
    const x = rand() * size, y = rand() * size, a = rand() * Math.PI * 2, l = 10 + rand() * 18;
    hx.fillStyle = '#d8d8d8';
    hx.beginPath(); hx.ellipse(x, y, l, l * 0.32, a, 0, Math.PI * 2); hx.fill();
  }
  const hb = blur(h, 2.2);
  // colour: gold on raised relief, red-brown lacquer showing in recesses
  const { c, ctx } = canvas(size, size);
  const hd = hb.getContext('2d')!.getImageData(0, 0, size, size).data;
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const lo = [92, 64, 34], hi = [150, 116, 64];
  for (let i = 0; i < size * size; i++) {
    const v = hd[i * 4] / 255;
    const t = Math.min(1, Math.max(0, (v - 0.12) / 0.45));
    for (let k = 0; k < 3; k++) d[i * 4 + k] = lo[k] + (hi[k] - lo[k]) * t;
    d[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  blotch(ctx, size, size, 12, 0.22, '#2a1a0e', '#8a6a3a');
  speckle(ctx, size, size, 14);
  return {
    map: canvasTex(c, true),
    normal: canvasTex(heightToNormal(hb, 3.0), false),
    rough: canvasTex(deriveGray(c, -0.7, 0.16), false),
  };
}

/** Embroidered altar skirt (桌裙): deep red silk, gold couched borders, cloud corners, four characters. */
export function tableSkirt(text = '合境平安', W = 1024, H = 384): TexSet {
  const { c, ctx } = canvas(W, H);
  const { c: h, ctx: hx } = canvas(W, H);
  const silk = ctx.createLinearGradient(0, 0, 0, H);
  silk.addColorStop(0, '#6a1c14'); silk.addColorStop(1, '#4e140f');
  ctx.fillStyle = silk; ctx.fillRect(0, 0, W, H);
  hx.fillStyle = '#606060'; hx.fillRect(0, 0, W, H);
  // satin weave sheen
  for (let y = 0; y < H; y += 2) { ctx.fillStyle = `rgba(255,200,170,${0.012 + rand() * 0.012})`; ctx.fillRect(0, y, W, 1); }
  const gold = '#b8924f', goldD = '#7c5c2c';
  const couched = (path: () => void, width: number) => {
    ctx.strokeStyle = goldD; ctx.lineWidth = width + 2; path(); ctx.stroke();
    ctx.strokeStyle = gold; ctx.lineWidth = width; path(); ctx.stroke();
    hx.strokeStyle = '#ffffff'; hx.lineWidth = width + 1; path(); hx.stroke();
  };
  // top valance band with scallops (桌楣)
  ctx.fillStyle = '#3e2418'; ctx.fillRect(0, 0, W, H * 0.2);
  hx.fillStyle = '#909090'; hx.fillRect(0, 0, W, H * 0.2);
  const sc = 16;
  for (let i = 0; i < sc; i++) {
    const x = (i + 0.5) * W / sc, y = H * 0.2;
    ctx.fillStyle = '#3e2418'; ctx.beginPath(); ctx.arc(x, y, W / sc / 2, 0, Math.PI); ctx.fill();
    hx.fillStyle = '#909090'; hx.beginPath(); hx.arc(x, y, W / sc / 2, 0, Math.PI); hx.fill();
    const p = () => { ctx.beginPath(); ctx.arc(x, y, W / sc / 2 - 4, 0, Math.PI); hx.beginPath(); hx.arc(x, y, W / sc / 2 - 4, 0, Math.PI); };
    ctx.strokeStyle = gold; ctx.lineWidth = 3; hx.strokeStyle = '#fff'; hx.lineWidth = 4; p(); ctx.stroke(); hx.stroke();
  }
  // band of small circles (pearls) along the valance
  for (let i = 0; i < 48; i++) {
    const x = (i + 0.5) * W / 48, y = H * 0.1;
    ctx.fillStyle = gold; ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill();
    hx.fillStyle = '#fff'; hx.beginPath(); hx.arc(x, y, 6, 0, Math.PI * 2); hx.fill();
  }
  // main field frame
  const fx0 = 30, fy0 = H * 0.32, fx1 = W - 30, fy1 = H - 26;
  couched(() => { ctx.beginPath(); ctx.rect(fx0, fy0, fx1 - fx0, fy1 - fy0); hx.beginPath(); hx.rect(fx0, fy0, fx1 - fx0, fy1 - fy0); }, 4);
  couched(() => { ctx.beginPath(); ctx.rect(fx0 + 12, fy0 + 12, fx1 - fx0 - 24, fy1 - fy0 - 24); hx.beginPath(); hx.rect(fx0 + 12, fy0 + 12, fx1 - fx0 - 24, fy1 - fy0 - 24); }, 2);
  // cloud scrolls in the field corners and between characters
  const cloud = (x: number, y: number, s: number, flip: number) => {
    couched(() => {
      for (const g of [ctx, hx]) {
        g.beginPath();
        g.arc(x, y, s, Math.PI * 0.2, Math.PI * 1.9);
        g.moveTo(x + flip * s * 1.2 + s * 0.7, y);
        g.arc(x + flip * s * 1.2, y, s * 0.7, 0, Math.PI * 1.7);
        g.moveTo(x - flip * s * 0.9 + s * 0.5, y + s * 0.8);
        g.arc(x - flip * s * 0.9, y + s * 0.8, s * 0.5, 0, Math.PI * 1.8);
      }
    }, 3);
  };
  const midY = (fy0 + fy1) / 2;
  cloud(fx0 + 70, fy0 + 52, 18, 1); cloud(fx1 - 70, fy0 + 52, 18, -1);
  cloud(fx0 + 70, fy1 - 60, 14, 1); cloud(fx1 - 70, fy1 - 60, 14, -1);
  // characters in roundels, read right → left as on a real 桌裙: 合境平安 appears 安 平 境 合 from left to right
  const chars = [...text].reverse();
  const span = (fx1 - fx0) * 0.62, x0 = W / 2 - span / 2;
  chars.forEach((ch, i) => {
    const x = x0 + span * (i + 0.5) / chars.length;
    const r = Math.min(54, (fy1 - fy0) * 0.36);
    couched(() => { ctx.beginPath(); ctx.arc(x, midY, r, 0, Math.PI * 2); hx.beginPath(); hx.arc(x, midY, r, 0, Math.PI * 2); }, 3);
    // 楷書 (TW-Kai) couched in gold thread: a dark outline under the fill, and a slightly bolder stroke in the height map
    ctx.font = `${r * 1.3}px ${KAI}`; hx.font = ctx.font;
    ctx.textAlign = hx.textAlign = 'center'; ctx.textBaseline = hx.textBaseline = 'middle';
    ctx.lineJoin = hx.lineJoin = 'round';
    ctx.strokeStyle = goldD; ctx.lineWidth = 3.5; ctx.strokeText(ch, x + 1.2, midY + 3.2);
    ctx.fillStyle = goldD; ctx.fillText(ch, x + 1.2, midY + 3.2);
    ctx.strokeStyle = gold; ctx.lineWidth = 1.6; ctx.strokeText(ch, x, midY + 2);
    ctx.fillStyle = gold; ctx.fillText(ch, x, midY + 2);
    hx.strokeStyle = hx.fillStyle = '#ffffff'; hx.lineWidth = 2.5; hx.strokeText(ch, x, midY + 2); hx.fillText(ch, x, midY + 2);
  });
  // gold thread texture: fine diagonal satin stitches modulating height in gold areas
  const hd = hx.getImageData(0, 0, W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = (y * W + x) * 4;
    if (hd.data[k] > 200) { const s = ((x + y) % 4) < 2 ? 0 : -50; hd.data[k] += s; hd.data[k + 1] += s; hd.data[k + 2] += s; }
  }
  hx.putImageData(hd, 0, 0);
  blotch(ctx, W, H, 24, 0.1, '#1a0604', '#8a3a2a', 9);
  speckle(ctx, W, H, 7);
  return {
    map: canvasTex(c, true, false),
    normal: canvasTex(heightToNormal(blur(h, 0.7), 2.0, false), false, false),
    rough: canvasTex(deriveGray(c, -1.5, 0.15), false, false),
  };
}

/**
 * Aged mineral-pigment beam painting (樑枋彩繪): 箍頭 bands at both ends, 包巾 cloth-wrap triangles,
 * 堵仁 centre panel with a faded ink landscape. One painting spans u ∈ [0,1] of the beam front.
 */
export function beamPainting(W = 2048, H = 256): TexSet {
  const { c, ctx } = canvas(W, H);
  const { c: h, ctx: hx } = canvas(W, H);
  const indigo = '#2b3a4a', ochre = '#7a4328', gold = '#94784a', green = '#465e4f', cream = '#a99c80', ink = '#2a2420';
  ctx.fillStyle = indigo; ctx.fillRect(0, 0, W, H);
  hx.fillStyle = '#808080'; hx.fillRect(0, 0, W, H);
  // outer gold fillets
  ctx.fillStyle = gold; ctx.fillRect(0, 0, W, 10); ctx.fillRect(0, H - 10, W, 10);
  hx.fillStyle = '#c0c0c0'; hx.fillRect(0, 0, W, 10); hx.fillRect(0, H - 10, W, 10);
  for (const side of [0, 1]) {
    const flip = (x: number) => (side ? W - x : x);
    const rect = (xa: number, xb: number, col: string) => { const a = flip(xa), b = flip(xb); ctx.fillStyle = col; ctx.fillRect(Math.min(a, b), 10, Math.abs(b - a), H - 20); };
    // 箍頭: stacked bands
    rect(0, 60, green); rect(60, 72, gold); rect(72, 120, ochre); rect(120, 130, gold); rect(130, 190, indigo);
    hx.fillStyle = '#a0a0a0';
    for (const xx of [60, 120]) hx.fillRect(Math.min(flip(xx), flip(xx + 12)), 10, 12, H - 20);
    // 包巾: triangles pointing to the centre, filled with a key-fret
    const bx0 = 200, bx1 = 520;
    ctx.fillStyle = ochre;
    ctx.beginPath(); ctx.moveTo(flip(bx0), 10); ctx.lineTo(flip(bx1), H / 2); ctx.lineTo(flip(bx0), H - 10); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = gold; ctx.lineWidth = 6; ctx.stroke();
    hx.strokeStyle = '#d0d0d0'; hx.lineWidth = 8;
    hx.beginPath(); hx.moveTo(flip(bx0), 10); hx.lineTo(flip(bx1), H / 2); hx.lineTo(flip(bx0), H - 10); hx.stroke();
    ctx.strokeStyle = 'rgba(200,170,110,0.5)'; ctx.lineWidth = 3;
    for (let k = 0; k < 6; k++) {
      const x = bx0 + 18 + k * 40, y0 = H / 2 - (1 - k / 7) * 80, y1 = H / 2 + (1 - k / 7) * 80;
      ctx.beginPath(); ctx.moveTo(flip(x), y0); ctx.lineTo(flip(x + 18), y0); ctx.lineTo(flip(x + 18), y1); ctx.lineTo(flip(x), y1); ctx.stroke();
    }
    // floral roundel inside the ochre
    ctx.fillStyle = green; ctx.beginPath(); ctx.arc(flip(260), H / 2, 34, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = gold; ctx.lineWidth = 3; ctx.stroke();
    for (let p = 0; p < 6; p++) { const a = p / 6 * Math.PI * 2; ctx.fillStyle = cream; ctx.beginPath(); ctx.ellipse(flip(260) + Math.cos(a) * 16, H / 2 + Math.sin(a) * 16, 10, 5, a, 0, Math.PI * 2); ctx.fill(); }
  }
  // 堵仁 centre panel: cream ground, faded ink landscape
  const px0 = 640, px1 = W - 640;
  ctx.fillStyle = cream; ctx.fillRect(px0, 26, px1 - px0, H - 52);
  ctx.strokeStyle = gold; ctx.lineWidth = 6; ctx.strokeRect(px0, 26, px1 - px0, H - 52);
  hx.strokeStyle = '#d0d0d0'; hx.lineWidth = 8; hx.strokeRect(px0, 26, px1 - px0, H - 52);
  ctx.save(); ctx.beginPath(); ctx.rect(px0 + 6, 32, px1 - px0 - 12, H - 64); ctx.clip();
  for (let m = 0; m < 3; m++) {
    ctx.fillStyle = `rgba(42,36,32,${0.12 + m * 0.1})`;
    ctx.beginPath(); ctx.moveTo(px0, H - 32);
    let y = H - 70 - m * 10;
    for (let x = px0; x <= px1; x += 14) { y += (rand() - 0.5) * 22; y = Math.min(H - 40, Math.max(50, y)); ctx.lineTo(x, y + m * 20); }
    ctx.lineTo(px1, H - 32); ctx.closePath(); ctx.fill();
  }
  // a tiny boat and pavilion, ink only
  ctx.strokeStyle = ink; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(px0 + 300, H - 58); ctx.quadraticCurveTo(px0 + 330, H - 48, px0 + 360, H - 58); ctx.stroke();
  ctx.fillStyle = ink; ctx.fillRect(px1 - 220, H - 120, 4, 40); ctx.fillRect(px1 - 190, H - 120, 4, 40);
  ctx.beginPath(); ctx.moveTo(px1 - 236, H - 118); ctx.quadraticCurveTo(px1 - 205, H - 142, px1 - 172, H - 118); ctx.fill();
  ctx.restore();
  // age: fading, dust, flaking
  blotch(ctx, W, H, 64, 0.22, '#1a1612', '#d8ccb0', 8);
  for (let i = 0; i < 260; i++) {
    const x = rand() * W, y = rand() * H, r = 1 + rand() * 4;
    ctx.fillStyle = `rgba(60,40,28,${0.2 + rand() * 0.3})`; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    hx.fillStyle = 'rgba(0,0,0,0.5)'; hx.beginPath(); hx.arc(x, y, r, 0, Math.PI * 2); hx.fill();
  }
  // desaturate ~30% so pigments read as old mineral colour, not print
  const img = ctx.getImageData(0, 0, W, H);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const l = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
    d[i] = d[i] * 0.7 + l * 0.3; d[i + 1] = d[i + 1] * 0.7 + l * 0.3; d[i + 2] = d[i + 2] * 0.7 + l * 0.3;
  }
  ctx.putImageData(img, 0, 0);
  speckle(ctx, W, H, 10);
  return {
    map: canvasTex(c, true, false),
    normal: canvasTex(heightToNormal(blur(h, 1.0), 1.6, false), false, false),
    rough: canvasTex(deriveGray(c, -0.8, 0.25), false, false),
  };
}

/** Column couplet board (楹聯): black lacquer, raised gold characters, written top→bottom. */
export function couplet(text: string, W = 160, H = 1280): TexSet {
  const { c, ctx } = canvas(W, H);
  const { c: h, ctx: hx } = canvas(W, H);
  ctx.fillStyle = '#17110d'; ctx.fillRect(0, 0, W, H);
  hx.fillStyle = '#707070'; hx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#7a5f36'; ctx.lineWidth = 6; ctx.strokeRect(6, 6, W - 12, H - 12);
  hx.strokeStyle = '#d0d0d0'; hx.lineWidth = 8; hx.strokeRect(6, 6, W - 12, H - 12);
  const chars = [...text];
  const step = (H - 80) / chars.length;
  ctx.textAlign = hx.textAlign = 'center'; ctx.textBaseline = hx.textBaseline = 'middle';
  ctx.font = hx.font = `700 ${Math.min(W * 0.72, step * 0.86)}px ${BRUSH_FONT}`;
  chars.forEach((ch, i) => {
    const y = 40 + step * (i + 0.5);
    ctx.fillStyle = '#5e4524'; ctx.fillText(ch, W / 2 + 2, y + 3);
    ctx.fillStyle = '#bf9c5c'; ctx.fillText(ch, W / 2, y);
    hx.fillStyle = '#ffffff'; hx.fillText(ch, W / 2, y);
  });
  blotch(ctx, W, H, 6, 0.14, '#000', '#6b5a40', 40);
  speckle(ctx, W, H, 8);
  return { map: canvasTex(c, true, false), normal: canvasTex(heightToNormal(blur(h, 1.1), 2.6, false), false, false) };
}

/**
 * Paper lantern skin (燈籠紙): u wraps around, v runs bottom→top. Horizontal bamboo hoops,
 * warm red paper, one calligraphy column on each side. The emissive map lets the hoops & ink block light.
 */
export function lanternSkin(text: string, W = 512, H = 512): TexSet {
  const { c, ctx } = canvas(W, H);
  const { c: e, ctx: ex } = canvas(W, H);
  const { c: h, ctx: hx } = canvas(W, H);
  ctx.fillStyle = '#a5321f'; ctx.fillRect(0, 0, W, H);
  // paper fibres
  blotch(ctx, W, H, 32, 0.12, '#6a1a10', '#c8503a');
  for (let i = 0; i < 500; i++) { ctx.strokeStyle = `rgba(255,190,150,${rand() * 0.06})`; ctx.lineWidth = 0.6; const x = rand() * W, y = rand() * H; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rand() - 0.5) * 30, y + (rand() - 0.5) * 6); ctx.stroke(); }
  const eg = ex.createLinearGradient(0, 0, 0, H);
  eg.addColorStop(0, '#3a1208'); eg.addColorStop(0.18, '#c8603a'); eg.addColorStop(0.5, '#ffd0a0'); eg.addColorStop(0.82, '#c8603a'); eg.addColorStop(1, '#3a1208');
  ex.fillStyle = eg; ex.fillRect(0, 0, W, H);
  hx.fillStyle = '#808080'; hx.fillRect(0, 0, W, H);
  // bamboo hoops
  const hoops = 14;
  for (let i = 1; i < hoops; i++) {
    const y = i / hoops * H;
    ctx.fillStyle = 'rgba(60,14,8,0.4)'; ctx.fillRect(0, y - 1.5, W, 3);
    ex.fillStyle = 'rgba(0,0,0,0.45)'; ex.fillRect(0, y - 2, W, 4);
    hx.fillStyle = '#e0e0e0'; hx.fillRect(0, y - 2.5, W, 5);
  }
  // calligraphy columns at u = 0.25 and 0.75 (front & back): TW-Kai 楷書 laid down like a loaded brush —
  // a soft ink bleed into the paper, a thick stroke + fill body, and a few offset passes that build up the dark core
  const chars = [...text];
  const step = H * 0.5 / chars.length;
  const fs = step * 0.98, k = fs / 100; // stroke widths scale with the glyph size (256 px mobile skins too)
  ctx.textAlign = ex.textAlign = 'center'; ctx.textBaseline = ex.textBaseline = 'middle';
  ctx.font = ex.font = `${fs}px ${KAI}`;
  ctx.lineJoin = ex.lineJoin = 'round'; ctx.lineCap = ex.lineCap = 'round';
  const passes: [number, number][] = [[0, 0], [0.9, 0.4], [-0.6, 0.8], [0.4, -0.7]];
  for (const u of [0.25, 0.75]) {
    chars.forEach((ch, i) => {
      // canvas y down = texture v down → first char on top
      const y = H * 0.25 + step * (i + 0.5);
      ctx.save(); ctx.translate(u * W, y); ctx.scale(0.62, 1); // compensate for lathe u stretch around the belly
      ctx.strokeStyle = 'rgba(40,10,6,0.35)'; ctx.lineWidth = 7 * k; ctx.strokeText(ch, 0, 0);   // 暈: ink bleeding into the paper
      ctx.strokeStyle = 'rgba(22,10,7,0.9)'; ctx.lineWidth = 3.6 * k;
      ctx.fillStyle = 'rgba(18,9,6,0.94)';
      for (const [dx, dy] of passes) { ctx.strokeText(ch, dx * k, dy * k); ctx.fillText(ch, dx * k, dy * k); }
      ctx.restore();
      ex.save(); ex.translate(u * W, y); ex.scale(0.62, 1);
      ex.strokeStyle = ex.fillStyle = 'rgba(0,0,0,0.9)'; ex.lineWidth = 4.5 * k;
      ex.strokeText(ch, 0, 0); ex.fillText(ch, 0, 0); ex.restore();
    });
  }
  speckle(ctx, W, H, 6);
  return { map: canvasTex(c, true), emis: canvasTex(e, true), normal: canvasTex(heightToNormal(blur(h, 1.0), 1.4), false) };
}

/** Exterior ground: dark compacted earth + gravel. */
export function earth(size = 512): TexSet {
  const { c, ctx } = canvas(size, size);
  ctx.fillStyle = '#7a7266'; ctx.fillRect(0, 0, size, size);
  blotch(ctx, size, size, 16, 0.22, '#4a443a', '#8f877a');
  blotch(ctx, size, size, 64, 0.14, '#4a443a', '#9a9284');
  for (let i = 0; i < 2600; i++) {
    const x = rand() * size, y = rand() * size, r = 0.6 + rand() * 2;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(40,36,30,0.35)' : 'rgba(170,162,148,0.35)';
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  speckle(ctx, size, size, 30);
  return { map: canvasTex(c, true), normal: canvasTex(heightToNormal(c, 2.0), false) };
}

/** Silk shrine backdrop (神龕內帳): dark red brocade with faint gold diaper pattern & soft folds. */
export function shrineSilk(W = 512, H = 640): TexSet {
  const { c, ctx } = canvas(W, H);
  const { c: h, ctx: hx } = canvas(W, H);
  ctx.fillStyle = '#3e130e'; ctx.fillRect(0, 0, W, H);
  hx.fillStyle = '#808080'; hx.fillRect(0, 0, W, H);
  for (let x = 0; x < W; x++) {
    const f = Math.sin(x / W * Math.PI * 9) * 0.5 + Math.sin(x / W * Math.PI * 23 + 1) * 0.2;
    ctx.fillStyle = `rgba(${f > 0 ? '255,170,120' : '0,0,0'},${Math.abs(f) * 0.08})`; ctx.fillRect(x, 0, 1, H);
    const v = 128 + f * 90; hx.fillStyle = `rgb(${v},${v},${v})`; hx.fillRect(x, 0, 1, H);
  }
  // gold diaper (卍-free lozenges, restrained)
  ctx.strokeStyle = 'rgba(190,150,90,0.09)'; ctx.lineWidth = 1.2;
  for (let y = 0; y < H; y += 40) for (let x = (y / 40) % 2 ? 20 : 0; x < W; x += 40) {
    ctx.beginPath(); ctx.moveTo(x, y - 9); ctx.lineTo(x + 9, y); ctx.lineTo(x, y + 9); ctx.lineTo(x - 9, y); ctx.closePath(); ctx.stroke();
  }
  speckle(ctx, W, H, 6);
  return { map: canvasTex(c, true, false), normal: canvasTex(heightToNormal(h, 1.2, false), false, false) };
}

/** Incense ash bed (香灰): #2a2420 base, soft mounds, pale unburnt specks and grey flakes. */
export function ashBed(size = 512): TexSet {
  const { c, ctx } = canvas(size, size);
  ctx.fillStyle = '#2a2420'; ctx.fillRect(0, 0, size, size);
  blotch(ctx, size, size, 12, 0.35, '#1c1714', '#4a4038');
  blotch(ctx, size, size, 48, 0.2, '#1c1714', '#5a5048');
  for (let i = 0; i < size * 7; i++) {
    const x = rand() * size, y = rand() * size, r = 0.5 + rand() * (rand() > 0.92 ? 3.2 : 1.3);
    const pale = rand();
    ctx.fillStyle = pale > 0.55 ? `rgba(201,191,176,${0.35 + rand() * 0.5})` : pale > 0.2 ? 'rgba(120,110,100,0.4)' : 'rgba(10,8,6,0.5)';
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  speckle(ctx, size, size, 18);
  const t = canvasTex(c, true);
  t.repeat.set(2.2, 2.2);
  const n = canvasTex(heightToNormal(c, 2.6), false);
  n.repeat.set(2.2, 2.2);
  return { map: t, normal: n };
}

// ------------------------------------------------------------------------------------------------
// 正殿 Direction A (香火鼎盛老廟) — shared prop atlas, 光明燈 dot-matrix wall, 八仙彩, 宮燈 silk.
// A local PRNG keeps these from shifting the global rand() sequence used by the rest of the scene.
// ------------------------------------------------------------------------------------------------
function prng(seed: number) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Flat colour swatches (32 px cells, 16 per row, top two rows of the atlas). Muted, aged tones. */
export const ATLAS_COLORS = {
  orange: '#c8762a', orangeLeaf: '#4b5a2c', pineapple: '#a8792c', pineLeaf: '#55643a',
  redCake: '#a3302a', leafPlate: '#3f5230', peach: '#eadccb', peachTip: '#cf6f6c',
  sutraYellow: '#c9a14e', sutraBlue: '#34405a', sutraRed: '#8f2f24', sutraCream: '#e3d6ba',
  goldPaper: '#c7a046', goldPaperDark: '#9c7a33', paperRed: '#9a2c22', incense: '#6e2a1c',
  talismanYellow: '#d4ad42', talismanRed: '#962a20', cord: '#7a1e16', ink: '#2a1e18',
  gladRed: '#b8402f', gladPink: '#cf7b6a', gladLeaf: '#47592f', brass: '#a8843c',
  bamboo: '#b39a62', stick: '#c9ad7a', tea: '#4a2c16', glass: '#c8a070',
  coin: '#b8954a', lacquer: '#8f2f24', fir: '#5b3524', ivory: '#efe6d2',
} as const;
export type AtlasColor = keyof typeof ATLAS_COLORS;
const ATLAS = 512;
/** Calligraphy label boards [x, y, w, h] in atlas pixels. */
export const ATLAS_LABELS = {
  gongde: [0, 128, 256, 96], xiangyou: [256, 128, 256, 96],
  pingan: [0, 224, 256, 96], jieyuan: [256, 224, 256, 96],
  lingqian: [0, 320, 512, 80], guangming: [0, 400, 256, 64],
  mingsheng: [256, 400, 96, 112],
} as const;
export type AtlasLabel = keyof typeof ATLAS_LABELS;
/** uv of a colour swatch centre */
export function atlasColorUV(name: AtlasColor): [number, number] {
  const i = Object.keys(ATLAS_COLORS).indexOf(name);
  return [((i % 16) * 32 + 16) / ATLAS, 1 - (Math.floor(i / 16) * 32 + 16) / ATLAS];
}
/** uv rectangle of a label: [u0, v0, u1, v1] (v0 bottom) */
export function atlasLabelUV(name: AtlasLabel): [number, number, number, number] {
  const [x, y, w, h] = ATLAS_LABELS[name];
  return [x / ATLAS, 1 - (y + h) / ATLAS, (x + w) / ATLAS, 1 - y / ATLAS];
}

export function propAtlas(): THREE.Texture {
  const { c, ctx } = canvas(ATLAS, ATLAS);
  ctx.fillStyle = '#2a1e18'; ctx.fillRect(0, 0, ATLAS, ATLAS);
  Object.values(ATLAS_COLORS).forEach((col, i) => { ctx.fillStyle = col; ctx.fillRect((i % 16) * 32, Math.floor(i / 16) * 32, 32, 32); });
  const board = (key: AtlasLabel, text: string, bg: string, fg: string, vertical = false) => {
    const [x, y, w, h] = ATLAS_LABELS[key];
    ctx.fillStyle = bg; ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = fg; ctx.globalAlpha = 0.75; ctx.lineWidth = 3; ctx.strokeRect(x + 6, y + 6, w - 12, h - 12); ctx.globalAlpha = 1;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const chars = [...text];
    if (vertical) {
      const step = (h - 20) / chars.length;
      ctx.font = `700 ${Math.min(w * 0.62, step * 0.9)}px ${BRUSH_FONT}`;
      chars.forEach((ch, i) => { ctx.fillStyle = fg; ctx.fillText(ch, x + w / 2, y + 10 + step * (i + 0.5)); });
    } else {
      const step = (w - 28) / chars.length;
      ctx.font = `700 ${Math.min(h * 0.62, step * 0.92)}px ${BRUSH_FONT}`;
      chars.forEach((ch, i) => { ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillText(ch, x + 14 + step * (i + 0.5) + 2, y + h * 0.53 + 2); ctx.fillStyle = fg; ctx.fillText(ch, x + 14 + step * (i + 0.5), y + h * 0.53); });
    }
  };
  board('gongde', '功德箱', '#8f2f24', '#d8b25c');
  board('xiangyou', '香油錢', '#8f2f24', '#d8b25c');
  board('pingan', '平安符', '#3a2418', '#d8b25c');
  board('jieyuan', '結緣經書', '#3a2418', '#d8b25c');
  board('lingqian', '六十甲子靈籤', '#2c1a12', '#c9983c');
  board('guangming', '光明燈', '#2c1a12', '#e0b45e');
  board('mingsheng', '明聖經', '#c9a14e', '#6a1c14', true);
  const t = canvasTex(c, true, false);
  t.generateMipmaps = true;
  return t;
}

/**
 * 光明燈 wall as a dot-matrix: each cell a small lamp (warm dot on a gilt lotus seat) above a red name slip.
 * Colour map + emissive map; a few cells are left unlit so it reads as a real, partly-subscribed wall.
 */
export function lampWall(cols: number, rows: number, W: number, H: number): { map: THREE.Texture; emis: THREE.Texture } {
  const r = prng(77);
  const { c, ctx } = canvas(W, H);
  const { c: e, ctx: ex } = canvas(W, H);
  ctx.fillStyle = '#2a1610'; ctx.fillRect(0, 0, W, H);
  ex.fillStyle = '#000'; ex.fillRect(0, 0, W, H);
  const cw = W / cols, ch = H / rows;
  for (let j = 0; j < rows; j++) {
    // gilt shelf line under each row
    ctx.fillStyle = '#7d6038'; ctx.fillRect(0, (j + 1) * ch - 2, W, 2);
    for (let i = 0; i < cols; i++) {
      const x = (i + 0.5) * cw, y = j * ch;
      const lit = r() > 0.07;
      // little niche
      ctx.fillStyle = '#1c0f0a'; ctx.fillRect(x - cw * 0.42, y + ch * 0.06, cw * 0.84, ch * 0.62);
      // lotus seat
      ctx.fillStyle = '#9c7a40'; ctx.beginPath(); ctx.ellipse(x, y + ch * 0.6, cw * 0.26, ch * 0.08, 0, 0, Math.PI * 2); ctx.fill();
      // lamp dot
      const rr = Math.min(cw, ch) * 0.2;
      const gy = y + ch * 0.38;
      const g = ctx.createRadialGradient(x, gy, 0, x, gy, rr * 1.9);
      if (lit) { g.addColorStop(0, '#fff1cf'); g.addColorStop(0.35, '#ffb054'); g.addColorStop(1, 'rgba(255,140,60,0)'); }
      else { g.addColorStop(0, '#6a4a2c'); g.addColorStop(1, 'rgba(60,40,24,0)'); }
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, gy, rr * 1.9, 0, Math.PI * 2); ctx.fill();
      // name slip
      ctx.fillStyle = lit ? '#9a2c22' : '#5e1f18'; ctx.fillRect(x - cw * 0.17, y + ch * 0.7, cw * 0.34, ch * 0.24);
      ctx.fillStyle = 'rgba(230,200,140,0.55)';
      for (let k = 0; k < 3; k++) ctx.fillRect(x - 1, y + ch * (0.73 + k * 0.065), 2, ch * 0.04);
      if (lit) {
        const ge = ex.createRadialGradient(x, gy, 0, x, gy, rr * 2.1);
        const b = 0.75 + r() * 0.25;
        ge.addColorStop(0, `rgba(255,236,200,${b})`); ge.addColorStop(0.4, `rgba(255,176,84,${b * 0.8})`); ge.addColorStop(1, 'rgba(255,120,40,0)');
        ex.fillStyle = ge; ex.beginPath(); ex.arc(x, gy, rr * 2.1, 0, Math.PI * 2); ex.fill();
        ex.fillStyle = 'rgba(120,30,10,0.35)'; ex.fillRect(x - cw * 0.17, y + ch * 0.7, cw * 0.34, ch * 0.24); // slip lit from above
      }
    }
  }
  return { map: canvasTex(c, true, false), emis: canvasTex(e, true, false) };
}

/** 八仙彩: red embroidered valance — gold key-fret band, roundels with stylised figures, cloud scrolls, fringe. */
export function baxianValance(W = 1024, H = 192): THREE.Texture {
  const r = prng(31);
  const { c, ctx } = canvas(W, H);
  ctx.fillStyle = '#8f2f24'; ctx.fillRect(0, 0, W, H);
  for (let y = 0; y < H; y += 2) { ctx.fillStyle = `rgba(255,190,160,${0.015 + r() * 0.015})`; ctx.fillRect(0, y, W, 1); }
  const gold = '#c9983c', goldD = '#7c5c2c';
  // top band with key fret
  ctx.fillStyle = '#5b2018'; ctx.fillRect(0, 0, W, H * 0.2);
  ctx.strokeStyle = gold; ctx.lineWidth = 3;
  for (let x = 6; x < W; x += 28) { ctx.beginPath(); ctx.moveTo(x, H * 0.16); ctx.lineTo(x, H * 0.05); ctx.lineTo(x + 18, H * 0.05); ctx.lineTo(x + 18, H * 0.13); ctx.lineTo(x + 8, H * 0.13); ctx.stroke(); }
  ctx.fillStyle = gold; ctx.fillRect(0, H * 0.2, W, 3);
  // roundels with simple embroidered figures (eight immortals, abstracted)
  const robes = ['#2f4a5a', '#5a6a3a', '#c9983c', '#3a3050', '#6a2a20', '#2f5a4a', '#8a6a3a', '#40486a'];
  const n = 8;
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * W / n, y = H * 0.5, R = H * 0.22;
    ctx.fillStyle = '#6e221a'; ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = goldD; ctx.lineWidth = 5; ctx.stroke();
    ctx.strokeStyle = gold; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.fillStyle = robes[i]; ctx.beginPath(); ctx.moveTo(x - R * 0.45, y + R * 0.7); ctx.lineTo(x - R * 0.2, y - R * 0.15); ctx.lineTo(x + R * 0.2, y - R * 0.15); ctx.lineTo(x + R * 0.48, y + R * 0.7); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e8cfa8'; ctx.beginPath(); ctx.arc(x, y - R * 0.35, R * 0.17, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = gold; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x + R * 0.3, y + R * 0.1); ctx.lineTo(x + R * 0.55, y - R * 0.45); ctx.stroke(); // attribute (staff / fan / flute)
    // cloud scroll between roundels
    if (i < n - 1) {
      const cx = (i + 1) * W / n;
      ctx.strokeStyle = gold; ctx.lineWidth = 2.5;
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(cx + s * 9, y + 4, 8, 0, Math.PI * 1.6 * s, s < 0); ctx.stroke(); }
    }
  }
  // lower band + fringe
  ctx.fillStyle = gold; ctx.fillRect(0, H * 0.76, W, 3);
  ctx.fillStyle = '#5b2018'; ctx.fillRect(0, H * 0.77, W, H * 0.08);
  for (let x = 0; x < W; x += 6) { ctx.fillStyle = r() > 0.5 ? '#b8924f' : '#a07a3a'; ctx.fillRect(x, H * 0.85, 3, H * 0.15); }
  speckle(ctx, W, H, 6);
  return canvasTex(c, true, false);
}

/**
 * 宮燈 skin: u wraps the six faces (one panel each), v bottom→top. Dark carved-wood frame lines,
 * red silk panels with a gold 福 roundel. The bottom 12 % of v is a solid dark-wood strip (caps / rod),
 * the top 6 % is red silk cord colour (tassels).
 */
export function palaceLanternSkin(W = 512, H = 256): { map: THREE.Texture; emis: THREE.Texture } {
  const { c, ctx } = canvas(W, H);
  const { c: e, ctx: ex } = canvas(W, H);
  ctx.fillStyle = '#9a2c22'; ctx.fillRect(0, 0, W, H);
  const eg = ex.createLinearGradient(0, 0, 0, H);
  eg.addColorStop(0, '#5a1a0c'); eg.addColorStop(0.5, '#ffb070'); eg.addColorStop(1, '#5a1a0c');
  ex.fillStyle = eg; ex.fillRect(0, 0, W, H);
  const pw = W / 6;
  ctx.font = ex.font = `700 ${H * 0.22}px ${BRUSH_FONT}`;
  ctx.textAlign = ex.textAlign = 'center'; ctx.textBaseline = ex.textBaseline = 'middle';
  for (let i = 0; i < 6; i++) {
    const x = i * pw;
    ctx.fillStyle = '#3a2016'; ctx.fillRect(x, 0, 8, H); ctx.fillRect(x + pw - 8, 0, 8, H);
    ex.fillStyle = '#000'; ex.fillRect(x, 0, 8, H); ex.fillRect(x + pw - 8, 0, 8, H);
    ctx.strokeStyle = '#c9983c'; ctx.lineWidth = 2; ctx.strokeRect(x + 14, H * 0.2, pw - 28, H * 0.6);
    ctx.fillStyle = '#c9983c'; ctx.fillText('福', x + pw / 2, H * 0.5);
    ex.fillStyle = 'rgba(0,0,0,0.6)'; ex.fillText('福', x + pw / 2, H * 0.5);
  }
  // frame bands top & bottom of the silk
  ctx.fillStyle = '#3a2016'; ctx.fillRect(0, H * 0.12, W, 10); ctx.fillRect(0, H * 0.88 - 10, W, 10);
  ex.fillStyle = '#000'; ex.fillRect(0, H * 0.12, W, 10); ex.fillRect(0, H * 0.88 - 10, W, 10);
  // solid strips: dark wood (bottom of texture = v 0..0.12 → canvas rows H*0.88..H), cord red (top rows)
  ctx.fillStyle = '#3a2016'; ctx.fillRect(0, H * 0.88, W, H * 0.12);
  ex.fillStyle = '#000'; ex.fillRect(0, H * 0.88, W, H * 0.12);
  ctx.fillStyle = '#8a2216'; ctx.fillRect(0, 0, W, H * 0.06);
  ex.fillStyle = '#000'; ex.fillRect(0, 0, W, H * 0.06);
  return { map: canvasTex(c, true, false), emis: canvasTex(e, true, false) };
}

// ------------------------------------------------------------------------------------------------
// Phase-1 craft upgrade: deep-stained joinery wood, panelled door leaves (邊框・格心・裙板線腳), leather.
// These use a local PRNG so they never shift the global rand() sequence of the older textures.
// ------------------------------------------------------------------------------------------------
function lprng(seed: number) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Deep-stained fine-grained joinery wood (tileable). vertical = grain runs along v (posts, stiles) else along u. */
export function deepWood(vertical: boolean, size = 512): TexSet {
  const r = lprng(vertical ? 7001 : 7002);
  const { c, ctx } = canvas(size, size);
  const { c: h, ctx: hx } = canvas(size, size);
  ctx.fillStyle = '#4a2f1e'; ctx.fillRect(0, 0, size, size);
  hx.fillStyle = '#808080'; hx.fillRect(0, 0, size, size);
  const TAU = Math.PI * 2;
  // grain is laid out on a 512 logical tile and drawn k2× larger: same stroke count / look, k2× the texel density
  const k2 = Math.max(1, size / 512), L = size / k2;
  ctx.save(); hx.save(); ctx.scale(k2, k2); hx.scale(k2, k2);
  for (let i = 0; i < 260; i++) {
    const p0 = r() * L, a = 0.04 + r() * 0.13, lw = 0.5 + r() * 1.6;
    const k = 1 + Math.floor(r() * 3), amp = 1 + r() * 4, ph = r() * TAU;
    const dark = r() > 0.45;
    for (const off of [-L, 0, L]) {
      ctx.beginPath(); hx.beginPath();
      for (let t = 0; t <= L; t += 8) {
        const q = p0 + off + Math.sin(t / L * TAU * k + ph) * amp;
        if (vertical) { ctx.lineTo(q, t); hx.lineTo(q, t); } else { ctx.lineTo(t, q); hx.lineTo(t, q); }
      }
      ctx.strokeStyle = dark ? 'rgba(18,9,4,' + a + ')' : 'rgba(176,128,86,' + a * 0.55 + ')'; ctx.lineWidth = lw; ctx.stroke();
      hx.strokeStyle = dark ? 'rgba(0,0,0,' + a * 1.6 + ')' : 'rgba(255,255,255,' + a * 0.5 + ')'; hx.lineWidth = lw; hx.stroke();
    }
  }
  ctx.restore(); hx.restore();
  // soft figure (cathedral grain bands) so long runs do not look like stripes
  const { c: n, ctx: nx } = canvas(8, 8);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { nx.fillStyle = r() > 0.5 ? '#1a0e07' : '#8a5e3c'; nx.globalAlpha = r(); nx.fillRect(x, y, 1, 1); }
  ctx.save(); ctx.globalAlpha = 0.1; ctx.imageSmoothingEnabled = true; ctx.drawImage(n, 0, 0, size, size); ctx.restore();
  const img = ctx.getImageData(0, 0, size, size); const d = img.data;
  for (let i = 0; i < d.length; i += 4) { const v = (r() - 0.5) * 7; d[i] += v; d[i + 1] += v; d[i + 2] += v; }
  ctx.putImageData(img, 0, 0);
  return { map: canvasTex(c, true), normal: canvasTex(heightToNormal(blur(h, 0.5), 1.8), false) };
}

/** Panelled door leaf: stiles + rails, a lattice 格心 in the upper field, a moulded 腰華板 and a 裙板 with nested
 * 線腳; optional brass 門釘 studs. Both faces of a leaf use it, so front and back are equally fine. */
export function panelDoor(w: number, h: number, studs: boolean, paintStuds = studs): TexSet {
  const r = lprng(studs ? 8101 : 8102);
  const { c, ctx } = canvas(w, h);
  const { c: hc, ctx: hx } = canvas(w, h);
  ctx.fillStyle = '#3c2517'; ctx.fillRect(0, 0, w, h);
  hx.fillStyle = '#a0a0a0'; hx.fillRect(0, 0, w, h);
  // vertical grain over the whole leaf
  for (let i = 0; i < Math.floor(w / 2.2); i++) {
    const x = r() * w, a = 0.05 + r() * 0.14;
    ctx.fillStyle = r() > 0.5 ? 'rgba(14,7,3,' + a + ')' : 'rgba(170,122,82,' + a * 0.5 + ')';
    ctx.fillRect(x, 0, 0.6 + r() * 1.8, h);
  }
  const fw = w * 0.115;                 // stile width
  const rt = h * 0.045, rm = h * 0.05, rb = h * 0.06; // top / mid / bottom rail
  const yU0 = rt, yU1 = h * 0.52, yM1 = yU1 + rm, yL0 = yM1, yL1 = h - rb;
  const field = (x0: number, y0: number, x1: number, y1: number, fill: string, hv: string) => {
    ctx.fillStyle = fill; ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    hx.fillStyle = hv; hx.fillRect(x0, y0, x1 - x0, y1 - y0);
  };
  const frameLines = (x0: number, y0: number, x1: number, y1: number, inset: number, lw: number) => {
    // light upper-left edge + shadow lower-right edge = a small raised 線腳
    const a = x0 + inset, b = y0 + inset, cx = x1 - inset, d = y1 - inset;
    ctx.lineWidth = lw; hx.lineWidth = lw * 1.4;
    ctx.strokeStyle = 'rgba(206,154,100,0.55)'; hx.strokeStyle = '#f2f2f2';
    ctx.beginPath(); ctx.moveTo(a, d); ctx.lineTo(a, b); ctx.lineTo(cx, b); ctx.stroke();
    hx.beginPath(); hx.moveTo(a, d); hx.lineTo(a, b); hx.lineTo(cx, b); hx.stroke();
    ctx.strokeStyle = 'rgba(8,4,2,0.72)'; hx.strokeStyle = '#303030';
    ctx.beginPath(); ctx.moveTo(cx, b); ctx.lineTo(cx, d); ctx.lineTo(a, d); ctx.stroke();
    hx.beginPath(); hx.moveTo(cx, b); hx.lineTo(cx, d); hx.lineTo(a, d); hx.stroke();
  };
  const px = Math.max(1.5, w / 220);
  // upper 格心: recessed field with a fine square lattice
  field(fw, yU0, w - fw, yU1, '#5a3a22', '#505050');
  const gx0 = fw + px * 5, gx1 = w - fw - px * 5, gy0 = yU0 + px * 5, gy1 = yU1 - px * 5;
  field(gx0, gy0, gx1, gy1, '#27180e', '#383838');
  const nxL = 7, nyL = Math.max(10, Math.round((gy1 - gy0) / ((gx1 - gx0) / 7)));
  ctx.strokeStyle = '#6a4528'; hx.strokeStyle = '#ffffff'; ctx.lineWidth = px * 1.5; hx.lineWidth = px * 1.5;
  for (let i = 0; i <= nxL; i++) { const x = gx0 + (i / nxL) * (gx1 - gx0); ctx.beginPath(); ctx.moveTo(x, gy0); ctx.lineTo(x, gy1); ctx.stroke(); hx.beginPath(); hx.moveTo(x, gy0); hx.lineTo(x, gy1); hx.stroke(); }
  for (let j = 0; j <= nyL; j++) { const y = gy0 + (j / nyL) * (gy1 - gy0); ctx.beginPath(); ctx.moveTo(gx0, y); ctx.lineTo(gx1, y); ctx.stroke(); hx.beginPath(); hx.moveTo(gx0, y); hx.lineTo(gx1, y); hx.stroke(); }
  frameLines(fw, yU0, w - fw, yU1, px * 1.5, px * 1.4);
  // 腰華板 (waist panel)
  field(fw, yU1 + px * 2, w - fw, yM1 - px * 2, '#4a2e1b', '#707070');
  frameLines(fw, yU1 + px * 2, w - fw, yM1 - px * 2, px * 2, px * 1.2);
  // 裙板 with two nested mouldings
  field(fw, yL0, w - fw, yL1, '#4a2e1b', '#606060');
  frameLines(fw, yL0, w - fw, yL1, px * 2.5, px * 1.6);
  frameLines(fw, yL0, w - fw, yL1, px * 9, px * 1.4);
  field(fw + px * 13, yL0 + px * 13, w - fw - px * 13, yL1 - px * 13, '#3c2517', '#484848');
  frameLines(fw + px * 13, yL0 + px * 13, w - fw - px * 13, yL1 - px * 13, 0, px * 1.2);
  // stile / rail edge bevels
  frameLines(0, 0, w, h, px * 1.2, px * 2.2);
  frameLines(fw, rt, w - fw, h - rb, 0, px * 1.8);
  if (paintStuds) {
    // 門釘: brass studs on a grid across the 裙板 field (and a belt of them on the waist)
    const cols = 4, rows = Math.max(3, Math.round((yL1 - yL0) / ((w - 2 * fw) / cols) * 0.9));
    const sx0 = fw + px * 24, sx1 = w - fw - px * 24, sy0 = yL0 + px * 24, sy1 = yL1 - px * 24;
    const sr = px * 3.4;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const x = sx0 + (i / (cols - 1)) * (sx1 - sx0), y = sy0 + (j / (rows - 1)) * (sy1 - sy0);
      const g = ctx.createRadialGradient(x - sr * 0.3, y - sr * 0.3, 0, x, y, sr);
      g.addColorStop(0, '#e8c878'); g.addColorStop(0.6, '#a07c36'); g.addColorStop(1, '#4a3416');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, sr, 0, Math.PI * 2); ctx.fill();
      const gh = hx.createRadialGradient(x, y, 0, x, y, sr); gh.addColorStop(0, '#ffffff'); gh.addColorStop(1, '#808080');
      hx.fillStyle = gh; hx.beginPath(); hx.arc(x, y, sr, 0, Math.PI * 2); hx.fill();
    }
  }
  const img = ctx.getImageData(0, 0, w, h); const d = img.data;
  for (let i = 0; i < d.length; i += 4) { const v = (r() - 0.5) * 6; d[i] += v; d[i + 1] += v; d[i + 2] += v; }
  ctx.putImageData(img, 0, 0);
  // lacquer sheen: raised stiles / rails / 線腳 (bright in the height map) read glossier than the recessed fields
  return {
    map: canvasTex(c, true, false),
    normal: canvasTex(heightToNormal(blur(hc, 0.6), 2.6, false), false, false),
    rough: canvasTex(deriveGray(blur(hc, 1.2), -0.75, 0.02), false, false),
  };
}

/** Dark-red leather (皮革): pebbled grain normal, a little wear. */
export function leather(size = 256): TexSet {
  const r = lprng(9201);
  const { c, ctx } = canvas(size, size);
  const { c: h, ctx: hx } = canvas(size, size);
  ctx.fillStyle = '#6d1d16'; ctx.fillRect(0, 0, size, size);
  hx.fillStyle = '#808080'; hx.fillRect(0, 0, size, size);
  for (let i = 0; i < size * 5; i++) {
    const x = r() * size, y = r() * size, rr = 0.8 + r() * 1.3;
    for (const [ox, oy] of [[0, 0], [-size, 0], [size, 0], [0, -size], [0, size]]) {
      hx.fillStyle = 'rgba(0,0,0,' + (0.1 + r() * 0.12) + ')'; hx.beginPath(); hx.arc(x + ox, y + oy, rr, 0, Math.PI * 2); hx.fill();
      ctx.fillStyle = 'rgba(30,6,4,' + (0.08 + r() * 0.1) + ')'; ctx.beginPath(); ctx.arc(x + ox, y + oy, rr * 0.8, 0, Math.PI * 2); ctx.fill();
    }
  }
  const { c: n, ctx: nx } = canvas(8, 8);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { nx.fillStyle = r() > 0.5 ? '#2a0806' : '#a04a38'; nx.globalAlpha = r(); nx.fillRect(x, y, 1, 1); }
  ctx.save(); ctx.globalAlpha = 0.14; ctx.imageSmoothingEnabled = true; ctx.drawImage(n, 0, 0, size, size); ctx.restore();
  return { map: canvasTex(c, true), normal: canvasTex(heightToNormal(blur(h, 0.6), 1.6), false) };
}
