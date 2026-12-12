import * as THREE from 'three';
import { patchIntroMat } from '../materials';
import { canvasTex, heightToNormal } from '../pbr';
import { KAI } from '../kai';
import { lathe } from './craft';
import type { AltarInfo } from './interior';

// 供桌 details at real scale (metres):
//  頂桌 — a pair of red candles (Ø 6 cm × 30 cm) on turned brass 燭台 with drip pans: wax runs, a melt pool, wick,
//         a view-facing flame + soft glow (shader, flickering), and ONE small warm PointLight between them (desktop only).
//  下桌 — 五果 plate (dimpled 橘子 + streaked 蘋果), 壽桃 (pink-tipped buns with two leaves), 紅龜粿 (embossed 龜甲 + 壽,
//         on banana-leaf squares), 三杯茶 (thin porcelain, blue rim line) on a lacquer tray, and a 線裝《明聖經》 (indigo
//         cover, title slip, four-hole stitching on the right-hand spine).

function cnv(w: number, h: number) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  return { c, x: c.getContext('2d', { willReadFrequently: true })! };
}
function mulberry(seed: number) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const rnd = mulberry(5150);
const R = (a: number, b: number) => a + (b - a) * rnd();
const std = (p: THREE.MeshStandardMaterialParameters) => patchIntroMat(new THREE.MeshStandardMaterial(p));

// ------------------------------------------------------------------ textures
function peelTex() {
  const S = 256;
  const { c, x } = cnv(S, S), { c: h, x: hx } = cnv(S, S);
  x.fillStyle = '#d27a28'; x.fillRect(0, 0, S, S);
  hx.fillStyle = '#909090'; hx.fillRect(0, 0, S, S);
  for (let i = 0; i < 3200; i++) {
    const px = R(0, S), py = R(0, S), r = R(0.8, 2.2);
    hx.fillStyle = `rgba(0,0,0,${R(0.25, 0.6)})`; hx.beginPath(); hx.arc(px, py, r, 0, 7); hx.fill();
    x.fillStyle = `rgba(${rnd() > 0.5 ? '235,150,60' : '170,90,20'},${R(0.1, 0.3)})`; x.fillRect(px, py, 2, 2);
  }
  // stem-end greenish tint at the top of the v range
  const g = x.createLinearGradient(0, 0, 0, S * 0.18); g.addColorStop(0, 'rgba(120,120,40,0.45)'); g.addColorStop(1, 'rgba(120,120,40,0)');
  x.fillStyle = g; x.fillRect(0, 0, S, S * 0.18);
  return { map: canvasTex(c, true), normal: canvasTex(heightToNormal(h, 1.6), false) };
}
function appleTex() {
  const W = 256, H = 128;
  const { c, x } = cnv(W, H);
  x.fillStyle = '#9a2a1f'; x.fillRect(0, 0, W, H);
  // yellow-green ground showing through on one side
  const g = x.createLinearGradient(0, 0, W, 0);
  g.addColorStop(0, 'rgba(200,170,70,0.55)'); g.addColorStop(0.3, 'rgba(200,170,70,0)'); g.addColorStop(0.75, 'rgba(200,170,70,0)'); g.addColorStop(1, 'rgba(200,170,70,0.55)');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // vertical streaks + lenticels
  for (let i = 0; i < 160; i++) { x.fillStyle = `rgba(${rnd() > 0.5 ? '120,20,15' : '200,80,50'},${R(0.15, 0.35)})`; x.fillRect(R(0, W), R(0, H * 0.2), R(1, 3), R(H * 0.4, H)); }
  for (let i = 0; i < 300; i++) { x.fillStyle = 'rgba(230,200,140,0.5)'; x.fillRect(R(0, W), R(0, H), 1, 1); }
  return canvasTex(c, true);
}
function bunTex() {
  const { c, x } = cnv(16, 128);
  const g = x.createLinearGradient(0, 128, 0, 0); // v = 0 base → v = 1 tip
  g.addColorStop(0, '#ece2d2'); g.addColorStop(0.45, '#eedcce'); g.addColorStop(0.68, '#e7a99c'); g.addColorStop(0.86, '#d97a7c'); g.addColorStop(1, '#c9545e');
  x.fillStyle = g; x.fillRect(0, 0, 16, 128);
  return canvasTex(c, true, false);
}
function tortoiseTex() {
  const S = 256;
  const { c, x } = cnv(S, S), { c: h, x: hx } = cnv(S, S);
  x.fillStyle = '#a3261e'; x.fillRect(0, 0, S, S);
  hx.fillStyle = '#a0a0a0'; hx.fillRect(0, 0, S, S);
  // carved mould pattern: an oval rim, a central hexagon with 壽, six hexagons around it, scalloped border
  const hex = (cx: number, cy: number, r: number) => { x.beginPath(); hx.beginPath(); for (let k = 0; k <= 6; k++) { const a = Math.PI / 6 + k * Math.PI / 3; const px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r * 0.86; if (k) { x.lineTo(px, py); hx.lineTo(px, py); } else { x.moveTo(px, py); hx.moveTo(px, py); } } };
  x.strokeStyle = 'rgba(60,8,6,0.75)'; hx.strokeStyle = '#202020'; x.lineWidth = hx.lineWidth = 7;
  const r = S * 0.14;
  hex(S / 2, S / 2, r); x.stroke(); hx.stroke();
  for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; hex(S / 2 + Math.cos(a) * r * 1.75, S / 2 + Math.sin(a) * r * 1.5, r * 0.8); x.stroke(); hx.stroke(); }
  x.beginPath(); hx.beginPath(); x.ellipse(S / 2, S / 2, S * 0.45, S * 0.43, 0, 0, 7); hx.ellipse(S / 2, S / 2, S * 0.45, S * 0.43, 0, 0, 7); x.stroke(); hx.stroke();
  for (let k = 0; k < 28; k++) { const a = k / 28 * Math.PI * 2; x.beginPath(); hx.beginPath(); x.arc(S / 2 + Math.cos(a) * S * 0.47, S / 2 + Math.sin(a) * S * 0.45, 5, 0, 7); hx.arc(S / 2 + Math.cos(a) * S * 0.47, S / 2 + Math.sin(a) * S * 0.45, 5, 0, 7); x.fill(); hx.fillStyle = '#d0d0d0'; hx.fill(); }
  x.font = hx.font = `${r * 1.15}px ${KAI}`; x.textAlign = hx.textAlign = 'center'; x.textBaseline = hx.textBaseline = 'middle';
  x.fillStyle = 'rgba(70,10,8,0.7)'; x.fillText('壽', S / 2, S / 2 + 2);
  hx.fillStyle = '#e8e8e8'; hx.fillText('壽', S / 2, S / 2 + 2);
  // shiny oiled surface: a few lighter blotches
  for (let i = 0; i < 40; i++) { x.fillStyle = `rgba(230,110,90,${R(0.03, 0.1)})`; x.beginPath(); x.arc(R(0, S), R(0, S), R(6, 26), 0, 7); x.fill(); }
  const blur = cnv(S, S); blur.x.filter = 'blur(2px)'; blur.x.drawImage(h, 0, 0);
  return { map: canvasTex(c, true, false), normal: canvasTex(heightToNormal(blur.c, 2.2, false), false, false) };
}
function cupTex() {
  const { c, x } = cnv(64, 128);
  x.fillStyle = '#f2eee4'; x.fillRect(0, 0, 64, 128);
  // v ↑ along the lathe profile: a thin cobalt line under the outer rim, a hair line near the foot
  x.fillStyle = '#2f4a7a'; x.fillRect(0, 128 * 0.47, 64, 3);
  x.fillStyle = 'rgba(47,74,122,0.7)'; x.fillRect(0, 128 * 0.9, 64, 2);
  return canvasTex(c, true, false);
}
function sutraTex() {
  const W = 340, H = 520; // 17 × 26 cm at 20 px/cm
  const { c, x } = cnv(W, H), { c: h, x: hx } = cnv(W, H);
  x.fillStyle = '#2b3344'; x.fillRect(0, 0, W, H);
  hx.fillStyle = '#808080'; hx.fillRect(0, 0, W, H);
  // silk weave
  for (let i = 0; i < H; i += 2) { x.fillStyle = `rgba(255,255,255,${R(0.01, 0.04)})`; x.fillRect(0, i, W, 1); }
  for (let i = 0; i < W; i += 2) { x.fillStyle = `rgba(0,0,0,${R(0.02, 0.05)})`; x.fillRect(i, 0, 1, H); }
  // title slip: top-left (spine on the right, read right → left)
  const sx = 26, sy = 22, sw = 62, sh = 300;
  x.fillStyle = '#e9dfc6'; x.fillRect(sx, sy, sw, sh);
  x.strokeStyle = '#8c3b2b'; x.lineWidth = 2; x.strokeRect(sx + 5, sy + 5, sw - 10, sh - 10);
  hx.fillStyle = '#9a9a9a'; hx.fillRect(sx, sy, sw, sh);
  x.fillStyle = '#1e1a16'; x.font = `${sw * 0.62}px ${KAI}`; x.textAlign = 'center'; x.textBaseline = 'middle';
  [...'關聖帝君明聖經'].forEach((ch, i) => x.fillText(ch, sx + sw / 2, sy + 30 + i * 40));
  // four-hole stitching along the right edge (holes 1.2 cm in from the spine)
  const holeX = W - 24;
  const holes = [0.1, 0.36, 0.64, 0.9].map(v => v * H);
  x.strokeStyle = '#d9d2c2'; hx.strokeStyle = '#f0f0f0'; x.lineWidth = hx.lineWidth = 3;
  for (const y of holes) {
    x.beginPath(); x.moveTo(holeX, y); x.lineTo(W, y); x.stroke();
    hx.beginPath(); hx.moveTo(holeX, y); hx.lineTo(W, y); hx.stroke();
    x.fillStyle = '#141414'; x.beginPath(); x.arc(holeX, y, 2.6, 0, 7); x.fill();
  }
  x.beginPath(); x.moveTo(holeX, holes[0]); x.lineTo(holeX, holes[3]); x.stroke();
  hx.beginPath(); hx.moveTo(holeX, holes[0]); hx.lineTo(holeX, holes[3]); hx.stroke();
  // corner wear
  for (const [cx, cy] of [[0, 0], [W, 0], [0, H], [W, H]]) { const g = x.createRadialGradient(cx, cy, 0, cx, cy, 40); g.addColorStop(0, 'rgba(150,150,140,0.25)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, W, H); }
  return { map: canvasTex(c, true, false), normal: canvasTex(heightToNormal(h, 1.2, false), false, false) };
}
function pineappleTex() {
  const W = 256, H = 256;
  const { c, x } = cnv(W, H), { c: h, x: hx } = cnv(W, H);
  x.fillStyle = '#b8862e'; x.fillRect(0, 0, W, H);
  hx.fillStyle = '#404040'; hx.fillRect(0, 0, W, H);
  // diamond 'eyes' in a spiral lattice: raised scales with a dark centre and a little bristle
  const cols = 8, rows = 12, cw = W / cols, ch = H / rows;
  for (let r = 0; r < rows; r++) for (let k = 0; k <= cols; k++) {
    const cx = (k + (r % 2) * 0.5) * cw, cy = (r + 0.5) * ch;
    x.beginPath(); hx.beginPath();
    for (const ctx of [x, hx]) { ctx.moveTo(cx, cy - ch * 0.62); ctx.lineTo(cx + cw * 0.5, cy); ctx.lineTo(cx, cy + ch * 0.62); ctx.lineTo(cx - cw * 0.5, cy); ctx.closePath(); }
    const g = x.createRadialGradient(cx, cy - ch * 0.1, 1, cx, cy, cw * 0.55);
    g.addColorStop(0, '#d9a84a'); g.addColorStop(0.7, '#a8762a'); g.addColorStop(1, '#6a4818');
    x.fillStyle = g; x.fill();
    const hg = hx.createRadialGradient(cx, cy, 1, cx, cy, cw * 0.55);
    hg.addColorStop(0, '#f0f0f0'); hg.addColorStop(1, '#505050');
    hx.fillStyle = hg; hx.fill();
    x.fillStyle = '#3a2a14'; x.beginPath(); x.arc(cx, cy + ch * 0.12, cw * 0.08, 0, 7); x.fill();
  }
  // greener toward the crown (canvas top = v 1 = top of the fruit)
  const gg = x.createLinearGradient(0, 0, 0, H * 0.35); gg.addColorStop(0, 'rgba(110,120,50,0.45)'); gg.addColorStop(1, 'rgba(110,120,50,0)');
  x.fillStyle = gg; x.fillRect(0, 0, W, H * 0.35);
  return { map: canvasTex(c, true), normal: canvasTex(heightToNormal(h, 2.4), false) };
}
function pageEdgeTex() {
  const { c, x } = cnv(16, 128);
  x.fillStyle = '#e4d9bf'; x.fillRect(0, 0, 16, 128);
  for (let i = 0; i < 128; i += 2) { x.fillStyle = `rgba(120,100,70,${R(0.05, 0.2)})`; x.fillRect(0, i, 16, 1); }
  return canvasTex(c, true, true);
}

// ------------------------------------------------------------------ flame
const FLAME_VS = /* glsl */`
uniform float uTime, uSeed, uW, uH;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 c = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  float y = uv.y;
  float sway = (sin(uTime * 6.3 + uSeed) * 0.6 + sin(uTime * 11.7 + uSeed * 1.7) * 0.4) * 0.12 * y * y;
  c.x += (position.x + sway) * uW;
  c.y += position.y * uH;
  gl_Position = projectionMatrix * c;
}`;
const FLAME_FS = /* glsl */`
uniform float uTime, uSeed, uOn, uGlow;
varying vec2 vUv;
void main() {
  float flick = 0.86 + 0.08 * sin(uTime * 17.0 + uSeed) + 0.06 * sin(uTime * 7.1 + uSeed * 3.0);
  if (uGlow > 0.5) {
    float d = length(vUv - 0.5) * 2.0;
    float a = pow(max(0.0, 1.0 - d), 2.2) * 0.32 * uOn * flick;
    gl_FragColor = vec4(vec3(1.0, 0.62, 0.3) * a, 1.0);
    return;
  }
  vec2 p = vUv - vec2(0.5, 0.0);
  float y = vUv.y;
  // teardrop: widest at ~28 % height, pointed tip
  float w = 0.44 * pow(sin(3.14159 * pow(clamp(y, 0.0, 1.0), 0.62)), 0.9);
  float edge = abs(p.x) / max(w, 1e-3);
  float body = 1.0 - smoothstep(0.55, 1.0, edge);
  body *= smoothstep(0.0, 0.08, y) * (1.0 - smoothstep(0.86, 1.0, y));
  float core = (1.0 - smoothstep(0.0, 0.55, edge)) * smoothstep(0.12, 0.3, y) * (1.0 - smoothstep(0.45, 0.8, y));
  vec3 col = mix(vec3(1.0, 0.45, 0.12), vec3(1.0, 0.82, 0.5), smoothstep(0.1, 0.5, y) * 0.6);
  col = mix(col, vec3(1.0, 0.96, 0.85), core);
  col = mix(col, vec3(0.35, 0.45, 1.0), (1.0 - smoothstep(0.02, 0.16, y)) * 0.55); // blue root
  float a = body * uOn * flick;
  gl_FragColor = vec4(col * a * 1.6, 1.0);
}`;

export interface Offerings {
  /** flame positions (fold-content coordinates) */
  flames: THREE.Vector3[];
  /** per-frame: candle flicker + light; `on` = interior lighting factor 0–1 */
  update(time: number, on: number, reduced: boolean): void;
  light: THREE.PointLight | null;
}

export function buildOfferings(content: THREE.Group, altar: AltarInfo, mobile: boolean): Offerings {
  const { ty1, tz1, ty2, tz2 } = altar;
  const T = ty2, Z = tz2;
  const add = (g: THREE.BufferGeometry, m: THREE.Material, cast = true) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = cast; mesh.receiveShadow = true;
    content.add(mesh);
    return mesh;
  };
  const merge = (list: THREE.BufferGeometry[]) => {
    // all parts here are non-indexed-compatible simple geometries
    const nonIdx = list.map(g => (g.index ? g.toNonIndexed() : g));
    for (const g of nonIdx) for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    let count = 0; for (const g of nonIdx) count += g.attributes.position.count;
    const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), uv = new Float32Array(count * 2);
    let o = 0;
    for (const g of nonIdx) {
      pos.set(g.attributes.position.array as Float32Array, o * 3);
      nor.set(g.attributes.normal.array as Float32Array, o * 3);
      if (g.attributes.uv) uv.set(g.attributes.uv.array as Float32Array, o * 2);
      o += g.attributes.position.count;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    return out;
  };

  // ---- materials ----
  const brass = std({ color: '#b08a4a', metalness: 0.85, roughness: 0.38, envMapIntensity: 1.4 });
  const wax = std({ color: '#8a2318', roughness: 0.45, metalness: 0 });
  const waxDrip = std({ color: '#962a1d', roughness: 0.32, metalness: 0 });
  const wick = std({ color: '#1a1410', roughness: 0.9 });
  const peel = peelTex();
  const orange = std({ map: peel.map, normalMap: peel.normal, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.48 });
  const apple = std({ map: appleTex(), roughness: 0.36 });
  const stem = std({ color: '#4a3a24', roughness: 0.8 });
  const leafG = std({ color: '#4e6a34', roughness: 0.6, side: THREE.DoubleSide });
  const bun = std({ map: bunTex(), roughness: 0.75 });
  const tt = tortoiseTex();
  const tortoise = std({ map: tt.map, normalMap: tt.normal, normalScale: new THREE.Vector2(2.0, 2.0), roughness: 0.34 });
  const banana = std({ color: '#3f5a2c', roughness: 0.55, side: THREE.DoubleSide });
  const porcelain = std({ map: cupTex(), roughness: 0.22, metalness: 0 });
  const tea = std({ color: '#7a4a1c', roughness: 0.08, metalness: 0 });
  const lacquerTray = std({ color: '#5a1912', roughness: 0.32 });
  const plateMat = std({ color: '#efe9dc', roughness: 0.3 });
  const goldPlate = std({ color: '#b39050', metalness: 0.8, roughness: 0.4 });
  const st = sutraTex();
  const cover = std({ map: st.map, normalMap: st.normal, roughness: 0.82 });
  const pages = std({ map: pageEdgeTex(), roughness: 0.95 });
  const redCloth = std({ color: '#7d2219', roughness: 0.9 });

  const plate = (r: number, x: number, z: number, m: THREE.Material, y = T) =>
    add(lathe([[0, 0], [r * 0.42, 0], [r * 0.4, 0.008], [r * 0.5, 0.01], [r * 0.92, 0.018], [r, 0.026], [r * 0.97, 0.028], [r * 0.9, 0.022], [r * 0.45, 0.014], [0, 0.014]], 28, x, y, z), m);

  // ================= 頂桌: candles =================
  const flames: THREE.Vector3[] = [];
  const flameMeshes: THREE.Mesh[] = [];
  const holderProfile: [number, number][] = [
    [0, 0], [0.085, 0], [0.09, 0.012], [0.075, 0.026], [0.04, 0.05], [0.026, 0.09], [0.034, 0.11], [0.022, 0.14], [0.02, 0.27],
    [0.032, 0.29], [0.02, 0.31], [0.022, 0.325], [0.075, 0.34], [0.09, 0.352], [0.088, 0.362], [0.07, 0.356], [0.026, 0.352], [0.018, 0.37], [0, 0.37],
  ];
  const candleH = 0.3, candleR = 0.03;
  for (const s of [-1, 1]) {
    const x = s * 1.05, z = tz1 + 0.05;
    add(lathe(holderProfile, mobile ? 18 : 28, x, ty1, z), brass);
    const y0 = ty1 + 0.355;
    // candle body: slight taper, a melted, uneven top with a raised lip
    const body = lathe([[0, 0], [candleR, 0], [candleR * 0.99, candleH * 0.7], [candleR * 0.97, candleH - 0.012], [candleR * 1.02, candleH - 0.004], [candleR * 0.9, candleH], [candleR * 0.5, candleH - 0.008], [0, candleH - 0.01]], mobile ? 16 : 24, x, y0, z);
    add(body, wax);
    // wax runs: capsules hugging the side, longest ones pooling in the drip pan
    const drips: THREE.BufferGeometry[] = [];
    const n = mobile ? 4 : 7;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + R(-0.3, 0.3);
      const len = R(0.03, k % 3 === 0 ? 0.22 : 0.1);
      const r = R(0.0035, 0.0055);
      const g = new THREE.CapsuleGeometry(r, len, 3, 6).scale(1, 1, 0.7);
      g.rotateY(-a).translate(x + Math.cos(a) * (candleR + r * 0.3), y0 + candleH - 0.006 - len / 2, z + Math.sin(a) * (candleR + r * 0.3));
      drips.push(g);
      if (len > 0.18) drips.push(new THREE.SphereGeometry(0.012, 8, 6).scale(1.4, 0.35, 1.2).translate(x + Math.cos(a) * 0.045, y0 + 0.002, z + Math.sin(a) * 0.045));
    }
    drips.push(new THREE.TorusGeometry(candleR * 0.93, 0.004, 5, 20).rotateX(Math.PI / 2).translate(x, y0 + candleH - 0.003, z));
    add(merge(drips), waxDrip, false);
    add(new THREE.CylinderGeometry(0.0012, 0.0016, 0.014, 5).translate(x, y0 + candleH - 0.004, z).rotateZ(0), wick, false);
    const fp = new THREE.Vector3(x, y0 + candleH + 0.004, z);
    flames.push(fp);
    for (const glow of [1, 0]) {
      const m = new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uSeed: { value: s * 3.7 + glow }, uOn: { value: 0 }, uGlow: { value: glow }, uW: { value: glow ? 0.16 : 0.016 }, uH: { value: glow ? 0.16 : 0.05 } },
        vertexShader: FLAME_VS, fragmentShader: FLAME_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      });
      const g = new THREE.PlaneGeometry(1, 1).translate(0, glow ? 0 : 0.5, 0);
      const mesh = new THREE.Mesh(g, m);
      mesh.position.copy(fp).add(new THREE.Vector3(0, glow ? 0.02 : 0, 0));
      mesh.frustumCulled = false;
      mesh.renderOrder = 3;
      content.add(mesh);
      flameMeshes.push(mesh);
    }
  }
  // one small warm light between the two candles (desktop only; mobile relies on the glow sprites)
  let light: THREE.PointLight | null = null;
  if (!mobile) {
    light = new THREE.PointLight('#ffb468', 0, 2.4, 2);
    light.position.set(0, ty1 + 0.72, tz1 + 0.3);
    content.add(light);
  }

  // ================= 下桌 =================
  // a 線裝《關聖帝君明聖經》 on a red cloth: page block + indigo covers + stitching thread over the spine edge
  {
    const x = -1.17, z = Z + 0.03, ry = 0.12, w = 0.17, d = 0.26, th = 0.014;
    add(new THREE.BoxGeometry(0.3, 0.004, 0.32).rotateY(ry - 0.05).translate(x, T + 0.002, z), redCloth, false);
    const grp = new THREE.Group(); grp.position.set(x, T + 0.004, z); grp.rotation.y = ry; content.add(grp);
    const pg = new THREE.Mesh(new THREE.BoxGeometry(w - 0.004, th - 0.003, d - 0.006).translate(0, th / 2, 0), pages);
    pg.castShadow = pg.receiveShadow = true; grp.add(pg);
    // covers: the top one carries the title slip + stitching texture (planar on its top face)
    const coverG = new THREE.BoxGeometry(w, 0.0015, d);
    const uv = coverG.attributes.uv as THREE.BufferAttribute, p = coverG.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, -p.getZ(i) / d + 0.5);
    const top = new THREE.Mesh(coverG.clone().translate(0, th, 0), cover); top.castShadow = true; top.receiveShadow = true; grp.add(top);
    const bot = new THREE.Mesh(coverG.clone().translate(0, 0.0008, 0), cover); bot.receiveShadow = true; grp.add(bot);
    // thread loops around the spine edge (right side, +x)
    const thread = std({ color: '#d9d2c2', roughness: 0.8 });
    for (const v of [0.1, 0.36, 0.64, 0.9]) {
      const zz = (v - 0.5) * d;
      grp.add(new THREE.Mesh(new THREE.BoxGeometry(0.0016, th + 0.002, 0.0016).translate(w / 2 + 0.0008, th / 2, zz), thread));
      grp.add(new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.0016, 0.0016).translate(w / 2 - 0.006, -0.0002, zz), thread));
    }
  }
  // 鳳梨 (旺來) on a small gilt plate — the tallest offering: lattice of raised 'eyes' + an arching crown
  {
    const x = -0.86, z = Z - 0.16;
    plate(0.12, x, z, goldPlate);
    const pt = pineappleTex();
    const body = std({ map: pt.map, normalMap: pt.normal, normalScale: new THREE.Vector2(1.4, 1.4), roughness: 0.6 });
    const crownMat = std({ color: '#55663f', roughness: 0.55, side: THREE.DoubleSide });
    const by = T + 0.024;
    add(lathe([[0, 0], [0.04, 0.004], [0.062, 0.03], [0.072, 0.08], [0.07, 0.13], [0.058, 0.17], [0.034, 0.192], [0, 0.198]], 24, x, by, z), body);
    const leaves: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 18; i++) {
      const a = i * 2.4, ring = i / 18;
      const len = 0.09 + (1 - ring) * 0.07 + R(-0.01, 0.01);
      const lf = new THREE.ConeGeometry(0.011, len, 3, 4).scale(1, 1, 0.3).translate(0, len / 2, 0);
      // arch outward: bend the upper vertices
      const p = lf.attributes.position as THREE.BufferAttribute;
      for (let k = 0; k < p.count; k++) { const yy = p.getY(k) / len; p.setX(k, p.getX(k) + yy * yy * len * 0.35); }
      lf.computeVertexNormals();
      lf.rotateZ(-(0.15 + ring * 0.05) - (1 - ring) * 0.35).rotateY(a).translate(x, by + 0.19, z);
      leaves.push(lf);
    }
    add(merge(leaves), crownMat);
  }
  // 五果: dimpled oranges + streaked apples on a gilt plate, pyramid-stacked
  {
    const x = -0.5, z = Z - 0.02;
    plate(0.15, x, z, goldPlate);
    const y = T + 0.022;
    const fruits: { p: THREE.Vector3; kind: 'o' | 'a'; r: number }[] = [
      { p: new THREE.Vector3(-0.048, 0, -0.045), kind: 'o', r: 0.038 }, { p: new THREE.Vector3(0.05, 0, -0.04), kind: 'a', r: 0.04 },
      { p: new THREE.Vector3(-0.045, 0, 0.05), kind: 'a', r: 0.04 }, { p: new THREE.Vector3(0.05, 0, 0.048), kind: 'o', r: 0.038 },
      { p: new THREE.Vector3(0.0, 0.058, 0.004), kind: 'o', r: 0.037 },
    ];
    for (const f of fruits) {
      const c = new THREE.Vector3(x + f.p.x, y + f.r * 0.9 + f.p.y, z + f.p.z);
      if (f.kind === 'o') {
        add(new THREE.SphereGeometry(f.r, 20, 14).scale(1, 0.9, 1).rotateY(R(0, 6)).translate(c.x, c.y, c.z), orange);
        add(new THREE.CylinderGeometry(0.004, 0.005, 0.004, 6).translate(c.x, c.y + f.r * 0.9, c.z), stem, false);
      } else {
        // apple: lathe with a dimpled top and bottom
        const r = f.r;
        add(lathe([[0, -r * 0.72], [r * 0.45, -r * 0.86], [r * 0.85, -r * 0.6], [r, -r * 0.1], [r * 0.95, r * 0.4], [r * 0.7, r * 0.78], [r * 0.3, r * 0.82], [0, r * 0.68]], 20, c.x, c.y, c.z, R(0, 6)), apple);
        add(new THREE.CylinderGeometry(0.0018, 0.0024, 0.024, 5).rotateZ(0.25).translate(c.x + 0.003, c.y + r * 0.8, c.z), stem, false);
      }
    }
    const lf = new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(0.012, 0.02), new THREE.Vector2(0, 0.045), new THREE.Vector2(-0.012, 0.02)]));
    add(lf.rotateX(-1.1).rotateY(0.8).translate(x + 0.004, y + 0.058 + 0.037 * 1.8, z + 0.006), leafG, false);
  }
  // 紅龜粿 ×3 on banana-leaf squares, porcelain plate
  {
    const x = 0.3, z = Z - 0.13;
    plate(0.15, x, z, plateMat);
    const cakes: [number, number, number, number][] = [[-0.058, 0, -0.035, 0.3], [0.062, 0, -0.02, -0.2], [0.0, 0.03, 0.04, 1.2]];
    for (const [ox, oy, oz, ry] of cakes) {
      const cx = x + ox, cz = z + oz, cy = T + 0.016 + oy;
      add(new THREE.PlaneGeometry(0.11, 0.09).rotateX(-Math.PI / 2).rotateY(ry + 0.4).translate(cx, cy + 0.001, cz), banana, false);
      // oval dome with planar UV (the mould pattern sits on top)
      const g = new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);
      const p = g.attributes.position as THREE.BufferAttribute, uv = g.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) * 0.5 + 0.5, -p.getZ(i) * 0.5 + 0.5);
      g.scale(0.056, 0.028, 0.044).rotateY(ry).translate(cx, cy + 0.002, cz);
      add(g, tortoise);
    }
  }
  // 壽桃 ×4 (three below, one on top), pink tips + two leaves each on the base ones
  {
    const x = 0.63, z = Z + 0.03;
    plate(0.13, x, z, std({ color: '#8e2a1c', roughness: 0.4 }));
    const bunAt = (bx: number, by: number, bz: number, ry: number) => {
      const g = lathe([[0, 0], [0.03, 0], [0.04, 0.012], [0.043, 0.03], [0.038, 0.05], [0.026, 0.066], [0.012, 0.08], [0.004, 0.092], [0, 0.097]], 18, 0, 0, 0);
      // peach cleft: pinch one side
      const p = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) { const px = p.getX(i), pz = p.getZ(i); const a = Math.atan2(pz, px); const k = 1 - 0.12 * Math.exp(-Math.pow(a / 0.35, 2)); p.setX(i, px * k); p.setZ(i, pz * k); }
      g.computeVertexNormals();
      g.rotateZ(0.12).rotateY(ry).translate(bx, by, bz);
      add(g, bun);
      for (const sd of [-1, 1]) {
        const leaf = new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(0.01, 0.018), new THREE.Vector2(0, 0.036), new THREE.Vector2(-0.01, 0.018)]));
        add(leaf.rotateX(-1.25).rotateY(ry + sd * 0.55 + Math.PI).translate(bx, by + 0.004, bz), leafG, false);
      }
    };
    for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2 + 0.4; bunAt(x + Math.cos(a) * 0.05, T + 0.02, z + Math.sin(a) * 0.05, a + Math.PI); }
    bunAt(x, T + 0.02 + 0.058, z, 0.2);
  }
  // 三杯茶 on a lacquer tray: thin-walled porcelain cups (Ø 6 cm × 4.5 cm), tea a few mm below the rim
  {
    const x = 0.97, z = Z + 0.2;
    add(new THREE.BoxGeometry(0.42, 0.016, 0.13).translate(x, T + 0.008, z), lacquerTray);
    add(new THREE.BoxGeometry(0.43, 0.006, 0.14).translate(x, T + 0.019, z), lacquerTray, false);
    for (const dx of [-0.135, 0, 0.135]) {
      const cy = T + 0.022;
      add(lathe([[0, 0.004], [0.016, 0.004], [0.017, 0], [0.019, 0], [0.02, 0.006], [0.026, 0.012], [0.031, 0.03], [0.032, 0.045], [0.0305, 0.046], [0.0295, 0.032], [0.024, 0.016], [0.012, 0.009], [0, 0.009]], mobile ? 18 : 28, x + dx, cy, z), porcelain);
      add(new THREE.CircleGeometry(0.0292, 24).rotateX(-Math.PI / 2).translate(x + dx, cy + 0.038, z), tea, false);
    }
  }

  const update = (time: number, on: number, reduced: boolean) => {
    for (const m of flameMeshes) {
      const u = (m.material as THREE.ShaderMaterial).uniforms;
      u.uTime.value = reduced ? 0 : time;
      u.uOn.value = on;
    }
    if (light) {
      const f = reduced ? 1 : 0.88 + 0.07 * Math.sin(time * 9.1) + 0.05 * Math.sin(time * 15.3 + 1.3);
      light.intensity = 0.9 * on * f;
    }
  };
  return { flames, update, light };
}
