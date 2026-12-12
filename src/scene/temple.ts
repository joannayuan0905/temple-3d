import * as THREE from 'three';
import { L } from '../layout';
import type { Mats } from '../materials';
import { Builder, box, boxFaces, cyl, roofGeo, worldUV, type RoofOpts } from './geo';
import { octPlinth, bracketSet, dragonColumn, coupletBoard, paintedBeam } from './craft';
import { buildLanterns, type Lanterns } from './lanterns';
import { buildBurner } from './burner';
import { buildShrine, type Shrine } from './shrine';
import { buildInterior, buildBell } from './interior';
import { buildHallA, type HallA } from './hallA';
import { buildPlaque, PLAQUES, type Plaque } from './plaque';
import { buildOfferings, type Offerings } from './offerings';
import { buildFortuneTube, type FortuneTube } from './fortuneTube';
export type { Lanterns };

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
  smokeOrigins: THREE.Vector3[];
  /** wisps rising from the 正殿 頂桌 main censer (world coords) */
  hallSmokeOrigins: THREE.Vector3[];
  incenseTips: THREE.Mesh;
  /** 上香: plants three extra lit sticks in the 天公爐 ash (idempotent) */
  lightIncense: () => void;
  shrine: Shrine;
  hallContent: THREE.Group;
  bell: ReturnType<typeof buildBell>;
  /** 正殿 Direction A furnishings: swaying 宮燈, 拜墊 / 跪凳 footprints, 筊 resting spots */
  hallA: HallA;
  /** the three 匾額: 武聖廟 (三川門), 千秋義氣 (正殿 verandah), 浩氣長存 (正殿 interior) */
  plaques: Plaque[];
  /** 供桌 candles (flame shader + light) and detailed offerings */
  offerings: Offerings;
  /** the shakeable 籤筒 by the 籤詩櫃 */
  fortuneTube: FortuneTube;
}

type MatKey = keyof Mats;

function steps(b: Builder, x0: number, x1: number, zTop: number, zBottom: number, yTop: number, yBottom: number, n: number) {
  const dz = (zBottom - zTop) / n;
  const dh = (yTop - yBottom) / n;
  const dir = Math.sign(dz) || 1;
  // courtyard paving sits at y = 0.006: keep step bottoms just above it so they never share its plane
  const bottom = yBottom <= 0.006 ? 0.009 : yBottom;
  for (let i = 0; i < n; i++) {
    let za = zTop + dz * i; const zb = zTop + dz * (i + 1);
    let top = yTop - dh * i;
    if (i === 0) {
      // the top tread used to reach 1 cm back onto the platform, coplanar with its top (yTop) -> flickering seam.
      // Start it 4 mm in front of the platform face and 3 mm lower, so it reads as the first riser below the platform.
      za += dir * 0.004;
      top -= 0.003;
    }
    // 1 cm overlap into the next (lower) tread avoids hairline gaps between steps
    const zBack = za, zFront = zb + dir * 0.01;
    b.add('stoneStep', box(x1 - x0, top - bottom, Math.abs(zFront - zBack), (x0 + x1) / 2, bottom + (top - bottom) / 2, (zBack + zFront) / 2));
  }
}

/** One wall system everywhere: brick dado up to 1.55 m (world), stone molding strip, plaster above,
 * optional tile coping for free-standing compound walls. axis = direction the wall runs. */
function wallRun(b: Builder, axis: 'x' | 'z', fixed: number, a0: number, a1: number, y0: number, top: number, t: number, coping: boolean) {
  const len = Math.abs(a1 - a0), mid = (a0 + a1) / 2;
  const D = Math.max(y0 + 0.6, 1.55);
  const put = (key: MatKey, w: number, h: number, y: number, edges = true) =>
    b.add(key, axis === 'z' ? box(w, h, len, fixed, y, mid) : box(len, h, w, mid, y, fixed), edges);
  put('masonry', t, D - y0, (y0 + D) / 2);
  put('plinth', t + 0.04, 0.08, D + 0.04, false);
  put('plaster', t - 0.02, top - D - 0.08, (D + 0.08 + top) / 2);
  if (coping) { put('roof', t + 0.28, 0.12, top + 0.06); put('ridge', 0.16, 0.1, top + 0.17, false); }
}

let MOBILE = false;
interface ColOpts { dragon?: 1 | -1; couplet?: 'coupletA' | 'coupletB' | 'coupletZ' | 'coupletY' }

/** Column: octagonal granite 柱珠 → lacquered cypress shaft (or carved granite dragon column) → layered 斗拱. */
function column(b: Builder, x: number, y: number, z: number, h: number, r = 0.21, o: ColOpts = {}) {
  const pl = octPlinth(r, x, y, z);
  b.add('plinth', pl.geo);
  const y1 = y + pl.height, sh = h - pl.height;
  if (o.dragon) { const d = dragonColumn(r * 1.05, sh, x, y1, z, o.dragon, MOBILE); b.add('graniteCol', d.shaft, false); b.add('granite', d.carving, false); }
  else b.add('vermilion', cyl(r, r * 1.04, sh, x, y1, z, 20), false);
  if (o.couplet) b.add(o.couplet, coupletBoard(r, sh * 0.6, x, y1 + sh * 0.22, z), false);
  b.add('wood', bracketSet(r, x, y + h, z, r / 0.21, 1).geo, false);
}

/** 額枋 between consecutive columns, each bay carrying its own aged mineral painting. */
function paintedBays(b: Builder, stops: number[], y: number, fixed: number, axis: 'x' | 'z', h = 0.3, d = 0.2, inset = 0.2) {
  const sorted = [...stops].sort((a, c) => a - c);
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i] + inset, c = sorted[i + 1] - inset;
    if (c - a < 0.3) continue;
    const mid = (a + c) / 2;
    b.add('paintedBeam', axis === 'x' ? paintedBeam(c - a, h, d, mid, y, fixed, 'x') : paintedBeam(c - a, h, d, fixed, y, mid, 'z'), false);
  }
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
  MOBILE = mobile;
  const root = new THREE.Group();
  root.name = 'temple';
  const folds: FoldGroup[] = [];
  const plaques: Plaque[] = [];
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
    // curb band: only on the two wings beside the stair opening (it used to run straight across the top of the
    // stairs), and raised 6 mm so its top is a real stone lip instead of being coplanar with the terrace top (TR.h)
    const curbY = TR.h - 0.09 + 0.006, sx0 = L.terraceSteps.x0, sx1 = L.terraceSteps.x1;
    const lw = sx0 - (TR.x0 - 0.05), rw = (TR.x1 + 0.05) - sx1;
    b.add('plinth', box(lw, 0.18, 0.3, TR.x0 - 0.05 + lw / 2, curbY, TR.z1 - 0.1));
    b.add('plinth', box(rw, 0.18, 0.3, sx1 + rw / 2, curbY, TR.z1 - 0.1));
    steps(b, L.terraceSteps.x0, L.terraceSteps.x1, TR.z1, L.terraceSteps.z1, TR.h, 0, 6);
    // stone balustrade either side of the steps
    for (const s of [-1, 1]) {
      const xa = s * 3.4, xb = s * 7.9;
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
    // corridor platforms: same height as the gate platform (one continuous 台基), stone curb and one
    // intermediate step along the courtyard edge
    const P = C.floorH;
    for (const s of [-1, 1]) {
      b.add('stoneStep', box(C.outer + 0.3 - 7.8, P, G.z0 - C.z0, s * (7.8 + C.outer + 0.3) / 2, P / 2, (C.z0 + G.z0) / 2));
      b.add('stoneStep', box(C.outer + 0.3 - (G.x1 + 0.4), P, C.z1 - G.z0, s * (G.x1 + 0.4 + C.outer + 0.3) / 2, P / 2, (G.z0 + C.z1) / 2));
      b.add('plinth', box(0.14, 0.1, G.z0 - C.z0, s * 7.87, P - 0.05, (C.z0 + G.z0) / 2));
      b.add('stoneStep', box(0.36, P / 2, G.z0 - C.z0 - 0.02, s * (7.8 - 0.18), P / 4, (C.z0 + G.z0) / 2));
    }
  });

  // ---------- side corridors (廊道) ----------
  // One module with the gate: same platform, same column radius and 柱珠, painted bays, and a roof whose
  // inner eave stays clear of the gate hall's side wall and runs *under* the gate's side eaves (過水).
  const P = C.floorH;
  const colH = C.colH; // 2.80: painted 額枋 soffit sits ≈ 2.5 m above the corridor floor (was 2.0 m)
  for (const s of [-1, 1]) {
    const pivotX = s * C.outer;
    fold(s < 0 ? 'corridorL' : 'corridorR', [pivotX, P, 0], 'z', s < 0 ? -Math.PI / 2 : Math.PI / 2, 1.45, 2.3, (b) => {
      for (const z of C.cols) column(b, s * C.inner, P, z, colH, 0.21);
      const len = C.z1 - C.z0;
      const zc = (C.z0 + C.z1) / 2;
      const wallTop = 4.01; // meets the roof underside at the wall line
      const wx = s * (C.outer - 0.16);
      // outer wall (brick dado below, plaster above) + north end wall closing the compound corner
      wallRun(b, 'z', wx, C.z0, C.z1, P, wallTop, 0.32, false);
      wallRun(b, 'x', C.z1 - 0.16, s * G.x1, s * (C.outer - 0.32), P, wallTop, 0.32, false);
      // lattice windows in the plaster band, one per bay
      for (let i = 0; i < C.cols.length - 1; i++) {
        const z = (C.cols[i] + C.cols[i + 1]) / 2;
        b.add('door', box(0.05, 0.8, 1.1, s * (C.outer - 0.33), P + 2.05, z, false), false);
        b.add('wood', box(0.08, 0.96, 0.08, s * (C.outer - 0.34), P + 2.05, z - 0.59), false);
        b.add('wood', box(0.08, 0.96, 0.08, s * (C.outer - 0.34), P + 2.05, z + 0.59), false);
        // head / sill 1 cm deeper than the posts so their faces never share the posts' planes
        b.add('wood', box(0.09, 0.08, 1.26, s * (C.outer - 0.34), P + 2.49, z), false);
        b.add('wood', box(0.11, 0.08, 1.26, s * (C.outer - 0.35), P + 1.61, z), false);
      }
      // eave purlin on the column line, running into the end walls at both ends
      const yTop = P + colH + 0.47;
      b.add('wood', box(0.24, 0.2, len, s * C.inner, yTop + 0.1, zc));
      paintedBays(b, C.cols, P + colH - 0.17, s * C.inner, 'z', 0.28, 0.2, 0.2);
      // tie beams (通樑) column → outer wall; the northern one starts at the gate's back column so the two
      // frames read as one timber structure
      for (const z of C.cols) {
        const x0 = z === C.cols[0] ? 7.6 : C.inner;
        b.add('wood', box(C.outer - 0.32 - x0, 0.24, 0.2, s * (x0 + C.outer - 0.32) / 2, P + colH + 0.3, z));
      }
      // corner pilaster where the purlin meets the north wall
      b.add('vermilion', cyl(0.16, 0.17, colH + 0.47, s * C.inner, P, C.z1 - 0.36, 16), false);
      b.add('plinth', octPlinth(0.16, s * C.inner, P, C.z1 - 0.36).geo);
      // compound side wall from the corridor's south end to the rear wall (same height & materials)
      wallRun(b, 'z', s * (C.outer - 0.2), -15.9, C.z0, 0, L.wall.h, 0.4, true);
    });
    // corridor roof — hinged at its outer eave, swings over like a lid
    const ridgeX = s * (C.eaveX + C.outer + 0.35) / 2;
    const d = Math.abs(ridgeX) - C.eaveX;
    fold(s < 0 ? 'corridorRoofL' : 'corridorRoofR', [s * (C.outer + 0.35), C.eaveY, 0], 'z', s < 0 ? Math.PI * 0.55 : -Math.PI * 0.55, 2.3, 3.0, (b) => {
      addRoof(b, { half: (C.z1 - C.z0) / 2, oh: 0.12, d, ridgeY: C.ridgeY - P, eaveY: C.eaveY - P, lift: 0.12, ridgeW: 0.22, ridgeH: 0.32, ridgeTail: false },
        M4(ridgeX, P, (C.z0 + C.z1) / 2, Math.PI / 2), true, (C.z1 - C.z0) / 2);
    });
  }

  // ---------- gate hall (三川門) ----------
  const gY = G.platformH;
  fold('gate', [0, gY, G.z0], 'x', Math.PI / 2, 1.6, 2.45, (b, content) => {
    const colX = [-7.6, -5.4, -2.1, 2.1, 5.4, 7.6];
    for (const x of colX) {
      const h = Math.abs(x) < 3 ? 4.2 : 3.6;
      column(b, x, gY, G.frontCols, h, 0.21, Math.abs(x) < 3 ? { dragon: x < 0 ? 1 : -1 } : {});
      column(b, x, gY, G.backCols, h);
    }
    // front wall with three openings
    const wz = G.wallZ, wt = 0.36;
    const wallH = 4.3;
    const seg = (xa: number, xb: number, ya: number, yb: number, key: MatKey = 'masonry') =>
      b.add(key, box(Math.abs(xb - xa), yb - ya, wt, (xa + xb) / 2, gY + (ya + yb) / 2, wz));
    // one wall system: brick only in the dado (0–1.2 m) under a stone moulding, plaster above; the openings are
    // framed by deep-stained joinery jambs so brick never touches a door edge; door leaves are panelled
    // (邊框・格心・裙板線腳) on both faces.
    const strip = (xa: number, xb: number) => b.add('plinth', box(Math.abs(xb - xa), 0.08, wt + 0.04, (xa + xb) / 2, gY + 1.24, wz), false);
    // jambs stand JAMB_PROUD (12 mm) into the opening past the wall-segment ends, so the jamb's inner face never shares
    // the plane of a brick / plaster end face (that coplanar pair flickered all along the door edges)
    const JAMB_PROUD = 0.012, JD = wt + 0.1; // jamb depth: ±0.23 about the wall line (wall itself ±0.18)
    const jamb = (x: number, w: number, h: number) => b.add('woodDeepV', box(w, h, JD, x, gY + h / 2, wz));
    /**
     * Open door leaf, swung back behind the wall: one solid (no skin planes), panelled material on both broad faces,
     * deep-stained joinery on the edges. hingeX = jamb line, dir = side the leaf's street face looks at (into the
     * opening). The leaf stands 3 cm behind the jambs' back face and 12 mm off the jamb line, 5 mm above the floor.
     */
    const leaf = (hingeX: number, dir: number, thick: number, w: number, h: number, key: 'doorGate' | 'doorPanel', hw: { studs: boolean; ring: number }) => {
      const cx = hingeX + dir * (JAMB_PROUD + thick / 2), cz = wz - JD / 2 - 0.03 - w / 2, y0 = gY + 0.005;
      const faces = boxFaces(thick, h, w, cx, y0 + h / 2, cz);
      faces.forEach((f, i) => (i < 2 ? b.add(key, f, false) : b.add('woodDeepV', worldUV(f), false)));
      // hardware on the street face (outward normal = dir along x); every piece is sunk 2–3 mm INTO the leaf so its
      // base is a clean intersection, never a coplanar contact
      const fx = cx + dir * thick / 2;
      const at = (g: THREE.BufferGeometry, out: number, y: number, z: number) => g.translate(fx + dir * out, y0 + y, z);
      const hingeZ = cz + w / 2, freeZ = cz - w / 2;
      // 鉸鏈 iron straps (看葉) on both faces at the hinge edge, top and bottom, each with three rivets
      for (const side of [1, -1]) for (const yy of [0.32, h - 0.32]) {
        const sx = cx + side * dir * thick / 2, len = Math.min(0.42, w * 0.32);
        b.add('doorIron', box(0.009, 0.065, len, sx + side * dir * 0.0025, y0 + yy, hingeZ - len / 2 - 0.004, false), false);
        for (let k = 0; k < 3; k++) b.add('doorIron', new THREE.SphereGeometry(0.0085, 8, 6).scale(0.7, 1, 1).translate(sx + side * dir * 0.0065, y0 + yy, hingeZ - 0.05 - k * (len - 0.09) / 2), false);
      }
      if (hw.studs) {
        // 門釘: brass bosses on a 4 × 4 grid over the 裙板 (texture field 6–43 % of the height, inside the stiles)
        const zs0 = freeZ + w * 0.115 + 0.11, zs1 = hingeZ - w * 0.115 - 0.11, ys0 = h * 0.06 + 0.13, ys1 = h * 0.43 - 0.13;
        const stud = new THREE.SphereGeometry(0.024, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.72, 1).rotateZ(-dir * Math.PI / 2);
        for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) b.add('doorBrass', at(stud.clone(), -0.002, ys0 + (j / 3) * (ys1 - ys0), zs0 + (i / 3) * (zs1 - zs0)), false);
      }
      if (hw.ring) {
        // 鋪首銜環: round backplate + domed boss on the waist panel near the free edge, a ring hanging from it
        const k = hw.ring, z = freeZ + w * 0.115 + 0.13 * k, y = h * 0.455;
        b.add('doorBrass', at(new THREE.CylinderGeometry(0.085 * k, 0.09 * k, 0.014, 28).rotateZ(Math.PI / 2), 0.004, y, z), false);
        b.add('doorBrass', at(new THREE.SphereGeometry(0.034 * k, 16, 10).scale(0.55, 1, 1), 0.011, y, z), false);
        b.add('doorBrass', at(new THREE.TorusGeometry(0.062 * k, 0.0085 * k, 8, 32).rotateY(Math.PI / 2), 0.022, y - 0.062 * k, z), false);
      }
    };
    for (const s of [-1, 1]) {
      seg(s * G.centerHalf, s * G.sideOpen[0], 0, 1.2);
      strip(s * G.centerHalf, s * G.sideOpen[0]);
      // split at x 3.3 so it no longer overlaps (coplanar faces) the upper side-bay plaster that starts there at 3.8
      seg(s * G.centerHalf, s * 3.3, 1.28, wallH, 'plaster');
      seg(s * 3.3, s * G.sideOpen[0], 1.28, 3.8, 'plaster');
      seg(s * G.sideOpen[1], s * G.x1, 0, 1.2);
      strip(s * G.sideOpen[1], s * G.x1);
      seg(s * G.sideOpen[1], s * G.x1, 1.28, 3.8, 'plaster');
      seg(s * G.sideOpen[0], s * G.sideOpen[1], 2.8, 3.2, 'woodDeep');
      seg(s * G.sideOpen[0], s * G.sideOpen[1], 3.2, 3.8, 'plaster');
      jamb(s * (G.centerHalf + 0.11 - JAMB_PROUD), 0.22, 3.6);
      jamb(s * (G.sideOpen[0] - 0.1 + JAMB_PROUD), 0.2, 2.8);
      jamb(s * (G.sideOpen[1] + 0.1 - JAMB_PROUD), 0.2, 2.8);
      // open side doors (hinged on each jamb, street face looking into the side opening)
      leaf(s * (G.sideOpen[0] + JAMB_PROUD), s, 0.1, 0.8, 2.79, 'doorPanel', { studs: false, ring: 0.7 });
      leaf(s * (G.sideOpen[1] - JAMB_PROUD), -s, 0.1, 0.8, 2.79, 'doorPanel', { studs: false, ring: 0.7 });
      // open central door leaves (top stays 1 cm under the stone lintel's soffit)
      leaf(s * (G.centerHalf - JAMB_PROUD), -s, 0.14, 1.55, 3.47, 'doorGate', { studs: true, ring: 1 });
    }
    seg(-G.centerHalf, G.centerHalf, 3.6, 4.0, 'woodDeep');
    seg(-G.centerHalf, G.centerHalf, 4.0, wallH + 0.6, 'plaster');
    // close the facade up to the underside of the roofs (was open void between wall top and rafters)
    seg(-3.3, 3.3, wallH + 0.6, 6.9, 'plaster');
    for (const s of [-1, 1]) seg(s * 3.3, s * G.x1, 3.8, 5.8, 'plaster');
    // gate-hall side walls between front and back columns (same dado / plaster system as the corridors)
    for (const s of [-1, 1]) wallRun(b, 'z', s * 7.85, G.backCols, G.frontCols, gY, gY + 3.8, 0.3, false);
    // door frame stone lintel & threshold
    // lintel 2 cm proud of the jambs' faces (was the same depth → coplanar fronts flickered over the jamb heads);
    // threshold 3 cm proud of the jambs, ends buried inside them
    b.add('plinth', box(G.centerHalf * 2 + 0.4, 0.22, JD + 0.04, 0, gY + 3.6, wz));
    b.add('plinth', box(G.centerHalf * 2, 0.16, JD + 0.06, 0, gY + 0.08, wz));
    // beams
    for (const z of [G.frontCols, G.backCols]) {
      b.add('wood', box(16.2, 0.34, 0.3, 0, gY + 3.6 + 0.62, z));
      paintedBays(b, [-2.1, 2.1], gY + 4.2 - 0.22, z, 'x', 0.32, 0.22);
      for (const sx of [-1, 1]) paintedBays(b, [sx * 2.1, sx * 5.4, sx * 7.6], gY + 3.6 - 0.2, z, 'x', 0.28, 0.2);
    }
    for (const x of colX) b.add('wood', box(0.24, 0.3, G.z1 - G.z0, x, gY + 4.1, (G.z0 + G.z1) / 2));
    // 「武聖廟」匾 (plaque.ts): rests on two small brackets on the front beam, top edge leaning 12° out over the steps,
    // tied back to the beam with two iron rods. Bottom-back edge just in front of the painted 額枋 (front face z 12.15).
    {
      const pq = buildPlaque(PLAQUES.gate, { bottomBack: new THREE.Vector3(0, gY + 3.8, G.frontCols + 0.17), rodTo: { y: gY + 4.39, z: G.frontCols + 0.1 }, brackets: true, name: 'plaqueGate' }, MOBILE, 11);
      content.add(pq.group);
      plaques.push(pq);
    }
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
  let shrine!: Shrine;
  let bell!: ReturnType<typeof buildBell>;
  let hallA!: HallA;
  let offerings: Offerings | undefined;
  let fortuneTube: FortuneTube | undefined;
  const hallContent = fold('hall', [0, hY, H.back], 'x', Math.PI / 2, 1.7, 2.6, (b, content) => {
    const colH = 4.0;
    for (const x of H.cols) column(b, x, hY, H.verandah, colH, 0.23,
      Math.abs(x) < 2 ? { dragon: x < 0 ? 1 : -1 } : Math.abs(x) < 5 ? { couplet: x > 0 ? 'coupletA' : 'coupletB' } : {});
    // wall columns at the front wall line
    for (const x of H.cols) b.add('vermilion', cyl(0.22, 0.23, 4.6, x, hY, H.front, 14), false);
    // interior columns
    // (front pair carries the 關聖帝君 couplet: 上聯「忠貫日月」on the 龍邊 = viewer's right facing the altar)
    for (const x of [-4.2, 4.2]) for (const z of [-9.8, -12.2]) column(b, x, hY, z, 5.4, 0.22, z > -10 ? { couplet: x > 0 ? 'coupletZ' : 'coupletY' } : {});
    const wt = 0.36;
    // side + back masonry walls up to the upper eave band
    // (same wall system as everywhere else: brick dado to 1.55 m, stone moulding, plaster above)
    const DADO = 1.55;
    const hallWall = (w: number, d: number, x: number, z: number, y0: number, y1: number) => {
      b.add('plasterHall', box(w - 0.02, y1 - y0, d - 0.02, x, hY + (y0 + y1) / 2, z));
    };
    for (const s of [-1, 1]) {
      const x = s * (H.x1 - wt / 2), zc = (H.front + H.back) / 2, len = H.front - H.back;
      b.add('masonry', box(wt, DADO, len, x, hY + DADO / 2, zc));
      b.add('plinth', box(wt + 0.04, 0.08, len + 0.04, x, hY + DADO + 0.04, zc), false);
      hallWall(wt, len, x, zc, DADO + 0.08, 6.1);
    }
    b.add('masonry', box(H.x1 - H.x0, DADO, wt, 0, hY + DADO / 2, H.back + wt / 2));
    b.add('plinth', box(H.x1 - H.x0 + 0.04, 0.08, wt + 0.04, 0, hY + DADO + 0.04, H.back + wt / 2), false);
    hallWall(H.x1 - H.x0, wt, 0, H.back + wt / 2, DADO + 0.08, 6.1);
    // infill up to the underside of the upper roof — wall tops stopped at hY+6.1 and left a see-through slit
    hallWall(H.x1 - H.x0, wt, 0, H.back + wt / 2, 6.0, 7.3);
    b.add('wood', box(H.x1 - H.x0, 1.3, 0.3, 0, hY + 6.1 + 0.65 - 0.1, H.front));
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
        // backing: one deep-stained solid whose interior (−z) face IS the panelled leaf — no separate skin plane 2 mm
        // off the core (that pair z-fought from inside the hall). The lattice face stays 2 cm in front of it.
        boxFaces(lw, 3.4, 0.08, xa + lw * (k + 0.5), hY + 1.7, H.front - 0.04)
          .forEach((f, i) => (i === 5 ? b.add('doorPanel', f, false) : b.add('woodDeepV', worldUV(f), false)));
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
    paintedBays(b, H.cols, hY + colH - 0.22, H.verandah, 'x', 0.34, 0.24);
    for (const x of H.cols) b.add('wood', box(0.24, 0.3, H.front - H.verandah, x, hY + colH + 0.5, (H.front + H.verandah) / 2));
    // verandah ceiling
    b.add('roofUnder', box(15.4, 0.08, 1.6, 0, hY + 4.95, (H.front + H.verandah) / 2), false);
    // 「千秋義氣」匾 (plaque.ts): on the 額枋 under the verandah beam, top leaning 12° toward the courtyard
    {
      const pq = buildPlaque(PLAQUES.hall, { bottomBack: new THREE.Vector3(0, hY + 3.64, H.verandah + 0.165), rodTo: { y: hY + colH + 0.46, z: H.verandah + 0.15 }, brackets: true, name: 'plaqueHall' }, MOBILE, 23);
      content.add(pq.group);
      plaques.push(pq);
    }
    // interior floor, ceiling
    b.add('interiorFloor', box(H.x1 - H.x0 - 0.6, 0.04, H.front - H.back - 0.4, 0, hY + 0.02, (H.front + H.back) / 2), false);
    b.add('wood', box(H.x1 - H.x0, 0.12, H.front - H.back, 0, hY + 6.1, (H.front + H.back) / 2), false);
    for (let z = -8.4; z > H.back; z -= 1.4) b.add('wood', box(H.x1 - H.x0 - 0.6, 0.28, 0.22, 0, hY + 5.9, z), false);
    // 神龕・神像・供桌 (see shrine.ts) — merged into this fold so it rises with the hall
    shrine = buildShrine(b, content, mats, hY, MOBILE);
    shrine.bounds.push(...buildInterior(b, content, hY, shrine.altar, MOBILE));
    hallA = buildHallA(b, content, hY, shrine.altar, MOBILE, mats.palaceLantern);
    shrine.bounds.push(...hallA.bounds);
    shrine.flames.push(...hallA.flames);
    plaques.push(hallA.plaque);
    offerings = buildOfferings(content, shrine.altar, MOBILE);
    fortuneTube = buildFortuneTube(content, hY, MOBILE);
    bell = buildBell(b, content, mats.bronze, hY);
    shrine.bounds.push(bell.bounds);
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
      pivot.position.set(s * xb, hY + 0.004, H.front + 0.02);
      // one solid leaf (8.5 cm): lattice face out (+z, same plane as before), panelled face in (−z), stained edges.
      // Was a lattice plane floating 1.5 cm in front of a separate backing box. 4 mm clear of the centre line and the
      // hinge line, so the meeting stiles of the pair never overlap.
      const g = new THREE.BoxGeometry(w - 0.008, 3.3, 0.085).translate(-s * w / 2, 1.65, -0.0425);
      const edge = mats.woodDeepV;
      const leaf = new THREE.Mesh(g, [edge, edge, edge, edge, mats.door, mats.doorPanel]);
      leaf.castShadow = leaf.receiveShadow = true;
      pivot.add(leaf);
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
    wallRun(b, 'x', -15.7, -C.outer, C.outer, 0, L.wall.h, 0.4, true);
  });

  // ---------- 天公爐 ----------
  const bx = L.burner.x, bz = L.burner.z;
  let burner!: ReturnType<typeof buildBurner>;
  fold('burner', [bx, 0, bz - 0.9], 'x', -Math.PI / 2, 2.1, 2.7, (b, content) => {
    burner = buildBurner(b, content, mats, bx, bz, MOBILE);
  });

  // ---------- lanterns ----------
  // anchor every lantern cord to the first eave / beam surface above it (folds are still flat-out here,
  // i.e. in their final assembled pose, so a plain raycast against the built meshes is exact)
  root.updateMatrixWorld(true);
  const anchorTargets: THREE.Object3D[] = [];
  root.traverse(o => { if ((o as THREE.Mesh).isMesh && ['roofUnder', 'wood', 'paintedBeam', 'woodLight'].includes(o.name)) anchorTargets.push(o); });
  const rc = new THREE.Raycaster();
  rc.far = 2.5;
  const anchor = (x: number, y: number, z: number) => {
    rc.set(new THREE.Vector3(x, y, z), new THREE.Vector3(0, 1, 0));
    const hit = rc.intersectObjects(anchorTargets, false)[0];
    return hit ? hit.point.y : null;
  };
  const lanterns = buildLanterns(mats, root, mobile, anchor);

  return { root, folds, hallDoors, lanterns, burnerTop: burner.top, smokeOrigins: burner.smokeOrigins, hallSmokeOrigins: shrine.censerSmoke, incenseTips: burner.tips, lightIncense: burner.lightIncense, shrine, hallContent, bell, hallA, plaques, offerings: offerings!, fortuneTube: fortuneTube! };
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

