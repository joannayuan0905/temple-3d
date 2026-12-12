import * as THREE from 'three';
import { patchIntroMat } from '../materials';
import { canvasTex } from '../pbr';
import { lathe } from './craft';

// 大竹籤筒 for 求籤: a turned wooden stand, a bamboo tube (Ø 25 cm, two lacquer hoops) holding sixty 籤枝 with red tips.
// shake(): the tube tips toward the worshipper and rattles; one stick works its way up and stays standing proud of the
// others. reset() drops it back. Footprint / crest label: hallA.ts ③.

export const FORTUNE_TUBE = { x: 6.28, z: -11.1 };

export interface FortuneTube {
  group: THREE.Group;
  /** world-space point at the tube mouth (for the camera to look at) */
  mouthWorld(): THREE.Vector3;
  shake(seconds?: number): Promise<void>;
  reset(): void;
  update(dt: number, reduced: boolean): void;
  readonly shaking: boolean;
}

function bambooTex() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 256;
  const x = c.getContext('2d')!;
  const g = x.createLinearGradient(0, 0, 128, 0);
  g.addColorStop(0, '#b8955a'); g.addColorStop(0.5, '#c9a66a'); g.addColorStop(1, '#b28e55');
  x.fillStyle = g; x.fillRect(0, 0, 128, 256);
  let s = 77; const r = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  for (let i = 0; i < 70; i++) { x.fillStyle = `rgba(${r() > 0.5 ? '90,60,30' : '230,200,150'},${0.04 + r() * 0.08})`; x.fillRect(r() * 128, 0, 1 + r() * 2, 256); }
  // handled patina: darker band around the middle where hands hold it
  const h = x.createLinearGradient(0, 0, 0, 256);
  h.addColorStop(0.35, 'rgba(70,40,20,0)'); h.addColorStop(0.55, 'rgba(70,40,20,0.22)'); h.addColorStop(0.75, 'rgba(70,40,20,0)');
  x.fillStyle = h; x.fillRect(0, 0, 128, 256);
  return canvasTex(c, true, true, 4);
}

export function buildFortuneTube(content: THREE.Group, hY: number, mobile: boolean): FortuneTube {
  const floor = hY + 0.04;
  const { x, z } = FORTUNE_TUBE;
  const wood = patchIntroMat(new THREE.MeshStandardMaterial({ color: '#4a2a1c', roughness: 0.55 }));
  const gilt = patchIntroMat(new THREE.MeshStandardMaterial({ color: '#b08a4a', metalness: 0.8, roughness: 0.42 }));
  const bamboo = patchIntroMat(new THREE.MeshStandardMaterial({ map: bambooTex(), roughness: 0.55 }));
  const hoop = patchIntroMat(new THREE.MeshStandardMaterial({ color: '#7d2219', roughness: 0.4 }));
  const stickMat = patchIntroMat(new THREE.MeshStandardMaterial({ color: '#cfae76', roughness: 0.62 }));
  const tipMat = patchIntroMat(new THREE.MeshStandardMaterial({ color: '#9a2a1c', roughness: 0.5 }));

  const group = new THREE.Group();
  group.name = 'fortuneTube';
  content.add(group);
  const mk = (g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D = group) => {
    const mesh = new THREE.Mesh(g, m); mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh;
  };
  // turned stand
  mk(lathe([[0, 0], [0.25, 0], [0.25, 0.04], [0.21, 0.07], [0.19, 0.38], [0.22, 0.42], [0.23, 0.46], [0, 0.46]], 28, x, floor, z), wood);
  mk(new THREE.TorusGeometry(0.225, 0.01, 6, 28).rotateX(Math.PI / 2).translate(x, floor + 0.43, z), gilt);

  // tube pivots on the stand top
  const pivot = new THREE.Group();
  pivot.position.set(x, floor + 0.46, z);
  group.add(pivot);
  const H = 0.44, Rr = 0.125;
  mk(lathe([[0, 0], [Rr, 0], [Rr * 1.02, 0.01], [Rr, 0.02], [Rr * 0.98, H - 0.01], [Rr, H], [Rr * 0.9, H], [Rr * 0.88, H - 0.02], [Rr * 0.88, 0.03], [0, 0.03]], mobile ? 20 : 32, 0, 0, 0), bamboo, pivot);
  for (const y of [0.07, H - 0.08]) mk(new THREE.TorusGeometry(Rr * 1.005, 0.01, 5, 28).rotateX(Math.PI / 2).translate(0, y, 0), hoop, pivot);

  // sticks (merged) + their red tips (merged): 60 籤枝 fanning slightly
  let seed = 41;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const sticks: THREE.BufferGeometry[] = [], tips: THREE.BufferGeometry[] = [];
  const L = 0.6;
  const n = mobile ? 40 : 60;
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 0.095;
    const rx = (rnd() - 0.5) * 0.18 + Math.sin(a) * r * 0.9, rz = (rnd() - 0.5) * 0.18 - Math.cos(a) * r * 0.9;
    const y = 0.04 + rnd() * 0.05;
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, rnd() * 3, rz)).setPosition(Math.cos(a) * r, y, Math.sin(a) * r);
    sticks.push(new THREE.BoxGeometry(0.013, L - 0.06, 0.004).translate(0, (L - 0.06) / 2, 0).applyMatrix4(m));
    tips.push(new THREE.BoxGeometry(0.0135, 0.06, 0.0045).translate(0, L - 0.03, 0).applyMatrix4(m));
  }
  const merge = (list: THREE.BufferGeometry[]) => {
    const pos: number[] = [], nor: number[] = [];
    for (const g of list) { const ng = g.toNonIndexed(); pos.push(...(ng.attributes.position.array as Float32Array)); nor.push(...(ng.attributes.normal.array as Float32Array)); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    return g;
  };
  const bundle = new THREE.Group();
  pivot.add(bundle);
  mk(merge(sticks), stickMat, bundle);
  mk(merge(tips), tipMat, bundle);
  // the stick that will come out
  const chosen = new THREE.Group();
  chosen.position.set(0.02, 0.06, -0.01);
  pivot.add(chosen);
  mk(new THREE.BoxGeometry(0.014, L - 0.06, 0.0045).translate(0, (L - 0.06) / 2, 0), stickMat, chosen);
  mk(new THREE.BoxGeometry(0.0145, 0.06, 0.005).translate(0, L - 0.03, 0), tipMat, chosen);

  let t = -1, dur = 1.6, done: (() => void) | null = null, rise = 0, riseGoal = 0;
  const mouthWorld = () => pivot.localToWorld(new THREE.Vector3(0, H + 0.08, 0));
  const tube: FortuneTube = {
    group,
    mouthWorld,
    get shaking() { return t >= 0; },
    shake(seconds = 1.6) {
      dur = seconds; t = 0; rise = 0; riseGoal = 0;
      return new Promise<void>(res => { done = res; });
    },
    reset() {
      t = -1; riseGoal = 0;
      if (done) { const d = done; done = null; d(); }
    },
    update(dt: number, reduced: boolean) {
      if (t >= 0) {
        t += dt;
        const u = Math.min(1, t / dur);
        const env = Math.sin(Math.PI * Math.min(1, u * 1.15));          // in and out
        const amp = reduced ? 0.25 : 1;
        // tip toward the worshipper (−x, the hall's centre) and rattle
        pivot.rotation.z = (0.38 * env + Math.sin(t * 26) * 0.07 * env * amp);
        pivot.rotation.x = Math.sin(t * 19 + 1) * 0.04 * env * amp;
        bundle.position.y = Math.abs(Math.sin(t * 26)) * 0.012 * env * amp;
        riseGoal = THREE.MathUtils.smoothstep(u, 0.45, 0.95) * 0.17;
        if (u >= 1) { t = -1; pivot.rotation.set(0, 0, 0); bundle.position.y = 0; if (done) { const d = done; done = null; d(); } }
      }
      rise = THREE.MathUtils.lerp(rise, riseGoal, 1 - Math.exp(-dt * 10));
      chosen.position.y = 0.06 + rise + (t >= 0 ? bundle.position.y : 0);
    },
  };
  return tube;
}
