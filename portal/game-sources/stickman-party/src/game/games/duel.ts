import type { GameDef, PlayerInfo, PlayerInput, RenderCtx, SimCtx, FxEvent } from "../types";
import { W, H, TAU, clamp, seeded, fa } from "../util";
import { layer, txt, rrPath, drawStick, poseHolster, poseAim, poseHandsUp, poseIdle, poseCheer } from "../draw";
import { PK, sfx } from "../fx";

interface Cb { st: number; rt: number }
interface S { seed: number; t: number; sig: number; fired: boolean; bangT: number; winner: number; done: boolean; cb: Cb[]; fakes: number[]; fk: number[]; fi: number }

const NOIN: PlayerInput = { down: false, tap: false, b: false, bTap: false };
const SLOTS = [
  { x: 330, y: 640, f: 1, s: 1.25 },
  { x: 950, y: 640, f: -1, s: 1.25 },
  { x: 205, y: 548, f: 1, s: 1.0 },
  { x: 1075, y: 548, f: -1, s: 1.0 },
];

function init(players: PlayerInfo[], ctx: SimCtx): S {
  const sig = 2.6 + ctx.rand() * 4.2;
  const fakes: number[] = [];
  const fk: number[] = [];
  const nf = Math.floor(ctx.rand() * 3);
  for (let i = 0; i < nf; i++) {
    const ft = 0.8 + ctx.rand() * Math.max(0.5, sig - 1.4);
    if (ft < sig - 0.5) {
      fakes.push(ft);
      fk.push(Math.floor(ctx.rand() * 2));
    }
  }
  return { seed: Math.floor(ctx.rand() * 1e9), t: 0, sig, fired: false, bangT: -1, winner: -1, done: false, cb: players.map(() => ({ st: 0, rt: -1 })), fakes, fk, fi: 0 };
}

function step(s: S, inputs: PlayerInput[], dt: number, ctx: SimCtx) {
  s.t += dt;
  while (s.fi < s.fakes.length && s.t >= s.fakes[s.fi]) {
    ctx.emit("fake", 0, 0, -1, s.fk[s.fi]);
    s.fi++;
  }
  if (!s.fired && s.t >= s.sig) {
    s.fired = true;
    ctx.emit("signal");
  }
  s.cb.forEach((c, i) => {
    const inp = inputs[i] ?? NOIN;
    if (!inp.tap || c.st !== 0 || s.done) return;
    if (!s.fired) {
      c.st = 1;
      ctx.emit("early", 0, 0, i);
    } else if (s.winner < 0) {
      c.st = 2;
      c.rt = s.t - s.sig;
      s.winner = i;
      s.bangT = s.t;
      s.cb.forEach((o, j) => {
        if (j !== i) o.st = 3;
      });
      ctx.emit("bang", 0, 0, i, c.rt);
    }
  });
  if (!s.done) {
    if (s.winner >= 0) s.done = true;
    else if (s.cb.every((c) => c.st === 1)) {
      s.done = true;
      s.winner = -1;
    } else if (s.fired && s.t - s.sig > 3.5) {
      s.done = true;
      s.winner = -1;
    }
  }
}

/* ------------------------------ render ------------------------------ */

function cactus(g: CanvasRenderingContext2D, x: number, y: number, h: number, col: string) {
  g.fillStyle = col;
  const w = h * 0.16;
  rrPath(g, x - w / 2, y - h, w, h, w / 2);
  g.fill();
  rrPath(g, x - w * 2.2, y - h * 0.62, w * 0.8, h * 0.34, w * 0.4);
  g.fill();
  g.fillRect(x - w * 2.2, y - h * 0.34, w * 2, w * 0.8);
  rrPath(g, x + w * 1.4, y - h * 0.78, w * 0.8, h * 0.36, w * 0.4);
  g.fill();
  g.fillRect(x + w * 0.2, y - h * 0.48, w * 2, w * 0.8);
}

function drawBg(g: CanvasRenderingContext2D, seed: number) {
  const R = seeded(seed + 4);
  const sky = g.createLinearGradient(0, 0, 0, 470);
  sky.addColorStop(0, "#1d0b3d");
  sky.addColorStop(0.35, "#5b1a5e");
  sky.addColorStop(0.65, "#d9473a");
  sky.addColorStop(0.9, "#ffae4a");
  sky.addColorStop(1, "#ffd27a");
  g.fillStyle = sky;
  g.fillRect(0, 0, W, 470);
  g.fillStyle = "rgba(255,255,255,0.7)";
  for (let i = 0; i < 70; i++) {
    const y = R() * 170;
    g.globalAlpha = (1 - y / 170) * 0.8;
    g.fillRect(R() * W, y, 1.6, 1.6);
  }
  g.globalAlpha = 1;
  const sg = g.createRadialGradient(640, 430, 20, 640, 430, 330);
  sg.addColorStop(0, "rgba(255,230,150,0.9)");
  sg.addColorStop(0.35, "rgba(255,150,60,0.35)");
  sg.addColorStop(1, "rgba(255,120,40,0)");
  g.fillStyle = sg;
  g.fillRect(0, 0, W, 470);
  g.save();
  g.beginPath();
  g.arc(640, 430, 120, 0, TAU);
  g.clip();
  const sun = g.createLinearGradient(0, 310, 0, 470);
  sun.addColorStop(0, "#fff3b0");
  sun.addColorStop(1, "#ff7b3a");
  g.fillStyle = sun;
  g.fillRect(500, 300, 280, 200);
  g.fillStyle = "rgba(160,40,70,0.55)";
  for (let k = 0; k < 6; k++) g.fillRect(500, 385 + k * 14, 280, 3 + k * 1.2);
  g.restore();
  g.fillStyle = "#7a2b4f";
  g.beginPath();
  g.moveTo(0, 470);
  g.lineTo(0, 395);
  g.lineTo(90, 392);
  g.lineTo(110, 350);
  g.lineTo(260, 345);
  g.lineTo(285, 395);
  g.lineTo(420, 400);
  g.lineTo(440, 420);
  g.lineTo(860, 422);
  g.lineTo(880, 372);
  g.lineTo(1010, 366);
  g.lineTo(1030, 330);
  g.lineTo(1150, 326);
  g.lineTo(1170, 390);
  g.lineTo(W, 395);
  g.lineTo(W, 470);
  g.closePath();
  g.fill();
  g.fillStyle = "#4a1736";
  g.beginPath();
  g.moveTo(0, 470);
  g.lineTo(0, 430);
  g.lineTo(160, 428);
  g.lineTo(190, 404);
  g.lineTo(330, 402);
  g.lineTo(350, 440);
  g.lineTo(960, 445);
  g.lineTo(985, 410);
  g.lineTo(1120, 408);
  g.lineTo(1140, 438);
  g.lineTo(W, 440);
  g.lineTo(W, 470);
  g.closePath();
  g.fill();
  const gr = g.createLinearGradient(0, 455, 0, H);
  gr.addColorStop(0, "#c9663a");
  gr.addColorStop(0.4, "#a8502c");
  gr.addColorStop(1, "#6b2e18");
  g.fillStyle = gr;
  g.fillRect(0, 455, W, H - 455);
  g.strokeStyle = "rgba(255,200,140,0.12)";
  g.lineWidth = 1.5;
  for (let i = 0; i < 22; i++) {
    const x = 640 + (i - 11) * 120;
    g.beginPath();
    g.moveTo(640 + (x - 640) * 0.1, 456);
    g.lineTo(x * 1.6 - 384, H);
    g.stroke();
  }
  for (let i = 0; i < 90; i++) {
    const x = R() * W;
    const y = 470 + R() * 250;
    const r = 1 + R() * 4 * ((y - 455) / 265);
    g.fillStyle = R() < 0.5 ? "rgba(70,25,10,0.5)" : "rgba(255,190,130,0.25)";
    g.beginPath();
    g.ellipse(x, y, r * 1.6, r, 0, 0, TAU);
    g.fill();
  }
  g.strokeStyle = "rgba(70,25,10,0.35)";
  g.lineWidth = 1.2;
  for (let i = 0; i < 18; i++) {
    let x = R() * W;
    let y = 520 + R() * 190;
    g.beginPath();
    g.moveTo(x, y);
    for (let k = 0; k < 4; k++) {
      x += (R() - 0.5) * 40;
      y += (R() - 0.3) * 12;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  cactus(g, 90, 470, 120, "#3a1428");
  cactus(g, 1190, 476, 150, "#3a1428");
  cactus(g, 760, 452, 46, "#5a2238");
  cactus(g, 470, 450, 36, "#5a2238");
  g.fillStyle = "#3a1d12";
  g.fillRect(1000, 420, 6, 50);
  g.fillRect(1000, 430, 60, 22);
  g.fillStyle = "#e9c48a";
  g.font = '900 13px "Segoe UI", Arial, sans-serif';
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("WANTED", 1030, 441);
  const vg = g.createRadialGradient(W / 2, H / 2, 300, W / 2, H / 2, 820);
  vg.addColorStop(0, "rgba(0,0,0,0)");
  vg.addColorStop(1, "rgba(20,0,10,0.5)");
  g.fillStyle = vg;
  g.fillRect(0, 0, W, H);
}

function gunTip(i: number) {
  const sl = SLOTS[i];
  return { x: sl.x + sl.f * 60 * sl.s, y: sl.y - 80 * sl.s };
}

function render(rc: RenderCtx, s: S) {
  const { ctx } = rc;
  ctx.drawImage(layer(rc, "du-bg", (g) => drawBg(g, s.seed)), 0, 0, W, H);
  if (Math.random() < rc.dt * 10)
    rc.particles.add({ k: PK.SMOKE, x: -20, y: 470 + Math.random() * 240, vx: 120 + Math.random() * 120, vy: (Math.random() - 0.5) * 10, life: 4, s0: 2 + Math.random() * 3, s1: 6, color: "#f2c08a", drag: 0 });
  const tw = rc.cache.duTw as { t0: number; k: number } | undefined;
  if (tw) {
    const e = rc.time - tw.t0;
    if (tw.k === 0 && e < 3.2) {
      const x = -60 + e * 460;
      const y = 600 - Math.abs(Math.sin(e * 5)) * 40;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(e * 8);
      ctx.strokeStyle = "#8a5a2b";
      ctx.lineWidth = 2;
      for (let k = 0; k < 9; k++) {
        ctx.beginPath();
        ctx.arc(0, 0, 14 + (k % 3) * 6, k, k + 2.4);
        ctx.stroke();
      }
      ctx.restore();
    } else if (tw.k === 1 && e < 2.6) {
      const x = W + 40 - e * 600;
      const y = 200 + Math.sin(e * 4) * 20;
      const fl = Math.sin(rc.time * 20);
      ctx.fillStyle = "#14080e";
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + 14, y - 16 * fl, x + 30, y - 10 * fl);
      ctx.quadraticCurveTo(x + 14, y + 2, x, y + 4);
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x - 14, y - 16 * fl, x - 30, y - 10 * fl);
      ctx.quadraticCurveTo(x - 14, y + 2, x, y + 4);
      ctx.fill();
      if (e < 1) txt(ctx, "قار قار!", x, y - 34, { size: 24, weight: 900, color: "#ffffff", stroke: "rgba(0,0,0,0.7)", sw: 5 });
    }
  }
  const order = s.cb.map((c, i) => ({ c, i })).sort((a, b) => SLOTS[a.i].y - SLOTS[b.i].y);
  for (const { c, i } of order) {
    const sl = SLOTS[i];
    const col = rc.players[i]?.color ?? "#ffffff";
    ctx.fillStyle = "rgba(40,10,5,0.35)";
    ctx.beginPath();
    ctx.ellipse(sl.x, sl.y + 2, 40 * sl.s, 9 * sl.s, 0, 0, TAU);
    ctx.fill();
    if (c.st === 3) {
      const e = s.bangT >= 0 ? clamp((s.t - s.bangT) / 0.5, 0, 1) : 1;
      ctx.save();
      ctx.translate(sl.x, sl.y);
      ctx.rotate(-sl.f * e * (Math.PI / 2) * 0.95);
      drawStick(ctx, 0, 0, sl.s, col, poseHandsUp(0), { face: sl.f, hat: e < 0.3 ? "cowboy" : null, eyes: "x" });
      ctx.restore();
      if (e >= 0.3) {
        const hx = sl.x - sl.f * (40 + e * 30) * sl.s;
        const hy = sl.y - 10 * sl.s;
        ctx.save();
        ctx.translate(hx, hy);
        ctx.rotate(-sl.f * 0.6);
        ctx.fillStyle = "#7a4a24";
        ctx.beginPath();
        ctx.ellipse(0, 0, 24 * sl.s, 6 * sl.s, 0, 0, TAU);
        ctx.fill();
        ctx.fillRect(-11 * sl.s, -16 * sl.s, 22 * sl.s, 16 * sl.s);
        ctx.restore();
      }
    } else if (c.st === 1) {
      drawStick(ctx, sl.x, sl.y, sl.s, col, poseHandsUp(rc.time), { face: sl.f, hat: "cowboy", eyes: "shut" });
      txt(ctx, "✖ زود زد!", sl.x, sl.y - 175 * sl.s, { size: 22, weight: 900, color: "#ff6b6b", stroke: "rgba(0,0,0,0.7)", sw: 5 });
    } else if (c.st === 2) {
      const after = s.t - s.bangT;
      drawStick(ctx, sl.x, sl.y, sl.s, col, after > 1.3 ? poseCheer(rc.time) : poseAim(), { face: sl.f, hat: "cowboy", gun: after <= 1.3, eyes: after > 1.3 ? "happy" : "open" });
      if (after < 1.3 && Math.random() < rc.dt * 20) {
        const g = gunTip(i);
        rc.particles.burst(g.x, g.y, { k: PK.SMOKE, n: 1, color: "#d1d5db", speed: [10, 30], angle: -Math.PI / 2, spread: 0.6, life: [0.6, 1], size: [3, 5], end: 2.4, drag: 1 });
      }
      txt(ctx, `${fa(c.rt.toFixed(3))} ثانیه`, sl.x, sl.y - 178 * sl.s, { size: 22, weight: 900, color: "#ffd166", stroke: "rgba(0,0,0,0.7)", sw: 5 });
    } else {
      drawStick(ctx, sl.x, sl.y, sl.s, col, s.fired ? poseIdle(rc.time) : poseHolster(rc.time + i), { face: sl.f, hat: "cowboy" });
    }
    txt(ctx, rc.players[i]?.name ?? "", sl.x, sl.y + 26, { size: 17, weight: 800, color: col, stroke: "rgba(0,0,0,0.7)", sw: 4 });
  }
  if (rc.phase === "play" || rc.phase === "countdown" || rc.phase === "intro") {
    if (!s.fired && rc.phase === "play") {
      const a = 0.65 + 0.35 * Math.sin(rc.time * 5);
      txt(ctx, "صبر کن...", W / 2, 190, { size: 64, weight: 900, color: "#ffe8c2", stroke: "rgba(40,5,20,0.8)", sw: 10, alpha: a });
      txt(ctx, "قبل از «آتش!» بزنی، می‌بازی", W / 2, 248, { size: 22, weight: 700, color: "#ffffff", alpha: 0.75 });
    }
    if (s.fired && s.winner < 0) {
      const e = s.t - s.sig;
      const sc = 1 + Math.max(0, 0.4 - e) * 2;
      txt(ctx, "آتش!", W / 2, 210, { size: 120 * sc, weight: 900, color: "#ff2e2e", stroke: "#ffffff", sw: 12, glow: "#ff9a3c", blur: 30 });
    }
  }
  const fl = rc.cache.duFlash as number | undefined;
  if (fl !== undefined) {
    const e = rc.time - fl;
    if (e < 0.35) {
      ctx.fillStyle = `rgba(255,250,235,${0.75 * (1 - e / 0.35)})`;
      ctx.fillRect(0, 0, W, H);
    }
  }
}

function onFx(rc: RenderCtx, f: FxEvent, s: S) {
  switch (f.k) {
    case "fake":
      rc.cache.duTw = { t0: rc.time, k: f.v };
      sfx.play(f.v === 1 ? "caw" : "whoosh");
      break;
    case "signal":
      rc.cache.duFlash = rc.time;
      sfx.play("bell");
      rc.shake(5);
      break;
    case "early": {
      const sl = SLOTS[f.c];
      rc.particles.burst(sl.x, sl.y - 150 * sl.s, { k: PK.SPARK, n: 10, color: ["#ff6b6b", "#ffffff"], speed: [60, 200], life: [0.2, 0.4], size: [1.5, 2.5], add: true });
      sfx.play("early");
      break;
    }
    case "bang": {
      const g = gunTip(f.c);
      const P = rc.particles;
      P.burst(g.x, g.y, { k: PK.GLOW, n: 1, color: "#ffd36b", speed: [0, 0], life: [0.15, 0.15], size: [60, 60], add: true, end: 0.3 });
      P.burst(g.x, g.y, { k: PK.SPARK, n: 14, color: ["#fff3b0", "#ffb347"], angle: SLOTS[f.c].f > 0 ? 0 : Math.PI, spread: 0.8, speed: [200, 500], life: [0.1, 0.25], size: [2, 3], add: true, drag: 4 });
      s.cb.forEach((_, j) => {
        if (j === f.c) return;
        const t = SLOTS[j];
        const tx = t.x;
        const ty = t.y - 70 * t.s;
        const n = 10;
        for (let k = 0; k < n; k++) {
          const u = k / n;
          P.add({ k: PK.GLOW, x: g.x + (tx - g.x) * u, y: g.y + (ty - g.y) * u, life: 0.18 + u * 0.1, s0: 8, s1: 2, color: "#ffe08a", add: true });
        }
        P.burst(tx, ty, { k: PK.DOT, n: 14, color: ["#b91c1c", "#7f1d1d", "#ffffff"], speed: [60, 200], life: [0.3, 0.6], size: [2, 4], g: 400 });
        P.text(tx, ty - 60, "بنگ!", "#ffd166", 30);
      });
      sfx.play("bang");
      rc.shake(12);
      break;
    }
  }
}

function icon(ctx: CanvasRenderingContext2D, s: number, t: number) {
  ctx.save();
  ctx.translate(s / 2, s / 2);
  ctx.scale(s / 110, s / 110);
  const sg = ctx.createRadialGradient(0, 10, 4, 0, 10, 46);
  sg.addColorStop(0, "#fff3b0");
  sg.addColorStop(0.5, "#ff9a3c");
  sg.addColorStop(1, "rgba(255,80,60,0)");
  ctx.fillStyle = sg;
  ctx.beginPath();
  ctx.arc(0, 10, 46, 0, TAU);
  ctx.fill();
  const sway = Math.sin(t * 2) * 0.05;
  ctx.save();
  ctx.rotate(sway);
  ctx.fillStyle = "#7a4a24";
  ctx.strokeStyle = "#3d230f";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-22, -4);
  ctx.quadraticCurveTo(-26, -40, -8, -38);
  ctx.quadraticCurveTo(0, -30, 8, -38);
  ctx.quadraticCurveTo(26, -40, 22, -4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#ff3d5a";
  ctx.fillRect(-22, -13, 44, 7);
  ctx.beginPath();
  ctx.ellipse(0, -4, 48, 11, 0, 0, TAU);
  ctx.fillStyle = "#8a5a2b";
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  for (const sd of [-1, 1]) {
    ctx.save();
    ctx.translate(sd * 18, 26);
    ctx.rotate(sd * -0.5);
    ctx.scale(sd, 1);
    ctx.fillStyle = "#2a2d35";
    ctx.fillRect(-4, -4, 34, 8);
    ctx.fillStyle = "#6b4226";
    ctx.save();
    ctx.translate(-2, 2);
    ctx.rotate(1.1);
    ctx.fillRect(0, -4, 16, 8);
    ctx.restore();
    ctx.restore();
  }
  ctx.restore();
}

const duel: GameDef = {
  id: "duel",
  name: "دوئل غرب وحشی",
  tagline: "منتظر «آتش!» بمان و سریع‌تر از همه شلیک کن!",
  howTo: ["صبر کن تا علامت «آتش!» ظاهر شود", "بعد سریع‌تر از همه دکمه ۱ را بزن", "زود زدن = حذف! گول کلاغ و بوته غلتان را نخور"],
  accent: "#ff6b3d",
  init,
  step,
  result: (s: S) => (s.done ? { winner: s.winner } : null),
  render,
  onFx,
  pos: (_s: S, i: number) => (SLOTS[i] ? { x: SLOTS[i].x, y: SLOTS[i].y - 150 * SLOTS[i].s } : null),
  icon,
};

export default duel;
