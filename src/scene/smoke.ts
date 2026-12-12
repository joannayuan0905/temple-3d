import * as THREE from 'three';

// Thin incense smoke: a few dozen soft sprites rising slowly with gentle curl drift.
export function createSmoke(origin: THREE.Vector3, count: number) {
  const g = new THREE.BufferGeometry();
  const seeds = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) { seeds[i * 3] = Math.random(); seeds[i * 3 + 1] = Math.random(); seeds[i * 3 + 2] = Math.random(); }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));
  const uniforms = {
    uTime: { value: 0 }, uAmount: { value: 0 }, uColor: { value: new THREE.Color('#bbb') },
    uOrigin: { value: origin.clone() }, uScale: { value: 1 }, uSpeed: { value: 1 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: /* glsl */`
      attribute vec3 aSeed; uniform float uTime, uScale, uSpeed; uniform vec3 uOrigin;
      varying float vA; varying float vSeed;
      void main(){
        float life = fract(uTime * 0.045 * uSpeed + aSeed.x);
        float y = life * 3.6;
        float sw = sin(y * 1.7 + aSeed.y * 6.28 + uTime * 0.25) * 0.12 * life + sin(y * 0.6 + uTime * 0.13) * 0.25 * life * life;
        vec3 p = uOrigin + vec3(sw + life * life * 0.5, y, cos(y * 1.3 + aSeed.z * 6.28) * 0.08 * life);
        p.x += (aSeed.y - 0.5) * 0.06; p.z += (aSeed.z - 0.5) * 0.06;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float size = mix(0.12, 1.1, pow(life, 0.8));
        gl_PointSize = size * uScale / -mv.z;
        vA = smoothstep(0.0, 0.12, life) * pow(1.0 - life, 1.6);
        vSeed = aSeed.x;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor; uniform float uAmount; varying float vA; varying float vSeed;
      void main(){
        vec2 c = gl_PointCoord - 0.5;
        float r = length(c);
        float a = exp(-r * r * 14.0) * vA * uAmount * 0.16;
        if (a < 0.002) discard;
        gl_FragColor = vec4(uColor, a);
      }`,
  });
  const points = new THREE.Points(g, mat);
  points.frustumCulled = false;
  points.renderOrder = 5;
  return { points, uniforms };
}
