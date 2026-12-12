import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Mats } from '../materials';
import { rand } from '../textures';
import { box, cyl, roofGeo, type Builder } from './geo';
import { lathe, taperTube } from './craft';
import { L } from '../layout';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

// 正殿神龕: recessed, layered gilt shrine cabinet with a small swallowtail roof, silk backdrop and
// drapes; the seated deity (inspired by 行天宮 關聖帝君 — red face, long five-strand beard,
// imperial crown with 冕旒, dark green robe with old-gold trim); 頂桌/下桌 with embroidered 桌裙,
// bronze candlesticks and censers, 籤筒, 筊杯, offerings and kneeling cushions.

export interface Shrine {
  statue: THREE.Group;      // 神像 (GLB loads async into this group; empty throne until then)
  key: THREE.SpotLight;      // soft key from above the niche lip
  rim: THREE.PointLight;     // contour light behind the figure
  flames: THREE.Vector3[];   // candle flame positions (world, before fold transform)
  bounds: { x0: number; x1: number; z0: number; z1: number }[]; // collision footprints
}

const strip = (g: THREE.BufferGeometry) => { const n = g.index ? g.toNonIndexed() : g; if (n.attributes.uv) n.deleteAttribute('uv'); return n; };

// ------------------------------------------------------------------------------------------------
// Statue: 關聖帝君坐像 GLB (TRELLIS, image-to-3D; carries its own carved throne). Local frame of the
// file: y up, +z faces the worshipper, bounds ≈ x±0.48 y±0.5 z±0.32.
// ------------------------------------------------------------------------------------------------
const STATUE_URL = `${import.meta.env.BASE_URL}models/guan-yu.glb`;

/** Mellow old-gilt carved-wood look: the GLB only has base colour, so gilt-looking texels (warm,
 * saturated, bright) get a little metalness and gloss; lacquer/robe stays matte. */
function tuneStatueMaterial(src: THREE.MeshStandardMaterial) {
  const mat = new THREE.MeshStandardMaterial({ map: src.map, roughness: 0.68, metalness: 0.0, envMapIntensity: 0.55 });
  mat.color.setScalar(1.15); // scan albedo is already painted-wood bright; only a gentle lift for the dim hall
  if (mat.map) mat.map.anisotropy = 8;
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nfloat statueGilt;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        {
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722))), 0.04); // keep the scan's rich painted colour
          vec3 c = diffuseColor.rgb;
          float warm = clamp((c.r - c.b) / max(c.r, 1e-3), 0.0, 1.0);
          float yellow = smoothstep(0.35, 0.8, c.g / max(c.r, 1e-3));
          statueGilt = smoothstep(0.55, 0.85, warm) * yellow * smoothstep(0.04, 0.16, c.r);
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.5, statueGilt);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(0.0, 0.42, statueGilt);');
  };
  mat.customProgramCacheKey = () => 'statueGLB';
  return mat;
}

/** Empty throne shown while the GLB streams in (and kept if it fails): a quiet silhouette. */
function placeholderThrone(mats: Mats) {
  const g = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.Mesh(geo, m); o.receiveShadow = true; g.add(o); };
  add(box(1.5, 0.5, 0.9, 0, 0.25, 0), mats.wood);                        // seat block
  add(box(1.5, 1.05, 0.12, 0, 0.98, -0.4), mats.wood);                   // backrest
  for (const sd of [-1, 1]) add(box(0.09, 0.3, 0.75, sd * 0.7, 0.65, 0), mats.wood); // armrests
  return g;
}

function loadStatue(group: THREE.Group, placeholder: THREE.Object3D, fit: { height: number; maxW: number; maxD: number }) {
  // Meshopt (decoder bundled with three, no CDN) + EXT_texture_webp: 2.3 MB instead of 5.6 MB.
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  // resolves (never rejects) once the model is in the group or has failed — main awaits it behind the loading veil
  group.userData.ready = new Promise<void>((resolve) => {
  loader.load(STATUE_URL, (gltf) => {
    const model = gltf.scene;
    model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.material = tuneStatueMaterial(m.material as THREE.MeshStandardMaterial);
      m.castShadow = false; m.receiveShadow = true;
    });
    // scale to the target height (capped by the niche width/depth), centre in x/z, sit on y = 0
    const bb = new THREE.Box3().setFromObject(model);
    const size = bb.getSize(new THREE.Vector3());
    const s = Math.min(fit.height / size.y, fit.maxW / size.x, fit.maxD / size.z);
    model.scale.setScalar(s);
    const c = bb.getCenter(new THREE.Vector3());
    model.position.set(-c.x * s, -bb.min.y * s, -c.z * s);
    group.add(model);
    placeholder.visible = false;
    group.userData.loaded = true;
    resolve();
  }, undefined, () => {
    group.userData.loaded = 'failed'; // keep the empty throne; the hall still reads as a shrine
    resolve();
  });
  });
}

// ------------------------------------------------------------------------------------------------
export function buildShrine(b: Builder, content: THREE.Group, _mats: Mats, hY: number, mobile: boolean): Shrine {
  const back = L.hall.back + 0.38;           // inner face of the back wall
  const zc = back + 0.75;                    // cabinet centre
  const zf = back + 1.5;                     // cabinet front
  const baseH = 1.0;
  const y0 = hY;
  // ---- 須彌座 platform (stacked mouldings, carved gilt waist) ----
  b.add('wood', box(4.0, 0.16, 1.62, 0, y0 + 0.08, zc));
  b.add('gilt', box(3.9, 0.05, 1.56, 0, y0 + 0.185, zc), false);
  b.add('wood', box(3.7, 0.12, 1.46, 0, y0 + 0.27, zc));
  b.add('giltCarve', box(3.56, 0.42, 1.38, 0, y0 + 0.54, zc), false);
  b.add('wood', box(3.7, 0.1, 1.46, 0, y0 + 0.8, zc));
  b.add('gilt', box(3.86, 0.05, 1.54, 0, y0 + 0.875, zc), false);
  b.add('wood', box(4.0, 0.12, 1.62, 0, y0 + 0.94, zc));
  const sy = y0 + baseH;                     // seat platform top
  // ---- niche body ----
  const nH = 2.55, nW = 3.7;
  b.add('wood', box(nW, nH, 0.1, 0, sy + nH / 2, back + 0.05));                               // back board
  { const ng = new THREE.PlaneGeometry(2.3, 2.25); ng.translate(0, sy + 1.18, back + 0.11); b.add('niche', ng, false); } // glowing silk backdrop
  for (const s of [-1, 1]) {
    b.add('wood', box(0.12, nH, 1.4, s * (nW / 2 - 0.06), sy + nH / 2, zc));                  // side walls
    b.add('wood', box(0.03, nH - 0.3, 1.2, s * (nW / 2 - 0.13), sy + nH / 2, zc), false);      // dark lacquered inner panels
  }
  b.add('wood', box(nW, 0.12, 1.4, 0, sy + nH - 0.06, zc));                                    // ceiling
  // ---- layered arched front frames (內凹: each frame steps back and narrows) ----
  const frame = (w: number, h: number, hw: number, hh: number, z: number, depth: number) => {
    const s = new THREE.Shape();
    s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h); s.lineTo(-w / 2, h); s.closePath();
    const hole = new THREE.Path();
    const archR = hw / 2;
    hole.moveTo(-hw / 2, 0.02);
    hole.lineTo(-hw / 2, hh - archR * 0.55);
    // cusped arch: two shoulders and a pointed crown, like carved 花罩
    hole.quadraticCurveTo(-hw / 2, hh - archR * 0.1, -hw * 0.28, hh - archR * 0.12);
    hole.quadraticCurveTo(-hw * 0.12, hh - archR * 0.05, 0, hh);
    hole.quadraticCurveTo(hw * 0.12, hh - archR * 0.05, hw * 0.28, hh - archR * 0.12);
    hole.quadraticCurveTo(hw / 2, hh - archR * 0.1, hw / 2, hh - archR * 0.55);
    hole.lineTo(hw / 2, 0.02);
    hole.lineTo(-hw / 2, 0.02);
    s.holes.push(hole);
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 1, curveSegments: 10 });
    g.translate(0, sy, z - depth);
    return g;
  };
  b.add('giltCarve', frame(nW, nH, 2.62, 2.36, zf, 0.07), false);
  b.add('giltCarve', frame(nW - 0.24, nH - 0.1, 2.42, 2.24, zf - 0.11, 0.06), false);
  b.add('gilt', frame(nW - 0.44, nH - 0.2, 2.26, 2.14, zf - 0.2, 0.04), false);
  // carved corner pillars with capitals
  for (const s of [-1, 1]) {
    const x = s * (nW / 2 + 0.02);
    b.add('giltCarve', cyl(0.085, 0.09, nH, x, sy, zf - 0.04, 16), false);
    b.add('gilt', lathe([[0, 0], [0.13, 0], [0.13, 0.05], [0.1, 0.08], [0.1, 0.13], [0.14, 0.16], [0, 0.16]], 12, x, sy - 0.02, zf - 0.04), false);
    b.add('gilt', lathe([[0, 0], [0.14, 0], [0.1, 0.04], [0.1, 0.08], [0.14, 0.12], [0.14, 0.16], [0, 0.16]], 12, x, sy + nH - 0.12, zf - 0.04), false);
  }
  // ---- crown: carved architrave + small swallowtail roof (gilded) ----
  const ay = sy + nH;
  b.add('giltCarve', box(nW + 0.5, 0.34, 1.7, 0, ay + 0.17, zc + 0.05), false);
  b.add('wood', box(nW + 0.6, 0.06, 1.8, 0, ay + 0.37, zc + 0.05));
  {
    const r = roofGeo({ half: nW / 2 + 0.1, oh: 0.28, d: 1.0, ridgeY: 0.62, eaveY: 0.12, lift: 0.18, ridgeW: 0.12, ridgeH: 0.16, thick: 0.06 });
    const m = new THREE.Matrix4().setPosition(0, ay + 0.4, zc + 0.05);
    b.add('gilt', r.top.applyMatrix4(m), false);
    b.add('wood', r.under.applyMatrix4(m), false);
    b.add('gilt', r.ridge.applyMatrix4(m), false);
  }
  // ---- drapes (神帳): scalloped valance + tied side curtains ----
  {
    const vw = 2.5, vh = 0.3;
    const s = new THREE.Shape();
    s.moveTo(-vw / 2, vh);
    s.lineTo(vw / 2, vh);
    const sc = 9;
    for (let i = sc; i >= 0; i--) {
      const x = -vw / 2 + (i / sc) * vw;
      if (i === sc) s.lineTo(x, 0.06);
      else s.quadraticCurveTo(x + vw / sc / 2, -0.04, x, 0.06);
    }
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.02, bevelEnabled: false, curveSegments: 6 });
    // gentle swag in z
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + Math.sin((p.getX(i) / vw + 0.5) * Math.PI * sc) * 0.012);
    g.computeVertexNormals();
    g.translate(0, sy + 2.06, zf - 0.24);
    b.add('cloth', g, false);
    for (const sd of [-1, 1]) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sd * 1.12, sy + 2.3, zf - 0.25), new THREE.Vector3(sd * 1.04, sy + 1.6, zf - 0.2),
        new THREE.Vector3(sd * 1.1, sy + 1.05, zf - 0.22), new THREE.Vector3(sd * 1.08, sy + 0.25, zf - 0.24),
      ]);
      b.add('cloth', taperTube(curve, 20, t => 0.07 + 0.05 * Math.abs(Math.sin(t * Math.PI * 1.1)) - (Math.abs(t - 0.55) < 0.05 ? 0.035 : 0), 10), false);
      b.add('gilt', new THREE.TorusGeometry(0.06, 0.012, 6, 14).rotateX(Math.PI / 2).translate(sd * 1.1, sy + 1.05, zf - 0.22), false); // tie-back
    }
  }
  // ---- statue (GLB with its own carved throne) — centred in the cabinet ----
  const stz = zc + 0.02;
  const statue = new THREE.Group();
  statue.position.set(0, sy, stz);
  const placeholder = placeholderThrone(_mats);
  statue.add(placeholder);
  content.add(statue);
  void mobile;
  loadStatue(statue, placeholder, { height: 1.9, maxW: 2.3, maxD: 1.6 });

  // ---- 頂桌 (upper altar table) ----
  const tz1 = zf + 0.5, tH1 = 1.08, tW1 = 3.1;
  b.add('woodLight', box(tW1 + 0.16, 0.07, 0.82, 0, y0 + tH1 - 0.035, tz1));
  b.add('giltCarve', box(tW1 - 0.1, 0.26, 0.04, 0, y0 + tH1 - 0.2, tz1 + 0.37), false);     // carved apron
  b.add('wood', box(tW1 - 0.1, 0.06, 0.7, 0, y0 + tH1 - 0.36, tz1), false);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    b.add('wood', box(0.1, tH1 - 0.07, 0.1, sx * (tW1 / 2 - 0.08), y0 + (tH1 - 0.07) / 2, tz1 + sz * 0.33));
    b.add('wood', box(0.16, 0.06, 0.16, sx * (tW1 / 2 - 0.08), y0 + 0.03, tz1 + sz * 0.33), false); // hoof feet
  }
  // ---- 下桌 (front table) with embroidered 桌裙 ----
  const tz2 = tz1 + 0.95, tH2 = 0.86, tW2 = 2.7;
  b.add('woodLight', box(tW2 + 0.14, 0.07, 0.8, 0, y0 + tH2 - 0.035, tz2));
  b.add('wood', box(tW2 - 0.1, tH2 - 0.07, 0.62, 0, y0 + (tH2 - 0.07) / 2, tz2), false);
  {
    const sk = new THREE.PlaneGeometry(tW2 + 0.1, tH2 - 0.05, 48, 6);
    const p = sk.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i);
      const low = 0.5 - y / (tH2 - 0.05); // 0 at the top edge, 1 at the hem
      p.setZ(i, Math.sin(x * 15 + 0.7) * 0.012 * low + Math.sin(x * 4.1) * 0.006 * low);
    }
    sk.computeVertexNormals();
    sk.translate(0, y0 + (tH2 - 0.05) / 2 + 0.01, tz2 + 0.41);
    b.add('skirt', sk, false);
  }
  // ---- objects on the tables ----
  const ty1 = y0 + tH1, ty2 = y0 + tH2;
  const flames: THREE.Vector3[] = [];
  // bronze candlesticks (燭台) on the upper table
  for (const s of [-1, 1]) {
    const x = s * 1.05, z = tz1 + 0.05;
    b.add('bronze', lathe([
      [0, 0], [0.13, 0], [0.135, 0.02], [0.1, 0.05], [0.05, 0.09], [0.035, 0.13], [0.045, 0.16], [0.03, 0.2], [0.028, 0.34], [0.05, 0.37],
      [0.028, 0.4], [0.03, 0.42], [0.11, 0.44], [0.115, 0.46], [0.03, 0.47], [0.02, 0.5], [0, 0.5],
    ], 18, x, ty1, z), false);
    b.add('candleWax', cyl(0.032, 0.035, 0.34, x, ty1 + 0.48, z, 12), false);
    b.add('candle', new THREE.ConeGeometry(0.02, 0.085, 8).translate(x, ty1 + 0.87, z), false);
    flames.push(new THREE.Vector3(x, ty1 + 0.88, z));
  }
  // central three-legged censer (香爐) with lid on the upper table
  {
    const x = 0, z = tz1 + 0.05;
    b.add('bronze', lathe([[0, 0.06], [0.14, 0.06], [0.2, 0.12], [0.215, 0.2], [0.19, 0.27], [0.21, 0.29], [0.21, 0.31], [0, 0.31]], 24, x, ty1, z), false);
    b.add('bronzeBand', new THREE.CylinderGeometry(0.217, 0.217, 0.06, 24, 1, true).translate(x, ty1 + 0.2, z), false);
    for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2 + Math.PI / 2; b.add('bronze', cyl(0.018, 0.026, 0.08, x + Math.cos(a) * 0.13, ty1, z + Math.sin(a) * 0.13, 6), false); }
    for (const s of [-1, 1]) b.add('bronze', new THREE.TorusGeometry(0.045, 0.012, 6, 12, Math.PI).translate(x + s * 0.2, ty1 + 0.31, z), false);
    b.add('ash', cyl(0.19, 0.19, 0.01, x, ty1 + 0.3, z, 20), false);
  }
  // pair of gilt vases with lotus buds
  for (const s of [-1, 1]) {
    const x = s * 0.55, z = tz1 - 0.1;
    b.add('gilt', lathe([[0, 0], [0.06, 0], [0.085, 0.06], [0.09, 0.12], [0.06, 0.2], [0.035, 0.26], [0.05, 0.3], [0, 0.3]], 14, x, ty1, z), false);
    for (let k = 0; k < 3; k++) {
      const a = (k - 1) * 0.35;
      const tip = new THREE.Vector3(x + Math.sin(a) * 0.12, ty1 + 0.55 + (k === 1 ? 0.08 : 0), z);
      b.add('woodLight', taperTube(new THREE.LineCurve3(new THREE.Vector3(x, ty1 + 0.28, z), tip), 2, () => 0.006, 4), false);
      b.add('cushion', new THREE.SphereGeometry(0.035, 10, 8).scale(1, 1.4, 1).translate(tip.x, tip.y + 0.03, tip.z), false);
    }
  }
  // offerings on the lower table: fruit plates, 籤筒, 筊杯, small censer
  const fruitParts: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    const x = s * 0.45, z = tz2 - 0.05;
    b.add('gilt', lathe([[0, 0], [0.06, 0], [0.05, 0.05], [0.16, 0.07], [0.17, 0.085], [0, 0.085]], 18, x, ty2, z), false);
    const pile: [number, number, number][] = [[-0.06, 0, -0.04], [0.06, 0, -0.04], [0, 0, 0.06], [0, 0.07, 0]];
    for (const [ox, oy, oz] of pile) fruitParts.push(strip(new THREE.SphereGeometry(0.055, 12, 9).scale(1, 0.92, 1).translate(x + ox, ty2 + 0.13 + oy, z + oz)));
  }
  const fruit = new THREE.Mesh(mergeGeometries(fruitParts)!, new THREE.MeshStandardMaterial({ color: '#a9622a', roughness: 0.82 }));
  fruit.castShadow = true;
  content.add(fruit);
  {
    // 籤筒: bamboo tube with fortune sticks
    const x = 0.98, z = tz2 - 0.08;
    b.add('woodLight', cyl(0.07, 0.065, 0.24, x, ty2, z, 16), false);
    b.add('candleWax', new THREE.TorusGeometry(0.069, 0.008, 5, 16).rotateX(Math.PI / 2).translate(x, ty2 + 0.2, z), false);
    for (let i = 0; i < 26; i++) {
      const a = rand() * Math.PI * 2, r = rand() * 0.05;
      const g = new THREE.BoxGeometry(0.008, 0.36, 0.003).rotateZ((rand() - 0.5) * 0.25).rotateX((rand() - 0.5) * 0.25);
      b.add('woodLight', g.translate(x + Math.cos(a) * r, ty2 + 0.2 + rand() * 0.04, z + Math.sin(a) * r), false);
    }
    // 筊杯: a pair of crescent blocks, red lacquer, one flat-side up
    for (const [ox, flip] of [[-0.95, 0], [-0.8, 1]] as const) {
      const s = new THREE.Shape();
      s.absarc(0, 0, 0.07, 0, Math.PI, false);
      s.absarc(0, 0.012, 0.045, Math.PI, 0, true);
      const g = new THREE.ExtrudeGeometry(s, { depth: 0.035, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2, curveSegments: 10 });
      g.rotateX(-Math.PI / 2 + (flip ? Math.PI : 0)).rotateY(0.4 + flip * 0.9);
      b.add('candleWax', g.translate(ox, ty2 + 0.012 + flip * 0.035, tz2 + 0.12), false);
    }
    // small incense pot with three sticks
    b.add('bronze', lathe([[0, 0], [0.07, 0], [0.09, 0.05], [0.09, 0.09], [0.1, 0.1], [0, 0.1]], 16, 0, ty2, tz2 + 0.1), false);
  }
  // ---- kneeling cushions (拜墊) ----
  for (const s of [-1, 1]) {
    const x = s * 0.72, z = tz2 + 1.35;
    b.add('cushion', lathe([[0, 0], [0.27, 0], [0.31, 0.03], [0.32, 0.07], [0.3, 0.12], [0.24, 0.145], [0, 0.15]], 28, x, y0, z), false);
    b.add('gilt', new THREE.TorusGeometry(0.315, 0.01, 5, 32).rotateX(Math.PI / 2).translate(x, y0 + 0.075, z), false);
    b.add('gilt', new THREE.TorusGeometry(0.12, 0.008, 5, 24).rotateX(Math.PI / 2).translate(x, y0 + 0.148, z), false);
  }
  // ---- inner plaque above the shrine ----
  { const ip = new THREE.PlaneGeometry(2.2, 0.7); ip.translate(0, y0 + 5.38, back + 0.02); b.add('plaqueHall', ip, false); }

  // ---- lights: soft key from the niche lip + contour light behind the figure ----
  const key = new THREE.SpotLight('#ffd3a0', 0, 6, 0.5, 0.9, 1.4);
  key.position.set(0, sy + 2.4, zf + 0.75);
  key.target.position.set(0, sy + 1.05, stz);
  const rim = new THREE.PointLight('#ffb070', 0, 1.4, 2);
  rim.position.set(0.15, sy + 2.15, stz - 0.45);
  content.add(key, key.target, rim);

  const bounds = [
    { x0: -2.05, x1: 2.05, z0: back - 0.1, z1: zf + 0.05 },
    { x0: -tW1 / 2 - 0.1, x1: tW1 / 2 + 0.1, z0: tz1 - 0.42, z1: tz1 + 0.42 },
    { x0: -tW2 / 2 - 0.1, x1: tW2 / 2 + 0.1, z0: tz2 - 0.42, z1: tz2 + 0.45 },
  ];
  return { statue, key, rim, flames, bounds };
}
