/**
 * Generated music and sound effects with the Web Audio API: no audio files.
 *
 * The music is a gentle pastoral loop (C, G, Am, F) with a pad, bass and a plucked
 * melody built from short motifs. It has three moods:
 * - calm: nobody is hunting
 * - hunt: a flower hunt is running, so it speeds up and drums come in
 * - urgent: the last 15 seconds of your own hunt, with hi-hats on top
 */
export type Mood = 'calm' | 'hunt' | 'urgent';
export type Sfx =
  | 'claim'
  | 'pick'
  | 'trample'
  | 'end'
  | 'sense'
  | 'quest'
  | 'questFar'
  | 'swing'
  | 'shoot'
  | 'block'
  | 'kill'
  | 'disarm'
  | 'revive'
  | 'draw'
  | 'celebrate'
  | 'gasp'
  | 'bounce'
  | 'catch'
  | 'drop'
  | 'sling'
  | 'pigeonHit'
  | 'thud'
  | 'flap';

const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

// Chords as MIDI notes (pad voicing), with the bass root.
const PROGRESSION = [
  { root: 48, pad: [60, 64, 67] }, // C
  { root: 43, pad: [59, 62, 67] }, // G
  { root: 45, pad: [60, 64, 69] }, // Am
  { root: 41, pad: [60, 65, 69] }, // F
];
// C major pentatonic over two octaves for the melody.
const SCALE = [72, 74, 76, 79, 81, 84, 86, 88];

const TEMPO: Record<Mood, number> = { calm: 84, hunt: 112, urgent: 126 };

export class Music {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  private sfxBus!: GainNode;
  private noise!: AudioBuffer;
  private timer: number | null = null;
  private nextStepTime = 0;
  private step = 0; // 8th-note steps
  private motif: (number | null)[] = [];
  private motifBar = -1;
  mood: Mood = 'calm';
  private _muted = false;
  private _volume = 0.7;

  constructor() {
    try {
      this._muted = localStorage.getItem('flowerhunt.muted') === '1';
      const v = localStorage.getItem('flowerhunt.volume');
      if (v !== null) this._volume = Math.min(1, Math.max(0, Number(v)));
    } catch {
      /* storage may be unavailable */
    }
  }

  get muted() {
    return this._muted;
  }
  get volume() {
    return this._volume;
  }

  /** Must be called from a user gesture (a click or key press). */
  start() {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(ctx.destination);
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = 0.55;
    this.musicBus.connect(this.master);
    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = 0.8;
    this.sfxBus.connect(this.master);
    this.applyVolume();

    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    this.nextStepTime = ctx.currentTime + 0.1;
    this.timer = window.setInterval(() => this.schedule(), 25);
  }

  stop() {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    void this.ctx?.close();
    this.ctx = null;
  }

  setMuted(m: boolean) {
    this._muted = m;
    this.applyVolume();
    try {
      localStorage.setItem('flowerhunt.muted', m ? '1' : '0');
    } catch {
      /* ignore */
    }
  }

  setVolume(v: number) {
    this._volume = Math.min(1, Math.max(0, v));
    this.applyVolume();
    try {
      localStorage.setItem('flowerhunt.volume', String(this._volume));
    } catch {
      /* ignore */
    }
  }

  private applyVolume() {
    if (!this.ctx) return;
    const target = this._muted ? 0 : this._volume;
    this.master.gain.setTargetAtTime(target, this.ctx.currentTime, 0.05);
  }

  // ---- music scheduling ----------------------------------------------------

  private schedule() {
    const ctx = this.ctx;
    if (!ctx) return;
    while (this.nextStepTime < ctx.currentTime + 0.12) {
      this.playStep(this.step, this.nextStepTime);
      const eighth = 60 / TEMPO[this.mood] / 2;
      this.nextStepTime += eighth;
      this.step++;
    }
  }

  private playStep(step: number, t: number) {
    const bar = Math.floor(step / 8);
    const inBar = step % 8;
    const chord = PROGRESSION[bar % PROGRESSION.length];
    const beat = 60 / TEMPO[this.mood];

    if (inBar === 0) {
      // Pad holds the whole bar.
      for (const n of chord.pad) this.pad(midi(n), t, beat * 4);
      // A new motif every two bars; the second bar repeats it shifted to the chord.
      if (bar % 2 === 0 && bar !== this.motifBar) {
        this.motifBar = bar;
        this.motif = this.makeMotif();
      }
    }
    // Bass on beats 1 and 3 (and an 8th pickup when hunting).
    if (inBar === 0 || inBar === 4) this.bass(midi(chord.root), t, beat * 1.6);
    if (this.mood !== 'calm' && inBar === 7) this.bass(midi(chord.root + 7), t, beat * 0.4);

    // Melody.
    const note = this.motif[inBar];
    if (note !== null && note !== undefined) {
      const shift = bar % 2 === 1 ? (bar % 4 === 1 ? -1 : 1) : 0;
      const idx = Math.max(0, Math.min(SCALE.length - 1, note + shift));
      this.pluck(midi(SCALE[idx]), t, beat * 0.9);
    }

    // Drums.
    if (this.mood !== 'calm') {
      if (inBar === 0 || inBar === 4 || (this.mood === 'urgent' && inBar === 6)) this.kick(t);
      if (inBar === 2 || inBar === 6) this.snare(t);
    } else if (inBar === 0 && bar % 2 === 0) {
      this.kick(t, 0.35);
    }
    if (this.mood === 'urgent') {
      this.hat(t, 0.5);
      this.hat(t + beat / 4, 0.3);
    } else if (this.mood === 'hunt') {
      this.hat(t, inBar % 2 === 0 ? 0.25 : 0.4);
    }
  }

  private makeMotif(): (number | null)[] {
    const restChance = this.mood === 'calm' ? 0.45 : 0.25;
    const out: (number | null)[] = [];
    let pos = Math.floor(Math.random() * 4) + 1;
    for (let i = 0; i < 8; i++) {
      if (i > 0 && Math.random() < restChance) {
        out.push(null);
        continue;
      }
      pos = Math.max(0, Math.min(SCALE.length - 1, pos + [-2, -1, -1, 0, 1, 1, 2][Math.floor(Math.random() * 7)]));
      out.push(pos);
    }
    return out;
  }

  // ---- instruments ---------------------------------------------------------

  private env(t: number, attack: number, peak: number, decay: number, bus: GainNode): GainNode {
    const g = this.ctx!.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    g.connect(bus);
    return g;
  }

  private osc(type: OscillatorType, freq: number, t: number, dur: number, out: AudioNode) {
    const o = this.ctx!.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.connect(out);
    o.start(t);
    o.stop(t + dur + 0.05);
    return o;
  }

  private pad(freq: number, t: number, dur: number) {
    const ctx = this.ctx!;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1200;
    const g = this.env(t, dur * 0.3, 0.05, dur * 0.75, this.musicBus);
    lp.connect(g);
    this.osc('triangle', freq, t, dur, lp);
    const o2 = this.osc('sine', freq * 1.003, t, dur, lp);
    o2.detune.value = 6;
  }

  private bass(freq: number, t: number, dur: number) {
    const g = this.env(t, 0.01, 0.22, dur, this.musicBus);
    this.osc('sine', freq, t, dur, g);
    const g2 = this.env(t, 0.01, 0.05, dur * 0.4, this.musicBus);
    this.osc('triangle', freq * 2, t, dur * 0.4, g2);
  }

  private pluck(freq: number, t: number, dur: number) {
    const ctx = this.ctx!;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(4000, t);
    lp.frequency.exponentialRampToValueAtTime(800, t + dur);
    const g = this.env(t, 0.005, 0.12, dur, this.musicBus);
    lp.connect(g);
    this.osc('triangle', freq, t, dur, lp);
    this.osc('square', freq * 2, t, dur * 0.3, this.env(t, 0.005, 0.015, dur * 0.3, this.musicBus));
  }

  private kick(t: number, level = 0.6) {
    const ctx = this.ctx!;
    const g = this.env(t, 0.003, level, 0.25, this.musicBus);
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.2);
    o.connect(g);
    o.start(t);
    o.stop(t + 0.3);
  }

  private noiseHit(t: number, level: number, decay: number, filter: BiquadFilterType, freq: number, bus: GainNode) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = filter;
    f.frequency.value = freq;
    const g = this.env(t, 0.002, level, decay, bus);
    src.connect(f).connect(g);
    src.start(t, Math.random() * 0.5);
    src.stop(t + decay + 0.05);
  }

  private snare(t: number) {
    this.noiseHit(t, 0.18, 0.15, 'bandpass', 1800, this.musicBus);
  }

  private hat(t: number, level: number) {
    this.noiseHit(t, 0.06 * level, 0.04, 'highpass', 7000, this.musicBus);
  }

  // ---- sound effects -------------------------------------------------------

  play(s: Sfx) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + 0.01;
    const tone = (n: number, at: number, dur: number, type: OscillatorType = 'triangle', level = 0.25) =>
      this.osc(type, midi(n), t + at, dur, this.env(t + at, 0.005, level, dur, this.sfxBus));
    switch (s) {
      case 'claim':
        [72, 76, 79, 84].forEach((n, i) => tone(n, i * 0.09, 0.35));
        break;
      case 'pick':
        tone(84, 0, 0.15);
        tone(91, 0.07, 0.3);
        break;
      case 'trample':
        this.noiseHit(t, 0.35, 0.18, 'lowpass', 600, this.sfxBus);
        tone(55, 0, 0.2, 'sine', 0.2);
        break;
      case 'sense':
        [88, 91, 96].forEach((n, i) => tone(n, i * 0.05, 0.6, 'sine', 0.08));
        break;
      case 'end':
        [84, 79, 76, 72].forEach((n, i) => tone(n, i * 0.12, 0.5));
        break;
      case 'quest':
        // A low, solemn chord: you took a quest.
        [48, 55, 60, 63].forEach((n, i) => tone(n, i * 0.04, 0.9, 'sawtooth', 0.07));
        tone(72, 0.2, 0.6, 'sine', 0.12);
        break;
      case 'questFar':
        tone(60, 0, 0.6, 'sine', 0.08);
        break;
      case 'swing':
        this.whoosh(t);
        break;
      case 'draw':
        this.creak(t);
        break;
      case 'gasp':
        this.gasp(t);
        break;
      case 'celebrate':
        // A bright fanfare with bells: a devil disarmed!
        [72, 76, 79, 84].forEach((n, i) => tone(n, i * 0.08, 0.3, 'square', 0.06));
        [84, 88, 91, 96].forEach((n, i) => tone(n, 0.36 + i * 0.05, 0.9, 'triangle', 0.16));
        tone(60, 0.36, 1.0, 'sawtooth', 0.05);
        for (let k = 0; k < 8; k++) tone(96 + ((k * 5) % 12), 0.5 + k * 0.06, 0.25, 'sine', 0.06);
        break;
      case 'shoot': {
        // The string's twang, then the arrow's hiss.
        const ctx2 = this.ctx!;
        const g = this.env(t, 0.002, 0.3, 0.25, this.sfxBus);
        const o = ctx2.createOscillator();
        o.type = 'triangle';
        o.frequency.setValueAtTime(220, t);
        o.frequency.exponentialRampToValueAtTime(110, t + 0.2);
        o.connect(g);
        o.start(t);
        o.stop(t + 0.3);
        this.noiseHit(t + 0.02, 0.12, 0.35, 'highpass', 4000, this.sfxBus);
        break;
      }
      case 'block':
        // A wooden knock and a ring.
        this.noiseHit(t, 0.4, 0.1, 'lowpass', 900, this.sfxBus);
        tone(88, 0, 0.4, 'square', 0.05);
        tone(95, 0.01, 0.3, 'sine', 0.08);
        break;
      case 'kill':
        this.noiseHit(t, 0.3, 0.2, 'lowpass', 500, this.sfxBus);
        this.gasp(t + 0.03);
        [67, 63, 58].forEach((n, i) => tone(n, 0.45 + i * 0.14, 0.5, 'sine', 0.1));
        break;
      case 'disarm':
        tone(79, 0, 0.12, 'square', 0.06);
        [76, 83, 88].forEach((n, i) => tone(n, 0.08 + i * 0.07, 0.4));
        break;
      case 'revive':
        [60, 64, 67, 72, 76, 79].forEach((n, i) => tone(n, i * 0.06, 0.8, 'sine', 0.12));
        break;
      case 'bounce': {
        // A soft, hollow pop of a ball being hit.
        const g = this.env(t, 0.002, 0.3, 0.18, this.sfxBus);
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(330, t);
        o.frequency.exponentialRampToValueAtTime(140, t + 0.12);
        o.connect(g);
        o.start(t);
        o.stop(t + 0.2);
        this.noiseHit(t, 0.12, 0.05, 'bandpass', 1200, this.sfxBus);
        break;
      }
      case 'catch':
        // Your catch: the pop, and a bright little chime because it paid.
        this.play('bounce');
        tone(79, 0.05, 0.2);
        tone(86, 0.11, 0.3);
        break;
      case 'drop':
        // A dull thud on the grass and a falling sigh.
        this.noiseHit(t, 0.3, 0.15, 'lowpass', 400, this.sfxBus);
        [67, 64, 60].forEach((n, i) => tone(n, 0.1 + i * 0.1, 0.3, 'sine', 0.08));
        break;
      case 'sling': {
        // The rubber snaps forward, then the stone whirs off.
        const g = this.env(t, 0.002, 0.25, 0.12, this.sfxBus);
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(700, t);
        o.frequency.exponentialRampToValueAtTime(180, t + 0.1);
        o.connect(g);
        o.start(t);
        o.stop(t + 0.15);
        this.noiseHit(t + 0.01, 0.08, 0.2, 'bandpass', 2500, this.sfxBus);
        break;
      }
      case 'thud':
        this.noiseHit(t, 0.3, 0.08, 'lowpass', 700, this.sfxBus);
        break;
      case 'pigeonHit':
        // A soft thud, a puff of feathers and a happy little chime.
        this.noiseHit(t, 0.35, 0.08, 'lowpass', 700, this.sfxBus);
        this.noiseHit(t + 0.03, 0.12, 0.25, 'highpass', 5000, this.sfxBus);
        [84, 88, 91].forEach((n, i) => tone(n, 0.06 + i * 0.06, 0.3, 'triangle', 0.14));
        break;
      case 'flap':
        // Wings clapping as pigeons take off.
        for (let k = 0; k < 7; k++) this.noiseHit(t + k * 0.065, 0.16 * (1 - k / 9), 0.05, 'bandpass', 1100 + k * 60, this.sfxBus);
        break;
    }
  }

  /** A sword cutting the air: a quick sweep of filtered noise. */
  private whoosh(t: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 2;
    f.frequency.setValueAtTime(500, t);
    f.frequency.exponentialRampToValueAtTime(3500, t + 0.12);
    f.frequency.exponentialRampToValueAtTime(800, t + 0.25);
    const g = this.env(t, 0.03, 0.5, 0.22, this.sfxBus);
    src.connect(f).connect(g);
    src.start(t, Math.random() * 0.5);
    src.stop(t + 0.35);
  }

  /** A bow being drawn: a creaking, rising strain over the whole draw. */
  private creak(t: number) {
    const ctx = this.ctx!;
    const dur = 0.95;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.12, t + 0.15);
    g.gain.setValueAtTime(0.12, t + dur - 0.1);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(this.sfxBus);
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 8;
    f.frequency.setValueAtTime(300, t);
    f.frequency.linearRampToValueAtTime(900, t + dur);
    f.connect(g);
    // Wood creak: a buzzy low tone with a stuttering pitch.
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(70, t);
    o.frequency.linearRampToValueAtTime(130, t + dur);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 23;
    const lg = ctx.createGain();
    lg.gain.value = 18;
    lfo.connect(lg).connect(o.frequency);
    o.connect(f);
    o.start(t);
    lfo.start(t);
    o.stop(t + dur + 0.05);
    lfo.stop(t + dur + 0.05);
  }

  /** A short cartoon gasp or yelp: a falling voice through two vowel formants. */
  private gasp(t: number) {
    const ctx = this.ctx!;
    const pitch = 380 + Math.random() * 260;
    const dur = 0.45 + Math.random() * 0.2;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(0.5, t + 0.03);
    out.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    out.connect(this.sfxBus);
    for (const [freq, q, level] of [
      [800, 6, 1],
      [1250, 8, 0.6],
      [2600, 10, 0.25],
    ]) {
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.setValueAtTime(freq, t);
      f.frequency.linearRampToValueAtTime(freq * 0.8, t + dur);
      f.Q.value = q;
      const fg = ctx.createGain();
      fg.gain.value = level;
      f.connect(fg).connect(out);
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(pitch, t);
      o.frequency.linearRampToValueAtTime(pitch * 1.25, t + 0.06);
      o.frequency.exponentialRampToValueAtTime(pitch * 0.55, t + dur);
      o.connect(f);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
    // Breath.
    this.noiseHit(t, 0.12, dur * 0.6, 'bandpass', 1500, this.sfxBus);
  }
}
