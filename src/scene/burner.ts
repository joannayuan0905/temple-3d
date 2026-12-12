import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Mats } from '../materials';
import { rand } from '../textures';
import type { Builder } from './geo';
import { lathe, taperTube } from './craft';

// 天公爐: three-footed, two-eared bronze 鼎 with a bulging belly, relief band (雷紋) and verdigris,
// curved beast legs ending in paws, upright cloud ears, on an octagonal granite pedestal.
// Open top filled with ash, incense bundles and faint ember glow.

const strip = (g: THREE.BufferGeometry) => { const n = g.index ? g.toNonIndexed() : g; if (n.attributes.uv) n.deleteAttribute('uv'); return n; };

export function buildBurner(b: Builder, content: THREE.Group, _mats: Mats, bx: number, bz: number, mobile: boolean) {
  const seg = mobile ? 24 : 40;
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

  // ---- ash bed, incense bundles & embers ----
  b.add('ash', lathe([[0, 0.06], [0.3, 0.05], [0.5, 0.02], [0.57, 0.0], [0.57, -0.04], [0, -0.04]], seg, bx, y0 + 0.7, bz), false);
  const ashY = y0 + 0.76;
  const sticks: THREE.BufferGeometry[] = [];
  const tips: THREE.BufferGeometry[] = [];
  const smokeOrigins: THREE.Vector3[] = [];
  const bundles = [[-0.18, 0.05], [0.12, -0.14], [0.2, 0.16], [-0.04, 0.24], [-0.24, -0.18]];
  for (const [ox, oz] of bundles) {
    const cnt = 3 + Math.floor(rand() * 4);
    const lean = (rand() - 0.5) * 0.18;
    for (let k = 0; k < cnt; k++) {
      const x = bx + ox + (rand() - 0.5) * 0.04, z = bz + oz + (rand() - 0.5) * 0.04;
      const hh = 0.22 + rand() * 0.2;
      const g = new THREE.CylinderGeometry(0.0045, 0.0045, hh, 4);
      g.translate(0, hh / 2, 0).rotateZ(lean + (rand() - 0.5) * 0.08).rotateX((rand() - 0.5) * 0.12);
      g.translate(x, ashY - 0.02, z);
      sticks.push(strip(g));
      const tip = new THREE.Vector3(x - Math.sin(lean) * hh, ashY - 0.02 + Math.cos(lean) * hh, z);
      tips.push(new THREE.SphereGeometry(0.008, 6, 4).translate(tip.x, tip.y, tip.z));
      if (k === 0) smokeOrigins.push(tip.clone());
    }
  }
  // embers glowing in the ash at the stick bases (MeshBasic: unlit, small and dim)
  for (let i = 0; i < 26; i++) {
    const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * 0.45;
    tips.push(new THREE.SphereGeometry(0.006 + rand() * 0.01, 5, 4).scale(1, 0.4, 1).translate(bx + Math.cos(a) * r, ashY - 0.005 - r * 0.08, bz + Math.sin(a) * r));
  }
  const stickMat = new THREE.MeshStandardMaterial({ color: '#5a2a1c', roughness: 0.9 });
  const stickMesh = new THREE.Mesh(mergeGeometries(sticks)!, stickMat);
  content.add(stickMesh);
  const tipsMesh = new THREE.Mesh(mergeGeometries(tips.map(strip))!, new THREE.MeshBasicMaterial({ color: '#ff7a3a', toneMapped: true }));
  content.add(tipsMesh);
  return { top: new THREE.Vector3(bx, ashY + 0.3, bz), smokeOrigins, tips: tipsMesh, ashY };
}
