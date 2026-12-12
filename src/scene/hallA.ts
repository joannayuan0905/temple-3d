import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { L } from '../layout';
import { atlasColorUV, atlasLabelUV, type AtlasColor, type AtlasLabel } from '../textures';
import { box, cyl, worldUV, type Builder } from './geo';
import { lathe } from './craft';
import type { AltarInfo } from './interior';

// 正殿 Direction A「香火鼎盛老廟」(ref. 龍山寺 × 行天宮). Standing in the hall FACING the shrine:
// 龍邊 = viewer's right (+x, flow in), 虎邊 = viewer's left (−x, flow out). Deliberately not mirrored.
//   龍邊 along the east wall: ① 取香金紙／香油錢桌 → ② 貼牆紅木功德箱 → ③ 大竹籤筒 + 六十甲子籤詩櫃 (interior.ts)
//   中軸: ④ 三張微錯位厚拜墊 + 木跪凳 → ⑤ 下桌七樣供品 → ⑥ 頂桌香爐・劍蘭・油燈 → ⑦ 神龕 (shrine.ts)
//   overhead: 「忠義千秋」匾 tilted 15°, 八仙彩 on the front beam and over the door, a pair of swaying 宮燈
//   虎邊 along the west wall: ⑧ 暖金點陣光明燈牆 (one emissive texture, no lights) → ⑨ 平安符架 + 結緣經書架
// Draw calls: everything small shares the `propAtlas` material (colour swatches + calligraphy labels);
// big pieces reuse the hall's wood / lacquer / gilt meshes. New meshes: propAtlas, lampWall, plaqueZY,
// valance, and one mesh per 宮燈 (2). No point lights.

type Box = { x0: number; x1: number; z0: number; z1: number };
/** A raised flat pad on the floor (拜墊 / 跪凳) — used by the 筊 physics as floor height. */
export interface Pad { x: number; z: number; rot: number; hw: number; hd: number; top: number; /** rise per metre along the pad's local +z (toward the worshipper), 0 = flat */ slope?: number }
export interface HallA {
  bounds: Box[];
  flames: THREE.Vector3[];
  lanterns: { pivot: THREE.Group; phase: number }[];
  pads: Pad[];
  /** resting pose of the two 筊 on the red plate (flat face up / down, yaw) */
  jiaobeiRest: { pos: THREE.Vector3; flatUp: boolean; yaw: number }[];
}

const deg = THREE.MathUtils.degToRad;
function prng(seed: number) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** paint a whole geometry with one atlas swatch */
function tint(g: THREE.BufferGeometry, col: AtlasColor) {
  const [u, v] = atlasColorUV(col);
  const n = g.attributes.position.count;
  const uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { uv[i * 2] = u; uv[i * 2 + 1] = v; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}
/** box rotated about y, then placed */
const rbox = (w: number, h: number, d: number, x: number, y: number, z: number, ry = 0) => new THREE.BoxGeometry(w, h, d).rotateY(ry).translate(x, y, z);
/** orient a +y-built geometry along `dir` and put its base at `p` */
function along(g: THREE.BufferGeometry, p: THREE.Vector3, dir: THREE.Vector3) {
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize()));
  return g.translate(p.x, p.y, p.z);
}

export function buildHallA(b: Builder, content: THREE.Group, hY: number, altar: AltarInfo, mobile: boolean, lanternMat: THREE.Material): HallA {
  const H = L.hall;
  const wallIn = H.x1 - 0.36;          // 7.14: inner face of the side walls
  const floor = hY + 0.04;
  const bounds: Box[] = [];
  const flames: THREE.Vector3[] = [];
  const rnd = prng(2024);
  const P = (g: THREE.BufferGeometry, col: AtlasColor) => b.add('propAtlas', tint(g, col), false);
  /** calligraphy label (plane facing +z before `ry`) */
  const label = (name: AtlasLabel, w: number, h: number, x: number, y: number, z: number, ry: number, rx = 0) => {
    const g = new THREE.PlaneGeometry(w, h);
    const [u0, v0, u1, v1] = atlasLabelUV(name);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
    g.rotateX(rx).rotateY(ry).translate(x, y, z);
    b.add('propAtlas', g, false);
  };
  const FACE_W = -Math.PI / 2, FACE_E = Math.PI / 2; // label facing −x (east wall, into the hall) / +x (west wall)
  const plate = (key: string, r: number, x: number, y: number, z: number) =>
    b.add(key, lathe([[0, 0], [r * 0.4, 0], [r * 0.35, 0.012], [r * 0.95, 0.018], [r, 0.026], [0, 0.026]], 20, x, y, z), false);

  // =============================== 龍邊 (east, +x) ===============================
  // ① 取香金紙／香油錢桌 — against the wall just inside the door: incense, gold paper, the 香油錢 box
  {
    const x = 6.8, z = -8.2, hT = 0.82, top = floor + hT;
    b.add('wood', box(0.62, 0.05, 1.14, x, top - 0.025, z));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add('wood', box(0.06, hT - 0.05, 0.06, x + sx * 0.26, floor + (hT - 0.05) / 2, z + sz * 0.52), false);
    b.add('cushion', box(0.012, 0.56, 1.12, x - 0.316, top - 0.31, z), false);           // red front cloth
    b.add('gilt', box(0.014, 0.03, 1.12, x - 0.318, top - 0.05, z), false);               // gilt hem
    label('xiangyou', 0.42, 0.16, x - 0.325, top - 0.27, z + 0.2, FACE_W);
    // gold paper (金紙) — three uneven stacks, one tied with red paper
    const stack = (sx: number, sz: number, n: number, band: boolean) => {
      for (let i = 0; i < n; i++) P(rbox(0.14, 0.011, 0.21, x + sx, top + 0.006 + i * 0.011, z + sz, (rnd() - 0.5) * 0.12), i % 3 === 2 ? 'goldPaperDark' : 'goldPaper');
      if (band) P(rbox(0.145, n * 0.011 + 0.004, 0.035, x + sx, top + n * 0.0055, z + sz, 0.02), 'paperRed');
    };
    stack(-0.08, -0.42, 7, false);
    stack(0.06, -0.24, 11, true);
    stack(-0.1, -0.06, 4, false);
    // incense: a bamboo holder with a standing bundle, and wrapped bundles lying beside it
    P(cyl(0.05, 0.05, 0.2, x + 0.14, top, z + 0.14, 10), 'bamboo');
    P(cyl(0.032, 0.03, 0.42, x + 0.14, top + 0.06, z + 0.14, 8), 'incense');
    for (let i = 0; i < 3; i++) {
      const g = new THREE.CylinderGeometry(0.02, 0.02, 0.36, 7).rotateX(Math.PI / 2).rotateY(0.08 * i - 0.05);
      P(g.translate(x - 0.1 + i * 0.012, top + 0.02 + (i === 2 ? 0.036 : 0), z + 0.16 + (i % 2) * 0.042), 'incense');
      P(new THREE.CylinderGeometry(0.022, 0.022, 0.05, 7).rotateX(Math.PI / 2).translate(x - 0.1 + i * 0.012, top + 0.02 + (i === 2 ? 0.036 : 0), z + 0.16 + (i % 2) * 0.042), 'paperRed');
    }
    // 香油錢 box + a register book
    b.add('candleWax', box(0.2, 0.15, 0.17, x - 0.06, top + 0.075, z + 0.43));
    b.add('gilt', box(0.12, 0.012, 0.03, x - 0.06, top + 0.156, z + 0.43), false);
    P(rbox(0.16, 0.018, 0.22, x + 0.16, top + 0.009, z + 0.4, 0.12), 'sutraCream');
    bounds.push({ x0: x - 0.34, x1: wallIn, z0: z - 0.6, z1: z + 0.6 });
  }
  // ② 貼牆紅木功德箱
  {
    const x = 6.86, z = -9.32, w = 0.66, d = 0.5, h = 0.8;
    b.add('wood', box(d + 0.06, 0.06, w + 0.06, x, floor + 0.03, z));
    b.add('candleWax', box(d, h, w, x, floor + 0.06 + h / 2, z));
    b.add('wood', box(d + 0.06, 0.05, w + 0.06, x, floor + 0.06 + h + 0.025, z));
    b.add('gilt', box(0.06, 0.02, 0.36, x - 0.04, floor + h + 0.125, z), false);          // coin slot frame
    b.add('cloth', box(0.028, 0.021, 0.28, x - 0.04, floor + h + 0.126, z), false);        // slot
    for (const s of [-1, 1]) b.add('gilt', box(0.03, h, 0.03, x - d / 2, floor + 0.06 + h / 2, z + s * w / 2), false);
    b.add('gilt', box(0.01, 0.24, 0.54, x - d / 2 - 0.004, floor + 0.06 + h * 0.62, z), false); // gilt plate behind the characters
    label('gongde', 0.5, 0.19, x - d / 2 - 0.011, floor + 0.06 + h * 0.62, z, FACE_W);
    bounds.push({ x0: x - d / 2 - 0.05, x1: wallIn, z0: z - w / 2 - 0.05, z1: z + w / 2 + 0.05 });
  }
  // ③ 大竹籤筒 on a turned stand, in front of the 六十甲子籤詩櫃 (cabinet itself: interior.ts, z −12.35)
  {
    const x = 6.28, z = -11.1;
    b.add('wood', cyl(0.2, 0.24, 0.46, x, floor, z, 18));
    b.add('gilt', new THREE.TorusGeometry(0.2, 0.012, 5, 20).rotateX(Math.PI / 2).translate(x, floor + 0.46, z), false);
    P(cyl(0.125, 0.12, 0.44, x, floor + 0.46, z, 18), 'bamboo');
    for (const y of [0.52, 0.84]) b.add('candleWax', new THREE.TorusGeometry(0.124, 0.011, 5, 20).rotateX(Math.PI / 2).translate(x, floor + y, z), false);
    for (let i = 0; i < 46; i++) {
      const a = rnd() * Math.PI * 2, r = rnd() * 0.1;
      const g = new THREE.BoxGeometry(0.012, 0.6, 0.004).rotateZ((rnd() - 0.5) * 0.24).rotateX((rnd() - 0.5) * 0.24);
      P(g.translate(x + Math.cos(a) * r, floor + 0.8 + rnd() * 0.08, z + Math.sin(a) * r), 'stick');
    }
    bounds.push({ x0: x - 0.27, x1: x + 0.27, z0: z - 0.27, z1: z + 0.27 });
    // label on the cabinet crest (crest board at x ≈ 6.70, y floor + 2.04, z −12.35)
    label('lingqian', 1.12, 0.175, 6.675, floor + 2.04, -12.35, FACE_W);
  }

  // =============================== 中軸 ===============================
  // ④ three thick red 拜墊, each turned a few degrees and unevenly spaced, + a wooden 跪凳
  const pads: Pad[] = [];
  {
    const cw = 0.6, cd = 0.48, rr = 0.1;
    const shape = new THREE.Shape();
    shape.moveTo(-cw / 2 + rr, -cd / 2);
    shape.lineTo(cw / 2 - rr, -cd / 2); shape.quadraticCurveTo(cw / 2, -cd / 2, cw / 2, -cd / 2 + rr);
    shape.lineTo(cw / 2, cd / 2 - rr); shape.quadraticCurveTo(cw / 2, cd / 2, cw / 2 - rr, cd / 2);
    shape.lineTo(-cw / 2 + rr, cd / 2); shape.quadraticCurveTo(-cw / 2, cd / 2, -cw / 2, cd / 2 - rr);
    shape.lineTo(-cw / 2, -cd / 2 + rr); shape.quadraticCurveTo(-cw / 2, -cd / 2, -cw / 2 + rr, -cd / 2);
    const base = new THREE.ExtrudeGeometry(shape, { depth: 0.08, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.025, bevelSegments: 3, curveSegments: 5 });
    base.rotateX(-Math.PI / 2).translate(0, 0.02, 0); // 0 … 0.12 m
    const C = [{ x: -0.97, z: -9.04, r: deg(4) }, { x: 0.05, z: -9.17, r: deg(-3) }, { x: 0.94, z: -8.99, r: deg(5) }];
    for (const c of C) {
      b.add('cushion', base.clone().rotateY(c.r).translate(c.x, floor, c.z), false);
      b.add('gilt', new THREE.CylinderGeometry(0.1, 0.1, 0.004, 20).translate(c.x, floor + 0.122, c.z), false);  // embroidered roundel
      b.add('gilt', new THREE.TorusGeometry(0.1, 0.005, 4, 20).rotateX(Math.PI / 2).translate(c.x, floor + 0.124, c.z), false);
      pads.push({ x: c.x, z: c.z, rot: c.r, hw: cw / 2 + 0.02, hd: cd / 2 + 0.02, top: floor + 0.12 });
    }
    // 斜式跪凳 (the old-temple kneeler): 前低後高 — the low edge faces the altar (local −z), the high edge is toward the
    // worshipper (local +z). 66 cm wide × 38 cm deep, 14 cm at the front → 22 cm at the back (12° slope), a deep-stained
    // wooden box under a thick, round-edged dark-red leather cushion.
    {
      const kx = 0.08, kz = -8.5, kr = deg(-2);
      const KW = 0.66, KD = 0.38, F = 0.14, TILT = deg(12), tn = Math.tan(TILT);
      const CUSH = 0.056;                                   // cushion thickness (bevelled slab)
      const yTop = (v: number) => F + (v + KD / 2) * tn;     // top surface of the cushion at local depth v
      const yBox = (v: number) => yTop(v) - CUSH;            // underside of the cushion = top of the wooden box
      const place = (g: THREE.BufferGeometry) => g.rotateY(kr).translate(kx, floor, kz);
      // side boards (trapezoids in the z–y plane, 3.5 cm thick)
      for (const sx of [-1, 1]) {
        const sh = new THREE.Shape();
        sh.moveTo(-KD / 2, 0); sh.lineTo(KD / 2, 0); sh.lineTo(KD / 2, yBox(KD / 2)); sh.lineTo(-KD / 2, yBox(-KD / 2)); sh.closePath();
        const g = new THREE.ExtrudeGeometry(sh, { depth: 0.035, bevelEnabled: false }); // shape x → local z, extrude z → local x
        g.rotateY(-Math.PI / 2).translate(sx * (KW / 2 - 0.045) + (sx > 0 ? 0.035 : 0), 0, 0);
        b.add('woodDeepV', worldUV(place(g)), false);
      }
      // front (low) and back (high) boards + a toe-kick moulding
      const fh = yBox(-KD / 2 + 0.02), bh = yBox(KD / 2 - 0.02);
      b.add('woodDeep', worldUV(place(new THREE.BoxGeometry(KW - 0.01, fh, 0.035).translate(0, fh / 2, -KD / 2 + 0.0175))), false);
      b.add('woodDeep', worldUV(place(new THREE.BoxGeometry(KW - 0.01, bh, 0.035).translate(0, bh / 2, KD / 2 - 0.0175))), false);
      b.add('woodDeep', worldUV(place(new THREE.BoxGeometry(KW + 0.03, 0.022, KD + 0.03).translate(0, 0.011, 0))), false);
      // cushion: rounded rectangle, bevelled so the edge is a plump roll, tilted to the box top
      const cw = KW + 0.02 - 0.04, cd = (KD + 0.02) / Math.cos(TILT) - 0.04, rr = 0.05;
      const sh = new THREE.Shape();
      sh.moveTo(-cw / 2 + rr, -cd / 2);
      sh.lineTo(cw / 2 - rr, -cd / 2); sh.quadraticCurveTo(cw / 2, -cd / 2, cw / 2, -cd / 2 + rr);
      sh.lineTo(cw / 2, cd / 2 - rr); sh.quadraticCurveTo(cw / 2, cd / 2, cw / 2 - rr, cd / 2);
      sh.lineTo(-cw / 2 + rr, cd / 2); sh.quadraticCurveTo(-cw / 2, cd / 2, -cw / 2, cd / 2 - rr);
      sh.lineTo(-cw / 2, -cd / 2 + rr); sh.quadraticCurveTo(-cw / 2, -cd / 2, -cw / 2 + rr, -cd / 2);
      const cg = new THREE.ExtrudeGeometry(sh, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.022, bevelSize: 0.02, bevelSegments: 4, curveSegments: 8 });
      cg.translate(0, 0, -0.012 / 2).rotateX(-Math.PI / 2); // thickness → +y, centred
      cg.rotateX(-TILT);                                      // rises toward +z
      cg.translate(0, yTop(0) - CUSH / 2, 0);
      b.add('leather', place(cg), false);
      // two small button tufts on the cushion
      for (const bx of [-0.17, 0.17]) {
        const v = 0.0;
        b.add('gilt', place(new THREE.SphereGeometry(0.012, 8, 6).scale(1, 0.5, 1).translate(bx, yTop(v) + 0.002, v)), false);
      }
      pads.push({ x: kx, z: kz, rot: kr, hw: KW / 2 + 0.02, hd: KD / 2 + 0.02, top: floor + yTop(0), slope: tn });
      bounds.push({ x0: kx - 0.37, x1: kx + 0.37, z0: kz - 0.22, z1: kz + 0.22 });
    }
  }

  // ⑤ 下桌: seven offerings at different heights, deliberately uneven (left → right facing the altar)
  const { ty1, tz1, ty2, tz2 } = altar;
  const T = ty2, Z = tz2;
  // a 《明聖經》 on a red cloth
  {
    const x = -1.2, z = Z + 0.02, r = 0.14;
    P(rbox(0.3, 0.006, 0.26, x, T + 0.003, z, 0.1), 'sutraRed');
    P(rbox(0.2, 0.004, 0.27, x, T + 0.008, z, r), 'sutraYellow');
    P(rbox(0.19, 0.024, 0.258, x + 0.004, T + 0.022, z, r), 'sutraCream');
    P(rbox(0.2, 0.004, 0.27, x, T + 0.036, z, r), 'sutraYellow');
    label('mingsheng', 0.17, 0.24, x, T + 0.0385, z, r, -Math.PI / 2);
  }
  // b 鳳梨 (faceted body reads as the diamond rind) on a small gilt plate — the tallest offering
  {
    const x = -0.86, z = Z - 0.16;
    plate('gilt', 0.12, x, T, z);
    P(new THREE.IcosahedronGeometry(1, 1).scale(0.075, 0.105, 0.075).translate(x, T + 0.026 + 0.1, z), 'pineapple');
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2 + rnd() * 0.3, tilt = 0.18 + (i % 3) * 0.16;
      const leaf = new THREE.ConeGeometry(0.016, 0.15 + (i % 2) * 0.04, 4).scale(1, 1, 0.35).translate(0, 0.075, 0);
      leaf.rotateZ(-tilt).rotateY(a);
      P(leaf.translate(x, T + 0.2, z), 'pineLeaf');
    }
  }
  // c 橘子 ×5 stacked as a pyramid
  {
    const x = -0.48, z = Z + 0.0, r = 0.046;
    plate('gilt', 0.15, x, T, z);
    for (const [ox, oz] of [[-0.05, -0.05], [0.05, -0.05], [-0.05, 0.05], [0.05, 0.05]]) P(new THREE.SphereGeometry(r, 12, 9).scale(1, 0.92, 1).translate(x + ox, T + 0.026 + r * 0.92, z + oz), 'orange');
    P(new THREE.SphereGeometry(r, 12, 9).scale(1, 0.92, 1).translate(x, T + 0.026 + r * 0.92 + 0.068, z), 'orange');
    P(new THREE.ConeGeometry(0.012, 0.05, 3).scale(1, 1, 0.3).rotateZ(1.2).translate(x + 0.02, T + 0.026 + 0.068 + r * 1.85, z), 'orangeLeaf');
  }
  // d 小油燈: the 下桌 has no second censer — a small brass oil lamp (one flame) sits at the centre to balance the offerings
  {
    const x = -0.09, z = Z + 0.04;
    b.add('bronze', lathe([[0, 0], [0.05, 0], [0.05, 0.01], [0.016, 0.03], [0.012, 0.085], [0.03, 0.095], [0, 0.095]], 14, x, T, z), false);
    P(lathe([[0, 0], [0.026, 0], [0.04, 0.03], [0.042, 0.055], [0.038, 0.056], [0.034, 0.03], [0, 0.012]], 14, x, T + 0.095, z), 'glass');
    P(cyl(0.036, 0.036, 0.003, x, T + 0.135, z, 12), 'brass');
    b.add('candle', new THREE.ConeGeometry(0.009, 0.036, 8).translate(x, T + 0.157, z), false);
    flames.push(new THREE.Vector3(x, T + 0.16, z));
  }
  // e 紅龜粿 on a leaf, porcelain plate
  {
    const x = 0.3, z = Z - 0.13;
    plate('porcelain', 0.14, x, T, z);
    P(cyl(0.115, 0.115, 0.004, x, T + 0.026, z, 18), 'leafPlate');
    for (const [ox, oy, oz, ry] of [[-0.055, 0, -0.03, 0.3], [0.06, 0, -0.015, -0.2], [0.0, 0.034, 0.045, 1.2]]) {
      P(new THREE.SphereGeometry(0.056, 14, 8).scale(1, 0.36, 0.76).rotateY(ry).translate(x + ox, T + 0.05 + oy, z + oz), 'redCake');
    }
  }
  // f 壽桃 (four peach buns, pink tips) on a red plate
  {
    const x = 0.63, z = Z + 0.03;
    plate('candleWax', 0.13, x, T, z);
    const bun = (bx: number, by: number, bz: number) => {
      P(lathe([[0, 0], [0.035, 0], [0.048, 0.022], [0.046, 0.05], [0.03, 0.074], [0.012, 0.088], [0, 0.094]], 12, bx, by, bz), 'peach');
      P(new THREE.SphereGeometry(0.018, 8, 6).scale(1, 1.3, 1).translate(bx, by + 0.08, bz), 'peachTip');
    };
    for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2 + 0.4; bun(x + Math.cos(a) * 0.055, T + 0.026, z + Math.sin(a) * 0.055); }
    bun(x, T + 0.026 + 0.06, z);
  }
  // g 三杯敬茶 on a lacquer tray (moved here from the upper table)
  {
    const x = 0.97, z = Z + 0.2;
    b.add('candleWax', box(0.44, 0.02, 0.15, x, T + 0.01, z), false);
    for (const dx of [-0.14, 0, 0.14]) {
      b.add('porcelain', lathe([[0, 0], [0.02, 0], [0.022, 0.006], [0.03, 0.014], [0.036, 0.05], [0.033, 0.052], [0.028, 0.02], [0, 0.016]], 14, x + dx, T + 0.02, z), false);
      P(cyl(0.03, 0.03, 0.002, x + dx, T + 0.064, z, 12), 'tea');
    }
  }
  // h 紅盤 with the 半月木筊 resting on it (the interactive 筊 bodies: jiaobei.ts)
  const plateX = 1.27, plateZ = Z - 0.08;
  plate('candleWax', 0.14, plateX, T, plateZ);
  const jiaobeiRest = [
    { pos: new THREE.Vector3(plateX - 0.05, T + 0.034, plateZ - 0.03), flatUp: true, yaw: 0.5 },
    { pos: new THREE.Vector3(plateX + 0.06, T + 0.034, plateZ + 0.04), flatUp: false, yaw: 1.9 },
  ];

  // ⑥ 頂桌: 劍蘭 in the two gilt vases (mouths at x ±0.55, y ty1 + 0.3) — left fuller and redder, right leaner
  {
    const vz = tz1 - 0.1;
    const glad = (vx: number, stems: { a: number; tilt: number; h: number; col: AtlasColor }[]) => {
      const base = new THREE.Vector3(vx, ty1 + 0.27, vz);
      for (const s of stems) {
        const dir = new THREE.Vector3(Math.sin(s.tilt) * Math.cos(s.a), Math.cos(s.tilt), Math.sin(s.tilt) * Math.sin(s.a) * 0.6);
        P(along(new THREE.CylinderGeometry(0.0035, 0.005, s.h, 4).translate(0, s.h / 2, 0), base, dir), 'gladLeaf');
        const n = 8;
        for (let k = 0; k < n; k++) {
          const t = 0.42 + (k / (n - 1)) * 0.55;
          const p = base.clone().addScaledVector(dir, s.h * t);
          const side = (k % 2 ? 1 : -1) * 0.012;
          const sz = 0.024 * (1 - t * 0.45);
          P(new THREE.SphereGeometry(sz, 6, 4).scale(1, 0.75, 1).translate(p.x + side * Math.cos(s.a + 1.5), p.y, p.z + side * Math.sin(s.a + 1.5)), k > n - 3 ? 'gladLeaf' : s.col);
        }
      }
      for (let i = 0; i < 3; i++) {
        const a = rnd() * Math.PI * 2, tilt = 0.12 + rnd() * 0.2, h = 0.34 + rnd() * 0.12;
        const dir = new THREE.Vector3(Math.sin(tilt) * Math.cos(a), Math.cos(tilt), Math.sin(tilt) * Math.sin(a) * 0.6);
        P(along(new THREE.ConeGeometry(0.012, h, 3).scale(1, 1, 0.3).translate(0, h / 2, 0), base, dir), 'gladLeaf');
      }
    };
    glad(-0.55, [
      { a: Math.PI, tilt: 0.28, h: 0.7, col: 'gladRed' }, { a: Math.PI * 0.8, tilt: 0.12, h: 0.74, col: 'gladRed' },
      { a: 0.3, tilt: 0.2, h: 0.62, col: 'gladRed' }, { a: Math.PI * 1.3, tilt: 0.34, h: 0.58, col: 'gladPink' },
      { a: Math.PI * 0.5, tilt: 0.06, h: 0.66, col: 'gladRed' },
    ]);
    glad(0.55, [
      { a: 0.1, tilt: 0.3, h: 0.6, col: 'gladPink' }, { a: -0.4, tilt: 0.18, h: 0.54, col: 'gladPink' },
      { a: Math.PI * 0.9, tilt: 0.14, h: 0.5, col: 'gladRed' }, { a: 0.5, tilt: 0.42, h: 0.46, col: 'gladPink' },
    ]);
    // 點香油燈: one small brass oil lamp, front-right of the censer, with a tiny flame (shares the candle glow)
    const ox = 0.36, oz = tz1 + 0.27;
    b.add('bronze', lathe([[0, 0], [0.05, 0], [0.05, 0.01], [0.016, 0.03], [0.012, 0.085], [0.03, 0.095], [0, 0.095]], 14, ox, ty1, oz), false);
    P(lathe([[0, 0], [0.026, 0], [0.04, 0.03], [0.042, 0.055], [0.038, 0.056], [0.034, 0.03], [0, 0.012]], 14, ox, ty1 + 0.095, oz), 'glass');
    P(cyl(0.036, 0.036, 0.003, ox, ty1 + 0.135, oz, 12), 'brass');
    b.add('candle', new THREE.ConeGeometry(0.009, 0.036, 8).translate(ox, ty1 + 0.157, oz), false);
    flames.push(new THREE.Vector3(ox, ty1 + 0.16, oz));
  }

  // =============================== overhead ===============================
  // 「忠義千秋」匾: hung on the beam at z −11.2 by two gilt rods, leaning 15° toward the worshipper.
  // Its lower edge stays above the sight line from eye height to the shrine crown.
  {
    const M = new THREE.Matrix4().makeTranslation(0, hY + 4.1, -11.32).multiply(new THREE.Matrix4().makeRotationX(deg(15)));
    const pw = 2.3, ph = 0.75;
    const face = new THREE.PlaneGeometry(pw, ph).translate(0, 0, 0.028);
    b.add('plaqueZY', face.applyMatrix4(M), false);
    b.add('wood', new THREE.BoxGeometry(pw + 0.12, ph + 0.1, 0.05).applyMatrix4(M), false);
    for (const s of [-1, 1]) {
      b.add('gilt', new THREE.BoxGeometry(pw + 0.16, 0.06, 0.07).translate(0, s * (ph / 2 + 0.05), 0.005).applyMatrix4(M), false);
      b.add('gilt', new THREE.BoxGeometry(0.06, ph + 0.16, 0.07).translate(s * (pw / 2 + 0.05), 0, 0.005).applyMatrix4(M), false);
    }
    const topEdge = new THREE.Vector3(0, ph / 2 + 0.08, 0).applyMatrix4(M);
    const beamBottom = hY + 5.9 - 0.14;
    for (const s of [-1, 1]) b.add('gilt', cyl(0.012, 0.012, beamBottom - topEdge.y, s * 0.95, topEdge.y, topEdge.z, 6), false);
  }
  // 八仙彩: scalloped embroidered valance — across the 匾 beam (z −11.2), and over the inside of the main doorway
  {
    const valance = (x0: number, x1: number, yTop: number, h: number, z: number, faceIn: boolean, reps: number) => {
      const W = x1 - x0, sc = Math.max(4, Math.round(W / 0.36));
      const s = new THREE.Shape();
      s.moveTo(0, h); s.lineTo(W, h); s.lineTo(W, h * 0.12);
      for (let i = sc - 1; i >= 0; i--) s.quadraticCurveTo((i + 0.5) * W / sc, -h * 0.06, i * W / sc, h * 0.12);
      s.closePath();
      const g = new THREE.ShapeGeometry(s, 6);
      const p = g.attributes.position, uv = g.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i);
        uv.setXY(i, (x / W) * reps, y / h);
        p.setZ(i, Math.sin(x * 7.0) * 0.012 * (1 - y / h) + 0.004 * Math.sin(x * 23));
      }
      g.computeVertexNormals();
      g.translate(-W / 2, 0, 0);
      if (faceIn) g.rotateY(Math.PI);
      g.translate((x0 + x1) / 2, yTop - h, z);
      b.add('valance', g, false);
    };
    valance(-3.4, 3.4, hY + 5.84, 0.78, -11.2 + 0.125, false, 3);  // over the 匾: the plaque hangs from behind it
    valance(-1.3, 1.3, hY + 3.84, 0.4, H.front - 0.17, true, 1);
  }
  // 宮燈 pair: hexagonal silk lanterns hanging from the front beam, not mirrored (x −2.35 / +2.6, rods differ)
  const lanterns: HallA['lanterns'] = [];
  {
    const darkUV = (g: THREE.BufferGeometry) => { const uv = g.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5, 0.05); return g; };
    const cordUV = (g: THREE.BufferGeometry) => { const uv = g.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5, 0.975); return g; };
    const strip = (g: THREE.BufferGeometry) => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k); return n; };
    const make = (rod: number, R: number, Hb: number) => {
      const parts: THREE.BufferGeometry[] = [];
      parts.push(darkUV(new THREE.CylinderGeometry(0.009, 0.009, rod, 5).translate(0, -rod / 2, 0)));
      let y = -rod;
      parts.push(darkUV(new THREE.SphereGeometry(0.035, 8, 6).translate(0, y - 0.01, 0)));
      parts.push(darkUV(new THREE.CylinderGeometry(R * 0.5, R * 1.1, 0.1, 6).translate(0, y - 0.07, 0)));
      y -= 0.12;
      const body = new THREE.CylinderGeometry(R, R, Hb, 6, 1, true);
      const uv = body.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setY(i, 0.12 + uv.getY(i) * 0.82);
      parts.push(body.translate(0, y - Hb / 2, 0));
      y -= Hb;
      parts.push(darkUV(new THREE.CylinderGeometry(R * 1.1, R * 0.6, 0.09, 6).translate(0, y - 0.045, 0)));
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * Math.PI * 2;
        parts.push(darkUV(new THREE.BoxGeometry(0.02, 0.06, 0.06).translate(Math.sin(a) * R * 1.15, -rod - 0.08, Math.cos(a) * R * 1.15)));     // carved corner hooks
        parts.push(cordUV(new THREE.CylinderGeometry(0.008, 0.026, 0.24, 5).translate(Math.sin(a) * R * 1.12, y - 0.16, Math.cos(a) * R * 1.12)));
      }
      parts.push(cordUV(new THREE.CylinderGeometry(0.012, 0.04, 0.34, 6).translate(0, y - 0.26, 0)));
      const g = mergeGeometries(parts.map(strip))!;
      g.computeBoundingSphere();
      return g;
    };
    const beamBottom = hY + 5.9 - 0.14;
    for (const [x, rod, R, Hb, phase] of [[-2.35, 1.62, 0.27, 0.46, 0.3], [2.6, 1.78, 0.25, 0.44, 2.1]] as const) {
      const pivot = new THREE.Group();
      pivot.position.set(x, beamBottom, -9.8);
      const mesh = new THREE.Mesh(make(rod, R, Hb), lanternMat);
      mesh.name = 'palaceLantern';
      pivot.add(mesh);
      content.add(pivot);
      lanterns.push({ pivot, phase });
    }
  }

  // =============================== 虎邊 (west, −x) ===============================
  // ⑧ 暖金點陣光明燈牆: red-lacquer frame, gilt shelf lips, and one dot-matrix emissive panel (26 × 12 lamps)
  {
    const D = 0.3, W = 3.1, zc = -11.95, xb = -wallIn, xf = xb + D;
    const y0 = floor + 0.6, ph = 2.12, rows = 12, cols = 26;
    b.add('candleWax', box(D + 0.06, 0.56, W + 0.08, xb + (D + 0.06) / 2, floor + 0.28, zc));
    b.add('gilt', box(0.02, 0.05, W, xf + 0.05, floor + 0.5, zc), false);
    b.add('wood', box(0.04, ph + 0.14, W, xb + 0.02, y0 + ph / 2, zc), false);
    for (const s of [-1, 1]) b.add('candleWax', box(D + 0.04, ph + 0.18, 0.08, xb + (D + 0.04) / 2, y0 + ph / 2, zc + s * W / 2));
    const panel = new THREE.PlaneGeometry(W - 0.1, ph).rotateY(Math.PI / 2).translate(xb + 0.16, y0 + ph / 2, zc);
    b.add('lampWall', panel, false);
    for (let r = 0; r <= rows; r++) b.add('gilt', box(0.14, 0.018, W - 0.1, xb + 0.23, y0 + (ph / rows) * r, zc), false);
    const cw = (W - 0.1) / cols;
    for (const k of [7, 13, 20]) b.add('candleWax', box(0.14, ph, 0.03, xb + 0.23, y0 + ph / 2, zc + (W - 0.1) / 2 - k * cw), false); // uneven sections
    b.add('wood', box(D + 0.12, 0.09, W + 0.2, xb + (D + 0.12) / 2, y0 + ph + 0.11, zc));
    b.add('giltCarve', box(0.04, 0.28, W, xf + 0.03, y0 + ph + 0.3, zc), false);
    label('guangming', 0.9, 0.225, xf + 0.055, y0 + ph + 0.3, zc, FACE_E);
    bounds.push({ x0: -wallIn, x1: xf + 0.08, z0: zc - W / 2 - 0.06, z1: zc + W / 2 + 0.06 });
  }
  // ⑨a 平安符 rack: wall board with rows of talisman pouches (a few already taken), shelf below
  {
    const zr = -9.85, xw = -wallIn;
    b.add('candleWax', box(0.04, 1.05, 0.8, xw + 0.02, floor + 1.45, zr));
    b.add('gilt', box(0.015, 0.23, 0.56, xw + 0.045, floor + 2.09, zr), false);
    label('pingan', 0.5, 0.19, xw + 0.055, floor + 2.09, zr, FACE_E);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) {
      if (rnd() < 0.14) continue;
      const y = floor + 1.82 - r * 0.22, z = zr - 0.3 + c * 0.12 + (rnd() - 0.5) * 0.01;
      P(box(0.004, 0.035, 0.004, xw + 0.05, y, z, false), 'cord');
      P(rbox(0.012, 0.085, 0.06, xw + 0.052, y - 0.06, z, (rnd() - 0.5) * 0.1), (r + c) % 3 === 0 ? 'talismanRed' : 'talismanYellow');
    }
    b.add('wood', box(0.22, 0.03, 0.7, xw + 0.11, floor + 0.86, zr));
    for (const s of [-1, 1]) b.add('wood', new THREE.BoxGeometry(0.03, 0.16, 0.16).rotateZ(0.0).translate(xw + 0.06, floor + 0.77, zr + s * 0.3), false);
    b.add('candleWax', box(0.16, 0.08, 0.24, xw + 0.12, floor + 0.915, zr - 0.15));
    for (let i = 0; i < 7; i++) P(rbox(0.012, 0.06, 0.05, xw + 0.09 + (i % 3) * 0.03, floor + 0.985, zr - 0.22 + Math.floor(i / 3) * 0.06, rnd() - 0.5), i % 2 ? 'talismanYellow' : 'talismanRed');
    P(rbox(0.12, 0.015, 0.16, xw + 0.12, floor + 0.882, zr + 0.17, 0.2), 'sutraCream'); // donation slips
    bounds.push({ x0: -wallIn, x1: xw + 0.26, z0: zr - 0.42, z1: zr + 0.42 });
  }
  // ⑨b 結緣經書架: free sutra booklets, uneven rows, some leaning, a few stacks lying flat
  {
    const zb = -8.35, xw = -wallIn, Wb = 1.0, Db = 0.32, Hb = 1.76, xc = xw + Db / 2;
    b.add('wood', box(0.03, Hb, Wb, xw + 0.015, floor + Hb / 2, zb));
    for (const s of [-1, 1]) b.add('wood', box(Db, Hb, 0.04, xc, floor + Hb / 2, zb + s * (Wb / 2 - 0.02)));
    b.add('wood', box(Db + 0.02, 0.04, Wb + 0.04, xc, floor + Hb + 0.02, zb));
    b.add('wood', box(Db, 0.08, Wb, xc, floor + 0.04, zb));
    const shelfY = [0.08, 0.5, 0.92, 1.34].map(v => floor + v);
    for (const y of shelfY.slice(1)) b.add('wood', box(Db - 0.02, 0.025, Wb - 0.08, xc, y, zb), false);
    b.add('wood', box(0.03, 0.26, 0.78, xw + Db + 0.005, floor + Hb + 0.17, zb));
    label('jieyuan', 0.66, 0.2, xw + Db + 0.022, floor + Hb + 0.17, zb, FACE_E);
    const cols: AtlasColor[] = ['sutraYellow', 'sutraBlue', 'sutraRed', 'sutraCream', 'sutraYellow', 'sutraBlue'];
    shelfY.forEach((y0, k) => {
      const yb = y0 + (k === 0 ? 0.0 : 0.0125);
      let z = zb - Wb / 2 + 0.06;
      const zEnd = zb + Wb / 2 - 0.06;
      // one flat stack per shelf, at a different place each time
      const flatAt = zb - 0.3 + ((k * 0.37) % 0.6);
      while (z < zEnd) {
        if (Math.abs(z - flatAt) < 0.06 && z + 0.16 < zEnd) {
          const n = 3 + Math.floor(rnd() * 4);
          for (let i = 0; i < n; i++) P(rbox(0.15, 0.016, 0.2, xc + 0.02, yb + 0.008 + i * 0.016, z + 0.08, (rnd() - 0.5) * 0.2), cols[Math.floor(rnd() * cols.length)]);
          z += 0.18;
          continue;
        }
        if (rnd() < 0.06) { z += 0.04; continue; } // gap where someone took a copy
        const t = 0.012 + rnd() * 0.012, h = 0.17 + rnd() * 0.07;
        const lean = rnd() < 0.12 ? (rnd() - 0.5) * 0.5 : 0;
        const g = new THREE.BoxGeometry(0.15, h, t).translate(0, h / 2, 0).rotateX(lean);
        P(g.translate(xc + 0.02, yb, z + t / 2), cols[Math.floor(rnd() * cols.length)]);
        z += t + 0.002 + Math.abs(lean) * 0.08;
      }
    });
    bounds.push({ x0: -wallIn, x1: xw + Db + 0.04, z0: zb - Wb / 2 - 0.03, z1: zb + Wb / 2 + 0.03 });
  }
  void mobile;
  return { bounds, flames, lanterns, pads, jiaobeiRest };
}
