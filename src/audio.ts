// Web Audio: soft synthesized temple bell + breeze. Starts muted; created on first user gesture.
export class Ambience {
  ctx: AudioContext | null = null;
  master!: GainNode;
  reverb!: ConvolverNode;
  enabled = false;
  private timer = 0;

  private init() {
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(ctx.destination);
    // generated impulse response (soft hall)
    const len = ctx.sampleRate * 4.5;
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = ir;
    const wet = ctx.createGain(); wet.gain.value = 0.35;
    this.reverb.connect(wet).connect(this.master);
    // breeze: brown noise through a slowly breathing low-pass
    const nb = ctx.createBuffer(1, ctx.sampleRate * 6, ctx.sampleRate);
    const nd = nb.getChannelData(0);
    let last = 0;
    for (let i = 0; i < nd.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; nd[i] = last * 3.2; }
    const src = ctx.createBufferSource(); src.buffer = nb; src.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420; lp.Q.value = 0.4;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.06;
    const lfoGain = ctx.createGain(); lfoGain.gain.value = 220;
    lfo.connect(lfoGain).connect(lp.frequency);
    const wind = ctx.createGain(); wind.gain.value = 0.16;
    const lfo2 = ctx.createOscillator(); lfo2.frequency.value = 0.031;
    const lfo2g = ctx.createGain(); lfo2g.gain.value = 0.07;
    lfo2.connect(lfo2g).connect(wind.gain);
    src.connect(lp).connect(wind).connect(this.master);
    src.start(); lfo.start(); lfo2.start();
  }

  bell(strength = 1) {
    const ctx = this.ctx;
    if (!ctx || !this.enabled) return;
    const now = ctx.currentTime + 0.05;
    const f = 128;
    const partials: [number, number, number][] = [
      [0.5, 0.5, 11], [1.0, 0.9, 9], [1.183, 0.45, 7], [1.506, 0.35, 6], [2.0, 0.3, 5], [2.514, 0.18, 4], [2.662, 0.14, 3.5], [3.011, 0.1, 3],
    ];
    const bus = ctx.createGain(); bus.gain.value = 0.11 * strength;
    const pan = ctx.createStereoPanner(); pan.pan.value = (Math.random() - 0.5) * 0.4;
    bus.connect(pan); pan.connect(this.master); pan.connect(this.reverb);
    for (const [r, a, d] of partials) {
      for (const det of [0, 0.7]) {
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.value = f * r + det;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, now);
        g.gain.linearRampToValueAtTime(a * (det ? 0.5 : 1), now + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, now + d);
        o.connect(g).connect(bus);
        o.start(now); o.stop(now + d + 0.1);
      }
    }
  }

  async toggle() {
    if (!this.ctx) this.init();
    const ctx = this.ctx!;
    if (ctx.state === 'suspended') await ctx.resume();
    this.enabled = !this.enabled;
    const t = ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setValueAtTime(this.master.gain.value, t);
    this.master.gain.linearRampToValueAtTime(this.enabled ? 0.9 : 0, t + 1.6);
    clearTimeout(this.timer);
    if (this.enabled) {
      setTimeout(() => this.bell(0.9), 900);
      const loop = () => { this.bell(0.7); this.timer = window.setTimeout(loop, 22000 + Math.random() * 14000); };
      this.timer = window.setTimeout(loop, 16000);
    }
    return this.enabled;
  }
}
