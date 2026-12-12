import * as THREE from 'three';

// Tiny signed-distance sculpting kit + naive Surface Nets mesher.
// Used to carve the seated deity as one continuous, softly blended form (like a lacquered wood carving)
// instead of a pile of primitives.

export type Vec = [number, number, number];

export const sdSphere = (p: Vec, c: Vec, r: number) => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) - r;

export function sdEllipsoid(p: Vec, c: Vec, r: Vec) {
  const x = (p[0] - c[0]) / r[0], y = (p[1] - c[1]) / r[1], z = (p[2] - c[2]) / r[2];
  const k0 = Math.hypot(x, y, z);
  const k1 = Math.hypot(x / r[0], y / r[1], z / r[2]);
  return k1 === 0 ? -Math.min(r[0], r[1], r[2]) : (k0 * (k0 - 1)) / k1;
}

/** Capsule / cone-capsule between a and b with radii ra → rb. */
export function sdCapsule(p: Vec, a: Vec, b: Vec, ra: number, rb = ra) {
  const pa: Vec = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const ba: Vec = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const bb = ba[0] * ba[0] + ba[1] * ba[1] + ba[2] * ba[2];
  const h = Math.min(1, Math.max(0, (pa[0] * ba[0] + pa[1] * ba[1] + pa[2] * ba[2]) / bb));
  return Math.hypot(pa[0] - ba[0] * h, pa[1] - ba[1] * h, pa[2] - ba[2] * h) - (ra + (rb - ra) * h);
}

export function sdRoundBox(p: Vec, c: Vec, half: Vec, r: number) {
  const qx = Math.abs(p[0] - c[0]) - half[0] + r, qy = Math.abs(p[1] - c[1]) - half[1] + r, qz = Math.abs(p[2] - c[2]) - half[2] + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
}

/** Vertical round cone/frustum, y from y0 (radius r0) to y1 (radius r1), elliptical by sx/sz. */
export function sdFrustum(p: Vec, c: Vec, y0: number, y1: number, r0: number, r1: number, sx = 1, sz = 1) {
  const y = p[1];
  const t = Math.min(1, Math.max(0, (y - y0) / (y1 - y0)));
  const r = r0 + (r1 - r0) * t;
  const d = Math.hypot((p[0] - c[0]) / sx, (p[2] - c[2]) / sz) - r;
  const dy = Math.max(y0 - y, y - y1);
  return Math.max(d * Math.min(sx, sz), dy);
}

export function smin(a: number, b: number, k: number) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}
export function smax(a: number, b: number, k: number) { return -smin(-a, -b, k); }

export interface NetResult { positions: Float32Array; normals: Float32Array; indices: Uint32Array }

/**
 * Naive Surface Nets over [min,max] with cell size h. One vertex per sign-changing cell (mean of edge
 * crossings), one quad per sign-changing grid edge. Normals from the SDF gradient.
 */
export function surfaceNets(f: (p: Vec) => number, min: Vec, max: Vec, h: number): NetResult {
  const nx = Math.ceil((max[0] - min[0]) / h) + 1, ny = Math.ceil((max[1] - min[1]) / h) + 1, nz = Math.ceil((max[2] - min[2]) / h) + 1;
  const field = new Float32Array(nx * ny * nz);
  const idx = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  const p: Vec = [0, 0, 0];
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    p[0] = min[0] + i * h; p[1] = min[1] + j * h; p[2] = min[2] + k * h;
    field[idx(i, j, k)] = f(p);
  }
  const cellVert = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1);
  const cidx = (i: number, j: number, k: number) => i + (nx - 1) * (j + (ny - 1) * k);
  const pos: number[] = [];
  const corners = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const cv = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let mask = 0;
    for (let c = 0; c < 8; c++) {
      const v = field[idx(i + corners[c][0], j + corners[c][1], k + corners[c][2])];
      cv[c] = v;
      if (v < 0) mask |= 1 << c;
    }
    if (mask === 0 || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [a, b] of edges) {
      const va = cv[a], vb = cv[b];
      if ((va < 0) === (vb < 0)) continue;
      const t = va / (va - vb);
      sx += corners[a][0] + (corners[b][0] - corners[a][0]) * t;
      sy += corners[a][1] + (corners[b][1] - corners[a][1]) * t;
      sz += corners[a][2] + (corners[b][2] - corners[a][2]) * t;
      n++;
    }
    cellVert[cidx(i, j, k)] = pos.length / 3;
    pos.push(min[0] + (i + sx / n) * h, min[1] + (j + sy / n) * h, min[2] + (k + sz / n) * h);
  }
  const ind: number[] = [];
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) ind.push(a, c, b, a, d, c); else ind.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const v0 = field[idx(i, j, k)];
    const in0 = v0 < 0;
    // +x edge
    if (i < nx - 1 && in0 !== (field[idx(i + 1, j, k)] < 0))
      quad(cellVert[cidx(i, j - 1, k - 1)], cellVert[cidx(i, j, k - 1)], cellVert[cidx(i, j, k)], cellVert[cidx(i, j - 1, k)], !in0);
    if (j < ny - 1 && in0 !== (field[idx(i, j + 1, k)] < 0))
      quad(cellVert[cidx(i - 1, j, k - 1)], cellVert[cidx(i - 1, j, k)], cellVert[cidx(i, j, k)], cellVert[cidx(i, j, k - 1)], !in0);
    if (k < nz - 1 && in0 !== (field[idx(i, j, k + 1)] < 0))
      quad(cellVert[cidx(i - 1, j - 1, k)], cellVert[cidx(i, j - 1, k)], cellVert[cidx(i, j, k)], cellVert[cidx(i - 1, j, k)], !in0);
  }
  const positions = new Float32Array(pos);
  const normals = new Float32Array(pos.length);
  const e = h * 0.5;
  for (let v = 0; v < pos.length; v += 3) {
    const x = pos[v], y = pos[v + 1], z = pos[v + 2];
    const gx = f([x + e, y, z]) - f([x - e, y, z]);
    const gy = f([x, y + e, z]) - f([x, y - e, z]);
    const gz = f([x, y, z + e]) - f([x, y, z - e]);
    const l = Math.hypot(gx, gy, gz) || 1;
    normals[v] = gx / l; normals[v + 1] = gy / l; normals[v + 2] = gz / l;
  }
  return { positions, normals, indices: new Uint32Array(ind) };
}

export function netToGeometry(r: NetResult) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(r.positions, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(r.normals, 3));
  g.setIndex(new THREE.BufferAttribute(r.indices, 1));
  return g;
}
