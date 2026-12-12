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

let stickMat: THREE.MeshStandardMaterial | null = null;
export function getStickMat() {
  return stickMat ??= new THREE.MeshStandardMaterial({ color: '#7a3a22', roughness: 0.85 });
}

/** InstancedMesh incense: slender sticks (r 1.5 mm, h ≈ 0.28 m, tilt ±6°) in a few clusters + stray sticks. */
function plantIncense(content: THREE.Group, bx: number, ashY: number, bz: number, count: number, S = 1) {
  // instances are placed in the un-scaled burner frame; the group below applies the uniform scale about (bx, 0, bz)
  // (stick radius / length are divided by S so incense keeps its real-world thickness)
  const grp = new THREE.Group();
  grp.scale.setScalar(S);
  grp.position.set(bx * (1 - S), 0, bz * (1 - S));
  content.add(grp);
  const stickG = new THREE.CylinderGeometry(0.0016 / S, 0.0016 / S, 1, 5, 1).translate(0, 0.5, 0);
  const tipG = new THREE.SphereGeometry(0.0026 / S, 6, 4).scale(1, 2.6, 1);
  const SPARE = 3; // three extra sticks the visitor plants with 上香 (hidden until then)
  const sticks = new THREE.InstancedMesh(stickG, getStickMat(), count + SPARE);
  const tips = new THREE.InstancedMesh(tipG, getEmberMat(), count + 14 + SPARE);
  sticks.castShadow = false; tips.castShadow = false;
  const clusters: [number, number][] = [[-0.16, 0.06], [0.13, -0.12], [0.18, 0.17], [-0.06, -0.24], [-0.02, 0.27]];
  const plumes: THREE.Vector3[] = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), p = new THREE.Vector3();
  const top = new THREE.Vector3();
  const tipPos = clusters.map(() => new THREE.Vector3());
  const tipN = clusters.map(() => 0);
  for (let i = 0; i < count; i++) {
    const ci = i % (clusters.length + 1);
    let x: number, z: number;
    if (ci < clusters.length) { const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * 0.075; x = clusters[ci][0] + Math.cos(a) * r; z = clusters[ci][1] + Math.sin(a) * r; }
    else { const a = rand() * Math.PI * 2, r = 0.1 + rand() * 0.36; x = Math.cos(a) * r; z = Math.sin(a) * r; }
    const h = (0.24 + (rand() - 0.5) * 0.06) / S;
    const tilt = THREE.MathUtils.degToRad((rand() * 2 - 1) * 6), dir = rand() * Math.PI * 2;
    e.set(Math.cos(dir) * tilt, 0, Math.sin(dir) * tilt);
    q.setFromEuler(e);
    p.set(bx + x, ashY - 0.03, bz + z);
    m.compose(p, q, sc.set(1, h, 1));
    sticks.setMatrixAt(i, m);
    top.set(0, h, 0).applyQuaternion(q).add(p);
    m.compose(top, q, sc.set(1, 1, 1));
    tips.setMatrixAt(i, m);
    if (ci < clusters.length) { tipPos[ci].add(top); tipN[ci]++; }
  }
  // a few embers glowing in the ash (fallen ends)
  for (let i = 0; i < 14; i++) {
    const a = rand() * Math.PI * 2, r = 0.08 + Math.sqrt(rand()) * 0.4;
    m.compose(p.set(bx + Math.cos(a) * r, ashY - 0.004 - r * 0.07, bz + Math.sin(a) * r), q.identity(), sc.set(1.6, 0.35, 1.6));
    tips.setMatrixAt(count + i, m);
  }
  clusters.forEach((_, i) => { if (tipN[i]) plumes.push(tipPos[i].divideScalar(tipN[i])); });
  // spare sticks: zero-scaled until 上香
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < SPARE; i++) { sticks.setMatrixAt(count + i, zero); tips.setMatrixAt(count + 14 + i, zero); }
  let lit = false;
  const light = () => {
    if (lit) return;
    lit = true;
    const spots: [number, number][] = [[0.04, 0.34], [0.12, 0.35], [0.2, 0.31]];
    spots.forEach(([x, z], i) => {
      const h = 0.26 / S, tl = THREE.MathUtils.degToRad(3 - i * 3);
      q.setFromEuler(e.set(tl, 0, -tl));
      p.set(bx + x, ashY - 0.03, bz + z);
      m.compose(p, q, sc.set(1, h, 1));
      sticks.setMatrixAt(count + i, m);
      top.set(0, h, 0).applyQuaternion(q).add(p);
      m.compose(top, q, sc.set(1, 1, 1));
      tips.setMatrixAt(count + 14 + i, m);
    });
    sticks.instanceMatrix.needsUpdate = true; tips.instanceMatrix.needsUpdate = true;
  };
  sticks.computeBoundingSphere(); tips.computeBoundingSphere();
  grp.add(sticks, tips);
  return { plumes, tips, light };
}
