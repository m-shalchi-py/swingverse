import type { GameDef, PlayerInfo, PlayerInput, RenderCtx, SimCtx, FxEvent } from "../types";
import { ARENA, W, H, TAU, shade, mix, rgba } from "../util";
import { layer, paintLayer, txt } from "../draw";
import { PK, sfx, glowSprite } from "../fx";

interface Sn { x: number; y: number; a: number; alive: boolean; gap: number; gt: number }
interface S {
  seed: number;
  t: number;
  st: number;
  sn: Sn[];
  _trails: number[][];
  done: boolean;
  winner: number;
  $own?: Int8Array;
  $tk?: Int32Array;
  $sent?: number[];
}

const R = 4;
const CELL = 4;
const COLS = Math.ceil(ARENA.w / CELL);
const ROWS = Math.ceil(ARENA.h / CELL);
const BRK = -1;
const BG = "#070b1c";
const NOIN: PlayerInput = { down: false, tap: false, b: false, bTap: false };
const r1 = (v: number) => Math.round(v * 10) / 10;

function init(players: PlayerInfo[], ctx: SimCtx): S {
  const sn: Sn[] = [];
  const cx = ARENA.x + ARENA.w / 2;
  const cy = ARENA.y + ARENA.h / 2;
  for (let i = 0; i < players.length; i++) {
    let x = cx;
    let y = cy;
    for (let tries = 0; tries < 300; tries++) {
      x = ARENA.x + 170 + ctx.rand() * (ARENA.w - 340);
      y = ARENA.y + 130 + ctx.rand() * (ARENA.h - 260);
      if (sn.every((o) => Math.hypot(o.x - x, o.y - y) > 250)) break;
    }
    sn.push({ x, y, a: Math.atan2(cy - y, cx - x) + (ctx.rand() - 0.5) * 1.1, alive: true, gap: 0, gt: 1.6 + ctx.rand() * 1.6 });
  }
  return {
    seed: Math.floor(ctx.rand() * 1e9),
    t: 0,
    st: 0,
    sn,
    _trails: sn.map((q) => [r1(q.x), r1(q.y)]),
    done: false,
    winner: -1,
    $own: new Int8Array(COLS * ROWS),
    $tk: new Int32Array(COLS * ROWS),
    $sent: sn.map(() => 0),
  };
}

function step(s: S, inputs: PlayerInput[], dt: number, ctx: SimCtx) {
  s.t += dt;
  s.st++;
  if (!s.$own || !s.$tk) return;
  const own = s.$own;
  const tk = s.$tk;
  const sp = Math.min(210, 135 + s.t * 2.4);
  s.sn.forEach((q, i) => {
    if (!q.alive) return;
    const inp = inputs[i] ?? NOIN;
    const turn = (inp.b ? 1 : 0) - (inp.down ? 1 : 0);
    if (turn !== 0) q.a += turn * 3.25 * dt;
    if (q.a > Math.PI) q.a -= TAU;
    q.x += Math.cos(q.a) * sp * dt;
    q.y += Math.sin(q.a) * sp * dt;
    q.gt -= dt;
    if (q.gt <= 0) {
      if (q.gap) {
        q.gap = 0;
        q.gt = 1.4 + Math.random() * 1.8;
      } else {
        q.gap = 1;
        q.gt = 0.2 + Math.random() * 0.08;
        s._trails[i].push(BRK, BRK);
      }
    }
    const hx = q.x + Math.cos(q.a) * (R + 1.5);
    const hy = q.y + Math.sin(q.a) * (R + 1.5);
    let dead = hx < ARENA.x + 1 || hx > ARENA.x + ARENA.w - 1 || hy < ARENA.y + 1 || hy > ARENA.y + ARENA.h - 1;
    if (!dead && !q.gap) {
      const ci = Math.floor((hx - ARENA.x) / CELL);
      const cj = Math.floor((hy - ARENA.y) / CELL);
      const idx = cj * COLS + ci;
      const o = own[idx];
      if (o && (o - 1 !== i || s.st - tk[idx] > 14)) dead = true;
    }
    if (dead) {
      q.alive = false;
      ctx.emit("die", q.x, q.y, i);
      return;
    }
    if (!q.gap) {
      const x0 = Math.floor((q.x - R - ARENA.x) / CELL);
      const x1 = Math.floor((q.x + R - ARENA.x) / CELL);
      const y0 = Math.floor((q.y - R - ARENA.y) / CELL);
      const y1 = Math.floor((q.y + R - ARENA.y) / CELL);
      for (let cj = y0; cj <= y1; cj++)
        for (let ci = x0; ci <= x1; ci++) {
          if (ci < 0 || cj < 0 || ci >= COLS || cj >= ROWS) continue;
          const ccx = ARENA.x + ci * CELL + CELL / 2;
          const ccy = ARENA.y + cj * CELL + CELL / 2;
          if ((ccx - q.x) ** 2 + (ccy - q.y) ** 2 <= (R + 1) ** 2) {
            const idx = cj * COLS + ci;
            if (!own[idx]) {
              own[idx] = i + 1;
              tk[idx] = s.st;
            }
          }
        }
      const tr = s._trails[i];
      const lx = tr[tr.length - 2];
      const ly = tr[tr.length - 1];
      if (lx === BRK || Math.hypot(q.x - lx, q.y - ly) >= 3.5) tr.push(r1(q.x), r1(q.y));
    }
  });
  if (!s.done) {
    const alive = s.sn.filter((q) => q.alive);
    if (alive.length <= 1) {
      s.done = true;
      s.winner = alive.length === 1 ? s.sn.indexOf(alive[0]) : -1;
    }
  }
}

function snapshot(s: S, full: boolean) {
  const tr = s._trails.map((arr, i) => {
    const b = full ? 0 : s.$sent?.[i] ?? 0;
    return { b, d: arr.slice(b) };
  });
  if (!full) s.$sent = s._trails.map((a) => a.length);
  return { seed: s.seed, t: s.t, st: s.st, sn: s.sn, done: s.done, winner: s.winner, tr };
}

interface TrSnap { b: number; d: number[] }
function applySnapshot(prev: { _trails?: number[][] } | null, snap: { tr: TrSnap[] } & Record<string, unknown>) {
  const trails: number[][] =
    prev && prev._trails && prev._trails.length === snap.tr.length ? prev._trails : snap.tr.map(() => []);
  let need = false;
  snap.tr.forEach((t, i) => {
    const cur = trails[i];
    if (t.b <= cur.length) {
      for (let j = cur.length - t.b; j < t.d.length; j++) cur.push(t.d[j]);
    } else need = true;
  });
  const out: Record<string, unknown> = { ...snap, _trails: trails, needFull: need };
  delete out.tr;
  return out;
}

/* ------------------------------ render ------------------------------ */

function drawBg(g: CanvasRenderingContext2D) {
  g.fillStyle = "#03050d";
  g.fillRect(0, 0, W, H);
  const { x, y, w, h } = ARENA;
  const gr = g.createRadialGradient(x + w / 2, y + h / 2, 0, x + w / 2, y + h / 2, w * 0.65);
  gr.addColorStop(0, "#101a40");
  gr.addColorStop(1, BG);
  g.fillStyle = gr;
  g.fillRect(x, y, w, h);
  g.lineWidth = 1;
  for (let gx = x; gx <= x + w; gx += 40) {
    g.strokeStyle = (gx - x) % 160 === 0 ? "rgba(90,150,255,0.16)" : "rgba(90,150,255,0.07)";
    g.beginPath();
    g.moveTo(gx + 0.5, y);
    g.lineTo(gx + 0.5, y + h);
    g.stroke();
  }
  for (let gy = y; gy <= y + h; gy += 40) {
    g.strokeStyle = (gy - y) % 160 === 0 ? "rgba(90,150,255,0.16)" : "rgba(90,150,255,0.07)";
    g.beginPath();
    g.moveTo(x, gy + 0.5);
    g.lineTo(x + w, gy + 0.5);
    g.stroke();
  }
  g.fillStyle = "rgba(140,190,255,0.35)";
  for (let gx = x; gx <= x + w; gx += 160) for (let gy = y; gy <= y + h; gy += 160) g.fillRect(gx - 1.5, gy - 1.5, 3, 3);
  g.save();
  g.shadowColor = "#19d3e6";
  g.shadowBlur = 24;
  g.strokeStyle = "#19d3e6";
  g.lineWidth = 3;
  g.strokeRect(x - 2, y - 2, w + 4, h + 4);
  g.shadowColor = "#ff4fc8";
  g.shadowBlur = 30;
  g.strokeStyle = "rgba(255,79,200,0.55)";
  g.lineWidth = 1.5;
  g.strokeRect(x - 8, y - 8, w + 16, h + 16);
  g.restore();
  g.strokeStyle = "#e0faff";
  g.lineWidth = 4;
  const L = 34;
  for (const [cx, cy, sx, sy] of [[x - 2, y - 2, 1, 1], [x + w + 2, y - 2, -1, 1], [x - 2, y + h + 2, 1, -1], [x + w + 2, y + h + 2, -1, -1]] as const) {
    g.beginPath();
    g.moveTo(cx + sx * L, cy);
    g.lineTo(cx, cy);
    g.lineTo(cx, cy + sy * L);
    g.stroke();
  }
  const vg = g.createRadialGradient(W / 2, H / 2, 260, W / 2, H / 2, 800);
  vg.addColorStop(0, "rgba(0,0,0,0)");
  vg.addColorStop(1, "rgba(0,0,0,0.5)");
  g.fillStyle = vg;
  g.fillRect(0, 0, W, H);
}

function strokeTrail(g: CanvasRenderingContext2D, arr: number[], start: number, color: string) {
  const path = new Path2D();
  let pen = false;
  let any = false;
  for (let j = start; j + 1 < arr.length; j += 2) {
    const x = arr[j];
    const y = arr[j + 1];
    if (x < 0) {
      pen = false;
      continue;
    }
    if (!pen) {
      path.moveTo(x, y);
      pen = true;
    } else {
      path.lineTo(x, y);
      any = true;
    }
  }
  if (!any) return;
  g.lineCap = "round";
  g.lineJoin = "round";
  g.strokeStyle = mix(color, BG, 0.78);
  g.lineWidth = 15;
  g.stroke(path);
  g.strokeStyle = mix(color, BG, 0.42);
  g.lineWidth = 9;
  g.stroke(path);
  g.strokeStyle = color;
  g.lineWidth = 5.5;
  g.stroke(path);
  g.strokeStyle = shade(color, 0.62);
  g.lineWidth = 2.2;
  g.stroke(path);
}

function render(rc: RenderCtx, s: S) {
  const { ctx } = rc;
  ctx.drawImage(layer(rc, "sn-bg", drawBg), 0, 0, W, H);
  const L = paintLayer(rc, "sn-trail");
  if (L.fresh || !rc.cache.snDrawn) rc.cache.snDrawn = s._trails.map(() => 0);
  const drawn: number[] = rc.cache.snDrawn;
  s._trails.forEach((arr, i) => {
    const from = drawn[i] ?? 0;
    if (arr.length > from) {
      strokeTrail(L.g, arr, Math.max(0, from - 2), rc.players[i]?.color ?? "#ffffff");
      drawn[i] = arr.length;
    }
  });
  ctx.drawImage(L.c, 0, 0, W, H);
  s.sn.forEach((q, i) => {
    const col = rc.players[i]?.color ?? "#ffffff";
    if (!q.alive) return;
    const pulse = 1 + Math.sin(rc.time * 10 + i) * 0.08;
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = q.gap ? 0.5 : 1;
    ctx.drawImage(glowSprite(col), q.x - 26 * pulse, q.y - 26 * pulse, 52 * pulse, 52 * pulse);
    ctx.globalCompositeOperation = "source-over";
    ctx.save();
    ctx.translate(q.x, q.y);
    ctx.rotate(q.a);
    ctx.fillStyle = q.gap ? rgba(col, 0.45) : col;
    ctx.beginPath();
    ctx.moveTo(9, 0);
    ctx.lineTo(-3, -6.5);
    ctx.lineTo(-1, 0);
    ctx.lineTo(-3, 6.5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(1, 0, 3, 0, TAU);
    ctx.fill();
    ctx.restore();
    ctx.globalAlpha = 1;
    if (rc.phase === "countdown" || rc.phase === "intro") {
      ctx.save();
      ctx.strokeStyle = rgba(col, 0.8);
      ctx.setLineDash([6, 7]);
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(q.x + Math.cos(q.a) * 14, q.y + Math.sin(q.a) * 14);
      ctx.lineTo(q.x + Math.cos(q.a) * 78, q.y + Math.sin(q.a) * 78);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
      txt(ctx, rc.players[i]?.name ?? "", q.x, q.y - 26, { size: 16, weight: 800, color: col, stroke: "rgba(0,0,0,0.75)", sw: 4 });
    }
  });
}

function onFx(rc: RenderCtx, f: FxEvent) {
  if (f.k !== "die") return;
  const col = rc.players[f.c]?.color ?? "#ffffff";
  const P = rc.particles;
  P.burst(f.x, f.y, { k: PK.SPARK, n: 34, color: [col, shade(col, 0.6), "#ffffff"], speed: [120, 420], life: [0.3, 0.8], size: [1.5, 3], add: true, drag: 3 });
  P.burst(f.x, f.y, { k: PK.GLOW, n: 1, color: col, speed: [0, 0], life: [0.4, 0.4], size: [90, 90], add: true, end: 0.2 });
  P.ring(f.x, f.y, col, 90, 0.5, 5);
  P.ring(f.x, f.y, "#ffffff", 50, 0.35, 3);
  sfx.play("die");
  rc.shake(9);
}

function icon(ctx: CanvasRenderingContext2D, s: number, t: number) {
  ctx.save();
  ctx.translate(s / 2, s / 2);
  ctx.scale(s / 110, s / 110);
  const curves: [string, number][] = [["#19d3e6", 0], ["#ff4fc8", 2.2]];
  for (const [col, ph] of curves) {
    const pts: [number, number][] = [];
    for (let i = 0; i <= 40; i++) {
      const u = i / 40;
      const x = -48 + u * 90;
      const y = Math.sin(u * 5 + ph + t * 2) * 18 + (ph ? 14 : -14);
      pts.push([x, y]);
    }
    for (const [w, a] of [[12, 0.18], [6, 0.6], [2.5, 1]] as const) {
      ctx.strokeStyle = w === 2.5 ? shade(col, 0.6) : rgba(col, a);
      ctx.lineWidth = w;
      ctx.lineCap = "round";
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
    }
    const [hx, hy] = pts[pts.length - 1];
    ctx.globalCompositeOperation = "lighter";
    ctx.drawImage(glowSprite(col), hx - 16, hy - 16, 32, 32);
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(hx, hy, 4, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

const snake: GameDef = {
  id: "snake",
  name: "مارهای نئونی",
  tagline: "به هیچ ردی نخور؛ آخرین مار زنده برنده است!",
  howTo: ["دکمه ۱ (نگه دار): پیچیدن به چپ", "دکمه ۲ (نگه دار): پیچیدن به راست", "مار همیشه جلو می‌رود؛ از ردها و دیوارها دور بمان"],
  accent: "#19d3e6",
  init,
  step,
  result: (s: S) => (s.done ? { winner: s.winner } : null),
  snapshot,
  applySnapshot,
  render,
  onFx,
  pos: (s: S, i: number) => (s.sn[i] ? { x: s.sn[i].x, y: s.sn[i].y } : null),
  icon,
};

export default snake;
