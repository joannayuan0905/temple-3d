import * as THREE from 'three';
import * as T from './textures';
import { pbr, retile, type PbrSet } from './pbr';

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
// Palette (museum-maquette restraint) — every architectural surface is multi-channel PBR:
// colour + normal + roughness (+ AO from the Poly Haven ARM maps where the UVs allow).
// ---------------------------------------------------------------------------
export interface Mats {
  stone: THREE.MeshStandardMaterial;
  stoneStep: THREE.MeshStandardMaterial;
  granite: THREE.MeshStandardMaterial;
  graniteCol: THREE.MeshStandardMaterial;
  wood: THREE.MeshStandardMaterial;
  woodLight: THREE.MeshStandardMaterial;
  vermilion: THREE.MeshStandardMaterial;
  roof: THREE.MeshStandardMaterial;
  roofUnder: THREE.MeshStandardMaterial;
  ridge: THREE.MeshStandardMaterial;
  masonry: THREE.MeshStandardMaterial;
  door: THREE.MeshStandardMaterial;
  woodDeep: THREE.MeshStandardMaterial;      // deep-stained joinery, grain along u (rails, lintels)
  woodDeepV: THREE.MeshStandardMaterial;     // same, grain along v (jambs, stiles, posts)
  doorGate: THREE.MeshStandardMaterial;      // panelled 三川門 leaf with brass 門釘
  doorPanel: THREE.MeshStandardMaterial;     // panelled leaf (hall door back, side-door leaves)
  doorBrass: THREE.MeshStandardMaterial;     // 門釘 / 鋪首銜環
  doorIron: THREE.MeshStandardMaterial;      // 鉸鏈 straps + rivets
  leather: THREE.MeshStandardMaterial;       // 跪凳 cushion
  bronze: THREE.MeshStandardMaterial;
  bronzeBand: THREE.MeshStandardMaterial;
  plinth: THREE.MeshStandardMaterial;
  earth: THREE.MeshStandardMaterial;
  courtGround: THREE.MeshStandardMaterial;
  interiorFloor: THREE.MeshStandardMaterial;
  gilt: THREE.MeshStandardMaterial;
  giltCarve: THREE.MeshStandardMaterial;
  niche: THREE.MeshStandardMaterial;
  silk: THREE.MeshStandardMaterial;
  cloth: THREE.MeshStandardMaterial;
  skirt: THREE.MeshStandardMaterial;
  cushion: THREE.MeshStandardMaterial;
  candle: THREE.MeshStandardMaterial;
  candleWax: THREE.MeshStandardMaterial;
  ash: THREE.MeshStandardMaterial;
  paintedBeam: THREE.MeshStandardMaterial;
  coupletA: THREE.MeshStandardMaterial;
  coupletB: THREE.MeshStandardMaterial;
  lantern: THREE.MeshStandardMaterial[];
  lanternCap: THREE.MeshStandardMaterial;
  tassel: THREE.MeshStandardMaterial;
  bark: THREE.MeshStandardMaterial;
  leaf: THREE.MeshStandardMaterial;
  bamboo: THREE.MeshStandardMaterial;
  bambooLeaf: THREE.MeshStandardMaterial;
  plaster: THREE.MeshStandardMaterial;
  plasterHall: THREE.MeshStandardMaterial;   // aged, warm lime wash for the 正殿 interior (dimmer than the outdoor plaster)
  porcelain: THREE.MeshStandardMaterial;
  flower: THREE.MeshStandardMaterial;
  fruit: THREE.MeshStandardMaterial;
  lampGlow: THREE.MeshStandardMaterial;
  ashBed: THREE.MeshStandardMaterial;
  // 正殿 Direction A
  propAtlas: THREE.MeshStandardMaterial;     // small props + calligraphy labels (one draw call)
  lampWall: THREE.MeshStandardMaterial;      // 光明燈 dot-matrix wall (emissive)
  coupletZ: THREE.MeshStandardMaterial;      // 忠貫日月
  coupletY: THREE.MeshStandardMaterial;      // 義薄雲天
  valance: THREE.MeshStandardMaterial;       // 八仙彩
  palaceLantern: THREE.MeshStandardMaterial; // 宮燈 (emissive)
  edge: THREE.ShaderMaterial;
}

export const LANTERN_TEXTS = ['平安', '清淨', '靜心'];

export function createMaterials(mobile: boolean): Mats {
  const ts = mobile ? 256 : 512;
  const std = (p: THREE.MeshStandardMaterialParameters, o?: PatchOpts) => patchIntroMat(new THREE.MeshStandardMaterial(p), o);
  /** spread a PbrSet into material params: ARM drives both AO and roughness */
  const P = (s: PbrSet, normalScale = 1, ao = 1) => ({
    map: s.map, normalMap: s.normalMap, normalScale: new THREE.Vector2(normalScale, normalScale),
    roughnessMap: s.arm, aoMap: s.arm, aoMapIntensity: ao,
  });

  // CC0 sets — sizes are the scanned physical widths (meters) from Poly Haven
  const graniteSlab = pbr('granite_tile', mobile, 2.3);
  const graniteFine = pbr('granite_tile_03', mobile, 1.8);
  const roofT = pbr('grey_roof_tiles', mobile, 3.0);
  const brick = pbr('red_brick', mobile, 1.4);
  const terracotta = pbr('terracotta_floor_tiles', mobile, 2.08);
  const darkWood = pbr('dark_wood', mobile, 2.0);
  const fineWood = pbr('fine_grained_wood', mobile, 0.6);
  const boards = pbr('old_wood_floor', mobile, 3.0);

  // procedural craft sets
  const ea = T.earth(ts);
  const lq = T.lacquer(ts);
  lq.map.repeat.set(1.2, 0.35); lq.normal.repeat.set(1.2, 0.35); lq.rough!.repeat.set(1.2, 0.35);
  const lqWood = retile(fineWood, 2.0, 0.6); // wood pores under the lacquer on cylinder UVs
  // door textures: desktop 768–880 wide × 1536–2048 tall (were 330–512 × 1024–1100) so stiles, 線腳 and lattice stay crisp up close
  const door = T.latticeDoor(mobile ? 256 : 768);
  const br = T.bronze(ts);
  const band = T.reliefBand(mobile ? 512 : 1024, mobile ? 64 : 128);
  band.map.repeat.set(3, 1); band.normal.repeat.set(3, 1);
  const gc = T.giltCarving(ts);
  for (const t of [gc.map, gc.normal, gc.rough!]) t.repeat.set(2.4, 2.4);
  const beam = T.beamPainting(mobile ? 1024 : 2048, mobile ? 128 : 256);
  const skirt = T.tableSkirt();
  const silk = T.shrineSilk();
  const bk = T.woodGrain('#4a3a2c', ts);
  ea.map.repeat.set(0.125, 0.125); ea.normal.repeat.set(0.125, 0.125);
  bk.map.repeat.set(0.6, 0.6); bk.normal.repeat.set(0.6, 0.6);
  const cp1 = T.couplet('檐下清風留古意'), cp2 = T.couplet('爐前細煙證初心');
  const dwH = T.deepWood(false, mobile ? 256 : 768), dwV = T.deepWood(true, mobile ? 256 : 768); // jambs / door edges (was 512)
  for (const t of [dwH.map, dwH.normal, dwV.map, dwV.normal]) t.repeat.set(1.1, 1.1);
  // (the 三川門 門釘 are real brass geometry now — temple.ts — so the gate texture no longer paints them)
  const pdGate = T.panelDoor(mobile ? 384 : 880, mobile ? 896 : 2048, true, false);
  const pdHall = T.panelDoor(mobile ? 256 : 600, mobile ? 860 : 2048, false);
  const lth = T.leather(mobile ? 128 : 256);
  lth.map.repeat.set(4, 4); lth.normal.repeat.set(4, 4);
  const ashBed = T.ashBed(mobile ? 256 : 512);
  const lw = mobile ? T.lampWall(26, 12, 512, 384) : T.lampWall(26, 12, 1024, 768);
  const cpZ = T.couplet('忠貫日月', 160, 960), cpY = T.couplet('義薄雲天', 160, 960);
  const pl = T.palaceLanternSkin(mobile ? 256 : 512, mobile ? 128 : 256);

  const m: Mats = {
    stone: std({ ...P(graniteSlab, 0.9), roughness: 1, color: '#d6d0c6' }, { ground: true }),
    // warm sandstone: tint chosen so albedo × map averages ≈ #5a4c40
    courtGround: std({ map: graniteSlab.map, normalMap: graniteSlab.normalMap, normalScale: new THREE.Vector2(0.6, 0.6), aoMap: graniteSlab.arm, roughness: 0.92, metalness: 0 }, { ground: true }),
    stoneStep: std({ ...P(graniteFine, 1.0), roughness: 1, color: '#c9c3b8' }),
    granite: std({ ...P(graniteFine, 1.2), roughness: 1, color: '#a9a49c' }),
    graniteCol: std({ ...P(retile(graniteFine, 1.0, 2.0), 1.0), roughness: 1, color: '#9d9890' }),
    plinth: std({ ...P(graniteFine, 1.1), roughness: 1, color: '#9a948b' }),
    // brackets, beams, joinery: warm aged cypress (#5b3524 on average), never near-black
    wood: std({ map: darkWood.map, normalMap: darkWood.normalMap, normalScale: new THREE.Vector2(0.8, 0.8), aoMap: darkWood.arm, roughness: 0.7, metalness: 0 }),
    woodLight: std({ ...P(fineWood, 1.0), roughness: 1, color: '#c8a98e' }),
    vermilion: std({ map: lq.map, normalMap: lqWood.normalMap, normalScale: new THREE.Vector2(0.55, 0.55), roughnessMap: lq.rough, roughness: 0.62, color: '#ffffff' }),
    roof: std({ ...P(roofT, 1.3), roughness: 0.95, metalness: 0.0, color: '#8c8580' }, { clayTint: new THREE.Color(0.86, 0.84, 0.80) }),
    roofUnder: std({ ...P(boards, 1.0), roughness: 1, color: '#8a7466', side: THREE.DoubleSide }),
    ridge: std({ ...P(graniteFine, 0.8), roughness: 1, color: '#4a4442' }, { clayTint: new THREE.Color(0.85, 0.83, 0.79) }),
    masonry: std({ ...P(brick, 1.0), roughness: 1, color: '#b6a294' }),
    door: std({ map: door.map, normalMap: door.normal, normalScale: new THREE.Vector2(1, 1), emissiveMap: door.emis, emissive: new THREE.Color('#ffb066'), emissiveIntensity: 0.0, roughness: 0.72 }),
    woodDeep: std({ map: dwH.map, normalMap: dwH.normal, normalScale: new THREE.Vector2(0.9, 0.9), roughness: 0.62, metalness: 0 }),
    woodDeepV: std({ map: dwV.map, normalMap: dwV.normal, normalScale: new THREE.Vector2(0.9, 0.9), roughness: 0.62, metalness: 0 }),
    doorGate: std({ map: pdGate.map, normalMap: pdGate.normal, normalScale: new THREE.Vector2(1.1, 1.1), roughnessMap: pdGate.rough, roughness: 1, metalness: 0.02 }),
    doorPanel: std({ map: pdHall.map, normalMap: pdHall.normal, normalScale: new THREE.Vector2(1.1, 1.1), roughnessMap: pdHall.rough, roughness: 1, metalness: 0 }),
    // door hardware: polished brass (門釘, 鋪首銜環) and blackened iron (鉸鏈 straps) — clear highlights against the lacquer
    doorBrass: std({ color: '#c49a52', metalness: 0.85, roughness: 0.3, envMapIntensity: 1.4 }),
    doorIron: std({ color: '#2b2724', metalness: 0.6, roughness: 0.42, envMapIntensity: 1.2 }),
    leather: std({ map: lth.map, normalMap: lth.normal, normalScale: new THREE.Vector2(0.28, 0.28), roughness: 0.58, metalness: 0, color: '#d9b6ae' }),
    bronze: std({ map: br.map, normalMap: br.normal, roughnessMap: br.rough, roughness: 0.92, metalness: 0.22, color: '#d8ccb8' }),
    bronzeBand: std({ map: band.map, normalMap: band.normal, normalScale: new THREE.Vector2(1.4, 1.4), roughness: 0.8, metalness: 0.2, color: '#b0a088' }),
    earth: std({ map: ea.map, normalMap: ea.normal, roughness: 0.97, color: '#c4baa9' }, { ground: true }),
    interiorFloor: std({ ...P(terracotta, 0.9), roughness: 0.85, color: '#9a7a66' }),
    gilt: std({ color: '#7d6038', roughnessMap: gc.rough, roughness: 0.78, metalness: 0.45, normalMap: br.normal, normalScale: new THREE.Vector2(0.25, 0.25) }),
    giltCarve: std({ map: gc.map, normalMap: gc.normal, normalScale: new THREE.Vector2(0.6, 0.6), roughnessMap: gc.rough, roughness: 0.88, metalness: 0.3, color: '#e6d6b8' }),
    niche: std({ map: silk.map, normalMap: silk.normal, emissiveMap: silk.map, color: '#ffffff', emissive: new THREE.Color('#ff9a60'), emissiveIntensity: 0.0, roughness: 0.85 }),
    silk: std({ map: silk.map, normalMap: silk.normal, color: '#ffffff', roughness: 0.75, side: THREE.DoubleSide }),
    cloth: std({ color: '#5a2219', roughness: 0.92, normalMap: silk.normal, normalScale: new THREE.Vector2(0.4, 0.4) }),
    skirt: std({ map: skirt.map, normalMap: skirt.normal, roughnessMap: skirt.rough, roughness: 1, metalness: 0.0, color: '#ffffff', side: THREE.DoubleSide }),
    cushion: std({ color: '#86291f', roughness: 0.88, normalMap: silk.normal, normalScale: new THREE.Vector2(0.6, 0.6) }),
    candle: std({ color: '#f3d9a8', emissive: new THREE.Color('#ffb060'), emissiveIntensity: 2.2, roughness: 0.6 }),
    candleWax: std({ color: '#8e2a1c', roughness: 0.72 }),
    ash: std({ color: '#4a4540', roughness: 1.0 }),
    paintedBeam: std({ map: beam.map, normalMap: beam.normal, roughnessMap: beam.rough, roughness: 1, color: '#ffffff' }),
    coupletA: std({ map: cp1.map, normalMap: cp1.normal, roughness: 0.78, metalness: 0.0, envMapIntensity: 0.5 }),
    coupletB: std({ map: cp2.map, normalMap: cp2.normal, roughness: 0.78, metalness: 0.0, envMapIntensity: 0.5 }),
    lantern: LANTERN_TEXTS.map(t => {
      const sk = T.lanternSkin(t, mobile ? 256 : 512, mobile ? 256 : 512);
      return std({ map: sk.map, normalMap: sk.normal, normalScale: new THREE.Vector2(0.8, 0.8), emissiveMap: sk.emis, color: '#ffffff', emissive: new THREE.Color('#ffb48a'), emissiveIntensity: 1.0, roughness: 0.7, side: THREE.DoubleSide });
    }),
    lanternCap: std({ ...P(retile(darkWood, 1, 0.3), 1.0), roughness: 0.85, color: '#4a3528' }),
    tassel: std({ color: '#8a2618', roughness: 0.9, side: THREE.DoubleSide }),
    bark: std({ map: bk.map, color: '#8a7a6a', roughness: 0.95, normalMap: bk.normal, normalScale: new THREE.Vector2(1.5, 1.5) }),
    leaf: std({ color: '#3d4a33', roughness: 0.8, side: THREE.DoubleSide }),
    bamboo: std({ color: '#6f7a4c', roughness: 0.55 }),
    bambooLeaf: std({ color: '#4a5a36', roughness: 0.8, side: THREE.DoubleSide }),
    plaster: std({ normalMap: graniteFine.normalMap, normalScale: new THREE.Vector2(0.25, 0.25), roughness: 0.92, color: '#d8cfc0' }),
    plasterHall: std({ normalMap: graniteFine.normalMap, normalScale: new THREE.Vector2(0.3, 0.3), roughness: 0.95, color: '#9a8465' }),
    porcelain: std({ color: '#efe9dc', roughness: 0.32, metalness: 0 }),
    flower: std({ color: '#c8482e', roughness: 0.7, side: THREE.DoubleSide }),
    fruit: std({ color: '#c9782c', roughness: 0.62 }),
    lampGlow: std({ color: '#f2c27a', emissive: new THREE.Color('#ffb25a'), emissiveIntensity: 0, roughness: 0.5 }),
    ashBed: std({ map: ashBed.map, normalMap: ashBed.normal, roughness: 1.0, color: '#ffffff' }),
    propAtlas: std({ map: T.propAtlas(), roughness: 0.74, metalness: 0, color: '#ffffff' }),
    lampWall: std({ map: lw.map, emissiveMap: lw.emis, emissive: new THREE.Color('#ffb054'), emissiveIntensity: 0, roughness: 0.6, color: '#ffffff' }),
    coupletZ: std({ map: cpZ.map, normalMap: cpZ.normal, roughness: 0.78, metalness: 0.0, envMapIntensity: 0.5 }),
    coupletY: std({ map: cpY.map, normalMap: cpY.normal, roughness: 0.78, metalness: 0.0, envMapIntensity: 0.5 }),
    valance: std({ map: T.baxianValance(mobile ? 512 : 1024, mobile ? 96 : 192), roughness: 0.9, color: '#ffffff', side: THREE.DoubleSide, normalMap: silk.normal, normalScale: new THREE.Vector2(0.3, 0.3) }),
    palaceLantern: std({ map: pl.map, emissiveMap: pl.emis, emissive: new THREE.Color('#ffb054'), emissiveIntensity: 0, roughness: 0.75, color: '#ffffff', side: THREE.DoubleSide }),
    edge: makeEdgeMat(),
  };
  m.courtGround.color.setRGB(1.32, 0.93, 0.66, THREE.LinearSRGBColorSpace);
  m.wood.color.setRGB(0.92, 1.41, 1.9, THREE.LinearSRGBColorSpace);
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
