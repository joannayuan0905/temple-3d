// Web Audio: synthesized bronze temple bell + soft breeze.
// - The bell has its own bus straight to the destination (through a gentle compressor), so a strike
//   is audible immediately at full level whether or not the ambience is on.
// - Fundamental ≈ 330 Hz with inharmonic bronze partials up to ~2.4 kHz, plus a short mallet
//   transient: the energy sits where laptop and phone speakers actually reproduce sound.
// - `ring()` creates/resumes the AudioContext itself (call it from a click/tap/keypress).

type AudioSessionNav = Navigator & { audioSession?: { type: string } };

export class Ambience {
  ctx: AudioContext | null = null;
  master!: GainNode;      // ambience (breeze + background bell loop)
  bellBus!: GainNode;     // direct strike bus, independent of the ambience fade
  reverb!: ConvolverNode;
  enabled = false;
  private timer = 0;
  private busy = false;
  private noise!: AudioBuffer;
  private clackBus: { g: GainNode; p: StereoPannerNode }[] = [];
  private resultBus: GainNode | null = null;
  /** how many times each interaction sound was triggered, and any AudioContext error (read by the automated checks) */
  stats: Record<string, number> = { ring: 0, clack: 0, jiaobeiResult: 0, incense: 0, shake: 0, errors: 0 };
  lastError = '';

  private init() {
    // iOS: play even when the ring/silent switch is on (Safari 17+); harmless elsewhere
    try { const n = navigator as AudioSessionNav; if (n.audioSession) n.audioSession.type = 'playback'; } catch { /* ignore */ }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctor();
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 3; comp.attack.value = 0.003; comp.release.value = 0.25;
    comp.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(comp);
    this.bellBus = ctx.createGain();
    this.bellBus.gain.value = 1;
    this.bellBus.connect(comp);
    // generated impulse response (soft hall)
    const len = Math.floor(ctx.sampleRate * 3.2);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.0);
    }
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = ir;
    const wet = ctx.createGain(); wet.gain.value = 0.28;
    this.reverb.connect(wet).connect(this.bellBus);
    // white noise for the mallet transient
    this.noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.25), ctx.sampleRate);
    const wn = this.noise.getChannelData(0);
    for (let i = 0; i < wn.length; i++) wn[i] = Math.random() * 2 - 1;
    // breeze: pink-ish noise through a slowly breathing band-pass (audible on small speakers too)
    const nb = ctx.createBuffer(1, ctx.sampleRate * 6, ctx.sampleRate);
    const nd = nb.getChannelData(0);
    let last = 0;
    for (let i = 0; i < nd.length; i++) { last = (last + 0.06 * (Math.random() * 2 - 1)) / 1.06; nd[i] = last * 2.4; }
    const src = ctx.createBufferSource(); src.buffer = nb; src.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = 0.5;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.06;
    const lfoGain = ctx.createGain(); lfoGain.gain.value = 260;
    lfo.connect(lfoGain).connect(bp.frequency);
    const wind = ctx.createGain(); wind.gain.value = 0.12;
    const lfo2 = ctx.createOscillator(); lfo2.frequency.value = 0.031;
    const lfo2g = ctx.createGain(); lfo2g.gain.value = 0.05;
    lfo2.connect(lfo2g).connect(wind.gain);
    src.connect(bp).connect(wind).connect(this.master);
    src.start(); lfo.start(); lfo2.start();
    ctx.addEventListener('statechange', () => {
      // iOS reports 'interrupted' after calls / background; recover on the next strike
      if ((ctx.state as string) === 'interrupted' && this.enabled) void ctx.resume().catch(() => {});
    });
  }

  /** Build the context + generated buffers ahead of time (first user gesture anywhere), so the first 擲筊 / 敲鐘
   *  doesn't pay for the impulse response and noise generation in the same frame as the throw. */
  prewarm() {
    try { this.unlock(); } catch (e) { this.stats.errors++; this.lastError = String(e); }
  }

  /** Make sure the context exists and is running (must be called inside a user gesture the first time). */
  unlock() {
    if (!this.ctx) this.init();
    const ctx = this.ctx!;
    if (ctx.state !== 'running') void ctx.resume().catch(() => {});
    return ctx;
  }

  /** Strike the bell now. Safe to call any time from a user gesture; also used by the ambience loop. */
  ring(strength = 1) {
    this.stats.ring++;
    this.safe(ctx => this.strike(ctx, strength));
  }

  // ---------------------------------------------------------------------------------------------
  // Interaction sounds. All synthesised (no audio files), all on the same direct bus as the bell, so
  // they are audible whether or not the background ambience is on.
  // ---------------------------------------------------------------------------------------------

  /** run `fn` with a running context; an AudioContext failure is counted, never thrown at the page */
  private safe(fn: (ctx: AudioContext) => void) {
    try { fn(this.unlock()); } catch (e) { this.stats.errors++; this.lastError = String(e); }
  }

  /** one decaying sine partial */
  private tone(ctx: AudioContext, dest: AudioNode, t: number, f: number, amp: number, decay: number, attack = 0.004, fEnd = f) {
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(f, t);
    if (fEnd !== f) o.frequency.exponentialRampToValueAtTime(fEnd, t + decay * 0.6);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(amp, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    o.connect(g).connect(dest); o.start(t); o.stop(t + decay + 0.05);
  }

  /** a short band-passed noise burst */
  private burst(ctx: AudioContext, dest: AudioNode, t: number, f: number, q: number, amp: number, decay: number, type: BiquadFilterType = 'bandpass', dur = 0.12) {
    const n = ctx.createBufferSource(); n.buffer = this.noise;
    n.playbackRate.value = 0.8 + Math.random() * 0.4;
    const bp = ctx.createBiquadFilter(); bp.type = type; bp.frequency.value = f; bp.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(amp, t + 0.0015); g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    n.connect(bp).connect(g).connect(dest); n.start(t); n.stop(t + dur);
  }

  /** 擲筊 landing: one dry, bright wooden "叩" (call it when a block actually hits the floor; strength 0–1) */
  playJiaobeiClack(strength = 1, pan = 0, index = 0) {
    this.stats.clack++;
    this.safe(ctx => {
      const t = ctx.currentTime + 0.005, s = Math.max(0.2, Math.min(1, strength));
      // one persistent gain → panner chain per block (built once, reused by every knock)
      const ch = (this.clackBus[index & 1] ??= (() => { const g = ctx.createGain(), p = ctx.createStereoPanner(); g.connect(p).connect(this.bellBus); return { g, p }; })());
      ch.p.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), t);
      ch.g.gain.setValueAtTime(0.5 * s, t);
      const bus = ch.g;
      const jit = 0.94 + Math.random() * 0.14;
      this.burst(ctx, bus, t, 2300 * jit, 1.6, 0.9, 0.035);          // the crack of lacquer on stone
      this.burst(ctx, bus, t, 900 * jit, 2.2, 0.7, 0.05);            // the wooden knock
      this.tone(ctx, bus, t, 760 * jit, 0.55, 0.075, 0.001, 520 * jit);  // block resonance (pitch drops as it dies)
      this.tone(ctx, bus, t, 1480 * jit, 0.22, 0.045, 0.001);        // hollow overtone
    });
  }

  /** 擲筊 verdict: a soft tail after the second 叩 — 聖 = a bright, distant chime; 笑 = a light upward lilt; 陰 = low and short */
  playJiaobeiResult(verdict: 'sheng' | 'xiao' | 'yin') {
    this.stats.jiaobeiResult++;
    this.safe(ctx => {
      const t = ctx.currentTime + 0.12;
      const bus = (this.resultBus ??= (() => { const g = ctx.createGain(); g.gain.value = 0.2; g.connect(this.bellBus); g.connect(this.reverb); return g; })());
      if (verdict === 'sheng') {
        this.tone(ctx, bus, t, 1568, 0.7, 2.6, 0.006);        // G6 清磬
        this.tone(ctx, bus, t, 1568 * 2.01, 0.28, 1.5, 0.006);
        this.tone(ctx, bus, t, 1568 * 2.76, 0.12, 0.8, 0.006);
        this.tone(ctx, bus, t + 0.005, 1572, 0.3, 2.2, 0.006);
      } else if (verdict === 'xiao') {
        this.tone(ctx, bus, t, 880, 0.5, 0.5, 0.004);
        this.tone(ctx, bus, t + 0.13, 1108.7, 0.5, 0.55, 0.004);
        this.tone(ctx, bus, t + 0.26, 1318.5, 0.45, 0.9, 0.004);
      } else {
        this.tone(ctx, bus, t, 196, 0.8, 0.5, 0.006, 150);
        this.tone(ctx, bus, t, 392, 0.2, 0.25, 0.006, 300);
      }
    });
  }

  /** 上香: soft rustle of sticks going into the ash, then one distant, slowly fading 磬 (≈ 1.2–1.8 kHz) */
  playIncense() {
    this.stats.incense++;
    this.safe(ctx => {
      const t = ctx.currentTime + 0.02;
      const bus = ctx.createGain(); bus.gain.value = 0.34;
      bus.connect(this.bellBus); bus.connect(this.reverb);
      for (let i = 0; i < 3; i++) {                          // three sticks, one after the other
        const ti = t + i * 0.2 + Math.random() * 0.04;
        this.burst(ctx, bus, ti, 3600 + Math.random() * 900, 0.6, 0.32, 0.16, 'bandpass', 0.25);
        this.burst(ctx, bus, ti + 0.03, 1500, 0.9, 0.18, 0.2, 'bandpass', 0.3);
      }
      const tc = t + 0.75;
      this.tone(ctx, bus, tc, 1480, 0.9, 3.4, 0.01);         // 磬 fundamental
      this.tone(ctx, bus, tc, 1486, 0.5, 3.0, 0.01);         // slight beating
      this.tone(ctx, bus, tc, 1480 * 2.7, 0.22, 1.6, 0.01);
      this.tone(ctx, bus, tc + 0.02, 1780, 0.25, 2.4, 0.01);
    });
  }

  /** 抽籤 (reserved for phase 2): bamboo sticks rattling in the 籤筒 — a clatter that swells and dies, ends with one stick dropping */
  playFortuneShake(seconds = 1.5) {
    this.stats.shake++;
    this.safe(ctx => {
      const t = ctx.currentTime + 0.02;
      const bus = ctx.createGain(); bus.gain.value = 0.5;
      bus.connect(this.bellBus);
      let x = 0;
      while (x < seconds) {
        const env = Math.sin(Math.min(1, x / seconds) * Math.PI) ** 0.7;
        const a = (0.25 + Math.random() * 0.5) * (0.35 + 0.65 * env);
        this.burst(ctx, bus, t + x, 2600 + Math.random() * 2600, 1.8, a, 0.02 + Math.random() * 0.018, 'bandpass', 0.06);
        if (Math.random() < 0.55) this.tone(ctx, bus, t + x, 1100 + Math.random() * 900, a * 0.2, 0.03, 0.001);
        x += 0.035 + Math.random() * 0.06;
      }
      // the chosen stick knocks out
      const te = t + seconds + 0.12;
      this.burst(ctx, bus, te, 2000, 1.4, 0.9, 0.05, 'bandpass', 0.1);
      this.tone(ctx, bus, te, 1250, 0.35, 0.12, 0.001, 900);
    });
  }

  /** Background/automatic strike: only when the ambience is on (never creates a context on its own). */
  bell(strength = 0.7) {
    if (!this.ctx || !this.enabled) return;
    this.strike(this.ctx, strength);
  }

  private strike(ctx: AudioContext, strength: number) {
    const now = ctx.currentTime + 0.01;
    const f = 330; // warm bronze, well above small-speaker roll-off
    // [ratio, amplitude, decay seconds] — inharmonic church/temple bell partials (hum, prime, tierce, quint, nominal, …)
    const partials: [number, number, number][] = [
      [0.5, 0.16, 6.5], [1.0, 0.85, 5.5], [1.19, 0.55, 4.2], [1.5, 0.42, 3.6], [2.0, 0.6, 3.2],
      [2.52, 0.36, 2.4], [2.66, 0.3, 2.1], [3.01, 0.24, 1.7], [4.07, 0.16, 1.1], [5.42, 0.1, 0.7], [6.8, 0.06, 0.45],
      // low bronze "wumm": the body of a big bell sits an octave and more under the nominal (≈ 82 / 124 / 165 Hz)
      [0.25, 0.3, 8.5], [0.375, 0.2, 6.5], [0.5, 0.2, 7.5],
    ];
    const bus = ctx.createGain(); bus.gain.value = 0.2 * strength;
    const pan = ctx.createStereoPanner(); pan.pan.value = (Math.random() - 0.5) * 0.3;
    bus.connect(pan); pan.connect(this.bellBus); pan.connect(this.reverb);
    for (const [r, a, d] of partials) {
      for (const det of [0, 0.9]) { // slight detune pairs → slow beating (the "wow" of a real bell)
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.value = f * r + det * r;
        const g = ctx.createGain();
        const amp = a * (det ? 0.45 : 1);
        g.gain.setValueAtTime(0, now);
        g.gain.linearRampToValueAtTime(amp, now + 0.004);
        g.gain.exponentialRampToValueAtTime(amp * 0.5, now + 0.08 + d * 0.05);
        g.gain.exponentialRampToValueAtTime(0.0001, now + d);
        o.connect(g).connect(bus);
        o.start(now); o.stop(now + d + 0.05);
      }
    }
    // slow strike thump: a quickly falling sine under the mallet gives the bell its weight
    {
      const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(150, now); o.frequency.exponentialRampToValueAtTime(70, now + 0.35);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now); g.gain.linearRampToValueAtTime(0.55, now + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, now + 0.6);
      o.connect(g).connect(bus); o.start(now); o.stop(now + 0.65);
    }
    // mallet: short band-passed noise click
    const n = ctx.createBufferSource(); n.buffer = this.noise;
    const nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 2200; nf.Q.value = 0.9;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.0001, now);
    ng.gain.linearRampToValueAtTime(0.5, now + 0.002);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
    n.connect(nf).connect(ng).connect(bus);
    n.start(now); n.stop(now + 0.1);
  }

  /** Ambience (breeze + an occasional distant bell). Returns the new state. */
  async toggle() {
    if (this.busy) return this.enabled;
    this.busy = true;
    try {
      const ctx = this.unlock();
      this.enabled = !this.enabled;
      const t = ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setValueAtTime(this.master.gain.value, t);
      this.master.gain.linearRampToValueAtTime(this.enabled ? 0.9 : 0, t + 0.4);
      clearTimeout(this.timer);
      if (this.enabled) {
        const loop = () => { this.bell(0.6); this.timer = window.setTimeout(loop, 22000 + Math.random() * 14000); };
        this.timer = window.setTimeout(loop, 18000);
      }
    } finally { this.busy = false; }
    return this.enabled;
  }
}
