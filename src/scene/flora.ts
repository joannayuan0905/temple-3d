import * as THREE from 'three';
import { L } from '../layout';
import { addWind, patchIntroMat, type Mats } from '../materials';
import { canvasTex, heightToNormal } from '../pbr';
import { BAMBOO_CLUMPS } from './floorplan';
import { Builder } from './geo';
import { lathe } from './craft';
import { makeOrigamiPivot, type FoldGroup } from './temple';

// Courtyard planting, grown in during the intro (origami-clay-fold §4).
//  · 廟埕大樹: a curved, tapering trunk with a buttressed root flare, primary + secondary branches (drawRange growth),
//    and a crown built from ~16 irregular leaf clumps. Each clump is a shell of alpha-tested leaf-spray cards whose
//    normals are domed outward, shaded darker underneath / inside (instance colour) so the crown reads as soft masses.
//  · 竹叢: jointed culms (node ridge + powdery band under each node), gently arching, with drooping leaf sprays.
//  · 陶盆 / 盆栽: thrown terracotta with a rolled lip and throwing rings; two cloud-pruned 羅漢松 beside the hall steps.
// Every plant mesh keeps frustumCulled = false (instances / grown geometry span far beyond their base bounds).

function mulberry(seed: number) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const rnd = mulberry(8821);
const R = (a: number, b: number) => a + (b - a) * rnd();

function cnv(w: number, h: number) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  return { c, x: c.getContext('2d', { willReadFrequently: true })! };
}

// ----------------------------------------------------------------------------------------------- textures
/** leaf-spray card (alpha): 'broad' = small ovate leaves along a twig (榕 / 樟), 'bamboo' = a fan of lanceolate blades, 'pine' = 羅漢松 needles */
function sprayTexture(kind: 'broad' | 'bamboo' | 'pine', size: number) {
  const { c, x } = cnv(size, size);
  const s = size;
  x.lineCap = 'round';
  const leafPath = (len: number, wid: number, tipCurl = 0) => {
    x.beginPath();
    x.moveTo(0, 0);
    x.bezierCurveTo(wid, -len * 0.25, wid * 0.8 + tipCurl, -len * 0.75, tipCurl, -len);
    x.bezierCurveTo(-wid * 0.8 + tipCurl, -len * 0.75, -wid, -len * 0.25, 0, 0);
  };
  const shade = (l: number, sat = 0.38, hue = 95) => `hsl(${hue + R(-8, 8)}, ${sat * 100 + R(-6, 6)}%, ${l + R(-5, 5)}%)`;
  if (kind === 'broad') {
    // three twigs fanning from the bottom centre, each with alternate ovate leaves — fills most of the card
    for (const [ang, lenK] of [[-0.55, 0.8], [0.0, 1.0], [0.6, 0.78]] as const) {
      const pts: [number, number][] = [];
      for (let i = 0; i <= 20; i++) { const t = i / 20; const r = t * s * 0.86 * lenK; const bend = ang + Math.sin(t * 2.2) * 0.12; pts.push([s * 0.5 + Math.sin(bend) * r, s * 0.98 - Math.cos(bend) * r]); }
      x.strokeStyle = '#4a3a2a'; x.lineWidth = s * 0.01;
      x.beginPath(); pts.forEach(([px, py], i) => (i ? x.lineTo(px, py) : x.moveTo(px, py))); x.stroke();
      for (let i = 0; i < 11; i++) {
        const t = 0.12 + (i / 10) * 0.86;
        const [px, py] = pts[Math.round(t * 20)];
        const side = i % 2 ? 1 : -1;
        x.save(); x.translate(px, py); x.rotate(ang + side * R(0.6, 1.1));
        const len = s * R(0.2, 0.27) * (1 - t * 0.3) * (0.8 + lenK * 0.2), wid = len * 0.4;
        leafPath(len, wid, side * len * 0.06);
        x.fillStyle = shade(30 + R(0, 12), 0.3, 80); x.fill();
        x.strokeStyle = 'rgba(22,30,14,0.55)'; x.lineWidth = s * 0.0025; x.stroke(); // crisp leaf margin → layers read apart
        x.strokeStyle = 'rgba(205,210,160,0.3)'; x.lineWidth = s * 0.004;
        x.beginPath(); x.moveTo(0, -len * 0.05); x.lineTo(side * len * 0.04, -len * 0.9); x.stroke();
        x.restore();
      }
    }
  } else if (kind === 'bamboo') {
    // short twig + 6 narrow blades fanning and drooping toward one side
    x.strokeStyle = '#6b6a3c'; x.lineWidth = s * 0.012;
    x.beginPath(); x.moveTo(s * 0.5, s * 0.98); x.quadraticCurveTo(s * 0.5, s * 0.75, s * 0.55, s * 0.55); x.stroke();
    for (let i = 0; i < 7; i++) {
      x.save();
      x.translate(s * (0.5 + i * 0.008), s * (0.92 - i * 0.06));
      x.rotate(-1.25 + i * 0.4 + R(-0.12, 0.12));
      const len = s * R(0.38, 0.48), wid = len * 0.13;
      leafPath(len, wid, len * R(0.06, 0.14));
      x.fillStyle = shade(36 + R(0, 10), 0.3, 78); x.fill();
      x.strokeStyle = 'rgba(28,36,16,0.5)'; x.lineWidth = s * 0.002; x.stroke();
      x.strokeStyle = 'rgba(220,225,170,0.3)'; x.lineWidth = s * 0.003;
      x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(len * 0.02, -len * 0.5, len * 0.1, -len * 0.95); x.stroke();
      x.restore();
    }
  } else {
    // 羅漢松: a twig covered in short strap-like needles, densely spiralled
    x.strokeStyle = '#4a3b2b'; x.lineWidth = s * 0.014;
    x.beginPath(); x.moveTo(s * 0.5, s * 0.98); x.lineTo(s * 0.5, s * 0.12); x.stroke();
    for (let i = 0; i < 70; i++) {
      const t = i / 69;
      x.save(); x.translate(s * 0.5, s * (0.95 - t * 0.82));
      x.rotate((i % 2 ? 1 : -1) * R(0.5, 1.3));
      const len = s * R(0.12, 0.18), wid = len * 0.18;
      leafPath(len, wid);
      x.fillStyle = shade(26 + R(0, 9), 0.3, 100); x.fill();
      x.strokeStyle = 'rgba(14,24,10,0.6)'; x.lineWidth = s * 0.003; x.stroke();
      // pale midrib: each strap-like needle reads on its own instead of a green smear
      x.strokeStyle = 'rgba(190,205,150,0.4)'; x.lineWidth = s * 0.0025;
      x.beginPath(); x.moveTo(0, -len * 0.08); x.lineTo(0, -len * 0.85); x.stroke();
      x.restore();
    }
  }
  const t = canvasTex(c, true, false);
  t.generateMipmaps = true;
  return t;
}

/** Draw at a fixed logical size on a K× larger canvas: same rnd() call count (the tree layout shares that PRNG),
 *  K× the texel density. */
function cnvK(w: number, h: number, k: number) {
  const a = cnv(w * k, h * k);
  a.x.scale(k, k);
  return a;
}

function barkTexture(k: number) {
  const W = 256, H = 512; // logical size; the canvas is k× (512 × 1024 on desktop)
  const { c, x } = cnvK(W, H, k), { c: h, x: hx } = cnvK(W, H, k);
  x.fillStyle = '#5d5248'; x.fillRect(0, 0, W, H);
  hx.fillStyle = '#9a9a9a'; hx.fillRect(0, 0, W, H);
  // vertical fissured ridges, wandering
  for (let i = 0; i < 70; i++) {
    let px = R(0, W);
    const w = R(2, 7), dark = R(0.2, 0.5);
    x.strokeStyle = `rgba(30,24,20,${dark})`; hx.strokeStyle = `rgba(20,20,20,${dark + 0.2})`;
    x.lineWidth = hx.lineWidth = w;
    x.beginPath(); hx.beginPath();
    for (let y = -10; y < H + 20; y += 14) {
      px += R(-4, 4);
      if (y < 0) { x.moveTo(px, y); hx.moveTo(px, y); } else { x.lineTo(px, y); hx.lineTo(px, y); }
    }
    x.stroke(); hx.stroke();
  }
  // lichen + light plates
  for (let i = 0; i < 260; i++) {
    x.fillStyle = rnd() > 0.7 ? `rgba(150,160,130,${R(0.05, 0.15)})` : `rgba(140,125,110,${R(0.05, 0.18)})`;
    x.fillRect(R(0, W), R(0, H), R(3, 14), R(6, 30));
  }
  const map = canvasTex(c, true), normal = canvasTex(heightToNormal(h, 3.0 * k), false); // ×k: same relief at k× the texels
  for (const t of [map, normal]) t.repeat.set(2, 3);
  return { map, normal };
}

function terracottaTexture(k: number) {
  const W = 512, H = 256; // logical size; the canvas is k× (1024 × 512 on desktop)
  const { c, x } = cnvK(W, H, k), { c: h, x: hx } = cnvK(W, H, k);
  x.fillStyle = '#8c5a43'; x.fillRect(0, 0, W, H);
  hx.fillStyle = '#808080'; hx.fillRect(0, 0, W, H);
  // firing blush: broad soft blotches
  for (let i = 0; i < 70; i++) {
    const r = R(20, 90), g = x.createRadialGradient(0, 0, 0, 0, 0, r);
    const warm = rnd() > 0.5;
    g.addColorStop(0, warm ? `rgba(176,104,64,${R(0.1, 0.3)})` : `rgba(90,52,36,${R(0.1, 0.28)})`); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.save(); x.translate(R(0, W), R(0, H)); x.fillStyle = g; x.fillRect(-r, -r, 2 * r, 2 * r); x.restore();
  }
  // throwing rings (rows = along the lathe profile)
  for (let y = 0; y < H; y += R(3, 7)) {
    const a = R(0.03, 0.09);
    x.fillStyle = `rgba(60,30,20,${a})`; x.fillRect(0, y, W, 1);
    hx.fillStyle = `rgba(${rnd() > 0.5 ? '255,255,255' : '0,0,0'},${a * 2.5})`; hx.fillRect(0, y, W, 1.5);
  }
  // grit + lime bloom near the foot (top rows of the canvas = v→1 is the rim; the foot is at the bottom)
  for (let i = 0; i < 2600; i++) { const v = rnd() > 0.5; x.fillStyle = v ? 'rgba(230,200,170,0.25)' : 'rgba(50,28,18,0.3)'; x.fillRect(R(0, W), R(0, H), 1.2, 1.2); }
  const g = x.createLinearGradient(0, H, 0, H * 0.7);
  g.addColorStop(0, 'rgba(225,215,195,0.35)'); g.addColorStop(1, 'rgba(225,215,195,0)');
  x.fillStyle = g; x.fillRect(0, H * 0.7, W, H * 0.3);
  const map = canvasTex(c, true), normal = canvasTex(heightToNormal(h, 1.6 * k), false);
  return { map, normal };
}

/** POT profile for the 盆栽 (radius, height); its lathe UV v runs by point index, so the glaze map is laid out in index units */
const POT: [number, number][] = [[0, 0.03], [0.17, 0.03], [0.18, 0], [0.22, 0], [0.23, 0.04], [0.25, 0.12], [0.29, 0.3], [0.31, 0.39],
  [0.33, 0.405], [0.345, 0.425], [0.34, 0.445], [0.32, 0.45], [0.3, 0.44], [0.29, 0.41]];

/**
 * 盆栽 pot skin: a deep tea-brown glaze that thins to a warm amber on the rolled lip (so the rim reads as a crisp
 * light line), pools darker toward the foot and stops in a slightly wavy edge above an unglazed, gritty clay foot ring.
 * Own PRNG (never touches rnd(), which also lays out the tree). Returns colour, roughness (glaze glossy, clay matte)
 * and a fine orange-peel / grit normal map.
 */
function potGlazeTexture(W: number, H: number) {
  const r = mulberry(4471);
  const { c, x } = cnv(W, H), { c: rc, x: rx } = cnv(W, H), { c: h, x: hx } = cnv(W, H);
  const n = POT.length - 1;
  const yOf = (j: number) => (1 - j / n) * H; // canvas row of profile point j (flipY: v = 1 is the top row)
  // glaze body: darker at the foot, lighter where it thins over the shoulder and the lip
  const g = x.createLinearGradient(0, yOf(4), 0, yOf(n));
  g.addColorStop(0, '#2c1c14'); g.addColorStop(0.35, '#3d281c'); g.addColorStop(0.55, '#4a3122');
  g.addColorStop(0.6, '#7a4c2c'); g.addColorStop(0.68, '#a06a3c'); g.addColorStop(0.74, '#5a3a25'); g.addColorStop(1, '#2a1a12');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  rx.fillStyle = '#3a3a3a'; rx.fillRect(0, 0, W, H);   // glaze: roughness ≈ 0.23
  hx.fillStyle = '#808080'; hx.fillRect(0, 0, W, H);
  // glaze runs: faint vertical streaks from the lip down
  for (let i = 0; i < 90; i++) {
    const px = r() * W, len = (0.25 + r() * 0.4) * (yOf(4) - yOf(8));
    x.fillStyle = `rgba(${r() > 0.5 ? '20,10,6' : '150,96,56'},${0.05 + r() * 0.08})`;
    x.fillRect(px, yOf(8.6), 1 + r() * 3, len);
  }
  // orange-peel micro relief + tiny pinholes
  for (let i = 0; i < W * H / 60; i++) {
    hx.fillStyle = `rgba(${r() > 0.5 ? '255,255,255' : '0,0,0'},${0.05 + r() * 0.06})`;
    hx.beginPath(); hx.arc(r() * W, r() * H, 1 + r() * 2.2, 0, Math.PI * 2); hx.fill();
  }
  // unglazed foot below a wavy glaze edge (between profile points 4 and 5)
  const edge: number[] = [];
  for (let px = 0; px <= W; px += 8) edge.push(yOf(4.45) + Math.sin(px / W * Math.PI * 14) * H * 0.006 + (r() - 0.5) * H * 0.008);
  const footPath = (ctx: CanvasRenderingContext2D) => {
    ctx.beginPath(); ctx.moveTo(0, H);
    edge.forEach((y, i) => ctx.lineTo(i * 8, y));
    ctx.lineTo(W, H); ctx.closePath();
  };
  x.fillStyle = '#8f6248'; footPath(x); x.fill();
  rx.fillStyle = '#e6e6e6'; footPath(rx); rx.fill();
  hx.fillStyle = '#6a6a6a'; footPath(hx); hx.fill();
  x.save(); footPath(x); x.clip();
  for (let i = 0; i < W * 3; i++) { x.fillStyle = r() > 0.5 ? 'rgba(220,180,150,0.3)' : 'rgba(60,34,22,0.35)'; x.fillRect(r() * W, yOf(4.6) + r() * (H - yOf(4.6)), 1.5, 1.5); }
  x.restore();
  // the glaze edge itself: a thin dark bead where the glaze stops
  x.strokeStyle = 'rgba(24,14,8,0.8)'; x.lineWidth = 2;
  x.beginPath(); edge.forEach((y, i) => (i ? x.lineTo(i * 8, y) : x.moveTo(0, y))); x.stroke();
  hx.strokeStyle = '#d0d0d0'; hx.lineWidth = 3;
  hx.beginPath(); edge.forEach((y, i) => (i ? hx.lineTo(i * 8, y) : hx.moveTo(0, y))); hx.stroke();
  // rim: glossiest band on the rolled lip
  rx.fillStyle = '#2a2a2a'; rx.fillRect(0, yOf(10.2), W, yOf(8.6) - yOf(10.2));
  const map = canvasTex(c, true, false), rough = canvasTex(rc, false, false), normal = canvasTex(heightToNormal(h, 1.2, false), false, false);
  map.wrapS = rough.wrapS = normal.wrapS = THREE.RepeatWrapping;
  return { map, rough, normal };
}

function bambooTexture(k: number) {
  const W = 64, H = 256;
  const { c, x } = cnvK(W, H, k);
  // v = 0 at the node (bottom of the internode), v = 1 just under the next node (canvas top)
  const g = x.createLinearGradient(0, H, 0, 0);
  g.addColorStop(0, '#6f7a3e'); g.addColorStop(0.5, '#7d8746'); g.addColorStop(0.88, '#86904f'); g.addColorStop(1, '#a8ad7c');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // powdery white band right under each node
  const p = x.createLinearGradient(0, 0, 0, H * 0.16);
  p.addColorStop(0, 'rgba(225,228,205,0.55)'); p.addColorStop(1, 'rgba(225,228,205,0)');
  x.fillStyle = p; x.fillRect(0, 0, W, H * 0.16);
  // faint longitudinal streaks
  for (let i = 0; i < 40; i++) { x.fillStyle = `rgba(${rnd() > 0.5 ? '40,50,20' : '200,205,160'},${R(0.03, 0.08)})`; x.fillRect(R(0, W), 0, R(1, 2), H); }
  // dark node ring at the base
  x.fillStyle = 'rgba(60,62,30,0.6)'; x.fillRect(0, H - 6, W, 6);
  return canvasTex(c, true, true);
}

// ----------------------------------------------------------------------------------------------- geometry
/** Tube along `curve`, ring by ring (so drawRange reveals it from the base); radius(t, angle) allows root buttresses. */
function organicTube(curve: THREE.Curve<THREE.Vector3>, segs: number, radial: number, radius: (t: number, a: number) => number) {
  const frames = curve.computeFrenetFrames(segs, false);
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  const P = new THREE.Vector3(), N = new THREE.Vector3();
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    curve.getPointAt(t, P);
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      N.copy(frames.normals[i]).multiplyScalar(Math.cos(a)).addScaledVector(frames.binormals[i], Math.sin(a)).normalize();
      const r = radius(t, a);
      pos.push(P.x + N.x * r, P.y + N.y * r, P.z + N.z * r);
      nor.push(N.x, N.y, N.z);
      uv.push(j / radial, t * curve.getLength() / 1.2);
    }
  }
  for (let i = 0; i < segs; i++) for (let j = 0; j < radial; j++) {
    const a = i * (radial + 1) + j, b = a + radial + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** square card centred on its origin, normals domed outward (+z) so a shell of cards shades like a soft ball */
function domedCard(size: number, bend = 0.9) {
  const g = new THREE.PlaneGeometry(size, size, 2, 2);
  const p = g.attributes.position, n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const v = new THREE.Vector3(p.getX(i) / size * bend, p.getY(i) / size * bend, 1).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}
/** card hanging from its base along +y (bamboo spray), normals tilted up a little */
function hangingCard(w: number, h: number) {
  const g = new THREE.PlaneGeometry(w, h, 1, 2).translate(0, h / 2, 0);
  const n = g.attributes.normal;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 0.35, 0.94);
  return g;
}

interface Clump { c: THREE.Vector3; r: THREE.Vector3; n: number; size: number; shade: number; order: number; t0: number; up?: number }
interface CardInst { m: THREE.Matrix4; t0: number; order: number }

const easeOutBack = (x: number) => { const c1 = 1.4, c3 = c1 + 1; const t = Math.min(1, Math.max(0, x)); return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
const easeOutCubic = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);

export interface Flora {
  update(growT: number, time: number): void;
  folds: FoldGroup[];
  /** every plant / pot mesh (all with frustumCulled = false) */
  meshes: THREE.Object3D[];
}

export function buildFlora(mats: Mats, root: THREE.Group, mobile: boolean): Flora {
  const folds: FoldGroup[] = [];
  const plantMeshes: THREE.Object3D[] = [];
  const matMap = mats as unknown as Record<string, THREE.Material>;

  // ---- materials ----
  // texel density: desktop 2× the old canvases (bark 512×1024, clay 1024×512, leaf cards 1024 / pine 512)
  const K = mobile ? 1 : 2;
  const bark = barkTexture(K);
  const barkMat = patchIntroMat(new THREE.MeshStandardMaterial({ map: bark.map, normalMap: bark.normal, normalScale: new THREE.Vector2(1.4, 1.4), roughness: 0.95, color: '#c9bcae' }));
  const leafMat = addWind(patchIntroMat(new THREE.MeshStandardMaterial({ map: sprayTexture('broad', mobile ? 256 : 1024), alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.78, color: '#ffffff' })), 0.0014, 0.01, 1.5);
  const pineMat = addWind(patchIntroMat(new THREE.MeshStandardMaterial({ map: sprayTexture('pine', mobile ? 256 : 512), alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.82, color: '#ffffff' })), 0.0, 0.004, 0);
  const sprayMat = addWind(patchIntroMat(new THREE.MeshStandardMaterial({ map: sprayTexture('bamboo', mobile ? 256 : 1024), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.72, color: '#ffffff' })), 0.004, 0.016, 0);
  const culmMat = addWind(patchIntroMat(new THREE.MeshStandardMaterial({ map: bambooTexture(K), roughness: 0.5, color: '#ffffff' })), 0.004, 0.0, 0);
  const tc = terracottaTexture(K);
  const terracotta = patchIntroMat(new THREE.MeshStandardMaterial({ map: tc.map, normalMap: tc.normal, normalScale: new THREE.Vector2(0.8, 0.8), roughness: 0.9, color: '#d9c9bc' }));
  const pg = potGlazeTexture(mobile ? 512 : 1024, mobile ? 256 : 512);
  const potGlaze = patchIntroMat(new THREE.MeshStandardMaterial({ map: pg.map, roughnessMap: pg.rough, normalMap: pg.normal, normalScale: new THREE.Vector2(0.35, 0.35), roughness: 1, metalness: 0, envMapIntensity: 1.3, color: '#ffffff' }));
  const soil = patchIntroMat(new THREE.MeshStandardMaterial({ color: '#3a2e25', roughness: 1, normalMap: bark.normal, normalScale: new THREE.Vector2(0.6, 0.6) }));
  const potMats: Record<string, THREE.Material> = { ...matMap, terracotta, potGlaze, soil };
  void mats.bark; // kept in Mats for the clay palette; the tree now uses its own fissured bark

  // ---- planters & pots (fold up like furniture) ----
  const tx = L.tree.x, tz = L.tree.z;
  {
    const { pivot, content } = makeOrigamiPivot(root, tx, 0, tz + 1.0);
    const b = new Builder();
    // tree surround: moulded granite ring with a soil bed
    b.add('plinth', lathe([[0, 0], [1.0, 0], [1.0, 0.06], [0.97, 0.08], [0.95, 0.42], [0.99, 0.45], [1.0, 0.5], [0.96, 0.52], [0.86, 0.52], [0.86, 0.47], [0, 0.47]], 32, tx, 0, tz));
    b.add('soil', new THREE.CircleGeometry(0.86, 28).rotateX(-Math.PI / 2).translate(tx, 0.48, tz), false);
    // courtyard bamboo: two big thrown 缸 with a rolled lip
    const vat: [number, number][] = [[0, 0.015], [0.5, 0], [0.54, 0.02], [0.6, 0.08], [0.7, 0.22], [0.78, 0.38], [0.82, 0.52], [0.83, 0.58],
      [0.85, 0.6], [0.885, 0.615], [0.9, 0.64], [0.89, 0.665], [0.86, 0.675], [0.83, 0.665], [0.815, 0.645], [0.8, 0.6], [0.79, 0.56]];
    for (const [x, z] of BAMBOO_CLUMPS.slice(0, 2)) {
      b.add('terracotta', lathe(vat, 56, x, 0, z), false);
      b.add('soil', new THREE.CircleGeometry(0.8, 28).rotateX(-Math.PI / 2).translate(x, 0.56, z), false);
    }
    // 盆栽 pots: smaller, a little taller, with a foot ring; glazed, 56 segments so the rolled lip is a smooth circle
    for (const [x, z] of L.pots) {
      b.add('potGlaze', lathe(POT, 56, x, 0, z), false);
      b.add('soil', new THREE.CircleGeometry(0.29, 18).rotateX(-Math.PI / 2).translate(x, 0.395, z), false);
    }
    const { meshes, lines } = b.build(content, potMats, mats.edge);
    for (const m of meshes) m.frustumCulled = false;
    plantMeshes.push(...meshes);
    folds.push({ name: 'planters', pivot, content, axis: 'x', startAng: -Math.PI / 2, t0: 2.2, t1: 2.8, lines: lines ? [lines] : [] });
  }

  // ---- 廟埕大樹: trunk + two orders of branches, grown with drawRange ----
  const tubes: { mesh: THREE.Mesh; total: number; perSeg: number; segs: number; t0: number; t1: number }[] = [];
  const addTube = (curve: THREE.Curve<THREE.Vector3>, segs: number, radial: number, radius: (t: number, a: number) => number, t0: number, t1: number) => {
    const g = organicTube(curve, segs, radial, radius);
    const mesh = new THREE.Mesh(g, barkMat);
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
    root.add(mesh);
    tubes.push({ mesh, total: g.index!.count, perSeg: radial * 6, segs, t0, t1 });
    return mesh;
  };
  const base = new THREE.Vector3(tx, 0.47, tz);
  const trunkCurve = new THREE.CatmullRomCurve3([
    base.clone(), base.clone().add(new THREE.Vector3(0.12, 0.9, -0.06)), base.clone().add(new THREE.Vector3(-0.08, 1.8, 0.1)),
    base.clone().add(new THREE.Vector3(0.14, 2.7, 0.02)), base.clone().add(new THREE.Vector3(0.02, 3.5, -0.12)),
  ], false, 'catmullrom', 0.5);
  addTube(trunkCurve, mobile ? 18 : 28, mobile ? 8 : 12, (t, a) => {
    const r = THREE.MathUtils.lerp(0.22, 0.07, Math.pow(t, 0.75));
    const flare = t < 0.14 ? Math.pow(1 - t / 0.14, 2) : 0;            // root flare with five buttresses
    return r * (1 + flare * (0.9 + 0.35 * Math.sin(a * 5 + 0.7))) * (1 + 0.04 * Math.sin(a * 3 + t * 9));
  }, 4.35, 5.3);
  const clumps: Clump[] = [];
  const primaries = [
    { h: 0.42, az: 0.4, len: 1.9, rise: 0.9 }, { h: 0.5, az: 2.6, len: 2.0, rise: 1.1 }, { h: 0.62, az: 4.3, len: 1.8, rise: 1.2 },
    { h: 0.7, az: 1.5, len: 1.6, rise: 1.3 }, { h: 0.8, az: 5.4, len: 1.5, rise: 1.2 }, { h: 0.9, az: 3.4, len: 1.2, rise: 1.0 },
  ];
  primaries.forEach((pr, i) => {
    const s = trunkCurve.getPointAt(pr.h);
    const dir = new THREE.Vector3(Math.cos(pr.az), 0, Math.sin(pr.az));
    const e = s.clone().addScaledVector(dir, pr.len).add(new THREE.Vector3(0, pr.rise, 0));
    // rises steeply off the trunk, then levels out and droops slightly before the tip turns up
    const c1 = s.clone().addScaledVector(dir, pr.len * 0.3).add(new THREE.Vector3(0, pr.rise * 0.65, 0));
    const c2 = s.clone().addScaledVector(dir, pr.len * 0.7).add(new THREE.Vector3(R(-0.2, 0.2), pr.rise * 0.82, R(-0.2, 0.2)));
    const curve = new THREE.CatmullRomCurve3([s, c1, c2, e]);
    const r0 = THREE.MathUtils.lerp(0.085, 0.05, pr.h);
    addTube(curve, mobile ? 8 : 12, mobile ? 5 : 7, t => THREE.MathUtils.lerp(r0, 0.016, Math.pow(t, 0.8)), 4.75 + i * 0.1, 5.5 + i * 0.1);
    clumps.push({ c: e.clone().add(new THREE.Vector3(0, 0.15, 0)), r: new THREE.Vector3(R(0.75, 0.95), R(0.45, 0.6), R(0.75, 0.95)), n: mobile ? 30 : 64, size: 0.7, shade: 0.8 + pr.h * 0.25, order: rnd(), t0: 5.0 + i * 0.1 });
    // secondaries
    const nSec = mobile ? 1 : 2;
    for (let k = 0; k < nSec; k++) {
      const st = R(0.45, 0.75);
      const sp = curve.getPointAt(st);
      const sd = dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), (k ? 1 : -1) * R(0.6, 1.1));
      const se = sp.clone().addScaledVector(sd, R(0.6, 0.95)).add(new THREE.Vector3(0, R(0.25, 0.55), 0));
      const sc = new THREE.QuadraticBezierCurve3(sp, sp.clone().lerp(se, 0.5).add(new THREE.Vector3(0, 0.18, 0)), se);
      addTube(sc, 6, 5, t => THREE.MathUtils.lerp(0.024, 0.008, t), 5.1 + i * 0.1, 5.7 + i * 0.1);
      clumps.push({ c: se.clone().add(new THREE.Vector3(0, 0.1, 0)), r: new THREE.Vector3(R(0.5, 0.7), R(0.35, 0.48), R(0.5, 0.7)), n: mobile ? 20 : 40, size: 0.62, shade: 0.85 + pr.h * 0.2, order: rnd(), t0: 5.2 + i * 0.1 });
    }
  });
  // crown top + a couple of filler masses so the silhouette is uneven, not a ball
  const top = trunkCurve.getPointAt(1);
  clumps.push({ c: top.clone().add(new THREE.Vector3(0.1, 0.55, 0)), r: new THREE.Vector3(1.05, 0.7, 0.95), n: mobile ? 36 : 80, size: 0.72, shade: 1.05, order: rnd(), t0: 5.4 });
  clumps.push({ c: top.clone().add(new THREE.Vector3(-0.75, 0.15, 0.55)), r: new THREE.Vector3(0.7, 0.5, 0.65), n: mobile ? 22 : 46, size: 0.66, shade: 0.95, order: rnd(), t0: 5.5 });
  clumps.push({ c: top.clone().add(new THREE.Vector3(0.8, 0.05, -0.6)), r: new THREE.Vector3(0.65, 0.45, 0.7), n: mobile ? 22 : 46, size: 0.66, shade: 0.92, order: rnd(), t0: 5.5 });

  clumps.push({ c: top.clone().add(new THREE.Vector3(0, -0.2, 0)), r: new THREE.Vector3(1.3, 0.6, 1.3), n: mobile ? 20 : 44, size: 0.75, shade: 0.7, order: rnd(), t0: 5.3 });

  // ---- 盆栽 (羅漢松): S-curved trunk, three cloud-pruned pads ----
  const pineClumps: Clump[] = [];
  L.pots.forEach(([px, pz], pi) => {
    const s = pi ? -1 : 1;
    const b0 = new THREE.Vector3(px, 0.39, pz);
    const curve = new THREE.CatmullRomCurve3([
      b0, b0.clone().add(new THREE.Vector3(0.1 * s, 0.25, 0.02)), b0.clone().add(new THREE.Vector3(-0.08 * s, 0.55, -0.04)),
      b0.clone().add(new THREE.Vector3(0.06 * s, 0.85, 0.03)), b0.clone().add(new THREE.Vector3(-0.02 * s, 1.08, 0)),
    ]);
    addTube(curve, 12, 7, (t, a) => THREE.MathUtils.lerp(0.055, 0.016, t) * (1 + (t < 0.1 ? (1 - t / 0.1) * 0.6 * (1 + 0.3 * Math.sin(a * 4)) : 0)), 4.6, 5.3);
    const pads = [{ t: 0.45, side: 1, w: 0.36 }, { t: 0.72, side: -1, w: 0.32 }, { t: 1.0, side: 0, w: 0.3 }];
    for (const pd of pads) {
      const at = curve.getPointAt(pd.t);
      const tip = at.clone().add(new THREE.Vector3(pd.side * s * 0.26, 0.04, pd.side ? 0.06 : 0));
      if (pd.side) addTube(new THREE.QuadraticBezierCurve3(at, at.clone().lerp(tip, 0.5).add(new THREE.Vector3(0, 0.05, 0)), tip), 5, 5, t => THREE.MathUtils.lerp(0.016, 0.007, t), 5.0, 5.4);
      pineClumps.push({ c: tip.clone().add(new THREE.Vector3(0, 0.07, 0)), r: new THREE.Vector3(pd.w, 0.11, pd.w * 0.8), n: mobile ? 24 : 44, size: 0.28, shade: 0.9 + pd.t * 0.15, order: rnd(), t0: 5.2, up: 0.75 });
    }
  });

  // ---- leaf-card shells ----
  const dummy = new THREE.Object3D();
  const Z = new THREE.Vector3(0, 0, 1);
  const shell = (list: Clump[], geo: THREE.BufferGeometry, mat: THREE.Material, hue: [number, number], light: [number, number]) => {
    const total = list.reduce((s, c) => s + c.n, 0);
    const mesh = new THREE.InstancedMesh(geo, mat, total);
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    const inst: CardInst[] = [];
    const col = new THREE.Color();
    let k = 0;
    for (const cl of list) {
      for (let i = 0; i < cl.n; i++) {
        // direction on the shell, biased upward (fewer cards on the underside); `up` flattens pads
        const u = rnd() * 2 - 1, th = rnd() * Math.PI * 2;
        const d = new THREE.Vector3(Math.sqrt(1 - u * u) * Math.cos(th), u, Math.sqrt(1 - u * u) * Math.sin(th));
        if (d.y < -0.3 && rnd() < 0.6) d.y = -d.y * 0.5;
        d.y *= 1 - (cl.up ?? 0) * 0.5;
        d.normalize();
        const depth = R(0.62, 1.04);
        dummy.position.set(cl.c.x + d.x * cl.r.x * depth, cl.c.y + d.y * cl.r.y * depth, cl.c.z + d.z * cl.r.z * depth);
        const nrm = d.clone().add(new THREE.Vector3(R(-0.45, 0.45), R(-0.2, 0.55), R(-0.45, 0.45))).normalize();
        if (cl.up) nrm.lerp(new THREE.Vector3(0, 1, 0), cl.up * 0.6).normalize();
        dummy.quaternion.setFromUnitVectors(Z, nrm).multiply(new THREE.Quaternion().setFromAxisAngle(Z, rnd() * Math.PI * 2));
        dummy.scale.setScalar(cl.size * R(0.8, 1.25));
        dummy.updateMatrix();
        inst.push({ m: dummy.matrix.clone(), t0: cl.t0, order: rnd() * 0.6 + cl.order * 0.4 });
        // fake occlusion: darker underneath and deeper inside the clump, lighter on the sunny top rim
        const ao = (0.55 + 0.45 * (d.y * 0.5 + 0.5)) * (0.7 + 0.3 * (depth - 0.62) / 0.42) * cl.shade;
        col.setHSL(R(hue[0], hue[1]), R(0.18, 0.3), Math.min(0.62, R(light[0], light[1]) * ao), THREE.SRGBColorSpace);
        mesh.setColorAt(k++, col);
      }
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    root.add(mesh);
    return { mesh, inst };
  };
  const crown = shell(clumps, domedCard(1, 0.9), leafMat, [0.17, 0.23], [0.66, 0.9]);
  const pines = shell(pineClumps, domedCard(1, 0.6), pineMat, [0.25, 0.3], [0.55, 0.75]);

  // ---- bamboo: jointed culms, arching, with drooping leaf sprays ----
  const segH = 0.36;
  const culmGeo = new THREE.LatheGeometry([
    [0.0335, 0], [0.038, 0.006], [0.0395, 0.012], [0.036, 0.02], [0.0335, 0.034], [0.033, segH * 0.5], [0.0335, segH],
  ].map(([r, y]) => new THREE.Vector2(r, y)), mobile ? 7 : 9);
  interface Stalk { segs: THREE.Matrix4[]; nodes: THREE.Vector3[]; dirs: THREE.Vector3[]; order: number; scale: number }
  const stalks: Stalk[] = [];
  for (const [cx, cz] of BAMBOO_CLUMPS) {
    const inner = Math.abs(cx) < 8 && cz > -5; // courtyard vats: shorter
    const count = mobile ? 4 : 7;
    const baseY = inner ? 0.56 : 0;
    const spread = inner ? 0.5 : 0.65;
    for (let i = 0; i < count; i++) {
      const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * spread;
      const x0 = cx + Math.cos(a) * r, z0 = cz + Math.sin(a) * r;
      const h = inner ? R(2.8, 4.2) : R(4.6, 7.2);
      const sc = inner ? R(0.8, 1.0) : R(1.0, 1.25);
      // lean outward from the clump centre, arching more toward the top
      const lean = new THREE.Vector3(Math.cos(a) + R(-0.4, 0.4), 0, Math.sin(a) + R(-0.4, 0.4)).normalize().multiplyScalar(R(0.06, 0.2));
      const n = Math.round(h / (segH * sc));
      const st: Stalk = { segs: [], nodes: [], dirs: [], order: rnd(), scale: sc };
      const p = new THREE.Vector3(x0, baseY, z0);
      for (let k = 0; k < n; k++) {
        const t = k / n;
        const d = new THREE.Vector3(0, 1, 0).addScaledVector(lean, 0.4 + t * t * 2.2).normalize();
        dummy.position.copy(p);
        dummy.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
        const taper = sc * (1 - t * 0.45);
        dummy.scale.set(taper, sc, taper);
        dummy.updateMatrix();
        st.segs.push(dummy.matrix.clone());
        st.nodes.push(p.clone());
        st.dirs.push(d);
        p.addScaledVector(d, segH * sc);
      }
      stalks.push(st);
    }
  }
  const segInfo: { m: THREE.Matrix4; stalk: number; i: number; n: number }[] = [];
  stalks.forEach((s, si) => s.segs.forEach((m, i) => segInfo.push({ m, stalk: si, i, n: s.segs.length })));
  const culms = new THREE.InstancedMesh(culmGeo, culmMat, segInfo.length);
  culms.castShadow = true; culms.receiveShadow = true;
  culms.frustumCulled = false;
  {
    const c = new THREE.Color();
    segInfo.forEach((s, i) => { const age = stalks[s.stalk].order; c.setHSL(0.17 + age * 0.04, 0.25 + age * 0.15, 0.62 + age * 0.12, THREE.SRGBColorSpace); culms.setColorAt(i, c); });
  }
  root.add(culms);

  const sprayGeo = hangingCard(0.52, 0.58);
  const sprayInfo: { m: THREE.Matrix4; stalk: number; at: number }[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  stalks.forEach((s, si) => {
    const n = s.nodes.length;
    for (let k = Math.floor(n * 0.42); k < n; k++) {
      const per = k > n * 0.75 ? (mobile ? 2 : 3) : (mobile ? 1 : 2);
      for (let j = 0; j < per; j++) {
        const az = (k * 2.4 + j * Math.PI + R(-0.5, 0.5));
        const out = new THREE.Vector3(Math.cos(az), 0, Math.sin(az));
        // sprays leave the culm at ~50–70° and droop at the ends; the card plane is roughly vertical
        const dir = out.clone().multiplyScalar(R(0.75, 1)).add(new THREE.Vector3(0, R(-0.35, 0.45), 0)).normalize();
        const side = new THREE.Vector3().crossVectors(dir, up).normalize();
        const nrm = new THREE.Vector3().crossVectors(side, dir).normalize().applyAxisAngle(dir, R(-0.9, 0.9));
        const basis = new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(dir, nrm).normalize(), dir, nrm);
        dummy.position.copy(s.nodes[k]).addScaledVector(s.dirs[k], 0.02);
        dummy.quaternion.setFromRotationMatrix(basis);
        dummy.scale.setScalar(R(0.8, 1.2) * (k === n - 1 ? 1.2 : 1) * Math.min(1.15, s.scale));
        dummy.updateMatrix();
        sprayInfo.push({ m: dummy.matrix.clone(), stalk: si, at: k / n });
      }
    }
  });
  const sprays = new THREE.InstancedMesh(sprayGeo, sprayMat, sprayInfo.length);
  sprays.castShadow = true; sprays.receiveShadow = true;
  sprays.frustumCulled = false;
  {
    const c = new THREE.Color();
    sprayInfo.forEach((s, i) => { c.setHSL(R(0.17, 0.22), R(0.2, 0.32), R(0.55, 0.72) * (0.75 + s.at * 0.3), THREE.SRGBColorSpace); sprays.setColorAt(i, c); });
  }
  root.add(sprays);

  // ---- growth ----
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const tmpM = new THREE.Matrix4(), tmpS = new THREE.Matrix4();
  let lastGrow = -1;
  const cards = (sh: { mesh: THREE.InstancedMesh; inst: CardInst[] }, g: number) => {
    sh.mesh.visible = g > 4.9;
    if (!sh.mesh.visible) return;
    sh.inst.forEach((d, i) => {
      const u = easeOutBack((g - d.t0 - d.order * 0.9) / 0.7);
      if (u <= 0.001) { sh.mesh.setMatrixAt(i, zero); return; }
      sh.mesh.setMatrixAt(i, tmpM.copy(d.m).multiply(tmpS.makeScale(u, u, u)));
    });
    sh.mesh.instanceMatrix.needsUpdate = true;
  };
  const update = (g: number) => {
    for (const t of tubes) {
      const u = easeOutCubic((g - t.t0) / (t.t1 - t.t0));
      t.mesh.visible = u > 0.001;
      t.mesh.geometry.setDrawRange(0, Math.min(t.total, Math.ceil(u * t.segs) * t.perSeg));
    }
    if (Math.abs(g - lastGrow) < 1e-4) return;
    lastGrow = g;
    cards(crown, g);
    cards(pines, g);
    culms.visible = g > 4.4;
    if (culms.visible) {
      segInfo.forEach((s, i) => {
        const st = stalks[s.stalk];
        const local = ((g - 4.4 - st.order * 0.8) / 1.4) * s.n - s.i;
        const u = easeOutCubic(local);
        if (u <= 0.001) { culms.setMatrixAt(i, zero); return; }
        culms.setMatrixAt(i, tmpM.copy(s.m).multiply(tmpS.makeScale(Math.min(1, u * 1.2), u, Math.min(1, u * 1.2))));
      });
      culms.instanceMatrix.needsUpdate = true;
    }
    sprays.visible = g > 5.2;
    if (sprays.visible) {
      sprayInfo.forEach((s, i) => {
        const u = easeOutBack((g - 5.3 - stalks[s.stalk].order * 0.8 - s.at * 0.3) / 0.6);
        if (u <= 0.001) { sprays.setMatrixAt(i, zero); return; }
        sprays.setMatrixAt(i, tmpM.copy(s.m).multiply(tmpS.makeScale(u, u, u)));
      });
      sprays.instanceMatrix.needsUpdate = true;
    }
  };
  plantMeshes.push(...tubes.map(t => t.mesh), crown.mesh, pines.mesh, culms, sprays);
  return { update, folds, meshes: plantMeshes };
}
