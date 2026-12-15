import type { GameDef, PlayerInfo, PlayerInput, RenderCtx, SimCtx, FxEvent } from "../types";
import { ARENA, W, H, TAU, clamp, shade, rgba, seeded, corners } from "../util";
import { layer, paintLayer, rrPath } from "../draw";
import { PK, sfx, glowSprite } from "../fx";

type Rect = [number, number, number, number];
interface Tank { x: number; y: number; a: number; alive: boolean; mv: number; cd: number; rc: number; tr: number }
interface Shell { id: number; x: number; y: number; vx: number; vy: number; o: number; b: number; age: number }
interface S { lay: number; seed: number; t: number; tanks: Tank[]; shells: Shell[]; sid: number; done: boolean; winner: number }

const TR = 21;
const SR = 5;
const SPEED = 165;
const ROT = 2.6;
const SHELL_V = 560;
const NOIN: PlayerInput = { down: false, tap: false, b: false, bTap: false };

const RAW: number[][][] = [
  [[560, 267, 80, 80], [220, 120, 170, 30], [220, 120, 30, 130], [810, 120, 170, 30], [950, 120, 30, 130], [220, 464, 170, 30], [220, 364, 30, 130], [810, 464, 170, 30], [950, 364, 30, 130], [585, 0, 30, 130], [585, 484, 30, 130]],
  [[270, 140, 64, 64], [866, 140, 64, 64], [270, 410, 64, 64], [866, 410, 64, 64], [440, 291, 320, 32], [150, 260, 30, 94], [1020, 260, 30, 94], [560, 60, 80, 26], [560, 528, 80, 26]],
  [[160, 0, 30, 190], [1010, 424, 30, 190], [370, 150, 30, 314], [800, 150, 30, 314], [490, 110, 220, 30], [490, 474, 220, 30], [1010, 150, 130, 30], [60, 434, 130, 30], [565, 280, 70, 54]],
];
const LAYOUTS: Rect[][] = RAW.map((l) => l.map((r) => [r[0] + ARENA.x, r[1] + ARENA.y, r[2], r[3]] as Rect));

function blocked(walls: Rect[], x: number, y: number, r: number): boolean {
  if (x < ARENA.x + r || x > ARENA.x + ARENA.w - r || y < ARENA.y + r || y > ARENA.y + ARENA.h - r) return true;
  for (const w of walls) if (x > w[0] - r && x < w[0] + w[2] + r && y > w[1] - r && y < w[1] + w[3] + r) return true;
  return false;
}

function pushOut(o: { x: number; y: number }, w: Rect, r: number) {
  const cx = clamp(o.x, w[0], w[0] + w[2]);
  const cy = clamp(o.y, w[1], w[1] + w[3]);
  const dx = o.x - cx;
  const dy = o.y - cy;
  const d2 = dx * dx + dy * dy;
  if (d2 >= r * r) return;
  if (d2 > 1e-6) {
    const d = Math.sqrt(d2);
    o.x += (dx / d) * (r - d);
    o.y += (dy / d) * (r - d);
  } else {
    const l = o.x - w[0];
    const rr = w[0] + w[2] - o.x;
    const t = o.y - w[1];
    const b = w[1] + w[3] - o.y;
    const m = Math.min(l, rr, t, b);
    if (m === l) o.x = w[0] - r;
    else if (m === rr) o.x = w[0] + w[2] + r;
    else if (m === t) o.y = w[1] - r;
    else o.y = w[1] + w[3] + r;
  }
}

function init(players: PlayerInfo[], ctx: SimCtx): S {
  const lay = Math.floor(ctx.rand() * LAYOUTS.length);
  const cx = ARENA.x + ARENA.w / 2;
  const cy = ARENA.y + ARENA.h / 2;
  return {
    lay,
    seed: Math.floor(ctx.rand() * 1e9),
    t: 0,
    sid: 0,
    done: false,
    winner: -1,
    shells: [],
    tanks: corners(players.length, 70).map((p) => ({ x: p.x, y: p.y, a: Math.atan2(cy - p.y, cx - p.x), alive: true, mv: 0, cd: 0, rc: 0, tr: 0 })),
  };
}

function step(s: S, inputs: PlayerInput[], dt: number, ctx: SimCtx) {
  s.t += dt;
  const walls = LAYOUTS[s.lay];
  s.tanks.forEach((t, i) => {
    if (!t.alive) return;
    const inp = inputs[i] ?? NOIN;
    t.cd -= dt;
    t.rc = Math.max(0, t.rc - dt * 5);
    const turn = (inp.b ? 1 : 0) - (inp.down ? 1 : 0);
    t.a += turn * ROT * dt;
    t.x += Math.cos(t.a) * SPEED * 0.78 * dt;
    t.y += Math.sin(t.a) * SPEED * 0.78 * dt;
    t.tr += SPEED * 0.78 * dt;
    t.mv = 1;
    if (t.a > Math.PI) t.a -= TAU;
    if (t.a < -Math.PI) t.a += TAU;
    if (t.cd <= 0) {
      let mine = 0;
      for (const sh of s.shells) if (sh.o === i) mine++;
      if (mine < 2) {
        const bx = t.x + Math.cos(t.a) * 34;
        const by = t.y + Math.sin(t.a) * 34;
        t.cd = 0.58;
        t.rc = 1;
        if (blocked(walls, bx, by, SR)) ctx.emit("puff", bx, by, i);
        else {
          s.shells.push({ id: ++s.sid, x: bx, y: by, vx: Math.cos(t.a) * SHELL_V, vy: Math.sin(t.a) * SHELL_V, o: i, b: 1, age: 0 });
          ctx.emit("fire", bx, by, i, t.a);
        }
      } else t.cd = 0.12;
    }
    for (const w of walls) pushOut(t, w, TR);
    t.x = clamp(t.x, ARENA.x + TR, ARENA.x + ARENA.w - TR);
    t.y = clamp(t.y, ARENA.y + TR, ARENA.y + ARENA.h - TR);
  });
  for (let i = 0; i < s.tanks.length; i++)
    for (let j = i + 1; j < s.tanks.length; j++) {
      const a = s.tanks[i];
      const b = s.tanks[j];
      if (!a.alive || !b.alive) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.01 && d < TR * 2) {
        const o = (TR * 2 - d) / 2;
        a.x -= (dx / d) * o;
        a.y -= (dy / d) * o;
        b.x += (dx / d) * o;
        b.y += (dy / d) * o;
      }
    }
  const dead = new Set<number>();
  for (const sh of s.shells) {
    sh.age += dt;
    sh.x += sh.vx * dt;
    if (blocked(walls, sh.x, sh.y, SR)) {
      sh.x -= sh.vx * dt;
      sh.vx = -sh.vx;
      sh.b--;
      if (sh.b >= 0) ctx.emit("ric", sh.x, sh.y, sh.o);
    }
    sh.y += sh.vy * dt;
    if (blocked(walls, sh.x, sh.y, SR)) {
      sh.y -= sh.vy * dt;
      sh.vy = -sh.vy;
      sh.b--;
      if (sh.b >= 0) ctx.emit("ric", sh.x, sh.y, sh.o);
    }
    if (sh.b < 0 || sh.age > 1.35) {
      dead.add(sh.id);
      ctx.emit("puff", sh.x, sh.y, sh.o);
      continue;
    }
    for (let j = 0; j < s.tanks.length; j++) {
      const t = s.tanks[j];
      if (!t.alive || j === sh.o) continue;
      if (Math.hypot(t.x - sh.x, t.y - sh.y) < TR + SR) {
        t.alive = false;
        dead.add(sh.id);
        ctx.emit("boom", t.x, t.y, j, sh.o);
        break;
      }
    }
  }
  for (let i = 0; i < s.shells.length; i++)
    for (let j = i + 1; j < s.shells.length; j++) {
      const a = s.shells[i];
      const b = s.shells[j];
      if (dead.has(a.id) || dead.has(b.id)) continue;
      if (Math.hypot(a.x - b.x, a.y - b.y) < SR * 2 + 2) {
        dead.add(a.id);
        dead.add(b.id);
        ctx.emit("puff", (a.x + b.x) / 2, (a.y + b.y) / 2, -1);
      }
    }
  if (dead.size) s.shells = s.shells.filter((sh) => !dead.has(sh.id));
  if (!s.done) {
    const alive = s.tanks.filter((t) => t.alive);
    if (alive.length <= 1) {
      s.done = true;
      s.winner = alive.length === 1 ? s.tanks.indexOf(alive[0]) : -1;
    } else if (s.t > 90) {
      s.done = true;
      s.winner = -1;
    }
  }
}

/* ------------------------------ render ------------------------------ */

function hazard(g: CanvasRenderingContext2D, rx: number, ry: number, rw: number, rh: number, alpha: number) {
  g.save();
  g.beginPath();
  g.rect(rx, ry, rw, rh);
  g.clip();
  g.fillStyle = rgba("#16181e", alpha);
  g.fillRect(rx, ry, rw, rh);
  g.fillStyle = rgba("#f2b707", alpha);
  for (let i = -rh; i < rw + rh; i += 26) {
    g.beginPath();
    g.moveTo(rx + i, ry + rh);
    g.lineTo(rx + i + 13, ry + rh);
    g.lineTo(rx + i + 13 + rh, ry);
    g.lineTo(rx + i + rh, ry);
    g.closePath();
    g.fill();
  }
  g.restore();
}

function drawWall(g: CanvasRenderingContext2D, wl: Rect) {
  const [x, y, w, h] = wl;
  g.fillStyle = "#151920";
  rrPath(g, x, y + 5, w, h, 5);
  g.fill();
  const gr = g.createLinearGradient(x, y, x, y + h);
  gr.addColorStop(0, "#77829a");
  gr.addColorStop(1, "#4a536a");
  g.fillStyle = gr;
  rrPath(g, x, y, w, h - 1, 5);
  g.fill();
  g.strokeStyle = "rgba(255,255,255,0.22)";
  g.lineWidth = 1.5;
  rrPath(g, x + 1.5, y + 1.5, w - 3, h - 4, 4);
  g.stroke();
  if (w >= 56 && h >= 50) {
    hazard(g, x + 8, y + 8, w - 16, h - 18, 0.85);
    g.strokeStyle = "rgba(0,0,0,0.5)";
    g.lineWidth = 2;
    g.strokeRect(x + 8, y + 8, w - 16, h - 18);
  } else {
    const horiz = w > h;
    g.strokeStyle = "rgba(0,0,0,0.35)";
    g.lineWidth = 3;
    g.beginPath();
    if (horiz) {
      g.moveTo(x + 8, y + h / 2);
      g.lineTo(x + w - 8, y + h / 2);
    } else {
      g.moveTo(x + w / 2, y + 8);
      g.lineTo(x + w / 2, y + h - 8);
    }
    g.stroke();
    g.strokeStyle = "rgba(255,255,255,0.14)";
    g.lineWidth = 1;
    g.beginPath();
    if (horiz) {
      g.moveTo(x + 8, y + h / 2 + 2);
      g.lineTo(x + w - 8, y + h / 2 + 2);
    } else {
      g.moveTo(x + w / 2 + 2, y + 8);
      g.lineTo(x + w / 2 + 2, y + h - 8);
    }
    g.stroke();
  }
  const bolts: [number, number][] = [[x + 5, y + 5], [x + w - 5, y + 5], [x + 5, y + h - 7], [x + w - 5, y + h - 7]];
  for (const [bx, by] of bolts) {
    g.fillStyle = "#2a2f3b";
    g.beginPath();
    g.arc(bx + 0.5, by + 0.7, 2.4, 0, TAU);
    g.fill();
    g.fillStyle = "#a7b1c6";
    g.beginPath();
    g.arc(bx, by, 1.8, 0, TAU);
    g.fill();
  }
}

function drawBg(g: CanvasRenderingContext2D, s: S, players: PlayerInfo[]) {
  const R = seeded(s.seed + 7);
  const { x, y, w, h } = ARENA;
  const og = g.createLinearGradient(0, 0, 0, H);
  og.addColorStop(0, "#171b27");
  og.addColorStop(1, "#0a0c12");
  g.fillStyle = og;
  g.fillRect(0, 0, W, H);
  hazard(g, 0, y + h + 10, W, H - y - h - 10, 0.5);
  hazard(g, 0, y - 2, 30, h + 4, 0.35);
  hazard(g, W - 30, y - 2, 30, h + 4, 0.35);
  const fg = g.createRadialGradient(x + w / 2, y + h / 2, 40, x + w / 2, y + h / 2, w * 0.62);
  fg.addColorStop(0, "#3c4556");
  fg.addColorStop(1, "#212633");
  g.fillStyle = fg;
  g.fillRect(x, y, w, h);
  const cols = 16;
  const rows = 8;
  const tw = w / cols;
  const th = h / rows;
  for (let i = 0; i < cols; i++)
    for (let j = 0; j < rows; j++) {
      const tx = x + i * tw;
      const ty = y + j * th;
      const v = R();
      g.fillStyle = v < 0.5 ? `rgba(255,255,255,${v * 0.05})` : `rgba(0,0,0,${(v - 0.5) * 0.14})`;
      g.fillRect(tx, ty, tw, th);
      if (R() < 0.22) {
        g.save();
        g.beginPath();
        g.rect(tx + 4, ty + 4, tw - 8, th - 8);
        g.clip();
        g.fillStyle = "rgba(255,255,255,0.07)";
        for (let a = 0; a < tw; a += 12)
          for (let b = 0; b < th; b += 12) {
            g.save();
            g.translate(tx + a + (Math.round(b / 12) % 2) * 6, ty + b);
            g.rotate(0.78);
            g.fillRect(-4, -1.2, 8, 2.4);
            g.restore();
          }
        g.restore();
      }
      g.fillStyle = "rgba(255,255,255,0.06)";
      g.fillRect(tx, ty, tw, 1.5);
      g.fillRect(tx, ty, 1.5, th);
      g.fillStyle = "rgba(0,0,0,0.38)";
      g.fillRect(tx, ty + th - 1.5, tw, 1.5);
      g.fillRect(tx + tw - 1.5, ty, 1.5, th);
      const rv: [number, number][] = [[tx + 6, ty + 6], [tx + tw - 6, ty + 6], [tx + 6, ty + th - 6], [tx + tw - 6, ty + th - 6]];
      for (const [cx, cy] of rv) {
        g.fillStyle = "#171a22";
        g.beginPath();
        g.arc(cx + 0.6, cy + 0.8, 2.2, 0, TAU);
        g.fill();
        g.fillStyle = "#6c768b";
        g.beginPath();
        g.arc(cx, cy, 1.7, 0, TAU);
        g.fill();
      }
    }
  for (let i = 0; i < 26; i++) {
    const sx = x + R() * w;
    const sy = y + R() * h;
    const r = 18 + R() * 50;
    const sg = g.createRadialGradient(sx, sy, 0, sx, sy, r);
    sg.addColorStop(0, "rgba(0,0,0,0.22)");
    sg.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = sg;
    g.beginPath();
    g.arc(sx, sy, r, 0, TAU);
    g.fill();
  }
  g.strokeStyle = "rgba(255,255,255,0.05)";
  g.lineWidth = 1;
  for (let i = 0; i < 140; i++) {
    const sx = x + R() * w;
    const sy = y + R() * h;
    const a = R() * TAU;
    const l = 6 + R() * 26;
    g.beginPath();
    g.moveTo(sx, sy);
    g.lineTo(sx + Math.cos(a) * l, sy + Math.sin(a) * l);
    g.stroke();
  }
  corners(players.length, 70).forEach((p, i) => {
    const c = players[i]?.color ?? "#ffffff";
    g.fillStyle = rgba(c, 0.09);
    g.beginPath();
    g.arc(p.x, p.y, 44, 0, TAU);
    g.fill();
    g.strokeStyle = rgba(c, 0.5);
    g.lineWidth = 3;
    g.setLineDash([10, 8]);
    g.beginPath();
    g.arc(p.x, p.y, 44, 0, TAU);
    g.stroke();
    g.setLineDash([]);
  });
  const walls = LAYOUTS[s.lay];
  for (const wl of walls) {
    g.fillStyle = "rgba(0,0,0,0.45)";
    rrPath(g, wl[0] + 8, wl[1] + 10, wl[2], wl[3], 6);
    g.fill();
  }
  for (const wl of walls) drawWall(g, wl);
  g.strokeStyle = "#07080c";
  g.lineWidth = 8;
  g.strokeRect(x - 4, y - 4, w + 8, h + 8);
  g.strokeStyle = "#5d6880";
  g.lineWidth = 2;
  g.strokeRect(x - 8, y - 8, w + 16, h + 16);
  g.strokeStyle = "rgba(110,170,255,0.35)";
  g.lineWidth = 1.5;
  g.strokeRect(x + 1, y + 1, w - 2, h - 2);
  const vg = g.createRadialGradient(W / 2, H / 2, 300, W / 2, H / 2, 820);
  vg.addColorStop(0, "rgba(0,0,0,0)");
  vg.addColorStop(1, "rgba(0,0,0,0.45)");
  g.fillStyle = vg;
  g.fillRect(0, 0, W, H);
}

interface TankLike { x: number; y: number; a: number; rc: number; tr: number; alive: boolean }

function drawTank(ctx: CanvasRenderingContext2D, t: TankLike, color: string) {
  ctx.save();
  ctx.translate(t.x, t.y);
  ctx.save();
  ctx.translate(5, 7);
  ctx.rotate(t.a);
  ctx.fillStyle = "rgba(0,0,0,0.4)";
  rrPath(ctx, -25, -20, 50, 40, 9);
  ctx.fill();
  ctx.restore();
  ctx.rotate(t.a);
  const dead = !t.alive;
  const body = dead ? "#3b3734" : color;
  const dk = shade(body, -0.55);
  const lt = shade(body, 0.32);
  for (const sd of [-1, 1]) {
    const ty = sd * 14.5 - 6;
    ctx.fillStyle = "#15171c";
    rrPath(ctx, -25, ty, 50, 12, 4);
    ctx.fill();
    ctx.save();
    rrPath(ctx, -25, ty, 50, 12, 4);
    ctx.clip();
    ctx.strokeStyle = dead ? "#2a2725" : "#3d4350";
    ctx.lineWidth = 2.2;
    const o = ((t.tr % 6) + 6) % 6;
    for (let xx = -28 + o; xx < 28; xx += 6) {
      ctx.beginPath();
      ctx.moveTo(xx, ty);
      ctx.lineTo(xx, ty + 12);
      ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = "#08090c";
    ctx.lineWidth = 1.5;
    rrPath(ctx, -25, ty, 50, 12, 4);
    ctx.stroke();
  }
  const hg = ctx.createLinearGradient(0, -13, 0, 13);
  hg.addColorStop(0, lt);
  hg.addColorStop(0.5, body);
  hg.addColorStop(1, dk);
  ctx.fillStyle = hg;
  rrPath(ctx, -21, -12, 42, 24, 6);
  ctx.fill();
  ctx.strokeStyle = shade(body, -0.72);
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.strokeStyle = "rgba(0,0,0,0.35)";
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(-18 + i * 3.5, -7);
    ctx.lineTo(-18 + i * 3.5, 7);
    ctx.stroke();
  }
  ctx.fillStyle = "rgba(255,255,255,0.18)";
  rrPath(ctx, 12, -10, 7, 20, 3);
  ctx.fill();
  const rcx = -t.rc * 6;
  ctx.fillStyle = shade(body, -0.35);
  rrPath(ctx, 4 + rcx, -3.6, 28, 7.2, 2.5);
  ctx.fill();
  ctx.strokeStyle = shade(body, -0.75);
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = shade(body, -0.6);
  rrPath(ctx, 28 + rcx, -4.8, 6, 9.6, 2);
  ctx.fill();
  const tg = ctx.createRadialGradient(-4, -4, 1, -1, 0, 12);
  tg.addColorStop(0, shade(body, 0.5));
  tg.addColorStop(1, shade(body, -0.25));
  ctx.fillStyle = tg;
  ctx.beginPath();
  ctx.arc(-1, 0, 11, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = shade(body, -0.72);
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = shade(body, -0.4);
  ctx.beginPath();
  ctx.arc(-4, 0, 4, 0, TAU);
  ctx.fill();
  if (dead) {
    ctx.strokeStyle = "rgba(0,0,0,0.6)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-14, -8);
    ctx.lineTo(-4, 2);
    ctx.lineTo(6, -5);
    ctx.moveTo(-2, 10);
    ctx.lineTo(4, 3);
    ctx.stroke();
  }
  ctx.restore();
}

function render(rc: RenderCtx, s: S) {
  const { ctx } = rc;
  ctx.drawImage(layer(rc, "tk-bg", (g) => drawBg(g, s, rc.players)), 0, 0, W, H);
  const dec = paintLayer(rc, "tk-dec");
  const last: ({ x: number; y: number } | undefined)[] = (rc.cache.tkLast ??= []);
  s.tanks.forEach((t, i) => {
    const lp = last[i];
    if (!lp) {
      last[i] = { x: t.x, y: t.y };
      return;
    }
    const d = Math.hypot(t.x - lp.x, t.y - lp.y);
    if (d > 60) {
      last[i] = { x: t.x, y: t.y };
      return;
    }
    if (d > 4 && t.alive) {
      const nx = -Math.sin(t.a);
      const ny = Math.cos(t.a);
      const g = dec.g;
      g.strokeStyle = "rgba(0,0,0,0.17)";
      g.lineWidth = 7;
      g.lineCap = "butt";
      for (const sd of [-1, 1]) {
        g.beginPath();
        g.moveTo(lp.x + nx * sd * 14.5, lp.y + ny * sd * 14.5);
        g.lineTo(t.x + nx * sd * 14.5, t.y + ny * sd * 14.5);
        g.stroke();
      }
      last[i] = { x: t.x, y: t.y };
    }
  });
  ctx.drawImage(dec.c, 0, 0, W, H);
  s.tanks.forEach((t, i) => {
    if (t.alive) return;
    drawTank(ctx, t, rc.players[i]?.color ?? "#888888");
    if (Math.random() < rc.dt * 7)
      rc.particles.burst(t.x + (Math.random() - 0.5) * 16, t.y + (Math.random() - 0.5) * 16, {
        k: PK.SMOKE, n: 1, color: ["#2f3238", "#4a4e57", "#3a3d44"], speed: [8, 25], angle: -Math.PI / 2, spread: 1.2, life: [1, 2], size: [6, 10], end: 2.6, drag: 0.5,
      });
    if (Math.random() < rc.dt * 10)
      rc.particles.burst(t.x, t.y, { k: PK.GLOW, n: 1, color: "#ff7a1a", speed: [0, 10], life: [0.2, 0.4], size: [10, 18], add: true, end: 0.5 });
  });
  s.tanks.forEach((t, i) => {
    if (t.alive) drawTank(ctx, t, rc.players[i]?.color ?? "#888888");
  });
  for (const sh of s.shells) {
    const col = rc.players[sh.o]?.color ?? "#ffffff";
    const tx = sh.x - sh.vx * 0.06;
    const ty = sh.y - sh.vy * 0.06;
    const g = ctx.createLinearGradient(tx, ty, sh.x, sh.y);
    g.addColorStop(0, rgba(col, 0));
    g.addColorStop(1, rgba(col, 0.95));
    ctx.strokeStyle = g;
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(sh.x, sh.y);
    ctx.stroke();
    ctx.globalCompositeOperation = "lighter";
    ctx.drawImage(glowSprite(col), sh.x - 18, sh.y - 18, 36, 36);
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(sh.x, sh.y, 3.8, 0, TAU);
    ctx.fill();
  }
}

function onFx(rc: RenderCtx, f: FxEvent) {
  const P = rc.particles;
  const col = f.c >= 0 ? rc.players[f.c]?.color ?? "#ffffff" : "#ffffff";
  switch (f.k) {
    case "fire":
      P.burst(f.x, f.y, { k: PK.GLOW, n: 1, color: "#ffb347", size: [30, 34], life: [0.12, 0.14], speed: [0, 0], add: true, end: 0.4 });
      P.burst(f.x, f.y, { k: PK.SPARK, n: 7, color: ["#fff3b0", "#ffb347"], angle: f.v, spread: 0.7, speed: [200, 420], life: [0.08, 0.2], size: [1.5, 2.5], add: true, drag: 4 });
      P.burst(f.x, f.y, { k: PK.SMOKE, n: 4, color: "#9aa3b5", angle: f.v, spread: 1.2, speed: [20, 70], life: [0.4, 0.8], size: [5, 9], end: 2.2, drag: 2 });
      sfx.play("shoot");
      rc.shake(2.5);
      break;
    case "ric":
      P.burst(f.x, f.y, { k: PK.SPARK, n: 5, color: ["#ffe58a", "#ffffff"], speed: [80, 220], life: [0.1, 0.25], size: [1.2, 2], add: true, drag: 5 });
      sfx.play("ric");
      break;
    case "puff":
      P.burst(f.x, f.y, { k: PK.SMOKE, n: 6, color: "#8a93a6", speed: [10, 50], life: [0.3, 0.6], size: [3, 6], end: 2 });
      sfx.play("puff");
      break;
    case "boom": {
      P.burst(f.x, f.y, { k: PK.GLOW, n: 1, color: "#ff9a3c", size: [160, 160], life: [0.35, 0.35], speed: [0, 0], add: true, end: 0.3 });
      P.burst(f.x, f.y, { k: PK.DOT, n: 42, color: ["#ffd36b", "#ff8a2a", "#ff5a1f", "#fff1c1"], speed: [60, 340], life: [0.3, 0.8], size: [3, 7], add: true, drag: 3.5 });
      P.burst(f.x, f.y, { k: PK.SMOKE, n: 22, color: ["#3a3f4b", "#555b69", "#2a2d35"], speed: [20, 120], life: [0.8, 1.8], size: [8, 16], end: 2.5, drag: 2.2 });
      P.burst(f.x, f.y, { k: PK.DEBRIS, n: 16, color: [col, shade(col, -0.4), "#2b2f38"], speed: [120, 380], life: [0.6, 1.2], size: [3, 7], drag: 2.5, vr: 16, end: 1 });
      P.ring(f.x, f.y, "#ffffff", 130, 0.4, 6);
      P.text(f.x, f.y - 40, "بوم!", "#ffd36b", 30);
      const dec = paintLayer(rc, "tk-dec");
      const sg = dec.g.createRadialGradient(f.x, f.y, 0, f.x, f.y, 56);
      sg.addColorStop(0, "rgba(0,0,0,0.55)");
      sg.addColorStop(0.6, "rgba(10,8,6,0.3)");
      sg.addColorStop(1, "rgba(0,0,0,0)");
      dec.g.fillStyle = sg;
      dec.g.beginPath();
      dec.g.arc(f.x, f.y, 56, 0, TAU);
      dec.g.fill();
      sfx.play("boom");
      rc.shake(16);
      break;
    }
  }
}

function icon(ctx: CanvasRenderingContext2D, s: number, t: number) {
  ctx.save();
  ctx.translate(s / 2, s / 2);
  ctx.scale(s / 110, s / 110);
  const gl = ctx.createRadialGradient(26, -26, 2, 26, -26, 42);
  gl.addColorStop(0, "rgba(255,230,140,0.95)");
  gl.addColorStop(1, "rgba(255,110,40,0)");
  ctx.fillStyle = gl;
  ctx.beginPath();
  ctx.arc(26, -26, 42, 0, TAU);
  ctx.fill();
  const p = (t * 0.9) % 1;
  const bx = 2 + p * 40;
  const by = -2 - p * 40;
  ctx.strokeStyle = "rgba(255,240,200,0.8)";
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(bx - 12, by + 12);
  ctx.lineTo(bx, by);
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(bx, by, 4, 0, TAU);
  ctx.fill();
  ctx.scale(1.5, 1.5);
  drawTank(ctx, { x: -10, y: 10, a: -Math.PI / 4 + Math.sin(t * 1.5) * 0.1, rc: p < 0.15 ? 1 - p / 0.15 : 0, tr: t * 30, alive: true }, "#ff3d5a");
  ctx.restore();
}

const tanks: GameDef = {
  id: "tanks",
  name: "نبرد تانک‌ها",
  tagline: "گلوله‌ها کمانه می‌کنند؛ آخرین تانک برنده است!",
  howTo: ["تانک خودش حرکت می‌کند و خودکار شلیک می‌کند", "دکمه ۱: فرمان چپ • دکمه ۲: فرمان راست", "گلوله‌ها کوتاه‌عمرند و به تانک خودت آسیب نمی‌زنند"],
  accent: "#ff5d3a",
  init,
  step,
  result: (s: S) => (s.done ? { winner: s.winner } : null),
  render,
  onFx,
  pos: (s: S, i: number) => (s.tanks[i] ? { x: s.tanks[i].x, y: s.tanks[i].y - 6 } : null),
  icon,
};

export default tanks;
