import * as THREE from 'three';
import { L } from './layout';
import { BAMBOO_CLUMPS } from './scene/floorplan';

// Free exploration: eye-level walking (WASD / arrows), drag-to-look (full 360° yaw), click/tap the
// ground to stroll there, wheel / pinch to zoom the lens. Simple XZ collision against wall & column
// footprints plus a step-height rule, so the camera never passes through architecture.

export interface Pose { pos: THREE.Vector3; target: THREE.Vector3; fov: number }
interface Box { x0: number; x1: number; z0: number; z1: number }

const clamp = THREE.MathUtils.clamp;
const EYE = 1.6;
const RADIUS = 0.28;

/** Floor height of the walkable surfaces (platforms, steps as ramps, corridor floors, terrace). */
export function groundY(x: number, z: number) {
  const TR = L.terrace, TS = L.terraceSteps, G = L.gate, S = L.steps, C = L.corridor;
  const ax = Math.abs(x);
  if (z <= TR.z1 && z >= TR.z0 && ax <= TR.x1) return TR.h;
  if (z > TS.z0 && z <= TS.z1 && ax <= TS.x1) return TR.h * (1 - (z - TS.z0) / (TS.z1 - TS.z0));
  if (z >= G.z0 && z <= G.z1 && ax <= G.x1 + 0.4) return G.platformH;
  if (z > G.z1 && z <= S.z1 && ax <= S.x1) return G.platformH * (1 - (z - G.z1) / (S.z1 - G.z1));
  if (z < G.z0 && z >= G.z0 - 0.9 && ax <= S.x1) return G.platformH * (1 - (G.z0 - z) / 0.9);
  if (z >= C.z0 && z <= C.z1 && ax >= C.inner - 0.3 && ax <= C.outer) return 0.22;
  return 0;
}

function buildColliders(extra: Box[]): Box[] {
  const b: Box[] = [];
  const H = L.hall, G = L.gate, C = L.corridor, TR = L.terrace;
  const sym = (x0: number, x1: number, z0: number, z1: number) => { b.push({ x0, x1, z0, z1 }, { x0: -x1, x1: -x0, z0, z1 }); };
  const post = (x: number, z: number, r: number) => b.push({ x0: x - r, x1: x + r, z0: z - r, z1: z + r });
  // hall shell: side & back walls, front wall with the central doorway open
  sym(H.x1 - 0.4, H.x1 + 0.1, H.back - 0.1, H.front + 0.1);
  b.push({ x0: H.x0, x1: H.x1, z0: H.back - 0.2, z1: H.back + 0.38 });
  sym(1.2, H.x1, H.front - 0.15, H.front + 0.15);
  for (const x of H.cols) post(x, H.verandah, 0.3);
  for (const x of [-4.2, 4.2]) for (const z of [-9.8, -12.2]) post(x, z, 0.3);
  // terrace balustrades either side of the steps; terrace sides are handled by the step-height rule
  sym(3.3, 8.5, TR.z1 - 0.38, TR.z1 - 0.12);
  // corridors: outer walls, rear compound walls, columns
  sym(C.outer - 0.36, C.outer + 0.2, C.z0 - 0.1, C.z1 + 0.05);
  sym(C.outer - 0.42, C.outer + 0.2, -15.5, C.z0 + 0.2);
  b.push({ x0: -11.4, x1: 11.4, z0: -16.0, z1: -15.45 });
  for (const s of [-1, 1]) for (let z = C.z1 - 0.6; z >= C.z0 + 0.2; z -= C.colStep) post(s * C.inner, z, 0.24);
  // gate hall: front wall segments between the three openings, columns
  sym(G.centerHalf, G.sideOpen[0], G.wallZ - 0.22, G.wallZ + 0.22);
  sym(G.sideOpen[1], G.x1, G.wallZ - 0.22, G.wallZ + 0.22);
  for (const x of [-7.6, -5.4, -2.1, 2.1, 5.4, 7.6]) { post(x, G.frontCols, 0.3); post(x, G.backCols, 0.3); }
  // censer pedestal, planters, bamboo clumps
  post(L.burner.x, L.burner.z, 1.08);
  post(L.tree.x, L.tree.z, 1.0);
  for (const [x, z] of BAMBOO_CLUMPS.slice(0, 2)) post(x, z, 0.92);
  b.push(...extra);
  return b;
}

const easeInOut = (u: number) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);

export const JUMPS: { name: string; pose: () => Pose }[] = [
  { name: '山門', pose: () => ({ pos: new THREE.Vector3(0, EYE, 18.5), target: new THREE.Vector3(0, 3.0, 10), fov: 50 }) },
  { name: '廟埕中庭', pose: () => ({ pos: new THREE.Vector3(-3.6, EYE, 7.4), target: new THREE.Vector3(1.4, 2.3, -3), fov: 52 }) },
  { name: '天公爐', pose: () => ({ pos: new THREE.Vector3(1.7, EYE, 5.5), target: new THREE.Vector3(0, 1.75, 2.6), fov: 46 }) },
  { name: '廊道燈籠', pose: () => ({ pos: new THREE.Vector3(7.5, EYE + 0.22, 7.6), target: new THREE.Vector3(8.0, 2.75, -2), fov: 52 }) },
  { name: '正殿神龕', pose: () => ({ pos: new THREE.Vector3(0, EYE + L.terrace.h, -8.7), target: new THREE.Vector3(0, 2.85, -13.2), fov: 46 }) },
];

export class Explorer {
  state: 'off' | 'entering' | 'on' | 'leaving' = 'off';
  readonly pos = new THREE.Vector3();
  yaw = 0; pitch = 0; fov = 50; fovGoal = 50;
  private eyeY = EYE;
  private tw: { from: Pose; to: Pose | (() => Pose); t: number; t0: number; dur: number; done?: () => void } | null = null;
  private keys = new Set<string>();
  private walkTo: THREE.Vector3 | null = null;
  private stuck = 0;
  private boxes: Box[];
  private pointers = new Map<number, { x: number; y: number; sx: number; sy: number; t: number }>();
  private pinch0 = 0; private pinchFov = 50;
  private readonly marker: THREE.Mesh;
  private markerT = 1;
  readonly lookTarget = new THREE.Vector3();
  private readonly ray = new THREE.Vector3();

  constructor(private dom: HTMLElement, private camera: THREE.PerspectiveCamera, scene: THREE.Scene, extraColliders: Box[]) {
    this.boxes = buildColliders(extraColliders);
    this.marker = new THREE.Mesh(
      new THREE.RingGeometry(0.16, 0.2, 40).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#f3ece0', transparent: true, opacity: 0, depthWrite: false, fog: false }),
    );
    this.marker.renderOrder = 6;
    this.marker.visible = false;
    scene.add(this.marker);
    this.bind();
  }

  get active() { return this.state !== 'off'; }

  // ---------------- collision ----------------
  private blocked(x: number, z: number) {
    if (x < -14 || x > 14 || z < -15.4 || z > 24) return true;
    for (const b of this.boxes) if (x > b.x0 - RADIUS && x < b.x1 + RADIUS && z > b.z0 - RADIUS && z < b.z1 + RADIUS) return true;
    return false;
  }
  private tryMove(dx: number, dz: number) {
    const g0 = groundY(this.pos.x, this.pos.z);
    let moved = false;
    const nx = this.pos.x + dx;
    if (!this.blocked(nx, this.pos.z) && Math.abs(groundY(nx, this.pos.z) - g0) < 0.4) { this.pos.x = nx; moved = true; }
    const nz = this.pos.z + dz;
    if (!this.blocked(this.pos.x, nz) && Math.abs(groundY(this.pos.x, nz) - g0) < 0.4) { this.pos.z = nz; moved = true; }
    return moved;
  }
  /** Nudge a pose out of any collider (jump targets are authored clear, but stay safe). */
  private settle() {
    if (!this.blocked(this.pos.x, this.pos.z)) return;
    for (let r = 0.2; r < 3; r += 0.2) for (let a = 0; a < 6.28; a += 0.5) {
      const x = this.pos.x + Math.cos(a) * r, z = this.pos.z + Math.sin(a) * r;
      if (!this.blocked(x, z)) { this.pos.x = x; this.pos.z = z; return; }
    }
  }

  // ---------------- transitions ----------------
  private currentPose(): Pose {
    return { pos: this.camera.position.clone(), target: this.lookTarget.clone(), fov: this.camera.fov };
  }
  private tween(from: Pose, to: Pose | (() => Pose), done?: () => void) {
    const tp = typeof to === 'function' ? to() : to;
    const d = from.pos.distanceTo(tp.pos) + from.target.distanceTo(tp.target) * 0.3;
    this.tw = { from, to, t: 0, t0: performance.now(), dur: clamp(0.9 + d * 0.05, 1.0, 2.4), done };
  }
  enter(from: Pose, to: Pose) {
    this.state = 'entering';
    this.walkTo = null; this.keys.clear();
    this.lookTarget.copy(from.target);
    this.tween(from, to, () => { this.state = 'on'; });
  }
  leave(to: () => Pose, done: () => void) {
    this.state = 'leaving';
    this.walkTo = null; this.keys.clear(); this.marker.visible = false;
    this.tween(this.currentPose(), to, () => { this.state = 'off'; done(); });
  }
  jump(to: Pose) {
    if (this.state !== 'on') return;
    this.walkTo = null;
    this.state = 'entering';
    this.tween(this.currentPose(), to, () => { this.state = 'on'; });
  }
  private adopt(p: Pose) {
    this.pos.copy(p.pos);
    this.settle();
    this.eyeY = p.pos.y;
    const d = p.target.clone().sub(p.pos);
    this.yaw = Math.atan2(d.x, -d.z);
    this.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
    this.fov = this.fovGoal = p.fov;
  }

  // ---------------- input ----------------
  private bind() {
    const el = this.dom;
    el.addEventListener('pointerdown', e => {
      if (this.state !== 'on') return;
      el.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now() });
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        this.pinch0 = Math.hypot(a.x - b.x, a.y - b.y); this.pinchFov = this.fovGoal;
      }
    });
    el.addEventListener('pointermove', e => {
      const p = this.pointers.get(e.pointerId);
      if (!p || this.state !== 'on') return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (this.pointers.size >= 2) {
        const [a, b] = [...this.pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (this.pinch0 > 0) this.fovGoal = clamp(this.pinchFov * this.pinch0 / d, 26, 78);
        return;
      }
      const k = (this.fov / 50) * (e.pointerType === 'touch' ? 0.0062 : 0.0042);
      this.yaw += dx * k;
      this.pitch = clamp(this.pitch - dy * k, -1.25, 1.25);
    });
    const end = (e: PointerEvent) => {
      const p = this.pointers.get(e.pointerId);
      this.pointers.delete(e.pointerId);
      if (!p || this.state !== 'on' || this.pointers.size > 0) return;
      const moved = Math.hypot(e.clientX - p.sx, e.clientY - p.sy);
      if (moved < 7 && performance.now() - p.t < 450) this.clickWalk(e.clientX, e.clientY);
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', e => this.pointers.delete(e.pointerId));
    el.addEventListener('wheel', e => {
      if (this.state === 'off') return;
      e.preventDefault();
      this.fovGoal = clamp(this.fovGoal + e.deltaY * 0.025, 26, 78);
    }, { passive: false });
    addEventListener('keydown', e => {
      if (this.state !== 'on') return;
      const k = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'q', 'e', 'shift', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
        this.keys.add(k); this.walkTo = null; e.preventDefault();
      }
    });
    addEventListener('keyup', e => this.keys.delete(e.key.toLowerCase()));
    addEventListener('blur', () => this.keys.clear());
  }

  private clickWalk(cx: number, cy: number) {
    const rect = this.dom.getBoundingClientRect();
    const ndc = new THREE.Vector2(((cx - rect.left) / rect.width) * 2 - 1, -((cy - rect.top) / rect.height) * 2 + 1);
    this.ray.set(ndc.x, ndc.y, 0.5).unproject(this.camera).sub(this.camera.position).normalize();
    if (this.ray.y > -0.02) return; // sky / walls straight ahead
    const o = this.camera.position;
    const p = new THREE.Vector3();
    for (let t = 0.3; t < 45; t += 0.06) {
      p.copy(o).addScaledVector(this.ray, t);
      if (p.y <= groundY(p.x, p.z) + 0.02) {
        this.walkTo = new THREE.Vector3(p.x, 0, p.z);
        this.stuck = 0;
        this.marker.position.set(p.x, groundY(p.x, p.z) + 0.02, p.z);
        this.marker.visible = true; this.markerT = 0;
        return;
      }
    }
  }

  // ---------------- per-frame ----------------
  update(dt: number) {
    const cam = this.camera;
    if (this.tw) {
      const tw = this.tw;
      tw.t = Math.min(1, (performance.now() - tw.t0) / 1000 / tw.dur); // wall-clock: same duration on slow devices
      const e = easeInOut(tw.t);
      const to = typeof tw.to === 'function' ? tw.to() : tw.to;
      cam.position.lerpVectors(tw.from.pos, to.pos, e);
      // a gentle lift mid-way so long moves read as a glide, not a slide through geometry
      cam.position.y += Math.sin(e * Math.PI) * Math.min(2.5, tw.from.pos.distanceTo(to.pos) * 0.12);
      this.lookTarget.lerpVectors(tw.from.target, to.target, e);
      cam.up.set(0, 1, 0);
      cam.lookAt(this.lookTarget);
      const f = THREE.MathUtils.lerp(tw.from.fov, to.fov, e);
      if (Math.abs(cam.fov - f) > 1e-3) { cam.fov = f; cam.updateProjectionMatrix(); }
      if (tw.t >= 1) {
        this.tw = null;
        if (this.state === 'entering') this.adopt(to);
        tw.done?.();
      }
      return;
    }
    if (this.state !== 'on') return;
    // keyboard walking (camera-relative), arrows walk too; Q/E turn
    const fwd = (this.keys.has('w') || this.keys.has('arrowup') ? 1 : 0) - (this.keys.has('s') || this.keys.has('arrowdown') ? 1 : 0);
    const str = (this.keys.has('d') || this.keys.has('arrowright') ? 1 : 0) - (this.keys.has('a') || this.keys.has('arrowleft') ? 1 : 0);
    const turn = (this.keys.has('e') ? 1 : 0) - (this.keys.has('q') ? 1 : 0);
    this.yaw += turn * dt * 1.4;
    const speed = (this.keys.has('shift') ? 3.6 : 2.0) * dt;
    const sx = Math.sin(this.yaw), sz = -Math.cos(this.yaw);
    if (fwd || str) {
      const n = Math.hypot(fwd, str);
      this.tryMove((sx * fwd - sz * str) / n * speed, (sz * fwd + sx * str) / n * speed);
    } else if (this.walkTo) {
      const dx = this.walkTo.x - this.pos.x, dz = this.walkTo.z - this.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.08) this.walkTo = null;
      else {
        const v = Math.min(d, 2.2 * dt * Math.min(1, d * 1.5 + 0.35));
        if (!this.tryMove(dx / d * v, dz / d * v)) { if (++this.stuck > 8) this.walkTo = null; } else this.stuck = 0;
        // ease the view toward the walking direction, without forcing it
        let dy = Math.atan2(dx, -dz) - this.yaw;
        dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        if (d > 0.6) this.yaw += dy * Math.min(1, dt * 1.6);
      }
    }
    this.markerT = Math.min(1, this.markerT + dt * 0.9);
    (this.marker.material as THREE.MeshBasicMaterial).opacity = 0.55 * (1 - this.markerT);
    this.marker.scale.setScalar(1 + this.markerT * 0.6);
    if (this.markerT >= 1) this.marker.visible = false;

    const g = groundY(this.pos.x, this.pos.z) + EYE;
    this.eyeY = THREE.MathUtils.lerp(this.eyeY, g, 1 - Math.exp(-dt * 9));
    this.fov = THREE.MathUtils.lerp(this.fov, this.fovGoal, 1 - Math.exp(-dt * 10));
    cam.position.set(this.pos.x, this.eyeY, this.pos.z);
    const cp = Math.cos(this.pitch);
    this.lookTarget.set(this.pos.x + Math.sin(this.yaw) * cp * 5, this.eyeY + Math.sin(this.pitch) * 5, this.pos.z - Math.cos(this.yaw) * cp * 5);
    cam.up.set(0, 1, 0);
    cam.lookAt(this.lookTarget);
    if (Math.abs(cam.fov - this.fov) > 1e-3) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
  }
}
