import type { GameDef, PlayerInfo, PlayerInput, RenderCtx, SimCtx, FxEvent } from "../types";
import { ARENA, W, H, TAU, clamp, shade, rgba, seeded, corners, fa } from "../util";
import { layer, paintLayer, rrPath, txt, drawArenaStick, poseThrow, poseSad } from "../draw";
import { PK, sfx, glowSprite } from "../fx";

interface Fighter { x: number; y: number; a: number; hp: number; score: number; alive: boolean; cd: number; inv: number; stun: number; tr: number; hit: number }
interface Ball { id: number; x: number; y: number; vx: number; vy: number; o: number; age: number; big: number }
interface S { seed: number; lay: number; t: number; fs: Fighter[]; balls: Ball[]; bid: number; done: boolean; winner: number }

const SPEED = 132;
const ROT = 3.45;
const FR = 18;
const NOIN: PlayerInput = { down: false, tap: false, b: false, bTap: false };
const OBSTACLES = [
  [
    { x: 640, y: 390, r: 58, k: 0 },
    { x: 350, y: 245, r: 38, k: 1 },
    { x: 930, y: 535, r: 38, k: 1 },
    { x: 350, y: 535, r: 32, k: 2 },
    { x: 930, y: 245, r: 32, k: 2 },
  ],
  [
    { x: 420, y: 390, r: 48, k: 0 },
    { x: 860, y: 390, r: 48, k: 0 },
    { x: 640, y: 225, r: 35, k: 1 },
    { x: 640, y: 555, r: 35, k: 1 },
  ],
];

function pushCircle(o: { x: number; y: number }, x: number, y: number, r: number) {
  const dx = o.x - x;
  const dy = o.y - y;
  const d = Math.hypot(dx, dy);
  if (d < r && d > 0.001) {
    o.x = x + (dx / d) * r;
    o.y = y + (dy / d) * r;
    return true;
  }
  return false;
}

function init(players: PlayerInfo[], ctx: SimCtx): S {
  const lay = Math.floor(ctx.rand() * OBSTACLES.length);
  const cx = ARENA.x + ARENA.w / 2;
  const cy = ARENA.y + ARENA.h / 2;
  return {
    seed: Math.floor(ctx.rand() * 1e9),
    lay,
    t: 0,
    bid: 0,
    done: false,
    winner: -1,
    balls: [],
    fs: corners(players.length, 84).map((p) => ({ x: p.x, y: p.y, a: Math.atan2(cy - p.y, cx - p.x), hp: 3, score: 0, alive: true, cd: 0, inv: 1.4, stun: 0, tr: 0, hit: 0 })),
  };
}

function step(s: S, inputs: PlayerInput[], dt: number, ctx: SimCtx) {
  s.t += dt;
  const obs = OBSTACLES[s.lay];
  s.fs.forEach((f, i) => {
    if (!f.alive) return;
    const inp = inputs[i] ?? NOIN;
    f.cd -= dt;
    f.inv -= dt;
    f.stun = Math.max(0, f.stun - dt);
    f.hit = Math.max(0, f.hit - dt * 3);
    const turn = (inp.b ? 1 : 0) - (inp.down ? 1 : 0);
    f.a += turn * ROT * dt;
    if (f.a > Math.PI) f.a -= TAU;
    if (f.a < -Math.PI) f.a += TAU;
    if (f.stun <= 0) {
      const sp = SPEED * (f.inv > 0 ? 0.8 : 1);
      f.x += Math.cos(f.a) * sp * dt;
      f.y += Math.sin(f.a) * sp * dt;
      f.tr += sp * dt;
    }
    f.x = clamp(f.x, ARENA.x + FR, ARENA.x + ARENA.w - FR);
    f.y = clamp(f.y, ARENA.y + FR, ARENA.y + ARENA.h - FR);
    for (const o of obs) {
      if (pushCircle(f, o.x, o.y, o.r + FR)) f.a += (Math.random() - 0.5) * 0.2;
    }
    if (f.cd <= 0 && f.stun <= 0) {
      // Snowballs are thrown automatically; players only steer.
      f.cd = 0.72 + Math.random() * 0.16;
      const big = Math.random() < 0.1 ? 1 : 0;
      const v = big ? 370 : 420;
      let aim = f.a;
      let nearest = 9999;
      for (let j = 0; j < s.fs.length; j++) {
        const q = s.fs[j];
        if (!q.alive || j === i) continue;
        const d = Math.hypot(q.x - f.x, q.y - f.y);
        if (d < nearest) {
          nearest = d;
          let da = Math.atan2(q.y - f.y, q.x - f.x) - f.a;
          while (da > Math.PI) da -= TAU;
          while (da < -Math.PI) da += TAU;
          aim = f.a + da + (i % 2 === 0 ? 0.14 : -0.14);
        }
      }
      s.balls.push({ id: ++s.bid, x: f.x + Math.cos(aim) * 25, y: f.y + Math.sin(aim) * 25, vx: Math.cos(aim) * v, vy: Math.sin(aim) * v, o: i, age: 0, big });
      ctx.emit("throw", f.x + Math.cos(aim) * 24, f.y + Math.sin(aim) * 24, i, aim);
    }
  });
  for (let i = 0; i < s.fs.length; i++)
    for (let j = i + 1; j < s.fs.length; j++) {
      const a = s.fs[i];
      const b = s.fs[j];
      if (!a.alive || !b.alive) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.01 && d < FR * 2) {
        const o = (FR * 2 - d) / 2;
        a.x -= (dx / d) * o;
        a.y -= (dy / d) * o;
        b.x += (dx / d) * o;
        b.y += (dy / d) * o;
      }
    }
  const gone = new Set<number>();
  for (const b of s.balls) {
    b.age += dt;
    // Gentle aim assistance keeps rounds active without turning shots into guaranteed hits.
    let target: Fighter | null = null;
    let td = 520;
    for (let j = 0; j < s.fs.length; j++) {
      const f = s.fs[j];
      if (!f.alive || j === b.o) continue;
      const d = Math.hypot(f.x - b.x, f.y - b.y);
      if (d < td) {
        td = d;
        target = f;
      }
    }
    if (target) {
      const speed = Math.hypot(b.vx, b.vy) || 1;
      const dx = (target.x - b.x) / (td || 1);
      const dy = (target.y - b.y) / (td || 1);
      const k = Math.min(0.032, dt * (b.big ? 1.25 : 1.7));
      let nx = b.vx / speed + (dx - b.vx / speed) * k;
      let ny = b.vy / speed + (dy - b.vy / speed) * k;
      const nl = Math.hypot(nx, ny) || 1;
      nx /= nl;
      ny /= nl;
      b.vx = nx * speed;
      b.vy = ny * speed;
    }
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.vx *= Math.exp(-0.12 * dt);
    b.vy *= Math.exp(-0.12 * dt);
    const br = b.big ? 10 : 7;
    if (b.age > 2.9 || b.x < ARENA.x || b.x > ARENA.x + ARENA.w || b.y < ARENA.y || b.y > ARENA.y + ARENA.h) gone.add(b.id);
    for (const o of obs) {
      if (Math.hypot(b.x - o.x, b.y - o.y) < o.r + br) {
        gone.add(b.id);
        ctx.emit("splat", b.x, b.y, b.o, b.big);
        break;
      }
    }
    if (gone.has(b.id)) continue;
    for (let j = 0; j < s.fs.length; j++) {
      const f = s.fs[j];
      if (!f.alive || f.inv > 0 || j === b.o) continue;
      if (Math.hypot(f.x - b.x, f.y - b.y) < FR + br) {
        gone.add(b.id);
        const damage = b.big ? 2 : 1;
        f.hp -= damage;
        if (s.fs[b.o]) s.fs[b.o].score += damage;
        f.inv = 0.7;
        f.stun = b.big ? 0.75 : 0.38;
        f.hit = 1;
        f.x += (b.vx / (Math.hypot(b.vx, b.vy) || 1)) * (b.big ? 42 : 24);
        f.y += (b.vy / (Math.hypot(b.vx, b.vy) || 1)) * (b.big ? 42 : 24);
        ctx.emit(f.hp <= 0 ? "out" : "hit", f.x, f.y, j, b.big);
        if (f.hp <= 0) f.alive = false;
        break;
      }
    }
  }
  if (gone.size) s.balls = s.balls.filter((b) => !gone.has(b.id));
  if (!s.done) {
    const alive = s.fs.filter((f) => f.alive);
    if (alive.length <= 1) {
      s.done = true;
      s.winner = alive.length === 1 ? s.fs.indexOf(alive[0]) : -1;
    } else if (s.t > 48) {
      s.done = true;
      const rank = s.fs.map((f) => f.hp * 100 + f.score);
      const best = Math.max(...rank);
      const ws = rank.map((v, i) => (v === best ? i : -1)).filter((i) => i >= 0);
      s.winner = ws.length === 1 ? ws[0] : -1;
    }
  }
}

function drawTree(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.fillStyle = "rgba(0,0,0,0.22)";
  g.beginPath();
  g.ellipse(x + 9, y + 12, r * 0.9, r * 0.55, 0, 0, TAU);
  g.fill();
  g.fillStyle = "#5f3a20";
  g.fillRect(x - 5, y - 5, 10, 28);
  for (let k = 0; k < 3; k++) {
    const yy = y - 12 - k * 17;
    const rr = r * (1 - k * 0.18);
    const gr = g.createLinearGradient(0, yy - rr, 0, yy + rr);
    gr.addColorStop(0, "#4f9a76");
    gr.addColorStop(1, "#1f5f46");
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(x, yy - rr);
    g.lineTo(x - rr, yy + rr * 0.72);
    g.lineTo(x + rr, yy + rr * 0.72);
    g.closePath();
    g.fill();
    g.fillStyle = "rgba(255,255,255,0.9)";
    g.beginPath();
    g.moveTo(x, yy - rr);
    g.lineTo(x - rr * 0.72, yy + rr * 0.5);
    g.quadraticCurveTo(x, yy + rr * 0.23, x + rr * 0.72, yy + rr * 0.5);
    g.closePath();
    g.fill();
  }
}

function drawSnowman(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.fillStyle = "rgba(0,0,0,0.22)";
  g.beginPath();
  g.ellipse(x + 7, y + 17, r * 0.85, r * 0.32, 0, 0, TAU);
  g.fill();
  const gr = g.createRadialGradient(x - 10, y - 15, 2, x, y, r);
  gr.addColorStop(0, "#ffffff");
  gr.addColorStop(1, "#cfe8f6");
  g.fillStyle = gr;
  g.beginPath();
  g.arc(x, y + 10, r * 0.75, 0, TAU);
  g.fill();
  g.strokeStyle = "#9dbbca";
  g.lineWidth = 2;
  g.stroke();
  g.beginPath();
  g.arc(x, y - r * 0.48, r * 0.48, 0, TAU);
  g.fill();
  g.stroke();
  g.fillStyle = "#1f2937";
  g.beginPath();
  g.arc(x - 7, y - r * 0.55, 2.5, 0, TAU);
  g.arc(x + 7, y - r * 0.55, 2.5, 0, TAU);
  g.fill();
  g.fillStyle = "#f97316";
  g.beginPath();
  g.moveTo(x + 1, y - r * 0.45);
  g.lineTo(x + 18, y - r * 0.4);
  g.lineTo(x + 1, y - r * 0.32);
  g.fill();
  g.fillStyle = "#ef4444";
  g.fillRect(x - r * 0.5, y - r * 0.18, r, 7);
}

function drawBg(g: CanvasRenderingContext2D, seed: number, lay: number) {
  const R = seeded(seed + 9);
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, "#b9e6ff");
  sky.addColorStop(0.48, "#eaf8ff");
  sky.addColorStop(1, "#c8ecf7");
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  const { x, y, w, h } = ARENA;
  const snow = g.createRadialGradient(x + w / 2, y + h / 2, 20, x + w / 2, y + h / 2, w * 0.65);
  snow.addColorStop(0, "#fafdff");
  snow.addColorStop(1, "#cfeafa");
  g.fillStyle = snow;
  g.fillRect(x, y, w, h);
  for (let i = 0; i < 850; i++) {
    const sx = x + R() * w;
    const sy = y + R() * h;
    g.fillStyle = R() < 0.5 ? "rgba(120,175,210,0.12)" : "rgba(255,255,255,0.65)";
    g.beginPath();
    g.arc(sx, sy, 0.6 + R() * 1.5, 0, TAU);
    g.fill();
  }
  for (let i = 0; i < 14; i++) {
    const sx = x + R() * w;
    const sy = y + R() * h;
    const cr = 12 + R() * 28;
    const sg = g.createRadialGradient(sx, sy, 0, sx, sy, cr);
    sg.addColorStop(0, "rgba(90,145,180,0.15)");
    sg.addColorStop(1, "rgba(90,145,180,0)");
    g.fillStyle = sg;
    g.beginPath();
    g.arc(sx, sy, cr, 0, TAU);
    g.fill();
  }
  for (const o of OBSTACLES[lay]) {
    if (o.k === 0) drawSnowman(g, o.x, o.y, o.r);
    else if (o.k === 1) drawTree(g, o.x, o.y + 18, o.r * 0.8);
    else {
      g.fillStyle = "rgba(0,0,0,0.18)";
      g.beginPath();
      g.ellipse(o.x + 5, o.y + 9, o.r, o.r * 0.5, 0, 0, TAU);
      g.fill();
      const rg = g.createRadialGradient(o.x - 8, o.y - 8, 2, o.x, o.y, o.r);
      rg.addColorStop(0, "#f7fdff");
      rg.addColorStop(0.55, "#a5d8ee");
      rg.addColorStop(1, "#6aaac7");
      g.fillStyle = rg;
      g.beginPath();
      g.moveTo(o.x, o.y - o.r);
      g.lineTo(o.x + o.r * 0.8, o.y - o.r * 0.15);
      g.lineTo(o.x + o.r * 0.55, o.y + o.r * 0.72);
      g.lineTo(o.x - o.r * 0.75, o.y + o.r * 0.6);
      g.lineTo(o.x - o.r * 0.9, o.y - o.r * 0.2);
      g.closePath();
      g.fill();
      g.strokeStyle = "#4b93b6";
      g.lineWidth = 2;
      g.stroke();
    }
  }
  g.strokeStyle = "#8ec7df";
  g.lineWidth = 8;
  g.strokeRect(x - 4, y - 4, w + 8, h + 8);
  g.strokeStyle = "rgba(255,255,255,0.9)";
  g.lineWidth = 3;
  g.strokeRect(x + 1, y + 1, w - 2, h - 2);
  const vg = g.createRadialGradient(W / 2, H / 2, 300, W / 2, H / 2, 820);
  vg.addColorStop(0, "rgba(0,0,0,0)");
  vg.addColorStop(1, "rgba(20,70,110,0.3)");
  g.fillStyle = vg;
  g.fillRect(0, 0, W, H);
}

function drawFighter(g: CanvasRenderingContext2D, f: Fighter, color: string, time: number) {
  const alpha = f.inv > 0 && Math.sin(time * 22) > 0 ? 0.45 : f.alive ? 1 : 0.7;
  drawArenaStick(g, f.x, f.y, color, f.a, 90, time, {
    scale: 0.5,
    hat: "cowboy",
    hatColor: "#f8fafc",
    pose: !f.alive ? poseSad(time) : f.cd > 0.12 ? poseThrow() : undefined,
    eyes: f.alive ? (f.hit > 0.4 ? "x" : "open") : "x",
    alpha,
  });
  if (f.hit > 0) {
    g.save();
    g.globalAlpha = f.hit * 0.5;
    g.fillStyle = "#ffffff";
    g.beginPath();
    g.arc(f.x, f.y - 16, 28, 0, TAU);
    g.fill();
    g.restore();
  }
}

function render(rc: RenderCtx, s: S) {
  const { ctx } = rc;
  ctx.drawImage(layer(rc, "sb-bg", (g) => drawBg(g, s.seed, s.lay)), 0, 0, W, H);
  const tracks = paintLayer(rc, "sb-tracks");
  const last: ({ x: number; y: number } | undefined)[] = (rc.cache.sbLast ??= []);
  s.fs.forEach((f, i) => {
    if (!f.alive) return;
    const l = last[i];
    if (l && Math.hypot(f.x - l.x, f.y - l.y) < 30) {
      tracks.g.strokeStyle = "rgba(65,125,165,0.14)";
      tracks.g.lineWidth = 5;
      tracks.g.setLineDash([3, 8]);
      tracks.g.lineCap = "round";
      tracks.g.beginPath();
      tracks.g.moveTo(l.x, l.y);
      tracks.g.lineTo(f.x, f.y);
      tracks.g.stroke();
      tracks.g.setLineDash([]);
    }
    last[i] = { x: f.x, y: f.y };
  });
  ctx.drawImage(tracks.c, 0, 0, W, H);
  for (const b of s.balls) {
    const r = b.big ? 9 : 6;
    ctx.strokeStyle = "rgba(110,170,205,0.5)";
    ctx.lineWidth = r * 1.3;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(b.x - b.vx * 0.045, b.y - b.vy * 0.045);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.globalCompositeOperation = "lighter";
    ctx.drawImage(glowSprite("#dff6ff"), b.x - r * 2.4, b.y - r * 2.4, r * 4.8, r * 4.8);
    ctx.globalCompositeOperation = "source-over";
    const gr = ctx.createRadialGradient(b.x - r * 0.35, b.y - r * 0.4, 1, b.x, b.y, r);
    gr.addColorStop(0, "#ffffff");
    gr.addColorStop(1, "#a7d9ed");
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.arc(b.x, b.y, r, 0, TAU);
    ctx.fill();
  }
  const order = s.fs.map((f, i) => ({ f, i })).sort((a, b) => a.f.y - b.f.y);
  for (const { f, i } of order) {
    if (f.alive) drawFighter(ctx, f, rc.players[i]?.color ?? "#fff", rc.time);
    else if (Math.random() < rc.dt * 5)
      rc.particles.burst(f.x, f.y, { k: PK.SMOKE, n: 1, color: ["#dff6ff", "#b8daea"], speed: [4, 18], angle: -Math.PI / 2, spread: 1, life: [0.8, 1.5], size: [5, 9], end: 2 });
    if (f.alive && (rc.phase === "countdown" || (rc.phase === "play" && s.t < 3)))
      txt(ctx, rc.players[i]?.name ?? "", f.x, f.y - 38, { size: 15, weight: 800, color: rc.players[i]?.color ?? "#fff", stroke: "rgba(20,50,70,0.8)", sw: 4 });
  }
}

function hud(rc: RenderCtx, s: S) {
  const { ctx } = rc;
  const n = s.fs.length;
  const cw = 160;
  const total = n * cw;
  s.fs.forEach((f, i) => {
    const x = W / 2 + total / 2 - (i + 1) * cw;
    const y = 652;
    const col = rc.players[i]?.color ?? "#fff";
    rrPath(ctx, x, y, cw - 8, 38, 19);
    ctx.fillStyle = "rgba(12,45,70,0.72)";
    ctx.fill();
    ctx.strokeStyle = rgba(col, 0.7);
    ctx.lineWidth = 1.5;
    ctx.stroke();
    txt(ctx, rc.players[i]?.name ?? "", x + cw - 24, y + 13, { size: 12, weight: 800, align: "right", color: f.alive ? "#fff" : "#64748b", maxW: 72 });
    txt(ctx, `${fa(f.score)} ضربه`, x + cw - 24, y + 29, { size: 10, weight: 700, align: "right", color: "#bae6fd", maxW: 72 });
    for (let k = 0; k < 3; k++) {
      const hx = x + 18 + k * 22;
      txt(ctx, k < f.hp ? "♥" : "♡", hx, y + 20, { size: 18, weight: 900, color: k < f.hp ? "#fb7185" : "rgba(255,255,255,0.2)" });
    }
  });
}

function onFx(rc: RenderCtx, f: FxEvent) {
  const P = rc.particles;
  const col = f.c >= 0 ? rc.players[f.c]?.color ?? "#fff" : "#fff";
  switch (f.k) {
    case "throw":
      P.burst(f.x, f.y, { k: PK.DOT, n: 7, color: ["#fff", "#c9eafa"], angle: f.v + Math.PI, spread: 0.8, speed: [30, 100], life: [0.2, 0.45], size: [1.5, 3], drag: 3 });
      sfx.play("whoosh");
      break;
    case "splat":
      P.burst(f.x, f.y, { k: PK.DOT, n: 13, color: ["#fff", "#dff6ff", "#a7d9ed"], speed: [50, 210], life: [0.3, 0.7], size: [2, f.v ? 6 : 4], g: 220, drag: 2.5 });
      P.ring(f.x, f.y, "#dff6ff", f.v ? 65 : 42, 0.35, 4);
      sfx.play("puff");
      break;
    case "hit":
      P.burst(f.x, f.y, { k: PK.DOT, n: 24, color: ["#fff", "#dff6ff", col], speed: [70, 280], life: [0.35, 0.8], size: [2, 5], g: 260, drag: 2 });
      P.burst(f.x, f.y, { k: PK.STAR, n: 7, color: ["#fff", "#bae6fd"], speed: [60, 180], life: [0.3, 0.6], size: [4, 8], add: true, drag: 3, vr: 8 });
      P.text(f.x, f.y - 35, f.v ? "ضربه سنگین!" : "تق!", "#7dd3fc", 24);
      sfx.play("snowhit");
      rc.shake(f.v ? 9 : 5);
      break;
    case "out":
      P.burst(f.x, f.y, { k: PK.DOT, n: 38, color: ["#fff", "#dff6ff", col], speed: [80, 340], life: [0.5, 1], size: [3, 7], g: 250, drag: 2 });
      P.ring(f.x, f.y, "#fff", 120, 0.5, 6);
      P.text(f.x, f.y - 40, "یخ زد!", "#bae6fd", 30);
      sfx.play("crash");
      rc.shake(11);
      break;
  }
}

function icon(ctx: CanvasRenderingContext2D, s: number, t: number) {
  ctx.save();
  ctx.translate(s / 2, s / 2);
  ctx.scale(s / 110, s / 110);
  const bg = ctx.createRadialGradient(0, 0, 3, 0, 0, 54);
  bg.addColorStop(0, "#fafdff");
  bg.addColorStop(1, "#8fc9e4");
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.arc(0, 0, 52, 0, TAU);
  ctx.fill();
  ctx.save();
  ctx.scale(1.25, 1.25);
  drawFighter(ctx, { x: -14, y: 12, a: -0.5, hp: 3, score: 0, alive: true, cd: 0, inv: 0, stun: 0, tr: 0, hit: 0 }, "#2f8bff", t);
  ctx.restore();
  const bx = 12 + ((t * 55) % 38);
  const by = -8 - ((t * 55) % 38) * 0.55;
  ctx.strokeStyle = "rgba(90,145,180,0.5)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(bx - 16, by + 8);
  ctx.lineTo(bx, by);
  ctx.stroke();
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.arc(bx, by, 6, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = "#8fc9e4";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}

const snowball: GameDef = {
  id: "snowball",
  name: "نبرد گلوله‌برفی",
  tagline: "سه جان داری؛ آخرین آدم‌برفیِ زنده برنده است!",
  howTo: ["شخصیت خودش می‌دود و خودکار گلوله‌برفی پرتاب می‌کند", "دکمه ۱: فرمان چپ • دکمه ۲: فرمان راست", "سه جان داری؛ رو به حریف بمان تا شلیک‌ها به هدف بخورند"],
  accent: "#7dd3fc",
  init,
  step,
  result: (s: S) => (s.done ? { winner: s.winner } : null),
  render,
  hud,
  onFx,
  pos: (s: S, i: number) => (s.fs[i] ? { x: s.fs[i].x, y: s.fs[i].y - 35 } : null),
  icon,
};

export default snowball;
