import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { L } from '../layout';
import { rand } from '../textures';
import { box, cyl, type Builder } from './geo';
import { lathe } from './craft';
import { getEmberMat, getStickMat } from './burner';

// 正殿 furnishings, all merged into the hall fold's existing per-material meshes (no new draw calls
// except one merged incense mesh + one merged ember mesh):
// 六十甲子籤詩櫃 (60-drawer fortune-slip cabinet), 光明燈 wall, 功德箱, carved lattice screens on the
// side walls, 敬茶三杯 on a tray, flowers, and incense planted in the altar censers.

type Box = { x0: number; x1: number; z0: number; z1: number };

/** Upper/lower altar table geometry from shrine.ts, needed to place the offerings. */
export interface AltarInfo { ty1: number; tz1: number; ty2: number; tz2: number }

export function buildInterior(b: Builder, content: THREE.Group, hY: number, altar: AltarInfo, mobile: boolean): Box[] {
  const H = L.hall;
  const wallIn = H.x1 - 0.36;       // inner face of the side walls
  const floor = hY + 0.04;
  const bounds: Box[] = [];

  // ---------------- 六十甲子籤詩櫃 (east wall) ----------------
  {
    const cols = 6, rows = 10;
    const W = 1.26, Hc = 1.72, D = 0.42;
    const zc = -10.9, x = wallIn - D / 2;
    // carcass on a plinth with a small cornice
    b.add('wood', box(D, 0.12, W + 0.08, x, floor + 0.06, zc));
    b.add('wood', box(D, Hc, 0.05, x, floor + 0.12 + Hc / 2, zc - W / 2));
    b.add('wood', box(D, Hc, 0.05, x, floor + 0.12 + Hc / 2, zc + W / 2));
    b.add('wood', box(0.04, Hc, W, x + D / 2 - 0.02, floor + 0.12 + Hc / 2, zc), false);
    b.add('wood', box(D + 0.06, 0.08, W + 0.14, x - 0.02, floor + 0.16 + Hc, zc));
    b.add('giltCarve', box(0.04, 0.2, W, x - D / 2 - 0.02, floor + 0.32 + Hc, zc), false); // carved crest board
    const dw = (W - 0.1) / cols, dh = (Hc - 0.08) / rows;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const z = zc - W / 2 + 0.05 + dw * (c + 0.5);
      const y = floor + 0.16 + dh * (r + 0.5);
      b.add('woodLight', box(0.03, dh - 0.018, dw - 0.018, x - D / 2 + 0.03, y, z), false);         // drawer front
      b.add('cushion', box(0.006, dh * 0.34, dw * 0.42, x - D / 2 + 0.013, y + dh * 0.18, z), false); // red number slip
      b.add('gilt', new THREE.SphereGeometry(0.009, 6, 4).translate(x - D / 2 + 0.006, y - dh * 0.16, z), false); // pull
    }
    bounds.push({ x0: x - D / 2 - 0.05, x1: wallIn, z0: zc - W / 2 - 0.05, z1: zc + W / 2 + 0.05 });
    // floor 籤筒 on a low stand beside it (draw a stick → look up the drawer)
    const sx = wallIn - 0.75, sz = zc + W / 2 + 0.45;
    b.add('wood', cyl(0.2, 0.22, 0.5, sx, floor, sz, 16));
    b.add('woodLight', cyl(0.09, 0.085, 0.3, sx, floor + 0.5, sz, 16), false);
    b.add('candleWax', new THREE.TorusGeometry(0.089, 0.01, 5, 16).rotateX(Math.PI / 2).translate(sx, floor + 0.76, sz), false);
    for (let i = 0; i < 40; i++) {
      const a = rand() * Math.PI * 2, rr = rand() * 0.065;
      const g = new THREE.BoxGeometry(0.009, 0.44, 0.003).rotateZ((rand() - 0.5) * 0.22).rotateX((rand() - 0.5) * 0.22);
      b.add('woodLight', g.translate(sx + Math.cos(a) * rr, floor + 0.62 + rand() * 0.05, sz + Math.sin(a) * rr), false);
    }
    bounds.push({ x0: sx - 0.25, x1: sx + 0.25, z0: sz - 0.25, z1: sz + 0.25 });
  }

  // ---------------- 光明燈 wall (west wall): tiers of small lamps, each with a red name slip ----------------
  {
    const cols = mobile ? 9 : 11, rows = 7;
    const W = 2.7, Hc = 2.1, D = 0.36;
    const zc = -11.2, x = -wallIn + D / 2;
    b.add('wood', box(D + 0.06, 0.5, W + 0.1, x, floor + 0.25, zc));                       // base cabinet
    b.add('giltCarve', box(0.03, 0.3, W - 0.1, x + D / 2 + 0.02, floor + 0.26, zc), false);
    b.add('wood', box(0.04, Hc, W, x - D / 2 + 0.02, floor + 0.5 + Hc / 2, zc), false);   // back board
    for (const s of [-1, 1]) b.add('wood', box(D, Hc, 0.06, x, floor + 0.5 + Hc / 2, zc + s * W / 2));
    b.add('wood', box(D + 0.1, 0.1, W + 0.2, x + 0.02, floor + 0.55 + Hc, zc));
    b.add('giltCarve', box(0.04, 0.26, W, x + D / 2 + 0.02, floor + 0.72 + Hc, zc), false);
    const cw = (W - 0.1) / cols, ch = (Hc - 0.06) / rows;
    for (let r = 0; r < rows; r++) {
      const y = floor + 0.53 + ch * r;
      b.add('wood', box(D - 0.04, 0.025, W - 0.1, x, y, zc), false);                       // shelf
      b.add('gilt', box(0.012, 0.02, W - 0.1, x + D / 2 - 0.03, y + 0.012, zc), false);    // gilt shelf lip
      for (let c = 0; c < cols; c++) {
        const z = zc - W / 2 + 0.05 + cw * (c + 0.5);
        b.add('gilt', lathe([[0, 0], [0.04, 0], [0.045, 0.02], [0.03, 0.035], [0.034, 0.06], [0, 0.07]], 8, x + 0.02, y + 0.012, z), false); // lotus seat
        b.add('lampGlow', new THREE.SphereGeometry(0.03, 8, 6).scale(1, 1.25, 1).translate(x + 0.02, y + 0.115, z), false);
        b.add('cushion', box(0.004, ch * 0.38, cw * 0.36, x + D / 2 - 0.05, y + ch * 0.32, z), false); // name slip
      }
    }
    bounds.push({ x0: -wallIn, x1: x + D / 2 + 0.06, z0: zc - W / 2 - 0.08, z1: zc + W / 2 + 0.08 });
  }

  // ---------------- carved lattice screens on both side walls (front bays) ----------------
  const lattice = (xFace: number, s: number, zc: number, W: number, Hc: number, y0: number) => {
    const x = xFace - s * 0.04;
    b.add('wood', box(0.08, Hc + 0.12, 0.08, x, y0 + Hc / 2, zc - W / 2));
    b.add('wood', box(0.08, Hc + 0.12, 0.08, x, y0 + Hc / 2, zc + W / 2));
    b.add('wood', box(0.08, 0.08, W, x, y0 + Hc + 0.02, zc));
    b.add('wood', box(0.08, 0.08, W, x, y0 - 0.02, zc));
    b.add('giltCarve', box(0.03, 0.3, W - 0.08, x, y0 + Hc - 0.2, zc), false);               // carved head rail
    b.add('giltCarve', box(0.03, 0.42, W - 0.08, x, y0 + 0.24, zc), false);                  // carved apron
    b.add('cloth', box(0.012, Hc - 0.84, W - 0.1, xFace - s * 0.012, y0 + Hc / 2 - 0.02, zc), false); // dark backing
    // lattice: vertical + horizontal bars, with a smaller diagonal (冰裂-like) interlace in the middle
    const gx = 0.11, top = y0 + Hc - 0.36, bot = y0 + 0.46;
    for (let z = zc - W / 2 + gx; z < zc + W / 2 - 0.04; z += gx) b.add('wood', box(0.035, top - bot, 0.022, x, (top + bot) / 2, z), false);
    for (let y = bot + gx; y < top - 0.02; y += gx) b.add('wood', box(0.035, 0.022, W - 0.08, x, y, zc), false);
    const midY = (top + bot) / 2;
    for (const a of [Math.PI / 4, -Math.PI / 4]) {
      const g = new THREE.BoxGeometry(0.04, 0.022, Math.min(W, top - bot) * 0.9).rotateX(a).translate(x - s * 0.01, midY, zc);
      b.add('gilt', g, false);
    }
    b.add('gilt', new THREE.TorusGeometry(Math.min(W, top - bot) * 0.22, 0.018, 6, 28).rotateY(Math.PI / 2).translate(x - s * 0.012, midY, zc), false);
  };
  for (const s of [-1, 1]) {
    lattice(s * wallIn, s, -8.75, 1.5, 2.6, floor + 0.3);
    bounds.push({ x0: s > 0 ? wallIn - 0.12 : -wallIn, x1: s > 0 ? wallIn : -wallIn + 0.12, z0: -9.6, z1: -7.9 });
  }
  lattice(wallIn, 1, -12.9, 1.0, 2.4, floor + 0.3);

  // ---------------- 功德箱 (donation box) in front of the altar, to the right ----------------
  {
    const x = 1.95, z = -9.25, w = 0.62, h = 0.72, d = 0.46;
    b.add('candleWax', box(w, h, d, x, floor + 0.06 + h / 2, z));
    b.add('wood', box(w + 0.06, 0.06, d + 0.06, x, floor + 0.03, z));
    b.add('wood', box(w + 0.06, 0.05, d + 0.06, x, floor + 0.06 + h + 0.025, z));
    b.add('gilt', box(0.32, 0.02, 0.05, x, floor + h + 0.12, z), false);                    // coin slot frame
    b.add('cloth', box(0.26, 0.021, 0.025, x, floor + h + 0.121, z), false);                // slot
    b.add('gilt', box(w * 0.66, h * 0.5, 0.012, x, floor + 0.06 + h * 0.55, z + d / 2 + 0.006), false); // gilt front panel
    b.add('candleWax', box(w * 0.5, h * 0.36, 0.014, x, floor + 0.06 + h * 0.55, z + d / 2 + 0.01), false);
    for (const sx of [-1, 1]) b.add('gilt', box(0.03, h, 0.03, x + sx * (w / 2 - 0.0), floor + 0.06 + h / 2, z + d / 2), false);
    bounds.push({ x0: x - w / 2 - 0.05, x1: x + w / 2 + 0.05, z0: z - d / 2 - 0.05, z1: z + d / 2 + 0.05 });
  }

  // ---------------- altar offerings ----------------
  const { ty1, tz1, ty2, tz2 } = altar;
  // 敬茶三杯 on a small lacquer tray, front of the upper table
  {
    const z = tz1 + 0.27;
    b.add('candleWax', box(0.62, 0.02, 0.2, 0, ty1 + 0.01, z), false);
    for (const x of [-0.2, 0, 0.2]) {
      b.add('porcelain', lathe([[0, 0], [0.02, 0], [0.022, 0.006], [0.03, 0.014], [0.036, 0.05], [0.033, 0.052], [0.028, 0.02], [0, 0.016]], 14, x, ty1 + 0.02, z), false);
      b.add('cloth', cyl(0.03, 0.03, 0.002, x, ty1 + 0.064, z, 12), false); // tea surface
    }
  }
  // flowers in the two gilt vases (vase mouths at x ±0.55, z tz1 - 0.1, y ty1 + 0.3)
  for (const s of [-1, 1]) {
    const vx = s * 0.55, vz = tz1 - 0.1;
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 + s, r = 0.05 + (k % 2) * 0.04;
      const fx = vx + Math.cos(a) * r, fz = vz + Math.sin(a) * r * 0.6, fy = ty1 + 0.42 + (k % 3) * 0.05;
      b.add('bambooLeaf', new THREE.SphereGeometry(0.05, 6, 4).scale(1, 0.25, 0.5).rotateZ(Math.cos(a) * 0.7).translate((vx + fx) / 2, fy - 0.07, (vz + fz) / 2), false);
      for (let pt = 0; pt < 5; pt++) {
        const pa = (pt / 5) * Math.PI * 2;
        b.add('flower', new THREE.SphereGeometry(0.022, 6, 4).scale(1, 0.4, 0.6).translate(0.018, 0, 0).rotateY(pa).translate(fx, fy, fz), false);
      }
      b.add('candle', new THREE.SphereGeometry(0.009, 6, 4).translate(fx, fy + 0.006, fz), false);
    }
  }
  // fruit plate in the centre of the lower table (the side plates are in shrine.ts)
  {
    const x = 0, z = tz2 - 0.12;
    b.add('gilt', lathe([[0, 0], [0.05, 0], [0.04, 0.04], [0.15, 0.055], [0.16, 0.07], [0, 0.07]], 18, x, ty2, z), false);
    const pile: [number, number, number][] = [[-0.06, 0, -0.03], [0.06, 0, -0.03], [0, 0, 0.06], [0, 0.065, 0], [0.08, 0, 0.05]];
    for (const [ox, oy, oz] of pile) b.add('fruit', new THREE.SphereGeometry(0.05, 12, 9).scale(1, 0.95, 1).translate(x + ox, ty2 + 0.12 + oy, z + oz), false);
  }

  // incense planted in the altar censers (merged: one stick mesh + one ember mesh)
  {
    const sticks: THREE.BufferGeometry[] = [], tips: THREE.BufferGeometry[] = [];
    const plant = (cx: number, cy: number, cz: number, n: number, rr: number, h0: number) => {
      for (let i = 0; i < n; i++) {
        const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * rr;
        const h = h0 + (rand() - 0.5) * 0.05;
        const tilt = THREE.MathUtils.degToRad((rand() * 2 - 1) * 6), dir = rand() * Math.PI * 2;
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.cos(dir) * tilt, 0, Math.sin(dir) * tilt));
        const p = new THREE.Vector3(cx + Math.cos(a) * r, cy, cz + Math.sin(a) * r);
        const m = new THREE.Matrix4().compose(p, q, new THREE.Vector3(1, h, 1));
        sticks.push(new THREE.CylinderGeometry(0.0015, 0.0015, 1, 5, 1).translate(0, 0.5, 0).applyMatrix4(m));
        const t = new THREE.Vector3(0, h, 0).applyQuaternion(q).add(p);
        tips.push(new THREE.SphereGeometry(0.0024, 6, 4).scale(1, 2.6, 1).applyQuaternion(q).translate(t.x, t.y, t.z));
      }
    };
    plant(0, ty1 + 0.29, tz1 + 0.05, mobile ? 9 : 15, 0.12, 0.26);   // main censer (ash surface at ty1 + 0.3)
    plant(0, ty2 + 0.09, tz2 + 0.1, 3, 0.03, 0.22);                    // small pot on the lower table
    b.add('ashBed', cyl(0.085, 0.085, 0.006, 0, ty2 + 0.094, tz2 + 0.1, 16), false);
    const strip = (g: THREE.BufferGeometry) => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal') n.deleteAttribute(k); return n; };
    const sm = new THREE.Mesh(mergeGeometries(sticks.map(strip))!, getStickMat());
    const tm = new THREE.Mesh(mergeGeometries(tips.map(strip))!, getEmberMat());
    content.add(sm, tm);
  }
  return bounds;
}

/** Bronze bell (鐘) in a wooden frame on the 正殿 verandah, west bay. The bell hangs from its own
 * pivot so it can swing when struck. Returns the pivot, its world position and a collision box. */
export function buildBell(b: Builder, content: THREE.Group, bronze: THREE.Material, hY: number) {
  const x = -5.6, z = -6.7, top = hY + 2.55;
  // frame: two posts on stone feet, a crossbeam with upturned ends, braces
  for (const s of [-1, 1]) {
    b.add('stoneStep', box(0.3, 0.12, 0.42, x + s * 0.68, hY + 0.06, z));
    b.add('woodLight', box(0.13, top - hY, 0.13, x + s * 0.68, (hY + top) / 2, z));
    b.add('woodLight', new THREE.BoxGeometry(0.07, 0.5, 0.07).rotateZ(s * 0.75).translate(x + s * 0.5, top - 0.3, z), false);
  }
  b.add('woodLight', box(1.7, 0.16, 0.18, x, top + 0.05, z));
  for (const s of [-1, 1]) b.add('woodLight', new THREE.BoxGeometry(0.16, 0.1, 0.18).rotateZ(-s * 0.35).translate(x + s * 0.9, top + 0.1, z), false);
  const pivot = new THREE.Group();
  pivot.position.set(x, top - 0.03, z);
  const prof: [number, number][] = [
    [0, -0.06], [0.13, -0.07], [0.2, -0.12], [0.24, -0.26], [0.26, -0.5], [0.29, -0.7], [0.32, -0.78], [0.33, -0.82],
    [0.3, -0.82], [0.27, -0.74], [0.24, -0.52], [0.22, -0.28], [0.17, -0.16], [0, -0.13],
  ];
  const parts: THREE.BufferGeometry[] = [];
  for (const y of [-0.3, -0.62, -0.74]) parts.push(new THREE.TorusGeometry(y < -0.7 ? 0.305 : y < -0.5 ? 0.278 : 0.248, 0.012, 6, 32).rotateX(Math.PI / 2).translate(0, y, 0));
  parts.push(new THREE.TorusGeometry(0.06, 0.018, 6, 14).translate(0, -0.02, 0)); // hanging loop (蒲牢)
  for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + 0.4; parts.push(new THREE.SphereGeometry(0.035, 8, 6).translate(Math.cos(a) * 0.272, -0.58, Math.sin(a) * 0.272)); } // striking bosses
  const strip = (g: THREE.BufferGeometry) => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal') n.deleteAttribute(k); return n; };
  const bell = new THREE.Mesh(mergeGeometries([...parts.map(strip), strip(lathe(prof, 28, 0, 0, 0))])!, bronze);
  bell.name = 'bell';
  bell.castShadow = true;
  pivot.add(bell);
  content.add(pivot);
  return { pivot, mesh: bell, pos: new THREE.Vector3(x, hY + 1.6, z), bounds: { x0: x - 0.85, x1: x + 0.85, z0: z - 0.26, z1: z + 0.26 } };
}
