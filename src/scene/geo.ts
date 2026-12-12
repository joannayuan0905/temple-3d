import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Planar box-projected UVs in world meters (so texture repeat is physically consistent). */
export function worldUV(g: THREE.BufferGeometry) {
  const p = g.attributes.position, n = g.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u: number, v: number;
    if (ay >= ax && ay >= az) { u = p.getX(i); v = p.getZ(i); }
    else if (ax >= az) { u = p.getZ(i); v = p.getY(i); }
    else { u = p.getX(i); v = p.getY(i); }
    uv[i * 2] = u; uv[i * 2 + 1] = v;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

export function box(w: number, h: number, d: number, x: number, y: number, z: number, uvWorld = true) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return uvWorld ? worldUV(g) : g;
}

export function cyl(rTop: number, rBot: number, h: number, x: number, y: number, z: number, seg = 14) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, seg);
  g.translate(x, y + h / 2, z);
  return g;
}

/** Sweep a rectangular section along a polyline with per-point width/height (tapers, forks). */
export function sweepRect(pts: THREE.Vector3[], w: number[], h: number[]) {
  const pos: number[] = [];
  const rings: THREE.Vector3[][] = [];
  let prevB = new THREE.Vector3(0, 0, 1);
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const T = b.clone().sub(a).normalize();
    let B = new THREE.Vector3().crossVectors(T, up);
    if (B.lengthSq() < 1e-4) B.copy(prevB); else B.normalize();
    if (B.dot(prevB) < 0 && i > 0) B.negate();
    prevB = B;
    const N = new THREE.Vector3().crossVectors(B, T).normalize();
    const p = pts[i];
    const hw = w[i] / 2, hh = h[i] / 2;
    rings.push([
      p.clone().addScaledVector(B, -hw).addScaledVector(N, -hh),
      p.clone().addScaledVector(B, hw).addScaledVector(N, -hh),
      p.clone().addScaledVector(B, hw).addScaledVector(N, hh),
      p.clone().addScaledVector(B, -hw).addScaledVector(N, hh),
    ]);
  }
  const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3) => {
    pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z);
  };
  for (let i = 0; i < rings.length - 1; i++) {
    const r0 = rings[i], r1 = rings[i + 1];
    for (let k = 0; k < 4; k++) {
      const k1 = (k + 1) % 4;
      quad(r0[k], r0[k1], r1[k1], r1[k]);
    }
  }
  const s = rings[0], e = rings[rings.length - 1];
  quad(s[3], s[2], s[1], s[0]);
  quad(e[0], e[1], e[2], e[3]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return worldUV(g);
}

export interface RoofOpts {
  half: number;      // half length along X (wall extent)
  oh: number;        // overhang beyond walls along X
  d: number;         // horizontal run ridge -> eave
  ridgeY: number;
  eaveY: number;
  lift?: number;     // upturned eave corners
  sides?: 1 | 2;
  thick?: number;
  ridgeTail?: boolean; // swallowtail ridge
  ridgeW?: number;
  ridgeH?: number;
}

/** Concave Minnan roof with upturned corners, underside/fascia, and swallowtail ridge (燕尾脊). */
export function roofGeo(o: RoofOpts) {
  const sides = o.sides ?? 2, thick = o.thick ?? 0.22, lift = o.lift ?? 0.45;
  const X = o.half + o.oh;
  const H = o.ridgeY - o.eaveY;
  const nu = 28, nv = 12;
  const slen = Math.hypot(o.d, H);
  const surf = (u: number, v: number, s: number, out: THREE.Vector3) => {
    const x = -X + 2 * X * u;
    const e = Math.abs(x) / X;
    const corner = Math.pow(THREE.MathUtils.smoothstep(e, 0.55, 1.0), 2);
    const y = o.ridgeY - H * (1 - Math.pow(1 - v, 1.55)) + lift * corner * Math.pow(v, 1.6);
    const z = s * v * o.d * (1 + 0.05 * corner * v);
    return out.set(x, y, z);
  };
  const topP: number[] = [], topUV: number[] = [], topI: number[] = [];
  const undP: number[] = [], undI: number[] = [];
  const tmp = new THREE.Vector3();
  const slopes = sides === 2 ? [1, -1] : [1];
  for (const s of slopes) {
    const base = topP.length / 3, ubase = undP.length / 3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      surf(i / nu, j / nv, s, tmp);
      topP.push(tmp.x, tmp.y + 0.0, tmp.z);
      topUV.push(tmp.x, (j / nv) * slen);
      undP.push(tmp.x, tmp.y - thick, tmp.z);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
      if (s > 0) { topI.push(base + a, base + c, base + b, base + b, base + c, base + d); undI.push(ubase + a, ubase + b, ubase + c, ubase + b, ubase + d, ubase + c); }
      else { topI.push(base + a, base + b, base + c, base + b, base + d, base + c); undI.push(ubase + a, ubase + c, ubase + b, ubase + b, ubase + c, ubase + d); }
    }
  }
  const top = new THREE.BufferGeometry();
  top.setAttribute('position', new THREE.Float32BufferAttribute(topP, 3));
  top.setAttribute('uv', new THREE.Float32BufferAttribute(topUV, 2));
  top.setIndex(topI);
  top.computeVertexNormals();

  // underside + fascia strips (eave + gable edges) as one non-indexed geometry
  const under = new THREE.BufferGeometry();
  under.setAttribute('position', new THREE.Float32BufferAttribute(undP, 3));
  under.setIndex(undI);
  under.computeVertexNormals();
  const fas: number[] = [];
  const pushQ = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3) => fas.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z);
  const A = new THREE.Vector3(), B = new THREE.Vector3();
  for (const s of slopes) {
    for (let i = 0; i < nu; i++) { // eave fascia
      surf(i / nu, 1, s, A); surf((i + 1) / nu, 1, s, B);
      const a2 = A.clone(), b2 = B.clone(); a2.y -= thick; b2.y -= thick;
      if (s > 0) pushQ(a2, b2, B, A); else pushQ(A, B, b2, a2);
    }
    for (const u of [0, 1]) for (let j = 0; j < nv; j++) { // gable fascia
      surf(u, j / nv, s, A); surf(u, (j + 1) / nv, s, B);
      const a2 = A.clone(), b2 = B.clone(); a2.y -= thick; b2.y -= thick;
      if ((u === 0) === (s > 0)) pushQ(A, B, b2, a2); else pushQ(a2, b2, B, A);
    }
  }
  const fg = new THREE.BufferGeometry();
  fg.setAttribute('position', new THREE.Float32BufferAttribute(fas, 3));
  fg.computeVertexNormals();
  const underAll = mergeGeometries([worldUV(under.toNonIndexed()), worldUV(fg)])!;

  // ridges
  const ridgeParts: THREE.BufferGeometry[] = [];
  const rw = o.ridgeW ?? 0.34, rh = o.ridgeH ?? 0.55;
  if (sides === 2) {
    const pts: THREE.Vector3[] = [], ws: number[] = [], hs: number[] = [];
    const n = 26;
    const endX = X + 0.05;
    for (let i = 0; i <= n; i++) {
      const x = -endX + (2 * endX * i) / n;
      const e = Math.abs(x) / endX;
      const rise = 0.55 * Math.pow(THREE.MathUtils.smoothstep(e, 0.62, 1.0), 2);
      pts.push(new THREE.Vector3(x, o.ridgeY + rh * 0.42 + rise, 0));
      ws.push(rw); hs.push(rh);
    }
    ridgeParts.push(sweepRect(pts, ws, hs));
    if (o.ridgeTail !== false) {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const tp: THREE.Vector3[] = [], tw: number[] = [], th: number[] = [];
        const m = 9;
        for (let i = 0; i <= m; i++) {
          const t = i / m;
          const x = sx * (endX - 0.15 + t * 0.95);
          const y = o.ridgeY + rh * 0.42 + 0.55 + Math.pow(t, 1.9) * 0.62;
          const z = sz * (0.02 + Math.pow(t, 1.4) * 0.13);
          tp.push(new THREE.Vector3(x, y, z));
          tw.push(THREE.MathUtils.lerp(rw * 0.5, 0.05, t));
          th.push(THREE.MathUtils.lerp(rh * 0.85, 0.07, Math.pow(t, 0.8)));
        }
        ridgeParts.push(sweepRect(tp, tw, th));
      }
    }
  }
  // descending gable ridges (垂脊)
  for (const s of slopes) for (const u of [0.012, 0.988]) {
    const pts: THREE.Vector3[] = [], ws: number[] = [], hs: number[] = [];
    for (let j = 0; j <= 10; j++) {
      const v = 0.02 + (j / 10) * 0.9;
      surf(u, v, s, A);
      pts.push(new THREE.Vector3(A.x, A.y + 0.14, A.z));
      ws.push(0.2); hs.push(0.26 - j * 0.008);
    }
    ridgeParts.push(sweepRect(pts, ws, hs));
  }
  const ridge = mergeGeometries(ridgeParts.map(g => g.index ? g.toNonIndexed() : g))!;
  return { top, under: underAll, ridge };
}

/** Collects geometry per material key, merges into one mesh per material (+ optional ink edges). */
export class Builder {
  parts = new Map<string, THREE.BufferGeometry[]>();
  edgeKeys = new Set<string>();
  add(key: string, g: THREE.BufferGeometry, edges = true) {
    const arr = this.parts.get(key) ?? [];
    const ng = g.index ? g.toNonIndexed() : g;
    if (!ng.attributes.uv) worldUV(ng);
    for (const name of Object.keys(ng.attributes)) if (!['position', 'normal', 'uv'].includes(name)) ng.deleteAttribute(name);
    arr.push(ng);
    this.parts.set(key, arr);
    if (edges) this.edgeKeys.add(key);
    return this;
  }
  build(parent: THREE.Object3D, mats: Record<string, THREE.Material>, edgeMat?: THREE.Material, opts: { cast?: boolean; receive?: boolean } = {}) {
    const meshes: THREE.Mesh[] = [];
    const edgeGeos: THREE.BufferGeometry[] = [];
    for (const [key, list] of this.parts) {
      const g = mergeGeometries(list)!;
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, mats[key]);
      mesh.castShadow = opts.cast ?? true;
      mesh.receiveShadow = opts.receive ?? true;
      mesh.name = key;
      parent.add(mesh);
      meshes.push(mesh);
      if (edgeMat && this.edgeKeys.has(key)) edgeGeos.push(new THREE.EdgesGeometry(g, 42));
    }
    let lines: THREE.LineSegments | null = null;
    if (edgeMat && edgeGeos.length) {
      const eg = mergeGeometries(edgeGeos)!;
      lines = new THREE.LineSegments(eg, edgeMat);
      lines.renderOrder = 2;
      parent.add(lines);
    }
    return { meshes, lines };
  }
}

/**
 * A box split into its six faces [+x, −x, +y, −y, +z, −z], each its own geometry with the box's 0–1 UVs.
 * Lets one solid carry different materials per face (e.g. a door leaf: panelled faces, joinery edges) without a
 * second coplanar "skin" plane hovering millimetres off the core — the classic z-fighting seam.
 */
export function boxFaces(w: number, h: number, d: number, x: number, y: number, z: number) {
  const g = new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  const idx = g.index!, pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv;
  return g.groups.map(gr => {
    const P: number[] = [], N: number[] = [], U: number[] = [];
    for (let i = gr.start; i < gr.start + gr.count; i++) {
      const k = idx.getX(i);
      P.push(pos.getX(k), pos.getY(k), pos.getZ(k)); N.push(nor.getX(k), nor.getY(k), nor.getZ(k)); U.push(uv.getX(k), uv.getY(k));
    }
    const f = new THREE.BufferGeometry();
    f.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    f.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    f.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    return f;
  });
}
