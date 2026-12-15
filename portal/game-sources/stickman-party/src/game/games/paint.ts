import type { GameDef, PlayerInfo, PlayerInput, RenderCtx, SimCtx, FxEvent } from "../types";
import { ARENA, W, H, TAU, clamp, shade, rgba, seeded, corners, fa } from "../util";
import { layer, paintLayer, rrPath, txt, drawArenaStick } from "../draw";
import { PK, sfx, glowSprite } from "../fx";

interface Painter { x: number; y: number; a: number; cd: number; boost: number; dist: number }
interface Mark { id: number; x: number; y: number; c: number; r: number; seed: number }
interface Orb { x: number; y: number; ph: number }
interface S {
  seed: number;
  t: number;
  time: number;
  ps: Painter[];
  marks: Mark[];
  orbs: Orb[];
  scores: number[];
  mid: number;
  next: number;
  done: boolean;
  winner: number;
  $grid?: Int8Array;
  $sent?: number;
}
interface MarkSnap { b: number; d: Mark[] }

const SPEED = 154;
const ROT = 3.15;
const DUR = 45;
const PR = 20;
const GW = 80;
const GH = 40;
const NOIN: PlayerInput = { down: false, tap: false, b: false, bTap: false };
const BUMP = [
  { x: 640, y: 390, r: 52 },
  { x: 370, y: 240, r: 34 },
  { x: 910, y: 540, r: 34 },
  { x: 370, y: 540, r: 30 },
  { x: 910, y: 240, r: 30 },
];

function init(players: PlayerInfo[], ctx: SimCtx): S {
  const cx = ARENA.x + ARENA.w / 2;
  const cy = ARENA.y + ARENA.h / 2;
  const ps = corners(players.length, 88).map((p) => ({ x: p.x, y: p.y, a: Math.atan2(cy - p.y, cx - p.x), cd: 0, boost: 0, dist: 0 }));
  return {
    seed: Math.floor(ctx.rand() * 1e9),
    t: 0,
    time: DUR,
    ps,
    marks: [],
    orbs: [
      { x: cx - 210, y: cy, ph: 0 },
      { x: cx + 210, y: cy, ph: 2 },
    ],
    scores: players.map(() => 0),
    mid: 0,
    next: 0,
    done: false,
    winner: -1,
    $grid: new Int8Array(GW * GH),
    $sent: 0,
  };
}

function paint(s: S, x: number, y: number, c: number, r: number, seed: number) {
  const grid = s.$grid;
  if (!grid) return;
  const gx0 = clamp(Math.floor(((x - r - ARENA.x) / ARENA.w) * GW), 0, GW - 1);
  const gx1 = clamp(Math.floor(((x + r - ARENA.x) / ARENA.w) * GW), 0, GW - 1);
  const gy0 = clamp(Math.floor(((y - r - ARENA.y) / ARENA.h) * GH), 0, GH - 1);
  const gy1 = clamp(Math.floor(((y + r - ARENA.y) / ARENA.h) * GH), 0, GH - 1);
  let changed = 0;
  for (let gy = gy0; gy <= gy1; gy++)
    for (let gx = gx0; gx <= gx1; gx++) {
      const px = ARENA.x + ((gx + 0.5) / GW) * ARENA.w;
      const py = ARENA.y + ((gy + 0.5) / GH) * ARENA.h;
      if ((px - x) ** 2 + (py - y) ** 2 > r * r) continue;
      const idx = gy * GW + gx;
      const old = grid[idx] - 1;
      if (old === c) continue;
      if (old >= 0) s.scores[old] = Math.max(0, s.scores[old] - 1);
      grid[idx] = c + 1;
      s.scores[c]++;
      changed++;
    }
  if (changed > 0) s.marks.push({ id: ++s.mid, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, c, r, seed });
}

function step(s: S, inputs: PlayerInput[], dt: number, ctx: SimCtx) {
  s.t += dt;
  s.time = Math.max(0, s.time - dt);
  s.ps.forEach((p, i) => {
    const inp = inputs[i] ?? NOIN;
    p.cd -= dt;
    p.boost = Math.max(0, p.boost - dt * 1.9);
    const turn = (inp.b ? 1 : 0) - (inp.down ? 1 : 0);
    p.a += turn * ROT * dt;
    if (p.a > Math.PI) p.a -= TAU;
    if (p.a < -Math.PI) p.a += TAU;
    if ((inp.tap || inp.bTap) && p.cd <= 0) {
      p.boost = 1;
      p.cd = 0.75;
      ctx.emit("boost", p.x, p.y, i, p.a);
    }
    const sp = SPEED + p.boost * 74;
    const ox = p.x;
    const oy = p.y;
    p.x += Math.cos(p.a) * sp * dt;
    p.y += Math.sin(p.a) * sp * dt;
    if (p.x < ARENA.x + PR || p.x > ARENA.x + ARENA.w - PR) {
      p.x = clamp(p.x, ARENA.x + PR, ARENA.x + ARENA.w - PR);
      p.a = Math.PI - p.a;
      ctx.emit("bounce", p.x, p.y, i, 0);
    }
    if (p.y < ARENA.y + PR || p.y > ARENA.y + ARENA.h - PR) {
      p.y = clamp(p.y, ARENA.y + PR, ARENA.y + ARENA.h - PR);
      p.a = -p.a;
      ctx.emit("bounce", p.x, p.y, i, 0);
    }
    for (const b of BUMP) {
      const dx = p.x - b.x;
      const dy = p.y - b.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.01 && d < PR + b.r) {
        const nx = dx / d;
        const ny = dy / d;
        p.x = b.x + nx * (PR + b.r);
        p.y = b.y + ny * (PR + b.r);
        p.a = Math.atan2(ny, nx) + (Math.random() - 0.5) * 0.35;
        ctx.emit("bounce", p.x, p.y, i, 1);
      }
    }
    p.dist += Math.hypot(p.x - ox, p.y - oy);
    if (p.dist >= 13) {
      p.dist %= 13;
      paint(s, p.x - Math.cos(p.a) * 7, p.y - Math.sin(p.a) * 7, i, 25 + p.boost * 7, Math.floor(Math.random() * 1e6));
    }
  });
  for (let i = 0; i < s.ps.length; i++)
    for (let j = i + 1; j < s.ps.length; j++) {
      const a = s.ps[i];
      const b = s.ps[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.01 && d < PR * 2) {
        const nx = dx / d;
        const ny = dy / d;
        const o = (PR * 2 - d) / 2;
        a.x -= nx * o;
        a.y -= ny * o;
        b.x += nx * o;
        b.y += ny * o;
        a.a += (Math.random() - 0.5) * 0.15;
        b.a += (Math.random() - 0.5) * 0.15;
      }
    }
  s.orbs.forEach((o, oi) => {
    o.ph += dt * 2;
    s.ps.forEach((p, i) => {
      if (Math.hypot(p.x - o.x, p.y - o.y) < 34) {
        paint(s, o.x, o.y, i, 105, Math.floor(Math.random() * 1e6));
        ctx.emit("bomb", o.x, o.y, i, 0);
        const ang = Math.random() * TAU;
        const r = 150 + Math.random() * 210;
        o.x = clamp(ARENA.x + ARENA.w / 2 + Math.cos(ang) * r, ARENA.x + 100, ARENA.x + ARENA.w - 100);
        o.y = clamp(ARENA.y + ARENA.h / 2 + Math.sin(ang) * r * 0.65, ARENA.y + 100, ARENA.y + ARENA.h - 100);
        o.ph = oi * 2;
      }
    });
  });
  if (!s.done && s.time <= 0) {
    const mx = Math.max(...s.scores);
    const ws = s.scores.map((v, i) => (v === mx ? i : -1)).filter((i) => i >= 0);
    s.done = true;
    s.winner = ws.length === 1 ? ws[0] : -1;
  }
}

function snapshot(s: S, full: boolean) {
  const b = full ? 0 : s.$sent ?? 0;
  const mk: MarkSnap = { b, d: s.marks.slice(b) };
  if (!full) s.$sent = s.marks.length;
  return { seed: s.seed, t: s.t, time: s.time, ps: s.ps, orbs: s.orbs, scores: s.scores, mid: s.mid, next: s.next, done: s.done, winner: s.winner, mk };
}

function applySnapshot(prev: { marks?: Mark[] } | null, snap: { mk: MarkSnap } & Record<string, unknown>) {
  const marks = prev?.marks ? prev.marks : [];
  let needFull = false;
  if (snap.mk.b <= marks.length) {
    for (let i = Math.max(0, marks.length - snap.mk.b); i < snap.mk.d.length; i++) marks.push(snap.mk.d[i]);
  } else needFull = true;
  const out: Record<string, unknown> = { ...snap, marks, needFull };
  delete out.mk;
  return out;
}

function drawBg(g: CanvasRenderingContext2D, seed: number) {
  const R = seeded(seed + 4);
  g.fillStyle = "#090b18";
  g.fillRect(0, 0, W, H);
  const { x, y, w, h } = ARENA;
  const fg = g.createRadialGradient(x + w / 2, y + h / 2, 30, x + w / 2, y + h / 2, w * 0.65);
  fg.addColorStop(0, "#3d4259");
  fg.addColorStop(1, "#1f2334");
  g.fillStyle = fg;
  g.fillRect(x, y, w, h);
  for (let gx = x; gx < x + w; gx += 56)
    for (let gy = y; gy < y + h; gy += 56) {
      g.fillStyle = ((gx + gy) / 56) % 2 ? "rgba(255,255,255,0.025)" : "rgba(0,0,0,0.04)";
      g.fillRect(gx, gy, 56, 56);
      g.strokeStyle = "rgba(255,255,255,0.045)";
      g.lineWidth = 1;
      g.strokeRect(gx, gy, 56, 56);
      if (R() < 0.1) {
        g.fillStyle = "rgba(255,255,255,0.04)";
        g.beginPath();
        g.arc(gx + R() * 56, gy + R() * 56, 3 + R() * 8, 0, TAU);
        g.fill();
      }
    }
  // Drain and court markings
  g.strokeStyle = "rgba(255,255,255,0.12)";
  g.lineWidth = 4;
  g.setLineDash([18, 15]);
  g.beginPath();
  g.arc(x + w / 2, y + h / 2, 170, 0, TAU);
  g.stroke();
  g.setLineDash([]);
  g.fillStyle = "#161a28";
  g.beginPath();
  g.arc(x + 82, y + h - 72, 28, 0, TAU);
  g.fill();
  g.strokeStyle = "#51586e";
  g.lineWidth = 5;
  g.stroke();
  g.lineWidth = 2;
  for (let i = 0; i < 5; i++) {
    g.beginPath();
    g.moveTo(x + 65 + i * 8, y + h - 88);
    g.lineTo(x + 65 + i * 8, y + h - 56);
    g.stroke();
  }
  for (const b of BUMP) {
    g.fillStyle = "rgba(0,0,0,0.35)";
    g.beginPath();
    g.ellipse(b.x + 6, b.y + 9, b.r * 1.05, b.r * 0.82, 0, 0, TAU);
    g.fill();
  }
  g.strokeStyle = "#080a12";
  g.lineWidth = 10;
  g.strokeRect(x - 5, y - 5, w + 10, h + 10);
  const ed = g.createLinearGradient(x, y, x + w, y + h);
  ed.addColorStop(0, "#ff3d7f");
  ed.addColorStop(0.33, "#ffc21a");
  ed.addColorStop(0.66, "#22d36b");
  ed.addColorStop(1, "#2f8bff");
  g.strokeStyle = ed;
  g.lineWidth = 4;
  g.strokeRect(x, y, w, h);
}

function drawMark(g: CanvasRenderingContext2D, m: Mark, color: string) {
  const R = seeded(m.seed);
  g.save();
  g.translate(m.x, m.y);
  g.fillStyle = rgba(color, 0.78);
  g.beginPath();
  const n = 18;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const spike = R() < 0.2 ? 1.35 + R() * 0.45 : 0.76 + R() * 0.3;
    const rr = m.r * spike;
    if (i === 0) g.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    else g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  g.closePath();
  g.fill();
  g.fillStyle = rgba(shade(color, 0.45), 0.32);
  g.beginPath();
  g.ellipse(-m.r * 0.2, -m.r * 0.25, m.r * 0.38, m.r * 0.22, -0.35, 0, TAU);
  g.fill();
  for (let i = 0; i < 4; i++) {
    const a = R() * TAU;
    const d = m.r * (1.1 + R() * 0.65);
    const rr = m.r * (0.08 + R() * 0.15);
    g.fillStyle = rgba(color, 0.7);
    g.beginPath();
    g.arc(Math.cos(a) * d, Math.sin(a) * d, rr, 0, TAU);
    g.fill();
  }
  g.restore();
}

function drawBumper(g: CanvasRenderingContext2D, b: { x: number; y: number; r: number }, time: number) {
  g.save();
  g.translate(b.x, b.y);
  const pulse = 1 + Math.sin(time * 4 + b.x) * 0.025;
  g.scale(pulse, pulse);
  const bg = g.createRadialGradient(-b.r * 0.35, -b.r * 0.35, 2, 0, 0, b.r);
  bg.addColorStop(0, "#e2e8f0");
  bg.addColorStop(0.55, "#64748b");
  bg.addColorStop(1, "#1e293b");
  g.fillStyle = bg;
  g.beginPath();
  g.arc(0, 0, b.r, 0, TAU);
  g.fill();
  g.strokeStyle = "#0f172a";
  g.lineWidth = 3;
  g.stroke();
  g.strokeStyle = "rgba(255,255,255,0.45)";
  g.lineWidth = 2;
  g.beginPath();
  g.arc(0, 0, b.r - 6, Math.PI, TAU * 2);
  g.stroke();
  g.fillStyle = "#1e293b";
  g.beginPath();
  g.arc(0, 0, b.r * 0.28, 0, TAU);
  g.fill();
  g.restore();
}

function drawPainter(g: CanvasRenderingContext2D, p: Painter, color: string, time: number) {
  if (p.boost > 0) {
    g.save();
    g.translate(p.x, p.y);
    g.rotate(p.a);
    const len = 22 + p.boost * 18;
    const tg = g.createLinearGradient(-18, 0, -18 - len, 0);
    tg.addColorStop(0, rgba(color, 0.75));
    tg.addColorStop(1, rgba(color, 0));
    g.fillStyle = tg;
    g.beginPath();
    g.moveTo(-15, -11);
    g.lineTo(-18 - len, 0);
    g.lineTo(-15, 11);
    g.closePath();
    g.fill();
    g.restore();
  }
  drawArenaStick(g, p.x, p.y, color, p.a, p.boost > 0 ? 160 : 110, time, {
    scale: 0.5,
    hat: "band",
    hatColor: color,
  });
  // paint roller in front of the stickman
  g.save();
  g.translate(p.x, p.y);
  g.rotate(p.a);
  g.strokeStyle = "#d1d5db";
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(10, -18);
  g.lineTo(26, -18);
  g.lineTo(26, -8);
  g.stroke();
  rrPath(g, 16, -10, 22, 9, 4);
  g.fillStyle = color;
  g.fill();
  g.strokeStyle = shade(color, -0.5);
  g.lineWidth = 1.5;
  g.stroke();
  g.restore();
}

function render(rc: RenderCtx, s: S) {
  const { ctx } = rc;
  ctx.drawImage(layer(rc, "pt-bg", (g) => drawBg(g, s.seed)), 0, 0, W, H);
  const pl = paintLayer(rc, "pt-paint");
  if (pl.fresh || rc.cache.ptDrawn === undefined) rc.cache.ptDrawn = 0;
  let drawn = rc.cache.ptDrawn as number;
  for (; drawn < s.marks.length; drawn++) {
    const m = s.marks[drawn];
    drawMark(pl.g, m, rc.players[m.c]?.color ?? "#fff");
  }
  rc.cache.ptDrawn = drawn;
  ctx.drawImage(pl.c, 0, 0, W, H);
  for (const b of BUMP) drawBumper(ctx, b, rc.time);
  for (const o of s.orbs) {
    const bob = Math.sin(o.ph) * 5;
    ctx.globalCompositeOperation = "lighter";
    ctx.drawImage(glowSprite("#ffffff"), o.x - 32, o.y + bob - 32, 64, 64);
    ctx.globalCompositeOperation = "source-over";
    const bg = ctx.createRadialGradient(o.x - 6, o.y + bob - 7, 2, o.x, o.y + bob, 17);
    bg.addColorStop(0, "#fff");
    bg.addColorStop(0.42, "#facc15");
    bg.addColorStop(1, "#a21caf");
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(o.x, o.y + bob, 16, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2;
    ctx.stroke();
    txt(ctx, "✦", o.x, o.y + bob + 1, { size: 18, weight: 900, color: "#fff" });
  }
  const order = s.ps.map((p, i) => ({ p, i })).sort((a, b) => a.p.y - b.p.y);
  for (const { p, i } of order) {
    drawPainter(ctx, p, rc.players[i]?.color ?? "#fff", rc.time);
    if (rc.phase === "countdown" || (rc.phase === "play" && s.t < 3))
      txt(ctx, rc.players[i]?.name ?? "", p.x, p.y - 37, { size: 15, weight: 800, color: rc.players[i]?.color ?? "#fff", stroke: "rgba(0,0,0,0.75)", sw: 4 });
  }
}

function hud(rc: RenderCtx, s: S) {
  const { ctx } = rc;
  const totalCells = Math.max(1, s.scores.reduce((a, b) => a + b, 0));
  const n = s.ps.length;
  const cw = 150;
  const total = n * cw;
  s.scores.forEach((score, i) => {
    const x = W / 2 + total / 2 - (i + 1) * cw;
    const y = 652;
    const col = rc.players[i]?.color ?? "#fff";
    rrPath(ctx, x, y, cw - 8, 39, 19);
    ctx.fillStyle = "rgba(6,7,16,0.75)";
    ctx.fill();
    ctx.strokeStyle = rgba(col, 0.75);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x + cw - 24, y + 20, 8, 0, TAU);
    ctx.fillStyle = col;
    ctx.fill();
    txt(ctx, rc.players[i]?.name ?? "", x + cw - 38, y + 20, { size: 13, weight: 800, align: "right", color: "#fff", maxW: 64 });
    txt(ctx, `${fa(Math.round((score / totalCells) * 100))}٪`, x + 24, y + 20, { size: 16, weight: 900, color: col });
  });
  rrPath(ctx, W / 2 - 90, 88, 180, 38, 19);
  ctx.fillStyle = "rgba(6,7,16,0.75)";
  ctx.fill();
  txt(ctx, `${fa(Math.ceil(s.time))} ثانیه`, W / 2, 108, { size: 20, weight: 900, color: s.time < 10 ? "#fb7185" : "#fff" });
}

function onFx(rc: RenderCtx, f: FxEvent) {
  const P = rc.particles;
  const col = f.c >= 0 ? rc.players[f.c]?.color ?? "#fff" : "#fff";
  switch (f.k) {
    case "boost":
      P.burst(f.x, f.y, { k: PK.DOT, n: 10, color: [col, shade(col, 0.55)], angle: f.v + Math.PI, spread: 0.9, speed: [40, 150], life: [0.25, 0.55], size: [2, 5], drag: 3 });
      sfx.play("dash");
      break;
    case "bounce":
      P.burst(f.x, f.y, { k: PK.STAR, n: 5, color: [col, "#fff"], speed: [50, 160], life: [0.2, 0.4], size: [3, 6], add: true, drag: 4, vr: 8 });
      sfx.play("bonk");
      break;
    case "bomb":
      P.burst(f.x, f.y, { k: PK.DOT, n: 55, color: [col, shade(col, 0.55), "#fff"], speed: [60, 380], life: [0.45, 1], size: [3, 8], drag: 2.3 });
      P.burst(f.x, f.y, { k: PK.GLOW, n: 1, color: col, speed: [0, 0], life: [0.55, 0.55], size: [190, 190], add: true, end: 0.3 });
      P.ring(f.x, f.y, "#fff", 140, 0.5, 7);
      P.text(f.x, f.y - 60, "بمب رنگ!", col, 30);
      sfx.play("gem");
      rc.shake(8);
      break;
  }
}

function icon(ctx: CanvasRenderingContext2D, s: number, t: number) {
  ctx.save();
  ctx.translate(s / 2, s / 2);
  ctx.scale(s / 110, s / 110);
  ctx.fillStyle = "#252a3b";
  rrPath(ctx, -55, -55, 110, 110, 25);
  ctx.fill();
  const marks: Mark[] = [
    { id: 1, x: -22, y: 18, c: 0, r: 28, seed: 12 },
    { id: 2, x: 24, y: -8, c: 1, r: 32, seed: 45 },
    { id: 3, x: 30, y: 32, c: 2, r: 20, seed: 72 },
  ];
  const cols = ["#ff3d5a", "#2f8bff", "#22d36b"];
  marks.forEach((m) => drawMark(ctx, m, cols[m.c]));
  ctx.save();
  ctx.scale(0.82, 0.82);
  drawPainter(ctx, { x: -3, y: 4, a: -0.5 + Math.sin(t * 2) * 0.12, cd: 0, boost: 1, dist: 0 }, "#ffc21a", t);
  ctx.restore();
  ctx.restore();
}

const paintGame: GameDef = {
  id: "paint",
  name: "نبرد رنگ‌ها",
  tagline: "زمین را به رنگ خودت درآور؛ بیشترین قلمرو برنده است!",
  howTo: ["ماشین رنگ‌پاش خودش همیشه به جلو حرکت می‌کند", "دکمه ۱: فرمان چپ • دکمه ۲: فرمان راست", "گوی رنگین را بردار تا یک بمب رنگ بزرگ منفجر شود"],
  accent: "#f472b6",
  init,
  step,
  result: (s: S) => (s.done ? { winner: s.winner } : null),
  snapshot,
  applySnapshot,
  render,
  hud,
  onFx,
  pos: (s: S, i: number) => (s.ps[i] ? { x: s.ps[i].x, y: s.ps[i].y - 38 } : null),
  icon,
};

export default paintGame;
