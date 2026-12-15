import type { GameDef, PlayerInfo, PlayerInput, RenderCtx, SimCtx, FxEvent } from "../types";
import { W, H, TAU, clamp, shade, rgba, seeded, fa } from "../util";
import { layer, txt, rrPath, drawArenaStick, poseSad, poseJump } from "../draw";
import { PK, sfx, glowSprite } from "../fx";

interface Tile { id: number; x: number; y: number; tm: number; gone: boolean; ph: number }
interface HFPlayer { x: number; y: number; a: number; alive: boolean; fall: number; boost: number; cd: number; last: number }
interface S { seed: number; t: number; tiles: Tile[]; ps: HFPlayer[]; meteor: number; done: boolean; winner: number }

const R = 55;
const SPEED = 102;
const ROT = 3.35;
const NOIN: PlayerInput = { down: false, tap: false, b: false, bTap: false };

function buildTiles(seed: number): Tile[] {
  const rnd = seeded(seed + 7);
  const tiles: Tile[] = [];
  let id = 0;
  for (let row = 0; row < 7; row++)
    for (let col = 0; col < 11; col++) {
      const x = 140 + col * 100 + (row % 2) * 50;
      const y = 140 + row * 82;
      if (x > 1180) continue;
      tiles.push({ id: ++id, x, y, tm: 0, gone: false, ph: rnd() * TAU });
    }
  return tiles;
}

function nearestTile(tiles: Tile[], x: number, y: number, includeGone = false) {
  let best: Tile | null = null;
  let bd = Infinity;
  for (const t of tiles) {
    if (t.gone && !includeGone) continue;
    const d = (t.x - x) ** 2 + (t.y - y) ** 2;
    if (d < bd) {
      bd = d;
      best = t;
    }
  }
  return { tile: best, d: Math.sqrt(bd) };
}

function init(players: PlayerInfo[], ctx: SimCtx): S {
  const seed = Math.floor(ctx.rand() * 1e9);
  const tiles = buildTiles(seed);
  const targets = [
    { x: 210, y: 190 },
    { x: 1070, y: 580 },
    { x: 1070, y: 190 },
    { x: 210, y: 580 },
  ];
  const cx = W / 2;
  const cy = 390;
  const ps = players.map((_, i) => {
    const q = nearestTile(tiles, targets[i].x, targets[i].y).tile!;
    return { x: q.x, y: q.y, a: Math.atan2(cy - q.y, cx - q.x), alive: true, fall: 0, boost: 0, cd: 0, last: q.id };
  });
  return { seed, t: 0, tiles, ps, meteor: 6.5, done: false, winner: -1 };
}

function step(s: S, inputs: PlayerInput[], dt: number, ctx: SimCtx) {
  s.t += dt;
  s.meteor -= dt;
  s.tiles.forEach((t) => {
    if (t.tm > 0 && !t.gone) {
      t.tm += dt;
      if (t.tm >= 3.8) {
        t.gone = true;
        ctx.emit("tile", t.x, t.y, -1, t.id);
      }
    }
  });
  if (s.meteor <= 0) {
    s.meteor = Math.max(2.1, 5.8 - s.t * 0.045);
    const candidates = s.tiles.filter((t) => !t.gone && t.tm <= 0 && s.ps.every((p) => !p.alive || Math.hypot(p.x - t.x, p.y - t.y) > 80));
    if (candidates.length) {
      const t = candidates[Math.floor(Math.random() * candidates.length)];
      t.tm = 0.55;
      ctx.emit("meteor", t.x, t.y, -1, t.id);
    }
  }
  s.ps.forEach((p, i) => {
    if (!p.alive) {
      p.fall = Math.min(1, p.fall + dt * 1.6);
      return;
    }
    const inp = inputs[i] ?? NOIN;
    p.boost = Math.max(0, p.boost - dt * 2.2);
    p.cd -= dt;
    const turn = (inp.b ? 1 : 0) - (inp.down ? 1 : 0);
    p.a += turn * ROT * dt;
    if (p.a > Math.PI) p.a -= TAU;
    if (p.a < -Math.PI) p.a += TAU;
    if ((inp.tap || inp.bTap) && p.cd <= 0) {
      p.boost = 1;
      p.cd = 0.8;
      ctx.emit("boost", p.x, p.y, i, p.a);
    }
    const sp = SPEED + p.boost * 62;
    p.x += Math.cos(p.a) * sp * dt;
    p.y += Math.sin(p.a) * sp * dt;
    const ground = nearestTile(s.tiles, p.x, p.y, true);
    if (!ground.tile || ground.d > R * 1.18) {
      // The outside rim rebounds players; only broken hexes are lethal.
      p.x -= Math.cos(p.a) * sp * dt * 1.8;
      p.y -= Math.sin(p.a) * sp * dt * 1.8;
      p.a = Math.atan2(390 - p.y, W / 2 - p.x) + (Math.random() - 0.5) * 0.18;
      return;
    }
    if (ground.tile.gone) {
      p.alive = false;
      p.fall = 0;
      ctx.emit("fall", p.x, p.y, i, 0);
      return;
    }
    p.last = ground.tile.id;
    if (ground.tile.tm <= 0) ground.tile.tm = 0.01;
  });
  for (let i = 0; i < s.ps.length; i++)
    for (let j = i + 1; j < s.ps.length; j++) {
      const a = s.ps[i];
      const b = s.ps[j];
      if (!a.alive || !b.alive) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.01 && d < 36) {
        const nx = dx / d;
        const ny = dy / d;
        const o = (36 - d) / 2;
        a.x -= nx * o;
        a.y -= ny * o;
        b.x += nx * o;
        b.y += ny * o;
        a.a -= 0.04;
        b.a += 0.04;
      }
    }
  if (!s.done) {
    const alive = s.ps.filter((p) => p.alive);
    if (alive.length <= 1) {
      s.done = true;
      s.winner = alive.length === 1 ? s.ps.indexOf(alive[0]) : -1;
    } else if (s.t > 100) {
      s.done = true;
      s.winner = -1;
    }
  }
}

function hexPath(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = -Math.PI / 2 + (i / 6) * TAU;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.closePath();
}

function drawVoid(g: CanvasRenderingContext2D, seed: number) {
  const rnd = seeded(seed + 2);
  const bg = g.createRadialGradient(W / 2, H / 2, 80, W / 2, H / 2, 850);
  bg.addColorStop(0, "#171044");
  bg.addColorStop(0.52, "#090625");
  bg.addColorStop(1, "#02020a");
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  const neb = [
    [240, 220, 310, "#7c3aed"],
    [1010, 510, 280, "#0e7490"],
    [720, 120, 240, "#be185d"],
  ] as const;
  for (const [x, y, r, c] of neb) {
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, rgba(c, 0.28));
    gr.addColorStop(1, rgba(c, 0));
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 330; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    const r = rnd() < 0.92 ? 0.4 + rnd() : 1.5 + rnd() * 1.5;
    g.fillStyle = `rgba(220,230,255,${0.15 + rnd() * 0.75})`;
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
  }
  // deep vortex
  g.save();
  g.translate(W / 2, H / 2 + 20);
  for (let i = 0; i < 9; i++) {
    g.rotate(0.52);
    g.strokeStyle = `rgba(100,80,255,${0.04 + i * 0.008})`;
    g.lineWidth = 13 - i;
    g.beginPath();
    g.ellipse(0, 0, 150 + i * 42, 38 + i * 17, 0, 0, TAU);
    g.stroke();
  }
  g.restore();
}

function drawTile(g: CanvasRenderingContext2D, t: Tile, time: number) {
  if (t.gone) return;
  const danger = clamp(t.tm / 3.8, 0, 1);
  const shake = danger > 0.6 ? Math.sin(time * 50 + t.ph) * danger * 2.5 : 0;
  const y = t.y + shake;
  g.fillStyle = "rgba(0,0,0,0.42)";
  hexPath(g, t.x + 7, y + 14, R - 2);
  g.fill();
  // thick floating side
  const side = g.createLinearGradient(0, y, 0, y + 18);
  side.addColorStop(0, danger > 0.55 ? "#8b2635" : "#34315e");
  side.addColorStop(1, "#15132d");
  g.fillStyle = side;
  hexPath(g, t.x, y + 10, R - 1);
  g.fill();
  const top = g.createRadialGradient(t.x - 18, y - 18, 3, t.x, y, R);
  top.addColorStop(0, danger > 0.55 ? "#fda4af" : "#a5b4fc");
  top.addColorStop(0.55, danger > 0.55 ? "#e24a59" : "#6564a8");
  top.addColorStop(1, danger > 0.55 ? "#7f1d2d" : "#343267");
  g.fillStyle = top;
  hexPath(g, t.x, y, R - 3);
  g.fill();
  g.strokeStyle = danger > 0.55 ? "#fecdd3" : "rgba(224,231,255,0.55)";
  g.lineWidth = 2.5;
  g.stroke();
  // bevel
  g.strokeStyle = "rgba(255,255,255,0.17)";
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(t.x - R * 0.82, y - R * 0.48);
  g.lineTo(t.x, y - R + 4);
  g.lineTo(t.x + R * 0.82, y - R * 0.48);
  g.stroke();
  if (danger > 0.06) {
    g.strokeStyle = danger > 0.65 ? "#fff1f2" : "rgba(25,20,50,0.7)";
    g.lineWidth = 2 + danger * 2;
    const k = Math.floor(danger * 6) + 1;
    for (let i = 0; i < k; i++) {
      const a = seeded(t.id * 91 + i)() * TAU;
      const l = R * (0.18 + seeded(t.id * 71 + i)() * 0.48) * danger;
      g.beginPath();
      g.moveTo(t.x, y);
      g.lineTo(t.x + Math.cos(a) * l, y + Math.sin(a) * l);
      g.lineTo(t.x + Math.cos(a + 0.4) * l * 1.25, y + Math.sin(a + 0.4) * l * 1.25);
      g.stroke();
    }
    const glow = g.createRadialGradient(t.x, y, 0, t.x, y, R);
    glow.addColorStop(0, `rgba(255,70,90,${danger * 0.25})`);
    glow.addColorStop(1, "rgba(255,70,90,0)");
    g.fillStyle = glow;
    hexPath(g, t.x, y, R - 5);
    g.fill();
  }
}

function drawPlayer(g: CanvasRenderingContext2D, p: HFPlayer, color: string, time: number) {
  const sc = 1 - p.fall * 0.88;
  if (sc <= 0.05) return;
  if (p.boost > 0) {
    g.save();
    g.translate(p.x, p.y);
    g.rotate(p.a);
    const len = 18 + p.boost * 18;
    const tg = g.createLinearGradient(-18, 0, -18 - len, 0);
    tg.addColorStop(0, rgba(color, 0.75));
    tg.addColorStop(1, rgba(color, 0));
    g.fillStyle = tg;
    g.beginPath();
    g.moveTo(-17, -10);
    g.lineTo(-18 - len, 0);
    g.lineTo(-17, 10);
    g.closePath();
    g.fill();
    g.restore();
  }
  drawArenaStick(g, p.x, p.y + p.fall * 65, color, p.a, p.boost > 0 ? 180 : 90, time, {
    scale: 0.5 * sc,
    hat: "band",
    hatColor: "#ffffff",
    pose: p.fall > 0.15 ? poseSad(time) : p.boost > 0.3 ? poseJump(true) : undefined,
    eyes: p.fall > 0.2 ? "x" : "open",
    alpha: 1 - p.fall * 0.6,
  });
  if (p.fall > 0) {
    g.strokeStyle = rgba(color, 0.35);
    g.lineWidth = 2;
    g.beginPath();
    g.arc(p.x, p.y, 24 + p.fall * 45 + Math.sin(time * 8) * 3, 0, TAU);
    g.stroke();
  }
}

function render(rc: RenderCtx, s: S) {
  const { ctx } = rc;
  ctx.drawImage(layer(rc, "hf-void", (g) => drawVoid(g, s.seed)), 0, 0, W, H);
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.rotate(rc.time * 0.035);
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 10; i++) {
    ctx.rotate(TAU / 10);
    const g = ctx.createLinearGradient(0, 0, 750, 0);
    g.addColorStop(0, "rgba(120,90,255,0.06)");
    g.addColorStop(1, "rgba(120,90,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(780, -35);
    ctx.lineTo(780, 35);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  const tiles = [...s.tiles].sort((a, b) => a.y - b.y);
  for (const t of tiles) drawTile(ctx, t, rc.time);
  const order = s.ps.map((p, i) => ({ p, i })).sort((a, b) => a.p.y - b.p.y);
  for (const { p, i } of order) {
    drawPlayer(ctx, p, rc.players[i]?.color ?? "#fff", rc.time);
    if (p.alive && (rc.phase === "countdown" || (rc.phase === "play" && s.t < 3)))
      txt(ctx, rc.players[i]?.name ?? "", p.x, p.y - 38, { size: 15, weight: 800, color: rc.players[i]?.color ?? "#fff", stroke: "rgba(0,0,0,0.8)", sw: 4 });
  }
  if (Math.random() < rc.dt * 10)
    rc.particles.add({ k: PK.GLOW, x: Math.random() * W, y: H + 10, vy: -30 - Math.random() * 50, vx: (Math.random() - 0.5) * 20, life: 3, s0: 4 + Math.random() * 5, s1: 1, color: "#8b5cf6", add: true, drag: 0.2 });
}

function hud(rc: RenderCtx, s: S) {
  const { ctx } = rc;
  const left = s.tiles.filter((t) => !t.gone).length;
  rrPath(ctx, W / 2 - 115, 88, 230, 40, 20);
  ctx.fillStyle = "rgba(4,3,18,0.72)";
  ctx.fill();
  ctx.strokeStyle = "rgba(167,139,250,0.55)";
  ctx.lineWidth = 2;
  ctx.stroke();
  txt(ctx, `${fa(left)} صفحه باقی مانده`, W / 2, 109, { size: 19, weight: 900, color: "#ddd6fe" });
  const alive = s.ps.filter((p) => p.alive).length;
  txt(ctx, `${fa(alive)} بازیکن زنده`, W / 2, 151, { size: 16, weight: 800, color: "#c4b5fd", stroke: "rgba(0,0,0,0.7)", sw: 4 });
}

function onFx(rc: RenderCtx, f: FxEvent) {
  const P = rc.particles;
  const col = f.c >= 0 ? rc.players[f.c]?.color ?? "#fff" : "#a78bfa";
  switch (f.k) {
    case "boost":
      P.burst(f.x, f.y, { k: PK.SPARK, n: 7, color: [col, "#ddd6fe"], angle: f.v + Math.PI, spread: 0.7, speed: [50, 170], life: [0.2, 0.45], size: [1.5, 3], add: true, drag: 3 });
      sfx.play("dash");
      break;
    case "meteor":
      P.burst(f.x, f.y, { k: PK.GLOW, n: 1, color: "#fb7185", speed: [0, 0], life: [0.5, 0.5], size: [100, 100], add: true, end: 0.3 });
      P.ring(f.x, f.y, "#fb7185", 80, 0.5, 5);
      P.text(f.x, f.y - 55, "خطر!", "#fda4af", 24);
      sfx.play("early");
      break;
    case "tile":
      P.burst(f.x, f.y, { k: PK.DEBRIS, n: 20, color: ["#6564a8", "#343267", "#e24a59"], speed: [30, 190], life: [0.7, 1.5], size: [4, 10], g: 150, drag: 1.3, vr: 10, end: 0.5 });
      P.burst(f.x, f.y, { k: PK.GLOW, n: 1, color: "#a78bfa", speed: [0, 0], life: [0.4, 0.4], size: [100, 100], add: true, end: 0.2 });
      sfx.play("crash");
      rc.shake(4);
      break;
    case "fall":
      P.burst(f.x, f.y, { k: PK.STAR, n: 22, color: [col, "#ddd6fe", "#fff"], speed: [70, 300], life: [0.4, 0.9], size: [4, 9], add: true, drag: 2.3, vr: 8 });
      P.ring(f.x, f.y, col, 120, 0.5, 6);
      P.text(f.x, f.y - 40, "سقوط!", col, 30);
      sfx.play("fall");
      rc.shake(10);
      break;
  }
}

function icon(ctx: CanvasRenderingContext2D, s: number, t: number) {
  ctx.save();
  ctx.translate(s / 2, s / 2);
  ctx.scale(s / 110, s / 110);
  const bg = ctx.createRadialGradient(0, 0, 2, 0, 0, 54);
  bg.addColorStop(0, "#171044");
  bg.addColorStop(1, "#03020d");
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.arc(0, 0, 54, 0, TAU);
  ctx.fill();
  const tile: Tile = { id: 1, x: 0, y: 18, tm: 0.55 + Math.sin(t * 3) * 0.25, gone: false, ph: 0 };
  drawTile(ctx, tile, t);
  ctx.save();
  ctx.scale(0.85, 0.85);
  drawPlayer(ctx, { x: 0, y: -4, a: 0, alive: true, fall: 0, boost: 1, cd: 0, last: 1 }, "#22d36b", t);
  ctx.restore();
  ctx.restore();
}

const hexfall: GameDef = {
  id: "hexfall",
  name: "سکوهای فرو‌ریز",
  tagline: "هر صفحه‌ای که رویش می‌روی می‌شکند؛ آخرین بازیکن زنده بمان!",
  howTo: ["شخصیت خودش همیشه به جلو می‌دود", "دکمه ۱: فرمان چپ • دکمه ۲: فرمان راست", "روی یک سکو نمان؛ صفحه‌ها پس از لمس فرو می‌ریزند"],
  accent: "#8b5cf6",
  init,
  step,
  result: (s: S) => (s.done ? { winner: s.winner } : null),
  render,
  hud,
  onFx,
  pos: (s: S, i: number) => (s.ps[i] ? { x: s.ps[i].x, y: s.ps[i].y - 38 } : null),
  icon,
};

export default hexfall;
