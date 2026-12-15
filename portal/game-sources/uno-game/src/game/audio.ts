/** Tiny procedural sound engine — no assets, everything synthesised. */

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;

export const setMuted = (m: boolean) => {
  muted = m;
  if (master) master.gain.value = m ? 0 : 0.9;
};
export const isMuted = () => muted;

function ac(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.9;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

export function unlockAudio() {
  ac();
}

interface ToneOpts {
  freq: number;
  to?: number;
  dur?: number;
  type?: OscillatorType;
  gain?: number;
  delay?: number;
}

function tone({ freq, to, dur = 0.18, type = 'sine', gain = 0.18, delay = 0 }: ToneOpts) {
  const c = ac();
  if (!c || !master || muted) return;
  const t0 = c.currentTime + delay;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (to) osc.frequency.exponentialRampToValueAtTime(Math.max(40, to), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noise(dur = 0.2, gain = 0.12, hp = 900, delay = 0) {
  const c = ac();
  if (!c || !master || muted) return;
  const t0 = c.currentTime + delay;
  const len = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'highpass';
  f.frequency.value = hp;
  const g = c.createGain();
  g.gain.value = gain;
  src.connect(f).connect(g).connect(master);
  src.start(t0);
}

export const sfx = {
  hover: () => tone({ freq: 720, dur: 0.05, type: 'triangle', gain: 0.05 }),
  click: () => {
    tone({ freq: 420, to: 640, dur: 0.09, type: 'square', gain: 0.07 });
    noise(0.06, 0.05, 1800);
  },
  throw: (high = false) => {
    noise(0.16, 0.14, 700);
    tone({ freq: high ? 520 : 320, to: high ? 180 : 120, dur: 0.2, type: 'triangle', gain: 0.16 });
  },
  draw: () => {
    noise(0.22, 0.12, 400);
    tone({ freq: 200, to: 420, dur: 0.22, type: 'sawtooth', gain: 0.09 });
  },
  skip: () => {
    tone({ freq: 300, dur: 0.1, type: 'square', gain: 0.12 });
    tone({ freq: 160, dur: 0.18, type: 'square', gain: 0.12, delay: 0.09 });
  },
  reverse: () => {
    for (let i = 0; i < 5; i++) tone({ freq: 300 + i * 130, dur: 0.07, type: 'triangle', gain: 0.1, delay: i * 0.05 });
  },
  penalty: (n = 2) => {
    for (let i = 0; i < 3 + n; i++) {
      tone({ freq: 180, to: 90, dur: 0.13, type: 'sawtooth', gain: 0.13, delay: i * 0.075 });
      noise(0.08, 0.07, 500, i * 0.075);
    }
  },
  color: (i = 0) => tone({ freq: 380 + i * 120, to: 900 + i * 120, dur: 0.24, type: 'sine', gain: 0.14 }),
  uno: () => {
    [0, 1, 2, 3].forEach((i) => tone({ freq: 440 * Math.pow(2, i / 6), dur: 0.16, type: 'square', gain: 0.1, delay: i * 0.07 }));
  },
  win: () => {
    [523, 659, 784, 1046, 1318].forEach((f, i) => tone({ freq: f, dur: 0.4, type: 'triangle', gain: 0.15, delay: i * 0.11 }));
    noise(0.6, 0.07, 2200, 0.1);
  },
  lose: () => {
    [420, 340, 260, 180].forEach((f, i) => tone({ freq: f, dur: 0.3, type: 'sawtooth', gain: 0.12, delay: i * 0.13 }));
  },
  error: () => {
    tone({ freq: 150, to: 80, dur: 0.22, type: 'square', gain: 0.11 });
  },
  join: () => tone({ freq: 620, to: 980, dur: 0.18, type: 'sine', gain: 0.12 }),
  tick: () => tone({ freq: 1100, dur: 0.04, type: 'sine', gain: 0.05 }),
};
