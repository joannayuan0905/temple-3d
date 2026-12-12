import * as THREE from 'three';

// Incense smoke: a few thin plumes rising from the stick clusters, each a column of small, very faint round
// sprites that drift up slowly, sway, widen a little and vanish with height. NormalBlending and no depth
// write (never additive: additive turns into glowing fog). All motion is in the vertex shader.
// Presets: 天公爐 outdoors = a few natural wisps; 正殿 主爐 indoors = ~half as opaque, finer, slower (still air).
export interface SmokeOpts {
  size: number;      // max sprite size (m)
  opacity: number;   // per-sprite opacity at birth (fades to 55 % by the end of its life)
  rise: number;      // m/s (± 30 %)
  spread: number;    // column widening coefficient (outdoors breeze 0.07, indoors 0.03)
  life: number;      // seconds (first value; +40 % random)
  sway: number;      // lateral sway amplitude near the top (m)
}
export const SMOKE_OUTDOOR: SmokeOpts = { size: 0.11, opacity: 0.075, rise: 0.10, spread: 0.07, life: 9, sway: 0.012 };
export const SMOKE_INDOOR: SmokeOpts = { size: 0.06, opacity: 0.06, rise: 0.085, spread: 0.03, life: 7, sway: 0.008 };

export function createSmoke(origins: THREE.Vector3[], count: number, o: SmokeOpts = SMOKE_OUTDOOR) {
  const f = (n: number) => n.toFixed(4);
  const plumes = Math.max(1, Math.min(5, origins.length));
  const g = new THREE.BufferGeometry();
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    seeds[i * 4] = Math.random(); seeds[i * 4 + 1] = Math.random(); seeds[i * 4 + 2] = Math.random();
    seeds[i * 4 + 3] = i % plumes;
  }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
  const ov = Array.from({ length: 5 }, (_, i) => (origins[i % origins.length] ?? new THREE.Vector3()).clone());
  const uniforms = {
    uTime: { value: 0 }, uAmount: { value: 0 }, uColor: { value: new THREE.Color('#cfc6bc') },
    uOrigins: { value: ov }, uScale: { value: 1 }, uSpeed: { value: 1 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.NormalBlending,
    vertexShader: /* glsl */`
      attribute vec4 aSeed; uniform float uTime, uScale, uSpeed; uniform vec3 uOrigins[5];
      varying float vA;
      void main(){
        int oi = int(aSeed.w + 0.5);
        vec3 o = uOrigins[0];
        for (int k = 1; k < 5; k++) if (k == oi) o = uOrigins[k];
        float lifeT = ${f(o.life)} * (1.0 + aSeed.y * 0.4);
        float t = uTime * uSpeed;
        float life = fract(t / lifeT + aSeed.x);
        float rise = ${f(o.rise)} * (0.85 + aSeed.z * 0.3);       // m/s
        float y = life * lifeT * rise;
        float ph = aSeed.w * 2.3;
        // laminar just above the tip, then a soft sway that grows with height; the column widens
        float spread = 0.008 + ${f(o.spread)} * y * y;
        vec2 jitter = (vec2(fract(aSeed.x * 91.7), fract(aSeed.y * 57.3)) - 0.5) * spread;
        float sway = sin(t * 0.9 + ph + y * 2.2) * ${f(o.sway)} * (1.0 + y * 3.0);
        vec3 p = o + vec3(jitter.x + sway, y, jitter.y + cos(t * 0.7 + ph + y * 1.7) * ${f(o.sway * 0.6)} * (1.0 + y * 2.0));
        p += vec3(0.03, 0.0, 0.01) * y * y * ${f(o.spread / 0.07)};  // gentle breeze drift
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float size = mix(${f(o.size * 0.18)}, ${f(o.size)}, pow(life, 0.9));
        gl_PointSize = size * uScale / -mv.z;
        float op = mix(${f(o.opacity)}, ${f(o.opacity * 0.55)}, life);
        vA = smoothstep(0.0, 0.06, life) * (1.0 - smoothstep(0.55, 1.0, life)) * op;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor; uniform float uAmount; varying float vA;
      void main(){
        vec2 c = gl_PointCoord - 0.5;
        float r2 = dot(c, c) * 4.0;
        float a = (1.0 - smoothstep(0.0, 1.0, r2)) * vA * uAmount;
        if (a < 0.003) discard;
        gl_FragColor = vec4(uColor, a);
        #include <colorspace_fragment>
      }`,
  });
  const points = new THREE.Points(g, mat);
  points.frustumCulled = false;
  points.renderOrder = 5;
  return { points, uniforms };
}
