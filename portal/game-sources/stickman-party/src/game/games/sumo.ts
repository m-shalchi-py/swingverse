import type { GameDef, PlayerInfo, PlayerInput, RenderCtx, SimCtx, FxEvent } from "../types";
import { W, H, TAU, shade, rgba, seeded } from "../util";
import { layer, txt, drawArenaStick, posePush, poseSad } from "../draw";
import { PK, sfx, glowSprite } from "../fx";

interface Bot { x: number; y: number; vx: number; vy: number; a: number; alive: boolean; fall: number; cd: number; hit: number; dash: number }
interface S { seed: number; t: number; R: number; bots: Bot[]; done: boolean; winner: number }

const CX = 640;
const CY = 400;
const R0 = 290;
const BR = 28;
const NOIN: PlayerInput = { down: false, tap: false, b: false, bTap: false };

function init(players: PlayerInfo[], ctx: SimCtx): S {
  const n = players.length;
  return {
    seed: Math.floor(ctx.rand() * 1e9),
    t: 0,
    R: R0,
    done: false,
    winner: -1,
    bots: players.map((_, i) => {
      const ang = Math.PI + (i * TAU) / n + (n === 4 ? Math.PI / 4 : 0);
      const x = CX + Math.cos(ang) * 165;
      const y = CY + Math.sin(ang) * 165;
      return { x, y, vx: 0, vy: 0, a: Math.atan2(CY - y, CX - x), alive: true, fall: 0, cd: 0, hit: 0, dash: 0 };
    }),
  };
}

function step(s: S, inputs: PlayerInput[], dt: number, ctx: SimCtx) {
  s.t += dt;
  if (s.t > 10) s.R = Math.max(125, s.R - 7 * dt);
  s.bots.forEach((b, i) => {
    if (!b.alive) {
      if (b.fall < 1) {
        b.fall = Math.min(1, b.fall + dt * 1.4);
        b.x += b.vx * dt * 0.4;
        b.y += b.vy * dt * 0.4;
      }
      return;
    }
    const inp = inputs[i] ?? NOIN;
    b.cd -= dt;
    b.hit = Math.max(0, b.hit - dt * 3);
    b.dash = Math.max(0, b.dash - dt * 2.5);
    const turn = (inp.b ? 1 : 0) - (inp.down ? 1 : 0);
    b.a += turn * 3.4 * dt;
    // Everyone advances automatically; buttons are only left/right steering.
    b.vx += Math.cos(b.a) * 145 * dt;
    b.vy += Math.sin(b.a) * 145 * dt;
    if (b.a > Math.PI) b.a -= TAU;
    if (b.a < -Math.PI) b.a += TAU;
    if (inp.down && inp.b && (inp.tap || inp.bTap) && b.cd <= 0) {
      b.vx += Math.cos(b.a) * 235;
      b.vy += Math.sin(b.a) * 235;
      b.cd = 0.72;
      b.dash = 1;
      ctx.emit("dash", b.x, b.y, i, b.a);
    }
    const f = Math.exp(-1.75 * dt);
    b.vx *= f;
    b.vy *= f;
    const sp = Math.hypot(b.vx, b.vy);
    if (sp > 950) {
      b.vx *= 950 / sp;
      b.vy *= 950 / sp;
    }
    b.x += b.vx * dt;
    b.y += b.vy * dt;
  });
  for (let i = 0; i < s.bots.length; i++)
    for (let j = i + 1; j < s.bots.length; j++) {
      const a = s.bots[i];
      const b = s.bots[j];
      if (!a.alive || !b.alive) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.01 && d < BR * 2) {
        const nx = dx / d;
        const ny = dy / d;
        const o = (BR * 2 - d) / 2;
        a.x -= nx * o; a.y -= ny * o; b.x += nx * o; b.y += ny * o;
        const vrel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (vrel < 0) {
          const ma = a.dash > 0.5 ? 1.7 : 1;
          const mb = b.dash > 0.5 ? 1.7 : 1;
          const e = 1.15;
          const jj = (-(1 + e) * vrel) / (1 / ma + 1 / mb);
          a.vx -= (jj / ma) * nx; a.vy -= (jj / ma) * ny;
          b.vx += (jj / mb) * nx; b.vy += (jj / mb) * ny;
          const pw = Math.min(1, -vrel / 450);
          a.hit = Math.max(a.hit, pw);
          b.hit = Math.max(b.hit, pw);
          if (-vrel > 60) ctx.emit("bump", (a.x + b.x) / 2, (a.y + b.y) / 2, -1, -vrel);
        }
      }
    }
  s.bots.forEach((b, i) => {
    if (b.alive && Math.hypot(b.x - CX, b.y - CY) > s.R + 6) {
      b.alive = false;
      b.fall = 0;
      ctx.emit("fall", b.x, b.y, i);
    }
  });
  if (!s.done) {
    const alive = s.bots.filter((b) => b.alive);
    if (alive.length <= 1) {
      s.done = true;
      s.winner = alive.length === 1 ? s.bots.indexOf(alive[0]) : -1;
    } else if (s.t > 100) {
      s.done = true;
      s.winner = -1;
    }
  }
}

/* ------------------------------ render ------------------------------ */

function drawLava(g: CanvasRenderingContext2D, seed: number) {
  const R = seeded(seed + 11);
  const bg = g.createRadialGradient(W / 2, H / 2, 100, W / 2, H / 2, 800);
  bg.addColorStop(0, "#ffb02e");
  bg.addColorStop(0.5, "#ff6a13");
  bg.addColorStop(1, "#b22a05");
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  const cell = 66;
  for (let row = -1; row < H / (cell * 0.86) + 1; row++)
    for (let col = -1; col < W / cell + 1; col++) {
      const cx = col * cell + (row % 2 ? cell / 2 : 0) + (R() - 0.5) * 20;
      const cy = row * cell * 0.86 + (R() - 0.5) * 20;
      const nv = 7;
      const pts: [number, number][] = [];
      for (let v = 0; v < nv; v++) {
        const ang = (v / nv) * TAU + R() * 0.5;
        const rad = cell * (0.36 + R() * 0.12);
        pts.push([cx + Math.cos(ang) * rad, cy + Math.sin(ang) * rad]);
      }
      const cg = g.createRadialGradient(cx - 8, cy - 8, 2, cx, cy, cell * 0.5);
      cg.addColorStop(0, "#4a1a0c");
      cg.addColorStop(0.7, "#2a0d06");
      cg.addColorStop(1, "#5c1d08");
      g.fillStyle = cg;
      g.beginPath();
      pts.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.closePath();
      g.fill();
      g.strokeStyle = "rgba(255,140,40,0.35)";
      g.lineWidth = 1.5;
      g.stroke();
      if (R() < 0.3) {
        g.fillStyle = "rgba(255,190,90,0.10)";
        g.beginPath();
        g.arc(cx + (R() - 0.5) * 10, cy + (R() - 0.5) * 10, 6 + R() * 8, 0, TAU);
        g.fill();
      }
    }
  const vg = g.createRadialGradient(W / 2, H / 2, 300, W / 2, H / 2, 820);
  vg.addColorStop(0, "rgba(0,0,0,0)");
  vg.addColorStop(1, "rgba(30,0,0,0.55)");
  g.fillStyle = vg;
  g.fillRect(0, 0, W, H);
}

function drawPlatformTop(g: CanvasRenderingContext2D, seed: number) {
  const R = seeded(seed + 5);
  const c = 320;
  const r = 300;
  const bg = g.createRadialGradient(c - 60, c - 80, 20, c, c, r);
  bg.addColorStop(0, "#ecd3a4");
  bg.addColorStop(0.7, "#d1a873");
  bg.addColorStop(1, "#a97a48");
  g.fillStyle = bg;
  g.beginPath();
  g.arc(c, c, r, 0, TAU);
  g.fill();
  g.save();
  g.beginPath();
  g.arc(c, c, r, 0, TAU);
  g.clip();
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = R() < 0.6 ? "rgba(120,80,40,0.16)" : "rgba(255,255,255,0.1)";
    g.fillRect(c - r + R() * r * 2, c - r + R() * r * 2, 2, 2);
  }
  for (let k = 1; k < 9; k++) {
    g.strokeStyle = "rgba(90,60,30,0.05)";
    g.lineWidth = 2;
    g.beginPath();
    g.arc(c, c, k * 32, 0, TAU);
    g.stroke();
  }
  g.restore();
  g.strokeStyle = "#8f7442";
  g.lineWidth = 16;
  g.beginPath();
  g.arc(c, c, 268, 0, TAU);
  g.stroke();
  g.strokeStyle = "#d8b878";
  g.lineWidth = 12;
  g.beginPath();
  g.arc(c, c, 268, 0, TAU);
  g.stroke();
  g.setLineDash([12, 7]);
  g.strokeStyle = "rgba(120,90,40,0.6)";
  g.lineWidth = 12;
  g.beginPath();
  g.arc(c, c, 268, 0, TAU);
  g.stroke();
  g.setLineDash([]);
  g.strokeStyle = "rgba(255,255,255,0.35)";
  g.lineWidth = 2;
  g.beginPath();
  g.arc(c, c, 273, Math.PI * 1.05, Math.PI * 1.7);
  g.stroke();
  g.fillStyle = "rgba(255,255,255,0.85)";
  g.fillRect(c - 46, c - 28, 9, 56);
  g.fillRect(c + 37, c - 28, 9, 56);
  g.strokeStyle = "#7a5532";
  g.lineWidth = 6;
  g.beginPath();
  g.arc(c, c, r - 3, 0, TAU);
  g.stroke();
}

function drawBot(ctx: CanvasRenderingContext2D, b: Bot, color: string, time: number, cdReady: boolean) {
  const fall = 1 - b.fall * 0.75;
  if (fall <= 0.05) return;
  const sp = Math.hypot(b.vx, b.vy);
  const ca = Math.cos(b.a);
  const sa = Math.sin(b.a);
  if (b.alive && sp > 220) {
    for (let k = 3; k >= 1; k--) {
      ctx.globalAlpha = 0.14 * (4 - k);
      drawArenaStick(ctx, b.x - b.vx * 0.016 * k, b.y - b.vy * 0.016 * k, color, b.a, sp, time, { scale: 0.58 * fall, hat: "band", hatColor: "#fff" });
    }
    ctx.globalAlpha = 1;
  }
  drawArenaStick(ctx, b.x, b.y + b.fall * 26, color, b.a, sp, time, {
    scale: 0.62 * fall,
    hat: "band",
    hatColor: "#fff",
    pose: !b.alive ? poseSad(time) : b.dash > 0.25 ? posePush() : undefined,
    eyes: b.alive ? (b.hit > 0.4 ? "x" : "open") : "x",
    alpha: 1 - b.fall * 0.45,
  });
  if (b.hit > 0) {
    ctx.save();
    ctx.globalAlpha = b.hit * 0.45;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(b.x, b.y - 20, 34, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  if (b.alive) {
    const pulse = cdReady ? 1 + Math.sin(time * 10) * 0.12 : 0.85;
    const ax = b.x + ca * 50;
    const ay = b.y + sa * 50;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(b.a);
    ctx.scale(pulse, pulse);
    ctx.globalAlpha = cdReady ? 1 : 0.45;
    ctx.fillStyle = color;
    ctx.strokeStyle = "rgba(0,0,0,0.6)";
    ctx.lineWidth = 2.5;
    for (let k = 0; k < 2; k++) {
      ctx.beginPath();
      ctx.moveTo(4 + k * 9, 0);
      ctx.lineTo(-6 + k * 9, -9);
      ctx.lineTo(-2 + k * 9, 0);
      ctx.lineTo(-6 + k * 9, 9);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }
}

function render(rc: RenderCtx, s: S) {
  const { ctx } = rc;
  ctx.drawImage(layer(rc, "su-lava", (g) => drawLava(g, s.seed)), 0, 0, W, H);
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 7; i++) {
    const R = seeded(s.seed + i * 31);
    const x = R() * W;
    const y = R() * H;
    const a = 0.16 + 0.14 * Math.sin(rc.time * (0.8 + R()) + i * 2);
    ctx.globalAlpha = Math.max(0, a);
    const sz = 220 + R() * 160;
    ctx.drawImage(glowSprite("#ff8a1f"), x - sz / 2, y - sz / 2, sz, sz);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  if (Math.random() < rc.dt * 22) {
    rc.particles.add({ k: PK.GLOW, x: Math.random() * W, y: H + 10, vy: -40 - Math.random() * 60, vx: (Math.random() - 0.5) * 20, life: 2.5 + Math.random() * 2, s0: 5 + Math.random() * 5, s1: 1, color: "#ffb347", add: true, drag: 0.1 });
  }
  s.bots.forEach((b, i) => {
    if (!b.alive && b.fall > 0.2) drawBot(ctx, b, rc.players[i]?.color ?? "#888888", rc.time, false);
  });
  const Rr = s.R;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.6)";
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 22;
  const side = ctx.createLinearGradient(0, CY - Rr, 0, CY + Rr + 22);
  side.addColorStop(0, "#3d2a1f");
  side.addColorStop(1, "#140c08");
  ctx.fillStyle = side;
  ctx.beginPath();
  ctx.arc(CX, CY + 20, Rr, 0, TAU);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = "rgba(255,140,50,0.6)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(CX, CY + 20, Rr, 0.15, Math.PI - 0.15);
  ctx.stroke();
  const top = layer(rc, "su-top", (g) => drawPlatformTop(g, s.seed), 640, 640);
  ctx.drawImage(top, CX - Rr * (320 / 300), CY - Rr * (320 / 300), Rr * 2 * (320 / 300), Rr * 2 * (320 / 300));
  if (rc.phase === "play" && Rr < R0 - 1 && Math.random() < rc.dt * 14) {
    const a = Math.random() * TAU;
    rc.particles.burst(CX + Math.cos(a) * Rr, CY + Math.sin(a) * Rr, { k: PK.DEBRIS, n: 3, color: ["#a97a48", "#7a5532", "#3d2a1f"], speed: [20, 80], angle: a, spread: 1, life: [0.4, 0.8], size: [3, 6], g: 260, vr: 10, end: 1 });
  }
  if (s.t > 8 && s.t < 10.5 && rc.phase === "play") {
    txt(ctx, "سکو در حال کوچک شدن!", CX, CY - Rr - 34, { size: 26, weight: 900, color: "#ffd166", stroke: "rgba(60,10,0,0.85)", sw: 6, alpha: 0.6 + 0.4 * Math.sin(rc.time * 12) });
  }
  const order = s.bots.map((b, i) => ({ b, i })).filter((o) => o.b.alive || o.b.fall <= 0.2).sort((a, b) => a.b.y - b.b.y);
  for (const { b, i } of order) drawBot(ctx, b, rc.players[i]?.color ?? "#888888", rc.time, b.cd <= 0);
}

function onFx(rc: RenderCtx, f: FxEvent) {
  const P = rc.particles;
  switch (f.k) {
    case "dash": {
      const col = rc.players[f.c]?.color ?? "#ffffff";
      P.burst(f.x - Math.cos(f.v) * 26, f.y - Math.sin(f.v) * 26, { k: PK.SMOKE, n: 7, color: ["#e8d3b0", "#c9a87a"], angle: f.v + Math.PI, spread: 1.3, speed: [40, 140], life: [0.3, 0.6], size: [5, 9], end: 2.2, drag: 3 });
      P.ring(f.x, f.y, col, 46, 0.3, 3);
      sfx.play("dash");
      break;
    }
    case "bump": {
      const pw = Math.min(1, f.v / 600);
      P.burst(f.x, f.y, { k: PK.STAR, n: 6 + Math.floor(pw * 8), color: ["#fff6b0", "#ffffff", "#ffd166"], speed: [100, 320], life: [0.25, 0.5], size: [5, 10], add: true, drag: 4, vr: 8 });
      P.ring(f.x, f.y, "#ffffff", 40 + pw * 60, 0.3, 5);
      if (pw > 0.5) P.text(f.x, f.y - 30, "بَنگ!", "#ffd166", 28);
      sfx.play("bump", 0.5 + pw);
      rc.shake(3 + pw * 10);
      break;
    }
    case "fall":
      P.burst(f.x, f.y, { k: PK.DOT, n: 36, color: ["#ffd36b", "#ff8a2a", "#ff5a1f"], speed: [80, 300], life: [0.4, 1], size: [3, 7], add: true, g: 300, drag: 1.5 });
      P.burst(f.x, f.y, { k: PK.GLOW, n: 1, color: "#ff8a1f", speed: [0, 0], life: [0.5, 0.5], size: [120, 120], add: true, end: 0.3 });
      P.burst(f.x, f.y, { k: PK.SMOKE, n: 10, color: ["#5c3a2a", "#3a2a22"], speed: [20, 80], life: [0.8, 1.5], size: [8, 14], end: 2.4 });
      P.text(f.x, f.y - 40, "سقوط!", "#ff8a2a", 30);
      sfx.play("fall");
      rc.shake(10);
      break;
  }
}

function icon(ctx: CanvasRenderingContext2D, s: number, t: number) {
  ctx.save();
  ctx.translate(s / 2, s / 2);
  ctx.scale(s / 110, s / 110);
  const pg = ctx.createRadialGradient(0, 10, 5, 0, 10, 54);
  pg.addColorStop(0, "#ecd3a4");
  pg.addColorStop(1, "#a97a48");
  ctx.fillStyle = "#3d2a1f";
  ctx.beginPath();
  ctx.ellipse(0, 18, 52, 20, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = pg;
  ctx.beginPath();
  ctx.ellipse(0, 12, 52, 20, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = "#d8b878";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(0, 12, 44, 16, 0, 0, TAU);
  ctx.stroke();
  const k = Math.max(0, Math.sin(t * 3));
  const mk = (x: number, col: string, a: number): Bot => ({ x, y: -4, vx: 0, vy: 0, a, alive: true, fall: 0, cd: 0, hit: 0, dash: k });
  ctx.scale(0.75, 0.75);
  drawBot(ctx, mk(-30 + k * 6, "#ff3d5a", 0), "#ff3d5a", t, false);
  drawBot(ctx, mk(30 - k * 6, "#ffc21a", Math.PI), "#ffc21a", t, false);
  ctx.fillStyle = "#fff6b0";
  ctx.beginPath();
  const sr = 8 + k * 6;
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? sr : sr * 0.4;
    const a = (i / 8) * TAU;
    if (i === 0) ctx.moveTo(Math.cos(a) * r, -40 + Math.sin(a) * r);
    else ctx.lineTo(Math.cos(a) * r, -40 + Math.sin(a) * r);
  }
  ctx.fill();
  ctx.restore();
  void rgba;
}

const sumo: GameDef = {
  id: "sumo",
  name: "سومو روی گدازه",
  tagline: "حریف‌ها را از سکو بیرون بینداز؛ سکو کوچک می‌شود!",
  howTo: ["کشتی‌گیر خودش همیشه به جلو هل می‌دهد", "دکمه ۱: فرمان چپ • دکمه ۲: فرمان راست", "هر دو دکمه باهم: یورش سریع به سمت حریف"],
  accent: "#ff8a1f",
  init,
  step,
  result: (s: S) => (s.done ? { winner: s.winner } : null),
  render,
  onFx,
  pos: (s: S, i: number) => (s.bots[i] ? { x: s.bots[i].x, y: s.bots[i].y - 20 } : null),
  icon,
};

export default sumo;
