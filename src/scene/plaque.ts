import * as THREE from 'three';
import { patchIntroMat } from '../materials';
import { canvasTex, heightToNormal } from '../pbr';
import { KAI } from '../kai';

// 匾額 after the Taiwanese temple pattern: a thick lacquered frame with stepped mouldings and gilt beads, a carved
// band with 卷草 corner flowers (角花), a recessed lacquer field (匾心, black or deep red), raised gilt 陽刻 characters
// read RIGHT → LEFT, a vertical 上款 on the right, 下款 + 朱紅小印 on the left.
// Relief = geometry for the frame steps + a high-res height field from the calligraphy canvas → normal map, with
// separate roughness / metalness so the gold leaf (metal, glossy) and the aged lacquer (dielectric, satin) catch light
// differently. Hung with the top edge leaning 10–15° toward the worshipper below.

export interface PlaqueSpec {
  /** main text, written in reading order (drawn right → left) */
  text: string;
  /** outer size (m) */
  w: number; h: number;
  /** total frame depth (m) */
  depth: number;
  ground: 'black' | 'red';
  /** 上款 (right column) / 下款 (left column), optional */
  upper?: string; lower?: string;
  /** 2–4 characters for the small vermilion seal under the 下款 */
  seal?: string;
  /** lean of the top edge toward the viewer, degrees */
  tilt: number;
}

export const PLAQUES = {
  gate: { text: '武聖廟', w: 2.6, h: 0.9, depth: 0.12, ground: 'black', upper: '歲次丙午年桂月吉旦', lower: '合境弟子 敬立', seal: '武聖', tilt: 12 },
  hall: { text: '千秋義氣', w: 2.4, h: 0.8, depth: 0.11, ground: 'black', upper: '歲次丙午年桂月穀旦', lower: '沐恩信士 敬獻', seal: '義氣', tilt: 12 },
  inner: { text: '浩氣長存', w: 2.3, h: 0.76, depth: 0.11, ground: 'red', upper: '恭祝關聖帝君聖誕千秋', lower: '眾弟子 叩謝', seal: '長存', tilt: 15 },
} satisfies Record<string, PlaqueSpec>;

const FRAME_RATIO = 0.17; // frame band width / plaque height

interface Shared { gilt: THREE.MeshStandardMaterial; iron: THREE.MeshStandardMaterial; lacq: Map<string, THREE.MeshStandardMaterial> }
let shared: Shared | null = null;
function sharedMats(): Shared {
  if (shared) return shared;
  shared = {
    gilt: patchIntroMat(new THREE.MeshStandardMaterial({ color: '#c99d52', metalness: 0.85, roughness: 0.36, envMapIntensity: 1.8 })),
    iron: patchIntroMat(new THREE.MeshStandardMaterial({ color: '#2a2622', metalness: 0.6, roughness: 0.6 })),
    lacq: new Map(),
  };
  return shared;
}
function lacq(color: string) {
  const s = sharedMats();
  let m = s.lacq.get(color);
  if (!m) { m = patchIntroMat(new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0 })); s.lacq.set(color, m); }
  return m;
}

function cnv(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return { c, x: c.getContext('2d', { willReadFrequently: true })! };
}
function prng(seed: number) {
  return () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
}
const smoothstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** One 卷草 scroll: a tapering spiral with a leaf flick, in the unit box (0..1), drawn with the current transform. */
function scroll(x: CanvasRenderingContext2D, lw: number) {
  x.lineCap = 'round'; x.lineJoin = 'round';
  // main stem curling into a spiral
  const pts: [number, number][] = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    const a = t * Math.PI * 2.4;
    const r = 0.46 * (1 - t * 0.82);
    pts.push([0.5 + Math.cos(a + Math.PI) * r + (1 - t) * 0.0, 0.52 + Math.sin(a + Math.PI) * r * 0.9]);
  }
  for (let i = 1; i < pts.length; i++) {
    x.lineWidth = lw * (1.15 - (i / pts.length) * 0.75);
    x.beginPath(); x.moveTo(pts[i - 1][0], pts[i - 1][1]); x.lineTo(pts[i][0], pts[i][1]); x.stroke();
  }
  // leaf flicks off the outer curl
  x.beginPath();
  x.moveTo(0.06, 0.5); x.quadraticCurveTo(0.0, 0.1, 0.38, 0.02); x.quadraticCurveTo(0.18, 0.2, 0.06, 0.5);
  x.fill();
  x.beginPath();
  x.moveTo(0.5, 0.95); x.quadraticCurveTo(0.9, 1.0, 0.98, 0.7); x.quadraticCurveTo(0.8, 0.84, 0.5, 0.95);
  x.fill();
}

interface PlaqueTex { map: THREE.Texture; normal: THREE.Texture; rm: THREE.Texture }

/** Paint colour / height / roughness-metalness for the whole front (frame band + recessed field) in plaque UV space. */
function paint(spec: PlaqueSpec, res: number, seed: number): PlaqueTex {
  const W = res, H = Math.round(res * spec.h / spec.w);
  const ppm = W / spec.w;                      // pixels per metre
  const fw = spec.h * FRAME_RATIO * ppm;       // frame band (px)
  const bandIn = 0.036 * ppm, bandOut = fw - 0.03 * ppm;
  const rnd = prng(seed);
  const black = spec.ground === 'black';
  const groundCol = black ? '#141011' : '#5a1510';
  const bandCol = black ? '#5c1c14' : '#1f1511';

  const A = cnv(W, H), Hh = cnv(W, H), M = cnv(W, H);
  // M: R = AO (unused by the shader without uv1 tricks, kept for completeness), G = roughness, B = metalness
  A.x.fillStyle = bandCol; A.x.fillRect(0, 0, W, H);
  Hh.x.fillStyle = '#000'; Hh.x.fillRect(0, 0, W, H);
  M.x.fillStyle = 'rgb(255,140,0)'; M.x.fillRect(0, 0, W, H);

  // ---- carved band: 卷草 corner flowers + a 如意 cloud at the top / bottom centre, gilt ----
  const bw = bandOut - bandIn;
  const gold = (ctx: CanvasRenderingContext2D, which: 'a' | 'h' | 'm') => {
    if (which === 'a') { ctx.fillStyle = ctx.strokeStyle = '#c29a50'; }
    else if (which === 'h') { ctx.fillStyle = ctx.strokeStyle = '#d0d0d0'; }
    else { ctx.fillStyle = ctx.strokeStyle = 'rgb(255,95,235)'; }
  };
  const ornament = (draw: (ctx: CanvasRenderingContext2D) => void) => {
    for (const [ctx, k] of [[A.x, 'a'], [Hh.x, 'h'], [M.x, 'm']] as const) { ctx.save(); gold(ctx, k); draw(ctx); ctx.restore(); }
  };
  const corner = (cx: number, cy: number, sx: number, sy: number) => ornament(ctx => {
    ctx.translate(cx, cy); ctx.scale(sx, sy);
    const s = bw * 2.2;
    // two scrolls meeting at the corner, mirrored along the diagonal
    ctx.save(); ctx.translate(bandIn + bw * 0.08, bandIn + bw * 0.1); ctx.scale(s, bw * 0.84); scroll(ctx, 0.07); ctx.restore();
    ctx.save(); ctx.translate(bandIn + bw * 0.1, bandIn + bw * 0.08); ctx.rotate(Math.PI / 2); ctx.scale(s * 0.8, -bw * 0.84); scroll(ctx, 0.07); ctx.restore();
    ctx.beginPath(); ctx.arc(bandIn + bw * 0.5, bandIn + bw * 0.5, bw * 0.2, 0, Math.PI * 2); ctx.fill();
  });
  corner(0, 0, 1, 1); corner(W, 0, -1, 1); corner(0, H, 1, -1); corner(W, H, -1, -1);
  const cloud = (cy: number, flip: number) => ornament(ctx => {
    ctx.translate(W / 2, cy); ctx.scale(1, flip);
    ctx.lineWidth = bw * 0.1; ctx.lineCap = 'round';
    for (const s of [-1, 1]) {
      ctx.save(); ctx.scale(s, 1);
      ctx.beginPath(); ctx.arc(bw * 0.42, 0, bw * 0.26, Math.PI * 0.9, Math.PI * 2.6); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(bw * 0.68, 0); ctx.quadraticCurveTo(bw * 1.6, -bw * 0.1, bw * 2.6, bw * 0.06); ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath(); ctx.arc(0, 0, bw * 0.2, 0, Math.PI * 2); ctx.fill();
  });
  cloud(bandIn + bw / 2, 1); cloud(H - bandIn - bw / 2, -1);
  // band lacquer wear: faint lighter streaks
  A.x.save();
  for (let i = 0; i < 260; i++) { A.x.fillStyle = `rgba(255,220,180,${rnd() * 0.035})`; A.x.fillRect(rnd() * W, rnd() * H, 2 + rnd() * 40, 1 + rnd() * 2); }
  A.x.restore();

  // ---- recessed field ----
  const f0x = fw, f0y = fw, fW = W - 2 * fw, fH = H - 2 * fw;
  A.x.fillStyle = groundCol; A.x.fillRect(f0x, f0y, fW, fH);
  M.x.fillStyle = `rgb(255,${black ? 118 : 130},0)`; M.x.fillRect(f0x, f0y, fW, fH);
  // aged lacquer: soft blotches, horizontal grain ghosting through, fine crackle
  for (let i = 0; i < 90; i++) {
    const r = (0.04 + rnd() * 0.18) * fH;
    const g = A.x.createRadialGradient(0, 0, 0, 0, 0, r);
    g.addColorStop(0, black ? `rgba(70,50,40,${rnd() * 0.12})` : `rgba(120,40,30,${rnd() * 0.16})`); g.addColorStop(1, 'rgba(0,0,0,0)');
    A.x.save(); A.x.translate(f0x + rnd() * fW, f0y + rnd() * fH); A.x.scale(2.5, 1); A.x.fillStyle = g; A.x.fillRect(-r, -r, 2 * r, 2 * r); A.x.restore();
  }
  for (let i = 0; i < 180; i++) {
    const y = f0y + rnd() * fH;
    A.x.fillStyle = `rgba(${black ? '90,70,55' : '30,8,6'},${rnd() * 0.05})`; A.x.fillRect(f0x, y, fW, 1 + rnd() * 1.5);
    M.x.fillStyle = `rgba(255,${150 + rnd() * 60},0,0.18)`; M.x.fillRect(f0x, y, fW, 1);
  }
  // inner edge darkening (dust + occlusion against the recess wall)
  {
    const e = fH * 0.12;
    for (const [x0, y0, x1, y1, gx0, gy0, gx1, gy1] of [
      [f0x, f0y, fW, e, 0, f0y, 0, f0y + e], [f0x, f0y + fH - e, fW, e, 0, f0y + fH, 0, f0y + fH - e],
      [f0x, f0y, e, fH, f0x, 0, f0x + e, 0], [f0x + fW - e, f0y, e, fH, f0x + fW, 0, f0x + fW - e, 0],
    ]) {
      const g = A.x.createLinearGradient(gx0, gy0, gx1, gy1);
      g.addColorStop(0, 'rgba(0,0,0,0.45)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      A.x.fillStyle = g; A.x.fillRect(x0, y0, x1, y1);
    }
  }

  // ---- calligraphy (mask first) ----
  const mask = cnv(W, H), small = cnv(W, H);
  const colW = fW * 0.1;                                   // 款 columns at each side
  const mainL = f0x + colW + fW * 0.03, mainR = f0x + fW - colW - fW * 0.03;
  const chars = [...spec.text];
  const step = (mainR - mainL) / chars.length;
  const fs = Math.min(fH * 0.74, step * 0.9);              // glyph body ≈ 64–68 % of the field height
  const cy = f0y + fH * 0.5;
  mask.x.fillStyle = mask.x.strokeStyle = '#fff';
  mask.x.textAlign = 'center'; mask.x.textBaseline = 'middle';
  mask.x.font = `${fs}px ${KAI}`;
  mask.x.lineJoin = 'round'; mask.x.lineWidth = fs * 0.05; // thicken the 正楷 toward a 顏體 weight
  chars.forEach((ch, i) => {
    const x = mainR - step * (i + 0.5);                    // first character on the RIGHT
    mask.x.fillText(ch, x, cy + fs * 0.03);
    mask.x.strokeText(ch, x, cy + fs * 0.03);
  });
  // 款 + seal (smaller, shallower relief); each column is sized to fit between the field's top and bottom margins
  const lineH = 1.06;
  const glyphs = (t?: string) => (t ? [...t].reduce((n, ch) => n + (ch === ' ' ? 0.6 : lineH), 0) : 0);
  const top = f0y + fH * 0.09, bottom = f0y + fH * 0.91, span = bottom - top;
  const sealK = spec.seal ? 1.5 : 0, gapK = spec.seal ? 0.45 : 0;
  const sfs = Math.min(fH * 0.105, colW * 0.62, span / Math.max(1, glyphs(spec.upper)), span / Math.max(1, glyphs(spec.lower) + gapK + sealK));
  small.x.fillStyle = small.x.strokeStyle = '#fff';
  small.x.textAlign = 'center'; small.x.textBaseline = 'middle';
  small.x.font = `${sfs}px ${KAI}`;
  small.x.lineWidth = sfs * 0.04; small.x.lineJoin = 'round';
  const column = (text: string, x: number, y0: number) => {
    let y = y0;
    for (const ch of text) { if (ch === ' ') { y += sfs * 0.6; continue; } small.x.fillText(ch, x, y + sfs / 2); small.x.strokeText(ch, x, y + sfs / 2); y += sfs * lineH; }
    return y;
  };
  if (spec.upper) column(spec.upper, f0x + fW - colW * 0.55, top);
  const sealX = f0x + colW * 0.55;
  // 下款 hangs low on the left, the seal right under its last character
  const lowerY0 = bottom - (glyphs(spec.lower) + gapK + sealK) * sfs;
  const sealY = (spec.lower ? column(spec.lower, sealX, Math.max(top, lowerY0)) : lowerY0) + gapK * sfs;

  const md = mask.x.getImageData(0, 0, W, H).data, sd = small.x.getImageData(0, 0, W, H).data;
  // rounded bevel: blur the mask and keep it inside the glyph → plateau with soft shoulders
  const bevel = (src: HTMLCanvasElement, px: number) => {
    const b = cnv(W, H); b.x.filter = `blur(${px}px)`; b.x.drawImage(src, 0, 0); b.x.filter = 'none';
    return b.x.getImageData(0, 0, W, H).data;
  };
  const mb = bevel(mask.c, Math.max(1, fs * 0.022)), sb = bevel(small.c, Math.max(0.6, sfs * 0.03));
  // cast shadow of the raised gold on the lacquer (light from above-front): offset, blurred mask
  const sh = cnv(W, H);
  sh.x.filter = `blur(${Math.max(1, fs * 0.018)}px)`;
  sh.x.drawImage(mask.c, fs * 0.006, fs * 0.03);
  sh.x.drawImage(small.c, 0, sfs * 0.05);
  sh.x.filter = 'none';
  const shd = sh.x.getImageData(0, 0, W, H).data;

  const a = A.x.getImageData(0, 0, W, H), h = Hh.x.getImageData(0, 0, W, H), m = M.x.getImageData(0, 0, W, H);
  const ad = a.data, hd = h.data, mmd = m.data;
  // gold leaf: warm, slightly uneven (leaf squares + rub-through at the shoulders)
  const leaf = cnv(64, 64);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { leaf.x.fillStyle = `rgba(0,0,0,${rnd() * 0.12})`; leaf.x.fillRect(x * 8, y * 8, 8, 8); }
  const ld = leaf.x.getImageData(0, 0, 64, 64).data;
  const leafPx = Math.max(6, Math.round(fs * 0.12));
  for (let i = 0, p = 0; p < W * H; p++, i += 4) {
    const x = p % W, y = (p / W) | 0;
    // ground: darken under the cast shadow
    const s = shd[i] / 255;
    if (s > 0.004) { const k = 1 - s * 0.6; ad[i] *= k; ad[i + 1] *= k; ad[i + 2] *= k; }
    const mainM = md[i] / 255, smallM = sd[i] / 255;
    const cov = Math.max(mainM, smallM);
    if (cov < 0.004) continue;
    const isMain = mainM >= smallM;
    const bv = isMain ? mb[i] / 255 : sb[i] / 255;
    const shoulder = smoothstep(0.15, 0.85, bv);              // 0 at the glyph edge, 1 on the plateau
    const height = isMain ? cov * (0.25 + 0.75 * shoulder) : cov * (0.18 + 0.3 * shoulder);
    const v = Math.max(hd[i], Math.round(height * 255));
    hd[i] = hd[i + 1] = hd[i + 2] = v;
    // colour: leaf squares, brighter rub-through on the shoulders, darker in the leaf seams
    const li = (((y / leafPx) | 0) % 8 * 8 + (((x / leafPx) | 0) % 8)) * 4;
    const seam = ld[li + 3] / 255;
    const wear = (1 - shoulder) * 0.25;
    const base = [214, 168, 82];
    const gr = base[0] * (1 - seam) + 255 * wear * 0.2, gg = base[1] * (1 - seam) + 200 * wear * 0.2, gb = base[2] * (1 - seam * 0.8);
    ad[i] = ad[i] * (1 - cov) + gr * cov; ad[i + 1] = ad[i + 1] * (1 - cov) + gg * cov; ad[i + 2] = ad[i + 2] * (1 - cov) + gb * cov;
    // roughness: glossy leaf, a little rougher at the worn shoulders; metalness high
    const rough = 70 + seam * 120 + (1 - shoulder) * 30;
    mmd[i + 1] = mmd[i + 1] * (1 - cov) + rough * cov;
    mmd[i + 2] = mmd[i + 2] * (1 - cov) + 235 * cov;
  }
  // seal: vermilion square, characters cut out (陰文), flat paint
  if (spec.seal) {
    const ss = sfs * 1.5;
    const sx0 = sealX - ss / 2, sy0 = Math.min(sealY, bottom - ss);
    const sealC = cnv(Math.ceil(ss), Math.ceil(ss));
    sealC.x.fillStyle = '#a5321f'; sealC.x.fillRect(0, 0, ss, ss);
    sealC.x.globalCompositeOperation = 'destination-out';
    const sc = [...spec.seal];
    const n = sc.length <= 2 ? 1 : 2, rows = Math.ceil(sc.length / n);
    sealC.x.font = `${ss / Math.max(rows, 2) * 0.86}px ${KAI}`; sealC.x.textAlign = 'center'; sealC.x.textBaseline = 'middle';
    sc.forEach((ch, k) => {
      const col = n === 1 ? 0 : 1 - Math.floor(k / rows), row = k % rows;
      const cx = n === 1 ? ss / 2 : ss * (0.27 + col * 0.46), cyy = ss * (rows === 1 ? 0.5 : 0.27 + row * 0.46);
      sealC.x.fillText(ch, cx, cyy);
    });
    sealC.x.globalCompositeOperation = 'source-over';
    sealC.x.strokeStyle = 'rgba(165,50,31,1)'; sealC.x.lineWidth = ss * 0.07; sealC.x.strokeRect(0, 0, ss, ss);
    a.data.set(ad); A.x.putImageData(a, 0, 0);
    A.x.globalAlpha = 0.92; A.x.drawImage(sealC.c, sx0, sy0); A.x.globalAlpha = 1;
    M.x.putImageData(m, 0, 0);
    M.x.fillStyle = 'rgba(255,170,0,1)'; M.x.globalCompositeOperation = 'source-over';
    M.x.save(); M.x.beginPath(); M.x.rect(sx0, sy0, ss, ss); M.x.clip(); M.x.fillRect(sx0, sy0, ss, ss); M.x.restore();
    Hh.x.putImageData(h, 0, 0);
  } else {
    A.x.putImageData(a, 0, 0); M.x.putImageData(m, 0, 0); Hh.x.putImageData(h, 0, 0);
  }
  // fine dust speckle on everything
  {
    const d = A.x.getImageData(0, 0, W, H);
    for (let i = 0; i < d.data.length; i += 4) { const n = (rnd() - 0.5) * 7; d.data[i] += n; d.data[i + 1] += n; d.data[i + 2] += n; }
    A.x.putImageData(d, 0, 0);
  }
  // ornaments in the band get a softer, lower relief than the characters
  const nrm = heightToNormal(Hh.c, 5.2 * (res / 2048), false);
  const map = canvasTex(A.c, true, false, 8);
  const normal = canvasTex(nrm, false, false, 8);
  const rm = canvasTex(M.c, false, false, 8);
  for (const t of [map, normal, rm]) { t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; }
  return { map, normal, rm };
}

/** frame profile: [inset from the outer edge (m), height above the back (m), material] — consecutive rings are joined. */
type Ring = [number, number, 'lacq' | 'gilt' | 'face'];
function profile(spec: PlaqueSpec): Ring[] {
  const D = spec.depth, fw = spec.h * FRAME_RATIO;
  return [
    [0, 0, 'lacq'],
    [0, D - 0.022, 'lacq'],
    [0.004, D - 0.012, 'gilt'],
    [0.012, D - 0.004, 'gilt'],
    [0.022, D, 'gilt'],
    [0.03, D - 0.004, 'gilt'],
    [0.034, D - 0.014, 'gilt'],
    [0.036, D - 0.014, 'lacq'],
    [fw - 0.03, D - 0.014, 'face'],         // carved band (textured)
    [fw - 0.028, D - 0.008, 'gilt'],
    [fw - 0.022, D - 0.003, 'gilt'],
    [fw - 0.015, D - 0.003, 'gilt'],
    [fw - 0.01, D - 0.01, 'gilt'],
    [fw - 0.007, D - 0.034, 'lacq'],
    [fw, D - 0.05, 'lacq'],                 // the recessed field sits at D − 0.05
  ];
}

/** Build the plaque in local space: origin at the bottom-back edge centre, x right, y up, front face toward +z. */
function plaqueGeometry(spec: PlaqueSpec) {
  const W = spec.w, H = spec.h;
  const P = profile(spec);
  const groups: Record<'lacq' | 'gilt' | 'face', number[]> = { lacq: [], gilt: [], face: [] };
  const uvs: Record<'lacq' | 'gilt' | 'face', number[]> = { lacq: [], gilt: [], face: [] };
  const ring = (d: number, z: number): THREE.Vector3[] => [
    new THREE.Vector3(-W / 2 + d, d, z), new THREE.Vector3(W / 2 - d, d, z),
    new THREE.Vector3(W / 2 - d, H - d, z), new THREE.Vector3(-W / 2 + d, H - d, z),
  ];
  const push = (key: 'lacq' | 'gilt' | 'face', ...vs: THREE.Vector3[]) => {
    for (const v of vs) { groups[key].push(v.x, v.y, v.z); uvs[key].push(v.x / W + 0.5, v.y / H); }
  };
  for (let i = 0; i < P.length - 1; i++) {
    const a = ring(P[i][0], P[i][1]), b = ring(P[i + 1][0], P[i + 1][1]);
    const key = P[i + 1][2];
    for (let k = 0; k < 4; k++) {
      const k1 = (k + 1) % 4;
      // outward → inward rings, CCW seen from the front
      push(key, a[k], a[k1], b[k1], a[k], b[k1], b[k]);
    }
  }
  // recessed field
  const fd = P[P.length - 1][0], fz = P[P.length - 1][1];
  const f = ring(fd, fz);
  push('face', f[0], f[1], f[2], f[0], f[2], f[3]);
  // back
  const bk = ring(0, 0);
  push('lacq', bk[0], bk[2], bk[1], bk[0], bk[3], bk[2]);
  const out: Partial<Record<'lacq' | 'gilt' | 'face', THREE.BufferGeometry>> = {};
  for (const key of ['lacq', 'gilt', 'face'] as const) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(groups[key], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs[key], 2));
    g.computeVertexNormals();
    out[key] = g;
  }
  return out as Record<'lacq' | 'gilt' | 'face', THREE.BufferGeometry>;
}

export interface PlaqueMount {
  /** world (fold-content) position of the bottom-back edge centre */
  bottomBack: THREE.Vector3;
  /** iron tie-rods from the two top-back corners to these points (x is taken from the corner) */
  rodTo?: { y: number; z: number; x?: number };
  /** small wooden brackets under the bottom edge (resting on a beam) */
  brackets?: boolean;
  name?: string;
}

export interface Plaque { group: THREE.Group; face: THREE.Mesh; spec: PlaqueSpec; normalWorld: () => THREE.Vector3 }

export function buildPlaque(spec: PlaqueSpec, mount: PlaqueMount, mobile: boolean, seed = 7): Plaque {
  const s = sharedMats();
  const tex = paint(spec, mobile ? 1024 : 2048, seed);
  const faceMat = patchIntroMat(new THREE.MeshStandardMaterial({
    map: tex.map, normalMap: tex.normal, normalScale: new THREE.Vector2(1, 1),
    roughnessMap: tex.rm, metalnessMap: tex.rm, roughness: 1, metalness: 1, envMapIntensity: 2.2,
  }));
  const frameCol = spec.ground === 'black' ? '#5a1a12' : '#24170f';
  const geo = plaqueGeometry(spec);
  const group = new THREE.Group();
  group.name = mount.name ?? 'plaque';
  const tiltG = new THREE.Group();
  tiltG.rotation.x = THREE.MathUtils.degToRad(spec.tilt); // +x rotation: the top edge (local +y) swings toward +z (the viewer)
  group.position.copy(mount.bottomBack);
  group.add(tiltG);
  const mk = (g: THREE.BufferGeometry, m: THREE.Material, name: string) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.name = name; mesh.castShadow = true; mesh.receiveShadow = true;
    tiltG.add(mesh);
    return mesh;
  };
  const face = mk(geo.face, faceMat, `${group.name}:face`);
  face.receiveShadow = false; // the tilted field shows shadow-map acne; the eave above shades it little anyway
  mk(geo.lacq, lacq(frameCol), `${group.name}:frame`);
  mk(geo.gilt, s.gilt, `${group.name}:gilt`);
  group.updateMatrixWorld(true);
  const local = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyEuler(tiltG.rotation).add(mount.bottomBack);
  if (mount.rodTo) {
    for (const sx of [-1, 1]) {
      const x = sx * (spec.w / 2 - 0.22);
      const a = local(x, spec.h - 0.02, 0.01).sub(mount.bottomBack);
      const b = new THREE.Vector3(mount.rodTo.x !== undefined ? sx * mount.rodTo.x : x, mount.rodTo.y, mount.rodTo.z).sub(mount.bottomBack);
      const len = a.distanceTo(b);
      const rod = new THREE.CylinderGeometry(0.008, 0.008, len, 6).translate(0, len / 2, 0);
      rod.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize())).translate(a.x, a.y, a.z);
      const m = new THREE.Mesh(rod, s.iron); m.name = `${group.name}:rod`;
      group.add(m);
      // a small ring eye on the plaque top
      const eye = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.005, 6, 12).rotateY(Math.PI / 2).translate(a.x, a.y + 0.012, a.z), s.iron);
      group.add(eye);
    }
  }
  if (mount.brackets) {
    for (const sx of [-1, 1]) {
      const x = sx * (spec.w / 2 - 0.3);
      const br = new THREE.BoxGeometry(0.07, 0.05, 0.14).translate(x, -0.022, 0.05);
      const m = new THREE.Mesh(br, lacq(frameCol)); m.castShadow = true; m.name = `${group.name}:bracket`;
      group.add(m);
    }
  }
  const normalWorld = () => new THREE.Vector3(0, 0, 1).applyQuaternion(face.getWorldQuaternion(new THREE.Quaternion()));
  return { group, face, spec, normalWorld };
}

/** bottom-back point that puts the plaque's centre at `c` for the given tilt */
export function bottomBackFromCenter(spec: PlaqueSpec, c: THREE.Vector3) {
  const off = new THREE.Vector3(0, spec.h / 2, spec.depth / 2).applyEuler(new THREE.Euler(THREE.MathUtils.degToRad(spec.tilt), 0, 0));
  return c.clone().sub(off);
}

