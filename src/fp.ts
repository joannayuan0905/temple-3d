import * as THREE from 'three';
import { L } from './layout';
import { BAMBOO_CLUMPS } from './scene/floorplan';

// First-person free mode: real human scale (eye 1.50 m, capsule radius 0.28 m), walking 1.4 m/s
// (Shift 2.4 m/s) with 0.18 s acceleration, step-up ≤ 0.25 m onto steps/platforms, circle-vs-AABB
// collision with sliding against walls, columns, altar, censer, planters and furniture.
// Desktop: WASD/arrows + drag-to-look. Mobile: virtual joystick (left) + drag-to-look (anywhere else).

export interface Pose { pos: THREE.Vector3; target: THREE.Vector3; fov: number }
export interface Box { x0: number; x1: number; z0: number; z1: number }

const clamp = THREE.MathUtils.clamp;
export const EYE = 1.5; // eye height of a 160 cm visitor
const RADIUS = 0.28;
const STEP_UP = 0.25;
const MAX_DROP = 0.5;
const WALK = 1.4, RUN = 2.4, ACCEL_T = 0.18;
const TURN = 1.8; // rad/s keyboard view turn (←/→)

/** Floor height of the walkable surfaces (platforms, steps as ramps, corridor platforms, terrace, hall floor). */
export function groundY(x: number, z: number) {
  const TR = L.terrace, TS = L.terraceSteps, G = L.gate, S = L.steps, C = L.corridor, H = L.hall;
  const ax = Math.abs(x);
  if (z <= H.front && z >= H.back && ax <= H.x1) return TR.h + 0.04;
  if (z <= TR.z1 && z >= TR.z0 && ax <= TR.x1) return TR.h;
  if (z > TS.z0 && z <= TS.z1 && ax <= TS.x1) return TR.h * (1 - (z - TS.z0) / (TS.z1 - TS.z0));
  if (z >= G.z0 && z <= G.z1 && ax <= G.x1 + 0.4) return G.platformH;
  if (z >= C.z0 && z <= C.z1 && ax >= 7.8 && ax <= C.outer + 0.3) return C.floorH;
  if (z >= C.z0 && z < G.z0 && ax >= 7.44 && ax < 7.8) return C.floorH / 2;
  if (z > G.z1 && z <= S.z1 && ax <= S.x1) return G.platformH * (1 - (z - G.z1) / (S.z1 - G.z1));
  if (z < G.z0 && z >= G.z0 - 0.9 && ax <= S.x1) return G.platformH * (1 - (G.z0 - z) / 0.9);
  return 0;
}

export function buildColliders(extra: Box[]): Box[] {
  const b: Box[] = [];
  const H = L.hall, G = L.gate, C = L.corridor, TR = L.terrace;
  const sym = (x0: number, x1: number, z0: number, z1: number) => { b.push({ x0, x1, z0, z1 }, { x0: -x1, x1: -x0, z0, z1 }); };
  const post = (x: number, z: number, r: number) => b.push({ x0: x - r, x1: x + r, z0: z - r, z1: z + r });
  // 正殿 shell: side & back walls, front lattice wall with the central doorway open
  sym(H.x1 - 0.36, H.x1 + 0.1, H.back - 0.1, H.front + 0.1);
  b.push({ x0: H.x0, x1: H.x1, z0: H.back - 0.2, z1: H.back + 0.38 });
  sym(1.2, H.x1, H.front - 0.12, H.front + 0.12);
  for (const x of H.cols) post(x, H.verandah, 0.3);
  for (const x of [-4.2, 4.2]) for (const z of [-9.8, -12.2]) post(x, z, 0.3);
  // terrace balustrades either side of the steps (terrace sides: blocked by the drop rule)
  sym(3.3, 8.0, TR.z1 - 0.38, TR.z1 - 0.12);
  // corridors: outer walls, north end walls, columns, corner pilasters
  sym(C.outer - 0.34, C.outer + 0.1, C.z0 - 0.05, C.z1 + 0.05);
  sym(G.x1, C.outer, C.z1 - 0.34, C.z1 + 0.05);
  for (const z of C.cols) { post(C.inner, z, 0.24); post(-C.inner, z, 0.24); }
  post(C.inner, C.z1 - 0.36, 0.2); post(-C.inner, C.z1 - 0.36, 0.2);
  // compound walls
  sym(C.outer - 0.42, C.outer + 0.1, -15.95, C.z0 + 0.05);
  b.push({ x0: -11.2, x1: 11.2, z0: -16.0, z1: -15.45 });
  // 三川門: front wall segments between the three openings, side walls, open door leaves, columns
  sym(G.centerHalf, G.sideOpen[0], G.wallZ - 0.2, G.wallZ + 0.2);
  sym(G.sideOpen[1], G.x1, G.wallZ - 0.2, G.wallZ + 0.2);
  sym(7.68, 8.02, G.backCols, G.frontCols);
  sym(G.centerHalf - 0.16, G.centerHalf + 0.02, G.wallZ - 1.65, G.wallZ - 0.05);
  for (const x of [-7.6, -5.4, -2.1, 2.1, 5.4, 7.6]) { post(x, G.frontCols, 0.28); post(x, G.backCols, 0.28); }
  // censer pedestal, planters, the two courtyard bamboo clumps
  post(L.burner.x, L.burner.z, 0.7); // scaled 天公爐 pedestal (octagon r ≈ 0.53 m) + 0.17 m buffer so the bowl never fills the screen
  post(L.tree.x, L.tree.z, 1.0);
  for (const [x, z] of BAMBOO_CLUMPS.slice(0, 2)) post(x, z, 0.92);
  for (const [x, z] of L.pots) post(x, z, 0.36);
  b.push(...extra);
  return b;
}

const easeInOut = (u: number) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
const pose = (x: number, z: number, tx: number, ty: number, tz: number, fov = 64): Pose =>
  ({ pos: new THREE.Vector3(x, groundY(x, z) + EYE, z), target: new THREE.Vector3(tx, ty, tz), fov });

/** Quick-jump points (all authored clear of colliders; 側廊 sits between the corridor columns, away from the bamboo). */
export const JUMPS: { name: string; pose: () => Pose }[] = [
  { name: '三川門', pose: () => pose(0, 16.6, 0, 2.6, 8) },
  { name: '廟埕', pose: () => pose(-3.6, 7.0, 1.4, 2.0, -3) },
  { name: '天公爐', pose: () => pose(1.5, 4.9, 0, 1.15, 2.6) },
  { name: '側廊', pose: () => pose(9.7, 5.0, 9.7, 2.0, -3) },
  { name: '正殿', pose: () => pose(0, -7.95, 0, 2.4, -12.5) }, // just inside the door, clear of the 跪凳
];

export type Zone = '三川門' | '廟埕' | '天公爐' | '側廊' | '正殿' | '神桌' | '';
export function zoneAt(x: number, z: number): Zone {
  const ax = Math.abs(x), G = L.gate, H = L.hall;
  if (z <= H.front && z >= H.back && ax <= H.x1) return z < -9.0 && ax < 2.6 ? '神桌' : '正殿';
  if (z < L.court.z0) return '正殿';
  if (ax >= 7.8 && z <= L.corridor.z1 && z >= L.corridor.z0 && !(z > G.z0 && ax < G.x1)) return '側廊';
  if (z >= G.z0 - 0.9) return '三川門';
  if (Math.hypot(x - L.burner.x, z - L.burner.z) < 3.0) return '天公爐';
  return '廟埕';
}

export class FirstPerson {
  state: 'off' | 'entering' | 'on' | 'leaving' = 'off';
  readonly pos = new THREE.Vector3();
  yaw = 0; pitch = 0; fov = 64;
  readonly vel = new THREE.Vector2();
  /** joystick input, x = strafe right, y = forward, length ≤ 1 */
  readonly stick = new THREE.Vector2();
  private eyeY = EYE;
  private bob = 0;
  private tw: { from: Pose; to: Pose | (() => Pose); t0: number; dur: number; done?: () => void } | null = null;
  private keys = new Set<string>();
  private boxes: Box[];
  private looking = new Map<number, { x: number; y: number }>();
  private lookGoal: { yaw: number; pitch: number } | null = null;
  readonly lookTarget = new THREE.Vector3();
  reduced = false;
  /** world point the view should glide toward (e.g. the thrown 筊), cleared by any look input */
  onTap: ((cx: number, cy: number) => void) | null = null;

  constructor(private dom: HTMLElement, private camera: THREE.PerspectiveCamera, extraColliders: Box[]) {
    this.boxes = buildColliders(extraColliders);
    this.bind();
  }

  get active() { return this.state !== 'off'; }
  get speed() { return this.vel.length(); }

  // ---------------- collision ----------------
  /** push a circle at (x, z) out of every box; returns the corrected position */
  private resolve(p: THREE.Vector2) {
    for (let it = 0; it < 3; it++) {
      let hit = false;
      for (const b of this.boxes) {
        const cx = clamp(p.x, b.x0, b.x1), cz = clamp(p.y, b.z0, b.z1);
        const dx = p.x - cx, dz = p.y - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= RADIUS * RADIUS) continue;
        hit = true;
        if (d2 > 1e-10) { const d = Math.sqrt(d2), k = (RADIUS - d) / d; p.x += dx * k; p.y += dz * k; }
        else {
          // centre inside the box: leave through the nearest face
          const opts = [[p.x - b.x0 + RADIUS, -1, 0], [b.x1 - p.x + RADIUS, 1, 0], [p.y - b.z0 + RADIUS, 0, -1], [b.z1 - p.y + RADIUS, 0, 1]];
          opts.sort((a, c) => a[0] - c[0]);
          p.x += opts[0][1] * opts[0][0]; p.y += opts[0][2] * opts[0][0];
        }
      }
      if (!hit) break;
    }
    p.x = clamp(p.x, -13.8, 13.8); p.y = clamp(p.y, -15.3, 22);
    return p;
  }
  blocked(x: number, z: number) {
    for (const b of this.boxes) {
      const cx = clamp(x, b.x0, b.x1), cz = clamp(z, b.z0, b.z1);
      if ((x - cx) ** 2 + (z - cz) ** 2 < RADIUS * RADIUS - 1e-6) return true;
    }
    return false;
  }
  private stepOK(g0: number, x: number, z: number) {
    const g1 = groundY(x, z);
    return g1 - g0 <= STEP_UP && g0 - g1 <= MAX_DROP;
  }
  /** Move by (dx, dz) in ≤ 0.15 m sub-steps so a long frame (low fps) can never tunnel through a thin wall. */
  private move(dx: number, dz: number) {
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.15));
    for (let i = 0; i < n; i++) this.moveStep(dx / n, dz / n);
  }
  private moveStep(dx: number, dz: number) {
    const g0 = groundY(this.pos.x, this.pos.z);
    const tryP = (mx: number, mz: number) => {
      const p = this.resolve(new THREE.Vector2(this.pos.x + mx, this.pos.z + mz));
      if (!this.stepOK(g0, p.x, p.y)) return false;
      this.pos.x = p.x; this.pos.z = p.y;
      return true;
    };
    if (tryP(dx, dz)) return;
    if (!tryP(dx, 0)) this.vel.x *= 0.5;
    if (!tryP(0, dz)) this.vel.y *= 0.5;
  }
  /** Nudge a pose out of any collider. */
  private settle() {
    const p = this.resolve(new THREE.Vector2(this.pos.x, this.pos.z));
    this.pos.x = p.x; this.pos.z = p.y;
  }

  // ---------------- transitions ----------------
  private currentPose(): Pose { return { pos: this.camera.position.clone(), target: this.lookTarget.clone(), fov: this.camera.fov }; }
  private tween(from: Pose, to: Pose | (() => Pose), done?: () => void) {
    const tp = typeof to === 'function' ? to() : to;
    const d = from.pos.distanceTo(tp.pos) + from.target.distanceTo(tp.target) * 0.3;
    this.tw = { from, to, t0: performance.now(), dur: this.reduced ? 0.01 : clamp(0.9 + d * 0.04, 1.0, 2.2), done };
  }
  enter(from: Pose, to: Pose) {
    this.state = 'entering';
    this.keys.clear(); this.vel.set(0, 0); this.stick.set(0, 0);
    this.lookTarget.copy(from.target);
    this.tween(from, to, () => { this.state = 'on'; });
  }
  leave(to: () => Pose, done: () => void) {
    this.state = 'leaving';
    this.keys.clear(); this.vel.set(0, 0); this.stick.set(0, 0);
    this.tween(this.currentPose(), to, () => { this.state = 'off'; done(); });
  }
  jump(to: Pose) {
    if (this.state !== 'on') return;
    this.state = 'entering';
    this.vel.set(0, 0);
    this.tween(this.currentPose(), to, () => { this.state = 'on'; });
  }
  /** Instant placement (tests / debug): y is ignored, the eye sits 1.50 m above the floor. */
  teleport(x: number, z: number, yaw: number, pitch = 0) {
    this.tw = null;
    this.state = 'on';
    this.pos.set(x, 0, z);
    this.settle();
    this.yaw = yaw; this.pitch = pitch;
    this.eyeY = groundY(this.pos.x, this.pos.z) + EYE;
    this.vel.set(0, 0);
    this.lookGoal = null;
  }
  /** Smoothly turn the view toward a world point (e.g. the landing 筊). */
  lookAtPoint(p: THREE.Vector3) {
    const dx = p.x - this.pos.x, dz = p.z - this.pos.z;
    const yaw = Math.atan2(dx, -dz);
    const pitch = Math.atan2(p.y - this.eyeY, Math.hypot(dx, dz));
    let dy = yaw - this.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.lookGoal = { yaw: this.yaw + dy, pitch: clamp(pitch, -1.2, 1.2) };
  }
  private adopt(p: Pose) {
    this.pos.copy(p.pos);
    this.settle();
    this.eyeY = groundY(this.pos.x, this.pos.z) + EYE;
    const d = p.target.clone().sub(p.pos);
    this.yaw = Math.atan2(d.x, -d.z);
    this.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
    this.fov = p.fov;
  }
  forward(out = new THREE.Vector3()) { return out.set(Math.sin(this.yaw), 0, -Math.cos(this.yaw)); }
  eye(out = new THREE.Vector3()) { return out.set(this.pos.x, this.eyeY, this.pos.z); }

  // ---------------- input ----------------
  private bind() {
    const el = this.dom;
    el.addEventListener('pointerdown', e => {
      if (this.state !== 'on') return;
      try { el.setPointerCapture(e.pointerId); } catch { /* capture unsupported: drag still tracked while over canvas */ }
      this.looking.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.downAt = { x: e.clientX, y: e.clientY, t: performance.now() };
    });
    el.addEventListener('pointermove', e => {
      const p = this.looking.get(e.pointerId);
      if (!p || this.state !== 'on') return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      const k = THREE.MathUtils.degToRad(e.pointerType === 'touch' ? 0.25 : 0.2) * (this.fov / 64);
      this.yaw += dx * k;
      this.pitch = clamp(this.pitch - dy * k, -1.3, 1.3);
      this.lookGoal = null;
    });
    const end = (e: PointerEvent) => {
      const had = this.looking.delete(e.pointerId);
      if (!had || this.state !== 'on' || !this.downAt) return;
      if (Math.hypot(e.clientX - this.downAt.x, e.clientY - this.downAt.y) < 7 && performance.now() - this.downAt.t < 450) this.onTap?.(e.clientX, e.clientY);
      this.downAt = null;
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', e => this.looking.delete(e.pointerId));
    addEventListener('keydown', e => {
      if (this.state !== 'on') return;
      const k = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'shift', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
        this.keys.add(k); e.preventDefault();
      }
    });
    addEventListener('keyup', e => this.keys.delete(e.key.toLowerCase()));
    addEventListener('blur', () => { this.keys.clear(); this.stick.set(0, 0); });
  }
  private downAt: { x: number; y: number; t: number } | null = null;

  // ---------------- per-frame ----------------
  update(dt: number) {
    const cam = this.camera;
    if (this.tw) {
      const tw = this.tw;
      const t = Math.min(1, (performance.now() - tw.t0) / 1000 / tw.dur);
      const e = easeInOut(t);
      const to = typeof tw.to === 'function' ? tw.to() : tw.to;
      cam.position.lerpVectors(tw.from.pos, to.pos, e);
      cam.position.y += Math.sin(e * Math.PI) * Math.min(2.0, tw.from.pos.distanceTo(to.pos) * 0.1);
      this.lookTarget.lerpVectors(tw.from.target, to.target, e);
      cam.up.set(0, 1, 0);
      cam.lookAt(this.lookTarget);
      const f = THREE.MathUtils.lerp(tw.from.fov, to.fov, e);
      if (Math.abs(cam.fov - f) > 1e-3) { cam.fov = f; cam.updateProjectionMatrix(); }
      if (t >= 1) {
        this.tw = null;
        if (this.state === 'entering') this.adopt(to);
        tw.done?.();
      }
      return;
    }
    if (this.state !== 'on') return;
    const k = this.keys;
    let fwd = (k.has('w') || k.has('arrowup') ? 1 : 0) - (k.has('s') || k.has('arrowdown') ? 1 : 0);
    let str = (k.has('d') ? 1 : 0) - (k.has('a') ? 1 : 0); // A/D strafe; ←/→ turn the view
    const turn = (k.has('arrowright') ? 1 : 0) - (k.has('arrowleft') ? 1 : 0);
    if (turn !== 0) { this.yaw += turn * TURN * dt; this.lookGoal = null; }
    let mag = Math.hypot(fwd, str);
    if (mag > 0) { fwd /= mag; str /= mag; mag = 1; }
    else if (this.stick.lengthSq() > 0.0025) { fwd = this.stick.y; str = this.stick.x; mag = Math.min(1, this.stick.length()); const n = Math.hypot(fwd, str); fwd = fwd / n * mag; str = str / n * mag; }
    const top = k.has('shift') ? RUN : WALK;
    const sx = Math.sin(this.yaw), sz = -Math.cos(this.yaw);
    const goalX = (sx * fwd - sz * str) * top, goalZ = (sz * fwd + sx * str) * top;
    const a = 1 - Math.exp(-dt / (ACCEL_T / 3)); // ~95 % of target speed after ACCEL_T
    this.vel.x += (goalX - this.vel.x) * a;
    this.vel.y += (goalZ - this.vel.y) * a;
    if (this.vel.lengthSq() > 1e-6) this.move(this.vel.x * dt, this.vel.y * dt);
    else this.vel.set(0, 0);
    if (this.lookGoal) {
      const lk = 1 - Math.exp(-dt * 4);
      this.yaw += (this.lookGoal.yaw - this.yaw) * lk;
      this.pitch += (this.lookGoal.pitch - this.pitch) * lk;
      if (Math.abs(this.lookGoal.yaw - this.yaw) + Math.abs(this.lookGoal.pitch - this.pitch) < 0.002) this.lookGoal = null;
    }

    const g = groundY(this.pos.x, this.pos.z) + EYE;
    this.eyeY = THREE.MathUtils.lerp(this.eyeY, g, 1 - Math.exp(-dt * 12));
    const spd = this.vel.length();
    let bobY = 0, bobX = 0;
    if (!this.reduced && spd > 0.05) {
      this.bob += dt * 1.8 * Math.PI * 2 * (spd / WALK);
      const w = Math.min(1, spd / WALK);
      bobY = Math.sin(this.bob) * 0.012 * w; bobX = Math.sin(this.bob * 0.5) * 0.006 * w;
    }
    cam.position.set(this.pos.x + Math.cos(this.yaw) * bobX, this.eyeY + bobY, this.pos.z + Math.sin(this.yaw) * bobX);
    const cp = Math.cos(this.pitch);
    this.lookTarget.set(cam.position.x + Math.sin(this.yaw) * cp * 5, cam.position.y + Math.sin(this.pitch) * 5, cam.position.z - Math.cos(this.yaw) * cp * 5);
    cam.up.set(0, 1, 0);
    cam.lookAt(this.lookTarget);
    if (Math.abs(cam.fov - this.fov) > 1e-3) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
  }
}
