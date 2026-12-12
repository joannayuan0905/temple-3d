import * as THREE from 'three';

// scroll-3d-scene-tour: authored chapter shots + blended Catmull-Rom / hermite sampling
export interface Keyframe { name: string; pos: THREE.Vector3; target: THREE.Vector3; fov: number; aperture: number; focus: number; wide?: boolean }

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export const SCROLL_KEYFRAMES: Keyframe[] = [
  // 01 · 三川門 — wide establishing view of the dusk eaves (40mm)
  { name: 'hero', pos: V(21.0, 9.6, 39.0), target: V(-0.8, 3.0, -2.5), fov: 34, aperture: 0.0, focus: 45, wide: true },
  // 02 · 廟埕 — just inside the gate, lantern rows & bamboo shadow (35mm)
  { name: 'court', pos: V(-4.2, 1.7, 7.5), target: V(4.8, 2.4, -2.8), fov: 48, aperture: 0.3, focus: 9 },
  // 03 · 天公爐 — low, close to the censer, hall soft behind (55mm)
  { name: 'burner', pos: V(2.1, 1.45, 6.4), target: V(-0.25, 1.55, 1.2), fov: 38, aperture: 0.6, focus: 4.3 },
  // 04 · 正殿 — through the lattice doors into the hall (40mm)
  { name: 'hall', pos: V(0.0, 2.45, -5.25), target: V(0.0, 2.6, -13.2), fov: 44, aperture: 0.4, focus: 7.4 },
  // 05 · 神桌 — close on the altar: candles, censer, flowers, fruit, tea; room to toss 筊 in front
  { name: 'altar', pos: V(0.85, 2.4, -8.5), target: V(0.0, 1.95, -11.4), fov: 42, aperture: 0.35, focus: 3.0 },
];

const posCurve = new THREE.CatmullRomCurve3(SCROLL_KEYFRAMES.map(k => k.pos), false, 'centripetal', 0.45);
const tgtCurve = new THREE.CatmullRomCurve3(SCROLL_KEYFRAMES.map(k => k.target), false, 'centripetal', 0.45);
const _a = new THREE.Vector3(), _b = new THREE.Vector3();

export interface CamSample { pos: THREE.Vector3; target: THREE.Vector3; fov: number; aperture: number; focus: number; wide?: number }

export function sampleScrollCamera(p: number, out: CamSample) {
  const cp = THREE.MathUtils.clamp(p, 0, 1);
  const segCount = SCROLL_KEYFRAMES.length - 1;
  const scaled = cp * segCount;
  const i0 = Math.min(segCount - 1, Math.floor(scaled));
  const i1 = Math.min(segCount, i0 + 1);
  const lt = scaled - i0;
  const smoothT = lt * lt * (3 - 2 * lt);
  const k0 = SCROLL_KEYFRAMES[i0], k1 = SCROLL_KEYFRAMES[i1];
  const curvePos = posCurve.getPoint(cp, _a);
  const linPos = new THREE.Vector3().lerpVectors(k0.pos, k1.pos, smoothT);
  const curveTgt = tgtCurve.getPoint(cp, _b);
  const linTgt = new THREE.Vector3().lerpVectors(k0.target, k1.target, smoothT);
  // the hall threshold must stay on-axis — damp the arc on that segment
  const arcScale = i0 === 2 || i0 === 3 ? 0.15 : 0.65;
  const arcWeight = Math.sin(lt * Math.PI) * arcScale;
  out.pos.lerpVectors(linPos, curvePos, arcWeight);
  out.target.lerpVectors(linTgt, curveTgt, arcWeight);
  out.fov = THREE.MathUtils.lerp(k0.fov, k1.fov, smoothT);
  out.aperture = THREE.MathUtils.lerp(k0.aperture, k1.aperture, smoothT);
  out.focus = THREE.MathUtils.lerp(k0.focus, k1.focus, smoothT);
  out.wide = THREE.MathUtils.lerp(k0.wide ? 1 : 0, k1.wide ? 1 : 0, smoothT);
  return out;
}

// ---- floorplan intro crane (getIntroCamera) ----
export const INTRO_DRAW = 1.25;
export const INTRO_END = 7.2;

export function planHeight(aspect: number) {
  const tanHalf = Math.tan(THREE.MathUtils.degToRad(18));
  return Math.max(40 / (2 * tanHalf), 27 / (2 * tanHalf * aspect));
}

export function getIntroCamera(t: number, aspect: number, hero: CamSample, out: CamSample, up: THREE.Vector3) {
  const h = planHeight(aspect);
  // wide screens: shift the sheet right so the brush title owns the left margin
  const planX = aspect > 1.2 ? -6.0 : 0;
  // portrait: push the sheet down so the title owns the top of the screen
  const planZ = aspect < 0.8 ? -1.0 - h * 0.65 * 0.27 : -1.0;
  const x = THREE.MathUtils.clamp((t - INTRO_DRAW) / (INTRO_END - INTRO_DRAW), 0, 1);
  // faster early descent so the folding reads from an oblique angle, gentle landing on the hero shot
  const s = 1 - Math.pow(1 - x, 2.4);
  const s2 = s * s * (3 - 2 * s) * 0.6 + s * 0.4;
  const pts = [V(planX, h, planZ), V(2, h * 0.62, 12), V(13, 20, 32), hero.pos.clone()];
  const tgs = [V(planX, 0, planZ), V(0, 0, -1.5), V(0, 2.2, -2.0), hero.target.clone()];
  const pc = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const tc = new THREE.CatmullRomCurve3(tgs, false, 'centripetal');
  pc.getPoint(s2, out.pos);
  tc.getPoint(s2, out.target);
  out.fov = THREE.MathUtils.lerp(36, hero.fov, s2);
  out.aperture = hero.aperture * s2;
  out.focus = THREE.MathUtils.lerp(h, hero.focus, s2);
  const ub = THREE.MathUtils.smoothstep(s2, 0.0, 0.35);
  up.set(0, 0, -1).lerp(new THREE.Vector3(0, 1, 0), ub).normalize();
  return out;
}
