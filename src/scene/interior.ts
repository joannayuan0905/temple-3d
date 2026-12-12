import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { L } from '../layout';
import { rand } from '../textures';
import { box, type Builder } from './geo';
import { lathe } from './craft';
import { IncenseSticks, randomStick, seeded } from './burner';

// 正殿 fixed furnishings, merged into the hall fold's existing per-material meshes (no new draw calls
// except one merged incense mesh + one merged ember mesh): the red-lacquer 六十甲子籤詩櫃 (60 drawers,
// 龍邊 east wall, back bay) and incense planted in the altar censers. Everything else of the Direction A layout (stations ①–⑨, offerings, 匾, 宮燈) is in hallA.ts.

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
    const zc = -12.35, x = wallIn - D / 2; // deep in the 龍邊 back bay, behind the 籤筒 (hallA ③)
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
      b.add('candleWax', box(0.03, dh - 0.018, dw - 0.018, x - D / 2 + 0.03, y, z), false);        // red-lacquer drawer front
      b.add('woodLight', box(0.006, dh * 0.34, dw * 0.42, x - D / 2 + 0.013, y + dh * 0.18, z), false); // pale number slip
      b.add('gilt', new THREE.SphereGeometry(0.009, 6, 4).translate(x - D / 2 + 0.006, y - dh * 0.16, z), false); // pull
    }
    bounds.push({ x0: x - D / 2 - 0.05, x1: wallIn, z0: zc - W / 2 - 0.05, z1: zc + W / 2 + 0.05 });
  }

  const { ty1, tz1 } = altar;

  // incense planted in the main altar censer: the same instanced two-tone sticks as the 天公爐 (seeded, uneven heights)
  {
    const n = mobile ? 9 : 15, cx = 0, cy = ty1 + 0.29 - 0.03, cz = tz1 + 0.05, rr = 0.12; // ash surface at ty1 + 0.3
    const sticks = new IncenseSticks(n);
    const r = seeded(0x51c3e9);
    for (let k = 0; k < n * 5; k++) rand(); // keep the shared scene PRNG sequence as before
    const q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * rr;
      const st = randomStick(r);
      q.setFromEuler(e.set(st.tiltX, 0, st.tiltZ));
      sticks.set(i, p.set(cx + Math.cos(a) * d, cy, cz + Math.sin(a) * d), q, st.foot, st.body, st.ash);
    }
    sticks.commit();
    content.add(...sticks.meshes);
  }
  return bounds;
}

/** Bronze bell (鐘) in a wooden frame on the 正殿 verandah, west bay. The bell hangs from its own
 * pivot so it can swing when struck. Returns the pivot, its world position and a collision box. */
export function buildBell(b: Builder, content: THREE.Group, bronze: THREE.Material, hY: number) {
  const x = -5.6, z = -6.7, top = hY + 3.05; // bell rim hangs ≈ 2.2 m above the verandah floor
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
  return { pivot, mesh: bell, pos: new THREE.Vector3(x, hY + 2.1, z), bounds: { x0: x - 0.85, x1: x + 0.85, z0: z - 0.26, z1: z + 0.26 } };
}
