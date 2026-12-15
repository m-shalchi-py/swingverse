import type { WeaponType } from './constants';

type NoiseOpts = {
  t: number;
  dur: number;
  gain: number;
  type: BiquadFilterType;
  freq: number;
  freqEnd?: number;
  q?: number;
  wet?: number;
  echo?: number;
  attack?: number;
};

type ToneOpts = {
  t: number;
  freq: number;
  freqEnd?: number;
  dur: number;
  gain: number;
  type?: OscillatorType;
  wet?: number;
  echo?: number;
  attack?: number;
};

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

class AudioEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private bus!: BiquadFilterNode;
  private comp!: DynamicsCompressorNode;
  private hallIn!: GainNode;
  private roomIn!: GainNode;
  private echoIn!: GainNode;
  private noise!: AudioBuffer;
  private ambience: { gain: GainNode; nodes: AudioScheduledSourceNode[] } | null = null;
  ambTimer = 0;
  private lastTick = 0;
  private lastRack = 0;
  weapon: WeaponType = 'revolver';
  muted = false;

  /* ------------------------------------------------------------------ */
  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const AC: typeof AudioContext | undefined =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    if (ctx.state === 'suspended') void ctx.resume();

    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -10;
    this.comp.knee.value = 14;
    this.comp.ratio.value = 6;
    this.comp.attack.value = 0.002;
    this.comp.release.value = 0.22;

    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;

    this.bus = ctx.createBiquadFilter();
    this.bus.type = 'lowpass';
    this.bus.frequency.value = 20000;
    this.bus.Q.value = 0.7;

    this.bus.connect(this.comp);
    this.comp.connect(this.master);
    this.master.connect(ctx.destination);

    // small room (early reflections) + big hall tail
    const room = ctx.createConvolver();
    room.buffer = this.impulse(0.55, 3.2);
    this.roomIn = ctx.createGain();
    this.roomIn.connect(room);
    room.connect(this.bus);

    const hall = ctx.createConvolver();
    hall.buffer = this.impulse(3.0, 2.3);
    this.hallIn = ctx.createGain();
    this.hallIn.connect(hall);
    hall.connect(this.bus);

    // slap-back echo bouncing off the brick walls
    const dl = ctx.createDelay(1);
    dl.delayTime.value = 0.093;
    const fb = ctx.createGain();
    fb.gain.value = 0.3;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2400;
    this.echoIn = ctx.createGain();
    this.echoIn.connect(dl);
    dl.connect(lp);
    lp.connect(fb);
    fb.connect(dl);
    const echoOut = ctx.createGain();
    echoOut.gain.value = 0.55;
    lp.connect(echoOut);
    echoOut.connect(this.bus);

    this.noise = this.makeNoise(5);
  }

  get ready() {
    return !!this.ctx && this.ctx.state === 'running';
  }

  private get now() {
    return this.ctx!.currentTime;
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.now, 0.05);
  }

  setWeapon(w: WeaponType) {
    this.weapon = w;
  }

  /* ------------------------------------------------------------------ */
  private impulse(seconds: number, decay: number) {
    const ctx = this.ctx!;
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * seconds);
    const buf = ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let lpState = 0;
      for (let i = 0; i < len; i++) {
        const env = Math.pow(1 - i / len, decay);
        // darker as time goes on – like real air absorption
        const k = 0.15 + 0.85 * (1 - i / len);
        lpState += ((Math.random() * 2 - 1) - lpState) * k;
        d[i] = lpState * env;
      }
    }
    return buf;
  }

  private makeNoise(seconds: number) {
    const ctx = this.ctx!;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  private distCurve(k: number) {
    const n = 1024;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = Math.tanh(k * x) / Math.tanh(k);
    }
    return curve;
  }

  private out(node: AudioNode, wet = 0.15, echo = 0) {
    node.connect(this.bus);
    if (wet > 0) {
      const g1 = this.ctx!.createGain();
      g1.gain.value = wet * 0.6;
      node.connect(g1);
      g1.connect(this.roomIn);
      const g2 = this.ctx!.createGain();
      g2.gain.value = wet;
      node.connect(g2);
      g2.connect(this.hallIn);
    }
    if (echo > 0) {
      const g3 = this.ctx!.createGain();
      g3.gain.value = echo;
      node.connect(g3);
      g3.connect(this.echoIn);
    }
  }

  private noiseBurst(o: NoiseOpts) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = o.type;
    f.frequency.setValueAtTime(o.freq, o.t);
    if (o.freqEnd) f.frequency.exponentialRampToValueAtTime(o.freqEnd, o.t + o.dur);
    f.Q.value = o.q ?? 1;
    const g = ctx.createGain();
    const a = o.attack ?? 0.002;
    g.gain.setValueAtTime(0.0001, o.t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.gain), o.t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, o.t + a + o.dur);
    src.connect(f);
    f.connect(g);
    this.out(g, o.wet ?? 0.15, o.echo ?? 0);
    const maxOff = Math.max(0, this.noise.duration - (a + o.dur) - 0.1);
    src.start(o.t, Math.random() * maxOff);
    src.stop(o.t + a + o.dur + 0.05);
  }

  private tone(o: ToneOpts) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(o.freq, o.t);
    if (o.freqEnd) osc.frequency.exponentialRampToValueAtTime(o.freqEnd, o.t + o.dur);
    const g = ctx.createGain();
    const a = o.attack ?? 0.004;
    g.gain.setValueAtTime(0.0001, o.t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.gain), o.t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, o.t + a + o.dur);
    osc.connect(g);
    this.out(g, o.wet ?? 0.1, o.echo ?? 0);
    osc.start(o.t);
    osc.stop(o.t + a + o.dur + 0.05);
  }

  /** inharmonic partials = a believable "metal object" ring */
  private metal(t: number, base: number, dur: number, gain: number, wet = 0.25) {
    const ratios = [1, 2.76, 5.4, 8.9];
    ratios.forEach((r, i) => {
      this.tone({ t, freq: base * r, dur: dur / (1 + i * 0.7), gain: gain / (1 + i * 0.9), type: 'sine', wet, attack: 0.001 });
    });
  }

  /* ------------------------------------------------------------------ UI */
  ui() {
    if (!this.ready) return;
    this.tone({ t: this.now, freq: 1250, freqEnd: 900, dur: 0.05, gain: 0.05, type: 'triangle', wet: 0.05 });
  }

  /* ------------------------------------------------------- mechanical */
  /** revolver cylinder ratchet tick */
  tick(vol = 1) {
    if (!this.ready) return;
    const t = this.now;
    if (t - this.lastTick < 0.016) return;
    this.lastTick = t;
    const v = vol * rnd(0.8, 1.15);
    this.noiseBurst({ t, dur: 0.014, gain: 0.34 * v, type: 'bandpass', freq: rnd(3400, 4600), q: 4, wet: 0.08 });
    this.tone({ t, freq: rnd(300, 360), freqEnd: 190, dur: 0.035, gain: 0.1 * v, wet: 0.05 });
    this.metal(t, rnd(1900, 2400), 0.06, 0.022 * v, 0.1);
  }

  /** shotgun slide moving back */
  rackBack() {
    if (!this.ready) return;
    const t = this.now;
    if (t - this.lastRack < 0.09) return;
    this.lastRack = t;
    this.noiseBurst({ t, dur: 0.11, gain: 0.3, type: 'bandpass', freq: 800, freqEnd: 2300, q: 1.2, attack: 0.012, wet: 0.2 });
    const c = t + 0.1;
    this.noiseBurst({ t: c, dur: 0.035, gain: 0.75, type: 'highpass', freq: 1400, wet: 0.35, echo: 0.2 });
    this.metal(c, 1250, 0.2, 0.07, 0.3);
    this.tone({ t: c, freq: 150, freqEnd: 70, dur: 0.07, gain: 0.4, wet: 0.15 });
  }

  /** shotgun slide slamming forward */
  rackFwd() {
    if (!this.ready) return;
    const t = this.now;
    this.lastRack = t;
    this.noiseBurst({ t, dur: 0.1, gain: 0.26, type: 'bandpass', freq: 1900, freqEnd: 650, q: 1.1, attack: 0.012, wet: 0.2 });
    const c = t + 0.09;
    this.noiseBurst({ t: c, dur: 0.05, gain: 1.0, type: 'highpass', freq: 1000, wet: 0.4, echo: 0.3 });
    this.tone({ t: c, freq: 130, freqEnd: 55, dur: 0.12, gain: 0.7, wet: 0.2 });
    this.metal(c, 880, 0.3, 0.1, 0.35);
    this.noiseBurst({ t: c + 0.05, dur: 0.04, gain: 0.35, type: 'bandpass', freq: 3200, q: 3, wet: 0.2 });
  }

  /** hammer being cocked (two stage) */
  cock() {
    if (!this.ready) return;
    if (this.weapon === 'shotgun') {
      const t = this.now;
      this.noiseBurst({ t, dur: 0.02, gain: 0.25, type: 'bandpass', freq: 3000, q: 3, wet: 0.1 });
      return;
    }
    const t = this.now;
    this.noiseBurst({ t, dur: 0.03, gain: 0.35, type: 'bandpass', freq: 2400, q: 2, wet: 0.12 });
    this.tone({ t, freq: 1900, dur: 0.05, gain: 0.06, type: 'triangle', wet: 0.1 });
    this.noiseBurst({ t: t + 0.075, dur: 0.025, gain: 0.55, type: 'bandpass', freq: 3600, q: 2.5, wet: 0.15 });
    this.metal(t + 0.075, 2600, 0.12, 0.05, 0.15);
    this.tone({ t: t + 0.075, freq: 210, freqEnd: 110, dur: 0.05, gain: 0.25, wet: 0.1 });
  }

  /** the empty "click" — survived */
  dryFire() {
    if (!this.ready) return;
    const t = this.now;
    if (this.weapon === 'shotgun') {
      this.noiseBurst({ t, dur: 0.03, gain: 0.95, type: 'bandpass', freq: 1900, q: 1.5, wet: 0.5, echo: 0.2 });
      this.tone({ t, freq: 190, freqEnd: 105, dur: 0.1, gain: 0.55, wet: 0.2 });
      this.metal(t, 700, 0.3, 0.05, 0.4);
    } else {
      this.noiseBurst({ t, dur: 0.045, gain: 1.0, type: 'highpass', freq: 2400, wet: 0.45, echo: 0.15 });
      this.metal(t, 3050, 0.25, 0.1, 0.4);
      this.tone({ t, freq: 240, freqEnd: 90, dur: 0.09, gain: 0.5, wet: 0.15 });
    }
    // dark relief swell + a long exhale
    this.tone({ t: t + 0.25, freq: 110, freqEnd: 82, dur: 1.3, gain: 0.08, type: 'triangle', attack: 0.25, wet: 0.5 });
    this.exhale(0.45, 0.14);
    this.gulp(0.05);
  }

  /** the gunshot */
  bang() {
    if (!this.ready) return;
    const ctx = this.ctx!;
    const t = this.now;
    const sg = this.weapon === 'shotgun';
    const P = sg ? 1.45 : 1;

    // 1. supersonic crack
    this.noiseBurst({ t, dur: 0.045, gain: 2.0 * P, type: 'highpass', freq: 1300, wet: 0.5, echo: 0.5 });
    // 2. mid "bark"
    this.noiseBurst({ t, dur: 0.14, gain: 1.7 * P, type: 'bandpass', freq: sg ? 2600 : 3600, freqEnd: 600, q: 0.6, wet: 0.7, echo: 0.4 });
    // 3. body / muzzle blast
    this.noiseBurst({ t, dur: sg ? 0.95 : 0.55, gain: 1.9 * P, type: 'lowpass', freq: 8000, freqEnd: sg ? 140 : 220, q: 0.6, wet: 1, echo: 0.35 });
    // 4. chest-thumping boom (distorted)
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(sg ? 115 : 155, t);
    o.frequency.exponentialRampToValueAtTime(sg ? 24 : 32, t + (sg ? 0.9 : 0.55));
    const ws = ctx.createWaveShaper();
    ws.curve = this.distCurve(sg ? 11 : 8);
    const g = ctx.createGain();
    g.gain.setValueAtTime(sg ? 2.3 : 1.7, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + (sg ? 1.5 : 1.0));
    o.connect(ws);
    ws.connect(g);
    this.out(g, 0.6, 0.2);
    o.start(t);
    o.stop(t + 1.6);
    // 5. sub drop
    this.tone({ t, freq: 52, freqEnd: 24, dur: sg ? 1.5 : 1.0, gain: sg ? 1.1 : 0.7, wet: 0.2 });

    if (sg) {
      // pellets raking the walls / table
      for (let i = 0; i < 12; i++) {
        this.noiseBurst({ t: t + 0.05 + Math.random() * 0.5, dur: 0.018, gain: rnd(0.08, 0.2), type: 'bandpass', freq: rnd(2500, 7000), q: 3, wet: 0.35, echo: 0.1 });
      }
      this.noiseBurst({ t: t + 0.02, dur: 0.35, gain: 0.5, type: 'bandpass', freq: 500, freqEnd: 150, q: 0.8, wet: 0.5 });
    } else {
      // cylinder-gap metallic ring
      this.metal(t + 0.005, 1850, 0.5, 0.06, 0.5);
      this.noiseBurst({ t: t + 0.03, dur: 0.12, gain: 0.35, type: 'bandpass', freq: 5200, q: 2, wet: 0.5, echo: 0.3 });
    }

    // 6. rumbling reverb tail of the room
    this.noiseBurst({ t: t + 0.05, dur: sg ? 3.2 : 2.5, gain: sg ? 0.5 : 0.36, type: 'lowpass', freq: 1400, freqEnd: 110, q: 0.5, attack: 0.06, wet: 1 });

    // 7. wet impact
    this.noiseBurst({ t: t + 0.035, dur: 0.1, gain: 0.55, type: 'lowpass', freq: 900, freqEnd: 250, wet: 0.1 });
    this.noiseBurst({ t: t + 0.04, dur: 0.06, gain: 0.16, type: 'bandpass', freq: 2500, q: 1.5, wet: 0.1 });

    // 8. hearing goes muffled, then slowly comes back
    const f = this.bus.frequency;
    f.cancelScheduledValues(t);
    f.setValueAtTime(20000, t);
    f.setValueAtTime(20000, t + 0.1);
    f.exponentialRampToValueAtTime(260, t + 0.32);
    f.setValueAtTime(260, t + (sg ? 2.4 : 1.8));
    f.exponentialRampToValueAtTime(20000, t + (sg ? 8 : 6));

    // 9. tinnitus (bypasses the muffle)
    const r = ctx.createOscillator();
    r.frequency.value = sg ? 3800 : 4300;
    const rg = ctx.createGain();
    rg.gain.setValueAtTime(0.0001, t);
    rg.gain.linearRampToValueAtTime(sg ? 0.06 : 0.045, t + 0.25);
    rg.gain.exponentialRampToValueAtTime(0.0001, t + (sg ? 7 : 5.2));
    r.connect(rg);
    rg.connect(this.comp);
    r.start(t);
    r.stop(t + (sg ? 7.2 : 5.4));

    this.bodyFall(t + 0.02);
  }

  /** chair & body hitting the floor */
  private bodyFall(t: number) {
    this.noiseBurst({ t, dur: 0.3, gain: 0.14, type: 'bandpass', freq: 500, freqEnd: 900, q: 2, wet: 0.2 });
    const c = t + 0.42;
    this.noiseBurst({ t: c, dur: 0.22, gain: 0.9, type: 'lowpass', freq: 1100, wet: 0.35, echo: 0.1 });
    this.tone({ t: c, freq: 95, freqEnd: 52, dur: 0.22, gain: 0.8, wet: 0.2 });
    [0.02, 0.11, 0.21, 0.33].forEach((d, i) => {
      this.tone({ t: c + d, freq: rnd(330, 480) * (1 - i * 0.08), freqEnd: 240, dur: 0.06, gain: 0.3 / (1 + i), type: 'triangle', wet: 0.3 });
      this.noiseBurst({ t: c + d, dur: 0.03, gain: 0.35 / (1 + i), type: 'bandpass', freq: rnd(700, 1400), q: 2, wet: 0.25 });
    });
    const b = t + 0.5;
    this.tone({ t: b, freq: 68, freqEnd: 30, dur: 0.38, gain: 1.0, wet: 0.2 });
    this.noiseBurst({ t: b, dur: 0.3, gain: 0.55, type: 'lowpass', freq: 320, wet: 0.2 });
    this.noiseBurst({ t: b + 0.03, dur: 0.55, gain: 0.07, type: 'bandpass', freq: 2600, q: 0.5, attack: 0.05, wet: 0.2 });
  }

  /* ------------------------------------------------------------ body */
  /** lub-dub */
  heartbeat(intensity: number) {
    if (!this.ready) return;
    const t = this.now;
    const v = (0.25 + 0.75 * Math.min(1, intensity)) * rnd(0.92, 1.05);
    this.tone({ t, freq: rnd(60, 68), freqEnd: 38, dur: 0.17, gain: 0.8 * v, wet: 0 });
    this.noiseBurst({ t, dur: 0.07, gain: 0.14 * v, type: 'lowpass', freq: 180, wet: 0 });
    this.noiseBurst({ t: t + 0.01, dur: 0.1, gain: 0.025 * v, type: 'bandpass', freq: 420, q: 1, wet: 0 });
    this.tone({ t: t + 0.18, freq: rnd(52, 58), freqEnd: 34, dur: 0.14, gain: 0.52 * v, wet: 0 });
  }

  /** nervous breathing */
  breath(intensity: number) {
    if (!this.ready) return;
    const t = this.now;
    const v = 0.05 + intensity * 0.09;
    this.noiseBurst({ t, dur: 0.25, gain: v, type: 'bandpass', freq: 1500, freqEnd: 2300, q: 0.6, attack: 0.2, wet: 0.12 });
    this.noiseBurst({ t: t + 0.5, dur: 0.4, gain: v * 0.85, type: 'bandpass', freq: 1000, freqEnd: 600, q: 0.6, attack: 0.1, wet: 0.12 });
  }

  exhale(delay = 0, gain = 0.12) {
    if (!this.ready) return;
    const t = this.now + delay;
    this.noiseBurst({ t, dur: 1.1, gain, type: 'bandpass', freq: 1200, freqEnd: 500, q: 0.7, attack: 0.25, wet: 0.2 });
  }

  gulp(delay = 0) {
    if (!this.ready) return;
    const t = this.now + delay;
    this.tone({ t, freq: 250, freqEnd: 80, dur: 0.13, gain: 0.09, wet: 0.05 });
    this.noiseBurst({ t, dur: 0.1, gain: 0.07, type: 'lowpass', freq: 600, wet: 0.05 });
    this.noiseBurst({ t: t + 0.12, dur: 0.02, gain: 0.05, type: 'bandpass', freq: 1800, q: 3, wet: 0.05 });
  }

  /** wooden chair creaking under a tense body */
  creak() {
    if (!this.ready) return;
    const ctx = this.ctx!;
    const t = this.now;
    const dur = rnd(0.25, 0.5);
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    const f0 = rnd(70, 120);
    o.frequency.setValueAtTime(f0, t);
    o.frequency.linearRampToValueAtTime(f0 * rnd(1.2, 1.6), t + dur);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = rnd(480, 900);
    bp.Q.value = 7;
    const tr = ctx.createGain();
    tr.gain.value = 0.6;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = rnd(26, 44);
    const lg = ctx.createGain();
    lg.gain.value = 0.4;
    lfo.connect(lg);
    lg.connect(tr.gain);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(0.1, t + dur * 0.3);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(bp);
    bp.connect(tr);
    tr.connect(env);
    this.out(env, 0.3);
    o.start(t);
    lfo.start(t);
    o.stop(t + dur + 0.05);
    lfo.stop(t + dur + 0.05);
  }

  /* --------------------------------------------------------- scenes */
  /** gun sliding / spinning on the table */
  tableSpin(duration: number) {
    if (!this.ready) return;
    const t = this.now;
    this.noiseBurst({ t, dur: duration, gain: 0.22, type: 'bandpass', freq: 1400, freqEnd: 180, q: 1.4, attack: 0.05, wet: 0.2 });
    this.noiseBurst({ t, dur: duration, gain: 0.1, type: 'lowpass', freq: 400, freqEnd: 90, attack: 0.1, wet: 0.1 });
  }

  /** cylinder spin start / shells being shuffled */
  spinStart() {
    if (!this.ready) return;
    const t = this.now;
    if (this.weapon === 'shotgun') {
      for (let i = 0; i < 9; i++) {
        const tt = t + i * 0.1 + Math.random() * 0.05;
        this.noiseBurst({ t: tt, dur: 0.02, gain: rnd(0.12, 0.25), type: 'bandpass', freq: rnd(2200, 4800), q: 3, wet: 0.2 });
        this.tone({ t: tt, freq: rnd(900, 1500), dur: 0.05, gain: 0.04, type: 'triangle', wet: 0.2 });
      }
    } else {
      this.noiseBurst({ t, dur: 0.45, gain: 0.25, type: 'bandpass', freq: 2200, freqEnd: 500, q: 1.2, attack: 0.02, wet: 0.2 });
      this.metal(t, 2300, 0.2, 0.04, 0.2);
    }
  }

  /** reloading: rounds in, action closed */
  reload(bullets: number) {
    if (!this.ready) return;
    const t = this.now;
    if (this.weapon === 'shotgun') {
      for (let i = 0; i < bullets; i++) {
        const tt = t + 0.15 + i * 0.34;
        this.noiseBurst({ t: tt, dur: 0.045, gain: 0.5, type: 'bandpass', freq: 1700, q: 2, wet: 0.25 });
        this.tone({ t: tt, freq: 210, freqEnd: 120, dur: 0.07, gain: 0.35, wet: 0.15 });
        this.metal(tt, 1300, 0.12, 0.05, 0.3);
        this.noiseBurst({ t: tt + 0.07, dur: 0.03, gain: 0.25, type: 'bandpass', freq: 2800, q: 3, wet: 0.2 });
      }
      const end = t + 0.3 + bullets * 0.34;
      this.noiseBurst({ t: end, dur: 0.11, gain: 0.3, type: 'bandpass', freq: 800, freqEnd: 2300, q: 1.2, attack: 0.012, wet: 0.2 });
      this.noiseBurst({ t: end + 0.1, dur: 0.035, gain: 0.75, type: 'highpass', freq: 1400, wet: 0.35, echo: 0.2 });
      this.metal(end + 0.1, 1250, 0.2, 0.07, 0.3);
      this.noiseBurst({ t: end + 0.26, dur: 0.05, gain: 1.0, type: 'highpass', freq: 1000, wet: 0.4, echo: 0.3 });
      this.tone({ t: end + 0.26, freq: 130, freqEnd: 55, dur: 0.12, gain: 0.7, wet: 0.2 });
      this.metal(end + 0.26, 880, 0.3, 0.1, 0.35);
      return;
    }
    this.noiseBurst({ t, dur: 0.05, gain: 0.5, type: 'highpass', freq: 2000, wet: 0.3 });
    this.metal(t, 1600, 0.2, 0.05, 0.3);
    for (let i = 0; i < bullets; i++) {
      const tt = t + 0.2 + i * 0.28;
      this.noiseBurst({ t: tt, dur: 0.03, gain: 0.45, type: 'bandpass', freq: 3000, q: 2, wet: 0.2 });
      this.metal(tt, rnd(2900, 3400), 0.14, 0.06, 0.3);
      this.tone({ t: tt, freq: 190, freqEnd: 110, dur: 0.05, gain: 0.2, wet: 0.1 });
    }
    const snap = t + 0.3 + bullets * 0.28;
    this.noiseBurst({ t: snap, dur: 0.05, gain: 0.9, type: 'highpass', freq: 1800, wet: 0.35 });
    this.tone({ t: snap, freq: 180, freqEnd: 80, dur: 0.1, gain: 0.5, wet: 0.2 });
    this.metal(snap, 1400, 0.25, 0.07, 0.3);
    this.noiseBurst({ t: snap + 0.05, dur: 0.5, gain: 0.2, type: 'bandpass', freq: 2000, freqEnd: 500, q: 1.2, wet: 0.2 });
  }

  whoosh() {
    if (!this.ready) return;
    const t = this.now;
    this.noiseBurst({ t, dur: 0.6, gain: 0.18, type: 'bandpass', freq: 400, freqEnd: 2600, q: 0.8, attack: 0.15, wet: 0.3 });
  }

  /** dramatic stinger when a turn starts */
  stinger() {
    if (!this.ready) return;
    const t = this.now;
    // reverse-cymbal style swell
    this.noiseBurst({ t, dur: 0.18, gain: 0.16, type: 'bandpass', freq: 5000, freqEnd: 9000, q: 0.5, attack: 0.55, wet: 0.5 });
    this.noiseBurst({ t, dur: 0.3, gain: 0.1, type: 'bandpass', freq: 300, freqEnd: 2500, q: 0.6, attack: 0.6, wet: 0.5 });
    // low hit
    const h = t + 0.62;
    this.tone({ t: h, freq: 55, freqEnd: 36, dur: 1.1, gain: 0.55, wet: 0.5 });
    this.tone({ t: h, freq: 55, freqEnd: 50, dur: 1.4, gain: 0.2, type: 'sawtooth', attack: 0.01, wet: 0.5 });
    this.tone({ t: h, freq: 110, freqEnd: 104, dur: 1.2, gain: 0.08, type: 'triangle', wet: 0.5 });
    this.noiseBurst({ t: h, dur: 0.9, gain: 0.14, type: 'lowpass', freq: 600, freqEnd: 120, wet: 0.6 });
  }

  win() {
    if (!this.ready) return;
    const t = this.now;
    const notes = [261.63, 329.63, 392.0, 523.25, 659.25, 783.99];
    notes.forEach((n, i) => {
      this.tone({ t: t + i * 0.1, freq: n, dur: 2.2, gain: 0.1, type: 'triangle', attack: 0.02, wet: 0.6 });
      this.tone({ t: t + i * 0.1, freq: n * 2, dur: 1.4, gain: 0.025, type: 'sine', attack: 0.02, wet: 0.6 });
    });
    this.tone({ t, freq: 130.81, dur: 2.8, gain: 0.25, type: 'sine', attack: 0.05, wet: 0.5 });
    [1318.5, 1568, 1975.5, 2349.3, 2637].forEach((n, i) => {
      this.tone({ t: t + 0.7 + i * 0.09, freq: n, dur: 0.9, gain: 0.03, wet: 0.9, attack: 0.005 });
    });
    this.noiseBurst({ t, dur: 1.5, gain: 0.06, type: 'highpass', freq: 6000, attack: 0.3, wet: 0.8 });
    this.exhale(0.2, 0.1);
  }

  /* ------------------------------------------------------- ambience */
  startAmbience() {
    if (!this.ctx || this.ambience) return;
    const ctx = this.ctx;
    const t = this.now;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(1, t + 4);
    gain.connect(this.bus);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 170;
    lp.Q.value = 3;
    const droneGain = ctx.createGain();
    droneGain.gain.value = 0.05;
    lp.connect(droneGain);
    droneGain.connect(gain);

    const o1 = ctx.createOscillator();
    o1.type = 'sawtooth';
    o1.frequency.value = 55;
    const o2 = ctx.createOscillator();
    o2.type = 'sawtooth';
    o2.frequency.value = 55.7;
    o1.connect(lp);
    o2.connect(lp);

    const sub = ctx.createOscillator();
    sub.frequency.value = 27.5;
    const subG = ctx.createGain();
    subG.gain.value = 0.09;
    sub.connect(subG);
    subG.connect(gain);

    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.06;
    const lfoG = ctx.createGain();
    lfoG.gain.value = 70;
    lfo.connect(lfoG);
    lfoG.connect(lp.frequency);

    // room tone
    const n = ctx.createBufferSource();
    n.buffer = this.noise;
    n.loop = true;
    const nf = ctx.createBiquadFilter();
    nf.type = 'bandpass';
    nf.frequency.value = 350;
    nf.Q.value = 0.4;
    const ng = ctx.createGain();
    ng.gain.value = 0.018;
    n.connect(nf);
    nf.connect(ng);
    ng.connect(gain);

    // neon sign hum (100 Hz mains harmonic + buzz)
    const hum = ctx.createOscillator();
    hum.type = 'square';
    hum.frequency.value = 100;
    const hf = ctx.createBiquadFilter();
    hf.type = 'bandpass';
    hf.frequency.value = 200;
    hf.Q.value = 6;
    const hg = ctx.createGain();
    hg.gain.value = 0.012;
    hum.connect(hf);
    hf.connect(hg);
    hg.connect(gain);

    const nodes = [o1, o2, sub, lfo, n, hum];
    nodes.forEach((s) => s.start(t));
    this.ambience = { gain, nodes };

    const loop = (kind: number) => {
      if (!this.ambience) return;
      if (this.ready) {
        const tt = this.now;
        if (kind === 0) {
          // water drip somewhere in the cellar
          const f = rnd(1000, 1700);
          this.tone({ t: tt, freq: f * 1.5, freqEnd: f * 0.7, dur: 0.07, gain: 0.05, wet: 0.9, echo: 0.3 });
          this.tone({ t: tt + 0.22, freq: f * 1.4, freqEnd: f * 0.65, dur: 0.05, gain: 0.018, wet: 0.9 });
        } else if (kind === 1) {
          // far-off rumble (a train overhead)
          this.noiseBurst({ t: tt, dur: 4, gain: 0.08, type: 'lowpass', freq: 160, freqEnd: 70, attack: 1.8, wet: 0.5 });
        } else if (kind === 2) {
          // old wood
          this.creak();
        } else {
          // neon flicker crackle
          for (let i = 0; i < 4; i++) this.noiseBurst({ t: tt + i * 0.04, dur: 0.012, gain: 0.05, type: 'highpass', freq: 3000, wet: 0.1 });
        }
      }
      const next = Math.floor(Math.random() * 4);
      this.ambTimer = window.setTimeout(() => loop(next), rnd(3500, 11000));
    };
    this.ambTimer = window.setTimeout(() => loop(0), 5000);
  }
}

export const audio = new AudioEngine();
