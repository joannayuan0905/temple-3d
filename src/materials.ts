import * as THREE from 'three';
import * as T from './textures';

// ---------------------------------------------------------------------------
// Shared intro uniforms (origami-clay-fold): one set drives every patched material.
// ---------------------------------------------------------------------------
export const introU = {
  uIntroPaper: { value: 1.0 },  // 1 = clay maquette, 0 = full materials
  uIntroWave: { value: -20.0 }, // world-space wavefront distance
  uTime: { value: 0 },
  uWind: { value: 1.0 },
};
export const WAVE_ORIGIN = new THREE.Vector3(-14, 0, 16);
export const WAVE_DIR = new THREE.Vector3(0.38, 0, -0.925).normalize();

const INTRO_KEY = '|clayIntroV2';

const commonGLSL = /* glsl */ `
uniform float uIntroPaper;
uniform float uIntroWave;
uniform float uTime;
varying vec3 vIntroPos;
float ihash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float inoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(ihash(i),ihash(i+vec2(1,0)),f.x), mix(ihash(i+vec2(0,1)),ihash(i+vec2(1,1)),f.x), f.y); }
float ifbm(vec2 p){ float s=0.0,a=0.5; for(int i=0;i<4;i++){ s+=a*inoise(p); p*=2.03; a*=0.5;} return s; }
float introWaveD(){
  vec3 o = vec3(${WAVE_ORIGIN.x.toFixed(2)}, 0.0, ${WAVE_ORIGIN.z.toFixed(2)});
  vec3 dir = vec3(${WAVE_DIR.x.toFixed(4)}, 0.0, ${WAVE_DIR.z.toFixed(4)});
  float d = dot(vIntroPos - o, dir);
  d += (ifbm(vIntroPos.xz * 0.35 + vIntroPos.y * 0.2) - 0.5) * 3.2;
  d += (inoise(vIntroPos.xz * 2.7) - 0.5) * 0.45;
  return d;
}
`;

export interface PatchOpts { ground?: boolean; clayTint?: THREE.Color; keepEmissive?: boolean }

/**
 * Patch a MeshStandardMaterial so it renders as lit architectural clay with fwidth() pen
 * cross-hatching while uIntroPaper is high, and converts to its real PBR self behind the wavefront.
 * Ground materials instead discard ahead of the wave so the ink plan beneath shows through.
 */
export function patchIntroMat<M extends THREE.MeshStandardMaterial>(mat: M, opts: PatchOpts = {}): M {
  const clay = opts.clayTint ?? new THREE.Color(0.915, 0.892, 0.842);
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r);
    sh.uniforms.uIntroPaper = introU.uIntroPaper;
    sh.uniforms.uIntroWave = introU.uIntroWave;
    sh.uniforms.uTime = introU.uTime;
    sh.uniforms.uClay = { value: clay };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vIntroPos;')
      .replace('#include <fog_vertex>', `#include <fog_vertex>
        vec4 ipw = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          ipw = instanceMatrix * ipw;
        #endif
        vIntroPos = (modelMatrix * ipw).xyz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${commonGLSL}\nuniform vec3 uClay;\nfloat introW; float matReveal; float wD;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        wD = introWaveD();
        matReveal = 1.0 - smoothstep(uIntroWave - 0.9, uIntroWave + 0.25, wD);
        introW = clamp(uIntroPaper * (1.0 - matReveal), 0.0, 1.0);
        ${opts.ground ? `
        if (introW > 0.5) discard;
        ` : ''}
        float hgrad = 0.94 + 0.06 * clamp(vIntroPos.y * 0.12, 0.0, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, uClay * hgrad, introW);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.88, introW);`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor *= (1.0 - introW);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance *= (1.0 - introW);`)
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        {
          // fwidth() analytic pen hatching in shaded clay zones
          float clayLuma = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
          vec2 sp = gl_FragCoord.xy;
          float s1 = (sp.x + sp.y) / 7.0; float s2 = (sp.x - sp.y) / 7.0;
          float l1 = abs(fract(s1) - 0.5) / fwidth(s1);
          float l2 = abs(fract(s2) - 0.5) / fwidth(s2);
          float h1 = 1.0 - smoothstep(0.0, 0.9, l1 - 0.35);
          float h2 = 1.0 - smoothstep(0.0, 0.9, l2 - 0.35);
          float hatch = h1 * smoothstep(0.62, 0.32, clayLuma) + h2 * smoothstep(0.40, 0.16, clayLuma);
          vec3 inkC = vec3(0.16, 0.145, 0.13);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, inkC, clamp(hatch, 0.0, 1.0) * 0.38 * introW);
          // sumi capillary bleed just ahead of the wave + faint warm hairline on it
          float actv = step(0.02, uIntroPaper) * step(uIntroWave, 60.0);
          float bleed = exp(-pow((wD - uIntroWave - 0.5) * 1.6, 2.0)) * actv * uIntroPaper;
          float hair = exp(-pow((wD - uIntroWave) * 7.0, 2.0)) * actv * uIntroPaper;
          gl_FragColor.rgb = mix(gl_FragColor.rgb, inkC, bleed * 0.45);
          gl_FragColor.rgb += vec3(0.55, 0.28, 0.14) * hair * 0.35;
        }`);
  };
  mat.customProgramCacheKey = () => INTRO_KEY + (opts.ground ? 'g' : '') + (mat.userData.wind ? 'w' : '');
  return mat;
}

/** Ink crease lines for folding geometry: fade behind the materialization wavefront. */
export function makeEdgeMat() {
  return new THREE.ShaderMaterial({
    uniforms: { uIntroPaper: introU.uIntroPaper, uIntroWave: introU.uIntroWave, uTime: introU.uTime, uInk: { value: 1 } },
    vertexShader: /* glsl */`
      varying vec3 vIntroPos;
      void main(){
        vec4 w = modelMatrix * vec4(position,1.0);
        vIntroPos = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
        gl_Position.z -= 0.0006 * gl_Position.w;
      }`,
    fragmentShader: /* glsl */`
      ${commonGLSL}
      uniform float uInk;
      void main(){
        float d = introWaveD();
        float reveal = 1.0 - smoothstep(uIntroWave - 1.4, uIntroWave + 0.2, d);
        float a = uInk * uIntroPaper * (1.0 - reveal) * 0.85;
        if (a < 0.01) discard;
        gl_FragColor = vec4(0.13, 0.118, 0.10, a);
      }`,
    transparent: true,
    depthWrite: false,
  });
}

// ---------------------------------------------------------------------------
// Palette (museum-maquette restraint)
// ---------------------------------------------------------------------------
export interface Mats {
  stone: THREE.MeshStandardMaterial;
  stoneStep: THREE.MeshStandardMaterial;
  wood: THREE.MeshStandardMaterial;
  woodLight: THREE.MeshStandardMaterial;
  vermilion: THREE.MeshStandardMaterial;
  roof: THREE.MeshStandardMaterial;
  roofUnder: THREE.MeshStandardMaterial;
  ridge: THREE.MeshStandardMaterial;
  masonry: THREE.MeshStandardMaterial;
  door: THREE.MeshStandardMaterial;
  bronze: THREE.MeshStandardMaterial;
  plinth: THREE.MeshStandardMaterial;
  earth: THREE.MeshStandardMaterial;
  courtGround: THREE.MeshStandardMaterial;
  interiorFloor: THREE.MeshStandardMaterial;
  gilt: THREE.MeshStandardMaterial;
  niche: THREE.MeshStandardMaterial;
  cloth: THREE.MeshStandardMaterial;
  candle: THREE.MeshStandardMaterial;
  lantern: THREE.MeshStandardMaterial;
  lanternCap: THREE.MeshStandardMaterial;
  plaqueHall: THREE.MeshStandardMaterial;
  plaqueGate: THREE.MeshStandardMaterial;
  bark: THREE.MeshStandardMaterial;
  leaf: THREE.MeshStandardMaterial;
  bamboo: THREE.MeshStandardMaterial;
  bambooLeaf: THREE.MeshStandardMaterial;
  edge: THREE.ShaderMaterial;
}

export function createMaterials(mobile: boolean): Mats {
  const tsize = mobile ? 512 : 1024;
  const st = T.stoneTiles(tsize);
  const wd = T.woodGrain('#3d2b1f', mobile ? 256 : 512);
  const wl = T.woodGrain('#5a3f2e', mobile ? 256 : 512);
  const lq = T.lacquer();
  const rf = T.roofTiles(mobile ? 256 : 512);
  const ms = T.masonry(mobile ? 256 : 512);
  const br = T.bronze();
  const ea = T.earth(mobile ? 256 : 512);
  const door = T.latticeDoor(mobile ? 256 : 512);

  const std = (p: THREE.MeshStandardMaterialParameters, o?: PatchOpts) => patchIntroMat(new THREE.MeshStandardMaterial(p), o);

  // texture repeats are authored in world meters via geometry UVs (see geo helpers), so repeat = 1/size
  st.map.repeat.set(0.25, 0.25); st.bump.repeat.set(0.25, 0.25); st.rough!.repeat.set(0.25, 0.25);
  rf.map.repeat.set(0.5, 0.5); rf.bump.repeat.set(0.5, 0.5);
  ms.map.repeat.set(0.5, 0.5); ms.bump.repeat.set(0.5, 0.5);
  ea.map.repeat.set(0.125, 0.125); ea.bump.repeat.set(0.125, 0.125);
  wd.map.repeat.set(0.6, 0.6); wd.bump.repeat.set(0.6, 0.6);
  wl.map.repeat.set(0.6, 0.6); wl.bump.repeat.set(0.6, 0.6);
  lq.map.repeat.set(1.2, 0.35); lq.bump.repeat.set(1.2, 0.35);

  const m: Mats = {
    stone: std({ map: st.map, bumpMap: st.bump, bumpScale: 1.2, roughnessMap: st.rough, roughness: 0.92, color: '#e4ded2' }, { ground: true }),
    courtGround: std({ map: st.map, bumpMap: st.bump, bumpScale: 1.2, roughnessMap: st.rough, roughness: 0.9, color: '#d9d3c6' }, { ground: true }),
    stoneStep: std({ map: st.map, bumpMap: st.bump, bumpScale: 0.8, roughness: 0.9, color: '#cfc8bb' }),
    wood: std({ map: wd.map, bumpMap: wd.bump, bumpScale: 0.6, roughness: 0.78, color: '#ffffff' }),
    woodLight: std({ map: wl.map, bumpMap: wl.bump, bumpScale: 0.6, roughness: 0.74 }),
    vermilion: std({ map: lq.map, bumpMap: lq.bump, bumpScale: 0.3, roughness: 0.52, color: '#ffffff' }),
    roof: std({ map: rf.map, bumpMap: rf.bump, bumpScale: 2.0, roughness: 0.62, metalness: 0.05, color: '#bdb6b0' }, { clayTint: new THREE.Color(0.86, 0.84, 0.80) }),
    roofUnder: std({ map: wd.map, roughness: 0.85, color: '#9a8070', side: THREE.DoubleSide }),
    ridge: std({ color: '#2b2523', roughness: 0.6, metalness: 0.05 }, { clayTint: new THREE.Color(0.85, 0.83, 0.79) }),
    masonry: std({ map: ms.map, bumpMap: ms.bump, bumpScale: 1.0, roughness: 0.92, color: '#c9bfb3' }),
    door: std({ map: door.map, emissiveMap: door.emis, emissive: new THREE.Color('#ffb066'), emissiveIntensity: 0.0, roughness: 0.7 }),
    bronze: std({ map: br.map, bumpMap: br.bump, bumpScale: 1.0, roughnessMap: br.rough, roughness: 0.5, metalness: 0.22, color: '#e0cfb4' }),
    plinth: std({ map: ms.map, bumpMap: ms.bump, roughness: 0.9, color: '#a59d92' }),
    earth: std({ map: ea.map, bumpMap: ea.bump, bumpScale: 1.0, roughness: 0.97, color: '#c4baa9' }, { ground: true }),
    interiorFloor: std({ map: st.map, bumpMap: st.bump, roughness: 0.55, color: '#8a7a6a' }),
    gilt: std({ color: '#a4844e', roughness: 0.4, metalness: 0.35 }),
    niche: (() => { const sg = T.silkGlow(); return std({ map: sg, emissiveMap: sg, color: '#ffffff', emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.0, roughness: 0.85 }); })(),
    cloth: std({ color: '#5a2219', roughness: 0.92 }),
    candle: std({ color: '#f3d9a8', emissive: new THREE.Color('#ffb060'), emissiveIntensity: 2.2, roughness: 0.6 }),
    lantern: (() => { const sk = T.lanternSkin(); return std({ map: sk, emissiveMap: sk, color: '#ffffff', emissive: new THREE.Color('#ffb48a'), emissiveIntensity: 1.0, roughness: 0.65 }); })(),
    lanternCap: std({ color: '#2a1d14', roughness: 0.55, metalness: 0.2 }),
    plaqueHall: std({ map: T.plaque('心安處'), roughness: 0.5, metalness: 0.1 }),
    plaqueGate: std({ map: T.plaque('靜檐'), roughness: 0.5, metalness: 0.1 }),
    bark: std({ map: wd.map, color: '#8a7a6a', roughness: 0.95, bumpMap: wd.bump, bumpScale: 1.4 }),
    leaf: std({ color: '#3d4a33', roughness: 0.8, side: THREE.DoubleSide }),
    bamboo: std({ color: '#6f7a4c', roughness: 0.55 }),
    bambooLeaf: std({ color: '#4a5a36', roughness: 0.8, side: THREE.DoubleSide }),
    edge: makeEdgeMat(),
  };
  return m;
}

/** Gentle wind sway for foliage (height-weighted bend + leaf flutter). Chains after patchIntroMat. */
export function addWind<M extends THREE.MeshStandardMaterial>(mat: M, amp: number, flutter: number, baseY = 0): M {
  const prev = mat.onBeforeCompile;
  mat.userData.wind = true;
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r);
    sh.uniforms.uWind = introU.uWind;
    sh.uniforms.uTime = introU.uTime;
    sh.uniforms.uWindAmp = { value: amp };
    sh.uniforms.uFlutter = { value: flutter };
    sh.uniforms.uWindBase = { value: baseY };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWind, uWindAmp, uFlutter, uWindBase;\nuniform float uTime;')
      .replace('#include <project_vertex>', `
        vec4 mvPosition = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
          float ph = dot(instanceMatrix[3].xz, vec2(0.7, 0.4));
        #else
          float ph = 0.0;
        #endif
        vec4 wpW = modelMatrix * mvPosition;
        float hgt = max(0.0, wpW.y - uWindBase);
        vec2 sway = vec2(sin(uTime * 0.8 + ph), cos(uTime * 0.63 + ph * 1.3)) * uWindAmp * hgt * hgt;
        sway += vec2(sin(uTime * 2.7 + ph * 5.0 + position.x * 20.0), cos(uTime * 2.1 + ph * 3.0)) * uFlutter;
        mvPosition.xz += sway * uWind;
        mvPosition = modelViewMatrix * mvPosition;
        gl_Position = projectionMatrix * mvPosition;`);
  };
  return mat;
}
