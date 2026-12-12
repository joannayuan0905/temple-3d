import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { L } from '../layout';
import type { Mats } from '../materials';
import { rand } from '../textures';

// 宮燈: oval paper lantern on bamboo hoops, dark turned-wood rings top & bottom, hanging cord,
// red silk tassel. Three calligraphy variants (平安 / 清淨 / 靜心) → three instanced body meshes.

export interface LanternInstance { x: number; y: number; z: number; phase: number; order: number; variant: number; /** explicit cord length (m) when the hang point is known, bypassing the raycast */ cord?: number }
export interface Lanterns {
  meshes: { mesh: THREE.InstancedMesh; ids: number[] }[]; // ids[slot] = index into base
  base: LanternInstance[];
  /** hanging cords: one instance per lantern, unit-height geometry scaled to reach the eave/beam above */
  cord: THREE.InstancedMesh;
  cordLen: number[];
  /** local y of the cord's lower end (top of the lantern hook) */
  cordBase: number;
  /** indices of lanterns whose cord found no eave / beam above (should stay empty) */
  fallback: number[];
}

/** Returns the height of the first surface above (x, y, z), or null. */
export type AnchorFn = (x: number, y: number, z: number) => number | null;

const strip = (g: THREE.BufferGeometry) => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k); if (!n.attributes.uv) n.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n.attributes.position.count * 2), 2)); return n; };

export function buildLanterns(mats: Mats, root: THREE.Group, mobile: boolean, anchor: AnchorFn): Lanterns {
  const base: LanternInstance[] = [];
  const C = L.corridor;
  let v = 0;
  // corridors: one lantern per bay, hung from the eave purlin side of the bay
  for (const s of [-1, 1]) {
    for (let k = 0; k < C.cols.length - 1; k++) {
      const z = (C.cols[k] + C.cols[k + 1]) / 2;
      // hung from the corridor roof soffit: tassel tip ≈ 2.2 m above the corridor floor (clears a 160 cm visitor's head)
      const x = s * 8.85;
      const soffit = C.eaveY + ((Math.abs(x) - C.eaveX) / ((C.eaveX + C.outer + 0.35) / 2 - C.eaveX)) * (C.ridgeY - C.eaveY) - 0.36; // measured soffit ≈ 0.17 m under the roof line; cord ends 3 cm inside it
      const y = C.floorH + 3.05;
      base.push({ x, y, z, phase: rand() * 6.28, order: k * 0.9, variant: v++ % 3, cord: Math.max(0.12, soffit - (y + 0.43)) });
    }
  }
  for (const x of [-6.5, -4.3, -1.45, 1.45, 4.3, 6.5]) base.push({ x, y: Math.abs(x) < 2 ? 3.95 : 3.55, z: L.gate.z1 + 0.15, phase: rand() * 6.28, order: 0.2 + Math.abs(x) * 0.15, variant: Math.abs(x) < 2 ? 0 : 1 });
  for (const x of [-5.6, -2.8, 2.8, 5.6]) base.push({ x, y: L.terrace.h + 3.55, z: L.hall.verandah + 0.55, phase: rand() * 6.28, order: 4 + Math.abs(x) * 0.2, variant: x === 0 ? 2 : Math.abs(x) < 4 ? 1 : 0 });
  const n = base.length;

  // paper body: slightly elongated oval (冬瓜燈), v = 0 at the bottom hoop, 1 at the top hoop
  const R = 0.27, Hh = 0.33;
  const prof: THREE.Vector2[] = [];
  const steps = 16;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const y = -Hh + t * Hh * 2;
    const e = y / (Hh * 1.12);
    const r = R * Math.sqrt(Math.max(0, 1 - e * e)) * (1 + 0.03 * Math.sin(t * Math.PI * 14)); // hoops pinch the paper
    prof.push(new THREE.Vector2(Math.max(0.11, r), y));
  }
  const bodyG = new THREE.LatheGeometry(prof, mobile ? 16 : 28);

  // turned wood: top crown + bottom ring, each a small lathe with beads
  const ringTop = new THREE.LatheGeometry([[0.0, 0.1], [0.06, 0.1], [0.07, 0.085], [0.125, 0.07], [0.135, 0.05], [0.13, 0.02], [0.115, 0.0], [0.0, 0.0]].map(([r, y]) => new THREE.Vector2(r, y)), 14).translate(0, Hh - 0.02, 0);
  const ringBot = new THREE.LatheGeometry([[0.0, 0.0], [0.11, 0.0], [0.13, 0.02], [0.135, 0.045], [0.12, 0.065], [0.06, 0.08], [0.0, 0.08]].map(([r, y]) => new THREE.Vector2(r, y)), 14).translate(0, -Hh - 0.06, 0);
  const hook = new THREE.TorusGeometry(0.03, 0.006, 4, 10).translate(0, Hh + 0.1, 0);
  const finial = new THREE.CylinderGeometry(0.018, 0.03, 0.08, 8).translate(0, -Hh - 0.1, 0);
  const capG = mergeGeometries([ringTop, ringBot, hook, finial].map(strip))!;
  capG.computeVertexNormals();

  // tassel (流蘇): knot bead + flared bundle of strands (a ring of thin open cones) + top cord
  const tparts: THREE.BufferGeometry[] = [];
  tparts.push(new THREE.SphereGeometry(0.03, 10, 8).translate(0, -Hh - 0.17, 0));
  tparts.push(new THREE.CylinderGeometry(0.02, 0.028, 0.05, 10).translate(0, -Hh - 0.215, 0));
  const strands = mobile ? 10 : 18;
  for (let i = 0; i < strands; i++) {
    const a = (i / strands) * Math.PI * 2;
    const len = 0.24 + (i % 3) * 0.015;
    const s = new THREE.CylinderGeometry(0.004, 0.006, len, 3);
    s.translate(0, -len / 2, 0).rotateZ(0.12).rotateY(a);
    tparts.push(s.translate(Math.cos(a) * 0.012, -Hh - 0.24, Math.sin(a) * 0.012));
  }
  tparts.push(new THREE.CylinderGeometry(0.034, 0.034, 0.012, 10).translate(0, -Hh - 0.245, 0)); // binding wrap
  const tasselG = mergeGeometries(tparts.map(strip))!;
  tasselG.computeVertexNormals();

  const meshes: Lanterns['meshes'] = [];
  const all = base.map((_, i) => i);
  mats.lantern.forEach((m, variant) => {
    const ids = all.filter(i => base[i].variant === variant);
    meshes.push({ mesh: new THREE.InstancedMesh(bodyG, m, ids.length), ids });
  });
  meshes.push({ mesh: new THREE.InstancedMesh(capG, mats.lanternCap, n), ids: all });
  meshes.push({ mesh: new THREE.InstancedMesh(tasselG, mats.tassel, n), ids: all });
  for (const { mesh, ids } of meshes) {
    mesh.castShadow = ids.length === n; // wood rings & tassels throw small shadows; glowing paper doesn't
    mesh.frustumCulled = false;
    root.add(mesh);
  }
  // cords: measured up to the first eave / beam surface above each lantern (no floating lanterns)
  const cordBase = Hh + 0.1;
  const fallback: number[] = [];
  const cordLen = base.map((b, i) => {
    if (b.cord !== undefined) return b.cord;
    const hit = anchor(b.x, b.y + cordBase, b.z);
    if (hit !== null && hit - (b.y + cordBase) < 2.2) return Math.max(0.12, hit - (b.y + cordBase) + 0.02);
    fallback.push(i);
    return 0.62;
  });
  if (import.meta.env.DEV && fallback.length) console.warn('[lanterns] no hang point above', fallback.map(i => base[i]));
  const cordG = strip(new THREE.CylinderGeometry(0.006, 0.006, 1, 4).translate(0, 0.5, 0));
  const cord = new THREE.InstancedMesh(cordG, mats.lanternCap, n);
  cord.frustumCulled = false;
  root.add(cord);
  return { meshes, base, cord, cordLen, cordBase, fallback };
}
