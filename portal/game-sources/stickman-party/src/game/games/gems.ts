import type { GameDef, PlayerInfo, PlayerInput, RenderCtx, SimCtx, FxEvent } from "../types";
import { ARENA, TAU, clamp, shade, rgba, seeded, fa } from "../util";
import { layer, txt, rrPath, star, drawArenaStick, poseSad } from "../draw";
import { PK, sfx, glowSprite } from "../fx";

interface Bot { x: number; y: number; a: number; stun: number; tr: number; mv: number }
interface Gem { id: number; x: number; y: number; k: number; ph: number }
interface Saw { x0: number; y0: number; x1: number; y1: number; t: number; sp: number }
interface S { seed: number; lay: number; t: number; time: number; ot: number; bots: Bot[]; gems: Gem[]; saws: Saw[]; pts: number[]; done: boolean; winner: number; gid: number }

const SPEED = 178;
const ROT = 3.1;
const DUR = 50;
const NOIN: PlayerInput = { down: false, tap: false, b: false, bTap: false };
const CX = ARENA.x + ARENA.w / 2;
const CY = ARENA.y + ARENA.h / 2;

const PILLARS: { x: number; y: number; r: number }[][] = [
  [
    { x: CX, y: CY, r: 62 },
    { x: 350, y: 230, r: 44 },
    { x: 930, y: 548, r: 44 },
    { x: 350, y: 548, r: 38 },
    { x: 930, y: 230, r: 38 },
  ],
  [
    { x: 430, y: CY, r: 52 },
    { x: 850, y: CY, r: 52 },
    { x: CX, y: 215, r: 42 },
    { x: CX, y: 565, r: 42 },
  ],
];

function freeSpot(bots: Bot[], lay: number): { x: number; y: number } {
  for (let k = 0; k < 70; k++) {
    const x = ARENA.x + 90 + Math.random() * (ARENA.w - 180);
    const y = ARENA.y + 90 + Math.random() * (ARENA.h - 180);
    if (PILLARS[lay].every((p) => Math.hypot(p.x - x, p.y - y) > p.r + 44) && bots.every((b) => Math.hypot(b.x - x, b.y - y) > 130)) return { x, y };
  }
  return { x: CX, y: CY };
}

function init(players: PlayerInfo[], ctx: SimCtx): S {
  const seed = Math.floor(ctx.rand() * 1e9);
  const lay = Math.floor(ctx.rand() * PILLARS.length);
  const bots: Bot[] = players.map((_, i) => {
    const ang = Math.PI + (i * TAU) / players.length + (players.length === 4 ? Math.PI / 4 : 0);
    const x = CX + Math.cos(ang) * 360;
    const y = CY + Math.sin(ang) * 215;
    return { x, y, a: Math.atan2(CY - y, CX - x), stun: 0, tr: 0, mv: 0 };
  });
  const gems: Gem[] = [];
  const gid = { n: 0 };
  for (let i = 0; i < 10; i++) {
    const sp = freeSpot(bots, lay);
    gems.push({ id: ++gid.n, x: sp.x, y: sp.y, k: Math.random() < 0.22 ? 1 : 0, ph: Math.random() * TAU });
  }
  return {
    seed,
    lay,
    t: 0,
    time: DUR,
    ot: 0,
    bots,
    gems,
    saws: [
      { x0: ARENA.x + 170, y0: ARENA.y + 130, x1: ARENA.x + ARENA.w - 170, y1: ARENA.y + ARENA.h - 130, t: 0, sp: 0.15 },
      { x0: ARENA.x + ARENA.w - 170, y0: ARENA.y + 130, x1: ARENA.x + 170, y1: ARENA.y + ARENA.h - 130, t: 0.5, sp: 0.12 },
    ],
    pts: players.map(() => 0),
    done: false,
    winner: -1,
    gid: gid.n,
  };
}

function sawPos(sw: Saw) {
  const u = 0.5 - 0.5 * Math.cos(sw.t * TAU);
  return { x: sw.x0 + (sw.x1 - sw.x0) * u, y: sw.y0 + (sw.y1 - sw.y0) * u };
}

function step(s: S, inputs: PlayerInput[], dt: number, ctx: SimCtx) {
  s.t += dt;
  s.time = Math.max(0, s.time - dt);
  s.bots.forEach((b, i) => {
    b.stun = Math.max(0, b.stun - dt);
    if (b.stun > 0) {
      b.mv = 0;
      return;
    }
    const inp = inputs[i] ?? NOIN;
    const turn = (inp.b ? 1 : 0) - (inp.down ? 1 : 0);
    b.a += turn * ROT * dt;
    b.x += Math.cos(b.a) * SPEED * dt;
    b.y += Math.sin(b.a) * SPEED * dt;
    b.tr += SPEED * dt;
    b.mv = 1;
    b.x = clamp(b.x, ARENA.x + 26, ARENA.x + ARENA.w - 26);
    b.y = clamp(b.y, ARENA.y + 26, ARENA.y + ARENA.h - 26);
    for (const p of PILLARS[s.lay]) {
      const dx = b.x - p.x;
      const dy = b.y - p.y;
      const d = Math.hypot(dx, dy);
      if (d < p.r + 20 && d > 0.01) {
        b.x = p.x + (dx / d) * (p.r + 20);
        b.y = p.y + (dy / d) * (p.r + 20);
      }
    }
  });
  for (let i = 0; i < s.bots.length; i++)
    for (let j = i + 1; j < s.bots.length; j++) {
      const a = s.bots[i];
      const b = s.bots[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.01 && d < 40) {
        const o = (40 - d) / 2;
        a.x -= (dx / d) * o;
        a.y -= (dy / d) * o;
        b.x += (dx / d) * o;
        b.y += (dy / d) * o;
      }
    }
  s.gems.forEach((g) => {
    g.ph += dt * 2.2;
    for (let i = 0; i < s.bots.length; i++) {
      const b = s.bots[i];
      if (b.stun > 0) continue;
      if (Math.hypot(b.x - g.x, b.y - g.y) < 29) {
        const v = g.k === 1 ? 3 : 1;
        s.pts[i] += v;
        ctx.emit(g.k === 1 ? "gem" : "coin", g.x, g.y, i, v);
        const sp = freeSpot(s.bots, s.lay);
        g.x = sp.x;
        g.y = sp.y;
        g.k = Math.random() < 0.22 ? 1 : 0;
        g.ph = Math.random() * TAU;
        g.id = ++s.gid;
        break;
      }
    }
  });
  s.saws.forEach((sw) => {
    sw.t += sw.sp * dt;
    const p = sawPos(sw);
    s.bots.forEach((b, i) => {
      if (b.stun > 0) return;
      if (Math.hypot(b.x - p.x, b.y - p.y) < 46) {
        const dx = b.x - p.x;
        const dy = b.y - p.y;
        const d = Math.hypot(dx, dy) || 1;
        b.x = p.x + (dx / d) * 48;
        b.y = p.y + (dy / d) * 48;
        b.x = clamp(b.x, ARENA.x + 26, ARENA.x + ARENA.w - 26);
        b.y = clamp(b.y, ARENA.y + 26, ARENA.y + ARENA.h - 26);
        b.stun = 1.25;
        s.pts[i] = Math.max(0, s.pts[i] - 2);
        ctx.emit("sawhit", p.x, p.y, i, s.pts[i]);
      }
    });
  });
  if (!s.done && s.time <= 0) {
    const mx = Math.max(...s.pts);
    const ws = s.pts.map((p, i) => (p === mx ? i : -1)).filter((i) => i >= 0);
    if (ws.length === 1) {
      s.done = true;
      s.winner = ws[0];
    } else if (s.ot < 2) {
      s.ot++;
      s.time = 8;
      ctx.emit("overtime", CX, CY, -1, s.ot);
    } else {
      s.done = true;
      s.winner = -1;
    }
  }
}

/* ------------------------------ render ------------------------------ */

function drawBg(g: CanvasRenderingContext2D, seed: number, lay: number) {
  const R = seeded(seed + 4);
  const og = g.createLinearGradient(0, 0, 0, 720);
  og.addColorStop(0, "#1a1230");
  og.addColorStop(1, "#0a0716");
  g.fillStyle = og;
  g.fillRect(0, 0, 1280, 720);
  const { x, y, w, h } = ARENA;
  const fg = g.createRadialGradient(CX, CY, 40, CX, CY, w * 0.62);
  fg.addColorStop(0, "#3a2f52");
  fg.addColorStop(1, "#221a36");
  g.fillStyle = fg;
  g.fillRect(x, y, w, h);
  const tw = 76;
  const th = 76;
  for (let i = 0; i < w / tw; i++)
    for (let j = 0; j < h / th; j++) {
      const tx = x + i * tw;
      const ty = y + j * th;
      const v = R();
      g.fillStyle = v < 0.5 ? `rgba(255,255,255,${v * 0.045})` : `rgba(0,0,0,${(v - 0.5) * 0.2})`;
      g.fillRect(tx, ty, tw, th);
      g.strokeStyle = "rgba(0,0,0,0.3)";
      g.lineWidth = 2;
      g.strokeRect(tx, ty, tw, th);
      g.strokeStyle = "rgba(255,255,255,0.03)";
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(tx, ty + th);
      g.lineTo(tx + tw, ty);
      g.stroke();
    }
  for (let i = 0; i < 40; i++) {
    const sx = x + R() * w;
    const sy = y + R() * h;
    const r = 10 + R() * 26;
    const sg = g.createRadialGradient(sx, sy, 0, sx, sy, r);
    sg.addColorStop(0, "rgba(0,0,0,0.3)");
    sg.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = sg;
    g.beginPath();
    g.arc(sx, sy, r, 0, TAU);
    g.fill();
  }
  // moss patches
  for (let i = 0; i < 34; i++) {
    const sx = x + R() * w;
    const sy = y + R() * h;
    g.fillStyle = `rgba(74,124,68,${0.06 + R() * 0.1})`;
    g.beginPath();
    g.ellipse(sx, sy, 14 + R() * 26, 8 + R() * 14, R() * TAU, 0, TAU);
    g.fill();
  }
  // wall bricks
  g.strokeStyle = "#0d0a1c";
  g.lineWidth = 10;
  g.strokeRect(x - 5, y - 5, w + 10, h + 10);
  g.strokeStyle = "#4c3f70";
  g.lineWidth = 3;
  g.strokeRect(x - 10, y - 10, w + 20, h + 20);
  g.strokeStyle = "rgba(200,180,255,0.12)";
  g.lineWidth = 1.5;
  g.strokeRect(x + 1, y + 1, w - 2, h - 2);
  // pillars
  for (const p of PILLARS[lay]) {
    g.fillStyle = "rgba(0,0,0,0.45)";
    g.beginPath();
    g.ellipse(p.x + 8, p.y + 12, p.r * 1.05, p.r * 0.92, 0, 0, TAU);
    g.fill();
    const pg = g.createRadialGradient(p.x - p.r * 0.35, p.y - p.r * 0.4, p.r * 0.15, p.x, p.y, p.r * 1.1);
    pg.addColorStop(0, "#6f6188");
    pg.addColorStop(0.6, "#4a3f63");
    pg.addColorStop(1, "#2a2340");
    g.fillStyle = pg;
    g.beginPath();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      const rr = p.r * (0.9 + R() * 0.2);
      const px = p.x + Math.cos(a) * rr;
      const py = p.y + Math.sin(a) * rr;
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.closePath();
    g.fill();
    g.strokeStyle = "#1c1730";
    g.lineWidth = 3;
    g.stroke();
    g.save();
    g.clip();
    for (let i = 0; i < 5; i++) {
      const cx = p.x + (R() - 0.5) * p.r * 1.3;
      const cy = p.y + (R() - 0.5) * p.r * 1.3;
      const cr = p.r * (0.12 + R() * 0.18);
      g.fillStyle = "rgba(0,0,0,0.22)";
      g.beginPath();
      g.arc(cx, cy, cr, 0, TAU);
      g.fill();
    }
    g.fillStyle = "rgba(96,150,88,0.35)";
    g.beginPath();
    g.ellipse(p.x - p.r * 0.2, p.y - p.r * 0.55, p.r * 0.6, p.r * 0.25, 0.3, 0, TAU);
    g.fill();
    g.restore();
    // glowing crystals on pillar
    for (let i = 0; i < 3; i++) {
      const a = R() * TAU;
      const cx = p.x + Math.cos(a) * p.r * 0.5;
      const cy = p.y + Math.sin(a) * p.r * 0.5;
      g.fillStyle = ["#a78bfa", "#67e8f9", "#f0abfc"][i % 3];
      g.beginPath();
      g.moveTo(cx, cy - 12);
      g.lineTo(cx + 5, cy);
      g.lineTo(cx, cy + 8);
      g.lineTo(cx - 5, cy);
      g.closePath();
      g.fill();
    }
  }
  const vg = g.createRadialGradient(640, 360, 260, 640, 360, 820);
  vg.addColorStop(0, "rgba(0,0,0,0)");
  vg.addColorStop(1, "rgba(0,0,0,0.55)");
  g.fillStyle = vg;
  g.fillRect(0, 0, 1280, 720);
}

function drawGem(g: CanvasRenderingContext2D, x: number, y: number, k: number, ph: number, time: number) {
  const bob = Math.sin(ph) * 4;
  g.fillStyle = "rgba(0,0,0,0.32)";
  g.beginPath();
  g.ellipse(x, y + 17, 12, 4, 0, 0, TAU);
  g.fill();
  g.save();
  g.translate(x, y + bob);
  if (k === 1) {
    g.rotate(Math.sin(time * 1.3) * 0.18);
    g.globalCompositeOperation = "lighter";
    g.drawImage(glowSprite("#38bdf8"), -30, -30, 60, 60);
    g.globalCompositeOperation = "source-over";
    const grd = g.createLinearGradient(0, -16, 0, 17);
    grd.addColorStop(0, "#e0f2fe");
    grd.addColorStop(0.45, "#38bdf8");
    grd.addColorStop(1, "#0c4a6e");
    g.beginPath();
    g.moveTo(0, -16);
    g.lineTo(13, -3);
    g.lineTo(0, 17);
    g.lineTo(-13, -3);
    g.closePath();
    g.fillStyle = grd;
    g.fill();
    g.strokeStyle = "#e0f2ff";
    g.lineWidth = 2;
    g.stroke();
    g.strokeStyle = "rgba(255,255,255,0.65)";
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(-13, -3);
    g.lineTo(13, -3);
    g.moveTo(0, -16);
    g.lineTo(-5, -3);
    g.lineTo(0, 17);
    g.lineTo(5, -3);
    g.closePath();
    g.stroke();
  } else {
    g.rotate(Math.sin(time * 1.6) * 0.3);
    g.globalCompositeOperation = "lighter";
    g.drawImage(glowSprite("#fbbf24"), -22, -22, 44, 44);
    g.globalCompositeOperation = "source-over";
    const grd = g.createRadialGradient(-3, -3, 1, 0, 0, 12);
    grd.addColorStop(0, "#fff3b0");
    grd.addColorStop(1, "#d97706");
    g.beginPath();
    g.arc(0, 0, 11, 0, TAU);
    g.fillStyle = grd;
    g.fill();
    g.strokeStyle = "#92400e";
    g.lineWidth = 2;
    g.stroke();
    star(g, 0, 0, 6.5, 2.6, 4);
    g.fillStyle = "#fde68a";
    g.fill();
  }
  g.restore();
}

function drawSaw(g: CanvasRenderingContext2D, x: number, y: number, rot: number) {
  g.save();
  g.fillStyle = "rgba(0,0,0,0.4)";
  g.beginPath();
  g.ellipse(x + 4, y + 10, 26, 10, 0, 0, TAU);
  g.fill();
  g.translate(x, y);
  g.rotate(rot);
  g.fillStyle = "#9ca3af";
  for (let i = 0; i < 12; i++) {
    g.rotate(TAU / 12);
    g.beginPath();
    g.moveTo(22, -6);
    g.lineTo(34, 0);
    g.lineTo(22, 6);
    g.closePath();
    g.fill();
  }
  const bg = g.createRadialGradient(-8, -8, 3, 0, 0, 26);
  bg.addColorStop(0, "#f1f5f9");
  bg.addColorStop(0.6, "#94a3b8");
  bg.addColorStop(1, "#475569");
  g.beginPath();
  g.arc(0, 0, 24, 0, TAU);
  g.fillStyle = bg;
  g.fill();
  g.strokeStyle = "#1e293b";
  g.lineWidth = 2.5;
  g.stroke();
  g.strokeStyle = "rgba(30,41,59,0.55)";
  g.lineWidth = 3;
  for (let i = 0; i < 4; i++) {
    g.beginPath();
    g.arc(0, 0, 17, (i / 4) * TAU + 0.3, (i / 4) * TAU + 1.2);
    g.stroke();
  }
  g.fillStyle = "#e11d48";
  g.beginPath();
  g.arc(0, 0, 5, 0, TAU);
  g.fill();
  g.restore();
}

function drawPod(ctx: CanvasRenderingContext2D, b: Bot, color: string, time: number) {
  if (b.mv) {
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.a);
    const f = 10 + Math.sin(time * 40) * 3;
    const fg = ctx.createLinearGradient(-18, 0, -18 - f, 0);
    fg.addColorStop(0, rgba(color, 0.7));
    fg.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(-14, -10);
    ctx.lineTo(-18 - f, 0);
    ctx.lineTo(-14, 10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  drawArenaStick(ctx, b.x, b.y, color, b.a, b.mv ? 160 : 40, time, {
    scale: 0.5,
    hat: "band",
    hatColor: "#ffd166",
    pose: b.stun > 0 ? poseSad(time) : undefined,
    eyes: b.stun > 0 ? "x" : "open",
  });
  if (b.stun > 0) {
    for (let i = 0; i < 3; i++) {
      const a = time * 6 + (i / 3) * TAU;
      star(ctx, b.x + Math.cos(a) * 26, b.y - 42 + Math.sin(a) * 8, 6, 2.5, 5, a);
      ctx.fillStyle = "#ffd166";
      ctx.fill();
    }
    ctx.strokeStyle = rgba("#ff4d6d", 0.7);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(b.x, b.y, 30 + Math.sin(time * 20) * 3, 0, TAU);
    ctx.stroke();
  }
}

function render(rc: RenderCtx, s: S) {
  const { ctx } = rc;
  ctx.drawImage(layer(rc, "gm-bg", (g) => drawBg(g, s.seed, s.lay)), 0, 0, 1280, 720);
  for (const sw of s.saws) {
    const p = sawPos(sw);
    ctx.globalCompositeOperation = "lighter";
    ctx.drawImage(glowSprite("#f43f5e"), p.x - 40, p.y - 40, 80, 80);
    ctx.globalCompositeOperation = "source-over";
  }
  for (const g of s.gems) drawGem(ctx, g.x, g.y, g.k, g.ph, rc.time);
  for (const sw of s.saws) {
    const p = sawPos(sw);
    drawSaw(ctx, p.x, p.y, rc.time * 9);
    const nx = sw.x1 - sw.x0;
    const ny = sw.y1 - sw.y0;
    const l = Math.hypot(nx, ny) || 1;
    ctx.strokeStyle = "rgba(244,63,94,0.25)";
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 10]);
    ctx.beginPath();
    ctx.moveTo(sw.x0 - (nx / l) * 30, sw.y0 - (ny / l) * 30);
    ctx.lineTo(sw.x1 + (nx / l) * 30, sw.y1 + (ny / l) * 30);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (Math.random() < rc.dt * 14) {
    const g = s.gems[Math.floor(Math.random() * s.gems.length)];
    if (g)
      rc.particles.burst(g.x, g.y, { k: PK.GLOW, n: 1, color: g.k === 1 ? "#38bdf8" : "#fbbf24", speed: [0, 0], life: [0.3, 0.6], size: [8, 14], add: true, end: 0.4, r: 10 });
  }
  const order = s.bots.map((b, i) => ({ b, i })).sort((a, b) => a.b.y - b.b.y);
  for (const { b, i } of order) {
    drawPod(ctx, b, rc.players[i]?.color ?? "#ffffff", rc.time);
    if (b.mv && Math.random() < rc.dt * 20)
      rc.particles.burst(b.x - Math.cos(b.a) * 24, b.y - Math.sin(b.a) * 24, { k: PK.SMOKE, n: 1, color: ["#6b6480", "#8a81a3"], angle: b.a + Math.PI, spread: 0.7, speed: [10, 40], life: [0.3, 0.6], size: [3, 6], end: 2, drag: 2.5 });
    if (rc.phase === "countdown" || (rc.phase === "play" && s.t < 3))
      txt(ctx, rc.players[i]?.name ?? "", b.x, b.y - 42, { size: 15, weight: 800, color: rc.players[i]?.color ?? "#fff", stroke: "rgba(0,0,0,0.8)", sw: 4 });
  }
}

function hud(rc: RenderCtx, s: S) {
  const { ctx } = rc;
  const w = 460;
  const x = 640 - w / 2;
  rrPath(ctx, x, 668, w, 34, 17);
  ctx.fillStyle = "rgba(8,6,20,0.75)";
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.14)";
  ctx.fillRect(x + 10, 682, w - 20, 6);
  const p = s.time / DUR;
  const g = ctx.createLinearGradient(x + 10, 0, x + 10 + (w - 20), 0);
  g.addColorStop(0, p < 0.25 ? "#ef4444" : "#22d3ee");
  g.addColorStop(1, p < 0.25 ? "#f97316" : "#a78bfa");
  ctx.fillStyle = g;
  ctx.fillRect(x + 10, 682, (w - 20) * p, 6);
  txt(ctx, s.ot > 0 ? `وقت اضافه ${fa(Math.ceil(s.time))}!` : `زمان: ${fa(Math.ceil(s.time))}`, 640, 674, {
    size: 15,
    weight: 900,
    color: s.ot > 0 ? "#ffd166" : p < 10 ? "#fca5a5" : "#e2e8f0",
  });
  const n = s.pts.length;
  const cw = 108;
  const total = n * cw;
  s.pts.forEach((pt, i) => {
    const px = 640 + total / 2 - (i + 1) * cw;
    const col = rc.players[i]?.color ?? "#ffffff";
    rrPath(ctx, px, 614, cw - 6, 34, 17);
    ctx.fillStyle = rgba(col, 0.18);
    ctx.fill();
    ctx.strokeStyle = rgba(col, 0.6);
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(px + cw - 22, 631, 7, 0, TAU);
    ctx.fillStyle = col;
    ctx.fill();
    txt(ctx, rc.players[i]?.name ?? "", px + cw - 34, 632, { size: 13, weight: 800, align: "right", color: "#ffffff", maxW: 54 });
    txt(ctx, fa(pt), px + 16, 632, { size: 17, weight: 900, color: "#ffd166" });
  });
}

function onFx(rc: RenderCtx, f: FxEvent) {
  const P = rc.particles;
  const col = f.c >= 0 ? rc.players[f.c]?.color ?? "#ffffff" : "#ffffff";
  switch (f.k) {
    case "coin":
      P.burst(f.x, f.y, { k: PK.STAR, n: 10, color: ["#fde68a", "#fbbf24", "#ffffff"], speed: [50, 200], life: [0.3, 0.7], size: [3, 7], add: true, drag: 3, vr: 8 });
      P.ring(f.x, f.y, "#fbbf24", 44, 0.35, 4);
      P.text(f.x, f.y - 26, "+۱", "#fde68a", 24);
      sfx.play("coin");
      break;
    case "gem":
      P.burst(f.x, f.y, { k: PK.STAR, n: 20, color: ["#e0f2fe", "#38bdf8", "#ffffff"], speed: [60, 300], life: [0.4, 0.9], size: [4, 9], add: true, drag: 2.5, vr: 10 });
      P.ring(f.x, f.y, "#38bdf8", 80, 0.5, 6);
      P.text(f.x, f.y - 30, "+۳ جواهر!", "#7dd3fc", 28);
      sfx.play("gem");
      rc.shake(4);
      break;
    case "sawhit":
      P.burst(f.x, f.y, { k: PK.SPARK, n: 22, color: ["#f1f5f9", "#e11d48", "#ffffff"], speed: [100, 340], life: [0.2, 0.5], size: [1.5, 3], add: true, drag: 3 });
      P.ring(f.x, f.y, "#e11d48", 90, 0.4, 5);
      P.text(f.x, f.y - 34, "۲- اره!", "#fb7185", 26);
      sfx.play("sawhit");
      rc.shake(9);
      break;
    case "overtime":
      P.text(f.x, 200, "مساوی! وقت اضافه", "#ffd166", 40);
      P.ring(f.x, f.y, "#ffd166", 300, 0.8, 8);
      P.burst(f.x, f.y, { k: PK.STAR, n: 24, color: ["#ffd166", "#ffffff", "#e879f9"], speed: [100, 400], life: [0.5, 1], size: [5, 11], add: true, drag: 2.5, vr: 8 });
      sfx.play("bell");
      rc.shake(6);
      break;
  }
  void col;
}

function icon(ctx: CanvasRenderingContext2D, s: number, t: number) {
  ctx.save();
  ctx.translate(s / 2, s / 2);
  ctx.scale(s / 110, s / 110);
  ctx.fillStyle = "#221a36";
  rrPath(ctx, -55, -55, 110, 110, 26);
  ctx.fill();
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.beginPath();
  ctx.ellipse(6, 34, 40, 10, 0, 0, TAU);
  ctx.fill();
  drawGem(ctx, -14, -14, 1, t * 2, t);
  drawGem(ctx, 26, 8, 0, t * 2 + 1, t);
  ctx.save();
  ctx.translate(6, 26);
  ctx.rotate(0.4 + Math.sin(t * 3) * 0.12);
  ctx.scale(0.72, 0.72);
  drawPod(ctx, { x: 0, y: 0, a: -0.3, stun: 0, tr: t * 60, mv: 1 }, "#e879f9", t);
  ctx.restore();
  ctx.restore();
}

const gems: GameDef = {
  id: "gems",
  name: "جمع‌آوری جواهرات",
  tagline: "۵۰ ثانیه فرصت! بیشترین امتیاز را جمع کن",
  howTo: ["معدن‌کاو خودش همیشه به جلو حرکت می‌کند", "دکمه ۱: فرمان چپ • دکمه ۲: فرمان راست", "سکه ۱ و جواهر آبی ۳ امتیاز؛ برخورد با اره = ۲ امتیاز کم"],
  accent: "#e879f9",
  init,
  step,
  result: (s: S) => (s.done ? { winner: s.winner } : null),
  render,
  hud,
  onFx,
  pos: (s: S, i: number) => (s.bots[i] ? { x: s.bots[i].x, y: s.bots[i].y - 40 } : null),
  icon,
};

export default gems;
