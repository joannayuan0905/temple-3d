import * as THREE from 'three';
import { L, PLAN } from '../layout';
import { rand } from '../textures';

// ---------------------------------------------------------------------------
// 1:1 archival floorplan canvas (blueprint-plan-canvas): every line drafted from layout.ts
// ---------------------------------------------------------------------------
const INK = '#221e1a';
const VERM = '#9a3a2a';
export const PAPER = '#ebe4d6';
const FONT = '"LXGW WenKai TC", "Noto Serif TC", "Noto Serif CJK TC", serif';

export function createFloorplanTexture(mobile: boolean, maxAniso: number) {
  const S_W = 3072, S_H = 2304; // logical drafting px (48 px/m)
  const TEX_W = mobile ? 2048 : 3072, TEX_H = mobile ? 1536 : 2304;
  const c = document.createElement('canvas');
  c.width = TEX_W; c.height = TEX_H;
  const ctx = c.getContext('2d')!;
  ctx.scale(TEX_W / S_W, TEX_H / S_H);
  const w2p = (wx: number, wz: number): [number, number] => [((wx - PLAN.cx) / PLAN.w + 0.5) * S_W, ((wz - PLAN.cz) / PLAN.h + 0.5) * S_H];
  const m2p = (m: number) => (m / PLAN.w) * S_W;

  // 1 paper + washi fibres
  ctx.fillStyle = PAPER; ctx.fillRect(0, 0, S_W, S_H);
  for (let i = 0; i < 3200; i++) {
    const x = rand() * S_W, y = rand() * S_H, a = rand() * Math.PI, l = 4 + rand() * 16;
    ctx.strokeStyle = rand() > 0.5 ? 'rgba(120,105,85,0.06)' : 'rgba(255,255,250,0.10)';
    ctx.lineWidth = 0.6 + rand();
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
  }

  const line = (pts: [number, number][], w = 2, color = INK, dash: number[] = []) => {
    ctx.strokeStyle = color; ctx.lineWidth = w; ctx.setLineDash(dash); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    pts.forEach(([x, z], i) => { const [px, py] = w2p(x, z); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); });
    ctx.stroke(); ctx.setLineDash([]);
  };
  const rect = (x0: number, z0: number, x1: number, z1: number, w = 2, color = INK, dash: number[] = []) =>
    line([[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]], w, color, dash);
  const poche = (x0: number, z0: number, x1: number, z1: number) => {
    const [a, b] = w2p(Math.min(x0, x1), Math.min(z0, z1)); const [c2, d] = w2p(Math.max(x0, x1), Math.max(z0, z1));
    ctx.fillStyle = INK; ctx.globalAlpha = 0.86; ctx.fillRect(a, b, c2 - a, d - b); ctx.globalAlpha = 1;
  };
  const dot = (x: number, z: number, r: number, color = INK, fill = true) => {
    const [px, py] = w2p(x, z); ctx.beginPath(); ctx.arc(px, py, m2p(r), 0, Math.PI * 2);
    if (fill) { ctx.fillStyle = color; ctx.fill(); } else { ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke(); }
  };
  const text = (s: string, x: number, z: number, size: number, color = INK, align: CanvasTextAlign = 'center', vertical = false) => {
    ctx.fillStyle = color; ctx.font = `${size}px ${FONT}`; ctx.textAlign = align; ctx.textBaseline = 'middle';
    const [px, py] = w2p(x, z);
    if (!vertical) ctx.fillText(s, px, py);
    else [...s].forEach((ch, i) => ctx.fillText(ch, px, py + i * size * 1.12));
  };
  const hatchSteps = (x0: number, x1: number, za: number, zb: number, n: number) => {
    for (let i = 0; i <= n; i++) { const z = za + (zb - za) * (i / n); line([[x0, z], [x1, z]], 1.6); }
    line([[x0, za], [x0, zb]], 1.6); line([[x1, za], [x1, zb]], 1.6);
  };

  const G = L.gate, C = L.corridor, H = L.hall, TR = L.terrace;

  // axis grid (faint dashed) with bubbles
  const axesX = [-11, -8.4, 0, 8.4, 11];
  const axesZ = [12.5, 8.5, 2.6, -4.5, -7.4, -14];
  const zTop = -19.5, xLeft = -16.5;
  axesX.forEach((x, i) => {
    line([[x, zTop + 1], [x, 16]], 1, 'rgba(34,30,26,0.28)', [14, 10]);
    dot(x, zTop, 0.62, INK, false); text('一二三四五'[i], x, zTop, 26);
  });
  axesZ.forEach((z, i) => {
    line([[xLeft + 1, z], [15.5, z]], 1, 'rgba(34,30,26,0.28)', [14, 10]);
    dot(xLeft, z, 0.62, INK, false); text('甲乙丙丁戊己'[i], xLeft, z, 26);
  });

  // courtyard paving (running-bond slabs)
  ctx.globalAlpha = 0.22;
  for (let z = L.court.z0; z <= L.court.z1 - 0.5; z += 0.5) {
    line([[L.court.x0, z], [L.court.x1, z]], 1);
    const off = ((z - L.court.z0) / 0.5) % 2 ? 0.5 : 0;
    for (let x = L.court.x0 + off; x < L.court.x1; x += 1) line([[x, z], [x, z + 0.5]], 1);
  }
  ctx.globalAlpha = 1;
  rect(L.court.x0, L.court.z0, L.court.x1, L.court.z1, 1.6);

  // forecourt plaza edge
  rect(-12, G.z1, 12, 16, 1.2, 'rgba(34,30,26,0.45)', [6, 8]);

  // gate platform + steps + walls + columns
  rect(G.x0 - 0.4, G.z0, G.x1 + 0.4, G.z1, 2.4);
  hatchSteps(L.steps.x0, L.steps.x1, G.z1, L.steps.z1, 3);
  hatchSteps(L.steps.x0, L.steps.x1, G.z0 - 0.9, G.z0, 3);
  for (const s of [-1, 1]) {
    poche(s * G.centerHalf, G.wallZ - 0.18, s * G.sideOpen[0], G.wallZ + 0.18);
    poche(s * G.sideOpen[1], G.wallZ - 0.18, s * G.x1, G.wallZ + 0.18);
    line([[s * G.sideOpen[0], G.wallZ], [s * G.sideOpen[1], G.wallZ]], 1, INK, [4, 5]);
  }
  for (const x of [-7.6, -5.4, -2.1, 2.1, 5.4, 7.6]) { dot(x, G.frontCols, 0.26); dot(x, G.backCols, 0.26); }
  rect(-3.8, G.z0 - 1.0, 3.8, G.z1 + 1.0, 1.2, 'rgba(34,30,26,0.55)', [10, 8]); // roof above (dashed)

  // corridors
  for (const s of [-1, 1]) {
    poche(s * (C.outer - 0.32), C.z0, s * C.outer, C.z1);
    line([[s * C.inner, C.z0], [s * C.inner, C.z1]], 1, 'rgba(34,30,26,0.4)', [4, 6]);
    for (let z = C.z1 - 0.6; z >= C.z0 + 0.2; z -= C.colStep) dot(s * C.inner, z, 0.2);
    line([[s * (C.inner - 0.6), C.z0 - 0.5], [s * (C.inner - 0.6), C.z1 + 0.5]], 1.2, 'rgba(34,30,26,0.5)', [10, 8]);
    for (let z = C.z1 - 1.2; z >= C.z0 + 0.5; z -= 1.5) dot(s * (C.inner - 0.55), z, 0.13, VERM);
    poche(s * (C.outer - 0.4), -15.4, s * C.outer, -5.8);
    text(s < 0 ? '西廊' : '東廊', s * (C.inner + C.outer) / 2 + s * 0.1, 1.2, 40, INK, 'center', true);
  }
  poche(-11, -15.9, 11, -15.5);

  // terrace + steps + balustrade
  rect(TR.x0, TR.z0, TR.x1, TR.z1, 2.4);
  hatchSteps(L.terraceSteps.x0, L.terraceSteps.x1, TR.z1, L.terraceSteps.z1, 6);
  for (const s of [-1, 1]) for (let i = 0; i <= 5; i++) dot(s * (3.4 + i), TR.z1 - 0.25, 0.1);

  // main hall
  poche(H.x0, H.back, H.x1, H.back + 0.36);
  poche(H.x0, H.back, H.x0 + 0.36, H.front);
  poche(H.x1 - 0.36, H.back, H.x1, H.front);
  line([[H.x0, H.front], [H.x1, H.front]], 3);
  for (const x of H.cols) { dot(x, H.verandah, 0.3); dot(x, H.front, 0.26); }
  for (const x of [-4.2, 4.2]) for (const z of [-9.8, -12.2]) dot(x, z, 0.26);
  // door swing arcs (central bay)
  ctx.strokeStyle = INK; ctx.lineWidth = 1.2; ctx.setLineDash([3, 5]);
  for (const s of [-1, 1]) {
    const [px, py] = w2p(s * 1.18, H.front); ctx.beginPath();
    ctx.arc(px, py, m2p(1.18), s < 0 ? -Math.PI / 2 : Math.PI, s < 0 ? 0 : Math.PI * 1.5); ctx.stroke();
  }
  ctx.setLineDash([]);
  rect(-2.2, H.back + 0.1, 2.2, H.back + 1.1, 1.8); // shrine
  rect(-1.8, H.back + 1.4, 1.8, H.back + 2.4, 1.4);
  rect(-1.5, H.back + 2.95, 1.5, H.back + 3.85, 1.4);
  rect(H.x0 - 1.1, H.back - 2.0, H.x1 + 1.1, H.verandah + 0.4, 1.2, 'rgba(34,30,26,0.55)', [10, 8]);

  // 天公爐
  dot(L.burner.x, L.burner.z, 0.66, INK, false);
  rect(L.burner.x - 0.9, L.burner.z - 0.9, L.burner.x + 0.9, L.burner.z + 0.9, 1.6);
  rect(L.burner.x - 0.72, L.burner.z - 0.72, L.burner.x + 0.72, L.burner.z + 0.72, 1.2);
  for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2 + Math.PI / 2; dot(L.burner.x + Math.cos(a) * 0.42, L.burner.z + Math.sin(a) * 0.42, 0.08); }

  // tree canopy (ink wash circle) + bamboo strokes
  {
    const [px, py] = w2p(L.tree.x, L.tree.z);
    const g = ctx.createRadialGradient(px, py, 0, px, py, m2p(2.6));
    g.addColorStop(0, 'rgba(34,30,26,0.10)'); g.addColorStop(0.8, 'rgba(34,30,26,0.06)'); g.addColorStop(1, 'rgba(34,30,26,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(px, py, m2p(2.6), 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(34,30,26,0.55)'; ctx.lineWidth = 1.4; ctx.beginPath();
    for (let a = 0; a <= Math.PI * 2 + 0.01; a += 0.12) { const r = m2p(2.3 + Math.sin(a * 7) * 0.18 + rand() * 0.1); ctx.lineTo(px + Math.cos(a) * r, py + Math.sin(a) * r); }
    ctx.stroke(); dot(L.tree.x, L.tree.z, 0.2); dot(L.tree.x, L.tree.z, 0.75, INK, false);
  }
  for (const [x, z] of BAMBOO_CLUMPS) for (let i = 0; i < 7; i++) {
    const a = rand() * Math.PI * 2, r = rand() * 0.6; const cx = x + Math.cos(a) * r, cz = z + Math.sin(a) * r;
    line([[cx - 0.18, cz + 0.1], [cx + 0.18, cz - 0.1]], 1.6, 'rgba(34,30,26,0.6)');
  }

  // labels
  text('正 殿', 0, -10.4 - 0.4, 64);
  text('月台', -6.2, -5.2, 32);
  text('天公爐', 2.5, L.burner.z + 0.1, 30, INK, 'left');
  text('廟 埕', 0, 6.1, 52);
  text('三川門', 0, G.wallZ + 1.2, 34);
  text('石階', 5.6, 13.6, 28);

  // dimension chains
  const dimH = (x0: number, x1: number, z: number, label: string) => {
    line([[x0, z], [x1, z]], 1.4);
    for (const x of [x0, x1]) line([[x - 0.25, z + 0.25], [x + 0.25, z - 0.25]], 2.4);
    line([[x0, z - 0.5], [x0, z + 0.5]], 1); line([[x1, z - 0.5], [x1, z + 0.5]], 1);
    text(label, (x0 + x1) / 2, z - 0.6, 24);
  };
  const dimV = (z0: number, z1: number, x: number, label: string) => {
    line([[x, z0], [x, z1]], 1.4);
    for (const z of [z0, z1]) line([[x - 0.25, z + 0.25], [x + 0.25, z - 0.25]], 2.4);
    ctx.save(); const [px, py] = w2p(x + 0.6, (z0 + z1) / 2); ctx.translate(px, py); ctx.rotate(Math.PI / 2);
    ctx.font = `24px ${FONT}`; ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.fillText(label, 0, 0); ctx.restore();
  };
  dimH(-11, 11, 17.4, '二十二公尺');
  dimH(-7.5, 7.5, -17.2, '十五公尺');
  dimV(-15.9, 14.3, 13.6, '三十公尺');
  dimV(-4.5, 8.5, 12.4, '十三');

  // north arrow
  {
    const [px, py] = w2p(-13.6, 14.2);
    ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(px, py, 34, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(px, py - 46); ctx.lineTo(px - 10, py + 20); ctx.lineTo(px, py + 10); ctx.lineTo(px + 10, py + 20); ctx.closePath(); ctx.fillStyle = INK; ctx.fill();
    text('北', -13.6, 12.4, 26);
  }

  // margin figures (right): FIG.01 swallowtail ridge elevation, FIG.02 censer, FIG.03 lantern
  const figX = 22.5;
  const fig = (n: string, title: string, z: number, draw: (ox: number, oy: number, s: number) => void) => {
    const [ox, oy] = w2p(figX, z);
    draw(ox, oy, m2p(1));
    text(`${n}　${title}`, figX, z + 3.0, 26, INK);
    line([[figX - 4, z + 3.6], [figX + 4, z + 3.6]], 1, 'rgba(34,30,26,0.4)');
  };
  ctx.lineWidth = 2;
  fig('圖一', '燕尾脊', -12.5, (ox, oy, s) => {
    ctx.strokeStyle = INK; ctx.lineWidth = 2.2; ctx.beginPath();
    ctx.moveTo(ox - 4.5 * s, oy + 1.5 * s); ctx.quadraticCurveTo(ox - 2.5 * s, oy - 0.2 * s, ox, oy - 0.4 * s);
    ctx.quadraticCurveTo(ox + 2.5 * s, oy - 0.2 * s, ox + 4.5 * s, oy + 1.5 * s); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(ox - 3.6 * s, oy - 0.7 * s); ctx.lineTo(ox + 3.6 * s, oy - 0.7 * s); ctx.stroke();
    for (const sx of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(ox + sx * 3.4 * s, oy - 0.7 * s);
      ctx.bezierCurveTo(ox + sx * 4.4 * s, oy - 0.8 * s, ox + sx * 4.8 * s, oy - 1.4 * s, ox + sx * 5.0 * s, oy - 2.4 * s); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(ox + sx * 3.4 * s, oy - 0.55 * s);
      ctx.bezierCurveTo(ox + sx * 4.5 * s, oy - 0.6 * s, ox + sx * 5.1 * s, oy - 1.1 * s, ox + sx * 5.5 * s, oy - 2.0 * s); ctx.stroke();
    }
    ctx.lineWidth = 1.2; for (let i = -6; i <= 6; i++) { ctx.beginPath(); ctx.moveTo(ox + i * 0.5 * s, oy - 0.5 * s); ctx.lineTo(ox + i * 0.62 * s, oy + 1.3 * s); ctx.stroke(); }
  });
  fig('圖二', '天公爐', -3.0, (ox, oy, s) => {
    ctx.strokeStyle = INK; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(ox - 1.4 * s, oy + 0.2 * s); ctx.quadraticCurveTo(ox - 1.5 * s, oy + 1.6 * s, ox, oy + 1.7 * s);
    ctx.quadraticCurveTo(ox + 1.5 * s, oy + 1.6 * s, ox + 1.4 * s, oy + 0.2 * s); ctx.closePath(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(ox - 1.0 * s, oy + 0.2 * s); ctx.quadraticCurveTo(ox - 0.6 * s, oy - 0.8 * s, ox, oy - 1.6 * s);
    ctx.quadraticCurveTo(ox + 0.6 * s, oy - 0.8 * s, ox + 1.0 * s, oy + 0.2 * s); ctx.stroke();
    for (const sx of [-1, 0, 1]) { ctx.beginPath(); ctx.moveTo(ox + sx * 0.9 * s, oy + 1.6 * s); ctx.lineTo(ox + sx * 1.0 * s, oy + 2.4 * s); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(34,30,26,0.45)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(ox, oy - 1.8 * s); ctx.bezierCurveTo(ox + 0.6 * s, oy - 2.5 * s, ox - 0.5 * s, oy - 3.0 * s, ox + 0.2 * s, oy - 3.8 * s); ctx.stroke();
  });
  fig('圖三', '紅燈籠', 6.0, (ox, oy, s) => {
    ctx.strokeStyle = INK; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(ox, oy, 1.1 * s, 1.5 * s, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(154,58,42,0.25)'; ctx.fill();
    for (const r of [0.45, 0.85]) { ctx.beginPath(); ctx.ellipse(ox, oy, r * s, 1.5 * s, 0, 0, Math.PI * 2); ctx.lineWidth = 1; ctx.stroke(); }
    ctx.lineWidth = 2; ctx.strokeRect(ox - 0.55 * s, oy - 1.75 * s, 1.1 * s, 0.25 * s); ctx.strokeRect(ox - 0.55 * s, oy + 1.5 * s, 1.1 * s, 0.25 * s);
    ctx.beginPath(); ctx.moveTo(ox, oy - 1.75 * s); ctx.lineTo(ox, oy - 3 * s); ctx.moveTo(ox, oy + 1.75 * s); ctx.lineTo(ox, oy + 2.8 * s); ctx.stroke();
  });

  // title cartouche + vermilion seal (bottom-right)
  {
    const x0 = 15.2, z0 = 13.0, x1 = 27.6, z1 = 18.8;
    rect(x0, z0, x1, z1, 2.4); rect(x0 + 0.25, z0 + 0.25, x1 - 0.25, z1 - 0.25, 1);
    text('靜檐　平面圖', x0 + 1.0, z0 + 1.5, 46, INK, 'left');
    text('比例　一比二百　　單位　公尺', x0 + 1.0, z0 + 3.2, 24, INK, 'left');
    text('丙午年冬　墨線初稿', x0 + 1.0, z0 + 4.6, 24, 'rgba(34,30,26,0.7)', 'left');
    const [sx, sy] = w2p(x1 - 2.6, z0 + 1.0);
    const sz = m2p(2.0);
    ctx.fillStyle = VERM; ctx.globalAlpha = 0.9; ctx.fillRect(sx, sy, sz, sz); ctx.globalAlpha = 1;
    ctx.fillStyle = PAPER; ctx.font = `${sz * 0.4}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('靜', sx + sz * 0.5, sy + sz * 0.3); ctx.fillText('檐', sx + sz * 0.5, sy + sz * 0.72);
    // seal texture: knock out specks
    for (let i = 0; i < 90; i++) { ctx.fillStyle = PAPER; ctx.globalAlpha = 0.5; ctx.fillRect(sx + rand() * sz, sy + rand() * sz, 2 + rand() * 3, 1 + rand() * 2); }
    ctx.globalAlpha = 1;
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false;
  tex.anisotropy = maxAniso;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}

export const BAMBOO_CLUMPS: [number, number][] = [
  [-7.1, -3.7], [7.1, 7.0],
  [-12.9, -9.5], [-12.6, -13.0], [12.8, -10.8], [12.7, -7.2],
  [-5.5, -16.8], [3.5, -16.9], [9.0, -16.6],
];

// ---------------------------------------------------------------------------
// Animated wet-ink / tarashikomi reveal + komorebi sunlight floor shader (bpFloorMat)
// ---------------------------------------------------------------------------
export function createFloorplanPlane(tex: THREE.Texture) {
  const uniforms = {
    uTex: { value: tex },
    uDraw: { value: 0 },
    uTime: { value: 0 },
    uSun: { value: 1 },
    uPaper: { value: new THREE.Color(PAPER) },
    uCenter: { value: new THREE.Vector2(PLAN.cx, PLAN.cz) },
    uSize: { value: new THREE.Vector2(PLAN.w, PLAN.h) },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */`
      varying vec3 vWorldPos;
      void main(){ vec4 w = modelMatrix * vec4(position,1.0); vWorldPos = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */`
      uniform sampler2D uTex; uniform float uDraw, uTime, uSun; uniform vec3 uPaper; uniform vec2 uCenter, uSize;
      varying vec3 vWorldPos;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
        return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      float inkFbm(vec2 p){ float s=0.0,a=0.5; for(int i=0;i<5;i++){ s+=a*n2(p); p*=2.02; a*=0.5;} return s; }
      void main(){
        vec2 wp = vWorldPos.xz;
        vec2 uv = (wp - uCenter) / uSize + 0.5;
        vec3 blankPaper = uPaper * (0.985 + 0.03 * inkFbm(wp * 0.9));
        vec3 tex = blankPaper;
        if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) {
          vec3 t = texture2D(uTex, uv).rgb;
          float edge = smoothstep(0.0, 0.03, uv.x) * smoothstep(1.0, 0.97, uv.x) * smoothstep(0.0, 0.03, uv.y) * smoothstep(1.0, 0.97, uv.y);
          tex = mix(blankPaper, t, edge);
        }
        float nMacro = inkFbm(wp * 0.11 + vec2(uTime * 0.05, -uTime * 0.07));
        float nMid   = inkFbm(wp * 0.36 + vec2(-uTime * 0.08, uTime * 0.11));
        float nFine  = inkFbm(wp * 1.25 + vec2(uTime * 0.04, 0.0));
        // diagonal sweep from top-left (-X,-Z) to bottom-right (+X,+Z)
        float diagBase = clamp((wp.x + 26.0) / 52.0 * 0.56 + (wp.y + 21.0) / 40.0 * 0.44, -0.18, 1.25);
        float d = diagBase + (nMacro - 0.5) * 0.145 + (nMid - 0.5) * 0.052 + (nFine - 0.5) * 0.018;
        float sweep = mix(-0.08, 1.18, uDraw);
        float reveal = 1.0 - smoothstep(sweep - 0.068, sweep + 0.012, d);
        float activeWin    = smoothstep(0.01, 0.08, uDraw) * (1.0 - smoothstep(0.92, 1.0, uDraw));
        float dampLead     = exp(-pow((d - (sweep + 0.042)) * 14.0, 2.0)) * activeWin * (0.5 + 0.6 * nMid);
        float waterBackrun = exp(-pow((d - (sweep - 0.022)) * 13.5, 2.0)) * activeWin * (0.45 + 0.85 * nMacro);
        float sumiMeniscus = exp(-pow((d - (sweep - 0.005)) * 38.0, 2.0)) * activeWin * (0.45 + 0.72 * nFine);
        float roseWash     = exp(-pow((d - (sweep + 0.012)) * 26.0, 2.0)) * activeWin * (0.42 + 0.68 * nMid);
        vec3 uninked = blankPaper * (1.0 - dampLead * 0.068);
        vec3 col = mix(uninked, tex, reveal);
        col = mix(col, vec3(0.54, 0.535, 0.52), clamp(waterBackrun * 0.38, 0.0, 0.42));
        col = mix(col, vec3(0.78, 0.50, 0.40), clamp(roseWash * 0.22, 0.0, 0.3));
        col = mix(col, vec3(0.20, 0.185, 0.17), clamp(sumiMeniscus * 0.36, 0.0, 0.40));
        // soft diagonal late-afternoon light + swaying leaf shadows (very restrained)
        vec2 sunDir = normalize(vec2(0.66, 0.75));
        vec2 sunPerp = vec2(-sunDir.y, sunDir.x);
        float perpC = dot(wp - vec2(-2.0, 0.0), sunPerp);
        float alongC = dot(wp - vec2(-2.0, 0.0), sunDir);
        float beam = smoothstep(-26.0, -8.0, perpC + sin(uTime * 0.36) * 0.8) * (1.0 - smoothstep(10.0, 26.0, perpC + sin(uTime * 0.36) * 0.8));
        vec2 sway = vec2(sin(uTime * 0.64 + alongC * 0.05) * 0.26, cos(uTime * 0.50 + perpC * 0.06) * 0.18);
        float canopy = inkFbm(vec2(perpC * 0.16, alongC * 0.09) * 1.45 + sway * 0.6);
        float houseClear = smoothstep(14.0, 24.0, length(wp * vec2(0.9, 0.75)));
        float leafShadow = smoothstep(0.42, 0.74, canopy) * (0.25 + 0.6 * houseClear);
        float lit = clamp(beam * (1.0 - leafShadow * 0.58), 0.0, 1.0);
        col *= mix(vec3(1.0), mix(vec3(0.90, 0.895, 0.905), vec3(1.06, 1.04, 0.99), lit), uSun);
        col *= (1.0 - leafShadow * (0.04 + 0.05 * beam) * uSun);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
    fog: false,
  });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), mat);
  plane.rotation.x = -Math.PI / 2;
  plane.position.y = -0.004;
  plane.renderOrder = -1;

  const shadowMat = new THREE.ShadowMaterial({ color: '#2b2218', transparent: true, opacity: 0.0, depthWrite: false });
  const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(PLAN.w * 1.6, PLAN.h * 1.6), shadowMat);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.set(PLAN.cx, -0.0012, PLAN.cz);
  shadowPlane.receiveShadow = true;
  shadowPlane.renderOrder = 1;
  return { plane, mat, uniforms, shadowPlane, shadowMat };
}
