// Ultra-realistic Procedural Web Audio Sound Engine
export class Sfx {
  ctx: AudioContext | null = null;
  master: GainNode | null = null;
  noiseBuf: AudioBuffer | null = null;
  muted: boolean = false;
  engines: {
    osc1: OscillatorNode;
    osc2: OscillatorNode;
    noiseGain: GainNode;
    gain: GainNode;
    filter: BiquadFilterNode;
  }[] = [];

  constructor() {
    // Lazy init on first user interaction
  }

  init() {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new AudioCtx();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.75;

    const compressor = this.ctx.createDynamicsCompressor();
    compressor.threshold.value = -12;
    compressor.knee.value = 18;
    compressor.ratio.value = 8;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.15;

    this.master.connect(compressor);
    compressor.connect(this.ctx.destination);

    // Generate 3 seconds of stereo pink/brown noise
    const len = this.ctx.sampleRate * 3;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.75, this.ctx.currentTime, 0.05);
    }
    return this.muted;
  }

  ensureContext() {
    if (!this.ctx) this.init();
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  // --- Cannon Blast ---
  shot(vol = 1) {
    if (this.muted) return;
    this.ensureContext();
    if (!this.ctx || !this.master || !this.noiseBuf) return;
    const t = this.ctx.currentTime;

    // 1. Initial shockwave / blast transient
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(4500, t);
    filter.frequency.exponentialRampToValueAtTime(150, t + 0.5);

    const noiseGain = this.ctx.createGain();
    noiseGain.gain.setValueAtTime(1.4 * vol, t);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, t + 0.65);

    noise.connect(filter).connect(noiseGain).connect(this.master);
    noise.start(t, Math.random());
    noise.stop(t + 0.7);

    // 2. Heavy sub punch (85Hz down to 25Hz)
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, t);
    osc.frequency.exponentialRampToValueAtTime(32, t + 0.4);

    const oscGain = this.ctx.createGain();
    oscGain.gain.setValueAtTime(1.2 * vol, t);
    oscGain.gain.exponentialRampToValueAtTime(0.001, t + 0.45);

    osc.connect(oscGain).connect(this.master);
    osc.start(t);
    osc.stop(t + 0.5);

    // 3. Mechanical breech clank
    const clank = this.ctx.createOscillator();
    clank.type = 'triangle';
    clank.frequency.setValueAtTime(900, t + 0.02);
    clank.frequency.exponentialRampToValueAtTime(220, t + 0.15);
    const clankGain = this.ctx.createGain();
    clankGain.gain.setValueAtTime(0.25 * vol, t + 0.02);
    clankGain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    clank.connect(clankGain).connect(this.master);
    clank.start(t + 0.02);
    clank.stop(t + 0.18);
  }

  // --- Massive Explosion ---
  explosion(vol = 1, big = 1) {
    if (this.muted) return;
    this.ensureContext();
    if (!this.ctx || !this.master || !this.noiseBuf) return;
    const t = this.ctx.currentTime;
    const dur = 1.6 + big * 0.8;

    // Distorted noise roar
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(2200, t);
    f.frequency.exponentialRampToValueAtTime(40, t + dur);

    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(1.5 * vol, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + dur);
    noise.connect(f).connect(ng).connect(this.master);
    noise.start(t, Math.random());
    noise.stop(t + dur + 0.1);

    // Deep sub drop
    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(80 * (1 / (big * 0.5 + 0.5)), t);
    sub.frequency.exponentialRampToValueAtTime(18, t + 1.2 * big);

    const subGain = this.ctx.createGain();
    subGain.gain.setValueAtTime(1.3 * vol, t);
    subGain.gain.exponentialRampToValueAtTime(0.001, t + 1.2 * big);
    sub.connect(subGain).connect(this.master);
    sub.start(t);
    sub.stop(t + 1.3 * big);
  }

  // --- Armor Ricochet Metallic Ping ---
  ricochet(vol = 1) {
    if (this.muted) return;
    this.ensureContext();
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;

    const freqs = [1800, 2400, 3100, 4200];
    freqs.forEach((freq, idx) => {
      const osc = this.ctx!.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq + Math.random() * 300, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.3, t + 0.4);

      const gain = this.ctx!.createGain();
      gain.gain.setValueAtTime(0.22 * vol / (idx + 1), t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.4);

      osc.connect(gain).connect(this.master!);
      osc.start(t);
      osc.stop(t + 0.42);
    });
  }

  // --- Armor Penetration Metal Impact ---
  hitMetal(vol = 1, crit = false) {
    if (this.muted) return;
    this.ensureContext();
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(crit ? 750 : 450, t);
    osc.frequency.exponentialRampToValueAtTime(80, t + 0.35);

    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = crit ? 2200 : 1200;
    f.Q.value = 3;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime((crit ? 0.9 : 0.6) * vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);

    osc.connect(f).connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + 0.38);

    if (crit) this.ricochet(vol * 0.8);
  }

  // --- Nitro Boost Whoosh ---
  nitro(vol = 1) {
    if (this.muted) return;
    this.ensureContext();
    if (!this.ctx || !this.master || !this.noiseBuf) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(600, t);
    f.frequency.exponentialRampToValueAtTime(2400, t + 0.6);
    f.Q.value = 2.5;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.35 * vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.7);

    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random());
    src.stop(t + 0.75);
  }

  // --- Lock-on Target Chirp ---
  lockOn() {
    if (this.muted) return;
    this.ensureContext();
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = 'square';
    o.frequency.setValueAtTime(980, t);
    o.frequency.setValueAtTime(1400, t + 0.05);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.08, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);

    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.13);
  }

  // --- Reload Click ---
  reload(vol = 1) {
    if (this.muted) return;
    this.ensureContext();
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    [0, 0.09].forEach((delay, i) => {
      const o = this.ctx!.createOscillator();
      o.type = 'triangle';
      o.frequency.value = i ? 540 : 360;
      const g = this.ctx!.createGain();
      g.gain.setValueAtTime(0.12 * vol, t + delay);
      g.gain.exponentialRampToValueAtTime(0.001, t + delay + 0.06);
      o.connect(g).connect(this.master!);
      o.start(t + delay);
      o.stop(t + delay + 0.07);
    });
  }

  // --- Engine continuous synthesizer ---
  addEngine() {
    this.ensureContext();
    if (!this.ctx || !this.master || !this.noiseBuf) return -1;

    const osc1 = this.ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.value = 35;

    const osc2 = this.ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.value = 18;

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuf;
    noise.loop = true;

    const noiseFilter = this.ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.value = 400;

    const noiseGain = this.ctx.createGain();
    noiseGain.gain.value = 0.02;

    noise.connect(noiseFilter).connect(noiseGain);
    noise.start();

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 260;

    const gain = this.ctx.createGain();
    gain.gain.value = 0;

    osc1.connect(filter);
    osc2.connect(filter);
    noiseGain.connect(filter);
    filter.connect(gain).connect(this.master);

    osc1.start();
    osc2.start();

    this.engines.push({ osc1, osc2, noiseGain, gain, filter });
    return this.engines.length - 1;
  }

  setEngine(idx: number, speed01: number, vol: number, boost: boolean = false) {
    if (this.muted) {
      if (this.engines[idx]) this.engines[idx].gain.gain.value = 0;
      return;
    }
    const e = this.engines[idx];
    if (!e || !this.ctx) return;
    const t = this.ctx.currentTime;
    const clamped = Math.min(1, Math.max(0, speed01));

    const baseFreq = 34 + clamped * 42 + (boost ? 16 : 0);
    e.osc1.frequency.setTargetAtTime(baseFreq, t, 0.08);
    e.osc2.frequency.setTargetAtTime(baseFreq * 0.5, t, 0.08);
    e.filter.frequency.setTargetAtTime(200 + clamped * 500 + (boost ? 350 : 0), t, 0.08);

    const targetGain = vol * (0.04 + clamped * 0.08 + (boost ? 0.04 : 0));
    e.gain.gain.setTargetAtTime(targetGain, t, 0.08);
  }

  wood(vol = 1) {
    if (this.muted) return;
    this.ensureContext();
    if (!this.ctx || !this.master || !this.noiseBuf) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(800, t);
    f.frequency.exponentialRampToValueAtTime(120, t + 0.3);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.7 * vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random());
    src.stop(t + 0.4);
  }

  shield(vol = 1) {
    if (this.muted) return;
    this.ensureContext();
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(260, t);
    o.frequency.exponentialRampToValueAtTime(880, t + 0.25);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.3 * vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.38);
  }

  uiClick() {
    if (this.muted) return;
    this.ensureContext();
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(1200, t);
    o.frequency.exponentialRampToValueAtTime(600, t + 0.05);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.1, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.07);
  }

  dispose() {
    this.engines.forEach(e => {
      try { e.osc1.stop(); e.osc2.stop(); } catch { /* ignore */ }
    });
    this.engines = [];
    if (this.ctx) {
      this.ctx.close();
      this.ctx = null;
    }
  }
}
