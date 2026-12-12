import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Mats } from '../materials';
import { rand } from '../textures';
import { box, cyl, roofGeo, type Builder } from './geo';
import { lathe, taperTube } from './craft';
import { L } from '../layout';
import {
  sdCapsule, sdEllipsoid, sdRoundBox, sdFrustum, smin, surfaceNets, netToGeometry, type Vec,
} from './sdf';

// 正殿神龕: recessed, layered gilt shrine cabinet with a small swallowtail roof, silk backdrop and
// drapes; the seated deity (inspired by 行天宮 關聖帝君 — red face, long five-strand beard,
// imperial crown with 冕旒, dark green robe with old-gold trim); 頂桌/下桌 with embroidered 桌裙,
// bronze candlesticks and censers, 籤筒, 筊杯, offerings and kneeling cushions.

export interface Shrine {
  statue: THREE.Mesh;
  key: THREE.SpotLight;      // soft key from above the niche lip
  rim: THREE.PointLight;     // contour light behind the figure
  flames: THREE.Vector3[];   // candle flame positions (world, before fold transform)
  bounds: { x0: number; x1: number; z0: number; z1: number }[]; // collision footprints
}

const strip = (g: THREE.BufferGeometry) => { const n = g.index ? g.toNonIndexed() : g; if (n.attributes.uv) n.deleteAttribute('uv'); return n; };

// ------------------------------------------------------------------------------------------------
// Statue SDF (local units: meters; y up from the seat platform; +z faces the worshipper)
// ------------------------------------------------------------------------------------------------
type Region = 'skin' | 'beard' | 'robe' | 'gold' | 'boot' | 'jade' | 'dark';

function mirror(p: Vec): Vec { return [Math.abs(p[0]), p[1], p[2]]; }

function statueParts(p: Vec) {
  const m = mirror(p);
  const [x, y, z] = p;
  // -- lower robe: thighs + front drape, gentle vertical folds
  const thighs = sdCapsule(m, [0.13, 0.5, -0.02], [0.155, 0.49, 0.36], 0.13, 0.12);
  let skirt = sdRoundBox(p, [0, 0.27, 0.35], [0.31, 0.27, 0.12], 0.08);
  const flare = sdFrustum(p, [0, 0, 0.3], 0.02, 0.4, 0.4, 0.32, 1.0, 0.55);
  skirt = smin(skirt, flare, 0.08);
  let lower = smin(thighs, skirt, 0.1);
  if (z > 0.15 && y < 0.55) {
    const fold = Math.sin(x * 46 + Math.sin(y * 9) * 1.4) * 0.011 * Math.min(1, (0.55 - y) * 5);
    lower += fold;
  }
  // -- torso, belly, shoulders, upper arms with heavy sleeves
  let torso = sdRoundBox(p, [0, 0.8, -0.01], [0.2, 0.26, 0.13], 0.12);
  torso = smin(torso, sdEllipsoid(p, [0, 0.87, 0.03], [0.24, 0.16, 0.15]), 0.08);
  torso = smin(torso, sdEllipsoid(p, [0, 0.6, 0.06], [0.25, 0.15, 0.18]), 0.1);
  torso = smin(torso, sdEllipsoid(m, [0.22, 0.97, 0.0], [0.11, 0.08, 0.11]), 0.07);
  const upperArm = sdCapsule(m, [0.27, 0.95, 0.0], [0.33, 0.68, 0.07], 0.085, 0.1);
  // right forearm (statue's right = -x) lifts to stroke the beard; left forearm rests on the knee
  const rFore = sdCapsule(p, [-0.33, 0.68, 0.07], [-0.12, 0.87, 0.2], 0.08, 0.055);
  const rSleeve = sdEllipsoid(p, [-0.28, 0.58, 0.15], [0.11, 0.17, 0.1]);
  const lFore = sdCapsule(p, [0.33, 0.68, 0.07], [0.24, 0.56, 0.37], 0.085, 0.07);
  const lSleeve = sdEllipsoid(p, [0.33, 0.48, 0.22], [0.1, 0.16, 0.12]);
  let robe = smin(lower, torso, 0.1);
  robe = smin(robe, upperArm, 0.06);
  robe = smin(robe, smin(rFore, rSleeve, 0.08), 0.05);
  robe = smin(robe, smin(lFore, lSleeve, 0.08), 0.05);
  // -- jade belt (玉帶): a loose elliptic ring, lower in front
  const by = 0.6 - Math.max(0, z) * 0.15;
  const ringR = Math.hypot(x / 0.285, (z - 0.06) / 0.215) - 1;
  let belt = Math.hypot(ringR * 0.24, (y - by) * 0.8) - 0.026;
  // shoulder plates (披膊) under the robe edge — gilt
  belt = Math.min(belt, sdEllipsoid(m, [0.25, 0.955, 0.01], [0.12, 0.07, 0.125]));
  // -- skin: neck, head, ears, nose, hands
  let skin = sdCapsule(p, [0, 0.97, 0.0], [0, 1.08, 0.02], 0.056);
  skin = smin(skin, sdEllipsoid(p, [0, 1.16, 0.03], [0.1, 0.125, 0.108]), 0.03);
  skin = smin(skin, sdEllipsoid(p, [0, 1.11, 0.06], [0.07, 0.05, 0.06]), 0.03); // jaw / cheeks
  skin = Math.min(skin, sdEllipsoid(m, [0.088, 1.15, 0.012], [0.018, 0.032, 0.016]));
  skin = smin(skin, sdEllipsoid(p, [0, 1.15, 0.14], [0.017, 0.034, 0.022]), 0.012);
  const hands = Math.min(
    sdEllipsoid(p, [-0.085, 0.9, 0.235], [0.03, 0.048, 0.03]),
    sdEllipsoid(p, [0.225, 0.545, 0.43], [0.05, 0.034, 0.064]),
  );
  skin = Math.min(skin, hands);
  // -- beard: five long strands + drooping moustache, brows (臥蠶眉), eye lines (鳳眼)
  let beard = sdCapsule(p, [0, 1.075, 0.112], [0.0, 0.78, 0.185], 0.038, 0.014);
  beard = smin(beard, sdCapsule(m, [0.045, 1.095, 0.085], [0.085, 0.84, 0.145], 0.026, 0.01), 0.025);
  beard = smin(beard, sdCapsule(m, [0.07, 1.12, 0.06], [0.1, 0.95, 0.1], 0.018, 0.008), 0.02);
  beard += Math.sin(y * 120 + x * 40) * 0.0025;
  beard = Math.min(beard, sdCapsule(m, [0.008, 1.118, 0.142], [0.06, 1.095, 0.115], 0.009, 0.005));
  const brows = sdCapsule(m, [0.014, 1.198, 0.133], [0.07, 1.212, 0.112], 0.011, 0.007);
  const eyes = sdCapsule(m, [0.022, 1.172, 0.134], [0.062, 1.18, 0.118], 0.0055, 0.004);
  const dark = Math.min(brows, eyes);
  // -- crown: cap, front plaque, pillar to the 冕板 (board is separate geometry)
  let crown = sdFrustum(p, [0, 0, 0.015], 1.22, 1.34, 0.108, 0.116, 1.0, 1.06);
  crown = smin(crown, sdEllipsoid(p, [0, 1.29, 0.105], [0.075, 0.06, 0.02]), 0.02);
  crown = Math.min(crown, sdCapsule(p, [0, 1.32, 0.0], [0, 1.37, 0.0], 0.03));
  crown = Math.min(crown, sdEllipsoid(m, [0.105, 1.26, 0.0], [0.02, 0.05, 0.05]));
  // -- boots peeking from the hem
  const boots = sdEllipsoid(m, [0.15, 0.05, 0.5], [0.07, 0.05, 0.11]);
  return { robe, belt, skin, beard, dark, crown, boots };
}

function statueSDF(p: Vec) {
  const s = statueParts(p);
  let d = smin(s.robe, s.skin, 0.025);
  d = Math.min(d, s.belt, s.beard, s.dark, s.crown, s.boots);
  return d;
}

function regionAt(p: Vec): Region {
  const s = statueParts(p);
  const cand: [number, Region][] = [[s.robe, 'robe'], [s.belt, 'jade'], [s.skin, 'skin'], [s.beard, 'beard'], [s.dark, 'dark'], [s.crown, 'gold'], [s.boots, 'boot']];
  let best = cand[0];
  for (const c of cand) if (c[0] < best[0] - 1e-4) best = c;
  let r = best[1];
  if (r === 'robe') {
    const [x, y, z] = p;
    const ax = Math.abs(x);
    // old-gold trim: hem, collar V, sleeve cuffs, front panel edges, armour plate on the chest
    if (y < 0.07) r = 'gold';
    else if (z > 0.05 && y > 0.72 && y < 1.0 && Math.abs(ax - (1.0 - y) * 0.48) < 0.011) r = 'gold';
    else if (Math.hypot(x + 0.12, y - 0.87, z - 0.2) < 0.07 && Math.hypot(x + 0.12, y - 0.87, z - 0.2) > 0.055) r = 'gold';
    else if (Math.hypot(x - 0.24, y - 0.56, z - 0.37) < 0.095 && Math.hypot(x - 0.24, y - 0.56, z - 0.37) > 0.068) r = 'gold';
    else if (z > 0.3 && y < 0.5 && Math.abs(ax - 0.2) < 0.012) r = 'gold';
  }
  return r;
}

const REGION_LOOK: Record<Region, { c: string; m: number; r: number; pat: number }> = {
  skin: { c: '#86362a', m: 0.0, r: 0.4, pat: 0 },  // aged red lacquer (赤面)
  beard: { c: '#14110f', m: 0.0, r: 0.72, pat: 0 },
  dark: { c: '#0f0c0a', m: 0.0, r: 0.6, pat: 0 },
  robe: { c: '#3b4d40', m: 0.05, r: 0.6, pat: 1 },  // deep green robe with faint gold roundels
  gold: { c: '#a3834c', m: 0.82, r: 0.4, pat: 0 },
  jade: { c: '#9a7b46', m: 0.75, r: 0.42, pat: 0 },
  boot: { c: '#17130f', m: 0.0, r: 0.55, pat: 0 },
};

function buildStatueGeometry(mobile: boolean) {
  const h = mobile ? 0.016 : 0.0105;
  const net = surfaceNets(statueSDF, [-0.46, -0.01, -0.22], [0.46, 1.42, 0.66], h);
  const g = netToGeometry(net);
  const n = net.positions.length / 3;
  const col = new Float32Array(n * 3), mr = new Float32Array(n * 3);
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const p: Vec = [net.positions[i * 3], net.positions[i * 3 + 1], net.positions[i * 3 + 2]];
    const look = REGION_LOOK[regionAt(p)];
    c.set(look.c).convertSRGBToLinear();
    // carved-wood patina: darken recesses (low y, inner folds) a touch, brighten the knees and shoulders
    // SDF ambient occlusion along the normal: deepens folds, armpits, beard and sleeve undersides
    const nx0 = net.normals[i * 3], ny0 = net.normals[i * 3 + 1], nz0 = net.normals[i * 3 + 2];
    let occ = 0, w = 1;
    for (let k = 1; k <= 5; k++) {
      const dd = k * 0.018;
      occ += w * Math.max(0, dd - statueSDF([p[0] + nx0 * dd, p[1] + ny0 * dd, p[2] + nz0 * dd]));
      w *= 0.55;
    }
    const ao = Math.max(0.35, 1 - occ * 14);
    const v = ao * (0.92 + 0.08 * Math.sin(p[0] * 31 + p[1] * 17) * Math.cos(p[2] * 23));
    col[i * 3] = c.r * v; col[i * 3 + 1] = c.g * v; col[i * 3 + 2] = c.b * v;
    mr[i * 3] = look.m; mr[i * 3 + 1] = look.r; mr[i * 3 + 2] = look.pat;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aMR', new THREE.BufferAttribute(mr, 3));
  return g;
}

function statueMaterial(mobile: boolean) {
  void mobile;
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aMR;\nvarying vec3 vMR;\nvarying vec3 vObjP;\nvarying vec3 vObjN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMR = aMR; vObjP = position; vObjN = normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMR;\nvarying vec3 vObjP;\nvarying vec3 vObjN;\nfloat roundel(vec2 q){ vec2 c = fract(q) - 0.5; float r = length(c); return smoothstep(0.06, 0.0, abs(r - 0.28)) * 0.7 + smoothstep(0.1, 0.04, r) * 0.5; }')
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          // faint embroidered gold roundels (團花) on the robe, projected along the dominant object axis
          vec3 an = abs(normalize(vObjN));
          vec2 q = an.z > an.x ? vObjP.xy : vObjP.zy;
          q.x += mod(floor(q.y * 16.0), 2.0) * 0.5 / 16.0;
          float pat = roundel(q * 16.0) * vMR.z;
          diffuseColor.rgb *= 1.0 - clamp(pat, 0.0, 1.0) * 0.0; // pattern disabled: plain robe reads calmer
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = vMR.y;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = vMR.x;');
  };
  mat.customProgramCacheKey = () => 'statueV2';
  return mat;
}

/** 冕板 (flat crown board) with bead strings (旒) and a few crown ornaments. */
function crownBoard() {
  const parts: THREE.BufferGeometry[] = [];
  parts.push(new THREE.BoxGeometry(0.3, 0.018, 0.2).rotateX(-0.12).translate(0, 1.385, 0.0));
  const beads = 7;
  for (const side of [-1, 1]) for (let i = 0; i < beads; i++) {
    const x = -0.13 + (i / (beads - 1)) * 0.26;
    const z = side * 0.1 + (side > 0 ? -0.012 : 0.012);
    const y0 = 1.385 - side * 0.012;
    for (let k = 0; k < 4; k++) parts.push(new THREE.SphereGeometry(0.0075, 6, 4).translate(x, y0 - 0.02 - k * 0.022, z));
    parts.push(new THREE.CylinderGeometry(0.0015, 0.0015, 0.09, 3).translate(x, y0 - 0.045, z));
  }
  return mergeGeometries(parts.map(strip))!;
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
  // ---- throne + statue ----
  const stz = back + 0.62;
  const scale = 1.3;
  b.add('wood', box(0.9 * scale, 0.42 * scale, 0.6 * scale, 0, sy + 0.21 * scale, stz - 0.02), false);   // seat block
  {
    const s = new THREE.Shape();
    const w = 0.5 * scale, h0 = 0.4 * scale, h1 = 1.32 * scale;
    s.moveTo(-w, h0); s.lineTo(w, h0); s.lineTo(w, h1 - 0.12); s.quadraticCurveTo(w, h1, w - 0.15, h1 + 0.04);
    s.quadraticCurveTo(0, h1 + 0.16, -w + 0.15, h1 + 0.04); s.quadraticCurveTo(-w, h1, -w, h1 - 0.12); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.08, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 1, curveSegments: 8 });
    g.translate(0, sy, stz - 0.3 * scale - 0.04);
    b.add('wood', g, false);
    for (const sd of [-1, 1]) b.add('gilt', box(0.07, 0.24, 0.5 * scale, sd * 0.47 * scale, sy + 0.55 * scale, stz), false); // armrests
  }
  const statueGeo = buildStatueGeometry(mobile);
  statueGeo.scale(scale, scale, scale);
  statueGeo.translate(0, sy, stz);
  const statue = new THREE.Mesh(statueGeo, statueMaterial(mobile));
  statue.castShadow = false; statue.receiveShadow = true;
  content.add(statue);
  {
    const cb = crownBoard();
    cb.scale(scale, scale, scale).translate(0, sy, stz);
    b.add('gilt', cb, false);
  }
  // halo-like carved backplate (背光) behind the head, very low relief and dim
  {
    const ring = new THREE.TorusGeometry(0.26, 0.02, 6, 32).translate(0, sy + 1.2 * scale, stz - 0.28 * scale - 0.06);
    b.add('gilt', ring, false);
  }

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
  const fruit = new THREE.Mesh(mergeGeometries(fruitParts)!, new THREE.MeshStandardMaterial({ color: '#b8692a', roughness: 0.55 }));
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
  { const ip = new THREE.PlaneGeometry(2.2, 0.7); ip.translate(0, y0 + 5.15, back + 0.02); b.add('plaqueHall', ip, false); }

  // ---- lights: soft key from the niche lip + contour light behind the figure ----
  const key = new THREE.SpotLight('#ffd3a0', 0, 6, 0.5, 0.9, 1.4);
  key.position.set(0, sy + 2.25, zf + 0.9);
  key.target.position.set(0, sy + 1.45, stz);
  const rim = new THREE.PointLight('#ffb070', 0, 1.4, 2);
  rim.position.set(0.15, sy + 2.05, stz - 0.12);
  content.add(key, key.target, rim);

  const bounds = [
    { x0: -2.05, x1: 2.05, z0: back - 0.1, z1: zf + 0.05 },
    { x0: -tW1 / 2 - 0.1, x1: tW1 / 2 + 0.1, z0: tz1 - 0.42, z1: tz1 + 0.42 },
    { x0: -tW2 / 2 - 0.1, x1: tW2 / 2 + 0.1, z0: tz2 - 0.42, z1: tz2 + 0.45 },
  ];
  return { statue, key, rim, flames, bounds };
}
