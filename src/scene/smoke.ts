import * as THREE from 'three';

// Thin incense smoke: soft sprites rising from each incense bundle, twisting into curls that
// widen and fade as they climb. Several strands share one draw call.
export function createSmoke(origins: THREE.Vector3[], count: number) {
  const n = Math.max(1, Math.min(6, origins.length));
  const g = new THREE.BufferGeometry();
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    seeds[i * 4] = Math.random(); seeds[i * 4 + 1] = Math.random(); seeds[i * 4 + 2] = Math.random();
    seeds[i * 4 + 3] = i % n;
  }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
  const ov = Array.from({ length: 6 }, (_, i) => (origins[i % origins.length] ?? new THREE.Vector3()).clone());
  const uniforms = {
    uTime: { value: 0 }, uAmount: { value: 0 }, uColor: { value: new THREE.Color('#bbb') },
    uOrigins: { value: ov }, uScale: { value: 1 }, uSpeed: { value: 1 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: /* glsl */`
      attribute vec4 aSeed; uniform float uTime, uScale, uSpeed; uniform vec3 uOrigins[6];
      varying float vA;
      void main(){
        int oi = int(aSeed.w + 0.5);
        vec3 o = uOrigins[0];
        for (int k = 1; k < 6; k++) if (k == oi) o = uOrigins[k];
        float life = fract(uTime * 0.05 * uSpeed + aSeed.x);
        float y = life * 2.8;
        float ph = aSeed.w * 1.7;
        // laminar near the tip, then a slow helical curl that loosens with height
        float curl = smoothstep(0.25, 1.4, y);
        float ang = y * 3.2 + uTime * 0.35 + ph;
        float rad = 0.02 + curl * (0.07 + 0.05 * sin(uTime * 0.21 + ph));
        vec3 p = o + vec3(cos(ang) * rad, y, sin(ang) * rad * 0.7);
        p.x += sin(y * 0.9 + uTime * 0.12 + ph) * 0.18 * curl * curl + life * life * 0.35;
        p.xz += (aSeed.yz - 0.5) * 0.025 * (0.3 + curl);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float size = mix(0.035, 0.7, pow(life, 1.1));
        gl_PointSize = size * uScale / -mv.z;
        vA = smoothstep(0.0, 0.05, life) * pow(1.0 - life, 1.8) * mix(1.4, 0.8, life);
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor; uniform float uAmount; varying float vA;
      void main(){
        vec2 c = gl_PointCoord - 0.5;
        float r = length(c);
        float a = exp(-r * r * 16.0) * vA * uAmount * 0.17;
        if (a < 0.002) discard;
        gl_FragColor = vec4(uColor, a);
      }`,
  });
  const points = new THREE.Points(g, mat);
  points.frustumCulled = false;
  points.renderOrder = 5;
  return { points, uniforms };
}
