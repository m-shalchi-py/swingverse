import type { GameDef, PlayerInfo, PlayerInput, RenderCtx, SimCtx, FxEvent } from "../types";
import { ARENA, W, H, TAU, clamp, shade, rgba, seeded, corners, fa } from "../util";
import { layer, paintLayer, rrPath, txt, drawArenaStick, poseHandsUp, poseSad } from "../draw";
import { PK, sfx, glowSprite } from "../fx";

interface Runner { x: number; y: number; a: number; vx: number; vy: number; hp: number; alive: boolean; inv: number; boost: number; cd: number; hit: number; tr: number }
interface Bumper { x: number; y: number; r: number; c: string }
interface S { seed: number; t: number; ps: Runner[]; holder: number; fuse: number; fuseMax: number; safe: number; blasts: number; bump: Bumper[]; done: boolean; winner: number }

const PR = 23;
const AUTO = 108;
const ROT = 3.35;
const NOIN: PlayerInput = { down: false, tap: false, b: false, bTap: false };
const BUMP_COL = ["#ff3d5a", "#2f8bff", "#22d36b", "#ffc21a", "#a855f7"];

function init(players: PlayerInfo[], ctx: SimCtx): S {
  const seed = Math.floor(ctx.rand() * 1e9);
  const R = seeded(seed + 3);
  const cx = ARENA.x + ARENA.w / 2;
  const cy = ARENA.y + ARENA.h / 2;
  const ps = corners(players.length, 105).map((p) => ({
    x: p.x,
    y: p.y,
    a: Math.atan2(cy - p.y, cx - p.x),
    vx: 0,
    vy: 0,
    hp: 3,
    alive: true,
    inv: 1.5,
    boost: 0,
    cd: 0,
    hit: 0,
    tr: 0,
  }));
  const bump: Bumper[] = [
    { x: cx, y: cy, r: 50, c: BUMP_COL[4] },
    { x: cx - 260, y: cy, r: 34, c: BUMP_COL[1] },
    { x: cx + 260, y: cy, r: 34, c: BUMP_COL[0] },
    { x: cx, y: cy - 190, r: 30, c: BUMP_COL[3] },
    { x: cx, y: cy + 190, r: 30, c: BUMP_COL[2] },
  ];
  // Slight seeded offsets make every arena feel different.
  for (let i = 1; i < bump.length; i++) {
    bump[i].x += (R() - 0.5) * 70;
    bump[i].y += (R() - 0.5) * 55;
  }
  const holder = Math.floor(ctx.rand() * players.length);
  return { seed, t: 0, ps, holder, fuse: 8, fuseMax: 8, safe: 1.2, blasts: 0, bump, done: false, winner: -1 };
}

function newFuse(s: S) {
  const max = Math.max(3.8, 7.5 - s.blasts * 0.55);
  s.fuseMax = max + Math.random() * 1.4;
  s.fuse = s.fuseMax;
}

function step(s: S, inputs: PlayerInput[], dt: number, ctx: SimCtx) {
  s.t += dt;
  s.safe -= dt;
  s.fuse -= dt;
  s.ps.forEach((p, i) => {
    if (!p.alive) return;
    const inp = inputs[i] ?? NOIN;
    p.inv -= dt;
    p.boost = Math.max(0, p.boost - dt * 2.4);
    p.cd -= dt;
    p.hit = Math.max(0, p.hit - dt * 3);
    const turn = (inp.b ? 1 : 0) - (inp.down ? 1 : 0);
    p.a += turn * ROT * dt;
    if (p.a > Math.PI) p.a -= TAU;
    if (p.a < -Math.PI) p.a += TAU;
    if ((inp.tap || inp.bTap) && p.cd <= 0) {
      p.boost = 1;
      p.cd = 0.72;
      p.vx += Math.cos(p.a) * 145;
      p.vy += Math.sin(p.a) * 145;
      ctx.emit("boost", p.x, p.y, i, p.a);
    }
    const target = AUTO + p.boost * 65 + (i === s.holder ? 18 : 0);
    p.vx += Math.cos(p.a) * target * dt * 3.2;
    p.vy += Math.sin(p.a) * target * dt * 3.2;
    const d = Math.exp(-2.8 * dt);
    p.vx *= d;
    p.vy *= d;
    const sp = Math.hypot(p.vx, p.vy);
    const max = target * 1.65;
    if (sp > max) {
      p.vx *= max / sp;
      p.vy *= max / sp;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.tr += sp * dt;
    if (p.x < ARENA.x + PR) {
      p.x = ARENA.x + PR;
      p.vx = Math.abs(p.vx) * 0.65;
      p.a = Math.atan2(p.vy, p.vx);
    }
    if (p.x > ARENA.x + ARENA.w - PR) {
      p.x = ARENA.x + ARENA.w - PR;
      p.vx = -Math.abs(p.vx) * 0.65;
      p.a = Math.atan2(p.vy, p.vx);
    }
    if (p.y < ARENA.y + PR) {
      p.y = ARENA.y + PR;
      p.vy = Math.abs(p.vy) * 0.65;
      p.a = Math.atan2(p.vy, p.vx);
    }
    if (p.y > ARENA.y + ARENA.h - PR) {
      p.y = ARENA.y + ARENA.h - PR;
      p.vy = -Math.abs(p.vy) * 0.65;
      p.a = Math.atan2(p.vy, p.vx);
    }
    for (const b of s.bump) {
      const dx = p.x - b.x;
      const dy = p.y - b.y;
      const dl = Math.hypot(dx, dy);
      if (dl > 0.01 && dl < PR + b.r) {
        const nx = dx / dl;
        const ny = dy / dl;
        p.x = b.x + nx * (PR + b.r);
        p.y = b.y + ny * (PR + b.r);
        const vn = p.vx * nx + p.vy * ny;
        if (vn < 0) {
          p.vx -= nx * vn * 1.8;
          p.vy -= ny * vn * 1.8;
          ctx.emit("bumper", p.x, p.y, i, Math.min(1, -vn / 200));
        }
      }
    }
  });
  for (let i = 0; i < s.ps.length; i++)
    for (let j = i + 1; j < s.ps.length; j++) {
      const a = s.ps[i];
      const b = s.ps[j];
      if (!a.alive || !b.alive) continue;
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
          a.vx += nx * rv * 0.8;
          a.vy += ny * rv * 0.8;
          b.vx -= nx * rv * 0.8;
          b.vy -= ny * rv * 0.8;
        }
        if (s.safe <= 0 && (i === s.holder || j === s.holder)) {
          const old = s.holder;
          s.holder = i === old ? j : i;
          s.safe = 0.82;
          s.ps[s.holder].hit = 1;
          ctx.emit("pass", (a.x + b.x) / 2, (a.y + b.y) / 2, s.holder, old);
        }
      }
    }
  if (!s.done && s.fuse <= 0) {
    const p = s.ps[s.holder];
    if (p?.alive) {
      p.hp--;
      p.hit = 1;
      p.inv = 1.5;
      p.vx = 0;
      p.vy = 0;
      ctx.emit(p.hp <= 0 ? "out" : "boom", p.x, p.y, s.holder, p.hp);
      if (p.hp <= 0) p.alive = false;
    }
    s.blasts++;
    const alive = s.ps.map((p, i) => (p.alive ? i : -1)).filter((i) => i >= 0);
    if (alive.length <= 1) {
      s.done = true;
      s.winner = alive.length === 1 ? alive[0] : -1;
    } else {
      const choices = alive.filter((i) => i !== s.holder);
      s.holder = choices[Math.floor(Math.random() * choices.length)] ?? alive[0];
      s.safe = 1.35;
      newFuse(s);
      ctx.emit("newbomb", s.ps[s.holder].x, s.ps[s.holder].y, s.holder, s.blasts);
    }
  }
  if (!s.done && s.t > 120) {
    const best = Math.max(...s.ps.map((p) => p.hp));
    const ws = s.ps.map((p, i) => (p.hp === best ? i : -1)).filter((i) => i >= 0);
    s.done = true;
    s.winner = ws.length === 1 ? ws[0] : -1;
  }
}

function drawBg(g: CanvasRenderingContext2D, seed: number, bump: Bumper[]) {
  const R = seeded(seed + 11);
  g.fillStyle = "#0c0820";
  g.fillRect(0, 0, W, H);
  const { x, y, w, h } = ARENA;
  const floor = g.createRadialGradient(x + w / 2, y + h / 2, 20, x + w / 2, y + h / 2, w * 0.65);
  floor.addColorStop(0, "#39296b");
  floor.addColorStop(1, "#171038");
  g.fillStyle = floor;
  g.fillRect(x, y, w, h);
  const ts = 64;
  for (let i = 0; i < w / ts; i++)
    for (let j = 0; j < h / ts; j++) {
      const tx = x + i * ts;
      const ty = y + j * ts;
      g.fillStyle = (i + j) % 2 ? "rgba(255,255,255,0.025)" : "rgba(0,0,0,0.035)";
      g.fillRect(tx, ty, ts, ts);
      g.strokeStyle = "rgba(155,135,255,0.07)";
      g.lineWidth = 1;
      g.strokeRect(tx, ty, ts, ts);
      if (R() < 0.18) {
        g.fillStyle = "rgba(255,220,130,0.08)";
        g.beginPath();
        g.arc(tx + R() * ts, ty + R() * ts, 3 + R() * 8, 0, TAU);
        g.fill();
      }
    }
  // corner party lights
  const cols = ["#ff3d5a", "#2f8bff", "#22d36b", "#ffc21a", "#a855f7"];
  for (let i = 0; i < 18; i++) {
    const xx = x + (i / 17) * w;
    const c = cols[i % cols.length];
    g.fillStyle = c;
    g.beginPath();
    g.arc(xx, y + 10, 5, 0, TAU);
    g.fill();
    const lg = g.createRadialGradient(xx, y + 10, 0, xx, y + 10, 40);
    lg.addColorStop(0, rgba(c, 0.25));
    lg.addColorStop(1, rgba(c, 0));
    g.fillStyle = lg;
    g.fillRect(xx - 40, y - 30, 80, 80);
  }
  // bumper shadows live in static layer
  for (const b of bump) {
    g.fillStyle = "rgba(0,0,0,0.38)";
    g.beginPath();
    g.ellipse(b.x + 7, b.y + 10, b.r * 1.1, b.r * 0.85, 0, 0, TAU);
    g.fill();
  }
  g.strokeStyle = "#080615";
  g.lineWidth = 10;
  g.strokeRect(x - 5, y - 5, w + 10, h + 10);
  const edge = g.createLinearGradient(x, y, x + w, y + h);
  edge.addColorStop(0, "#ff3d7f");
  edge.addColorStop(0.3, "#a855f7");
  edge.addColorStop(0.65, "#2f8bff");
  edge.addColorStop(1, "#19d3e6");
  g.strokeStyle = edge;
  g.lineWidth = 4;
  g.strokeRect(x, y, w, h);
  const vg = g.createRadialGradient(W / 2, H / 2, 260, W / 2, H / 2, 820);
  vg.addColorStop(0, "rgba(0,0,0,0)");
  vg.addColorStop(1, "rgba(0,0,0,0.55)");
  g.fillStyle = vg;
  g.fillRect(0, 0, W, H);
}

function drawBumper(g: CanvasRenderingContext2D, b: Bumper, time: number) {
  g.save();
  g.translate(b.x, b.y);
  const pulse = 1 + Math.sin(time * 4 + b.x) * 0.035;
  g.scale(pulse, pulse);
  g.shadowColor = b.c;
  g.shadowBlur = 22;
  const bg = g.createRadialGradient(-b.r * 0.3, -b.r * 0.35, 2, 0, 0, b.r);
  bg.addColorStop(0, shade(b.c, 0.65));
  bg.addColorStop(0.55, b.c);
  bg.addColorStop(1, shade(b.c, -0.55));
  g.fillStyle = bg;
  g.beginPath();
  g.arc(0, 0, b.r, 0, TAU);
  g.fill();
  g.shadowBlur = 0;
  g.strokeStyle = "rgba(255,255,255,0.65)";
  g.lineWidth = 3;
  g.beginPath();
  g.arc(0, 0, b.r - 5, 0, TAU);
  g.stroke();
  g.strokeStyle = "rgba(0,0,0,0.35)";
  g.lineWidth = 5;
  g.setLineDash([8, 9]);
  g.beginPath();
  g.arc(0, 0, b.r * 0.58, 0, TAU);
  g.stroke();
  g.setLineDash([]);
  g.fillStyle = "rgba(255,255,255,0.28)";
  g.beginPath();
  g.ellipse(-b.r * 0.28, -b.r * 0.32, b.r * 0.22, b.r * 0.12, -0.5, 0, TAU);
  g.fill();
  g.restore();
}

function drawRunner(g: CanvasRenderingContext2D, p: Runner, color: string, bomb: boolean, fuse: number, fuseMax: number, time: number) {
  const sp = Math.hypot(p.vx, p.vy);
  const alpha = p.inv > 0 && Math.sin(time * 20) > 0 ? 0.45 : 1;
  if (p.boost > 0) {
    g.save();
    g.translate(p.x, p.y);
    g.rotate(p.a);
    const trail = 18 + p.boost * 18;
    const tg = g.createLinearGradient(-22, 0, -22 - trail, 0);
    tg.addColorStop(0, rgba(color, 0.65));
    tg.addColorStop(1, rgba(color, 0));
    g.fillStyle = tg;
    g.beginPath();
    g.moveTo(-17, -13);
    g.lineTo(-22 - trail, 0);
    g.lineTo(-17, 13);
    g.closePath();
    g.fill();
    g.restore();
  }
  drawArenaStick(g, p.x, p.y, color, p.a, sp, time, {
    scale: 0.54,
    hat: "band",
    hatColor: bomb ? "#ffd166" : "#ffffff",
    pose: !p.alive ? poseSad(time) : bomb ? poseHandsUp(time) : undefined,
    eyes: p.alive ? (bomb ? "open" : "happy") : "x",
    alpha,
  });
  if (p.hit > 0) {
    g.save();
    g.globalAlpha = p.hit * 0.5;
    g.fillStyle = "#ffffff";
    g.beginPath();
    g.arc(p.x, p.y - 18, 30, 0, TAU);
    g.fill();
    g.restore();
  }
  if (bomb) {
    const pulse = 1 + (1 - fuse / fuseMax) * 0.18 * Math.sin(time * 18);
    const bx = p.x;
    const by = p.y - 39;
    g.save();
    g.translate(bx, by);
    g.scale(pulse, pulse);
    g.globalCompositeOperation = "lighter";
    g.drawImage(glowSprite(fuse < 2 ? "#ff3d5a" : "#ff9a3c"), -34, -34, 68, 68);
    g.globalCompositeOperation = "source-over";
    const bb = g.createRadialGradient(-7, -8, 2, 0, 0, 17);
    bb.addColorStop(0, "#4b5563");
    bb.addColorStop(0.5, "#181b22");
    bb.addColorStop(1, "#050608");
    g.fillStyle = bb;
    g.beginPath();
    g.arc(0, 0, 16, 0, TAU);
    g.fill();
    g.strokeStyle = "#000";
    g.lineWidth = 2;
    g.stroke();
    g.strokeStyle = "#8a5a2b";
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(0, -16);
    g.quadraticCurveTo(10, -29, 19, -24);
    g.stroke();
    const sp = 3 + Math.sin(time * 30) * 2;
    g.fillStyle = fuse < 2 ? "#fff" : "#ffd166";
    g.beginPath();
    g.arc(19, -24, sp, 0, TAU);
    g.fill();
    g.restore();
    // fuse ring
    g.strokeStyle = fuse < 2 ? "#ff3d5a" : "#ffd166";
    g.lineWidth = 4;
    g.beginPath();
    g.arc(bx, by, 24, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(fuse / fuseMax, 0, 1));
    g.stroke();
  }
}

function render(rc: RenderCtx, s: S) {
  const { ctx } = rc;
  ctx.drawImage(layer(rc, "hp-bg", (g) => drawBg(g, s.seed, s.bump)), 0, 0, W, H);
  const trails = paintLayer(rc, "hp-trails");
  const last: ({ x: number; y: number } | undefined)[] = (rc.cache.hpLast ??= []);
  s.ps.forEach((p, i) => {
    if (!p.alive) return;
    const l = last[i];
    if (l && Math.hypot(p.x - l.x, p.y - l.y) < 35) {
      trails.g.strokeStyle = rgba(rc.players[i]?.color ?? "#fff", 0.1);
      trails.g.lineWidth = 7;
      trails.g.lineCap = "round";
      trails.g.beginPath();
      trails.g.moveTo(l.x, l.y);
      trails.g.lineTo(p.x, p.y);
      trails.g.stroke();
    }
    last[i] = { x: p.x, y: p.y };
  });
  ctx.drawImage(trails.c, 0, 0, W, H);
  for (const b of s.bump) drawBumper(ctx, b, rc.time);
  const order = s.ps.map((p, i) => ({ p, i })).sort((a, b) => a.p.y - b.p.y);
  for (const { p, i } of order) {
    if (!p.alive) continue;
    drawRunner(ctx, p, rc.players[i]?.color ?? "#fff", i === s.holder, s.fuse, s.fuseMax, rc.time);
    if (rc.phase === "countdown" || (rc.phase === "play" && s.t < 3))
      txt(ctx, rc.players[i]?.name ?? "", p.x, p.y - (i === s.holder ? 78 : 40), { size: 15, weight: 800, color: rc.players[i]?.color ?? "#fff", stroke: "rgba(0,0,0,0.8)", sw: 4 });
  }
  if (s.fuse < 2.2 && rc.phase === "play") {
    const p = s.ps[s.holder];
    if (p?.alive) txt(ctx, fa(Math.max(1, Math.ceil(s.fuse))), p.x, p.y - 92, { size: 32, weight: 900, color: "#ff6b6b", stroke: "#3b0909", sw: 6, alpha: 0.65 + 0.35 * Math.sin(rc.time * 16) });
  }
}

function hud(rc: RenderCtx, s: S) {
  const { ctx } = rc;
  const n = s.ps.length;
  const cw = 150;
  const total = n * cw;
  s.ps.forEach((p, i) => {
    const x = W / 2 + total / 2 - (i + 1) * cw;
    const y = 653;
    const col = rc.players[i]?.color ?? "#fff";
    rrPath(ctx, x, y, cw - 8, 38, 19);
    ctx.fillStyle = i === s.holder ? rgba("#ff3d5a", 0.3) : "rgba(7,5,22,0.72)";
    ctx.fill();
    ctx.strokeStyle = i === s.holder ? "#ff6b6b" : rgba(col, 0.7);
    ctx.lineWidth = i === s.holder ? 2.5 : 1.5;
    ctx.stroke();
    txt(ctx, rc.players[i]?.name ?? "", x + cw - 22, y + 20, { size: 13, weight: 800, align: "right", color: p.alive ? "#fff" : "#64748b", maxW: 68 });
    for (let k = 0; k < 3; k++) txt(ctx, k < p.hp ? "♥" : "♡", x + 15 + k * 20, y + 20, { size: 17, weight: 900, color: k < p.hp ? "#fb7185" : "rgba(255,255,255,0.2)" });
  });
  rrPath(ctx, W / 2 - 110, 88, 220, 42, 21);
  ctx.fillStyle = "rgba(7,5,22,0.75)";
  ctx.fill();
  ctx.strokeStyle = s.fuse < 2 ? "#ff3d5a" : "rgba(255,255,255,0.15)";
  ctx.lineWidth = 2;
  ctx.stroke();
  txt(ctx, `انفجار تا ${fa(s.fuse.toFixed(1))}`, W / 2, 110, { size: 20, weight: 900, color: s.fuse < 2 ? "#ff6b6b" : "#ffd166" });
}

function onFx(rc: RenderCtx, f: FxEvent) {
  const P = rc.particles;
  const col = f.c >= 0 ? rc.players[f.c]?.color ?? "#fff" : "#fff";
  switch (f.k) {
    case "boost":
      P.burst(f.x, f.y, { k: PK.SMOKE, n: 6, color: [col, "#c4b5fd"], angle: f.v + Math.PI, spread: 0.8, speed: [30, 110], life: [0.25, 0.5], size: [3, 6], end: 2, drag: 3 });
      sfx.play("dash");
      break;
    case "bumper":
      P.burst(f.x, f.y, { k: PK.STAR, n: 5, color: [col, "#fff"], speed: [50, 170], life: [0.2, 0.4], size: [3, 6], add: true, drag: 4, vr: 8 });
      sfx.play("bonk");
      break;
    case "pass":
      P.burst(f.x, f.y, { k: PK.SPARK, n: 15, color: ["#ffd166", "#ff3d5a", "#fff"], speed: [70, 240], life: [0.2, 0.5], size: [1.5, 3], add: true, drag: 3 });
      P.ring(f.x, f.y, "#ff9a3c", 70, 0.4, 5);
      P.text(f.x, f.y - 32, "بگیرش!", "#ffd166", 24);
      sfx.play("bump");
      rc.shake(4);
      break;
    case "boom":
    case "out":
      P.burst(f.x, f.y, { k: PK.GLOW, n: 1, color: "#ff9a3c", speed: [0, 0], life: [0.45, 0.45], size: [180, 180], add: true, end: 0.25 });
      P.burst(f.x, f.y, { k: PK.DOT, n: 52, color: ["#ffd36b", "#ff8a2a", "#ff3d5a", "#fff"], speed: [70, 420], life: [0.4, 1], size: [3, 7], add: true, drag: 2.2 });
      P.burst(f.x, f.y, { k: PK.SMOKE, n: 18, color: ["#4b4658", "#2f2b3a"], speed: [20, 110], life: [0.8, 1.7], size: [8, 16], end: 2.4, drag: 1.7 });
      P.ring(f.x, f.y, "#fff", 150, 0.5, 7);
      P.text(f.x, f.y - 44, f.k === "out" ? "حذف شد!" : "بوم!", "#ff9a3c", 32);
      sfx.play("boom");
      rc.shake(16);
      break;
    case "newbomb":
      P.ring(f.x, f.y, "#ffd166", 80, 0.5, 5);
      P.text(f.x, f.y - 60, "بمب جدید!", "#ffd166", 24);
      sfx.play("tick");
      break;
  }
}

function icon(ctx: CanvasRenderingContext2D, s: number, t: number) {
  ctx.save();
  ctx.translate(s / 2, s / 2);
  ctx.scale(s / 110, s / 110);
  const bg = ctx.createRadialGradient(0, 0, 2, 0, 0, 54);
  bg.addColorStop(0, "#39296b");
  bg.addColorStop(1, "#171038");
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.arc(0, 0, 52, 0, TAU);
  ctx.fill();
  drawRunner(ctx, { x: -12, y: 16, a: -0.5, vx: 0, vy: 0, hp: 3, alive: true, inv: 0, boost: 0, cd: 0, hit: 0, tr: 0 }, "#ff3d5a", true, 2, 7, t);
  ctx.strokeStyle = "#8a5a2b";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-12, -38);
  ctx.quadraticCurveTo(2, -54, 18, -42);
  ctx.stroke();
  ctx.fillStyle = "#ffd166";
  ctx.beginPath();
  ctx.arc(18, -42, 4 + Math.sin(t * 25) * 2, 0, TAU);
  ctx.fill();
  ctx.restore();
}

const hotpotato: GameDef = {
  id: "hotpotato",
  name: "سیب‌زمینی داغ",
  tagline: "بمب را با برخورد به بقیه پاس بده؛ دستت منفجر نشود!",
  howTo: ["همه بازیکن‌ها خودکار به جلو حرکت می‌کنند", "دکمه ۱: فرمان چپ • دکمه ۲: فرمان راست", "به حریف بخور تا بمب را پاس بدهی؛ سه جان داری"],
  accent: "#ff6b3d",
  init,
  step,
  result: (s: S) => (s.done ? { winner: s.winner } : null),
  render,
  hud,
  onFx,
  pos: (s: S, i: number) => (s.ps[i] ? { x: s.ps[i].x, y: s.ps[i].y - 45 } : null),
  icon,
};

export default hotpotato;
