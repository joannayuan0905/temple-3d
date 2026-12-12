import * as THREE from 'three';

// Single full-screen pass: cinematic DoF (16-tap Vogel disk), dual-scale Scharr ink contours
// (intro only, masked to low-chroma clay), ACES filmic tone mapping blend, warmth, vignette, grain.
export function createPost(renderer: THREE.WebGLRenderer, mobile: boolean) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const depthTexture = new THREE.DepthTexture(size.x, size.y);
  depthTexture.type = THREE.UnsignedIntType;
  const rt = new THREE.WebGLRenderTarget(size.x, size.y, {
    type: THREE.HalfFloatType,
    samples: mobile ? 0 : 4,
    depthTexture,
  });
  const uniforms = {
    tColor: { value: rt.texture }, tDepth: { value: depthTexture },
    uRes: { value: size.clone() },
    uNear: { value: 0.1 }, uFar: { value: 1000 },
    uFocus: { value: 20 }, uAperture: { value: 0 },
    uInk: { value: 0 }, uExposure: { value: 1 }, uToneMix: { value: 1 },
    uWarmth: { value: 0 }, uVignette: { value: 0.3 }, uTime: { value: 0 },
    uDof: { value: mobile ? 0 : 1 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, depthTest: false, depthWrite: false, toneMapped: false,
    vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */`
      uniform sampler2D tColor, tDepth; uniform vec2 uRes; uniform float uNear, uFar, uFocus, uAperture, uInk, uExposure, uToneMix, uWarmth, uVignette, uTime, uDof;
      varying vec2 vUv;
      float linDepth(vec2 uv){ float z = texture2D(tDepth, uv).x; float ndc = z * 2.0 - 1.0; return (2.0 * uNear * uFar) / (uFar + uNear - ndc * (uFar - uNear)); }
      vec3 RRTAndODTFit(vec3 v){ vec3 a = v * (v + 0.0245786) - 0.000090537; vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
      vec3 aces(vec3 color){
        const mat3 ACESInputMat = mat3(vec3(0.59719,0.07600,0.02840), vec3(0.35458,0.90834,0.13383), vec3(0.04823,0.01566,0.83777));
        const mat3 ACESOutputMat = mat3(vec3(1.60475,-0.10208,-0.00327), vec3(-0.53108,1.10813,-0.07276), vec3(-0.07367,-0.00605,1.07602));
        color *= uExposure / 0.6;
        color = ACESInputMat * color; color = RRTAndODTFit(color); color = ACESOutputMat * color;
        return clamp(color, 0.0, 1.0);
      }
      float luma(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
      float h12(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){
        vec2 px = 1.0 / uRes;
        vec3 col = texture2D(tColor, vUv).rgb;
        float d = linDepth(vUv);
        if (uDof > 0.5 && uAperture > 0.01) {
          float coc = clamp(abs(d - uFocus) / max(d, 0.1) * uAperture * 14.0, 0.0, 9.0);
          if (coc > 0.6) {
            vec3 acc = col; float wsum = 1.0;
            const float GOLDEN = 2.39996323;
            for (int i = 1; i < 16; i++) {
              float fi = float(i);
              float r = sqrt(fi / 16.0) * coc;
              float th = fi * GOLDEN;
              vec2 o = vec2(cos(th), sin(th)) * r * px;
              vec3 s = texture2D(tColor, vUv + o).rgb;
              float sd = linDepth(vUv + o);
              float scoc = clamp(abs(sd - uFocus) / max(sd, 0.1) * uAperture * 14.0, 0.0, 9.0);
              float bgGuard = (sd < d - 0.5) ? smoothstep(0.0, 1.0, scoc / max(r, 0.001)) : 1.0;
              float w = bgGuard * (1.0 + smoothstep(1.2, 3.0, luma(s)) * 0.6);
              acc += s * w; wsum += w;
            }
            col = acc / wsum;
          }
        }
        if (uInk > 0.001) {
          // dual-scale isotropic Scharr on luminance, masked to low-chroma clay pixels
          float e = 0.0;
          for (int k = 0; k < 2; k++) {
            float sc = k == 0 ? 0.85 : 0.45;
            vec2 o = px * sc * 1.5;
            float tl = luma(texture2D(tColor, vUv + vec2(-o.x, o.y)).rgb), t = luma(texture2D(tColor, vUv + vec2(0.0, o.y)).rgb), tr = luma(texture2D(tColor, vUv + o).rgb);
            float l = luma(texture2D(tColor, vUv + vec2(-o.x, 0.0)).rgb), r = luma(texture2D(tColor, vUv + vec2(o.x, 0.0)).rgb);
            float bl = luma(texture2D(tColor, vUv - o).rgb), b = luma(texture2D(tColor, vUv - vec2(0.0, o.y)).rgb), br = luma(texture2D(tColor, vUv + vec2(o.x, -o.y)).rgb);
            float gx = 3.0 * (tr + br - tl - bl) + 10.0 * (r - l);
            float gy = 3.0 * (tl + tr - bl - br) + 10.0 * (t - b);
            e += length(vec2(gx, gy)) / 16.0;
          }
          float mx = max(col.r, max(col.g, col.b)), mn = min(col.r, min(col.g, col.b));
          float chroma = (mx - mn) / max(mx, 1e-3);
          float mask = 1.0 - smoothstep(0.10, 0.16, chroma);
          float ink = smoothstep(0.06, 0.22, e) * mask * uInk;
          col = mix(col, vec3(0.13, 0.118, 0.10), ink * 0.7);
        }
        vec3 tm = aces(col);
        vec3 raw = clamp(col, 0.0, 1.0);
        col = mix(raw, tm, uToneMix);
        col.r *= 1.0 + uWarmth; col.b *= 1.0 - uWarmth;
        vec2 q = vUv - 0.5;
        col *= 1.0 - uVignette * smoothstep(0.25, 0.85, dot(q, q) * 2.2);
        vec4 outC = vec4(col, 1.0);
        outC = linearToOutputTexel(outC);
        outC.rgb += (h12(vUv * uRes + fract(uTime) * 100.0) - 0.5) / 255.0 * 1.5;
        gl_FragColor = outC;
      }`,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  const pScene = new THREE.Scene();
  pScene.add(quad);
  const pCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const stats = { calls: 0, tris: 0 };
  return {
    rt, uniforms, stats,
    setSize(w: number, h: number) {
      rt.setSize(w, h);
      uniforms.uRes.value.set(w, h);
    },
    render(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
      uniforms.uNear.value = camera.near; uniforms.uFar.value = camera.far;
      renderer.setRenderTarget(rt);
      renderer.render(scene, camera);
      stats.calls = renderer.info.render.calls; stats.tris = renderer.info.render.triangles;
      renderer.setRenderTarget(null);
      renderer.render(pScene, pCam);
    },
  };
}
