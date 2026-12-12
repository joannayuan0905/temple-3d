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

  /** Make sure the context exists and is running (must be called inside a user gesture the first time). */
  unlock() {
    if (!this.ctx) this.init();
    const ctx = this.ctx!;
    if (ctx.state !== 'running') void ctx.resume().catch(() => {});
    return ctx;
  }

  /** Strike the bell now. Safe to call any time from a user gesture; also used by the ambience loop. */
  ring(strength = 1) {
    const ctx = this.unlock();
    this.strike(ctx, strength);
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
