import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { L } from '../layout';
import type { Mats } from '../materials';
import { Builder, box, cyl, roofGeo, worldUV, type RoofOpts } from './geo';
import { rand } from '../textures';

export interface FoldGroup {
  name: string;
  pivot: THREE.Group;
  content: THREE.Group;
  axis: 'x' | 'z';
  startAng: number;
  t0: number;
  t1: number;
  lines: THREE.LineSegments[];
}

export function makeOrigamiPivot(parent: THREE.Object3D, px: number, py: number, pz: number) {
  const pivot = new THREE.Group();
  pivot.position.set(px, py, pz);
  const content = new THREE.Group();
  content.position.set(-px, -py, -pz);
  pivot.add(content);
  parent.add(pivot);
  return { pivot, content };
}

export interface Temple {
  root: THREE.Group;
  folds: FoldGroup[];
  hallDoors: THREE.Group[]; // [left, right] pivots
  lanterns: Lanterns;
  burnerTop: THREE.Vector3;
  incenseTips: THREE.Mesh;
}

export interface Lanterns {
  body: THREE.InstancedMesh;
  cap: THREE.InstancedMesh;
  base: { x: number; y: number; z: number; phase: number; order: number }[];
  dummy: THREE.Object3D;
}

type MatKey = keyof Mats;

function steps(b: Builder, x0: number, x1: number, zTop: number, zBottom: number, yTop: number, yBottom: number, n: number) {
  const dz = (zBottom - zTop) / n;
  const dh = (yTop - yBottom) / n;
  for (let i = 0; i < n; i++) {
    const h = yTop - dh * (i + 1) - yBottom + dh;
    const za = zTop + dz * i, zb = zTop + dz * (i + 1);
    const top = yTop - dh * i;
    b.add('stoneStep', box(x1 - x0, top - yBottom, Math.abs(zb - za) + 0.02, (x0 + x1) / 2, yBottom + (top - yBottom) / 2, (za + zb) / 2));
    void h;
  }
}

function column(b: Builder, x: number, y: number, z: number, h: number, r = 0.21) {
  b.add('plinth', cyl(r * 1.55, r * 1.7, 0.32, x, y, z, 8));
  b.add('vermilion', cyl(r, r * 1.06, h - 0.32, x, y + 0.32, z, 16), false);
  // bracket set (斗栱) — three stepped blocks
  b.add('wood', box(r * 2.6, 0.18, r * 2.6, x, y + h + 0.09, z));
  b.add('wood', box(r * 3.6, 0.16, r * 1.8, x, y + h + 0.26, z));
  b.add('wood', box(r * 1.8, 0.16, r * 3.6, x, y + h + 0.26, z));
}

function addRoof(b: Builder, o: RoofOpts, m: THREE.Matrix4, gable = false, gableHalf = 0) {
  const r = roofGeo(o);
  b.add('roof', r.top.applyMatrix4(m));
  b.add('roofUnder', r.under.applyMatrix4(m), false);
  b.add('ridge', r.ridge.applyMatrix4(m));
  if (gable) {
    // gable wall (山牆) under the roof profile at ±gableHalf
    const H = o.ridgeY - o.eaveY;
    const thick = o.thick ?? 0.22;
    for (const sx of [-1, 1]) {
      const shape = new THREE.Shape();
      const n = 12;
      const pts: THREE.Vector2[] = [];
      const run = o.d - 0.45;
      for (let i = 0; i <= n; i++) {
        const v = i / n;
        pts.push(new THREE.Vector2(v * run, o.ridgeY - H * (1 - Math.pow(1 - v * run / o.d, 1.55)) - thick - 0.02));
      }
      shape.moveTo(-run, o.eaveY - thick - 0.6);
      for (let i = n; i >= 0; i--) shape.lineTo(-pts[i].x, pts[i].y);
      for (let i = 1; i <= n; i++) shape.lineTo(pts[i].x, pts[i].y);
      shape.lineTo(run, o.eaveY - thick - 0.6);
      shape.closePath();
      const g = new THREE.ExtrudeGeometry(shape, { depth: 0.3, bevelEnabled: false });
      g.rotateY(Math.PI / 2);
      g.translate(sx * gableHalf - 0.15, 0, 0);
      b.add('masonry', worldUV(g.applyMatrix4(m)));
    }
  }
}

const M4 = (x: number, y: number, z: number, rotY = 0) => new THREE.Matrix4().makeRotationY(rotY).setPosition(x, y, z);

export function buildTemple(mats: Mats, mobile: boolean): Temple {
  const root = new THREE.Group();
  root.name = 'temple';
  const folds: FoldGroup[] = [];
  const matMap = mats as unknown as Record<string, THREE.Material>;

  const fold = (name: string, p: [number, number, number], axis: 'x' | 'z', startAng: number, t0: number, t1: number, fill: (b: Builder, content: THREE.Group) => void, edges = true) => {
    const { pivot, content } = makeOrigamiPivot(root, ...p);
    const b = new Builder();
    fill(b, content);
    const { lines } = b.build(content, matMap, edges ? mats.edge : undefined);
    folds.push({ name, pivot, content, axis, startAng, t0, t1, lines: lines ? [lines] : [] });
    return content;
  };

  const G = L.gate, C = L.corridor, H = L.hall, TR = L.terrace;

  // ---------- platforms & steps (flaps from the paper) ----------
  fold('terrace', [0, 0, L.terraceSteps.z1], 'x', Math.PI, 1.25, 1.85, (b) => {
    b.add('stoneStep', box(TR.x1 - TR.x0, TR.h, TR.z1 - TR.z0, 0, TR.h / 2, (TR.z0 + TR.z1) / 2));
    // curb band
    b.add('plinth', box(TR.x1 - TR.x0 + 0.1, 0.18, 0.3, 0, TR.h - 0.09, TR.z1 - 0.1));
    steps(b, L.terraceSteps.x0, L.terraceSteps.x1, TR.z1, L.terraceSteps.z1, TR.h, 0, 6);
    // stone balustrade either side of the steps
    for (const s of [-1, 1]) {
      const xa = s * 3.4, xb = s * 8.4;
      const n = 5;
      for (let i = 0; i <= n; i++) {
        const x = xa + (xb - xa) * (i / n);
        b.add('stoneStep', box(0.22, 0.78, 0.22, x, TR.h + 0.39, TR.z1 - 0.25));
        b.add('stoneStep', box(0.28, 0.1, 0.28, x, TR.h + 0.83, TR.z1 - 0.25));
      }
      b.add('stoneStep', box(Math.abs(xb - xa), 0.12, 0.16, (xa + xb) / 2, TR.h + 0.66, TR.z1 - 0.25));
      b.add('stoneStep', box(Math.abs(xb - xa), 0.1, 0.12, (xa + xb) / 2, TR.h + 0.2, TR.z1 - 0.25));
    }
  });
  fold('gatePlatform', [0, 0, L.steps.z1], 'x', -Math.PI, 1.3, 1.9, (b) => {
    b.add('stoneStep', box(G.x1 - G.x0 + 0.8, G.platformH, G.z1 - G.z0, 0, G.platformH / 2, (G.z0 + G.z1) / 2));
    steps(b, L.steps.x0, L.steps.x1, G.z1, L.steps.z1, G.platformH, 0, 3);
    steps(b, L.steps.x0, L.steps.x1, G.z0, G.z0 - 0.9, G.platformH, 0, 3);
    // corridor floors
    for (const s of [-1, 1]) {
      b.add('stoneStep', box(C.outer - C.inner + 0.6, 0.22, C.z1 - C.z0, s * (C.inner + C.outer - 0.6) / 2, 0.11, (C.z0 + C.z1) / 2));
    }
  });

  // ---------- side corridors (廊道) ----------
  for (const s of [-1, 1]) {
    const pivotX = s * C.outer;
    fold(s < 0 ? 'corridorL' : 'corridorR', [pivotX, 0.22, 0], 'z', s < 0 ? -Math.PI / 2 : Math.PI / 2, 1.45, 2.3, (b) => {
      const y0 = 0.22, colH = 3.0;
      for (let z = C.z1 - 0.6; z >= C.z0 + 0.2; z -= C.colStep) {
        column(b, s * C.inner, y0, z, colH, 0.17);
      }
      // outer wall: masonry dado + dark wood upper with small windows
      const len = C.z1 - C.z0;
      const zc = (C.z0 + C.z1) / 2;
      b.add('masonry', box(0.32, 1.3, len, s * (C.outer - 0.16), y0 + 0.65, zc));
      b.add('wood', box(0.26, 2.0, len, s * (C.outer - 0.16), y0 + 2.3, zc));
      for (let z = C.z1 - 1.6; z > C.z0 + 1; z -= 2.1) b.add('door', box(0.05, 0.9, 1.1, s * (C.outer - 0.31), y0 + 2.0, z, false).applyMatrix4(new THREE.Matrix4()), false);
      // beams
      b.add('wood', box(0.28, 0.32, len, s * C.inner, y0 + colH + 0.52, zc));
      b.add('vermilion', box(0.2, 0.14, len, s * C.inner, y0 + colH + 0.2, zc), false);
      for (let z = C.z1 - 0.6; z >= C.z0 + 0.2; z -= C.colStep) b.add('wood', box(C.outer - C.inner, 0.24, 0.2, s * (C.inner + C.outer) / 2, y0 + colH + 0.45, z));
      // rear compound wall continuing to the hall
      b.add('masonry', box(0.4, 2.7, 9.6, s * (C.outer - 0.2), 1.35, -10.6));
      b.add('roof', box(0.7, 0.18, 9.8, s * (C.outer - 0.2), 2.75, -10.6));
    });
    // corridor roof — hinged at its outer eave, swings over like a lid
    const ridgeX = s * (C.inner + C.outer) / 2;
    const eaveX = s * (C.outer + 0.7);
    fold(s < 0 ? 'corridorRoofL' : 'corridorRoofR', [eaveX, 3.4, 0], 'z', s < 0 ? Math.PI * 0.55 : -Math.PI * 0.55, 2.3, 3.0, (b) => {
      addRoof(b, { half: (C.z1 - C.z0) / 2, oh: 0.55, d: 2.0, ridgeY: 4.75, eaveY: 3.35, lift: 0.3, ridgeW: 0.26, ridgeH: 0.4 },
        M4(ridgeX, 0.22, (C.z0 + C.z1) / 2, Math.PI / 2), true, (C.z1 - C.z0) / 2);
    });
  }

  // ---------- gate hall (三川門) ----------
  const gY = G.platformH;
  fold('gate', [0, gY, G.z0], 'x', Math.PI / 2, 1.6, 2.45, (b) => {
    const colX = [-7.6, -5.4, -2.1, 2.1, 5.4, 7.6];
    for (const x of colX) {
      const h = Math.abs(x) < 3 ? 4.2 : 3.6;
      column(b, x, gY, G.frontCols, h);
      column(b, x, gY, G.backCols, h);
    }
    // front wall with three openings
    const wz = G.wallZ, wt = 0.36;
    const wallH = 4.3;
    const seg = (xa: number, xb: number, ya: number, yb: number, key: MatKey = 'masonry') =>
      b.add(key, box(Math.abs(xb - xa), yb - ya, wt, (xa + xb) / 2, gY + (ya + yb) / 2, wz));
    for (const s of [-1, 1]) {
      seg(s * G.centerHalf, s * G.sideOpen[0], 0, 1.2);
      seg(s * G.centerHalf, s * G.sideOpen[0], 1.2, wallH, 'wood');
      seg(s * G.sideOpen[1], s * G.x1, 0, 1.2);
      seg(s * G.sideOpen[1], s * G.x1, 1.2, 3.8, 'wood');
      seg(s * G.sideOpen[0], s * G.sideOpen[1], 2.8, 3.8, 'wood');
      // open side doors
      const dx = s * G.sideOpen[0];
      b.add('woodLight', box(0.1, 2.8, 0.8, dx + s * 0.05, gY + 1.4, wz - 0.45));
      b.add('woodLight', box(0.1, 2.8, 0.8, s * G.sideOpen[1] - s * 0.05, gY + 1.4, wz - 0.45));
      // open central door leaves
      b.add('woodLight', box(0.14, 3.6, 1.55, s * (G.centerHalf - 0.07), gY + 1.8, wz - 0.85));
    }
    seg(-G.centerHalf, G.centerHalf, 3.6, wallH + 0.6, 'wood');
    // door frame stone lintel & threshold
    b.add('plinth', box(G.centerHalf * 2 + 0.4, 0.22, wt + 0.1, 0, gY + 3.6, wz));
    b.add('plinth', box(G.centerHalf * 2, 0.16, wt + 0.12, 0, gY + 0.08, wz));
    // beams
    for (const z of [G.frontCols, G.backCols]) {
      b.add('wood', box(16.2, 0.34, 0.3, 0, gY + 3.6 + 0.62, z));
      b.add('vermilion', box(4.6, 0.3, 0.26, 0, gY + 4.2 + 0.55, z));
    }
    for (const x of colX) b.add('wood', box(0.24, 0.3, G.z1 - G.z0, x, gY + 4.1, (G.z0 + G.z1) / 2));
    // plaque
    const pq = new THREE.PlaneGeometry(2.6, 0.82);
    pq.translate(0, gY + 4.35, wz + wt / 2 + 0.03);
    b.add('plaqueGate', pq, false);
  });
  // gate roofs: center raised + two lower sides
  fold('gateRoof', [0, 5.0, G.z0 - 1.0], 'x', -Math.PI * 0.55, 2.4, 3.05, (b) => {
    const zc = (G.z0 + G.z1) / 2;
    addRoof(b, { half: 2.9, oh: 0.9, d: 3.0, ridgeY: 7.5, eaveY: 5.05, lift: 0.55 }, M4(0, gY, zc), true, 2.9);
    for (const s of [-1, 1]) {
      addRoof(b, { half: 2.35, oh: 0.85, d: 2.85, ridgeY: 6.35, eaveY: 4.25, lift: 0.45, ridgeW: 0.3, ridgeH: 0.46 }, M4(s * 5.65, gY, zc), false);
      // gable wall at outer end
      addRoofGableOnly(b, s * (5.65 + 2.35), gY, zc, 6.35, 4.25, 2.85);
    }
  });

  // ---------- main hall (正殿) ----------
  const hY = TR.h;
  const hallContent = fold('hall', [0, hY, H.back], 'x', Math.PI / 2, 1.7, 2.6, (b, content) => {
    const colH = 4.0;
    for (const x of H.cols) column(b, x, hY, H.verandah, colH, 0.23);
    // wall columns at the front wall line
    for (const x of H.cols) b.add('vermilion', cyl(0.22, 0.23, 4.6, x, hY, H.front, 14), false);
    // interior columns
    for (const x of [-4.2, 4.2]) for (const z of [-9.8, -12.2]) column(b, x, hY, z, 5.4, 0.22);
    const wt = 0.36;
    // side + back masonry walls up to the upper eave band
    for (const s of [-1, 1]) b.add('masonry', box(wt, 6.1, H.front - H.back, s * (H.x1 - wt / 2), hY + 3.05, (H.front + H.back) / 2));
    b.add('masonry', box(H.x1 - H.x0, 6.1, wt, 0, hY + 3.05, H.back + wt / 2));
    // front wall: lattice door bays (central bay doors are separate, hinged)
    for (let i = 0; i < H.cols.length - 1; i++) {
      const xa = H.cols[i] + 0.22, xb = H.cols[i + 1] - 0.22;
      const xc = (xa + xb) / 2, w = xb - xa;
      if (Math.abs(xc) < 0.1) continue;
      const leaves = 4;
      for (let k = 0; k < leaves; k++) {
        const lw = w / leaves;
        const g = new THREE.PlaneGeometry(lw - 0.03, 3.4);
        g.translate(xa + lw * (k + 0.5), hY + 1.7, H.front + 0.02);
        b.add('door', g, false);
        b.add('wood', box(lw, 3.4, 0.08, xa + lw * (k + 0.5), hY + 1.7, H.front - 0.04), false);
      }
    }
    // transom band, upper wood band
    b.add('wood', box(H.x1 - H.x0, 0.36, 0.3, 0, hY + 3.58, H.front));
    b.add('wood', box(H.x1 - H.x0, 1.1, 0.3, 0, hY + 4.3, H.front));
    b.add('wood', box(H.x1 - H.x0, 1.5, 0.3, 0, hY + 5.35, H.front - 0.05));
    // central bay lintel / frame
    b.add('woodLight', box(2.6, 0.16, 0.36, 0, hY + 3.45, H.front));
    // verandah beams
    b.add('wood', box(15.4, 0.36, 0.3, 0, hY + colH + 0.62, H.verandah));
    b.add('vermilion', box(15.0, 0.16, 0.26, 0, hY + colH + 0.24, H.verandah));
    for (const x of H.cols) b.add('wood', box(0.24, 0.3, H.front - H.verandah, x, hY + colH + 0.5, (H.front + H.verandah) / 2));
    // verandah ceiling
    b.add('roofUnder', box(15.4, 0.08, 1.6, 0, hY + 4.95, (H.front + H.verandah) / 2), false);
    // plaque
    const pq = new THREE.PlaneGeometry(2.4, 0.76);
    pq.translate(0, hY + 4.3, H.front + 0.17);
    b.add('plaqueHall', pq, false);
    // interior floor, ceiling
    b.add('interiorFloor', box(H.x1 - H.x0 - 0.6, 0.04, H.front - H.back - 0.4, 0, hY + 0.02, (H.front + H.back) / 2), false);
    b.add('wood', box(H.x1 - H.x0, 0.12, H.front - H.back, 0, hY + 6.1, (H.front + H.back) / 2), false);
    for (let z = -8.4; z > H.back; z -= 1.4) b.add('wood', box(H.x1 - H.x0 - 0.6, 0.28, 0.22, 0, hY + 5.9, z), false);
    // shrine (神龕): recessed cabinet with warm cloth, altar & offering tables
    const sz = H.back + 0.6;
    b.add('wood', box(4.4, 3.6, 1.0, 0, hY + 1.8 + 0.4, sz));
    b.add('woodLight', box(3.2, 2.2, 0.06, 0, hY + 2.3, sz + 0.52), false);
    { const ng = new THREE.PlaneGeometry(1.6, 2.0); ng.translate(0, hY + 2.3, sz + 0.57); b.add('niche', ng, false); }
    b.add('gilt', box(3.5, 0.1, 0.1, 0, hY + 1.15, sz + 0.55), false);
    for (const s2 of [-1, 1]) b.add('gilt', box(0.1, 2.3, 0.1, s2 * 1.7, hY + 2.3, sz + 0.55), false);
    b.add('gilt', box(4.6, 0.22, 1.2, 0, hY + 4.1, sz + 0.05));
    b.add('gilt', box(4.0, 0.12, 0.08, 0, hY + 3.55, sz + 0.53), false);
    b.add('wood', box(3.6, 0.9, 1.0, 0, hY + 0.45, sz + 1.3));
    b.add('woodLight', box(3.9, 0.08, 1.15, 0, hY + 0.94, sz + 1.3));
    b.add('wood', box(3.0, 0.82, 0.9, 0, hY + 0.41, sz + 2.3));
    b.add('woodLight', box(3.3, 0.08, 1.05, 0, hY + 0.86, sz + 2.3));
    b.add('cloth', box(3.1, 0.6, 0.02, 0, hY + 0.5, sz + 2.84), false);
    // small bronze censer on the offering table
    b.add('bronze', cyl(0.24, 0.18, 0.26, 0, hY + 0.9, sz + 2.3, 16));
    // candles + flames
    for (const s of [-1, 1]) {
      b.add('gilt', cyl(0.08, 0.12, 0.3, s * 1.1, hY + 0.9, sz + 2.3, 10));
      b.add('cloth', cyl(0.05, 0.05, 0.5, s * 1.1, hY + 1.2, sz + 2.3, 10), false);
      b.add('candle', new THREE.ConeGeometry(0.035, 0.13, 8).translate(s * 1.1, hY + 1.78, sz + 2.3), false);
      b.add('gilt', cyl(0.06, 0.1, 0.3, s * 1.6, hY + 0.94, sz + 1.3, 10));
      b.add('cloth', cyl(0.04, 0.04, 0.38, s * 1.6, hY + 1.24, sz + 1.3, 10), false);
      b.add('candle', new THREE.ConeGeometry(0.03, 0.11, 8).translate(s * 1.6, hY + 1.68, sz + 1.3), false);
    }
    // kneeling cushions
    for (const s of [-1, 1]) b.add('cloth', cyl(0.32, 0.34, 0.16, s * 0.9, hY, -9.9, 18), false);
    // inner plaque above shrine
    const ip = new THREE.PlaneGeometry(2.2, 0.7);
    ip.translate(0, hY + 4.75, sz + 0.66);
    b.add('plaqueHall', ip, false);
    // front skirt roof (lower eave of the double-eave hall) + back skirt
    addRoof(b, { half: 7.6, oh: 0.6, d: 2.6, ridgeY: 5.75, eaveY: 4.75, lift: 0.4, sides: 1, ridgeTail: false }, M4(0, hY, H.front), false);
    addRoof(b, { half: 7.6, oh: 0.6, d: 1.6, ridgeY: 5.75, eaveY: 5.05, lift: 0.3, sides: 1, ridgeTail: false }, M4(0, hY, H.back, Math.PI), false);
    void content;
  });
  void hallContent;

  // central hall doors: separate hinged leaves (open in chapter 4)
  const hallDoors: THREE.Group[] = [];
  const hallFold = folds[folds.length - 1];
  {
    const xa = -1.4 + 0.22, xb = 1.4 - 0.22;
    const w = (xb - xa) / 2;
    for (const s of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(s * xb, hY, H.front + 0.02);
      const g = new THREE.PlaneGeometry(w - 0.02, 3.3);
      g.translate(-s * w / 2, 1.65, 0);
      const leaf = new THREE.Mesh(g, mats.door);
      const back = new THREE.Mesh(box(w - 0.02, 3.3, 0.07, -s * w / 2, 1.65, -0.05), mats.wood);
      leaf.castShadow = back.castShadow = true;
      pivot.add(leaf, back);
      hallFold.content.add(pivot);
      hallDoors.push(pivot);
    }
  }

  // hall upper roof (重簷 upper eave) — swings over from behind
  fold('hallRoof', [0, 7.0, H.back - 1.9], 'x', -Math.PI * 0.55, 2.5, 3.15, (b) => {
    const zc = (H.front + H.back) / 2;
    addRoof(b, { half: 7.5, oh: 1.1, d: 5.3, ridgeY: 10.4, eaveY: 6.95, lift: 0.75, ridgeW: 0.42, ridgeH: 0.7 }, M4(0, hY, zc), true, 7.5);
    // ridge centrepiece (simple pearl on lotus — restrained)
    b.add('ridge', cyl(0.18, 0.3, 0.5, 0, hY + 10.4 + 0.6, zc, 10));
    b.add('gilt', new THREE.SphereGeometry(0.26, 14, 10).translate(0, hY + 10.4 + 1.32, zc), false);
  });

  // rear compound wall
  fold('rearWall', [0, 0, -15.5], 'x', -Math.PI / 2, 1.8, 2.5, (b) => {
    b.add('masonry', box(22.4, 2.6, 0.4, 0, 1.3, -15.7));
    b.add('roof', box(22.8, 0.18, 0.7, 0, 2.68, -15.7));
  });

  // ---------- 天公爐 ----------
  const bx = L.burner.x, bz = L.burner.z;
  let burnerTop = new THREE.Vector3(bx, 2.4, bz);
  let incenseTips!: THREE.Mesh;
  fold('burner', [bx, 0, bz - 0.9], 'x', -Math.PI / 2, 2.1, 2.7, (b, content) => {
    // stone plinth, two tiers
    b.add('plinth', box(1.8, 0.35, 1.8, bx, 0.175, bz));
    b.add('plinth', box(1.45, 0.3, 1.45, bx, 0.5, bz));
    const y0 = 0.65;
    // three legs
    for (let i = 0; i < 3; i++) {
      const a = i / 3 * Math.PI * 2 + Math.PI / 2;
      b.add('bronze', cyl(0.07, 0.11, 0.55, bx + Math.cos(a) * 0.42, y0, bz + Math.sin(a) * 0.42, 10));
    }
    // body bowl (lathe)
    const prof = [
      [0.0, 0.0], [0.38, 0.02], [0.56, 0.12], [0.64, 0.3], [0.66, 0.5], [0.62, 0.62], [0.7, 0.66], [0.72, 0.72], [0.6, 0.72],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const bowl = new THREE.LatheGeometry(prof, 28);
    bowl.translate(bx, y0 + 0.45, bz);
    b.add('bronze', bowl, false);
    // upright handles
    for (const s of [-1, 1]) {
      const t = new THREE.TorusGeometry(0.16, 0.035, 8, 16, Math.PI);
      t.translate(bx + s * 0.6, y0 + 1.17, bz);
      b.add('bronze', t, false);
    }
    // lid — tiered pavilion top (restrained)
    const lid = new THREE.LatheGeometry([
      [0.0, 0.0], [0.5, 0.0], [0.5, 0.05], [0.3, 0.2], [0.26, 0.42], [0.36, 0.48], [0.18, 0.62], [0.09, 0.78], [0.12, 0.84], [0.0, 0.95],
    ].map(([r, y]) => new THREE.Vector2(r, y)), 24);
    lid.translate(bx, y0 + 1.26, bz);
    b.add('bronze', lid, false);
    burnerTop = new THREE.Vector3(bx, y0 + 1.35, bz);
    // incense sticks + ember tips
    const sticks: THREE.BufferGeometry[] = [];
    const tips: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 9; i++) {
      const a = rand() * Math.PI * 2, r = 0.15 + rand() * 0.22;
      const x = bx + Math.cos(a) * r, z = bz + Math.sin(a) * r;
      const h = 0.38 + rand() * 0.18;
      const g = new THREE.CylinderGeometry(0.006, 0.006, h, 4);
      g.rotateZ((rand() - 0.5) * 0.25);
      g.translate(x, y0 + 1.17 + h / 2 - 0.05, z);
      sticks.push(g);
      tips.push(new THREE.SphereGeometry(0.012, 6, 4).translate(x, y0 + 1.17 + h - 0.06, z));
    }
    b.add('cloth', mergeGeometries(sticks.map(g => g.toNonIndexed()))!, false);
    incenseTips = new THREE.Mesh(mergeGeometries(tips)!, new THREE.MeshBasicMaterial({ color: '#ff8a4a' }));
    content.add(incenseTips);
  });

  // ---------- lanterns ----------
  const lanterns = buildLanterns(mats, root, mobile);

  return { root, folds, hallDoors, lanterns, burnerTop, incenseTips };
}

function addRoofGableOnly(b: Builder, x: number, y: number, zc: number, ridgeY: number, eaveY: number, d: number) {
  const shape = new THREE.Shape();
  const run = d - 0.5, H = ridgeY - eaveY;
  shape.moveTo(-run, eaveY - 0.9);
  for (let i = 12; i >= 0; i--) { const v = i / 12; shape.lineTo(-v * run, ridgeY - H * (1 - Math.pow(1 - v * run / d, 1.55)) - 0.26); }
  for (let i = 1; i <= 12; i++) { const v = i / 12; shape.lineTo(v * run, ridgeY - H * (1 - Math.pow(1 - v * run / d, 1.55)) - 0.26); }
  shape.lineTo(run, eaveY - 0.9);
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.3, bevelEnabled: false });
  g.rotateY(Math.PI / 2);
  g.translate(x - 0.15, y, zc);
  b.add('masonry', worldUV(g));
}

function buildLanterns(mats: Mats, root: THREE.Group, mobile: boolean): Lanterns {
  const base: Lanterns['base'] = [];
  let order = 0;
  const C = L.corridor;
  for (const s of [-1, 1]) {
    let k = 0;
    for (let z = C.z1 - 1.2; z >= C.z0 + 0.5; z -= 1.5) {
      base.push({ x: s * (C.inner - 0.55), y: 2.55, z, phase: rand() * 6.28, order: order + k * 0.9 });
      k++;
    }
  }
  order += 1;
  for (const x of [-6.5, -4.3, -1.05, 1.05, 4.3, 6.5]) base.push({ x, y: Math.abs(x) < 2 ? 3.95 : 3.45, z: L.gate.z1 + 0.15, phase: rand() * 6.28, order: 0.2 + Math.abs(x) * 0.15 });
  for (const x of [-5.6, -2.8, 0, 2.8, 5.6]) base.push({ x, y: L.terrace.h + 3.55, z: L.hall.verandah + 0.55, phase: rand() * 6.28, order: 4 + Math.abs(x) * 0.2 });
  const n = base.length;

  const prof: THREE.Vector2[] = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const y = -0.36 + t * 0.72;
    const r = 0.27 * Math.sqrt(Math.max(0, 1 - Math.pow((y) / 0.4, 2))) + 0.02;
    prof.push(new THREE.Vector2(r, y));
  }
  const bodyG = new THREE.LatheGeometry(prof, mobile ? 12 : 18);
  const body = new THREE.InstancedMesh(bodyG, mats.lantern[0], n);
  const capParts = [
    new THREE.CylinderGeometry(0.13, 0.15, 0.08, 12).translate(0, 0.38, 0),
    new THREE.CylinderGeometry(0.13, 0.11, 0.08, 12).translate(0, -0.38, 0),
    new THREE.CylinderGeometry(0.008, 0.008, 0.7, 4).translate(0, 0.77, 0),
    new THREE.ConeGeometry(0.05, 0.28, 6).rotateX(Math.PI).translate(0, -0.56, 0),
  ];
  const capG = mergeGeometries(capParts.map(g => g.toNonIndexed()))!;
  const cap = new THREE.InstancedMesh(capG, mats.lanternCap, n);
  body.castShadow = false; cap.castShadow = false;
  body.frustumCulled = cap.frustumCulled = false;
  root.add(body, cap);
  return { body, cap, base, dummy: new THREE.Object3D() };
}
