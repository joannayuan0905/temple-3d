import { FORTUNES, zhNum, type Fortune } from './fortunes';
import type { Verdict } from './jiaobei';

// 求籤 flow: 搖籤 → 一支籤跳出 → 擲筊請示 → 聖筊才算確認 → 籤詩 + 白話解籤.
// Rule (shown in the panel): each drawn stick needs ONE 聖筊; up to three tosses per stick.
// 笑筊 / 陰筊 → toss again; three tosses without a 聖筊 → the stick goes back and you draw again.

export type FortuneState = 'idle' | 'shaking' | 'drawn' | 'tossing' | 'retry' | 'failed' | 'revealed';

export interface FortuneHost {
  /** shake the 籤筒 until one stick rises; resolves when it is out */
  shake(): Promise<void>;
  /** throw the 筊 (the verdict comes back through FortuneFlow.onToss) */
  toss(): void;
  /** the panel was closed: put the stick back, reset the blocks */
  reset(): void;
  /** panel open / closed (HUD layout) */
  onOpen(open: boolean): void;
}

export const MAX_TOSSES = 3;

const VERDICT_SHORT: Record<Verdict, string> = { sheng: '聖筊', xiao: '笑筊', yin: '陰筊' };

export class FortuneFlow {
  state: FortuneState = 'idle';
  current: Fortune | null = null;
  tosses = 0;
  history: Verdict[] = [];
  private el = {
    root: document.getElementById('fortune')!,
    step: document.getElementById('fortune-step')!,
    title: document.getElementById('fortune-title')!,
    msg: document.getElementById('fortune-msg')!,
    tries: [...document.querySelectorAll<HTMLElement>('#fortune-tries li')],
    toss: document.getElementById('btn-fortune-toss') as HTMLButtonElement,
    redraw: document.getElementById('btn-fortune-redraw') as HTMLButtonElement,
    slip: document.getElementById('fortune-slip')!,
    no: document.getElementById('slip-no')!,
    gz: document.getElementById('slip-gz')!,
    luck: document.getElementById('slip-luck')!,
    poem: document.getElementById('slip-poem')!,
    explain: document.getElementById('slip-explain')!,
    career: document.getElementById('slip-career')!,
    love: document.getElementById('slip-love')!,
    health: document.getElementById('slip-health')!,
  };

  constructor(private host: FortuneHost, private random: () => number = Math.random) {
    this.el.toss.addEventListener('click', () => this.requestToss());
    this.el.redraw.addEventListener('click', () => this.start());
    document.getElementById('fortune-close')!.addEventListener('click', () => this.close());
    document.getElementById('btn-fortune-done')!.addEventListener('click', () => this.close());
    document.getElementById('btn-fortune-again')!.addEventListener('click', () => this.start());
  }

  get open() { return this.state !== 'idle'; }
  /** E / the action button: the next step of the flow, if any */
  get awaitingToss() { return this.state === 'drawn' || this.state === 'retry'; }

  async start() {
    if (this.state === 'shaking' || this.state === 'tossing') return;
    this.current = FORTUNES[Math.floor(this.random() * FORTUNES.length) % FORTUNES.length];
    this.tosses = 0;
    this.history = [];
    this.setState('shaking');
    this.render();
    await this.host.shake();
    if ((this.state as FortuneState) !== 'shaking') return; // closed meanwhile
    this.setState('drawn');
    this.render();
    this.el.toss.focus({ preventScroll: true });
  }

  /** time of the last verdict: a short lock so one double tap can't fire the next throw by accident */
  private lastVerdictAt = -1e9;
  static readonly COOLDOWN_MS = 450;

  requestToss() {
    if (!this.awaitingToss || performance.now() - this.lastVerdictAt < FortuneFlow.COOLDOWN_MS) return;
    this.setState('tossing');
    this.render();
    this.host.toss();
  }

  onToss(v: Verdict) {
    if (this.state !== 'tossing' || !this.current) return;
    this.lastVerdictAt = performance.now();
    this.tosses++;
    this.history.push(v);
    if (v === 'sheng') this.reveal();
    else this.setState(this.tosses >= MAX_TOSSES ? 'failed' : 'retry');
    this.render();
  }

  /** show the 籤詩 card for a confirmed stick (also used by the verification hook) */
  reveal(no?: number) {
    if (no !== undefined) {
      this.current = FORTUNES[Math.min(60, Math.max(1, Math.round(no))) - 1];
      if (!this.history.length) { this.history = ['sheng']; this.tosses = 1; }
    }
    if (!this.current) return;
    this.setState('revealed');
    this.render();
    this.el.slip.scrollTop = 0;
    (this.el.root as HTMLElement).scrollTop = 0;
  }

  close() {
    if (this.state === 'idle') return;
    this.setState('idle');
    this.current = null;
    this.host.reset();
    this.render();
  }

  private setState(s: FortuneState) {
    const wasOpen = this.open;
    this.state = s;
    if (wasOpen !== this.open) this.host.onOpen(this.open);
  }

  private render() {
    const { el } = this;
    const f = this.current;
    el.root.hidden = this.state === 'idle';
    el.root.dataset.state = this.state;
    const revealed = this.state === 'revealed';
    el.step.hidden = revealed;
    el.slip.hidden = !revealed;
    el.tries.forEach((li, i) => {
      const v = this.history[i];
      li.dataset.v = v ?? '';
      li.textContent = v ? VERDICT_SHORT[v].slice(0, 1) : '';
      li.setAttribute('aria-label', v ? `第${zhNum(i + 1)}次：${VERDICT_SHORT[v]}` : `第${zhNum(i + 1)}次：未擲`);
    });
    if (!f) return;
    const label = `第${zhNum(f.no)}籤・${f.gz}`;
    const left = MAX_TOSSES - this.tosses;
    const last = this.history[this.history.length - 1];
    el.toss.hidden = !(this.state === 'drawn' || this.state === 'retry' || this.state === 'tossing');
    el.toss.disabled = this.state === 'tossing';
    el.redraw.hidden = this.state !== 'failed';
    switch (this.state) {
      case 'shaking':
        el.title.textContent = '搖籤';
        el.msg.textContent = '心裡默念想問的事，輕輕搖動籤筒……';
        break;
      case 'drawn':
        el.title.textContent = `抽到${label}`;
        el.msg.textContent = '到神桌前擲筊，請示是不是這一支籤。';
        el.toss.textContent = '擲筊請示';
        break;
      case 'tossing':
        el.title.textContent = label;
        el.msg.textContent = '擲筊中……';
        break;
      case 'retry':
        el.title.textContent = `${VERDICT_SHORT[last!]}・${label}`;
        el.msg.textContent = last === 'xiao' ? `神明笑而不答。還可以再擲 ${left} 次。` : `神明暫不應允。還可以再擲 ${left} 次。`;
        el.toss.textContent = '再擲一次';
        break;
      case 'failed':
        el.title.textContent = `三次未得聖筊`;
        el.msg.textContent = `${label}不是要給你的。把籤放回籤筒，重新抽一支。`;
        break;
      case 'revealed': {
        el.no.textContent = `第${zhNum(f.no)}籤`;
        el.gz.textContent = f.gz;
        el.luck.textContent = f.luck;
        el.luck.dataset.luck = f.luck;
        el.poem.replaceChildren(...f.poem.map(line => { const s = document.createElement('span'); s.textContent = line; return s; }));
        el.poem.setAttribute('aria-label', f.poem.join('，') + '。');
        el.explain.textContent = f.explain;
        el.career.textContent = f.career;
        el.love.textContent = f.love;
        el.health.textContent = f.health;
        break;
      }
      default:
        break;
    }
  }
}
