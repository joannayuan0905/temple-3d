import * as THREE from 'three';
import { patchIntroMat } from './materials';

// 筊杯: a pair of red-lacquered crescent blocks (≈ 8.5 × 4 × 2.2 cm): flat inner face (陽面) and
// rounded convex back (陰面). Tossed with a tiny custom rigid-body simulation (gravity, angular
// momentum with a full inertia tensor, sequential contact impulses with restitution + Coulomb friction
// against the floor, soft walls that keep the landing on the bare tiles between the 跪凳 and the 下桌,
// block–block repulsion). Every toss ends in exactly one verdict: when both blocks are still (or after a
// hard time limit) each block is laid on whichever face its final tilt is closer to, and the verdict is
// read from that pose (flat-face normal up = 陽, down = 陰). No silent re-tosses.

export type Face = 'flat' | 'round';
export type Verdict = 'sheng' | 'xiao' | 'yin';
export interface TossResult { id: number; verdict: Verdict; faces: [Face, Face]; ms: number; forced: boolean; normalsY: [number, number]; pos: [[number, number, number], [number, number, number]] }

export const VERDICT_TEXT: Record<Verdict, { title: string; body: string }> = {
  sheng: { title: '聖筊（一平一凸）', body: '神明應允，可以去做。' },
  xiao: { title: '笑筊（兩面皆平）', body: '神明笑而不答，把問題想清楚再問一次。' },
  yin: { title: '陰筊（兩面皆凸）', body: '神明暫不同意，或時機未到，先緩一緩。' },
};

const LEN = 0.085, BOW = 0.024, HALF_W = 0.016, THICK = 0.022;
const MASS = 0.03;
const G = 9.81;

/** Crescent block geometry, flat face at local y = 0 facing −y, dome toward +y; recentred on its centre of mass. */
function crescent() {
  const NS = 30, NV = 16;
  const spine = (s: number) => BOW * (1 - s * s);
  const halfW = (s: number) => HALF_W * Math.pow(Math.max(0, 1 - s * s), 0.55) + 0.0005;
  const height = (s: number, v: number) => THICK * Math.sqrt(Math.max(0, 1 - v * v)) * Math.pow(Math.max(0, 1 - s * s), 0.3);
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const red = new THREE.Color('#a8281c'), wood = new THREE.Color('#5a2a18'), c = new THREE.Color();
  // numerical centre of mass (uniform density under the dome)
  let m = 0; const com = new THREE.Vector3();
  for (let i = 0; i < 60; i++) for (let j = 0; j < 30; j++) {
    const s = -1 + (i + 0.5) / 30, v = -1 + (j + 0.5) / 15;
    const w = halfW(s), h = height(s, v), dA = w; // area element ∝ half width
    const dm = h * dA;
    m += dm; com.x += s * LEN / 2 * dm; com.y += h / 2 * dm; com.z += (spine(s) + v * w) * dm;
  }
  com.divideScalar(m);
  const verts = (top: boolean) => {
    const base = pos.length / 3;
    for (let i = 0; i <= NS; i++) {
      const s = -Math.cos(Math.PI * i / NS);
      for (let j = 0; j <= NV; j++) {
        const v = -Math.cos(Math.PI * j / NV);
        const w = halfW(s);
        pos.push(s * LEN / 2 - com.x, (top ? height(s, v) : 0) - com.y, spine(s) + v * w - com.z);
        // worn edges: the rim and the tips show the wood under the lacquer
        const wear = Math.max(THREE.MathUtils.smoothstep(Math.abs(v), 0.86, 1.0) * (top ? 0.75 : 0.5), THREE.MathUtils.smoothstep(Math.abs(s), 0.9, 1.0) * 0.8);
        c.copy(red).lerp(wood, wear);
        col.push(c.r, c.g, c.b);
      }
    }
    for (let i = 0; i < NS; i++) for (let j = 0; j < NV; j++) {
      const a = base + i * (NV + 1) + j, b = a + 1, cc = a + NV + 1, d = cc + 1;
      if (top) idx.push(a, b, cc, b, d, cc); else idx.push(a, cc, b, b, cc, d);
    }
  };
  verts(true); verts(false);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // contact samples: dome grid + rim (the rim also outlines the flat face)
  const samples: THREE.Vector3[] = [];
  for (let i = 1; i < 12; i++) {
    const s = -Math.cos(Math.PI * i / 12);
    for (let j = 0; j <= 6; j++) {
      const v = -1 + j / 3;
      samples.push(new THREE.Vector3(s * LEN / 2 - com.x, height(s, v) - com.y, spine(s) + v * halfW(s) - com.z));
    }
    for (const v of [-1, 1]) samples.push(new THREE.Vector3(s * LEN / 2 - com.x, -com.y, spine(s) + v * halfW(s) - com.z));
  }
  for (const s of [-1, 1]) samples.push(new THREE.Vector3(s * LEN / 2 - com.x, -com.y + 0.001, spine(s) - com.z));
  return { geo: g, samples, flatY: -com.y };
}

interface Body {
  mesh: THREE.Mesh;
  x: THREE.Vector3; v: THREE.Vector3;
  q: THREE.Quaternion; w: THREE.Vector3;
  still: number;
  /** rest probe: pose sampled every PROBE seconds */
  probeT: number; probeX: THREE.Vector3; probeQ: THREE.Quaternion;
  contact: boolean;
  /** simulation clock of the last audible floor hit (debounce) */
  lastHit: number;
  hits: number;
}

const _r = new THREE.Vector3(), _vp = new THREE.Vector3(), _j = new THREE.Vector3(), _tmp = new THREE.Vector3(), _tmp2 = new THREE.Vector3(), _t = new THREE.Vector3();
const _e = new THREE.Euler();
/** simulation budget: 1/240 s steps, at most this many per frame (a slow frame slows the throw down instead of freezing it) */
const STEP = 1 / 240, MAX_STEPS = 48;
/** a block counts as settled after this long below the rest thresholds */
const STILL_T = 0.3, PROBE = 0.1;
/** hard limits: simulated seconds / wall-clock ms after which the blocks are laid down and the verdict is read */
const SIM_LIMIT = 3.2, REAL_LIMIT = 6000;
const _qi = new THREE.Quaternion(), _dq = new THREE.Quaternion();

export class Jiaobei {
  readonly group = new THREE.Group();
  readonly bodies: Body[] = [];
  state: 'idle' | 'flying' | 'result' = 'idle';
  last: TossResult | null = null;
  onResult: ((r: TossResult) => void) | null = null;
  /** a block hit the floor: strength 0–1 (impact speed), stereo position −1…1 (toward the left/right of the hall), block index */
  onImpact: ((strength: number, pan: number, index: number) => void) | null = null;
  private clock = 0;
  private samples: THREE.Vector3[];
  private invI: THREE.Vector3;
  private t0 = 0;
  private simT = 0;
  private origin = new THREE.Vector3();
  private dir = new THREE.Vector3();
  private rest: { x: THREE.Vector3; q: THREE.Quaternion }[] = [];
  /** number of tosses started (each gets exactly one onResult) */
  tossId = 0;
  /** lowest contact-sample offset below the centre (for the airborne broad phase) */
  private reach = 0;

  constructor(parent: THREE.Object3D, private floorY: number, private bounds: { x0: number; x1: number; z0: number; z1: number }, restSpots: { x: THREE.Vector3; q: THREE.Quaternion }[]) {
    const { geo, samples } = crescent();
    this.samples = samples;
    this.reach = Math.max(...samples.map(s => s.length())) + 0.002;
    const mat = patchIntroMat(new THREE.MeshPhysicalMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.35, metalness: 0, clearcoat: 0.8, clearcoatRoughness: 0.25 }));
    // box-approximated inertia of the block (L × T × W)
    const L = LEN, T = THICK * 0.8, W = 2 * HALF_W + 0.006;
    this.invI = new THREE.Vector3(12 / (MASS * (T * T + W * W)), 12 / (MASS * (L * L + W * W)), 12 / (MASS * (L * L + T * T)));
    this.rest = restSpots;
    for (let i = 0; i < 2; i++) {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = 'jiaobei';
      mesh.castShadow = false; mesh.receiveShadow = true;
      this.group.add(mesh);
      this.bodies.push({ mesh, x: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion(), w: new THREE.Vector3(), still: 0, probeT: 0, probeX: new THREE.Vector3(), probeQ: new THREE.Quaternion(), contact: false, lastHit: -1, hits: 0 });
    }
    parent.add(this.group);
    this.reset();
  }

  /** Back on the altar table (decorative resting pose). */
  reset() {
    this.state = 'idle';
    this.bodies.forEach((b, i) => {
      b.x.copy(this.rest[i].x); b.q.copy(this.rest[i].q); b.v.set(0, 0, 0); b.w.set(0, 0, 0);
      b.mesh.position.copy(b.x); b.mesh.quaternion.copy(b.q);
    });
  }

  /** Toss both blocks from `origin` (hand height) along the horizontal direction `dir`. Returns false while a toss is in the air. */
  toss(origin: THREE.Vector3, dir: THREE.Vector3) {
    if (this.state === 'flying') return false;
    this.tossId++;
    this.t0 = performance.now();
    this.clock = 0;
    for (const b of this.bodies) { b.lastHit = -1; b.hits = 0; }
    this.last = null;
    this.origin.copy(origin); this.dir.copy(dir).setY(0).normalize();
    this.launch();
    return true;
  }

  private launch() {
    this.state = 'flying';
    this.simT = 0;
    const side = new THREE.Vector3(-this.dir.z, 0, this.dir.x);
    this.bodies.forEach((b, i) => {
      const sgn = i ? 1 : -1;
      b.x.copy(this.origin).addScaledVector(side, sgn * 0.045);
      // an underhand release from kneeling height: a short arc that lands ≈ 0.4–0.7 m ahead
      const fwd = 0.7 + Math.random() * 0.35;
      b.v.copy(this.dir).multiplyScalar(fwd).addScaledVector(side, sgn * (0.03 + Math.random() * 0.08)).setY(0.9 + Math.random() * 0.5);
      // held flat faces together (as you hold them in prayer), then released with a random tumble
      b.q.setFromEuler(_e.set(Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28));
      b.w.set((Math.random() - 0.5) * 30, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 30);
      b.still = 0; b.contact = false; b.probeT = 0; b.probeX.copy(b.x); b.probeQ.copy(b.q);
    });
  }

  /** invI_world · v  (inertia tensor diagonal in body frame) */
  private applyInvI(b: Body, v: THREE.Vector3, out: THREE.Vector3) {
    _qi.copy(b.q).invert();
    out.copy(v).applyQuaternion(_qi);
    out.set(out.x * this.invI.x, out.y * this.invI.y, out.z * this.invI.z);
    return out.applyQuaternion(b.q);
  }

  private impulseAt(b: Body, r: THREE.Vector3, j: THREE.Vector3) {
    b.v.addScaledVector(j, 1 / MASS);
    this.applyInvI(b, _tmp.crossVectors(r, j), _tmp2);
    b.w.add(_tmp2);
  }

  /** effective inverse mass along direction n at offset r */
  private kAlong(b: Body, r: THREE.Vector3, n: THREE.Vector3) {
    this.applyInvI(b, _tmp.crossVectors(r, n), _tmp2);
    return 1 / MASS + n.dot(_tmp.crossVectors(_tmp2, r));
  }

  private step(h: number) {
    this.clock += h;
    for (const [bi, b] of this.bodies.entries()) {
      const floorY = this.floorY;
      b.v.y -= G * h;
      b.x.addScaledVector(b.v, h);
      // q += ½ ω q h
      _dq.set(b.w.x * h * 0.5, b.w.y * h * 0.5, b.w.z * h * 0.5, 0).multiply(b.q);
      b.q.set(b.q.x + _dq.x, b.q.y + _dq.y, b.q.z + _dq.z, b.q.w + _dq.w).normalize();
      // contacts with the floor
      let deepest = 0, impact = 0;
      b.contact = false;
      // broad phase: clearly airborne → no contact sampling at all (most of the flight)
      const airborne = b.x.y - this.reach > floorY + 0.002;
      for (let iter = 0; iter < (airborne ? 0 : 2); iter++) {
        for (const s of this.samples) {
          _r.copy(s).applyQuaternion(b.q);
          const py = b.x.y + _r.y;
          const pen = floorY - py;
          if (pen <= 0) continue;
          b.contact = true;
          if (iter === 0) deepest = Math.max(deepest, pen);
          _vp.crossVectors(b.w, _r).add(b.v);
          const vn = _vp.y;
          if (vn >= 0) continue;
          if (iter === 0 && -vn > impact) impact = -vn;
          const n = _j.set(0, 1, 0);
          const e = vn < -0.45 ? 0.32 : 0;
          const jn = -(1 + (iter === 0 ? e : 0)) * vn / this.kAlong(b, _r, n);
          this.impulseAt(b, _r, n.multiplyScalar(jn));
          // Coulomb friction along the tangential slip
          _vp.crossVectors(b.w, _r).add(b.v);
          const tv = _tmp.set(_vp.x, 0, _vp.z);
          const vt = tv.length();
          if (vt > 1e-5) {
            const t = _t.copy(tv.divideScalar(vt));
            const jt = Math.min(vt / this.kAlong(b, _r, t), 0.45 * jn);
            this.impulseAt(b, _r, t.multiplyScalar(-jt));
          }
        }
      }
      if (deepest > 0) b.x.y += deepest * 0.8;
      // an audible knock: a real impact, not resting contact, at most one per block every 70 ms
      // (the first landing of each block is the "叩"; its later bounces only sound if they are still hard)
      if (impact > (b.hits ? 1.0 : 0.4) && this.clock - b.lastHit > 0.07) {
        b.lastHit = this.clock; b.hits++;
        this.onImpact?.(Math.min(1, impact / 2.6) * (b.hits > 1 ? 0.6 : 1), Math.max(-1, Math.min(1, b.x.x / 3)), bi);
      }
      if (b.contact) {
        // rolling resistance / air drag near the floor so it settles instead of rocking forever
        b.w.multiplyScalar(Math.exp(-h * 3.2));
        b.v.x *= Math.exp(-h * 1.2); b.v.z *= Math.exp(-h * 1.2);
        // once the bouncing is over, lacquer on stone stops quickly: damp the last rocking on the dome
        if (b.v.lengthSq() < 0.15 * 0.15) { b.w.multiplyScalar(Math.exp(-h * 6)); b.v.x *= Math.exp(-h * 4); b.v.z *= Math.exp(-h * 4); }
      }
      // soft walls: altar skirt / hall area
      const B = this.bounds;
      if (b.x.z < B.z0) { b.x.z = B.z0; b.v.z = Math.abs(b.v.z) * 0.3; }
      if (b.x.z > B.z1) { b.x.z = B.z1; b.v.z = -Math.abs(b.v.z) * 0.3; }
      if (b.x.x < B.x0) { b.x.x = B.x0; b.v.x = Math.abs(b.v.x) * 0.3; }
      if (b.x.x > B.x1) { b.x.x = B.x1; b.v.x = -Math.abs(b.v.x) * 0.3; }
    }
    // block–block: keep their centres ≥ 5 cm apart (soft exchange along the line of centres)
    const [a, c] = this.bodies;
    const d = _r.subVectors(c.x, a.x);
    const dist = d.length();
    if (dist < 0.05 && dist > 1e-6) {
      d.divideScalar(dist);
      const push = (0.05 - dist) * 0.5;
      a.x.addScaledVector(d, -push); c.x.addScaledVector(d, push);
      const rel = _vp.subVectors(c.v, a.v).dot(d);
      if (rel < 0) { a.v.addScaledVector(d, rel * 0.6); c.v.addScaledVector(d, -rel * 0.6); }
    }
  }

  /** flat-face normal (local −y) in world space, y component */
  normalY(b: Body) { return _r.set(0, -1, 0).applyQuaternion(b.q).y; }

  update(dt: number) {
    if (this.state !== 'flying') return;
    const h = STEP;
    // real time on normal devices; a long frame (tab switch, software GL) is capped so one frame never stalls
    const n = Math.max(1, Math.min(MAX_STEPS, Math.ceil(Math.min(dt, 0.25) / h)));
    let allStill = true;
    for (let i = 0; i < n; i++) {
      this.step(h);
      allStill = true;
      for (const b of this.bodies) {
        // at rest = it has stopped going anywhere: sampled every 0.1 s, moved < 2 mm and turned < 2° (velocity
        // thresholds alone never trip for a block leaning on its dome, whose contact solver keeps micro-jittering)
        b.probeT += h;
        if (b.probeT >= PROBE) {
          b.probeT = 0;
          const moved = b.x.distanceTo(b.probeX), turned = b.q.angleTo(b.probeQ);
          b.still = b.contact || b.x.y - this.floorY < 0.05 ? (moved < 0.002 && turned < 0.035 ? b.still + PROBE : 0) : 0;
          b.probeX.copy(b.x); b.probeQ.copy(b.q);
        }
        if (b.still < STILL_T) allStill = false;
      }
      if (allStill) break;
    }
    this.simT += n * h;
    for (const b of this.bodies) { b.mesh.position.copy(b.x); b.mesh.quaternion.copy(b.q); }
    // (the wall-clock limit only applies once the pair has come down, so a very slow device never ends a throw mid-air)
    const overdue = this.simT > SIM_LIMIT || (performance.now() - this.t0 > REAL_LIMIT && this.simT > 1.2);
    if (allStill || overdue) this.finish(!allStill);
  }

  /** End the current toss now (e.g. the panel was closed mid-air): no verdict, blocks back on the plate. */
  abort() { if (this.state === 'flying') this.reset(); }

  /** Lay a block down on whichever face (flat or dome) is closer to its current tilt, resting exactly on the floor. */
  private settleFlat(b: Body) {
    const up = this.normalY(b) >= 0;
    const fwd = _tmp.set(1, 0, 0).applyQuaternion(b.q).setY(0);
    const yaw = fwd.lengthSq() > 1e-6 ? Math.atan2(-fwd.z, fwd.x) : 0;
    b.q.setFromEuler(_e.set(up ? Math.PI : 0, yaw, 0));
    const floorY = this.floorY;
    // lowest contact sample decides the resting height
    let lo = Infinity;
    for (const s of this.samples) lo = Math.min(lo, _r.copy(s).applyQuaternion(b.q).y);
    b.x.y = floorY - lo;
    b.v.set(0, 0, 0); b.w.set(0, 0, 0);
    b.mesh.position.copy(b.x); b.mesh.quaternion.copy(b.q);
  }

  private finish(forced: boolean) {
    // the final pose decides: a block that is still rocking / on its edge / leaning tips onto its nearer face.
    // Blocks already lying flat keep their pose (only nudged to sit exactly on the floor).
    for (const b of this.bodies) {
      if (forced || Math.abs(this.normalY(b)) < 0.9) this.settleFlat(b);
      else this.dropToFloor(b);
    }
    const ny = this.bodies.map(b => this.normalY(b)) as [number, number];
    const faces = ny.map(y => (y > 0 ? 'flat' : 'round')) as [Face, Face];
    const flats = faces.filter(f => f === 'flat').length;
    const verdict: Verdict = flats === 1 ? 'sheng' : flats === 2 ? 'xiao' : 'yin';
    this.state = 'result';
    const p = this.bodies.map(b => [b.x.x, b.x.y, b.x.z].map(v => +v.toFixed(4))) as TossResult['pos'];
    this.last = { id: this.tossId, verdict, faces, ms: Math.round(performance.now() - this.t0), forced, normalsY: ny, pos: p };
    this.onResult?.(this.last);
  }

  /** keep the settled orientation, but rest the lowest point exactly on the floor (no sinking, no hovering) */
  private dropToFloor(b: Body) {
    let lo = Infinity;
    for (const s of this.samples) lo = Math.min(lo, _r.copy(s).applyQuaternion(b.q).y);
    b.x.y = this.floorY - lo;
    b.v.set(0, 0, 0); b.w.set(0, 0, 0);
    b.mesh.position.copy(b.x); b.mesh.quaternion.copy(b.q);
  }

  /** world-space lowest point of a block (verification) */
  bottomY(i: number) {
    const b = this.bodies[i];
    let lo = Infinity;
    for (const s of this.samples) lo = Math.min(lo, _r.copy(s).applyQuaternion(b.q).y);
    return b.x.y + lo;
  }

  /** centre of the two blocks (for framing the landing) */
  centre(out = new THREE.Vector3()) { return out.addVectors(this.bodies[0].x, this.bodies[1].x).multiplyScalar(0.5); }
}
