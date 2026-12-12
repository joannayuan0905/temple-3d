import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Mats } from '../materials';
import { rand } from '../textures';
import { worldUV, type Builder } from './geo';
import { lathe, taperTube } from './craft';

// 天公爐: three-footed, two-eared bronze 鼎 with a bulging belly, relief band (雷紋) and verdigris,
// curved beast legs ending in paws, upright cloud ears, on an octagonal granite pedestal.
// Open top filled with ash, incense bundles and faint ember glow.


const strip = (g: THREE.BufferGeometry) => { const n = g.index ? g.toNonIndexed() : g; if (n.attributes.uv) n.deleteAttribute('uv'); return n; };

/** Uniform scale of the whole 天公爐 so the bowl mouth sits at ≈ 1.13 m (waist-to-chest of a 160 cm visitor). */
export const BURNER_SCALE = 0.52;

export function buildBurner(rawB: Builder, content: THREE.Group, _mats: Mats, bx: number, bz: number, mobile: boolean) {
  const seg = mobile ? 24 : 40;
  const S = BURNER_SCALE;
  // everything below is modelled at the original (over-sized) dimensions, then scaled about the pedestal centre
  const b = {
    add(key: string, g: THREE.BufferGeometry, edges = true) {
      g.translate(-bx, 0, -bz).scale(S, S, S).translate(bx, 0, bz);
      if ((key === 'granite' || key === 'plinth') && g.attributes.normal) worldUV(g); // keep stone texture density in metres
      rawB.add(key, g, edges);
      return b;
    },
  } as unknown as Builder;
  const toWorld = (v: THREE.Vector3) => v.set(bx + (v.x - bx) * S, v.y * S, bz + (v.z - bz) * S);
  // ---- octagonal pedestal: plinth, lotus-moulded die, cap ----
  b.add('plinth', lathe([[0, 0], [1.02, 0], [1.02, 0.2], [0.92, 0.26], [0.92, 0.3], [0, 0.3]], 8, bx, 0, bz, Math.PI / 8, true));
  b.add('granite', lathe([
    [0, 0], [0.8, 0], [0.84, 0.05], [0.8, 0.1], [0.66, 0.16], [0.6, 0.22], [0.6, 0.42], [0.66, 0.46], [0.78, 0.52], [0.84, 0.58], [0.84, 0.64], [0, 0.64],
  ], 8, bx, 0.3, bz, Math.PI / 8, true));
  // carved lotus petals around the die (low relief)
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const pet = new THREE.SphereGeometry(0.11, 8, 6).scale(0.6, 1.0, 0.28);
    pet.rotateY(-a + Math.PI / 2).translate(bx + Math.cos(a) * 0.63, 0.72, bz + Math.sin(a) * 0.63);
    b.add('granite', pet, false);
  }
  const top = 0.94; // pedestal top
  const legH = 0.42;
  const y0 = top + legH; // underside of the bowl

  // ---- belly (lathe): drum shape that swells then turns in to a neck and a flared, thick lip ----
  const prof: [number, number][] = [
    [0.0, 0.0], [0.26, 0.0], [0.44, 0.04], [0.56, 0.12], [0.64, 0.24], [0.67, 0.36], [0.66, 0.48], [0.62, 0.58],
    [0.58, 0.64], [0.58, 0.7], [0.66, 0.74], [0.72, 0.78], [0.72, 0.82], [0.64, 0.82], [0.6, 0.8], [0.55, 0.78],
  ];
  b.add('bronze', lathe(prof, seg, bx, y0, bz), false);
  // relief band (雷紋) — slightly proud ring on the shoulder, own material with meander normal map
  const band = new THREE.CylinderGeometry(0.672, 0.675, 0.17, seg, 1, true);
  band.translate(bx, y0 + 0.43, bz);
  b.add('bronzeBand', band, false);
  for (const yy of [0.34, 0.52]) {
    const t = new THREE.TorusGeometry(0.675, 0.012, 6, seg).rotateX(Math.PI / 2).translate(bx, y0 + yy, bz);
    b.add('bronze', t, false);
  }
  // 獸面 masks above each leg (three) — a stylised beast face in relief
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
    const cx = bx + Math.cos(a) * 0.6, cz = bz + Math.sin(a) * 0.6;
    const face: THREE.BufferGeometry[] = [];
    // 饕餮-style mask kept abstract: a low shield, brow scrolls and a central ridge
    face.push(new THREE.SphereGeometry(0.12, 14, 8).scale(1.15, 0.7, 0.28));
    for (const s of [-1, 1]) face.push(new THREE.TorusGeometry(0.04, 0.011, 5, 12, Math.PI * 1.4).rotateZ(s > 0 ? 0.3 : Math.PI - 0.3 - Math.PI * 0.4).translate(s * 0.055, 0.01, 0.03));
    face.push(new THREE.BoxGeometry(0.022, 0.13, 0.03).translate(0, 0, 0.03));
    const fg = mergeGeometries(face.map(strip))!;
    fg.rotateY(-a + Math.PI / 2).translate(cx, y0 + 0.14, cz);
    b.add('bronze', fg, false);
  }

  // ---- three curved beast legs (獸足): thigh bulge, S-curve, paw with toes ----
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
    const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const P = (r: number, y: number) => new THREE.Vector3(bx, y, bz).addScaledVector(out, r);
    const curve = new THREE.CatmullRomCurve3([P(0.4, y0 + 0.12), P(0.5, y0 - 0.05), P(0.46, top + 0.2), P(0.53, top + 0.06), P(0.6, top + 0.035)], false, 'centripetal');
    b.add('bronze', taperTube(curve, mobile ? 14 : 24, t => 0.1 - 0.05 * t + 0.03 * Math.sin(t * Math.PI) * (1 - t) - (t > 0.55 && t < 0.8 ? 0.012 : 0), mobile ? 8 : 12), false);
    // paw + three toes
    const paw = P(0.6, top + 0.04);
    b.add('bronze', new THREE.SphereGeometry(0.075, 10, 8).scale(1.2, 0.55, 1.1).translate(paw.x, paw.y, paw.z), false);
    const side = new THREE.Vector3(-out.z, 0, out.x);
    for (let k = -1; k <= 1; k++) {
      const t = paw.clone().addScaledVector(out, 0.06 - Math.abs(k) * 0.015).addScaledVector(side, k * 0.045);
      b.add('bronze', new THREE.SphereGeometry(0.03, 8, 6).scale(1.0, 0.7, 1.0).translate(t.x, top + 0.022, t.z), false);
    }
    // knee scroll (curl) on the outer face
    const kc = P(0.53, y0 - 0.04);
    b.add('bronze', new THREE.TorusGeometry(0.045, 0.016, 6, 12, Math.PI * 1.5).rotateY(-a + Math.PI / 2).translate(kc.x, kc.y, kc.z), false);
  }

  // ---- two upright ears (立耳) with cloud-curl tops, standing on the rim at ±x ----
  const earShape = new THREE.Shape();
  const w = 0.17, h = 0.44;
  earShape.moveTo(-w, 0);
  earShape.lineTo(-w, h * 0.7);
  earShape.bezierCurveTo(-w, h * 0.95, -w * 0.55, h * 1.05, -w * 0.3, h * 0.92);  // left curl
  earShape.bezierCurveTo(-w * 0.15, h * 1.02, w * 0.15, h * 1.02, w * 0.3, h * 0.92);
  earShape.bezierCurveTo(w * 0.55, h * 1.05, w, h * 0.95, w, h * 0.7);            // right curl
  earShape.lineTo(w, 0);
  earShape.lineTo(-w, 0);
  const hole = new THREE.Path();
  hole.moveTo(-w * 0.55, h * 0.12);
  hole.lineTo(-w * 0.55, h * 0.62);
  hole.quadraticCurveTo(0, h * 0.8, w * 0.55, h * 0.62);
  hole.lineTo(w * 0.55, h * 0.12);
  hole.lineTo(-w * 0.55, h * 0.12);
  earShape.holes.push(hole);
  for (const s of [-1, 1]) {
    const eg = new THREE.ExtrudeGeometry(earShape, { depth: 0.06, bevelEnabled: true, bevelThickness: 0.018, bevelSize: 0.016, bevelSegments: 2, curveSegments: 10 });
    eg.translate(0, 0, -0.03).rotateY(Math.PI / 2);
    eg.translate(bx + s * 0.64, y0 + 0.8, bz);
    b.add('bronze', eg, false);
    // small cloud spirals on the ear face
    for (const sz of [-1, 1]) {
      const sp = new THREE.TorusGeometry(0.04, 0.01, 5, 12, Math.PI * 1.6).rotateY(Math.PI / 2).translate(bx + s * (0.64 + 0.052), y0 + 0.8 + h * 0.83, bz + sz * w * 0.55);
      b.add('bronze', sp, false);
    }
  }

  // ---- ash bed (textured 香灰), planted incense sticks (instanced) & breathing embers ----
  b.add('ashBed', lathe([[0, 0.06], [0.3, 0.05], [0.5, 0.02], [0.57, 0.0], [0.57, -0.04], [0, -0.04]], seg, bx, y0 + 0.7, bz), false);
  const ashY = y0 + 0.76;
  const incense = plantIncense(content, bx, ashY, bz, mobile ? 34 : 54, S);
  incense.plumes.forEach(toWorld);
  return { top: toWorld(new THREE.Vector3(bx, ashY + 0.3, bz)), smokeOrigins: incense.plumes, tips: incense.tips, ashY: ashY * S, lightIncense: incense.light };
}

/** Shared ember material: unlit #ff5a1f tips whose brightness breathes per stick (instanced or merged). */
let emberMat: THREE.MeshBasicMaterial | null = null;
export const emberU = { uTime: { value: 0 }, uOn: { value: 0 } };
export function getEmberMat() {
  if (emberMat) return emberMat;
  const m = new THREE.MeshBasicMaterial({ color: '#ff5a1f' });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = emberU.uTime; sh.uniforms.uOn = emberU.uOn;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; varying float vGlow;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec3 ep = (modelMatrix * vec4(position, 1.0)).xyz;
        #ifdef USE_INSTANCING
          ep = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        #endif
        float eh = fract(sin(dot(floor(ep.xz * 211.0), vec2(12.9898, 78.233))) * 43758.5453);
        float sp = 0.62 + eh * 0.55; // one soft breath every ~0.8–1.7 s
        vGlow = 0.78 + 0.22 * sin(uTime * 3.1416 * sp * 1.6 + eh * 40.0) + 0.06 * sin(uTime * 7.3 + eh * 17.0);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uOn; varying float vGlow;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb *= mix(0.25, 2.4 * vGlow, uOn);`);
  };
  m.customProgramCacheKey = () => 'ember';
  emberMat = m;
  return m;
}

// ---- two-tone incense (線香): red bamboo foot (香腳) + warm brown coated body (香身) + ember + a little grey ash ----
let incenseMats: { foot: THREE.MeshStandardMaterial; body: THREE.MeshStandardMaterial; ash: THREE.MeshStandardMaterial } | null = null;
const incenseGeos = new Map<number, { foot: THREE.BufferGeometry; body: THREE.BufferGeometry; ash: THREE.BufferGeometry; tip: THREE.BufferGeometry }>();
/** shared by every censer: three materials, and one set of unit-height geometries per burner scale */
function incenseParts(S: number) {
  incenseMats ??= {
    foot: new THREE.MeshStandardMaterial({ color: '#a1301f', roughness: 0.5 }),   // 紅色細竹枝
    body: new THREE.MeshStandardMaterial({ color: '#66402a', roughness: 0.9 }),   // 暖咖啡褐香身
    ash: new THREE.MeshStandardMaterial({ color: '#bdb6aa', roughness: 1 }),       // 灰白香灰
  };
  let g = incenseGeos.get(S);
  if (!g) {
    const unit = (r: number) => new THREE.CylinderGeometry(r / S, r / S, 1, 5, 1).translate(0, 0.5, 0);
    g = { foot: unit(0.0011), body: unit(0.0021), ash: unit(0.0016), tip: new THREE.SphereGeometry(0.0022 / S, 6, 4).scale(1, 2.2, 1) };
    incenseGeos.set(S, g);
  }
  return { mats: incenseMats, geos: g };
}

/** deterministic PRNG so the uneven heights / tilts are the same on every load */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/**
 * Instanced two-tone incense: 4 instanced meshes (foot, body, ash, ember) for any number of sticks.
 * A stick is planted at `base` (already inside the ash), leaning by `q`; `foot` = length of red bamboo, `body` = the
 * unburnt brown part above it (long = freshly lit, short = nearly burnt down). Lengths are in the burner's local units.
 */
export class IncenseSticks {
  readonly foot: THREE.InstancedMesh; readonly body: THREE.InstancedMesh; readonly ash: THREE.InstancedMesh; readonly tips: THREE.InstancedMesh;
  private m = new THREE.Matrix4(); private sc = new THREE.Vector3(); private p = new THREE.Vector3();
  constructor(capacity: number, private S = 1, extraTips = 0) {
    const { mats, geos } = incenseParts(S);
    this.foot = new THREE.InstancedMesh(geos.foot, mats.foot, capacity);
    this.body = new THREE.InstancedMesh(geos.body, mats.body, capacity);
    this.ash = new THREE.InstancedMesh(geos.ash, mats.ash, capacity);
    this.tips = new THREE.InstancedMesh(geos.tip, getEmberMat(), capacity + extraTips);
    for (const im of this.meshes) { im.castShadow = false; im.receiveShadow = false; }
  }
  get meshes() { return [this.foot, this.body, this.ash, this.tips]; }
  /** place stick i; returns the ember position (top of the brown body) */
  set(i: number, base: THREE.Vector3, q: THREE.Quaternion, foot: number, body: number, ashLen: number, out = new THREE.Vector3()) {
    const { m, sc, p } = this;
    m.compose(base, q, sc.set(1, foot, 1)); this.foot.setMatrixAt(i, m);
    p.set(0, foot, 0).applyQuaternion(q).add(base);
    m.compose(p, q, sc.set(1, body, 1)); this.body.setMatrixAt(i, m);
    out.set(0, foot + body, 0).applyQuaternion(q).add(base);
    m.compose(out, q, sc.set(1, 1, 1)); this.tips.setMatrixAt(i, m);
    p.set(0, foot + body + 0.0035 / this.S, 0).applyQuaternion(q).add(base);
    m.compose(p, q, sc.set(1, ashLen, 1)); this.ash.setMatrixAt(i, m);
    return out;
  }
  hide(i: number) {
    this.m.makeScale(0, 0, 0);
    for (const im of [this.foot, this.body, this.ash, this.tips]) im.setMatrixAt(i, this.m);
  }
  commit() {
    for (const im of this.meshes) { im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); }
  }
}

/** one stick's look, drawn from a seeded PRNG: tall & fresh, burnt about half, or nearly done (never a level row) */
export function randomStick(r: () => number, S = 1) {
  const kind = r();
  const body = kind < 0.4 ? 0.17 + r() * 0.06 : kind < 0.78 ? 0.08 + r() * 0.06 : 0.02 + r() * 0.035;
  const foot = 0.085 + r() * 0.025;             // ≈ 3 cm of it is buried in the ash
  const tilt = THREE.MathUtils.degToRad(1 + r() * 8), dir = r() * Math.PI * 2;
  return { foot: foot / S, body: body / S, ash: (0.004 + r() * 0.007) / S, tiltX: Math.cos(dir) * tilt, tiltZ: Math.sin(dir) * tilt };
}

/** InstancedMesh incense: slender two-tone sticks in a few clusters + stray sticks, heights deliberately uneven. */
function plantIncense(content: THREE.Group, bx: number, ashY: number, bz: number, count: number, S = 1) {
  // instances are placed in the un-scaled burner frame; the group below applies the uniform scale about (bx, 0, bz)
  // (stick radius / length are divided by S so incense keeps its real-world thickness)
  const grp = new THREE.Group();
  grp.scale.setScalar(S);
  grp.position.set(bx * (1 - S), 0, bz * (1 - S));
  content.add(grp);
  const SPARE = 3; // three extra sticks the visitor plants with 上香 (hidden until then)
  const EMBERS = 14;
  const sticks = new IncenseSticks(count + SPARE, S, EMBERS);
  const tips = sticks.tips;
  const r = seeded(0x7a3c51);
  for (let k = 0; k < count * 5 + 28; k++) rand(); // keep the shared scene PRNG sequence as before (other props draw from it next)
  const clusters: [number, number][] = [[-0.16, 0.06], [0.13, -0.12], [0.18, 0.17], [-0.06, -0.24], [-0.02, 0.27]];
  const plumes: THREE.Vector3[] = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), p = new THREE.Vector3();
  const top = new THREE.Vector3();
  const tipPos = clusters.map(() => new THREE.Vector3());
  const tipN = clusters.map(() => 0);
  for (let i = 0; i < count; i++) {
    const ci = i % (clusters.length + 1);
    let x: number, z: number;
    if (ci < clusters.length) { const a = r() * Math.PI * 2, rr = Math.sqrt(r()) * 0.075; x = clusters[ci][0] + Math.cos(a) * rr; z = clusters[ci][1] + Math.sin(a) * rr; }
    else { const a = r() * Math.PI * 2, rr = 0.1 + r() * 0.36; x = Math.cos(a) * rr; z = Math.sin(a) * rr; }
    const st = randomStick(r, S);
    q.setFromEuler(e.set(st.tiltX, 0, st.tiltZ));
    p.set(bx + x, ashY - 0.03, bz + z);
    sticks.set(i, p, q, st.foot, st.body, st.ash, top);
    if (ci < clusters.length) { tipPos[ci].add(top); tipN[ci]++; }
  }
  // embers in the ash: on a 14-instance tail of the tip mesh (index count + SPARE …)
  for (let i = 0; i < EMBERS; i++) {
    const a = r() * Math.PI * 2, rr = 0.08 + Math.sqrt(r()) * 0.4;
    m.compose(p.set(bx + Math.cos(a) * rr, ashY - 0.004 - rr * 0.07, bz + Math.sin(a) * rr), q.identity(), sc.set(1.6, 0.35, 1.6));
    tips.setMatrixAt(count + SPARE + i, m);
  }
  clusters.forEach((_, i) => { if (tipN[i]) plumes.push(tipPos[i].divideScalar(tipN[i])); });
  // spare sticks: hidden until 上香
  for (let i = 0; i < SPARE; i++) sticks.hide(count + i);
  let lit = false;
  const light = () => {
    if (lit) return;
    lit = true;
    const spots: [number, number][] = [[0.04, 0.34], [0.12, 0.35], [0.2, 0.31]];
    spots.forEach(([x, z], i) => {
      const tl = THREE.MathUtils.degToRad(3 - i * 3);
      q.setFromEuler(e.set(tl, 0, -tl));
      p.set(bx + x, ashY - 0.03, bz + z);
      sticks.set(count + i, p, q, 0.095 / S, (0.21 - i * 0.006) / S, 0.003 / S, top); // three fresh, freshly lit sticks
    });
    sticks.commit();
  };
  sticks.commit();
  grp.add(...sticks.meshes);
  return { plumes, tips, light };
}
