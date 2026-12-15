import type { GameDef, PlayerInfo, PlayerInput, RenderCtx, SimCtx, FxEvent } from "../types";
import { W, H, TAU, clamp, shade, rgba, seeded, fa } from "../util";
import { layer, txt, rrPath, star, drawArenaStick, poseKick } from "../draw";
import { PK, sfx, glowSprite } from "../fx";

interface Ply { x: number; y: number; a: number; vx: number; vy: number; cd: number; kick: number; tr: number }
interface S {
  seed: number;
  t: number;
  ps: Ply[];
  bx: number;
  by: number;
  bvx: number;
  bvy: number;
  ballSpin: number;
  goals: number[];
  last: number;
  done: boolean;
  winner: number;
  goalT: number;
  freeze: number;
  goalSide: number;
}

const PITCH = { x: 88, y: 150, w: 1104, h: 470 };
const GOAL_H = 232;
const PR = 25;
const BR = 17;
const AUTO_ACC = 820;
const MAX_SPD = 348;
const KICK_RANGE = 88;
const NOIN: PlayerInput = { down: false, tap: false, b: false, bTap: false };

const goalTop = PITCH.y + PITCH.h / 2 - GOAL_H / 2;
const goalBot = PITCH.y + PITCH.h / 2 + GOAL_H / 2;

function init(players: PlayerInfo[], ctx: SimCtx): S {
  const cx = PITCH.x + PITCH.w / 2;
  const cy = PITCH.y + PITCH.h / 2;
  return {
    seed: Math.floor(ctx.rand() * 1e9),
    t: 0,
    ps: players.map((_, i) => {
      const ang = Math.PI + (i * TAU) / players.length + (players.length === 4 ? Math.PI / 4 : 0);
      const x = cx + Math.cos(ang) * 300;
      const y = cy + Math.sin(ang) * 185;
      return { x, y, a: Math.atan2(cy - y, cx - x), vx: 0, vy: 0, cd: 0, kick: 0, tr: 0 };
    }),
    bx: cx,
    by: cy,
    bvx: 0,
    bvy: 0,
    ballSpin: 0,
    goals: players.map(() => 0),
    last: -1,
    done: false,
    winner: -1,
    goalT: -1,
    freeze: 0,
    goalSide: 0,
  };
}

function resetPositions(s: S) {
  const cx = PITCH.x + PITCH.w / 2;
  const cy = PITCH.y + PITCH.h / 2;
  s.ps.forEach((p, i) => {
    const ang = Math.PI + (i * TAU) / s.ps.length + (s.ps.length === 4 ? Math.PI / 4 : 0);
    p.x = cx + Math.cos(ang) * 300;
    p.y = cy + Math.sin(ang) * 185;
    p.vx = 0;
    p.vy = 0;
    p.a = Math.atan2(cy - p.y, cx - p.x);
  });
  s.bx = cx;
  s.by = cy;
  s.bvx = 0;
  s.bvy = 0;
  s.ballSpin = 0;
}

function step(s: S, inputs: PlayerInput[], dt: number, ctx: SimCtx) {
  s.t += dt;
  s.ballSpin += dt * (Math.hypot(s.bvx, s.bvy) / 34);
  if (s.goalT >= 0) {
    s.goalT += dt;
    s.bx += s.bvx * dt * 0.15;
    s.by += s.bvy * dt * 0.15;
    if (s.goalT > 1.65) {
      s.goalT = -1;
      if (s.done) return;
      resetPositions(s);
    }
    return;
  }

  s.ps.forEach((p, i) => {
    const inp = inputs[i] ?? NOIN;
    p.cd -= dt;
    p.kick = Math.max(0, p.kick - dt * 3);
    const turn = (inp.b ? 1 : 0) - (inp.down ? 1 : 0);
    p.a += turn * 3.15 * dt;
    if (p.a > Math.PI) p.a -= TAU;
    if (p.a < -Math.PI) p.a += TAU;
    p.vx += Math.cos(p.a) * AUTO_ACC * dt;
    p.vy += Math.sin(p.a) * AUTO_ACC * dt;
    const d = Math.exp(-2.5 * dt);
    p.vx *= d;
    p.vy *= d;
    const sp = Math.hypot(p.vx, p.vy);
    if (sp > MAX_SPD) {
      p.vx *= MAX_SPD / sp;
      p.vy *= MAX_SPD / sp;
    }
    if ((inp.tap || inp.bTap) && p.cd <= 0) {
      p.cd = 0.34;
      const bd = Math.hypot(s.bx - p.x, s.by - p.y);
      if (bd < KICK_RANGE) {
        const ka = Math.atan2(s.by - p.y, s.bx - p.x);
        // Aim at goal: blend the facing direction toward the nearer goal mouth.
        const leftDist = Math.abs(s.bx - PITCH.x);
        const rightDist = Math.abs(PITCH.x + PITCH.w - s.bx);
        const gx = leftDist < rightDist ? PITCH.x - 40 : PITCH.x + PITCH.w + 40;
        const gy = clamp(s.by * 0.42 + (PITCH.y + PITCH.h / 2) * 0.58, goalTop + 22, goalBot - 22);
        const ga = Math.atan2(gy - p.y, gx - p.x);
        let da = ga - p.a;
        while (da > Math.PI) da -= TAU;
        while (da < -Math.PI) da += TAU;
        const aim = p.a + (ka - p.a) * 0.28 + da * 0.42;
        s.bvx = Math.cos(aim) * 920 + p.vx * 0.5;
        s.bvy = Math.sin(aim) * 920 + p.vy * 0.5;
        s.last = i;
        p.kick = 1;
        ctx.emit("kick", s.bx, s.by, i, aim);
      } else {
        p.vx += Math.cos(p.a) * 175;
        p.vy += Math.sin(p.a) * 175;
        ctx.emit("boost", p.x, p.y, i, p.a);
      }
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.x < PITCH.x + PR) { p.x = PITCH.x + PR; p.vx = Math.abs(p.vx) * 0.55; }
    if (p.x > PITCH.x + PITCH.w - PR) { p.x = PITCH.x + PITCH.w - PR; p.vx = -Math.abs(p.vx) * 0.55; }
    if (p.y < PITCH.y + PR) { p.y = PITCH.y + PR; p.vy = Math.abs(p.vy) * 0.55; }
    if (p.y > PITCH.y + PITCH.h - PR) { p.y = PITCH.y + PITCH.h - PR; p.vy = -Math.abs(p.vy) * 0.55; }
  });

  for (let i = 0; i < s.ps.length; i++)
    for (let j = i + 1; j < s.ps.length; j++) {
      const a = s.ps[i];
      const b = s.ps[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dl = Math.hypot(dx, dy);
      if (dl > 0.01 && dl < PR * 2) {
        const nx = dx / dl;
        const ny = dy / dl;
        const o = (PR * 2 - dl) / 2;
        a.x -= nx * o;
        a.y -= ny * o;
        b.x += nx * o;
        b.y += ny * o;
        const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (rv < 0) {
          a.vx += nx * rv * 0.85;
          a.vy += ny * rv * 0.85;
          b.vx -= nx * rv * 0.85;
          b.vy -= ny * rv * 0.85;
        }
      }
    }

  s.bx += s.bvx * dt;
  s.by += s.bvy * dt;
  const bdamp = Math.exp(-0.22 * dt);
  s.bvx *= bdamp;
  s.bvy *= bdamp;

  if (s.by < PITCH.y + BR) { s.by = PITCH.y + BR; s.bvy = Math.abs(s.bvy) * 0.78; sfx.play("ric"); }
  if (s.by > PITCH.y + PITCH.h - BR) { s.by = PITCH.y + PITCH.h - BR; s.bvy = -Math.abs(s.bvy) * 0.78; sfx.play("ric"); }
  const inMouth = s.by > goalTop + BR && s.by < goalBot - BR;
  if (s.bx < PITCH.x + BR) {
    if (inMouth) {
      if (s.bx < PITCH.x - 14) {
        s.goalSide = -1;
        s.goalT = 0;
        s.bvx *= 0.25;
        s.bvy *= 0.25;
        if (s.last >= 0) s.goals[s.last]++;
        ctx.emit("goal", PITCH.x + 24, s.by, s.last, s.goals[s.last] ?? 0);
        checkEnd(s);
        return;
      }
    } else {
      s.bx = PITCH.x + BR;
      s.bvx = Math.abs(s.bvx) * 0.78;
      sfx.play("ric");
    }
  }
  if (s.bx > PITCH.x + PITCH.w - BR) {
    if (inMouth) {
      if (s.bx > PITCH.x + PITCH.w + 14) {
        s.goalSide = 1;
        s.goalT = 0;
        s.bvx *= 0.25;
        s.bvy *= 0.25;
        if (s.last >= 0) s.goals[s.last]++;
        ctx.emit("goal", PITCH.x + PITCH.w - 24, s.by, s.last, s.goals[s.last] ?? 0);
        checkEnd(s);
        return;
      }
    } else {
      s.bx = PITCH.x + PITCH.w - BR;
      s.bvx = -Math.abs(s.bvx) * 0.78;
      sfx.play("ric");
    }
  }

  for (let j = 0; j < s.ps.length; j++) {
    const p = s.ps[j];
    const dx = s.bx - p.x;
    const dy = s.by - p.y;
    const dl = Math.hypot(dx, dy);
    if (dl > 0.01 && dl < PR + BR) {
      const nx = dx / dl;
      const ny = dy / dl;
      s.bx = p.x + nx * (PR + BR);
      s.by = p.y + ny * (PR + BR);
      const push = 260 + Math.hypot(p.vx, p.vy) * 0.9;
      s.bvx += nx * push;
      s.bvy += ny * push;
      p.vx -= nx * push * 0.16;
      p.vy -= ny * push * 0.16;
      s.last = j;
    }
  }

  if (!s.done && s.t > 110) {
    const mx = Math.max(...s.goals);
    const ws = s.goals.map((g, i) => (g === mx ? i : -1)).filter((i) => i >= 0);
    s.done = true;
    s.winner = ws.length === 1 ? ws[0] : -1;
  }
}

function checkEnd(s: S) {
  const w = s.goals.findIndex((g) => g >= 2);
  if (w >= 0) {
    s.done = true;
    s.winner = w;
  }
}

function drawBg(g: CanvasRenderingContext2D, seed: number) {
  const R = seeded(seed + 12);
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#0c2b1b");
  bg.addColorStop(1, "#071a11");
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  // surrounding crowd strip
  for (let i = 0; i < 320; i++) {
    g.fillStyle = ["#ff3d5a", "#2f8bff", "#ffc21a", "#22d36b", "#ffffff", "#a855f7"][Math.floor(R() * 6)];
    g.fillRect(R() * W, 20 + R() * 76, 4, 4);
    g.fillRect(R() * W, PITCH.y + PITCH.h + 22 + R() * 62, 4, 4);
  }
  g.fillStyle = "#1c5c36";
  g.fillRect(PITCH.x - 26, PITCH.y - 26, PITCH.w + 52, PITCH.h + 52);
  // pitch stripes
  for (let i = 0; i < 10; i++) {
    g.fillStyle = i % 2 ? "#2c8a4e" : "#268046";
    g.fillRect(PITCH.x + (i * PITCH.w) / 10, PITCH.y, PITCH.w / 10 + 1, PITCH.h);
  }
  for (let i = 0; i < 2400; i++) {
    g.fillStyle = R() < 0.5 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.05)";
    g.fillRect(PITCH.x + R() * PITCH.w, PITCH.y + R() * PITCH.h, 2, 2);
  }
  const cx = PITCH.x + PITCH.w / 2;
  const cy = PITCH.y + PITCH.h / 2;
  g.strokeStyle = "rgba(255,255,255,0.7)";
  g.lineWidth = 4;
  g.strokeRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);
  g.beginPath();
  g.moveTo(cx, PITCH.y);
  g.lineTo(cx, PITCH.y + PITCH.h);
  g.stroke();
  g.beginPath();
  g.arc(cx, cy, 82, 0, TAU);
  g.stroke();
  g.beginPath();
  g.arc(cx, cy, 5, 0, TAU);
  g.fillStyle = "rgba(255,255,255,0.75)";
  g.fill();
  // penalty boxes
  for (const side of [-1, 1] as const) {
    const x = side < 0 ? PITCH.x : PITCH.x + PITCH.w - 180;
    g.strokeRect(x, cy - 150, 180, 300);
    const x2 = side < 0 ? PITCH.x : PITCH.x + PITCH.w - 74;
    g.strokeRect(x2, cy - 78, 74, 156);
    g.beginPath();
    g.arc(x + (side < 0 ? 122 : 58), cy, 5, 0, TAU);
    g.fill();
    g.beginPath();
    g.arc(x + (side < 0 ? 122 : 58), cy, 62, side < 0 ? -1.15 : 2.0, side < 0 ? 1.15 : 4.25);
    g.stroke();
  }
  // goals
  for (const side of [-1, 1] as const) {
    const gx = side < 0 ? PITCH.x : PITCH.x + PITCH.w;
    g.fillStyle = "rgba(12,14,20,0.5)";
    g.fillRect(side < 0 ? gx - 34 : gx, goalTop, 34, GOAL_H);
    g.strokeStyle = "#f1f5f9";
    g.lineWidth = 5;
    g.strokeRect(side < 0 ? gx - 34 : gx, goalTop, 34, GOAL_H);
    g.strokeStyle = "rgba(255,255,255,0.32)";
    g.lineWidth = 1.4;
    for (let y = goalTop; y <= goalBot; y += 15) {
      g.beginPath();
      g.moveTo(side < 0 ? gx - 34 : gx, y);
      g.lineTo(side < 0 ? gx : gx + 34, y);
      g.stroke();
    }
    for (let x = 0; x <= 34; x += 11) {
      g.beginPath();
      g.moveTo(side < 0 ? gx - 34 + x : gx + x, goalTop);
      g.lineTo(side < 0 ? gx - 34 + x : gx + x, goalBot);
      g.stroke();
    }
    // posts
    g.fillStyle = "#ffffff";
    g.beginPath();
    g.arc(gx, goalTop, 8, 0, TAU);
    g.arc(gx, goalBot, 8, 0, TAU);
    g.fill();
  }
  const vg = g.createRadialGradient(W / 2, H / 2, 280, W / 2, H / 2, 820);
  vg.addColorStop(0, "rgba(0,0,0,0)");
  vg.addColorStop(1, "rgba(0,0,0,0.5)");
  g.fillStyle = vg;
  g.fillRect(0, 0, W, H);
}

function drawPlayer(g: CanvasRenderingContext2D, p: Ply, color: string, time: number) {
  const sp = Math.hypot(p.vx, p.vy);
  if (sp > 140) {
    const nx = -p.vx / sp;
    const ny = -p.vy / sp;
    for (let k = 3; k >= 1; k--) {
      g.globalAlpha = 0.12 * (4 - k);
      drawArenaStick(g, p.x + nx * k * 11, p.y + ny * k * 11, color, p.a, sp, time, { scale: 0.48, hat: "band", hatColor: "#ffffff", alpha: 1 });
    }
    g.globalAlpha = 1;
  }
  if (p.kick > 0) {
    g.save();
    g.translate(p.x, p.y);
    g.rotate(p.a);
    g.globalAlpha = p.kick * 0.5;
    const fg = g.createLinearGradient(16, 0, 58, 0);
    fg.addColorStop(0, rgba(color, 0.7));
    fg.addColorStop(1, rgba(color, 0));
    g.fillStyle = fg;
    g.beginPath();
    g.moveTo(12, -12);
    g.lineTo(58, -4);
    g.lineTo(58, 4);
    g.lineTo(12, 12);
    g.closePath();
    g.fill();
    g.restore();
  }
  drawArenaStick(g, p.x, p.y, color, p.a, sp, time, {
    scale: 0.52,
    hat: "band",
    hatColor: "#ffffff",
    pose: p.kick > 0.25 ? poseKick() : undefined,
    eyes: p.kick > 0.25 ? "happy" : "open",
  });
}

function drawBall(g: CanvasRenderingContext2D, x: number, y: number, spin: number, speed: number) {
  g.fillStyle = "rgba(0,0,0,0.32)";
  g.beginPath();
  g.ellipse(x + 3, y + 8, BR * 1.05, BR * 0.55, 0, 0, TAU);
  g.fill();
  if (speed > 220) {
    g.globalCompositeOperation = "lighter";
    g.drawImage(glowSprite("#ffffff"), x - BR * 2.6, y - BR * 2.6, BR * 5.2, BR * 5.2);
    g.globalCompositeOperation = "source-over";
  }
  const bg = g.createRadialGradient(x - 5, y - 6, 1, x, y, BR);
  bg.addColorStop(0, "#ffffff");
  bg.addColorStop(0.72, "#e2e8f0");
  bg.addColorStop(1, "#94a3b8");
  g.fillStyle = bg;
  g.beginPath();
  g.arc(x, y, BR, 0, TAU);
  g.fill();
  g.strokeStyle = "#475569";
  g.lineWidth = 1.6;
  g.stroke();
  g.save();
  g.translate(x, y);
  g.rotate(spin);
  g.fillStyle = "#334155";
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU;
    star(g, Math.cos(a) * BR * 0.55, Math.sin(a) * BR * 0.55, BR * 0.24, BR * 0.11, 5, a);
    g.fill();
  }
  g.beginPath();
  g.arc(0, 0, BR * 0.2, 0, TAU);
  g.fill();
  g.restore();
}

function render(rc: RenderCtx, s: S) {
  const { ctx } = rc;
  ctx.drawImage(layer(rc, "ft-bg", (g) => drawBg(g, s.seed)), 0, 0, W, H);
  const speed = Math.hypot(s.bvx, s.bvy);
  if (speed > 320) {
    const ang = Math.atan2(s.bvy, s.bvx);
    ctx.strokeStyle = "rgba(255,255,255,0.28)";
    ctx.lineWidth = 9;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(s.bx - Math.cos(ang) * 62, s.by - Math.sin(ang) * 62);
    ctx.lineTo(s.bx, s.by);
    ctx.stroke();
    ctx.lineWidth = 4;
    ctx.strokeStyle = "rgba(255,255,255,0.5)";
    ctx.stroke();
  }
  drawBall(ctx, s.bx, s.by, s.ballSpin, speed);
  const order = s.ps.map((p, i) => ({ p, i })).sort((a, b) => a.p.y - b.p.y);
  for (const { p, i } of order) {
    drawPlayer(ctx, p, rc.players[i]?.color ?? "#fff", rc.time);
    if (rc.phase === "countdown" || (rc.phase === "play" && s.t < 3))
      txt(ctx, rc.players[i]?.name ?? "", p.x, p.y - 40, { size: 15, weight: 800, color: rc.players[i]?.color ?? "#fff", stroke: "rgba(0,0,0,0.8)", sw: 4 });
  }
  if (s.goalT >= 0 && s.goalSide !== 0) {
    const col = s.last >= 0 ? rc.players[s.last]?.color ?? "#fff" : "#fff";
    const a = clamp(1 - s.goalT / 1.5, 0, 1);
    const gy = goalTop + GOAL_H / 2;
    const gx = s.goalSide < 0 ? PITCH.x + 40 : PITCH.x + PITCH.w - 40;
    const sc = 1 + (1 - a) * 0.6;
    txt(ctx, "گـل!", gx, gy, { size: 88 * sc, weight: 900, color: col, stroke: "#0b2a17", sw: 12, alpha: a, glow: col, blur: 28 });
  }
}

function hud(rc: RenderCtx, s: S) {
  const { ctx } = rc;
  const n = s.ps.length;
  const cw = 178;
  const total = n * cw;
  s.goals.forEach((g, i) => {
    const x = W / 2 + total / 2 - (i + 1) * cw;
    const y = 86;
    const col = rc.players[i]?.color ?? "#fff";
    rrPath(ctx, x, y, cw - 10, 44, 22);
    ctx.fillStyle = "rgba(6,12,24,0.72)";
    ctx.fill();
    ctx.strokeStyle = rgba(col, 0.8);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x + cw - 32, y + 22, 11, 0, TAU);
    ctx.fillStyle = col;
    ctx.fill();
    txt(ctx, rc.players[i]?.name ?? "", x + cw - 50, y + 23, { size: 15, weight: 800, align: "right", color: "#fff", maxW: 82 });
    for (let k = 0; k < 2; k++) {
      const fx = x + 22 + k * 22;
      star(ctx, fx, y + 22, 9, 4);
      ctx.fillStyle = k < g ? "#ffd166" : "rgba(255,255,255,0.14)";
      ctx.fill();
    }
    txt(ctx, fa(g), x + 62, y + 23, { size: 19, weight: 900, color: "#ffd166" });
  });
  if (rc.phase === "play" && s.t < 4) {
    txt(ctx, "هر کس توپ را بزند، گل به نام اوست — اولی که ۲ گل بزند!", W / 2, 682, {
      size: 22,
      weight: 900,
      color: "#ffffff",
      stroke: "rgba(0,0,0,0.65)",
      sw: 6,
      alpha: 0.72 + 0.28 * Math.sin(rc.time * 9),
    });
  }
}

function onFx(rc: RenderCtx, f: FxEvent) {
  const P = rc.particles;
  const col = f.c >= 0 ? rc.players[f.c]?.color ?? "#fff" : "#fff";
  switch (f.k) {
    case "kick":
      P.burst(f.x, f.y, { k: PK.STAR, n: 12, color: ["#ffffff", col, "#ffe08a"], speed: [80, 300], life: [0.25, 0.55], size: [4, 8], add: true, drag: 3, vr: 9 });
      P.ring(f.x, f.y, "#ffffff", 70, 0.35, 5);
      P.text(f.x, f.y - 40, "شوت!", col, 26);
      sfx.play("shoot");
      rc.shake(5);
      break;
    case "boost":
      P.burst(f.x, f.y, { k: PK.SMOKE, n: 5, color: [col, "#bbf7d0"], angle: f.v + Math.PI, spread: 0.9, speed: [30, 110], life: [0.25, 0.5], size: [3, 6], end: 2, drag: 3 });
      sfx.play("dash");
      break;
    case "goal": {
      const src = f.c >= 0 ? f.c : -1;
      const cc = src >= 0 ? rc.players[src]?.color ?? "#fff" : "#fff";
      P.burst(f.x, f.y, { k: PK.CONFETTI, n: 90, color: [cc, "#ffffff", "#ffd166", "#22d36b", "#2f8bff"], speed: [90, 430], life: [1, 2.1], size: [4, 8], g: 200, drag: 1.4, vr: 12, end: 1 });
      P.burst(f.x, f.y, { k: PK.GLOW, n: 1, color: cc, speed: [0, 0], life: [0.5, 0.5], size: [220, 220], add: true, end: 0.3 });
      P.ring(f.x, f.y, "#ffffff", 170, 0.7, 9);
      P.text(f.x, f.y - 70, `گـل ${fa(f.v)}!`, cc, 40);
      sfx.play("goal");
      sfx.play("win");
      rc.shake(17);
      break;
    }
  }
}

function icon(ctx: CanvasRenderingContext2D, s: number, t: number) {
  ctx.save();
  ctx.translate(s / 2, s / 2);
  ctx.scale(s / 110, s / 110);
  const gr = ctx.createRadialGradient(0, 0, 4, 0, 0, 54);
  gr.addColorStop(0, "#2c8a4e");
  gr.addColorStop(1, "#0c2b1b");
  ctx.fillStyle = gr;
  ctx.beginPath();
  ctx.arc(0, 0, 53, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.55)";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 26, 0, TAU);
  ctx.stroke();
  const bx = Math.sin(t * 1.7) * 30;
  const by = Math.cos(t * 2.1) * 20;
  drawBall(ctx, bx, by, t * 2.4, 40);
  ctx.save();
  ctx.scale(0.9, 0.9);
  drawPlayer(ctx, { x: -34 + Math.cos(t * 1.4) * 8, y: 24 + Math.sin(t * 1.6) * 5, a: -0.7, vx: 60, vy: -40, cd: 0, kick: Math.sin(t * 2) > 0.6 ? 1 : 0, tr: 0 }, "#ff3d5a", t);
  drawPlayer(ctx, { x: 36 + Math.cos(t * 1.1 + 2) * 7, y: -22 + Math.sin(t * 1.3 + 1) * 6, a: 2.4, vx: -50, vy: 35, cd: 0, kick: 0, tr: 0 }, "#2f8bff", t);
  ctx.restore();
  ctx.restore();
}

const football: GameDef = {
  id: "football",
  name: "فوتبال دیوانه",
  tagline: "هر کی توپ را بزند، گل به نام خودش! اولی که ۲ گل بزند برنده است",
  howTo: [
    "بازیکن خودش دنبال توپ می‌دود",
    "دکمه ۱: فرمان چپ • دکمه ۲: فرمان راست",
    "ضربه هر دکمه = شوت؛ گل به نام آخرین کسی که توپ را زده ثبت می‌شود",
  ],
  accent: "#22d36b",
  init,
  step,
  result: (s: S) => (s.done ? { winner: s.winner } : null),
  render,
  hud,
  onFx,
  pos: (s: S, i: number) => (s.ps[i] ? { x: s.ps[i].x, y: s.ps[i].y - 42 } : null),
  icon,
};

export default football;
