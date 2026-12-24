// The game's sound effects, made here from noise and tones: no recordings. Only the New Year's fireworks have any yet.
// On by default; the player's own choice (soundSwitch, at the bottom of the Mayor dialog) is kept on this device. A
// browser plays nothing before the player's first click or key on the page, and what should have sounded by then is
// dropped, as is everything while the page is in the background.
import { copy } from '@globalcity/shared';

const KEY = 'globalcity.sound';
const VOLUME = 0.5;
/** This many sounds at once at the most; more are dropped. */
const MAX_VOICES = 24;
/** A sound starts this far ahead (s): one that starts at once loses its attack. */
const LEAD_S = 0.03;

/** How a sound comes across: `pan` -1 (left) to 1, `gain` 0 to 1, `late` seconds from now. */
export interface Heard {
  pan: number;
  gain: number;
  late?: number;
}

/** The fireworks' sounds on an audio context (a page's, or an offline one's). `rnd`: 0..1. */
export class FireworkSounds {
  private readonly out: GainNode;
  private readonly echo: ConvolverNode;
  private readonly noise: AudioBuffer;
  private voices = 0;

  constructor(
    private readonly ctx: BaseAudioContext,
    private readonly rnd: () => number = Math.random,
  ) {
    const rate = ctx.sampleRate;
    this.noise = ctx.createBuffer(1, rate * 2, rate);
    const n = this.noise.getChannelData(0);
    for (let i = 0; i < n.length; i++) n[i] = rnd() * 2 - 1;
    // the echo off the city: noise dying away, duller as it goes
    const tail = ctx.createBuffer(2, Math.floor(rate * 1.8), rate);
    for (let c = 0; c < 2; c++) {
      const d = tail.getChannelData(c);
      let low = 0;
      for (let i = 0; i < d.length; i++) {
        const k = i / d.length;
        low += (rnd() * 2 - 1 - low) * (0.35 - 0.3 * k);
        d[i] = low * (1 - k) ** 3;
      }
    }
    this.echo = ctx.createConvolver();
    this.echo.buffer = tail;
    this.out = ctx.createGain();
    this.out.gain.value = VOLUME;
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -14;
    limit.ratio.value = 8;
    const wet = ctx.createGain();
    wet.gain.value = 0.3;
    this.out.connect(limit);
    this.out.connect(this.echo).connect(wet).connect(limit);
    limit.connect(ctx.destination);
  }

  /** Where a sound goes: panned, at its loudness. Null when there are too many already. `s`: how long it lasts. */
  private voice(h: Heard, s: number): GainNode | null {
    if (this.voices >= MAX_VOICES || h.gain < 0.02) return null;
    this.voices++;
    const g = this.ctx.createGain(),
      p = this.ctx.createStereoPanner();
    g.gain.value = h.gain;
    p.pan.value = Math.max(-1, Math.min(1, h.pan));
    g.connect(p).connect(this.out);
    const end = this.ctx.createConstantSource(); // (silent: its end is the sound's)
    end.onended = () => {
      this.voices--;
      g.disconnect();
      p.disconnect();
    };
    end.start();
    end.stop(this.ctx.currentTime + LEAD_S + (h.late ?? 0) + s);
    return g;
  }

  /** Noise through a filter falling from `f0` to `f1` Hz, as loud as `peak`, gone in `s` seconds. */
  private hiss(to: AudioNode, at: number, type: BiquadFilterType, f0: number, f1: number, peak: number, s: number, attack = 0.004): void {
    const src = this.ctx.createBufferSource(),
      f = this.ctx.createBiquadFilter(),
      g = this.ctx.createGain();
    src.buffer = this.noise;
    src.loop = true;
    f.type = type;
    f.frequency.setValueAtTime(f0, at);
    f.frequency.exponentialRampToValueAtTime(f1, at + s);
    g.gain.value = 0; // (a sample can come before `at`: a click, at the full volume a gain starts with)
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(peak, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + s);
    src.connect(f).connect(g).connect(to);
    src.start(at, this.rnd() * 1.5);
    src.stop(at + s);
  }
  /** A tone going from `f0` to `f1` Hz. */
  private tone(to: AudioNode, at: number, f0: number, f1: number, peak: number, s: number, attack = 0.005): void {
    const o = this.ctx.createOscillator(),
      g = this.ctx.createGain();
    o.frequency.setValueAtTime(f0, at);
    o.frequency.exponentialRampToValueAtTime(f1, at + s);
    g.gain.value = 0;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(peak, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + s);
    o.connect(g).connect(to);
    o.start(at);
    o.stop(at + s);
  }

  /** A shell leaves its tube, climbing for `rise` seconds: a dull thump, and one in four whistles. */
  launch(h: Heard, rise: number): void {
    const to = this.voice(h, rise + 0.1);
    if (!to) return;
    const at = this.ctx.currentTime + LEAD_S + (h.late ?? 0);
    this.tone(to, at, 130, 55, 0.3, 0.16);
    this.hiss(to, at, 'lowpass', 700, 160, 0.22, 0.2);
    if (this.rnd() < 0.25) this.tone(to, at + 0.05, 900 + 300 * this.rnd(), 2100 + 500 * this.rnd(), 0.035, rise - 0.05, rise * 0.4);
  }

  /** It bursts: the crack, the boom under it, and for some the crackle of their stars going out. */
  burst(h: Heard, crackles: boolean): void {
    const to = this.voice(h, 2);
    if (!to) return;
    const at = this.ctx.currentTime + LEAD_S + (h.late ?? 0),
      deep = 0.8 + 0.5 * this.rnd();
    this.hiss(to, at, 'lowpass', 5200, 220, 0.75, 0.42, 0.002);
    this.hiss(to, at, 'lowpass', 420, 70, 0.8, 0.9 * deep, 0.006);
    this.tone(to, at, 105 / deep, 36, 0.8, 0.55 * deep);
    if (!crackles) return;
    for (let i = 0; i < 34; i++)
      this.hiss(to, at + 0.5 + 1.25 * this.rnd() ** 0.8, 'bandpass', 2600 + 3200 * this.rnd(), 2000, 0.1 + 0.3 * this.rnd(), 0.022, 0.001);
  }
}

let on = ((): boolean => {
  try {
    return localStorage.getItem(KEY) !== '0';
  } catch {
    return true; // (no storage: tests, private mode)
  }
})();
let ctx: AudioContext | null = null;
let fireworks: FireworkSounds | null = null;
let touched = false;

/** From the player's first click or key on, the browser lets the page be heard. */
function touch(): void {
  touched = true;
  if (ctx?.state === 'suspended' && on) void ctx.resume();
}
if (typeof window !== 'undefined') for (const e of ['pointerup', 'keydown'] as const) window.addEventListener(e, touch, { capture: true, passive: true });

/** The fireworks' sounds, or null when nothing would be heard now. */
export function fireworkSounds(): FireworkSounds | null {
  if (!on || !touched || document.hidden || typeof AudioContext === 'undefined') return null;
  if (!ctx) {
    ctx = new AudioContext();
    fireworks = new FireworkSounds(ctx);
  }
  if (ctx.state !== 'running') {
    void ctx.resume();
    return null;
  }
  return fireworks;
}

function setSound(v: boolean): void {
  on = v;
  try {
    localStorage.setItem(KEY, v ? '1' : '0');
  } catch {
    /* private mode */
  }
  if (ctx) void (v ? ctx.resume() : ctx.suspend());
}

/** The switch, a checkbox and its label (at the bottom of the Mayor dialog). */
export function soundSwitch(): HTMLElement {
  const box = document.createElement('input');
  box.type = 'checkbox';
  box.checked = on;
  box.onchange = () => setSound(box.checked);
  const label = document.createElement('label');
  label.className = 'mp-check';
  label.append(box, ` ${copy.mayorPanel.mayor.sound}`);
  return label;
}
