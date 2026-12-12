import './style.css';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createMaterials, introU } from './materials';
import { buildTemple, type FoldGroup } from './scene/temple';
import { buildFlora } from './scene/flora';
import { createFloorplanTexture, createFloorplanPlane } from './scene/floorplan';
import { createSky, createHills, createLights, MOODS, blendMood, cloneMood, type Mood } from './scene/env';
import { createSmoke, SMOKE_INDOOR } from './scene/smoke';
import { worldUV } from './scene/geo';
import { applyTextureQuality } from './pbr';
import { createPost } from './post';
import { SCROLL_KEYFRAMES, sampleScrollCamera, getIntroCamera, INTRO_DRAW, INTRO_END, type CamSample } from './tour';
import { Ambience } from './audio';
import { FirstPerson, JUMPS, zoneAt, groundY, EYE, type Pose, type Zone } from './fp';
import { Jiaobei, VERDICT_TEXT, type TossResult } from './jiaobei';
import { emberU } from './scene/burner';
import { L } from './layout';
import { loadKai, KAI_FAMILY } from './kai';
import { FortuneFlow } from './fortune';
import { FORTUNE_TUBE } from './scene/fortuneTube';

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
        document.fonts.load('48px "LXGW WenKai TC"', '檐下清風留古意爐前細煙證初心合境平安清淨靜心神恩廣被靜檐武聖廟千秋義氣浩氣長存平面圖比例一二三四五甲乙丙丁戊己正殿月台天公爐廟埕三川門石階東西廊北公尺十圖燕尾脊紅燈籠心安處單位台灣廟宇導覽'),
        document.fonts.load('700 48px "LXGW WenKai TC"', '檐下清風留古意爐前細煙證初心合境平安清淨靜心武聖廟千秋義氣浩氣長存三川門廟埕天公爐正殿神桌台灣廟宇導覽'),
      ]),
      new Promise(r => setTimeout(r, 2600)),
    ]);
  } catch { /* fall back to serif */ }
}

async function boot() {
  // fonts load in parallel with scene construction (they used to block boot for up to 2.6 s)
  const fontsP = loadFonts().then(() => performance.mark('fonts'));
  // 楷書 face for the 匾額 canvases + 籤詩 card: the plaques are painted inside buildTemple, so it must be ready first
  const kaiP = loadKai();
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
  // the 桌裙 and 燈籠 skins (createMaterials) and the 匾額 (buildTemple) are painted with the 楷書 face: load it first
  const kaiOK = await kaiP;
  performance.mark('kai');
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
  const smoke = createSmoke(temple.smokeOrigins, mobile ? 100 : 225);
  scene.add(smoke.points);
  // 正殿 主爐: two thin, still-air wisps, about half as opaque as the 天公爐's
  const hallSmoke = createSmoke(temple.hallSmokeOrigins, mobile ? 70 : 130, SMOKE_INDOOR);
  scene.add(hallSmoke.points);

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

  const btnBell = document.getElementById('btn-bell')!;
  async function toggleSound() {
    const on = await ambience.toggle();
    btnSound.textContent = on ? '音效 開' : '音效 關';
    btnSound.setAttribute('aria-pressed', String(on));
  }
  let bellSwing = 0;
  /** 敲鐘: always audible immediately (unlocks the AudioContext inside this gesture) + the bell swings */
  function ringBell() {
    ambience.ring(1);
    bellSwing = 1;
    btnBell.classList.remove('struck'); void btnBell.offsetWidth; btnBell.classList.add('struck');
  }
  btnSound.addEventListener('click', toggleSound);
  btnBell.addEventListener('click', ringBell);
  document.querySelectorAll<HTMLButtonElement>('.card-toggle').forEach(t => t.addEventListener('click', () => {
    const card = t.closest('.sw-card')!;
    const collapsed = card.classList.toggle('collapsed');
    t.textContent = collapsed ? '＋' : '－';
    t.setAttribute('aria-expanded', String(!collapsed));
    t.setAttribute('aria-label', collapsed ? '展開說明' : '收合說明');
  }));

  // ---------------- first-person free mode ----------------
  let mode: 'scroll' | 'explore' = 'scroll';
  const hY = 0.9;
  const fp = new FirstPerson(renderer.domElement, camera, temple.shrine.bounds);
  fp.reduced = reduced;
  const tourPose: Pose = { pos: new THREE.Vector3(), target: new THREE.Vector3(), fov: 40 };
  let hintTimer = 0;
  const zoneEl = document.getElementById('fp-zone')!;
  const actBtn = document.getElementById('fp-act') as HTMLButtonElement;
  const actLabel = actBtn.querySelector('span')!;
  const stickEl = document.getElementById('fp-stick')!;
  const stickKnob = stickEl.querySelector('i')!;
  const fpFov = () => (innerWidth / innerHeight < 1 ? 74 : 64);
  function setExploreUI(on: boolean) {
    document.documentElement.classList.toggle('exploring', on);
    body.classList.toggle('exploring', on);
    btnExplore.setAttribute('aria-pressed', String(on));
    btnExplore.textContent = on ? '離開' : '自由逛逛';
    if (!on) { zoneEl.textContent = ''; actBtn.hidden = true; lastZone = ''; }
  }
  function spawnPose(): Pose { const p = JUMPS[0].pose(); p.fov = fpFov(); return p; }
  function enterExplore(instant = false, to?: Pose) {
    if (mode === 'explore') return;
    if (introT < INTRO_END - 0.01) { window.scrollTo(0, center(0)); snapNext = true; introT = INTRO_END; }
    closeToss(true);
    mode = 'explore';
    setExploreUI(true);
    if (instant) { const p = spawnPose(); const d = p.target.clone().sub(p.pos); fp.teleport(p.pos.x, p.pos.z, Math.atan2(d.x, -d.z), Math.atan2(d.y, Math.hypot(d.x, d.z))); fp.fov = p.fov; }
    else fp.enter({ pos: camera.position.clone(), target: curTarget.clone(), fov: camera.fov }, to ?? spawnPose());
    exploreHint.classList.add('show');
    clearTimeout(hintTimer);
    // touch devices keep a compact hint on screen for the whole visit; desktop fades it after 6 s
    if (!matchMedia('(pointer: coarse)').matches) hintTimer = window.setTimeout(() => exploreHint.classList.remove('show'), 6000);
  }
  function exitExplore() {
    if (mode !== 'explore' || fp.state === 'leaving') return;
    exploreHint.classList.remove('show');
    document.getElementById('fp-toast')?.classList.remove('show');
    closeToss(true);
    fortune.close();
    body.classList.add('explore-leaving');
    fp.leave(() => tourPose, () => {
      mode = 'scroll';
      curPos.copy(camera.position); curTarget.copy(fp.lookTarget); curFov = camera.fov;
      setExploreUI(false);
      body.classList.remove('explore-leaving');
    });
  }
  btnExplore.addEventListener('click', () => (mode === 'explore' ? exitExplore() : enterExplore()));
  {
    // free mode on small screens: the credit line collapses to an ⓘ chip so it never covers the lintel / plaques
    const credit = document.getElementById('credit')!;
    const ct = document.getElementById('credit-toggle')!;
    ct.addEventListener('click', () => { const o = credit.classList.toggle('open'); ct.setAttribute('aria-expanded', String(o)); });
  }
  document.querySelectorAll<HTMLButtonElement>('[data-jump]').forEach(el => el.addEventListener('click', () => { const p = JUMPS[parseInt(el.dataset.jump!, 10)].pose(); p.fov = fpFov(); fp.jump(p); }));

  // ---- 擲筊 ----
  const altar = temple.shrine.altar;
  const floorY = hY + 0.04;
  const restQ = (flatUp: boolean, yaw: number) => new THREE.Quaternion().setFromEuler(new THREE.Euler(flatUp ? Math.PI : 0, yaw, 0));
  // the pair rests on the red plate at the 龍邊 end of the lower table (hallA ⑤h)
  // Landing zone: the bare floor tiles between the 跪凳 and the 下桌 skirt. The kneeler's altar-side edge is a wall for
  // the block centres (6 cm margin > half a block), so a 筊 can never end up on or under the kneeler.
  const kneel = temple.hallA.pads[0];
  const kneelFront = kneel.z - kneel.hd;                     // altar-side edge of the 跪凳 footprint
  const TOSS_Z1 = kneelFront - 0.06;
  const jiaobei = new Jiaobei(temple.hallContent, floorY, { x0: kneel.x - 1.1, x1: kneel.x + 1.1, z0: altar.tz2 + 0.5, z1: TOSS_Z1 },
    temple.hallA.jiaobeiRest.map(r => ({ x: r.pos.clone(), q: restQ(r.flatUp, r.yaw) })));
  /** hands of a worshipper kneeling on the 跪凳, released toward the altar */
  const TOSS_ORIGIN = new THREE.Vector3(kneel.x, floorY + 0.9, TOSS_Z1 - 0.01), TOSS_DIR = new THREE.Vector3(0, 0, -1);
  /** where the pair comes down (≈ 0.55 m ahead of the kneeler) — framing target */
  const TOSS_LAND = new THREE.Vector3(kneel.x, floorY, kneelFront - 0.6);
  /** first-person 擲筊 view: standing beside and behind the 跪凳, a calm ~45° look down at the landing tiles */
  const altarTossPose = (): Pose => ({ pos: new THREE.Vector3(kneel.x + 0.92, groundY(kneel.x + 0.92, kneel.z + 0.42) + EYE, kneel.z + 0.42), target: TOSS_LAND.clone().setY(floorY + 0.12), fov: fpFov() });
  let fortuneTossId = -1;
  const tossCard = document.getElementById('toss-card')!;
  const tossTitle = document.getElementById('toss-title')!;
  const tossBody = document.getElementById('toss-body')!;
  const tossStatus = document.getElementById('toss-status')!;
  let tossW = 0, tossOpen = false;
  // 筊 knock on the floor (synced to the physics contact) and the verdict tail, both on the always-on interaction bus
  jiaobei.onImpact = (strength, pan, i) => ambience.playJiaobeiClack(strength, pan, i);
  // the AudioContext + its generated buffers are built on the first gesture anywhere, not inside the first throw
  for (const ev of ['pointerdown', 'keydown', 'touchstart'] as const) addEventListener(ev, () => ambience.prewarm(), { once: true, capture: true, passive: true });
  const _tossDir = new THREE.Vector3(), _toLand = new THREE.Vector3(), Y_AXIS = new THREE.Vector3(0, 1, 0);
  /** throw the pair from the 跪凳 onto the tiles in front of it; false if a throw is still in the air */
  function startToss() {
    if (jiaobei.state === 'flying') return false;
    ambience.unlock(); // inside the tap / key press: the knocks must be audible on the first toss
    tossCard.hidden = true;
    tossOpen = true;
    body.classList.add('tossing');
    tossStatus.textContent = '擲筊中…';
    _tossDir.copy(TOSS_DIR).applyAxisAngle(Y_AXIS, (Math.random() - 0.5) * 0.16);
    jiaobei.toss(TOSS_ORIGIN, _tossDir);
    // plain 擲筊 in first person: turn toward the landing tiles only if they are well out of view (the 求籤 view is
    // already framed on them, so it never moves)
    if (mode === 'explore' && fp.state === 'on' && !fortune.open) {
      _toLand.copy(TOSS_LAND).sub(fp.eye()).normalize();
      const look = fp.lookTarget.clone().sub(camera.position).normalize();
      if (look.dot(_toLand) < Math.cos(0.5)) fp.lookAtPoint(TOSS_LAND);
    }
    return true;
  }
  function closeToss(resetBlocks = false) {
    tossOpen = false;
    tossCard.hidden = true;
    tossStatus.textContent = '';
    body.classList.remove('tossing');
    if (resetBlocks || jiaobei.state !== 'flying') jiaobei.reset();
  }
  jiaobei.onResult = (r: TossResult) => {
    ambience.playJiaobeiResult(r.verdict);
    const t = VERDICT_TEXT[r.verdict];
    if (fortune.state === 'tossing') {
      if (r.id !== fortuneTossId) return; // a stale plain toss never counts for the 籤
      // 求籤 confirmation: the verdict goes to the 籤 panel, not the plain 擲筊 card
      tossStatus.textContent = `${t.title}：${t.body}`;
      tossOpen = false;
      body.classList.remove('tossing');
      fortune.onToss(r.verdict);
      return;
    }
    tossTitle.textContent = t.title;
    tossBody.textContent = t.body;
    tossStatus.textContent = `${t.title}：${t.body}`;
    tossCard.hidden = false;
    tossCard.dataset.verdict = r.verdict;
  };
  document.getElementById('btn-retoss')!.addEventListener('click', startToss);

  // ---- 求籤: 籤筒 by the 籤詩櫃 (龍邊). shake → walk to the altar → 擲筊請示 (聖筊 confirms; 3 tries) → 籤詩 ----
  const tube = temple.fortuneTube;
  const tubeMeshes: THREE.Object3D[] = [];
  tube.group.traverse(o => { if ((o as THREE.Mesh).isMesh) tubeMeshes.push(o); });
  const tubeFloor = groundY(FORTUNE_TUBE.x - 0.95, FORTUNE_TUBE.z);
  /** standing a step west of the 籤筒, looking down into its mouth */
  const tubePose = (): Pose => ({ pos: new THREE.Vector3(FORTUNE_TUBE.x - 0.95, tubeFloor + EYE, FORTUNE_TUBE.z + 0.1), target: new THREE.Vector3(FORTUNE_TUBE.x, tubeFloor + 0.95, FORTUNE_TUBE.z), fov: fpFov() });
  let fortunePending: 'draw' | 'toss' | null = null;
  const fortune = new FortuneFlow({
    shake: () => {
      ambience.unlock();
      ambience.playFortuneShake(1.5);
      if (mode === 'explore' && fp.state === 'on') fp.lookAtPoint(tube.mouthWorld());
      return tube.shake(1.6);
    },
    toss: () => {
      ambience.unlock();
      if (mode === 'explore' && !atTossPose()) { fortunePending = 'toss'; if (fp.state === 'on') fp.jump(altarTossPose()); return; } // walk over once, then throw
      fortuneThrow();
    },
    reset: () => {
      fortunePending = null;
      tube.reset();
      jiaobei.reset(); // also ends a throw still in the air (its verdict is dropped)
      tossOpen = false;
      body.classList.remove('tossing');
    },
    onOpen: open => {
      body.classList.toggle('fortune-open', open);
      if (open) { tossCard.hidden = true; exploreHint.classList.remove('show'); }
    },
  });
  /** start 求籤 from anywhere: glide / walk to the 籤筒 first if needed */
  function startFortune() {
    if (fortune.state === 'shaking' || fortune.state === 'tossing') return;
    closeToss(true);
    const p = tubePose();
    if (mode !== 'explore') { enterExplore(false, p); fortunePending = 'draw'; return; }
    if (fp.state === 'on' && Math.hypot(fp.pos.x - p.pos.x, fp.pos.z - p.pos.z) < 1.0) { void fortune.start(); return; }
    fortunePending = 'draw';
    if (fp.state === 'on') fp.jump(p);
  }
  /** already standing at the 擲筊 spot (the view stays put for every throw of this 籤) */
  function atTossPose() {
    const p = altarTossPose().pos;
    return fp.state === 'on' && Math.hypot(fp.pos.x - p.x, fp.pos.z - p.z) < 0.35;
  }
  /** one 求籤 throw: always launches (a leftover plain throw in the air is dropped), and only its own verdict counts */
  function fortuneThrow() {
    fortunePending = null;
    jiaobei.abort();
    startToss();
    fortuneTossId = jiaobei.tossId;
  }
  /** pending walks of the 求籤 flow, resolved once the first-person camera has arrived */
  function fortuneTick() {
    if (!fortunePending || mode !== 'explore' || fp.state !== 'on') return;
    if (fortunePending === 'draw') {
      const p = tubePose();
      if (Math.hypot(fp.pos.x - p.pos.x, fp.pos.z - p.pos.z) > 1.0) { fp.jump(p); return; }
      fortunePending = null;
      void fortune.start();
    } else {
      if (!atTossPose()) { fp.jump(altarTossPose()); return; }
      fortuneThrow();
    }
  }
  document.getElementById('btn-toss-close')!.addEventListener('click', () => closeToss(true));

  document.querySelectorAll<HTMLElement>('[data-action]').forEach(el => el.addEventListener('click', () => {
    const a = el.dataset.action;
    if (a === 'bell') ringBell();
    if (a === 'toss') startToss();
    if (a === 'orbit') enterExplore();
    if (a === 'fortune') startFortune();
  }));

  // ---- interactions: what is within reach in first person ----
  type Act = 'bell' | 'toss' | 'incense' | 'fortune' | null;
  const bellPos = temple.bell.pos;
  function nearAct(): Act {
    if (mode !== 'explore' || fp.state !== 'on') return null;
    const p = fp.pos;
    if (Math.hypot(p.x - bellPos.x, p.z - bellPos.z) < 1.9) return 'bell';
    if (Math.abs(p.x) < 2.6 && p.z < -8.0 && p.z > altar.tz2 && groundY(p.x, p.z) > 0.9) return 'toss';
    if (Math.hypot(p.x - L.burner.x, p.z - L.burner.z) < 1.8) return 'incense';
    if (Math.hypot(p.x - FORTUNE_TUBE.x, p.z - FORTUNE_TUBE.z) < 1.7) return 'fortune';
    return null;
  }
  // ---- 上香: plant three lit sticks, a little more smoke, a warm line of text ----
  const toastEl = document.getElementById('fp-toast')!;
  let toastTimer = 0, incenseBoost = 0, incenseCount = 0;
  const INCENSE_LINES = [
    '點三炷香，向天公拜三拜。心裡的話，慢慢說就好。',
    '香煙裊裊上升，願你平安、順心。',
    '再拜一拜，心意神明都收到了。',
  ];
  function showToast(text: string) {
    toastEl.textContent = text;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), 5200);
  }
  function offerIncense() {
    ambience.playIncense();
    temple.lightIncense();
    incenseBoost = 1;
    showToast(INCENSE_LINES[Math.min(incenseCount, INCENSE_LINES.length - 1)]);
    incenseCount++;
  }
  function interact(a: Act) {
    // mid-求籤, E / the action button always advances the flow (擲筊請示 / 再擲一次)
    if (fortune.awaitingToss) { fortune.requestToss(); return; }
    if (fortune.state === 'shaking' || fortune.state === 'tossing') return;
    if (a === 'bell') ringBell(); else if (a === 'toss') startToss(); else if (a === 'incense') offerIncense(); else if (a === 'fortune') startFortune();
  }
  actBtn.addEventListener('click', () => interact(nearAct()));

  // click / tap on the bell or the 筊 blocks (tour and first person)
  const ray = new THREE.Raycaster();
  const pickables: THREE.Object3D[] = [temple.bell.mesh, ...jiaobei.bodies.map(b => b.mesh)];
  function pick(cx: number, cy: number) {
    const r = renderer.domElement.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1), camera);
    const hit = ray.intersectObjects(pickables, false)[0];
    if (!hit || hit.distance > 12) return;
    if (hit.object === temple.bell.mesh) ringBell();
    else if (tubeMeshes.includes(hit.object)) startFortune();
    else if (fortune.awaitingToss) fortune.requestToss();
    else if (!fortune.open) startToss();
  }
  fp.onTap = pick;
  {
    let down: { x: number; y: number; t: number } | null = null;
    renderer.domElement.addEventListener('pointerdown', e => { if (mode === 'scroll') down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
    renderer.domElement.addEventListener('pointerup', e => {
      if (mode !== 'scroll' || !down) return;
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) < 7 && performance.now() - down.t < 450) pick(e.clientX, e.clientY);
      down = null;
    });
  }

  // ---- mobile joystick (bottom-left, 112 px) ----
  {
    let id = -1, cx = 0, cy = 0;
    const R = 40;
    const set = (x: number, y: number) => {
      let dx = x - cx, dy = y - cy;
      const d = Math.hypot(dx, dy);
      if (d > R) { dx *= R / d; dy *= R / d; }
      stickKnob.style.transform = `translate(${dx}px, ${dy}px)`;
      fp.stick.set(dx / R, -dy / R);
    };
    stickEl.addEventListener('pointerdown', e => {
      e.preventDefault();
      id = e.pointerId; stickEl.setPointerCapture(id);
      const r = stickEl.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2;
      set(e.clientX, e.clientY);
    });
    stickEl.addEventListener('pointermove', e => { if (e.pointerId === id) set(e.clientX, e.clientY); });
    const end = (e: PointerEvent) => { if (e.pointerId !== id) return; id = -1; fp.stick.set(0, 0); stickKnob.style.transform = ''; };
    stickEl.addEventListener('pointerup', end);
    stickEl.addEventListener('pointercancel', end);
  }

  addEventListener('keydown', e => {
    const t = e.target as Element | null;
    if (t && typeof (t as Element).closest === 'function' && t.closest('input,textarea')) return;
    const k = e.key.toLowerCase();
    if (k === 'escape') { if (fortune.open) fortune.close(); else if (tossOpen) closeToss(true); else if (mode === 'explore') exitExplore(); }
    else if (k === 'e' && mode === 'explore') interact(nearAct());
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
  const TOSS_POS = new THREE.Vector3(kneel.x + 0.95, floorY + 1.75, kneel.z + 0.55), TOSS_TGT = TOSS_LAND.clone().setY(floorY + 0.1);
  let aperture = 0, focus = 30;
  let readyAt = -1;
  const mA = new THREE.Matrix4(), mB = new THREE.Matrix4(), mC = new THREE.Matrix4();
  const zeroM = new THREE.Matrix4().makeScale(0, 0, 0);
  const mS = new THREE.Matrix4(), eul = new THREE.Euler();
  const lanternMats = temple.lanterns.base.map(() => new THREE.Matrix4());
  const cordM = temple.lanterns.base.map(() => new THREE.Matrix4());
  const sunDir = new THREE.Vector3();
  let exploreDoor = 0;
  let frame = 0, lastShadowSig = '', lastBellCh = -1, lastBellAt = 0, lastChapter = -1;
  let lastZone: Zone = '', lastAct: Act = null;

  if (skipIntro) requestAnimationFrame(() => window.scrollTo(0, center(0)));

  if (import.meta.env.DEV) Object.assign(window, { __scene: scene, __THREE: THREE }); // measurement hooks (dev server only)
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
    explore: (j = -1) => { if (j < 0) { if (mode === 'explore') exitExplore(); else enterExplore(); } else if (mode === 'explore') { const p = JUMPS[j].pose(); p.fov = fpFov(); fp.jump(p); } else enterExplore(); },
    walk: (x: number, z: number, yaw: number, pitch = 0) => { fp.teleport(x, z, yaw, pitch); },
    /** framing presets (1280×800): 'exterior' = initial view, 'hall' = 正殿 interior Direction A (altar, 匾, 光明燈牆, 籤詩櫃) */
    frame: (name: 'exterior' | 'hall' | 'dragon' | 'tiger') => {
      if (name === 'exterior') { override.intro = override.p = null; override.cam = null; window.scrollTo(0, 0); snapNext = true; return; }
      const F = { hall: [0, 2.9, -7.5, 0, 3.0, -11.9, 90], dragon: [-1.4, 2.0, -7.9, 5.6, 1.5, -11.0, 64], tiger: [1.6, 2.0, -7.9, -5.8, 1.7, -11.2, 64] }[name];
      // p = 0.5: tour mood is dusk and the 正殿 doors are still shut, so their open leaves can't block the side walls
      override.intro = INTRO_END; override.p = 0.5; override.cam = F; snapNext = true;
    },
    info: () => ({ lanternFallback: temple.lanterns.fallback.length, cords: temple.lanterns.cordLen.map(v => +v.toFixed(2)), introT, prog, mode, statue: temple.shrine.statue.userData.loaded ?? false, explore: fp.state, programs: renderer.info.programs?.length ?? 0, textures: renderer.info.memory.textures, calls: post.stats.calls, tris: post.stats.tris, mobile, dpr, kai: kaiOK, kaiFamily: KAI_FAMILY }),
  };

  // public hooks for automated tests
  (window as unknown as { __temple: unknown }).__temple = {
    enterFreeMode: (instant = true) => enterExplore(instant),
    exitFreeMode: () => exitExplore(),
    /** y is ignored: the eye always sits 1.50 m above the floor at (x, z) */
    fpTeleport: (x: number, _y: number, z: number, yaw = 0, pitch = 0) => { if (mode !== 'explore') enterExplore(true); fp.teleport(x, z, yaw, pitch); return fp.state; },
    fpState: () => ({ mode, state: fp.state, x: fp.pos.x, z: fp.pos.z, eyeY: camera.position.y, yaw: fp.yaw, pitch: fp.pitch, zone: zoneAt(fp.pos.x, fp.pos.z), near: nearAct(), floor: groundY(fp.pos.x, fp.pos.z), eye: EYE }),
    fpKeys: (keys: string[], ms: number) => new Promise<void>(res => { keys.forEach(k => dispatchEvent(new KeyboardEvent('keydown', { key: k }))); setTimeout(() => { keys.forEach(k => dispatchEvent(new KeyboardEvent('keyup', { key: k }))); res(); }, ms); }),
    toss: () => { startToss(); return jiaobei.state; },
    get lastToss() { return jiaobei.last; },
    /** 筊 verification: last result, block bottoms, the 跪凳 footprint and the camera pose */
    tossInfo: () => ({
      state: jiaobei.state, id: jiaobei.tossId, last: jiaobei.last,
      bottoms: [0, 1].map(i => +jiaobei.bottomY(i).toFixed(4)), floorY,
      kneeler: { x: kneel.x, z: kneel.z, hw: kneel.hw, hd: kneel.hd, rot: kneel.rot },
      cam: { p: camera.position.toArray().map(v => +v.toFixed(4)), q: camera.quaternion.toArray().map(v => +v.toFixed(5)) },
    }),
    tossState: () => jiaobei.state,
    ring: () => ringBell(),
    interact: () => interact(nearAct()),
    /** first-person, standing just inside the 正殿 door facing the 關聖帝君 shrine (龍邊 on the right) */
    hallView: () => { if (mode !== 'explore') enterExplore(true); fp.teleport(0, -7.95, 0, 0.12); return fp.state; },
    audio: () => ({ state: ambience.ctx?.state ?? 'none', ambience: ambience.enabled, stats: { ...ambience.stats }, lastError: ambience.lastError }),
    shake: () => ambience.playFortuneShake(),
    // ---- 求籤 (verification hooks) ----
    /** stand at the 籤筒 (first person) and start drawing */
    fortuneStart: () => { if (mode !== 'explore') enterExplore(true); const p = tubePose(); const d = p.target.clone().sub(p.pos); fp.teleport(p.pos.x, p.pos.z, Math.atan2(d.x, -d.z), Math.atan2(d.y, Math.hypot(d.x, d.z))); fortunePending = null; void fortune.start(); return fortune.state; },
    fortuneToss: () => { fortune.requestToss(); return fortune.state; },
    fortuneState: () => ({ state: fortune.state, no: fortune.current?.no ?? 0, gz: fortune.current?.gz ?? '', tosses: fortune.tosses, history: [...fortune.history], pending: fortunePending, toss: jiaobei.state, near: nearAct() }),
    /** show the 籤詩 card for stick n directly (deterministic screenshots) */
    fortuneReveal: (n: number) => { fortune.reveal(n); return fortune.state; },
    fortuneClose: () => fortune.close(),
    floraMeshes: () => ({ total: flora.meshes.length, culled: flora.meshes.filter(m => m.frustumCulled).length, instanced: flora.meshes.filter(m => (m as THREE.InstancedMesh).isInstancedMesh).length }),
    plaqueNormals: () => temple.plaques.map(p => { const n = p.normalWorld(); return { text: p.spec.text, tilt: p.spec.tilt, ny: +n.y.toFixed(3), nz: +n.z.toFixed(3) }; }),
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
      if (pop <= 0.001) { lm[i].copy(zeroM); cordM[i].copy(zeroM); return; }
      const top = L.cordBase + L.cordLen[i]; // sway about the anchor on the eave / beam
      const ax = Math.sin(time * 0.7 + b.phase) * 0.03 * wind, az = Math.cos(time * 0.55 + b.phase * 1.3) * 0.026 * wind;
      mA.makeTranslation(b.x, b.y + top, b.z);
      mB.makeRotationFromEuler(eul.set(ax, b.phase, az));
      mC.makeTranslation(0, -top, 0).multiply(mS.makeScale(pop, pop, pop));
      lm[i].copy(mA).multiply(mB).multiply(mC);
      cordM[i].copy(lm[i]).multiply(mC.makeTranslation(0, L.cordBase, 0)).multiply(mS.makeScale(1, L.cordLen[i], 1));
    });
    for (const { mesh, ids } of L.meshes) ids.forEach((id, slot) => mesh.setMatrixAt(slot, lm[id]));
    for (const { mesh } of L.meshes) mesh.instanceMatrix.needsUpdate = true;
    cordM.forEach((m, i) => L.cord.setMatrixAt(i, m));
    L.cord.instanceMatrix.needsUpdate = true;
    smoke.uniforms.uAmount.value = smooth(t, 5.0, 6.6) * (1 + 0.25 * incenseBoost);
    hallSmoke.uniforms.uAmount.value = smooth(t, 5.0, 6.6);
  }

  function resize() {
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    const s = renderer.getDrawingBufferSize(new THREE.Vector2());
    post.setSize(s.x, s.y);
    smoke.uniforms.uScale.value = s.y * 0.9;
    hallSmoke.uniforms.uScale.value = s.y * 0.9;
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
    // every scene texture (incl. the statue's): trilinear mips + the GPU's max anisotropy, set in one place
    applyTextureQuality(scene, renderer.capabilities.getMaxAnisotropy(), mobile ? 8 : Infinity);
    const hidden: THREE.Object3D[] = [];
    scene.traverse(o => { if (!o.visible) { hidden.push(o); o.visible = true; } });
    statue.traverse(o => { const mt = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (mt?.map) renderer.initTexture(mt.map); });
    // (time-boxed: if parallel shader compile is slow — software GL, old phones — finish it on first draw)
    try { await Promise.race([renderer.compileAsync(scene, camera), new Promise(r => setTimeout(r, mobile ? 6000 : 15000))]); } catch { /* compile on first draw instead */ }
    performance.mark('compiled');
    renderer.shadowMap.needsUpdate = true;
    post.render(scene, camera);
    // desktop: block until the GPU has really done the warm-up (no hitch on the first visible frames).
    // mobile: never block the main thread on glFinish — some GPUs / software GL stall here for tens of seconds.
    if (!mobile) renderer.getContext().finish();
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
    hallSmoke.uniforms.uTime.value = time;
    hallSmoke.uniforms.uSpeed.value = reduced ? 0.6 : 1;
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
    lights.interior.intensity = mood.interior * lights.interiorGain * interiorOn * candle;
    lights.hallFill.intensity = mood.interior * 0.32 * interiorOn;
    mats.door.emissiveIntensity = mood.doorGlow * interiorOn;
    mats.niche.emissiveIntensity = 0.16 * interiorOn * candle;
    lights.burner.intensity = 7 * lanternOn;
    if (lights.lamps) lights.lamps.intensity = mood.interior * 0.5 * interiorOn * candle;
    mats.lampGlow.emissiveIntensity = 1.5 * interiorOn * candle;
    mats.lampWall.emissiveIntensity = 1.0 * interiorOn * candle;
    mats.palaceLantern.emissiveIntensity = 0.55 * interiorOn * breathe;
    // 宮燈: a slow, small sway about the hanging point
    for (const { pivot, phase } of temple.hallA.lanterns) {
      const w = reduced ? 0.25 : 1;
      pivot.rotation.x = Math.sin(time * 0.6 + phase) * 0.022 * w;
      pivot.rotation.z = Math.cos(time * 0.47 + phase * 1.7) * 0.018 * w;
    }
    emberU.uTime.value = time;
    emberU.uOn.value = smooth(tFold, 4.6, 6.2);
    temple.shrine.key.intensity = mood.interior * 1.35 * interiorOn * candle;
    temple.shrine.rim.intensity = mood.interior * 0.12 * interiorOn * candle;
    temple.shrine.statue.visible = tFold > 3.0;
    mats.candle.emissiveIntensity = 1.7 * interiorOn * candle;
    temple.offerings.update(time, interiorOn, reduced);
    smoke.uniforms.uColor.value.copy(mood.smoke);
    hallSmoke.uniforms.uColor.value.copy(mood.smoke);
    scene.environmentIntensity = mood.env * realW;
    post.uniforms.uExposure.value = mood.exposure;
    post.uniforms.uToneMix.value = mood.toneMix;
    post.uniforms.uWarmth.value = mood.warmth;
    post.uniforms.uVignette.value = mood.vignette;

    // ---- doors of the hall (chapter 4) ----
    exploreDoor = lerp(exploreDoor, mode === 'explore' ? 1 : 0, 1 - Math.exp(-dt * 2));
    const open = Math.max(smooth(prog, 0.52, 0.72) * (tFold >= INTRO_END - 0.01 ? 1 : 0), exploreDoor);
    // leaves swing OUTWARD onto the verandah (inward they stood 1.2 m into the hall and blocked 龍邊 / 虎邊 views)
    temple.hallDoors[0].rotation.y = -open * 1.45;
    temple.hallDoors[1].rotation.y = open * 1.45;

    // ---- camera ----
    const aspect = innerWidth / innerHeight;
    sampleScrollCamera(prog, tour);
    if (aspect < 1 && tour.wide) {
      // portrait: dolly back on exterior wide shots instead of widening the lens
      const k = 1 + (1 - aspect) * 1.25 * tour.wide;
      tour.pos.sub(tour.target).multiplyScalar(k).add(tour.target);
    }
    if (aspect < 1) {
      // portrait 正殿 / 神桌: tilt down and rise a little so the altar and its 合境平安 桌裙 sit above the chapter card
      const pw = clamp((1 - aspect) * 2, 0, 1);
      const hw = (1 - smooth(Math.abs(prog - 0.75), 0.06, 0.2)) * pw;
      tour.pos.y += 0.3 * hw;
      tour.target.y -= 1.45 * hw;
      // portrait 天公爐: aim lower so the (waist-high) censer rides above the chapter card
      const bw = (1 - smooth(Math.abs(prog - 0.5), 0.05, 0.18)) * pw;
      tour.target.y -= 1.1 * bw;
      const aw = smooth(prog, 0.85, 1.0) * pw;
      tour.pos.z += 0.5 * aw; tour.pos.x -= 0.5 * aw;
      tour.target.y -= 0.55 * aw;
    }
    // 擲筊 in the tour: glide to a view looking down at the floor in front of the altar
    tossW = lerp(tossW, mode === 'scroll' && tossOpen ? 1 : 0, 1 - Math.exp(-dt * 3.5));
    if (tossW > 0.001) {
      tour.pos.lerp(TOSS_POS, tossW); tour.target.lerp(TOSS_TGT, tossW);
      tour.fov = lerp(tour.fov, aspect < 1 ? 60 : 48, tossW); tour.aperture *= 1 - tossW;
    }
    if (tossOpen && mode === 'scroll' && prog < 0.8) closeToss(true);
    if (tFold < INTRO_END - 1e-3) getIntroCamera(tFold, aspect, tour, goal, up);
    else { goal.pos.copy(tour.pos); goal.target.copy(tour.target); goal.fov = tour.fov; goal.aperture = tour.aperture; goal.focus = tour.focus; up.set(0, 1, 0); }
    if (override.cam) { const c = override.cam; goal.pos.set(c[0], c[1], c[2]); goal.target.set(c[3], c[4], c[5]); goal.fov = c[6]; goal.aperture = 0.2; goal.focus = goal.pos.distanceTo(goal.target); }
    const portrait = clamp(1 + (1.25 - aspect) * 0.38 * (1 - (tour.wide ?? 0) * 0.6), 1, 1.5);
    const fovGoal = override.cam ? goal.fov : Math.min(goal.fov * portrait, 75); // debug cam: exact fov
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
      // walking uses a wider dt cap than the other animations so low-fps devices still move at real speed
      // (fp.move sub-steps the displacement, so this cannot tunnel through walls)
      fp.update(Math.min(0.25, rawDt));
      curPos.copy(camera.position); curTarget.copy(fp.lookTarget);
      if (fp.state === 'on') {
        const z = zoneAt(fp.pos.x, fp.pos.z);
        if (z !== lastZone) { lastZone = z; zoneEl.textContent = z === '神桌' ? '正殿・神桌' : z; }
        const a = nearAct();
        if (a !== lastAct) {
          lastAct = a;
          actBtn.hidden = !a;
          actLabel.textContent = a === 'bell' ? '敲鐘' : a === 'incense' ? '上香' : a === 'fortune' ? '求籤' : '擲筊';
        }
      } else if (lastAct) { lastAct = null; actBtn.hidden = true; }
    }
    jiaobei.update(rawDt);
    tube.update(Math.min(0.1, rawDt), reduced);
    fortuneTick();
    incenseBoost *= Math.exp(-dt * 0.06); // smoke stays a little thicker for ~half a minute
    // bell swing after a strike
    bellSwing *= Math.exp(-dt * 0.9);
    temple.bell.pivot.rotation.x = Math.sin(time * 4.2) * 0.07 * bellSwing;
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
    body.classList.toggle('at-altar', touring && mode === 'scroll' && prog > 0.9);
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
    if (showPill) phaseEl.textContent = tFold < 3.12 ? '立起' : tFold < 4.35 ? '上色' : '點燈';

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
  const msg = String((err as Error)?.message ?? err);
  const fail = (window as unknown as { __bootFail?: (m: string) => void }).__bootFail;
  const text = /webgl|context/i.test(msg) ? '這個裝置或瀏覽器無法顯示 WebGL 3D 畫面。' : `載入時發生錯誤，請重新整理頁面。（${msg}）`;
  if (fail) fail(text); else document.body.insertAdjacentHTML('beforeend', `<p class="noscript">${text}</p>`);
});

void SCROLL_KEYFRAMES;
