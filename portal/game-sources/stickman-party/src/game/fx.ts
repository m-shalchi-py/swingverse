import { TAU, rnd, rgba } from "./util";
import { font } from "./draw";

export const PK = { DOT: 0, SPARK: 1, SMOKE: 2, CONFETTI: 3, RING: 4, DEBRIS: 5, GLOW: 6, TEXT: 7, STAR: 8 };

export interface Particle {
  k: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  s0: number;
  s1: number;
  color: string;
  rot: number;
  vr: number;
  g: number;
  drag: number;
  add: boolean;
  w: number;
  txt: string;
}

export interface BurstOpts {
  k?: number;
  n?: number;
  color: string | string[];
  speed?: [number, number];
  life?: [number, number];
  size?: [number, number];
  end?: number;
  g?: number;
  drag?: number;
  angle?: number;
  spread?: number;
  add?: boolean;
  vr?: number;
  r?: number;
}

const glowCache = new Map<string, HTMLCanvasElement>();
export function glowSprite(color: string): HTMLCanvasElement {
  let c = glowCache.get(color);
  if (!c) {
    c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d")!;
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, rgba(color, 1));
    gr.addColorStop(0.22, rgba(color, 0.6));
    gr.addColorStop(1, rgba(color, 0));
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    glowCache.set(color, c);
  }
  return c;
}

export class Particles {
  list: Particle[] = [];
  max = 1800;

  add(p: Partial<Particle> & { x: number; y: number }) {
    if (this.list.length >= this.max) this.list.splice(0, 60);
    const life = p.life ?? 1;
    this.list.push({
      k: 0, vx: 0, vy: 0, s0: 4, s1: 4, color: "#ffffff", rot: 0, vr: 0, g: 0, drag: 0, add: false, w: 4, txt: "",
      ...p,
      life,
      max: life,
    });
  }

  burst(x: number, y: number, o: BurstOpts) {
    const n = o.n ?? 10;
    for (let i = 0; i < n; i++) {
      const a = (o.angle ?? 0) + (o.spread === undefined ? Math.random() * TAU : (Math.random() - 0.5) * o.spread);
      const sp = rnd(...(o.speed ?? [40, 160]));
      const life = rnd(...(o.life ?? [0.4, 0.9]));
      const size = rnd(...(o.size ?? [2, 5]));
      const col = Array.isArray(o.color) ? o.color[Math.floor(Math.random() * o.color.length)] : o.color;
      const r = o.r ? Math.random() * o.r : 0;
      this.add({
        k: o.k ?? PK.DOT,
        x: x + Math.cos(a) * r,
        y: y + Math.sin(a) * r,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life,
        s0: size,
        s1: size * (o.end ?? 0.2),
        color: col,
        rot: Math.random() * TAU,
        vr: (Math.random() - 0.5) * (o.vr ?? 0),
        g: o.g ?? 0,
        drag: o.drag ?? 1.5,
        add: o.add ?? false,
      });
    }
  }

  ring(x: number, y: number, color: string, r: number, life = 0.45, w = 5) {
    this.add({ k: PK.RING, x, y, life, s0: r * 0.15, s1: r, color, w });
  }

  text(x: number, y: number, txt: string, color: string, size = 26) {
    this.add({ k: PK.TEXT, x, y, vy: -70, life: 1.2, s0: size, s1: size, color, txt, drag: 1.2 });
  }

  update(dt: number) {
    const L = this.list;
    for (let i = L.length - 1; i >= 0; i--) {
      const p = L[i];
      p.life -= dt;
      if (p.life <= 0) {
        L.splice(i, 1);
        continue;
      }
      const d = Math.exp(-p.drag * dt);
      p.vx *= d;
      p.vy = p.vy * d + p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
    }
  }

  draw(ctx: CanvasRenderingContext2D) {
    for (const p of this.list) {
      const a = p.life / p.max;
      const s = p.s0 + (p.s1 - p.s0) * (1 - a);
      ctx.globalAlpha = Math.min(1, a * 1.7);
      ctx.globalCompositeOperation = p.add ? "lighter" : "source-over";
      switch (p.k) {
        case PK.DOT:
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(0.2, s), 0, TAU);
          ctx.fill();
          break;
        case PK.SPARK:
          ctx.strokeStyle = p.color;
          ctx.lineWidth = Math.max(0.5, s);
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.vx * 0.045, p.y - p.vy * 0.045);
          ctx.stroke();
          break;
        case PK.SMOKE:
          ctx.globalAlpha = a * 0.42;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(0.2, s), 0, TAU);
          ctx.fill();
          break;
        case PK.CONFETTI: {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.scale(1, Math.cos(p.rot * 2.3) || 0.01);
          ctx.fillStyle = p.color;
          ctx.fillRect(-s, -s * 0.5, s * 2, s);
          ctx.restore();
          break;
        }
        case PK.RING:
          ctx.strokeStyle = p.color;
          ctx.lineWidth = Math.max(0.3, p.w * a);
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(0.5, s), 0, TAU);
          ctx.stroke();
          break;
        case PK.DEBRIS: {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          ctx.fillRect(-s / 2, -s * 0.3, s, s * 0.6);
          ctx.restore();
          break;
        }
        case PK.GLOW: {
          const img = glowSprite(p.color);
          ctx.drawImage(img, p.x - s, p.y - s, s * 2, s * 2);
          break;
        }
        case PK.TEXT: {
          ctx.font = font(s, 900);
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.direction = "rtl";
          ctx.lineJoin = "round";
          ctx.strokeStyle = "rgba(0,0,0,0.7)";
          ctx.lineWidth = s * 0.18;
          ctx.strokeText(p.txt, p.x, p.y);
          ctx.fillStyle = p.color;
          ctx.fillText(p.txt, p.x, p.y);
          break;
        }
        case PK.STAR: {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          for (let i = 0; i < 8; i++) {
            const r = i % 2 === 0 ? s : s * 0.28;
            const ang = p.rot + (i / 8) * TAU;
            if (i === 0) ctx.moveTo(p.x + Math.cos(ang) * r, p.y + Math.sin(ang) * r);
            else ctx.lineTo(p.x + Math.cos(ang) * r, p.y + Math.sin(ang) * r);
          }
          ctx.closePath();
          ctx.fill();
          break;
        }
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }
}

/* ------------------------------------------------------------------ */
/*                       Synthesized sound effects                     */
/* ------------------------------------------------------------------ */

class Sfx {
  ac: AudioContext | null = null;
  out: GainNode | null = null;
  nb: AudioBuffer | null = null;
  muted = false;
  last: Record<string, number> = {};

  unlock() {
    if (typeof window === "undefined") return;
    try {
      if (!this.ac) {
        const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AC) return;
        this.ac = new AC();
        this.out = this.ac.createGain();
        this.out.gain.value = 0.55;
        const comp = this.ac.createDynamicsCompressor();
        this.out.connect(comp);
        comp.connect(this.ac.destination);
        const len = this.ac.sampleRate;
        this.nb = this.ac.createBuffer(1, len, this.ac.sampleRate);
        const d = this.nb.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      }
      if (this.ac.state === "suspended") void this.ac.resume();
    } catch {
      /* ignore */
    }
  }

  private tone(f: number, d: number, type: OscillatorType = "sine", v = 0.3, f2?: number, delay = 0) {
    const ac = this.ac;
    if (!ac || !this.out) return;
    const t = ac.currentTime + delay;
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + d);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v), t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g);
    g.connect(this.out);
    o.start(t);
    o.stop(t + d + 0.05);
  }

  private noise(d: number, v = 0.3, freq = 1000, type: BiquadFilterType = "lowpass", delay = 0, f2?: number) {
    const ac = this.ac;
    if (!ac || !this.out || !this.nb) return;
    const t = ac.currentTime + delay;
    const src = ac.createBufferSource();
    src.buffer = this.nb;
    const fl = ac.createBiquadFilter();
    fl.type = type;
    fl.frequency.setValueAtTime(freq, t);
    if (f2) fl.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + d);
    const g = ac.createGain();
    g.gain.setValueAtTime(Math.max(0.0002, v), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    src.connect(fl);
    fl.connect(g);
    g.connect(this.out);
    src.start(t, Math.random() * 0.5);
    src.stop(t + d + 0.05);
  }

  play(name: string, vol = 1) {
    if (!this.ac || this.muted) return;
    const now = this.ac.currentTime;
    if (this.last[name] !== undefined && now - this.last[name] < 0.04) return;
    this.last[name] = now;
    const v = Math.min(1.5, vol);
    switch (name) {
      case "tick": this.tone(880, 0.14, "square", 0.12); break;
      case "go":
        this.tone(523, 0.12, "square", 0.13);
        this.tone(784, 0.12, "square", 0.13, undefined, 0.1);
        this.tone(1046, 0.35, "square", 0.15, undefined, 0.2);
        break;
      case "reel": this.tone(1300, 0.035, "triangle", 0.07); break;
      case "click": this.tone(700, 0.05, "triangle", 0.1); break;
      case "ready": this.tone(880, 0.08, "sine", 0.18); this.tone(1320, 0.14, "sine", 0.18, undefined, 0.07); break;
      case "shoot": this.noise(0.16, 0.35, 2200, "lowpass", 0, 300); this.tone(240, 0.1, "sawtooth", 0.1, 70); break;
      case "boom": this.noise(1.0, 0.75, 1100, "lowpass", 0, 50); this.tone(95, 0.6, "sine", 0.55, 28); break;
      case "ric": this.tone(2600, 0.07, "triangle", 0.05, 1300); break;
      case "puff": this.noise(0.1, 0.1, 1800, "bandpass"); break;
      case "jump": this.tone(330, 0.16, "square", 0.08, 760); break;
      case "crash": this.noise(0.4, 0.45, 1400, "lowpass", 0, 150); this.tone(150, 0.3, "sawtooth", 0.14, 45); break;
      case "die": this.tone(1000, 0.45, "sawtooth", 0.13, 70); this.noise(0.35, 0.25, 3000, "highpass"); break;
      case "dash": this.noise(0.25, 0.25 * v, 700, "bandpass", 0, 2800); break;
      case "bump": this.tone(150, 0.2, "sine", 0.45 * v, 55); this.noise(0.12, 0.3 * v, 700, "lowpass"); break;
      case "fall": this.tone(700, 0.8, "sine", 0.22, 70); this.noise(0.7, 0.35, 600, "lowpass", 0.3); break;
      case "lap": this.tone(660, 0.1, "square", 0.11); this.tone(990, 0.2, "square", 0.11, undefined, 0.09); break;
      case "finish":
        [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.22, "square", 0.11, undefined, i * 0.08));
        break;
      case "bang": this.noise(0.55, 0.85, 2600, "lowpass", 0, 110); this.tone(130, 0.25, "square", 0.2, 40); break;
      case "bell": this.tone(1318, 1.3, "sine", 0.3); this.tone(1975, 0.9, "sine", 0.14); this.tone(659, 1.5, "triangle", 0.12); break;
      case "early": this.tone(190, 0.4, "sawtooth", 0.18, 110); break;
      case "caw": this.tone(760, 0.17, "sawtooth", 0.1, 430); this.tone(700, 0.2, "sawtooth", 0.1, 380, 0.22); break;
      case "whoosh": this.noise(0.5, 0.2, 400, "bandpass", 0, 2000); break;
      case "step": this.noise(0.05, 0.07, 500, "lowpass"); break;
      case "round":
        [784, 988, 1175].forEach((f, i) => this.tone(f, 0.25, "triangle", 0.16, undefined, i * 0.1));
        this.tone(1568, 0.5, "triangle", 0.15, undefined, 0.3);
        break;
      case "win":
        [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => this.tone(f, 0.3, "square", 0.1, undefined, i * 0.13));
        this.tone(1568, 0.9, "triangle", 0.15, undefined, 0.95);
        break;
      case "firework": this.noise(0.5, 0.3, 3000, "highpass", 0, 600); break;
      case "coin": this.tone(1046, 0.06, "square", 0.12); this.tone(1568, 0.16, "square", 0.11, undefined, 0.055); break;
      case "gem": this.tone(784, 0.06, "triangle", 0.14); this.tone(1175, 0.08, "triangle", 0.14, undefined, 0.05); this.tone(1568, 0.22, "triangle", 0.13, undefined, 0.11); break;
      case "sawhit": this.tone(200, 0.32, "sawtooth", 0.2, 80); this.noise(0.3, 0.22, 800, "bandpass"); break;
      case "snowhit": this.noise(0.11, 0.32, 520, "lowpass"); this.tone(190, 0.15, "sine", 0.3, 60); break;
      case "bonk": this.tone(330, 0.2, "triangle", 0.26, 110); this.noise(0.1, 0.12, 400, "lowpass"); break;
      case "buzz": this.tone(120, 0.4, "square", 0.14, 70); break;
      case "goal": {
        this.tone(220, 0.16, "sawtooth", 0.16, 330);
        this.tone(440, 0.12, "square", 0.11, undefined, 0.02);
        this.tone(660, 0.34, "square", 0.12, 880, 0.12);
        this.noise(0.75, 0.3, 2200, "lowpass", 0, 500);
        break;
      }
    }
  }
}

export const sfx = new Sfx();
