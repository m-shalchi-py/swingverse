import type { GameDef, PlayerInfo, PlayerInput, RenderCtx, SimCtx, FxEvent } from "../types";
import { W, H, TAU, shade, rgba, seeded } from "../util";
import { layer, txt } from "../draw";
import { PK, sfx, glowSprite } from "../fx";

interface Ship { x: number; y: number; vx: number; vy: number; a: number; alive: boolean; cd: number; inv: number; th: number }
interface Rock { id: number; x: number; y: number; vx: number; vy: number; r: number; rot: number; vr: number; sd: number }
interface Bullet { id: number; x: number; y: number; vx: number; vy: number; o: number; age: number }
interface S { seed: number; t: number; ships: Ship[]; rocks: Rock[]; bullets: Bullet[]; sid: number; rid: number; done: boolean; winner: number; spawn: number }

const THRUST = 340;
const ROT = 3.6;
const MAXV = 470;
const NOIN: PlayerInput = { down: false, tap: false, b: false, bTap: false };

const wrapX = (x: number) => (x < 0 ? x + W : x >= W ? x - W : x);
const wrapY = (y: number) => (y < 0 ? y + H : y >= H ? y - H : y);

function init(players: PlayerInfo[], ctx: SimCtx): S {
  const seed = Math.floor(ctx.rand() * 1e9);
  const R = seeded(seed + 1);
  const ships = players.map((_, i) => {
    const ang = (i / players.length) * TAU - Math.PI / 2;
    return { x: W / 2 + Math.cos(ang) * 340, y: H / 2 + Math.sin(ang) * 200, vx: 0, vy: 0, a: ang + Math.PI, alive: true, cd: 0, inv: 2.2, th: 0 };
  });
  const rocks: Rock[] = [];
  for (let i = 0; i < 7; i++) {
    let x = W / 2;
    let y = H / 2;
    for (let k = 0; k < 50; k++) {
      x = 70 + R() * (W - 140);
      y = 130 + R() * (H - 200);
      if (ships.every((sh) => Math.hypot(sh.x - x, sh.y - y) > 190)) break;
    }
    const a = R() * TAU;
    const sp = 18 + R() * 46;
    rocks.push({ id: i + 1, x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: 24 + R() * 24, rot: R() * TAU, vr: (R() - 0.5) * 1.7, sd: Math.floor(R() * 1e6) });
  }
  return { seed, t: 0, ships, rocks, bullets: [], sid: 0, rid: 100, done: false, winner: -1, spawn: 6 };
}

function step(s: S, inputs: PlayerInput[], dt: number, ctx: SimCtx) {
  s.t += dt;
  s.spawn -= dt;
  s.ships.forEach((sh, i) => {
    if (!sh.alive) return;
    const inp = inputs[i] ?? NOIN;
    sh.cd -= dt;
    sh.inv -= dt;
    const turn = (inp.b ? 1 : 0) - (inp.down ? 1 : 0);
    sh.a += turn * ROT * dt;
    // The rocket always thrusts; both buttons are pure steering.
    sh.vx += Math.cos(sh.a) * THRUST * 0.58 * dt;
    sh.vy += Math.sin(sh.a) * THRUST * 0.58 * dt;
    sh.th = 1;
    if ((inp.tap || inp.bTap) && sh.cd <= 0) {
      let mine = 0;
      for (const b of s.bullets) if (b.o === i) mine++;
      if (mine < 5) {
        sh.cd = 0.34;
        s.bullets.push({
          id: ++s.sid,
          x: wrapX(sh.x + Math.cos(sh.a) * 20),
          y: wrapY(sh.y + Math.sin(sh.a) * 20),
          vx: sh.vx + Math.cos(sh.a) * 500,
          vy: sh.vy + Math.sin(sh.a) * 500,
          o: i,
          age: 0,
        });
        ctx.emit("fire", sh.x + Math.cos(sh.a) * 24, sh.y + Math.sin(sh.a) * 24, i, sh.a);
      }
    }
    const dr = Math.exp(-0.5 * dt);
    sh.vx *= dr;
    sh.vy *= dr;
    const sp = Math.hypot(sh.vx, sh.vy);
    if (sp > MAXV) {
      sh.vx *= MAXV / sp;
      sh.vy *= MAXV / sp;
    }
    sh.x = wrapX(sh.x + sh.vx * dt);
    sh.y = wrapY(sh.y + sh.vy * dt);
  });
  const gone = new Set<number>();
  for (const b of s.bullets) {
    b.age += dt;
    b.x = wrapX(b.x + b.vx * dt);
    b.y = wrapY(b.y + b.vy * dt);
    if (b.age > 1.8) {
      gone.add(b.id);
      continue;
    }
    for (const rk of s.rocks) {
      if (Math.hypot(rk.x - b.x, rk.y - b.y) < rk.r + 4) {
        gone.add(b.id);
        ctx.emit("rock", rk.x, rk.y, b.o, rk.r);
        s.rocks = s.rocks.filter((x) => x !== rk);
        if (rk.r > 23) {
          const a = Math.atan2(rk.vy, rk.vx);
          for (const d of [-0.75, 0.75]) {
            s.rocks.push({ id: ++s.rid, x: rk.x, y: rk.y, vx: Math.cos(a + d) * 58 + rk.vx, vy: Math.sin(a + d) * 58 + rk.vy, r: rk.r * 0.58, rot: rk.rot, vr: rk.vr * 1.7, sd: Math.floor(Math.random() * 1e6) });
          }
        }
        break;
      }
    }
    if (gone.has(b.id)) continue;
    for (let j = 0; j < s.ships.length; j++) {
      const sh = s.ships[j];
      if (!sh.alive || sh.inv > 0) continue;
      if (j === b.o && b.age < 0.28) continue;
      if (Math.hypot(sh.x - b.x, sh.y - b.y) < 15) {
        sh.alive = false;
        gone.add(b.id);
        ctx.emit("boom", sh.x, sh.y, j, b.o);
        break;
      }
    }
  }
  if (gone.size) s.bullets = s.bullets.filter((b) => !gone.has(b.id));
  for (const rk of s.rocks) {
    rk.x = wrapX(rk.x + rk.vx * dt);
    rk.y = wrapY(rk.y + rk.vy * dt);
    rk.rot += rk.vr * dt;
    for (let j = 0; j < s.ships.length; j++) {
      const sh = s.ships[j];
      if (!sh.alive || sh.inv > 0) continue;
      if (Math.hypot(sh.x - rk.x, sh.y - rk.y) < rk.r + 13) {
        sh.alive = false;
        ctx.emit("boom", sh.x, sh.y, j, -1);
      }
    }
  }
  if (s.spawn <= 0) {
    s.spawn = 4.5;
    const a = Math.random() * TAU;
    let x = Math.random() * W;
    let y = H / 2;
    for (let k = 0; k < 30; k++) {
      x = Math.random() * W;
      y = 120 + Math.random() * (H - 190);
      if (s.ships.every((sh) => !sh.alive || Math.hypot(sh.x - x, sh.y - y) > 210)) break;
    }
    s.rocks.push({ id: ++s.rid, x, y, vx: Math.cos(a) * 32, vy: Math.sin(a) * 32, r: 30 + Math.random() * 18, rot: 0, vr: (Math.random() - 0.5) * 1.6, sd: Math.floor(Math.random() * 1e6) });
  }
  if (!s.done) {
    const alive = s.ships.filter((x) => x.alive);
    if (alive.length <= 1) {
      s.done = true;
      s.winner = alive.length === 1 ? s.ships.indexOf(alive[0]) : -1;
    } else if (s.t > 90) {
      s.done = true;
      s.winner = -1;
    }
  }
}

/* ------------------------------ render ------------------------------ */

function drawBg(g: CanvasRenderingContext2D, seed: number) {
  g.fillStyle = "#03030c";
  g.fillRect(0, 0, W, H);
  const R = seeded(seed + 5);
  const blobs: [number, number, number, string][] = [
    [W * 0.24, H * 0.3, 430, "rgba(88,28,135,0.45)"],
    [W * 0.76, H * 0.66, 390, "rgba(12,74,110,0.45)"],
    [W * 0.56, H * 0.18, 300, "rgba(157,23,77,0.28)"],
    [W * 0.1, H * 0.85, 280, "rgba(30,58,138,0.3)"],
  ];
  for (const [x, y, r, c] of blobs) {
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, c);
    gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 460; i++) {
    const x = R() * W;
    const y = R() * H;
    const r = R() < 0.85 ? R() * 1.1 + 0.3 : R() * 1.9 + 1.2;
    g.fillStyle = `rgba(${220 + Math.floor(R() * 35)},${225 + Math.floor(R() * 30)},255,${0.18 + R() * 0.7})`;
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
    if (R() < 0.04) {
      g.strokeStyle = "rgba(255,255,255,0.3)";
      g.lineWidth = 0.8;
      g.beginPath();
      g.moveTo(x - 5, y);
      g.lineTo(x + 5, y);
      g.moveTo(x, y - 5);
      g.lineTo(x, y + 5);
      g.stroke();
    }
  }
  g.strokeStyle = "rgba(120,140,255,0.05)";
  g.lineWidth = 1;
  for (let x = 0; x < W; x += 64) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, H);
    g.stroke();
  }
  for (let y = 0; y < H; y += 64) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(W, y);
    g.stroke();
  }
  // distant ringed planet
  const px = 150;
  const py = 150;
  const pg = g.createRadialGradient(px - 26, py - 26, 8, px, py, 92);
  pg.addColorStop(0, "#7dd3fc");
  pg.addColorStop(0.45, "#2563eb");
  pg.addColorStop(1, "#0b1a4a");
  g.fillStyle = pg;
  g.beginPath();
  g.arc(px, py, 88, 0, TAU);
  g.fill();
  g.save();
  g.beginPath();
  g.arc(px, py, 88, 0, TAU);
  g.clip();
  g.strokeStyle = "rgba(255,255,255,0.14)";
  g.lineWidth = 6;
  for (let i = 1; i < 4; i++) {
    g.beginPath();
    g.ellipse(px, py + i * 20, 90, 8, 0, 0, TAU);
    g.stroke();
  }
  g.fillStyle = "rgba(0,0,0,0.35)";
  g.beginPath();
  g.arc(px + 30, py + 30, 46, 0, TAU);
  g.fill();
  g.restore();
  g.save();
  g.translate(px, py);
  g.rotate(-0.42);
  g.strokeStyle = "rgba(190,220,255,0.5)";
  g.lineWidth = 7;
  g.beginPath();
  g.ellipse(0, 0, 128, 26, 0, 0, TAU);
  g.stroke();
  g.strokeStyle = "rgba(190,220,255,0.22)";
  g.lineWidth = 14;
  g.beginPath();
  g.ellipse(0, 0, 146, 32, 0, 0, TAU);
  g.stroke();
  g.restore();
  const vg = g.createRadialGradient(W / 2, H / 2, 280, W / 2, H / 2, 820);
  vg.addColorStop(0, "rgba(0,0,0,0)");
  vg.addColorStop(1, "rgba(0,0,0,0.55)");
  g.fillStyle = vg;
  g.fillRect(0, 0, W, H);
}

function rockPath(g: CanvasRenderingContext2D, r: number, sd: number) {
  const R = seeded(sd);
  const n = 11;
  g.beginPath();
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const rr = r * (0.76 + R() * 0.34);
    const x = Math.cos(a) * rr;
    const y = Math.sin(a) * rr;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
}

function drawRock(g: CanvasRenderingContext2D, x: number, y: number, r: number, rot: number, sd: number) {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.fillStyle = "rgba(0,0,0,0.4)";
  rockPath(g, r, sd);
  g.save();
  g.translate(4, 6);
  g.fill();
  g.restore();
  const gr = g.createRadialGradient(-r * 0.35, -r * 0.35, r * 0.1, 0, 0, r * 1.15);
  gr.addColorStop(0, "#93897c");
  gr.addColorStop(0.6, "#5d564d");
  gr.addColorStop(1, "#2b2824");
  rockPath(g, r, sd);
  g.fillStyle = gr;
  g.fill();
  g.strokeStyle = "#1e1c19";
  g.lineWidth = 2;
  g.stroke();
  rockPath(g, r, sd);
  g.clip();
  const R = seeded(sd + 3);
  for (let i = 0; i < 5; i++) {
    const cx = (R() - 0.5) * r * 1.3;
    const cy = (R() - 0.5) * r * 1.3;
    const cr = r * (0.09 + R() * 0.2);
    g.fillStyle = "rgba(0,0,0,0.25)";
    g.beginPath();
    g.arc(cx, cy, cr, 0, TAU);
    g.fill();
    g.strokeStyle = "rgba(255,255,255,0.09)";
    g.lineWidth = 1.2;
    g.beginPath();
    g.arc(cx, cy - cr * 0.2, cr, 0, TAU);
    g.stroke();
  }
  g.restore();
}

function drawShip(ctx: CanvasRenderingContext2D, sh: Ship, color: string, time: number) {
  ctx.save();
  ctx.translate(sh.x, sh.y);
  ctx.rotate(sh.a);
  if (sh.th > 0.05) {
    const f = 12 + Math.sin(time * 60) * 4 + sh.th * 10;
    const fg = ctx.createLinearGradient(-14, 0, -14 - f, 0);
    fg.addColorStop(0, "#fff7cc");
    fg.addColorStop(0.4, "#ff9a3c");
    fg.addColorStop(1, "rgba(255,60,20,0)");
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(-13, -5);
    ctx.lineTo(-13 - f, 0);
    ctx.lineTo(-13, 5);
    ctx.closePath();
    ctx.fill();
    ctx.globalCompositeOperation = "lighter";
    ctx.drawImage(glowSprite("#ff8a1f"), -20 - f / 2, -9, f, 18);
    ctx.globalCompositeOperation = "source-over";
  }
  const dark = shade(color, -0.65);
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  ctx.beginPath();
  ctx.moveTo(18, -6);
  ctx.lineTo(-12, -13);
  ctx.lineTo(-14, 13);
  ctx.lineTo(18, 6);
  ctx.closePath();
  ctx.save();
  ctx.translate(4, 6);
  ctx.fill();
  ctx.restore();
  const hg = ctx.createLinearGradient(0, -14, 0, 14);
  hg.addColorStop(0, shade(color, 0.5));
  hg.addColorStop(0.5, color);
  hg.addColorStop(1, shade(color, -0.4));
  ctx.fillStyle = hg;
  ctx.beginPath();
  ctx.moveTo(19, 0);
  ctx.lineTo(-4, -13);
  ctx.lineTo(-12, -8);
  ctx.lineTo(-12, 8);
  ctx.lineTo(-4, 13);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = dark;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-4, -13);
  ctx.lineTo(-1, -20);
  ctx.lineTo(4, -12);
  ctx.closePath();
  ctx.fillStyle = hg;
  ctx.fill();
  ctx.stroke();
  const cg = ctx.createRadialGradient(3, -2, 1, 5, 1, 8);
  cg.addColorStop(0, "#dff4ff");
  cg.addColorStop(0.5, "#3b82f6");
  cg.addColorStop(1, "#0c1b3a");
  ctx.fillStyle = cg;
  ctx.beginPath();
  ctx.ellipse(5, 0, 7, 5.5, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.5)";
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = "#1a1d26";
  ctx.beginPath();
  ctx.arc(-9, 0, 3.2, 0, TAU);
  ctx.fill();
  ctx.restore();
  if (sh.inv > 0) {
    const a = 0.35 + 0.35 * Math.sin(time * 14);
    ctx.strokeStyle = rgba("#67e8f9", a);
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(sh.x, sh.y, 24, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = rgba("#ffffff", a * 0.5);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(sh.x, sh.y, 29, 0, TAU);
    ctx.stroke();
  }
}

function render(rc: RenderCtx, s: S) {
  const { ctx } = rc;
  ctx.drawImage(layer(rc, "spc-bg", (g) => drawBg(g, s.seed)), 0, 0, W, H);
  if (!rc.cache.spcTw) {
    const R = seeded(s.seed + 9);
    rc.cache.spcTw = Array.from({ length: 46 }, () => ({ x: R() * W, y: R() * H, p: R() * TAU }));
  }
  for (const st of rc.cache.spcTw as { x: number; y: number; p: number }[]) {
    ctx.fillStyle = `rgba(255,255,255,${0.2 + 0.65 * Math.abs(Math.sin(rc.time * 2 + st.p))})`;
    ctx.beginPath();
    ctx.arc(st.x, st.y, 1.5, 0, TAU);
    ctx.fill();
  }
  const wrap = (x: number, y: number, pad: number, fn: (dx: number, dy: number) => void) => {
    fn(0, 0);
    if (x < pad) fn(W, 0);
    else if (x > W - pad) fn(-W, 0);
    if (y < pad) fn(0, H);
    else if (y > H - pad) fn(0, -H);
  };
  for (const rk of s.rocks) wrap(rk.x, rk.y, rk.r + 8, (dx, dy) => drawRock(ctx, rk.x + dx, rk.y + dy, rk.r, rk.rot, rk.sd));
  for (const b of s.bullets) {
    const col = rc.players[b.o]?.color ?? "#ffffff";
    wrap(b.x, b.y, 30, (dx, dy) => {
      const tx = b.x + dx - b.vx * 0.05;
      const ty = b.y + dy - b.vy * 0.05;
      const g = ctx.createLinearGradient(tx, ty, b.x + dx, b.y + dy);
      g.addColorStop(0, rgba(col, 0));
      g.addColorStop(1, rgba(col, 0.95));
      ctx.strokeStyle = g;
      ctx.lineWidth = 4.5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(b.x + dx, b.y + dy);
      ctx.stroke();
      ctx.globalCompositeOperation = "lighter";
      ctx.drawImage(glowSprite(col), b.x + dx - 14, b.y + dy - 14, 28, 28);
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(b.x + dx, b.y + dy, 2.6, 0, TAU);
      ctx.fill();
    });
  }
  const order = s.ships.map((sh, i) => ({ sh, i })).sort((a, b) => a.sh.y - b.sh.y);
  for (const { sh, i } of order) {
    if (!sh.alive) continue;
    const col = rc.players[i]?.color ?? "#ffffff";
    wrap(sh.x, sh.y, 34, (dx, dy) => drawShip(ctx, { ...sh, x: sh.x + dx, y: sh.y + dy }, col, rc.time));
    if (sh.th > 0.2 && Math.random() < rc.dt * 55) {
      rc.particles.burst(sh.x - Math.cos(sh.a) * 16, sh.y - Math.sin(sh.a) * 16, {
        k: PK.DOT,
        n: 2,
        color: ["#ffd36b", "#ff8a2a", "#fff1c1"],
        angle: sh.a + Math.PI,
        spread: 0.6,
        speed: [60, 180],
        life: [0.2, 0.45],
        size: [1.5, 3],
        add: true,
        drag: 2.5,
      });
    }
  }
  s.ships.forEach((sh, i) => {
    if (!sh.alive && Math.random() < rc.dt * 6)
      rc.particles.burst(sh.x + (Math.random() - 0.5) * 20, sh.y + (Math.random() - 0.5) * 20, {
        k: PK.SMOKE,
        n: 1,
        color: ["#4b5563", "#374151"],
        speed: [5, 20],
        angle: -Math.PI / 2,
        spread: 1.2,
        life: [1, 2],
        size: [6, 10],
        end: 2.4,
        drag: 0.6,
      });
  });
  if (rc.phase === "countdown" || (rc.phase === "play" && s.t < 3))
    s.ships.forEach((sh, i) => {
      if (!sh.alive) return;
      txt(ctx, rc.players[i]?.name ?? "", sh.x, sh.y - 34, { size: 15, weight: 800, color: rc.players[i]?.color ?? "#fff", stroke: "rgba(0,0,0,0.8)", sw: 4 });
    });
}

function onFx(rc: RenderCtx, f: FxEvent) {
  const P = rc.particles;
  const col = f.c >= 0 ? rc.players[f.c]?.color ?? "#ffffff" : "#ffffff";
  switch (f.k) {
    case "fire":
      P.burst(f.x, f.y, { k: PK.GLOW, n: 1, color: "#a5f3fc", speed: [0, 0], life: [0.12, 0.12], size: [26, 26], add: true, end: 0.4 });
      P.burst(f.x, f.y, { k: PK.SPARK, n: 6, color: ["#ffffff", "#a5f3fc"], angle: f.v, spread: 0.6, speed: [180, 420], life: [0.08, 0.2], size: [1.5, 2.5], add: true, drag: 4 });
      sfx.play("shoot");
      rc.shake(2);
      break;
    case "rock":
      P.burst(f.x, f.y, { k: PK.DEBRIS, n: 16, color: ["#8b8175", "#5d564d", "#3a352f"], speed: [60, 260], life: [0.5, 1.1], size: [3, 7], drag: 2, vr: 12, end: 1 });
      P.burst(f.x, f.y, { k: PK.DOT, n: 12, color: ["#ffd36b", "#ff8a2a"], speed: [40, 200], life: [0.2, 0.5], size: [2, 4], add: true, drag: 3 });
      P.ring(f.x, f.y, "#c4b5a0", f.v * 2.4, 0.4, 4);
      sfx.play("crash");
      rc.shake(4);
      break;
    case "boom":
      P.burst(f.x, f.y, { k: PK.GLOW, n: 1, color: "#ff9a3c", speed: [0, 0], life: [0.4, 0.4], size: [150, 150], add: true, end: 0.3 });
      P.burst(f.x, f.y, { k: PK.DOT, n: 44, color: ["#ffd36b", "#ff8a2a", "#ff5a1f", "#ffffff"], speed: [50, 380], life: [0.3, 0.9], size: [2, 6], add: true, drag: 2.5 });
      P.burst(f.x, f.y, { k: PK.DEBRIS, n: 18, color: [col, shade(col, -0.4), "#e2e8f0"], speed: [80, 320], life: [0.6, 1.3], size: [3, 7], drag: 1.8, vr: 14, end: 1 });
      P.ring(f.x, f.y, "#ffffff", 140, 0.45, 6);
      P.text(f.x, f.y - 34, "منفجر شد!", "#ff8a2a", 26);
      sfx.play("boom");
      rc.shake(14);
      break;
  }
}

function icon(ctx: CanvasRenderingContext2D, s: number, t: number) {
  ctx.save();
  ctx.translate(s / 2, s / 2);
  ctx.scale(s / 110, s / 110);
  const pg = ctx.createRadialGradient(-20, 22, 4, -20, 22, 42);
  pg.addColorStop(0, "#7dd3fc");
  pg.addColorStop(1, "#0b1a4a");
  ctx.fillStyle = pg;
  ctx.beginPath();
  ctx.arc(-20, 22, 34, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = "rgba(190,220,255,0.6)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(-20, 22, 50, 12, -0.4, 0, TAU);
  ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  for (const [x, y, r] of [[-40, -34, 1.6], [24, -42, 2], [42, -18, 1.4], [-46, 6, 1.2], [8, -20, 1.1]] as const) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }
  drawRock(ctx, 34, 26, 15, t * 0.8, 77);
  ctx.save();
  ctx.translate(-2, -6);
  ctx.rotate(-0.5 + Math.sin(t * 1.6) * 0.12);
  const f = 16 + Math.sin(t * 30) * 5;
  const fg = ctx.createLinearGradient(-8, 0, -8 - f, 0);
  fg.addColorStop(0, "#fff7cc");
  fg.addColorStop(0.4, "#ff9a3c");
  fg.addColorStop(1, "rgba(255,60,20,0)");
  ctx.fillStyle = fg;
  ctx.beginPath();
  ctx.moveTo(-8, -3);
  ctx.lineTo(-8 - f, 0);
  ctx.lineTo(-8, 3);
  ctx.closePath();
  ctx.fill();
  ctx.globalCompositeOperation = "lighter";
  ctx.drawImage(glowSprite("#ff8a1f"), -14 - f, -7, f, 14);
  ctx.globalCompositeOperation = "source-over";
  ctx.scale(1.25, 1.25);
  drawShip(ctx, { x: 0, y: 0, vx: 0, vy: 0, a: 0, alive: true, cd: 0, inv: 0, th: 0 }, "#a855f7", t);
  ctx.restore();
  ctx.restore();
}

const space: GameDef = {
  id: "space",
  name: "نبرد فضایی",
  tagline: "موشک‌ها، سیارک‌های شکستنی و گرانش صفر؛ آخرین موشکِ زنده!",
  howTo: ["پیشران موشک همیشه روشن است", "دکمه ۱: گردش به چپ • دکمه ۲: گردش به راست", "ضربه کوتاه هر دکمه: شلیک — از سیارک‌ها دور بمان"],
  accent: "#a855f7",
  init,
  step,
  result: (s: S) => (s.done ? { winner: s.winner } : null),
  render,
  onFx,
  pos: (s: S, i: number) => (s.ships[i] ? { x: s.ships[i].x, y: s.ships[i].y - 30 } : null),
  icon,
};

export default space;
