import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { worldUV } from './geo';
import { rand } from '../textures';

// Taiwanese temple joinery & stonework as merged geometry: 柱珠, 斗拱, 龍柱, 楹聯, 彩繪樑枋.

const V2 = (x: number, y: number) => new THREE.Vector2(x, y);

export function lathe(profile: [number, number][], seg: number, x: number, y: number, z: number, rotY = 0, worldUVs = false) {
  let g: THREE.BufferGeometry = new THREE.LatheGeometry(profile.map(([r, h]) => V2(r, h)), seg);
  if (rotY) g.rotateY(rotY);
  g.translate(x, y, z);
  if (worldUVs) { g = g.toNonIndexed(); g.computeVertexNormals(); worldUV(g); }
  return g;
}

/** Tapered tube along a curve; radius(t) gives the section radius at t ∈ [0,1]. */
export function taperTube(curve: THREE.Curve<THREE.Vector3>, segs: number, radius: (t: number) => number, radial = 8) {
  const g = new THREE.TubeGeometry(curve, segs, 1, radial, false);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const c = curve.getPointAt(t);
    const r = radius(t);
    for (let j = 0; j <= radial; j++) {
      const k = i * (radial + 1) + j;
      v.fromBufferAttribute(p, k).sub(c).multiplyScalar(r).add(c);
      p.setXYZ(k, v.x, v.y, v.z);
    }
  }
  g.computeVertexNormals();
  return g;
}

/**
 * 柱珠 on 磉石: square granite footing, octagonal drum with a swelling belly and a waisted collar.
 * Height ≈ 0.9 × column diameter, width ≈ 1.3–1.5 × diameter.
 */
export function octPlinth(r: number, x: number, y: number, z: number) {
  const d = r * 2;
  const parts: THREE.BufferGeometry[] = [];
  const foot = new THREE.BoxGeometry(d * 1.9, 0.08, d * 1.9).translate(x, y + 0.04, z);
  parts.push(foot);
  const H = d * 0.95;
  const prof: [number, number][] = [
    [0, 0], [r * 1.62, 0], [r * 1.62, H * 0.1], [r * 1.5, H * 0.16], [r * 1.56, H * 0.3], [r * 1.6, H * 0.48],
    [r * 1.52, H * 0.66], [r * 1.3, H * 0.78], [r * 1.18, H * 0.82], [r * 1.24, H * 0.88], [r * 1.24, H * 0.96], [r * 1.08, H], [0, H],
  ];
  parts.push(lathe(prof, 8, x, y + 0.08, z, Math.PI / 8));
  const g = mergeGeometries(parts.map(p => (p.index ? p.toNonIndexed() : p)).map(p => { p.deleteAttribute('uv'); return p; }))!;
  return { geo: worldUV(g), height: 0.08 + H };
}

/** Curved bracket arm (栱): a plank whose two ends sweep up into cupped bearing surfaces. */
function gongArm(len: number, h: number, t: number) {
  const s = new THREE.Shape();
  const L = len / 2;
  s.moveTo(-L, h * 0.35);
  s.quadraticCurveTo(-L + h * 0.15, 0, -L + h * 0.9, 0);
  s.lineTo(L - h * 0.9, 0);
  s.quadraticCurveTo(L - h * 0.15, 0, L, h * 0.35);
  s.lineTo(L, h);
  s.lineTo(-L, h);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false, curveSegments: 4 });
  g.translate(0, 0, -t / 2);
  return g;
}

/** 斗: a bearing block, square top, tapered (欹) lower half. */
function dou(w: number, h: number) {
  const top = new THREE.BoxGeometry(w, h * 0.55, w).translate(0, h * 0.725, 0);
  const bot = new THREE.CylinderGeometry(w * 0.707, w * 0.5, h * 0.45, 4, 1).rotateY(Math.PI / 4).translate(0, h * 0.225, 0);
  return mergeGeometries([top.toNonIndexed(), bot.toNonIndexed()])!;
}

/**
 * Layered bracket set (疊斗 / 斗拱) on top of a column: 坐斗 → crossing 栱 → three 斗 → second, longer 栱 → 斗.
 * `facing` is the beam direction ('x' = beams run along x, so arms extend along x and project along z).
 */
export function bracketSet(r: number, x: number, y: number, z: number, scale = 1, tiers = 2) {
  const parts: THREE.BufferGeometry[] = [];
  const s = scale;
  const put = (g: THREE.BufferGeometry, px: number, py: number, pz: number, rotY = 0) => {
    if (rotY) g.rotateY(rotY);
    parts.push(g.translate(x + px, y + py, z + pz));
  };
  let yy = 0;
  // 坐斗
  put(dou(r * 2.4 * s, 0.2 * s), 0, yy, 0); yy += 0.2 * s;
  for (let t = 0; t < tiers; t++) {
    const len = (0.95 + t * 0.55) * s, h = 0.15 * s, th = 0.11 * s;
    put(gongArm(len, h, th), 0, yy, 0);
    put(gongArm(len * 0.85, h, th), 0, yy, 0, Math.PI / 2);
    yy += h;
    for (const ox of [-len / 2 + 0.07 * s, 0, len / 2 - 0.07 * s]) put(dou(0.16 * s, 0.12 * s), ox, yy, 0);
    for (const oz of [-len * 0.425 + 0.07 * s, len * 0.425 - 0.07 * s]) put(dou(0.16 * s, 0.12 * s), 0, yy, oz);
    yy += 0.12 * s;
  }
  const g = mergeGeometries(parts.map(p => { const n = p.index ? p.toNonIndexed() : p; if (n.attributes.uv) n.deleteAttribute('uv'); return n; }))!;
  g.computeVertexNormals();
  return { geo: worldUV(g), height: yy };
}

/** A curved lacquered board hugging the front of a round column (楹聯). UV: u around, v along height. */
export function coupletBoard(r: number, h: number, x: number, y: number, z: number, faceAngle = 0) {
  const arc = 0.9;
  const g = new THREE.CylinderGeometry(r + 0.018, r + 0.018, h, 10, 1, true, faceAngle - arc / 2 + Math.PI / 2, arc);
  // CylinderGeometry theta=0 points to +z; shift so the board centre faces +z
  g.translate(x, y + h / 2, z);
  return g;
}

/** Box whose ±z (and ±x) faces each map u ∈ [0,1] along the long axis → one painting per beam bay. */
export function paintedBeam(len: number, h: number, d: number, x: number, y: number, z: number, axis: 'x' | 'z' = 'x') {
  const g = axis === 'x' ? new THREE.BoxGeometry(len, h, d) : new THREE.BoxGeometry(d, h, len);
  g.translate(x, y, z);
  return g;
}

/**
 * 石雕龍柱: granite shaft with low cloud relief, a single dragon coiling ~1.5 turns upward,
 * dorsal fins, four clawed legs, head turned out from the column near the top, and a pearl.
 * Returned geometry is in world space; the column base is at y (top of the plinth).
 */
export function dragonColumn(r: number, h: number, x: number, y: number, z: number, hand: 1 | -1, mobile: boolean) {
  const parts: THREE.BufferGeometry[] = [];
  // shaft with carved cloud relief (radial displacement by layered swirls)
  const radial = mobile ? 28 : 48, hs = mobile ? 24 : 44;
  const shaft = new THREE.CylinderGeometry(r, r * 1.03, h, radial, hs, false);
  const p = shaft.attributes.position;
  const v = new THREE.Vector3();
  const ph = rand() * 10;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const rr = Math.hypot(v.x, v.z);
    if (rr < r * 0.5) continue; // caps
    const a = Math.atan2(v.z, v.x);
    const yy = v.y / h;
    const cloud = Math.max(0, Math.sin(a * 5 + yy * 9 + ph) * Math.sin(a * 3 - yy * 13 + ph * 0.7)) ** 0.6;
    const k = 1 + cloud * 0.07 * Math.min(1, (yy + 0.5) * 6) * Math.min(1, (0.5 - yy) * 6);
    p.setXYZ(i, v.x * k, v.y, v.z * k);
  }
  shaft.computeVertexNormals();
  shaft.translate(x, y + h / 2, z);
  // top & bottom fillets
  parts.push(new THREE.CylinderGeometry(r * 1.12, r * 1.12, 0.08, radial).translate(x, y + h - 0.04, z));
  parts.push(new THREE.CylinderGeometry(r * 1.1, r * 1.12, 0.1, radial).translate(x, y + 0.05, z));

  // dragon body: helix with undulating standoff
  const turns = 1.55;
  const y0 = 0.25, y1 = h - 0.55;
  const a0 = hand * 0.6;
  const pts: THREE.Vector3[] = [];
  const N = 40;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const a = a0 + hand * t * turns * Math.PI * 2;
    const stand = r + 0.07 + 0.04 * Math.sin(t * Math.PI * 7) + 0.03 * t;
    pts.push(new THREE.Vector3(x + Math.cos(a) * stand, y + y0 + (y1 - y0) * Math.pow(t, 0.92), z + Math.sin(a) * stand));
  }
  // neck lifts away from the column and the head looks out toward +z (the visitor)
  const last = pts[pts.length - 1];
  const head = new THREE.Vector3(x + hand * 0.08, y + h - 0.32, z + r + 0.32);
  pts.push(last.clone().lerp(head, 0.5).add(new THREE.Vector3(0, 0.1, 0.05)), head);
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const bodyR = (t: number) => {
    if (t < 0.12) return 0.025 + 0.085 * (t / 0.12);
    if (t > 0.9) return 0.11 - 0.025 * ((t - 0.9) / 0.1);
    return 0.11 + 0.015 * Math.sin(t * 9);
  };
  parts.push(taperTube(curve, mobile ? 90 : 160, bodyR, mobile ? 7 : 10));
  // dorsal fins (背鰭) — small blades along the outer ridge
  const up = new THREE.Vector3();
  const fins = mobile ? 26 : 44;
  for (let i = 2; i < fins - 2; i++) {
    const t = 0.08 + (i / fins) * 0.82;
    const c = curve.getPointAt(t);
    const out = new THREE.Vector3(c.x - x, 0, c.z - z).normalize();
    const tan = curve.getTangentAt(t);
    up.crossVectors(tan, out).normalize();
    const fin = new THREE.ConeGeometry(0.03, 0.1, 4);
    const m = new THREE.Matrix4().lookAt(new THREE.Vector3(), out.clone().add(up.clone().multiplyScalar(0.6)), new THREE.Vector3(0, 1, 0));
    fin.rotateX(Math.PI / 2).applyMatrix4(m);
    const pos = c.clone().addScaledVector(out, bodyR(t) * 0.8).addScaledVector(up, bodyR(t) * 0.5);
    parts.push(fin.translate(pos.x, pos.y, pos.z));
  }
  // four legs with three claws each, gripping the shaft
  for (const t of [0.3, 0.38, 0.66, 0.74]) {
    const c = curve.getPointAt(t);
    const out = new THREE.Vector3(c.x - x, 0, c.z - z).normalize();
    const side = new THREE.Vector3(-out.z, 0, out.x).multiplyScalar(t % 0.36 < 0.1 ? 1 : -1);
    const knee = c.clone().addScaledVector(out, 0.07).addScaledVector(side, 0.08).add(new THREE.Vector3(0, -0.04, 0));
    const paw = c.clone().addScaledVector(out, -0.02).addScaledVector(side, 0.17).add(new THREE.Vector3(0, -0.1, 0));
    const leg = new THREE.CatmullRomCurve3([c, knee, paw]);
    parts.push(taperTube(leg, 8, tt => 0.045 - tt * 0.016, 6));
    for (let k = -1; k <= 1; k++) {
      const claw = new THREE.ConeGeometry(0.01, 0.06, 4);
      claw.rotateZ(Math.PI / 2 + k * 0.5).rotateY(Math.atan2(-side.z, side.x));
      parts.push(claw.translate(paw.x, paw.y + k * 0.015, paw.z));
    }
  }
  // head: skull, long snout, open jaw, horns sweeping back, whiskers, brow ridges
  const dir = head.clone().sub(pts[pts.length - 3]).normalize();
  const headM = new THREE.Matrix4().lookAt(new THREE.Vector3(), dir, new THREE.Vector3(0, 1, 0));
  const hp: THREE.BufferGeometry[] = [];
  hp.push(new THREE.SphereGeometry(0.11, 12, 9).scale(1, 0.85, 1.15));
  hp.push(new THREE.BoxGeometry(0.1, 0.06, 0.16).translate(0, 0.0, -0.13));          // upper snout (forward = -z in lookAt space)
  hp.push(new THREE.SphereGeometry(0.04, 8, 6).scale(1.3, 0.8, 1).translate(0, 0.015, -0.21)); // nose
  hp.push(new THREE.BoxGeometry(0.085, 0.025, 0.15).rotateX(-0.35).translate(0, -0.065, -0.1)); // lower jaw
  for (const sx of [-1, 1]) {
    const horn = new THREE.CatmullRomCurve3([new THREE.Vector3(sx * 0.04, 0.06, 0.02), new THREE.Vector3(sx * 0.07, 0.13, 0.1), new THREE.Vector3(sx * 0.06, 0.16, 0.22)]);
    hp.push(taperTube(horn, 6, tt => 0.018 - tt * 0.014, 5));
    const wh = new THREE.CatmullRomCurve3([new THREE.Vector3(sx * 0.04, 0.0, -0.2), new THREE.Vector3(sx * 0.14, -0.04, -0.16), new THREE.Vector3(sx * 0.2, -0.12, -0.04)]);
    hp.push(taperTube(wh, 8, tt => 0.007 - tt * 0.005, 4));
    hp.push(new THREE.SphereGeometry(0.03, 8, 6).scale(1.2, 0.6, 1).translate(sx * 0.045, 0.055, -0.05)); // brow
    hp.push(new THREE.ConeGeometry(0.035, 0.09, 5).rotateX(Math.PI / 2 + 0.6).translate(sx * 0.06, 0.03, 0.09)); // mane tuft
  }
  for (const g of hp) { if (g.attributes.uv) g.deleteAttribute('uv'); g.applyMatrix4(headM); g.translate(head.x, head.y, head.z); }
  parts.push(...hp);
  // pearl (龍珠) held just in front of the jaw
  const pearl = head.clone().addScaledVector(dir, -0.0).add(new THREE.Vector3(0, -0.04, 0)).addScaledVector(dir, 0.26);
  parts.push(new THREE.SphereGeometry(0.06, 14, 10).translate(pearl.x, pearl.y, pearl.z));
  // a few cloud puffs carved in higher relief between the coils
  for (let i = 0; i < 5; i++) {
    const a = rand() * Math.PI * 2, yy = y + 0.6 + rand() * (h - 1.4);
    const cx = x + Math.cos(a) * (r + 0.02), cz = z + Math.sin(a) * (r + 0.02);
    parts.push(new THREE.SphereGeometry(0.055, 8, 6).scale(1.6, 0.7, 0.6).rotateY(-a).translate(cx, yy, cz));
    parts.push(new THREE.SphereGeometry(0.04, 8, 6).scale(1.4, 0.7, 0.6).rotateY(-a).translate(cx + Math.cos(a + 1.4) * 0.07, yy + 0.04, cz + Math.sin(a + 1.4) * 0.07));
  }
  const g = mergeGeometries(parts.map(pp => { const n = pp.index ? pp.toNonIndexed() : pp; if (n.attributes.uv) n.deleteAttribute('uv'); return n; }))!;
  return { shaft, carving: worldUV(g) }; // shaft keeps cylinder UVs (no projection seams)
}
