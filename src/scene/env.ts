import * as THREE from 'three';

// Sky dome, distant hills, lights and continuous mood blending (mood-and-dof-transitions)

export interface Mood {
  skyTop: THREE.Color; skyHorizon: THREE.Color; skyBottom: THREE.Color;
  sunGlow: number;
  fog: THREE.Color; fogDensity: number;
  sunColor: THREE.Color; sunIntensity: number; sunElev: number; sunAzim: number;
  hemiSky: THREE.Color; hemiGround: THREE.Color; hemiIntensity: number;
  lantern: number;        // emissive intensity of lanterns
  lanternLight: number;   // point light intensity
  interior: number;       // interior candle light
  doorGlow: number;       // lattice paper glow
  exposure: number;
  toneMix: number;        // 0 = exact paper colors, 1 = full ACES filmic
  warmth: number; vignette: number;
  smoke: THREE.Color;
  hills: THREE.Color;
  env: number;            // image-based reflection strength (metals, lacquer sheen)
}

const c = (h: string) => new THREE.Color(h);

export const MOODS: Record<string, Mood> = {
  paper: {
    skyTop: c('#ebe4d6'), skyHorizon: c('#ebe4d6'), skyBottom: c('#ebe4d6'), sunGlow: 0,
    fog: c('#ebe4d6'), fogDensity: 0.0025,
    sunColor: c('#fff4e4'), sunIntensity: 1.55, sunElev: 0.95, sunAzim: 2.5,
    hemiSky: c('#f4efe6'), hemiGround: c('#d8cfc0'), hemiIntensity: 1.25,
    lantern: 0, lanternLight: 0, interior: 0, doorGlow: 0,
    exposure: 1.0, toneMix: 0, warmth: 0, vignette: 0.12,
    smoke: c('#d9d4cc'), hills: c('#ebe4d6'), env: 0.0,
  },
  dusk: {
    skyTop: c('#3e4a63'), skyHorizon: c('#d39a6a'), skyBottom: c('#5a4a44'), sunGlow: 0.5,
    fog: c('#b98a72'), fogDensity: 0.0085,
    sunColor: c('#ffb57a'), sunIntensity: 3.4, sunElev: 0.2, sunAzim: 2.72,
    hemiSky: c('#ffc99a'), hemiGround: c('#5a4232'), hemiIntensity: 1.45,
    lantern: 0.85, lanternLight: 3.0, interior: 7, doorGlow: 0.35,
    exposure: 1.15, toneMix: 1, warmth: 0.03, vignette: 0.28,
    smoke: c('#cfc6bc'), hills: c('#55494a'), env: 0.32,
  },
  bluehour: {
    skyTop: c('#1f2a44'), skyHorizon: c('#8a6f74'), skyBottom: c('#30303a'), sunGlow: 0.22,
    fog: c('#5e504a'), fogDensity: 0.011,
    sunColor: c('#e8987a'), sunIntensity: 1.3, sunElev: 0.08, sunAzim: 2.78,
    hemiSky: c('#d9b898'), hemiGround: c('#4a3a2e'), hemiIntensity: 1.35,
    lantern: 1.2, lanternLight: 4.5, interior: 10, doorGlow: 0.8,
    exposure: 1.25, toneMix: 1, warmth: 0.02, vignette: 0.32,
    smoke: c('#c4bab0'), hills: c('#33303a'), env: 0.2,
  },
  night: {
    skyTop: c('#111a30'), skyHorizon: c('#3c4560'), skyBottom: c('#1c1f2a'), sunGlow: 0.0,
    fog: c('#3a3436'), fogDensity: 0.011,
    sunColor: c('#a9b8de'), sunIntensity: 1.3, sunElev: 0.8, sunAzim: 2.4,
    hemiSky: c('#b8a49a'), hemiGround: c('#3e3228'), hemiIntensity: 1.6,
    lantern: 1.3, lanternLight: 5.5, interior: 11, doorGlow: 1.0,
    exposure: 1.4, toneMix: 1, warmth: 0.0, vignette: 0.36,
    smoke: c('#b4aaa2'), hills: c('#1e1e26'), env: 0.14,
  },
};

export function blendMood(a: Mood, b: Mood, u: number, out: Mood): Mood {
  const L = THREE.MathUtils.lerp;
  for (const k of Object.keys(a) as (keyof Mood)[]) {
    const va = a[k], vb = b[k];
    if (va instanceof THREE.Color) {
      if (!(out[k] instanceof THREE.Color)) (out as unknown as Record<string, unknown>)[k] = new THREE.Color();
      (out[k] as THREE.Color).copy(va).lerp(vb as THREE.Color, u);
    } else (out as unknown as Record<string, number>)[k] = L(va as number, vb as number, u);
  }
  return out;
}

export function cloneMood(m: Mood): Mood { return blendMood(m, m, 0, {} as Mood); }

export function createSky() {
  const uniforms = {
    uTop: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uBottom: { value: new THREE.Color() },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunColor: { value: new THREE.Color() }, uGlow: { value: 0 }, uTime: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: /* glsl */`varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */`
      uniform vec3 uTop, uHorizon, uBottom, uSunDir, uSunColor; uniform float uGlow, uTime;
      varying vec3 vDir;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      float fbm(vec2 p){ float s=0.0,a=0.5; for(int i=0;i<4;i++){ s+=a*n2(p); p*=2.1; a*=0.5;} return s; }
      void main(){
        vec3 d = normalize(vDir);
        float y = d.y;
        vec3 col = mix(uHorizon, uTop, smoothstep(0.0, 0.55, y));
        col = mix(col, uBottom, smoothstep(0.0, -0.12, y));
        float sd = max(dot(d, normalize(uSunDir)), 0.0);
        col += uSunColor * (pow(sd, 6.0) * 0.18 + pow(sd, 60.0) * 0.12) * uGlow * smoothstep(-0.05, 0.1, y);
        // thin, slow stratus bands — barely there
        vec2 cp = d.xz / max(0.08, y + 0.1);
        float cl = smoothstep(0.55, 0.85, fbm(cp * vec2(0.35, 1.2) + vec2(uTime * 0.004, 0.0)));
        col = mix(col, uHorizon * 1.05, cl * 0.18 * smoothstep(0.02, 0.25, y) * (1.0 - smoothstep(0.4, 0.8, y)));
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), mat);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}

export function createHills() {
  const group = new THREE.Group();
  const mats: THREE.MeshBasicMaterial[] = [];
  const layers = [
    { r: 210, h: 13, seed: 4.1, a0: -4.0, a1: 1.2 },
    { r: 290, h: 20, seed: 7.7, a0: -4.4, a1: 0.9 },
  ];
  for (const l of layers) {
    const seg = 160;
    const pos: number[] = [], idx: number[] = [];
    for (let i = 0; i <= seg; i++) {
      const a = l.a0 + (l.a1 - l.a0) * (i / seg);
      const n = Math.sin(a * 3.1 + l.seed) * 0.5 + Math.sin(a * 7.3 + l.seed * 2) * 0.25 + Math.sin(a * 17.0 + l.seed * 3) * 0.08 + 0.55;
      const x = Math.cos(a) * l.r, z = Math.sin(a) * l.r;
      pos.push(x, -2, z, x, Math.max(2, n * l.h), z);
      if (i < seg) { const b = i * 2; idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    const m = new THREE.MeshBasicMaterial({ color: '#333', side: THREE.DoubleSide, fog: true, transparent: true, opacity: 1 });
    mats.push(m);
    const mesh = new THREE.Mesh(g, m);
    group.add(mesh);
  }
  return { group, mats };
}

export function createLights(scene: THREE.Scene, mobile: boolean) {
  const sun = new THREE.DirectionalLight('#fff', 2);
  sun.castShadow = true;
  const sm = mobile ? 1024 : 2048;
  sun.shadow.mapSize.set(sm, sm);
  const cam = sun.shadow.camera;
  cam.left = -24; cam.right = 24; cam.top = 24; cam.bottom = -24; cam.near = 1; cam.far = 140;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 3;
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight('#fff', '#888', 1);
  scene.add(hemi);
  const point = (x: number, y: number, z: number, color: string, dist: number) => {
    const p = new THREE.PointLight(color, 0, dist, 2);
    p.position.set(x, y, z);
    scene.add(p);
    return p;
  };
  const corridor = [point(-7.6, 2.3, 1.2, '#ff9a5a', 11), point(7.6, 2.3, 1.2, '#ff9a5a', 11)];
  // Hall interior. None of these lights casts shadows, so each one is shaped so that its range / cone can't
  // reach any surface outside the hall that faces it: the ground behind the back wall (z < −14), the rear
  // compound wall, or the terrace beyond the side walls (|x| > 7.5).
  // · candle light on the altar: a wide SpotLight from in front of the tables, aimed at the shrine.
  //   Nearest outside point it could hit is the ground at (0, 0, −14): 6.2 m away > distance 5.0.
  const interior = new THREE.SpotLight('#ffb46a', 0, 5.0, 1.0, 1.0, 2);
  interior.position.set(0, 3.6, -8.9);
  interior.target.position.set(0, 1.7, -11.4);
  scene.add(interior, interior.target);
  /** the spot sits ~2.5× farther from the altar than the old point light did: scale the mood value */
  const interiorGain = 2.5;
  // · soft warm fill from the open doors so the altar front (table skirt) never falls to black.
  //   (0, 0, −14) is 6.0 m away > 5.6; the side terraces are > 7.5 m away.
  const hallFill = point(0, 1.55, -8.2, '#ffbf85', 5.6);
  const verandah = mobile ? null : point(0, 4.0, -5.2, '#ff9a5a', 9);
  const gate = mobile ? null : point(0, 3.4, 13.4, '#ff9a5a', 8);
  // warm overhead light on the censer: lifts the ash, sticks and the smoke plumes out of the dusk
  const burner = new THREE.SpotLight('#ffd9a0', 0, 9, 0.42, 0.75, 1.4);
  burner.position.set(0.6, 6.4, 3.6);
  burner.target.position.set(0, 1.6, 2.6);
  scene.add(burner, burner.target);
  // · 光明燈 wall spill (虎邊, west): a SpotLight just in front of the wall shining INTO the hall (+x).
  //   Everything behind the wall (x < −7.5) or behind the back wall lies outside its 57° cone.
  let lamps: THREE.SpotLight | null = null;
  if (!mobile) {
    lamps = new THREE.SpotLight('#ffb054', 0, 4.6, 1.0, 1.0, 2);
    lamps.position.set(-6.45, 2.2, -11.3);
    lamps.target.position.set(-3.0, 1.0, -10.6);
    scene.add(lamps, lamps.target);
  }
  return { sun, hemi, corridor, interior, interiorGain, hallFill, verandah, gate, burner, lamps };
}
