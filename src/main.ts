import './style.css';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createMaterials, introU } from './materials';
import { buildTemple, type FoldGroup } from './scene/temple';
import { buildFlora } from './scene/flora';
import { createFloorplanTexture, createFloorplanPlane } from './scene/floorplan';
import { createSky, createHills, createLights, MOODS, blendMood, cloneMood, type Mood } from './scene/env';
import { createSmoke } from './scene/smoke';
import { worldUV } from './scene/geo';
import { createPost } from './post';
import { SCROLL_KEYFRAMES, sampleScrollCamera, getIntroCamera, INTRO_DRAW, INTRO_END, type CamSample } from './tour';
import { Ambience } from './audio';
import { Explorer, JUMPS, type Pose } from './explore';

const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp, smooth = THREE.MathUtils.smoothstep;
const mobile = matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 600;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const params = new URLSearchParams(location.search);
const skipIntro = params.get('skipIntro') === '1';

function easeFold(u: number) {
  const c = clamp(u, 0, 1);
  if (c <= 0) return 0;
  if (c >= 1) return 1;
  const base = 1 - Math.pow(1 - c, 3.2);
  const snap = Math.sin(c * Math.PI * 1.15) * Math.pow(1 - c, 2.2) * 0.045;
  return clamp(base + snap, 0, 1.015);
}
function setFoldHinge(g: FoldGroup, u: number) {
  const p = g.pivot;
  if (u <= 0.001) { p.visible = false; p.rotation.set(0, 0, 0); return; }
  p.visible = true;
  p.rotation.set(0, 0, 0);
  const f = easeFold(u);
  if (g.axis === 'x') p.rotation.x = lerp(g.startAng, 0, f);
  else p.rotation.z = lerp(g.startAng, 0, f);
}
const easeOutBack = (x: number) => { const t = clamp(x, 0, 1); const c1 = 1.5, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };

async function loadFonts() {
  try {
    await Promise.race([
      Promise.all([
        document.fonts.load('48px "LXGW WenKai TC"', '檐下清風留古意爐前細煙證初心合境平安清淨靜心神恩廣被靜檐平面圖比例一二三四五甲乙丙丁戊己正殿月台天公爐廟埕三川門石階東西廊北公尺十圖燕尾脊紅燈籠丙午年冬墨線初稿心安處單位'),
        document.fonts.load('700 48px "LXGW WenKai TC"', '檐下清風留古意爐前細煙證初心合境平安清淨靜心墨線成殿廟埕石階天公爐畔正殿微光靜心片刻'),
      ]),
      new Promise(r => setTimeout(r, 2600)),
    ]);
  } catch { /* fall back to serif */ }
}

async function boot() {
  // fonts load in parallel with scene construction (they used to block boot for up to 2.6 s)
  const fontsP = loadFonts().then(() => performance.mark('fonts'));
  const nextTask = () => new Promise<void>(r => setTimeout(r, 0)); // let the loading veil paint between heavy sync stages
  const host = document.getElementById('viewport')!;
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  let dpr = Math.min(devicePixelRatio, mobile ? 1.25 : 1.5);
  renderer.setPixelRatio(dpr);
  renderer.setSize(innerWidth, innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; // applied in the post pass (blended with paper-exact output)
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  host.appendChild(renderer.domElement);
  performance.mark('renderer');

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2('#ebe4d6', 0.003);
  const camera = new THREE.PerspectiveCamera(36, innerWidth / innerHeight, 0.1, 900);
  {
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0;
    pm.dispose();
  }
  performance.mark('pmrem');

  await nextTask();
  const mats = createMaterials(mobile);
  performance.mark('materials');
  await nextTask();
  const temple = buildTemple(mats, mobile);
  performance.mark('temple');
  scene.add(temple.root);
  const flora = buildFlora(mats, temple.root, mobile);
  const folds = [...temple.folds, ...flora.folds];
  performance.mark('flora');
  await nextTask();

  // ground: forecourt + courtyard stone, earth beyond (discard ahead of the wavefront)
  const earthG = worldUV(new THREE.PlaneGeometry(700, 700).rotateX(-Math.PI / 2));
  const earth = new THREE.Mesh(earthG, mats.earth);
  earth.receiveShadow = true;
  scene.add(earth);
  const plazaG = worldUV(new THREE.PlaneGeometry(40, 60).rotateX(-Math.PI / 2).translate(0, 0.006, 6));
  mats.courtGround.polygonOffset = true; mats.courtGround.polygonOffsetFactor = -1; mats.courtGround.polygonOffsetUnits = -2;
  const plaza = new THREE.Mesh(plazaG, mats.courtGround);
  plaza.receiveShadow = true;
  scene.add(plaza);

  const planTex = createFloorplanTexture(mobile, renderer.capabilities.getMaxAnisotropy());
  performance.mark('floorplan');
  const plan = createFloorplanPlane(planTex);
  scene.add(plan.plane, plan.shadowPlane);

  const sky = createSky();
  scene.add(sky.mesh);
  const hills = createHills();
  scene.add(hills.group);
  const lights = createLights(scene, mobile);
  const smoke = createSmoke(temple.smokeOrigins, mobile ? 70 : 160);
  scene.add(smoke.points);

  const post = createPost(renderer, mobile);
  performance.mark('post');
  const ambience = new Ambience();
  performance.mark('ambience');

  // ---------------- DOM ----------------
  const body = document.body;
  const chapters = [...document.querySelectorAll<HTMLElement>('.sw-chapter')];
  const cards = chapters.map(c => c.querySelector<HTMLElement>('.sw-card')!);
  const railBtns = [...document.querySelectorAll<HTMLButtonElement>('#sw-rail button')];
  const heroInner = document.querySelector<HTMLElement>('.sw-hero-inner')!;
  const heroScrim = document.querySelector<HTMLElement>('.hero-scrim')!;
  const cue = document.querySelector<HTMLElement>('.scroll-cue')!;
  const pill = document.getElementById('intro-pill')!;
  const phaseEl = document.getElementById('intro-phase')!;
  const btnSound = document.getElementById('btn-sound')!;
  const btnExplore = document.getElementById('btn-explore')!;
  const exploreHint = document.getElementById('explore-hint')!;

  const maxScroll = () => Math.max(1, document.documentElement.scrollHeight - innerHeight);
  const center = (i: number) => {
    if (i < 0) return 0;
    if (i === chapters.length - 1) return maxScroll();
    const s = chapters[i];
    return clamp(s.offsetTop + (s.offsetHeight - innerHeight) * 0.5, 0, maxScroll());
  };
  function readScroll() {
    const sy = scrollY;
    const c0 = center(0);
    const intro = INTRO_DRAW + clamp(sy / Math.max(1, c0), 0, 1) * (INTRO_END - INTRO_DRAW);
    let p = 0;
    const cs = chapters.map((_, i) => center(i));
    const last = cs.length - 1;
    if (sy >= cs[last]) p = 1;
    else if (sy > cs[0]) {
      for (let i = 0; i < last; i++) if (sy >= cs[i] && sy <= cs[i + 1]) {
        const lt = clamp((sy - cs[i]) / Math.max(1, cs[i + 1] - cs[i]), 0, 1);
        const eased = lt * lt * (3 - 2 * lt);
        p = (i + lerp(lt, eased, 0.35)) / last;
        break;
      }
    }
    return { intro, p };
  }

  let scrollAnim = 0;
  function scrollToY(y: number, dur: number) {
    cancelAnimationFrame(scrollAnim);
    if (reduced || dur <= 0) { window.scrollTo(0, y); return; }
    const y0 = scrollY, t0 = performance.now();
    const step = () => {
      const u = clamp((performance.now() - t0) / dur, 0, 1);
      const e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
      window.scrollTo(0, lerp(y0, y, e));
      if (u < 1) scrollAnim = requestAnimationFrame(step);
    };
    step();
  }
  const stopAnim = () => cancelAnimationFrame(scrollAnim);
  addEventListener('wheel', stopAnim, { passive: true });
  addEventListener('touchstart', stopAnim, { passive: true });
  function goToChapter(i: number) {
    const y = center(i);
    const dist = Math.abs(y - scrollY);
    scrollToY(y, clamp(dist / innerHeight * 650, 900, 4200));
  }
  document.querySelectorAll<HTMLElement>('[data-goto]').forEach(el => el.addEventListener('click', e => {
    e.preventDefault();
    if (mode === 'explore') { exitExplore(); return; }
    goToChapter(parseInt(el.dataset.goto!, 10));
  }));
  document.getElementById('btn-unfold')!.addEventListener('click', () => scrollToY(center(0), 5200));
  document.getElementById('btn-skip')!.addEventListener('click', () => { window.scrollTo(0, center(0)); snapNext = true; });

  async function toggleSound() {
    const on = await ambience.toggle();
    btnSound.textContent = on ? '聲音 · 開' : '聲音 · 靜';
    btnSound.setAttribute('aria-pressed', String(on));
  }
  btnSound.addEventListener('click', toggleSound);
  document.querySelectorAll<HTMLButtonElement>('.card-toggle').forEach(t => t.addEventListener('click', () => {
    const card = t.closest('.sw-card')!;
    const collapsed = card.classList.toggle('collapsed');
    t.textContent = collapsed ? '＋' : '－';
    t.setAttribute('aria-expanded', String(!collapsed));
    t.setAttribute('aria-label', collapsed ? '展開說明' : '收合說明');
  }));

  // ---------------- free exploration ----------------
  let mode: 'scroll' | 'explore' = 'scroll';
  const explorer = new Explorer(renderer.domElement, camera, scene, temple.shrine.bounds);
  const tourPose: Pose = { pos: new THREE.Vector3(), target: new THREE.Vector3(), fov: 40 };
  let hintTimer = 0;
  const chapterStart = [0, 1, 2, 4, 1]; // which jump point each tour chapter hands over to
  function setExploreUI(on: boolean) {
    document.documentElement.classList.toggle('exploring', on);
    body.classList.toggle('exploring', on);
    btnExplore.setAttribute('aria-pressed', String(on));
    btnExplore.textContent = on ? '返回導覽' : '自由探索';
  }
  function enterExplore() {
    if (mode === 'explore') return;
    if (introT < INTRO_END - 0.01) { window.scrollTo(0, center(0)); snapNext = true; introT = INTRO_END; }
    mode = 'explore';
    setExploreUI(true);
    const ch = clamp(Math.round(prog * (chapters.length - 1)), 0, chapters.length - 1);
    explorer.enter({ pos: camera.position.clone(), target: curTarget.clone(), fov: camera.fov }, JUMPS[chapterStart[ch]].pose());
    exploreHint.classList.add('show');
    clearTimeout(hintTimer);
    hintTimer = window.setTimeout(() => exploreHint.classList.remove('show'), 7000);
  }
  function exitExplore() {
    if (mode !== 'explore' || explorer.state === 'leaving') return;
    exploreHint.classList.remove('show');
    body.classList.add('explore-leaving');
    explorer.leave(() => tourPose, () => {
      mode = 'scroll';
      curPos.copy(camera.position); curTarget.copy(explorer.lookTarget); curFov = camera.fov;
      setExploreUI(false);
      body.classList.remove('explore-leaving');
    });
  }
  btnExplore.addEventListener('click', () => (mode === 'explore' ? exitExplore() : enterExplore()));
  document.querySelectorAll<HTMLButtonElement>('[data-jump]').forEach(el => el.addEventListener('click', () => explorer.jump(JUMPS[parseInt(el.dataset.jump!, 10)].pose())));
  document.querySelectorAll<HTMLElement>('[data-action]').forEach(el => el.addEventListener('click', () => {
    if (el.dataset.action === 'sound') { if (!ambience.enabled) toggleSound(); else ambience.bell(0.9); }
    if (el.dataset.action === 'orbit') enterExplore();
  }));

  addEventListener('keydown', e => {
    if ((e.target as HTMLElement).closest('input,textarea')) return;
    const k = e.key.toLowerCase();
    if (k === 'escape' && mode === 'explore') exitExplore();
    else if (k === 'f' || k === 'o') (mode === 'explore' ? exitExplore() : enterExplore());
    else if (k === 'h') body.classList.toggle('hud-hidden');
    else if (k === 'r' && mode === 'scroll') goToChapter(-1);
    else if (k === 'm') toggleSound();
  });

  // pointer parallax
  const ptr = new THREE.Vector2(), ptrS = new THREE.Vector2();
  addEventListener('pointermove', e => { ptr.set(e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1); });

  // ---------------- state ----------------
  let introT = skipIntro ? INTRO_END : INTRO_DRAW, prog = 0;
  let snapNext = true;
  const override: { intro: number | null; p: number | null; cam: number[] | null } = { intro: null, p: null, cam: null };
  const mood: Mood = cloneMood(MOODS.paper);
  const moodList = [MOODS.paper, MOODS.dusk, MOODS.bluehour, MOODS.night];
  const curPos = new THREE.Vector3(), curTarget = new THREE.Vector3();
  let curFov = 36;
  const tour: CamSample = { pos: new THREE.Vector3(), target: new THREE.Vector3(), fov: 40, aperture: 0, focus: 20 };
  const goal: CamSample = { pos: new THREE.Vector3(), target: new THREE.Vector3(), fov: 40, aperture: 0, focus: 20 };
  const up = new THREE.Vector3(0, 1, 0);
  let aperture = 0, focus = 30;
  let readyAt = -1;
  const mA = new THREE.Matrix4(), mB = new THREE.Matrix4(), mC = new THREE.Matrix4();
  const zeroM = new THREE.Matrix4().makeScale(0, 0, 0);
  const mS = new THREE.Matrix4(), eul = new THREE.Euler();
  const lanternMats = temple.lanterns.base.map(() => new THREE.Matrix4());
  const sunDir = new THREE.Vector3();
  let exploreDoor = 0;
  let frame = 0, lastShadowSig = '', lastBellCh = -1, lastBellAt = 0, lastChapter = -1;

  if (skipIntro) requestAnimationFrame(() => window.scrollTo(0, center(0)));

  (window as unknown as { __sceneDebug: unknown }).__sceneDebug = {
    setIntroTime(t: number) { override.intro = t; override.p = 0; snapNext = true; },
    setProgress(p: number) { override.intro = INTRO_END; override.p = p; snapNext = true; },
    clear() { override.intro = override.p = null; override.cam = null; snapNext = true; },
    cam(px: number, py: number, pz: number, tx: number, ty: number, tz: number, fov = 40, prog = -1) { override.intro = INTRO_END; if (prog >= 0) override.p = prog; override.cam = [px, py, pz, tx, ty, tz, fov]; snapNext = true; },
    chapter(i: number) { override.intro = override.p = null; window.scrollTo(0, center(i)); snapNext = true; },
    meshes: () => {
      const out: [string, number][] = [];
      scene.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && m.geometry) { const g = m.geometry; const n = (g.index ? g.index.count : g.attributes.position.count) / 3 * ((m as THREE.InstancedMesh).isInstancedMesh ? (m as THREE.InstancedMesh).count : 1); out.push([`${m.name || m.type}:${(Array.isArray(m.material) ? 'multi' : m.material.type)}`, Math.round(n)]); } });
      return out.sort((a, b) => b[1] - a[1]).slice(0, 25);
    },
    explore: (j = -1) => { if (j < 0) { if (mode === 'explore') exitExplore(); else enterExplore(); } else if (mode === 'explore') explorer.jump(JUMPS[j].pose()); else enterExplore(); },
    walk: (x: number, z: number, yaw: number, pitch = 0) => { explorer.pos.set(x, 0, z); explorer.yaw = yaw; explorer.pitch = pitch; },
    info: () => ({ introT, prog, mode, statue: temple.shrine.statue.userData.loaded ?? false, explore: explorer.state, programs: renderer.info.programs?.length ?? 0, textures: renderer.info.memory.textures, calls: post.stats.calls, tris: post.stats.tris, mobile, dpr }),
  };

  function moodAt(intro: number, p: number) {
    const realW = smooth(intro, 3.12, 4.6);
    let m: number;
    if (intro < INTRO_END - 0.01 || p <= 0) m = realW;
    else {
      const stops = [[0, 1.0], [0.25, 1.3], [0.5, 1.8], [0.75, 2.25], [1.0, 2.9]];
      m = 1;
      for (let i = 0; i < stops.length - 1; i++) if (p >= stops[i][0] && p <= stops[i + 1][0]) {
        const u = (p - stops[i][0]) / (stops[i + 1][0] - stops[i][0]);
        m = lerp(stops[i][1], stops[i + 1][1], u * u * (3 - 2 * u));
      }
    }
    const i0 = Math.min(moodList.length - 2, Math.floor(m));
    blendMood(moodList[i0], moodList[i0 + 1], clamp(m - i0, 0, 1), mood);
    return realW;
  }

  function applyIntro(t: number, drawT: number, time: number) {
    plan.uniforms.uDraw.value = drawT;
    for (const f of folds) setFoldHinge(f, (t - f.t0) / (f.t1 - f.t0));
    introU.uIntroWave.value = t < 3.12 ? -1000 : lerp(-12, 52, smooth(t, 3.12, 4.35));
    introU.uIntroPaper.value = 1 - smooth(t, 4.0, 4.4);
    plan.plane.visible = t < 4.45;
    plan.shadowMat.opacity = 0.3 * (1 - smooth(t, 3.0, 3.9));
    plan.shadowPlane.visible = plan.shadowMat.opacity > 0.002;
    post.uniforms.uInk.value = smooth(t, 1.9, 2.4) * (1 - smooth(t, 3.4, 4.2));
    flora.update(t, time);
    // lanterns pop in along their rows, then sway gently
    const L = temple.lanterns;
    const wind = reduced ? 0.25 : 1;
    const lm = lanternMats;
    L.base.forEach((b, i) => {
      const pop = easeOutBack((t - 4.6 - b.order * 0.22) / 0.55);
      if (pop <= 0.001) { lm[i].copy(zeroM); return; }
      const ax = Math.sin(time * 0.7 + b.phase) * 0.03 * wind, az = Math.cos(time * 0.55 + b.phase * 1.3) * 0.026 * wind;
      mA.makeTranslation(b.x, b.y + 1.12, b.z);
      mB.makeRotationFromEuler(eul.set(ax, b.phase, az));
      mC.makeTranslation(0, -1.12, 0).multiply(mS.makeScale(pop, pop, pop));
      lm[i].copy(mA).multiply(mB).multiply(mC);
    });
    for (const { mesh, ids } of L.meshes) ids.forEach((id, slot) => mesh.setMatrixAt(slot, lm[id]));
    for (const { mesh } of L.meshes) mesh.instanceMatrix.needsUpdate = true;
    smoke.uniforms.uAmount.value = smooth(t, 5.0, 6.6);
  }

  function resize() {
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    const s = renderer.getDrawingBufferSize(new THREE.Vector2());
    post.setSize(s.x, s.y);
    smoke.uniforms.uScale.value = s.y * 0.9;
  }
  addEventListener('resize', resize);
  resize();

  // adaptive quality: if the frame rate stays low, step the render resolution down (never under 0.7)
  const adaptive = !navigator.webdriver && params.get('hq') !== '1';
  let perfAcc = 0, perfN = 0, perfCool = 0;
  function adaptQuality(dt: number) {
    if (!adaptive) return;
    perfAcc += dt; perfN++;
    if (perfCool > 0) { perfCool -= dt; perfAcc = 0; perfN = 0; return; }
    if (perfN < 90) return;
    const fps = perfN / perfAcc;
    perfAcc = 0; perfN = 0;
    if (fps < 34 && dpr > 0.7) {
      dpr = Math.max(0.7, dpr - 0.2);
      renderer.setPixelRatio(dpr);
      resize();
      perfCool = 2;
    }
  }

  // ---- warm-up behind the paper veil: wait for the statue, compile every shader, upload every texture ----
  // (hidden fold groups / the statue are not drawn until later in the intro; without this their shader
  // compile + 16 MB texture upload land in a single frame mid-scroll and the camera glide hitches)
  {
    const statue = temple.shrine.statue;
    await Promise.race([statue.userData.ready as Promise<void>, new Promise(r => setTimeout(r, 9000))]);
    performance.mark('statue');
    const hidden: THREE.Object3D[] = [];
    scene.traverse(o => { if (!o.visible) { hidden.push(o); o.visible = true; } });
    statue.traverse(o => { const mt = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (mt?.map) renderer.initTexture(mt.map); });
    try { await renderer.compileAsync(scene, camera); } catch { /* compile on first draw instead */ }
    performance.mark('compiled');
    renderer.shadowMap.needsUpdate = true;
    post.render(scene, camera);
    renderer.getContext().finish();
    for (const o of hidden) o.visible = false;
    performance.mark('warm');
    await fontsP;
  }

  const timer = new THREE.Timer();
  function tick(ts?: number) {
    timer.update(ts);
    const rawDt = timer.getDelta();
    const dt = Math.min(0.05, rawDt);
    if (frame > 120 && document.visibilityState === 'visible') adaptQuality(Math.min(0.25, rawDt));
    const time = timer.getElapsed();
    frame++;
    introU.uTime.value = time;
    introU.uWind.value = reduced ? 0.3 : 1;
    plan.uniforms.uTime.value = time;
    sky.uniforms.uTime.value = time;
    smoke.uniforms.uTime.value = time;
    smoke.uniforms.uSpeed.value = reduced ? 0.6 : 1;
    post.uniforms.uTime.value = time;

    // ---- scroll targets + damping ----
    const s = readScroll();
    const tIntro = override.intro ?? s.intro;
    const tP = override.p ?? s.p;
    const k = snapNext || reduced ? 1 : 1 - Math.exp(-dt * 4.2);
    introT = lerp(introT, tIntro, k);
    prog = lerp(prog, tP, snapNext || reduced ? 1 : 1 - Math.exp(-dt * 5.5));
    if (Math.abs(introT - tIntro) < 1e-4) introT = tIntro;

    // Act 1 wet-ink sweep is time-based (plays on load), then scroll scrubs Acts 2–4
    const since = readyAt < 0 ? 0 : time - readyAt;
    let drawT = reduced || skipIntro ? 1 : clamp(since / 1.6, 0, 1);
    if (override.intro !== null) drawT = clamp(override.intro / INTRO_DRAW, 0, 1);
    if (introT > INTRO_DRAW + 0.02) drawT = 1;
    const tFold = override.intro !== null && override.intro < INTRO_DRAW ? override.intro : introT;
    applyIntro(tFold, drawT, time);

    // ---- mood ----
    const realW = moodAt(tFold, prog);
    sky.uniforms.uTop.value.copy(mood.skyTop); sky.uniforms.uHorizon.value.copy(mood.skyHorizon); sky.uniforms.uBottom.value.copy(mood.skyBottom);
    sky.uniforms.uGlow.value = mood.sunGlow; sky.uniforms.uSunColor.value.copy(mood.sunColor);
    (scene.fog as THREE.FogExp2).color.copy(mood.fog);
    (scene.fog as THREE.FogExp2).density = mood.fogDensity;
    sunDir.set(Math.cos(mood.sunElev) * Math.cos(mood.sunAzim), Math.sin(mood.sunElev), Math.cos(mood.sunElev) * Math.sin(mood.sunAzim));
    sky.uniforms.uSunDir.value.copy(sunDir);
    lights.sun.target.position.set(0, 0, -1);
    lights.sun.position.copy(sunDir).multiplyScalar(60).add(lights.sun.target.position);
    lights.sun.color.copy(mood.sunColor); lights.sun.intensity = mood.sunIntensity;
    lights.hemi.color.copy(mood.hemiSky); lights.hemi.groundColor.copy(mood.hemiGround); lights.hemi.intensity = mood.hemiIntensity;
    hills.mats.forEach((m, i) => { m.color.copy(mood.hills).multiplyScalar(1 + i * 0.12); m.opacity = realW; m.visible = realW > 0.01; });
    const lanternOn = smooth(tFold, 4.7, 6.9);
    const breathe = reduced ? 1 : 1 + Math.sin(time * 0.9) * 0.025;
    for (const lm of mats.lantern) lm.emissiveIntensity = mood.lantern * lanternOn * breathe;
    for (const p of lights.corridor) p.intensity = mood.lanternLight * lanternOn;
    if (lights.verandah) lights.verandah.intensity = mood.lanternLight * 0.8 * lanternOn;
    if (lights.gate) lights.gate.intensity = mood.lanternLight * 0.6 * lanternOn;
    const candle = reduced ? 1 : 1 + Math.sin(time * 7.3) * 0.02 + Math.sin(time * 3.1) * 0.025;
    const interiorOn = smooth(tFold, 4.4, 6.0);
    lights.interior.intensity = mood.interior * interiorOn * candle;
    lights.hallFill.intensity = mood.interior * 0.32 * interiorOn;
    mats.door.emissiveIntensity = mood.doorGlow * interiorOn;
    mats.niche.emissiveIntensity = 0.16 * interiorOn * candle;
    if (lights.burner) lights.burner.intensity = 2.2 * lanternOn * candle;
    temple.shrine.key.intensity = mood.interior * 1.35 * interiorOn * candle;
    temple.shrine.rim.intensity = mood.interior * 0.12 * interiorOn * candle;
    temple.shrine.statue.visible = tFold > 3.0;
    mats.candle.emissiveIntensity = 1.7 * interiorOn * candle;
    smoke.uniforms.uColor.value.copy(mood.smoke);
    scene.environmentIntensity = mood.env * realW;
    post.uniforms.uExposure.value = mood.exposure;
    post.uniforms.uToneMix.value = mood.toneMix;
    post.uniforms.uWarmth.value = mood.warmth;
    post.uniforms.uVignette.value = mood.vignette;

    // ---- doors of the hall (chapter 4) ----
    exploreDoor = lerp(exploreDoor, mode === 'explore' ? 1 : 0, 1 - Math.exp(-dt * 2));
    const open = Math.max(smooth(prog, 0.52, 0.72) * (tFold >= INTRO_END - 0.01 ? 1 : 0), exploreDoor);
    temple.hallDoors[0].rotation.y = open * 1.45;
    temple.hallDoors[1].rotation.y = -open * 1.45;

    // ---- camera ----
    const aspect = innerWidth / innerHeight;
    sampleScrollCamera(prog, tour);
    if (aspect < 1 && tour.wide) {
      // portrait: dolly back on exterior wide shots instead of widening the lens
      const k = 1 + (1 - aspect) * 1.25 * tour.wide;
      tour.pos.sub(tour.target).multiplyScalar(k).add(tour.target);
      // portrait finale: recentre on the temple instead of the off-axis landscape composition
      const fw = smooth(prog, 0.8, 1.0) * (1 - aspect);
      tour.target.x = lerp(tour.target.x, -1.2, fw);
      tour.pos.x = lerp(tour.pos.x, tour.pos.x - 4, fw);
    }
    if (aspect < 1) {
      // portrait 正殿: tilt down and rise a little so the altar and its 合境平安 桌裙 sit above the chapter card
      const hw = (1 - smooth(Math.abs(prog - 0.75), 0.06, 0.2)) * clamp((1 - aspect) * 2, 0, 1);
      tour.pos.y += 0.3 * hw;
      tour.target.y -= 1.45 * hw;
    }
    if (tFold < INTRO_END - 1e-3) getIntroCamera(tFold, aspect, tour, goal, up);
    else { goal.pos.copy(tour.pos); goal.target.copy(tour.target); goal.fov = tour.fov; goal.aperture = tour.aperture; goal.focus = tour.focus; up.set(0, 1, 0); }
    if (override.cam) { const c = override.cam; goal.pos.set(c[0], c[1], c[2]); goal.target.set(c[3], c[4], c[5]); goal.fov = c[6]; goal.aperture = 0.2; goal.focus = goal.pos.distanceTo(goal.target); }
    const portrait = clamp(1 + (1.25 - aspect) * 0.38 * (1 - (tour.wide ?? 0) * 0.6), 1, 1.5);
    const fovGoal = Math.min(goal.fov * portrait, 75);
    tourPose.pos.copy(goal.pos); tourPose.target.copy(goal.target); tourPose.fov = fovGoal;
    if (mode === 'scroll') {
      // pointer parallax around the target (subtle; disabled with reduced motion)
      const pk = reduced ? 0 : 1 - Math.exp(-dt * 2.5);
      ptrS.lerp(ptr, pk);
      const parW = reduced || mobile ? 0 : smooth(tFold, INTRO_END - 1.0, INTRO_END);
      if (parW > 0) {
        const off = goal.pos.clone().sub(goal.target);
        const sph = new THREE.Spherical().setFromVector3(off);
        sph.theta += -ptrS.x * 0.045 * parW;
        sph.phi = clamp(sph.phi + ptrS.y * 0.025 * parW, 0.05, Math.PI * 0.49);
        goal.pos.copy(goal.target).add(new THREE.Vector3().setFromSpherical(sph));
      }
      const ck = snapNext || reduced ? 1 : 1 - Math.exp(-dt * 9);
      curPos.lerp(goal.pos, ck); curTarget.lerp(goal.target, ck); curFov = lerp(curFov, fovGoal, ck);
      camera.position.copy(curPos);
      camera.up.copy(up);
      camera.lookAt(curTarget);
      if (Math.abs(camera.fov - curFov) > 1e-3) { camera.fov = curFov; camera.updateProjectionMatrix(); }
    } else {
      explorer.update(dt);
      curPos.copy(camera.position); curTarget.copy(explorer.lookTarget);
    }
    const snapped = snapNext;
    snapNext = false;
    const dk = snapped ? 1 : 1 - Math.exp(-dt * 4);
    aperture = lerp(aperture, mode === 'explore' ? 0 : goal.aperture, dk);
    focus = lerp(focus, mode === 'explore' ? 8 : goal.focus, dk);
    post.uniforms.uAperture.value = aperture;
    post.uniforms.uFocus.value = focus;

    // ---- UI ----
    const touring = tFold > INTRO_END - 0.4;
    body.classList.toggle('dusk', realW > 0.5);
    body.classList.toggle('touring', touring && mode === 'scroll');
    body.classList.toggle('at-finale', touring && prog > 0.88);
    const heroVis = 1 - smooth(tFold, 1.3, 2.1);
    heroInner.style.opacity = String(heroVis);
    heroInner.style.transform = heroVis < 0.995 ? `translateY(${(1 - heroVis) * -16}px)` : '';
    heroScrim.style.opacity = String(heroVis);
    cue.style.opacity = String(clamp(1 - scrollY / (innerHeight * 0.3), 0, 1));
    const segs = chapters.length - 1;
    chapters.forEach((ch, i) => {
      const dist = Math.abs(prog * segs - i);
      let vis = clamp(1 - Math.max(0, dist - 0.16) * 1.85, 0, 1);
      if (i === 0) vis *= smooth(tFold, 6.3, 7.15);
      const dy = clamp((prog * segs - i) * -14, -18, 18);
      cards[i].style.opacity = vis.toFixed(3);
      cards[i].style.transform = vis >= 0.995 ? '' : `translateY(${dy.toFixed(1)}px)`;
      cards[i].style.visibility = vis < 0.01 ? 'hidden' : 'visible';
      if (vis > 0.55) ch.classList.add('inked'); else if (vis < 0.05) ch.classList.remove('inked');
    });
    const active = Math.round(prog * segs);
    railBtns.forEach((b, i) => b.classList.toggle('active', touring && i === active));
    if (touring && active !== lastChapter) {
      lastChapter = active;
      if ((active === 2 || active === 4) && active !== lastBellCh && time - lastBellAt > 8) { ambience.bell(0.6); lastBellCh = active; lastBellAt = time; }
    }
    const showPill = tFold > 1.28 && tFold < 7.0 && mode === 'scroll';
    pill.classList.toggle('show', showPill);
    if (showPill) phaseEl.textContent = tFold < 3.12 ? '02 · 摺起' : tFold < 4.35 ? '03 · 著色' : '04 · 生長';

    // ---- shadows: cadence-based refresh ----
    const animating = tFold > 1.2 && tFold < 3.3;
    const sig = `${sunDir.x.toFixed(2)},${sunDir.y.toFixed(2)},${open.toFixed(2)},${tFold.toFixed(2)}`;
    if ((animating && frame % 2 === 0) || (sig !== lastShadowSig && frame % 10 === 0) || frame < 3) {
      renderer.shadowMap.needsUpdate = true;
      lastShadowSig = sig;
    }

    if (readyAt < 0) performance.mark('firstRender:start');
    post.render(scene, camera);
    if (readyAt < 0) performance.mark('firstRender:end');
    if (readyAt < 0) { readyAt = time; requestAnimationFrame(() => body.classList.add('ready')); }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

boot().catch(err => {
  console.error(err);
  document.body.insertAdjacentHTML('beforeend', '<p class="noscript">此裝置無法顯示 WebGL 場景。</p>');
});

void SCROLL_KEYFRAMES;
