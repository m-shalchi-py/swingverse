import type { GameDef, PlayerInfo, PlayerInput, RenderCtx, SimCtx, FxEvent } from "../types";
import { W, H, TAU, lerp, shade, rgba, seeded, fa } from "../util";
import { layer, paintLayer, rrPath, txt, makeCanvas } from "../draw";
import { PK, sfx } from "../fx";

interface Car { x: number; y: number; a: number; vx: number; vy: number; ti: number; prog: number; lap: number; fin: number; off: number; dr: number; sp: number }
interface S { tk: number; seed: number; t: number; cars: Car[]; done: boolean; winner: number; order: number[] }
interface Track { n: number; xs: Float32Array; ys: Float32Array; nx: Float32Array; ny: Float32Array; start: number }

const LAPS = 3;
const HW = 60;
const CR = 16;
const CX = 640;
const CY = 394;
const SPECS = [
  { a: 505, b: 226, p: 4 },
  { a: 510, b: 232, p: 2.5 },
  { a: 500, b: 222, p: 5.5 },
];
const NOIN: PlayerInput = { down: false, tap: false, b: false, bTap: false };
const tracks: (Track | undefined)[] = [];

function getTrack(i: number): Track {
  const cached = tracks[i];
  if (cached) return cached;
  const { a, b, p } = SPECS[i] ?? SPECS[0];
  const M = 2400;
  const px: number[] = [];
  const py: number[] = [];
  for (let j = 0; j < M; j++) {
    const th = (j / M) * TAU;
    const c = Math.cos(th);
    const s = Math.sin(th);
    px.push(CX + a * Math.sign(c) * Math.pow(Math.abs(c), 2 / p));
    py.push(CY + b * Math.sign(s) * Math.pow(Math.abs(s), 2 / p));
  }
  const cum = [0];
  for (let j = 1; j <= M; j++) cum.push(cum[j - 1] + Math.hypot(px[j % M] - px[j - 1], py[j % M] - py[j - 1]));
  const total = cum[M];
  const N = 640;
  const xs = new Float32Array(N);
  const ys = new Float32Array(N);
  let k = 0;
  for (let i2 = 0; i2 < N; i2++) {
    const target = (i2 / N) * total;
    while (k < M - 1 && cum[k + 1] < target) k++;
    const f = (target - cum[k]) / Math.max(1e-6, cum[k + 1] - cum[k]);
    xs[i2] = lerp(px[k], px[(k + 1) % M], f);
    ys[i2] = lerp(py[k], py[(k + 1) % M], f);
  }
  const nx = new Float32Array(N);
  const ny = new Float32Array(N);
  let start = 0;
  let bd = Infinity;
  for (let i2 = 0; i2 < N; i2++) {
    const tx = xs[(i2 + 1) % N] - xs[(i2 - 1 + N) % N];
    const ty = ys[(i2 + 1) % N] - ys[(i2 - 1 + N) % N];
    const l = Math.hypot(tx, ty) || 1;
    nx[i2] = -ty / l;
    ny[i2] = tx / l;
    const d = Math.hypot(xs[i2] - CX, ys[i2] - (CY + b));
    if (d < bd) {
      bd = d;
      start = i2;
    }
  }
  const t: Track = { n: N, xs, ys, nx, ny, start };
  tracks[i] = t;
  return t;
}

function init(players: PlayerInfo[], ctx: SimCtx): S {
  const tk = Math.floor(ctx.rand() * SPECS.length);
  const T = getTrack(tk);
  const cars = players.map((_, i) => {
    const back = 3 + Math.floor(i / 2) * 11;
    const idx = (T.start - back + T.n) % T.n;
    const lat = (i % 2 === 0 ? -1 : 1) * 24;
    const nxt = (idx + 1) % T.n;
    return {
      x: T.xs[idx] + T.nx[idx] * lat,
      y: T.ys[idx] + T.ny[idx] * lat,
      a: Math.atan2(T.ys[nxt] - T.ys[idx], T.xs[nxt] - T.xs[idx]),
      vx: 0, vy: 0, ti: idx, prog: -back, lap: 0, fin: -1, off: 0, dr: 0, sp: 0,
    };
  });
  return { tk, seed: Math.floor(ctx.rand() * 1e9), t: 0, cars, done: false, winner: -1, order: [] };
}

function step(s: S, inputs: PlayerInput[], dt: number, ctx: SimCtx) {
  s.t += dt;
  const T = getTrack(s.tk);
  s.cars.forEach((c, i) => {
    const inp = inputs[i] ?? NOIN;
    const steer = (inp.b ? 1 : 0) - (inp.down ? 1 : 0);
    if (steer !== 0) c.a += steer * 2.75 * dt;
    if (c.a > Math.PI) c.a -= TAU;
    const fx = Math.cos(c.a);
    const fy = Math.sin(c.a);
    let fwd = c.vx * fx + c.vy * fy;
    let side = -c.vx * fy + c.vy * fx;
    const vmax = c.off ? 150 : 335;
    if (fwd < vmax) fwd = Math.min(vmax, fwd + (c.off ? 200 : 300) * dt);
    else fwd = Math.max(vmax, fwd - 420 * dt);
    side *= Math.exp(-(c.off ? 4 : 6.5) * dt);
    c.vx = fx * fwd - fy * side;
    c.vy = fy * fwd + fx * side;
    c.dr = Math.min(1, Math.abs(side) / 110);
    c.sp = fwd;
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    if (c.x < 24) { c.x = 24; c.vx = Math.abs(c.vx) * 0.3; }
    if (c.x > W - 24) { c.x = W - 24; c.vx = -Math.abs(c.vx) * 0.3; }
    if (c.y < 74) { c.y = 74; c.vy = Math.abs(c.vy) * 0.3; }
    if (c.y > H - 16) { c.y = H - 16; c.vy = -Math.abs(c.vy) * 0.3; }
    let best = c.ti;
    let bd = Infinity;
    for (let k = -14; k <= 14; k++) {
      const j = (c.ti + k + T.n) % T.n;
      const d = (T.xs[j] - c.x) ** 2 + (T.ys[j] - c.y) ** 2;
      if (d < bd) { bd = d; best = j; }
    }
    if (bd > (HW + 40) ** 2) {
      for (let j = 0; j < T.n; j += 2) {
        const d = (T.xs[j] - c.x) ** 2 + (T.ys[j] - c.y) ** 2;
        if (d < bd) { bd = d; best = j; }
      }
    }
    let delta = best - c.ti;
    if (delta > T.n / 2) delta -= T.n;
    if (delta < -T.n / 2) delta += T.n;
    if (Math.abs(delta) > 20) delta = 0;
    c.prog += delta;
    c.ti = best;
    c.off = Math.sqrt(bd) > HW ? 1 : 0;
    const laps = Math.floor(c.prog / T.n);
    if (laps > c.lap) {
      c.lap = laps;
      if (c.lap >= LAPS && c.fin < 0) {
        c.fin = s.t;
        s.order.push(i);
        ctx.emit("finish", c.x, c.y, i, s.order.length);
      } else if (c.fin < 0) ctx.emit("lap", c.x, c.y, i, c.lap);
    }
  });
  for (let i = 0; i < s.cars.length; i++)
    for (let j = i + 1; j < s.cars.length; j++) {
      const a = s.cars[i];
      const b = s.cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.01 && d < CR * 2) {
        const nx = dx / d;
        const ny = dy / d;
        const o = (CR * 2 - d) / 2;
        a.x -= nx * o; a.y -= ny * o; b.x += nx * o; b.y += ny * o;
        const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (rv < 0) {
          const jj = -rv * 0.9;
          a.vx -= nx * jj; a.vy -= ny * jj; b.vx += nx * jj; b.vy += ny * jj;
          if (-rv > 80) ctx.emit("bump", (a.x + b.x) / 2, (a.y + b.y) / 2, -1, -rv);
        }
      }
    }
  if (!s.done) {
    if (s.order.length) {
      s.done = true;
      s.winner = s.order[0];
    } else if (s.t > 85) {
      s.done = true;
      let bi = 0;
      s.cars.forEach((c, i) => { if (c.prog > s.cars[bi].prog) bi = i; });
      s.winner = bi;
    }
  }
}

/* ------------------------------ render ------------------------------ */

function trackPath(T: Track, off = 0): Path2D {
  const p = new Path2D();
  for (let i = 0; i <= T.n; i++) {
    const j = i % T.n;
    const x = T.xs[j] + T.nx[j] * off;
    const y = T.ys[j] + T.ny[j] * off;
    if (i === 0) p.moveTo(x, y);
    else p.lineTo(x, y);
  }
  p.closePath();
  return p;
}

function nearTrack(T: Track, x: number, y: number, r: number) {
  for (let j = 0; j < T.n; j += 4) if ((T.xs[j] - x) ** 2 + (T.ys[j] - y) ** 2 < r * r) return true;
  return false;
}

function drawTree(g: CanvasRenderingContext2D, x: number, y: number, r: number, R: () => number) {
  g.fillStyle = "rgba(0,0,0,0.28)";
  g.beginPath();
  g.ellipse(x + r * 0.35, y + r * 0.45, r * 1.05, r * 0.9, 0, 0, TAU);
  g.fill();
  const base = R() < 0.5 ? "#2e7d32" : "#33691e";
  const gr = g.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
  gr.addColorStop(0, shade(base, 0.35));
  gr.addColorStop(1, shade(base, -0.35));
  g.fillStyle = gr;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
  for (let i = 0; i < 4; i++) {
    const a = R() * TAU;
    const rr = r * (0.35 + R() * 0.2);
    const ox = x + Math.cos(a) * r * 0.45;
    const oy = y + Math.sin(a) * r * 0.45;
    const g2 = g.createRadialGradient(ox - rr * 0.3, oy - rr * 0.3, 1, ox, oy, rr);
    g2.addColorStop(0, shade(base, 0.45));
    g2.addColorStop(1, rgba(shade(base, -0.1), 0));
    g.fillStyle = g2;
    g.beginPath();
    g.arc(ox, oy, rr, 0, TAU);
    g.fill();
  }
}

function drawBg(g: CanvasRenderingContext2D, s: S, players: PlayerInfo[]) {
  const T = getTrack(s.tk);
  const R = seeded(s.seed + 3);
  const gg = g.createLinearGradient(0, 0, 0, H);
  gg.addColorStop(0, "#3f9d4b");
  gg.addColorStop(1, "#2b7a37");
  g.fillStyle = gg;
  g.fillRect(0, 0, W, H);
  g.save();
  g.translate(W / 2, H / 2);
  g.rotate(-0.35);
  for (let i = -30; i < 30; i++) {
    g.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.045)" : "rgba(0,0,0,0.035)";
    g.fillRect(i * 46, -1000, 46, 2000);
  }
  g.restore();
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = R() < 0.5 ? "rgba(20,60,20,0.25)" : "rgba(180,230,140,0.12)";
    g.fillRect(R() * W, R() * H, 2, 2);
  }
  for (let i = 0; i < 70; i++) {
    g.fillStyle = ["#ffe066", "#ffffff", "#ff8fab"][Math.floor(R() * 3)];
    g.beginPath();
    g.arc(R() * W, 80 + R() * (H - 80), 1.6, 0, TAU);
    g.fill();
  }
  // grandstand at top
  const gs = g.createLinearGradient(0, 0, 0, 70);
  gs.addColorStop(0, "#2a2f3d");
  gs.addColorStop(1, "#3b4252");
  g.fillStyle = gs;
  g.fillRect(0, 0, W, 66);
  for (let row = 0; row < 4; row++)
    for (let x = 6 + (row % 2) * 6; x < W; x += 12) {
      g.fillStyle = ["#ff3d5a", "#2f8bff", "#ffc21a", "#22d36b", "#ffffff", "#a855f7", "#ff7a1a"][Math.floor(R() * 7)];
      g.beginPath();
      g.arc(x, 10 + row * 14, 4, 0, TAU);
      g.fill();
    }
  g.fillStyle = "#c9ced8";
  g.fillRect(0, 62, W, 5);
  for (let x = 0; x < W; x += 80) {
    g.fillStyle = ["#e0262f", "#1d4ed8", "#f59e0b", "#059669"][Math.floor(x / 80) % 4];
    g.fillRect(x + 4, 67, 72, 9);
  }
  const path = trackPath(T);
  g.lineJoin = "round";
  g.strokeStyle = "rgba(0,0,0,0.13)";
  g.lineWidth = HW * 2 + 46;
  g.stroke(path);
  g.strokeStyle = "#f4f4f4";
  g.lineWidth = HW * 2 + 18;
  g.stroke(path);
  g.setLineDash([18, 18]);
  g.strokeStyle = "#e0262f";
  g.stroke(path);
  g.setLineDash([]);
  g.strokeStyle = "#3c4048";
  g.lineWidth = HW * 2;
  g.stroke(path);
  const nc = makeCanvas(128, 128);
  const ng = nc.getContext("2d")!;
  for (let i = 0; i < 1400; i++) {
    const v = Math.floor(R() * 90 + 40);
    ng.fillStyle = `rgba(${v},${v},${v + 6},0.35)`;
    ng.fillRect(R() * 128, R() * 128, 1.5, 1.5);
  }
  const pat = g.createPattern(nc, "repeat");
  if (pat) {
    g.strokeStyle = pat;
    g.lineWidth = HW * 2;
    g.stroke(path);
  }
  g.strokeStyle = "rgba(0,0,0,0.16)";
  g.lineWidth = 34;
  g.stroke(trackPath(T, 18));
  g.strokeStyle = "rgba(255,255,255,0.85)";
  g.lineWidth = 3;
  g.stroke(trackPath(T, HW - 5));
  g.stroke(trackPath(T, -(HW - 5)));
  g.setLineDash([26, 30]);
  g.strokeStyle = "rgba(255,255,255,0.28)";
  g.lineWidth = 3;
  g.stroke(path);
  g.setLineDash([]);
  // start line
  const st = T.start;
  const ang = Math.atan2(T.ys[(st + 1) % T.n] - T.ys[st], T.xs[(st + 1) % T.n] - T.xs[st]);
  g.save();
  g.translate(T.xs[st], T.ys[st]);
  g.rotate(ang);
  const sq = 10;
  for (let r = 0; r < 2; r++)
    for (let c = -6; c < 6; c++) {
      g.fillStyle = (r + c) % 2 === 0 ? "#ffffff" : "#111111";
      g.fillRect(r * sq - sq, c * sq, sq, sq);
    }
  g.strokeStyle = "rgba(255,255,255,0.75)";
  g.lineWidth = 2.5;
  for (let i = 0; i < 4; i++) {
    const bx = -(3 + Math.floor(i / 2) * 11) * 4.8 - 18;
    const by = (i % 2 === 0 ? 1 : -1) * 24;
    g.beginPath();
    g.moveTo(bx - 14, by - 14);
    g.lineTo(bx + 14, by - 14);
    g.lineTo(bx + 14, by + 14);
    g.lineTo(bx - 14, by + 14);
    g.stroke();
  }
  g.restore();
  // tire stacks at outer corners
  const spec = SPECS[s.tk] ?? SPECS[0];
  for (const [cx, cy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
    let bi = 0;
    let bv = -Infinity;
    for (let j = 0; j < T.n; j++) {
      const v = (cx * (T.xs[j] - CX)) / spec.a + (cy * (T.ys[j] - CY)) / spec.b;
      if (v > bv) {
        bv = v;
        bi = j;
      }
    }
    const ox = T.xs[bi] - T.nx[bi] * (HW + 44);
    const oy = T.ys[bi] - T.ny[bi] * (HW + 44);
    const tnx = T.ny[bi];
    const tny = -T.nx[bi];
    for (let i = -3; i <= 3; i++) {
      const tx = ox + i * 13 * tnx;
      const ty = oy + i * 13 * tny;
      if (ty < 84 || ty > H - 10 || tx < 10 || tx > W - 10) continue;
      g.fillStyle = "#16171b";
      g.beginPath();
      g.arc(tx, ty, 7, 0, TAU);
      g.fill();
      g.strokeStyle = i % 2 === 0 ? "#e0262f" : "#f5f5f5";
      g.lineWidth = 2.5;
      g.beginPath();
      g.arc(tx, ty, 5, 0, TAU);
      g.stroke();
    }
  }
  // trees
  for (let i = 0; i < 110; i++) {
    const x = 20 + R() * (W - 40);
    const y = 92 + R() * (H - 100);
    const r = 14 + R() * 14;
    if (nearTrack(T, x, y, HW + 30 + r)) continue;
    if (x > 440 && x < 840 && y > 280 && y < 510) continue;
    drawTree(g, x, y, r, R);
  }
  // infield board base
  g.save();
  g.shadowColor = "rgba(0,0,0,0.45)";
  g.shadowBlur = 20;
  g.shadowOffsetY = 8;
  rrPath(g, CX - 185, CY - 95, 370, 190, 22);
  g.fillStyle = "rgba(10,14,30,0.82)";
  g.fill();
  g.restore();
  rrPath(g, CX - 185, CY - 95, 370, 190, 22);
  g.strokeStyle = "rgba(255,255,255,0.22)";
  g.lineWidth = 2;
  g.stroke();
  void players;
}

function drawCar(ctx: CanvasRenderingContext2D, c: { x: number; y: number; a: number }, color: string, glow = false) {
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.rotate(c.a);
  ctx.fillStyle = "rgba(0,0,0,0.38)";
  rrPath(ctx, -19, -8, 42, 22, 8);
  ctx.fill();
  ctx.fillStyle = "#111215";
  for (const [wx, wy] of [[-13, -12.5], [9, -12.5], [-13, 7.5], [9, 7.5]] as const) {
    rrPath(ctx, wx, wy, 10, 5, 2);
    ctx.fill();
  }
  if (glow) {
    ctx.shadowColor = color;
    ctx.shadowBlur = 16;
  }
  const bg = ctx.createLinearGradient(0, -11, 0, 11);
  bg.addColorStop(0, shade(color, 0.35));
  bg.addColorStop(0.5, color);
  bg.addColorStop(1, shade(color, -0.45));
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.moveTo(-21, -9);
  ctx.lineTo(10, -10.5);
  ctx.quadraticCurveTo(23, -8, 23, 0);
  ctx.quadraticCurveTo(23, 8, 10, 10.5);
  ctx.lineTo(-21, 9);
  ctx.quadraticCurveTo(-23, 0, -21, -9);
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = shade(color, -0.7);
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.88)";
  ctx.fillRect(-21, -2.6, 44, 1.6);
  ctx.fillRect(-21, 1.0, 44, 1.6);
  const wg = ctx.createLinearGradient(-2, -7, 8, 7);
  wg.addColorStop(0, "#9fd0ff");
  wg.addColorStop(0.5, "#1f3550");
  wg.addColorStop(1, "#0d1726");
  ctx.fillStyle = wg;
  rrPath(ctx, -1, -7, 9, 14, 3);
  ctx.fill();
  ctx.fillStyle = shade(color, -0.25);
  rrPath(ctx, -11, -6.5, 9.5, 13, 3);
  ctx.fill();
  ctx.fillStyle = "#1a2638";
  rrPath(ctx, -15, -6, 3.5, 12, 1.5);
  ctx.fill();
  ctx.fillStyle = "#fff8c2";
  ctx.fillRect(19, -7.5, 3, 3);
  ctx.fillRect(19, 4.5, 3, 3);
  ctx.fillStyle = "#ff3030";
  ctx.fillRect(-22, -7.5, 2.2, 3.4);
  ctx.fillRect(-22, 4.1, 2.2, 3.4);
  ctx.fillStyle = "#15171c";
  rrPath(ctx, -25.5, -11, 4, 22, 1.5);
  ctx.fill();
  ctx.restore();
}

function render(rc: RenderCtx, s: S) {
  const { ctx } = rc;
  ctx.drawImage(layer(rc, "rc-bg", (g) => drawBg(g, s, rc.players)), 0, 0, W, H);
  const sk = paintLayer(rc, "rc-skid");
  const last: ({ lx: number; ly: number; rx: number; ry: number } | undefined)[] = (rc.cache.rcLast ??= []);
  s.cars.forEach((c, i) => {
    const ca = Math.cos(c.a);
    const sa = Math.sin(c.a);
    const lx = c.x - ca * 12 + sa * 9;
    const ly = c.y - sa * 12 - ca * 9;
    const rx = c.x - ca * 12 - sa * 9;
    const ry = c.y - sa * 12 + ca * 9;
    const lp = last[i];
    if (lp && Math.hypot(lx - lp.lx, ly - lp.ly) < 40 && (c.dr > 0.35 || c.off)) {
      sk.g.strokeStyle = c.off ? "rgba(92,62,30,0.28)" : `rgba(18,18,20,${0.18 + c.dr * 0.25})`;
      sk.g.lineWidth = c.off ? 5 : 3.5;
      sk.g.lineCap = "round";
      sk.g.beginPath();
      sk.g.moveTo(lp.lx, lp.ly);
      sk.g.lineTo(lx, ly);
      sk.g.moveTo(lp.rx, lp.ry);
      sk.g.lineTo(rx, ry);
      sk.g.stroke();
    }
    last[i] = { lx, ly, rx, ry };
    if (rc.phase === "play") {
      if (c.dr > 0.5 && !c.off && Math.random() < rc.dt * 30)
        rc.particles.burst(lx, ly, { k: PK.SMOKE, n: 1, color: ["#e5e7eb", "#cbd5e1"], speed: [5, 30], life: [0.4, 0.9], size: [4, 7], end: 2.5, drag: 2 });
      if (c.off && Math.abs(c.sp) > 60 && Math.random() < rc.dt * 40)
        rc.particles.burst(rx, ry, { k: PK.DOT, n: 2, color: ["#6b4f2a", "#3f7d2f", "#8a6a3a"], speed: [30, 110], angle: c.a + Math.PI, spread: 1.4, life: [0.25, 0.5], size: [1.5, 3], drag: 3 });
    }
  });
  ctx.drawImage(sk.c, 0, 0, W, H);
  const order = s.cars.map((c, i) => ({ c, i })).sort((a, b) => a.c.y - b.c.y);
  for (const { c, i } of order) drawCar(ctx, c, rc.players[i]?.color ?? "#888888");
}

function hud(rc: RenderCtx, s: S) {
  const { ctx } = rc;
  const ranks = s.cars
    .map((c, i) => ({ c, i }))
    .sort((a, b) => {
      if (a.c.fin >= 0 && b.c.fin >= 0) return a.c.fin - b.c.fin;
      if (a.c.fin >= 0) return -1;
      if (b.c.fin >= 0) return 1;
      return b.c.prog - a.c.prog;
    });
  txt(ctx, "رده‌بندی مسابقه", CX, CY - 70, { size: 20, weight: 900, color: "#ffd166" });
  ranks.forEach((r, k) => {
    const y = CY - 32 + k * 34;
    const p = rc.players[r.i];
    const col = p?.color ?? "#ffffff";
    rrPath(ctx, CX - 165, y - 14, 330, 28, 14);
    ctx.fillStyle = k === 0 ? "rgba(255,209,102,0.16)" : "rgba(255,255,255,0.06)";
    ctx.fill();
    txt(ctx, fa(k + 1), CX + 148, y + 1, { size: 18, weight: 900, color: k === 0 ? "#ffd166" : "#cbd5e1" });
    ctx.beginPath();
    ctx.arc(CX + 122, y, 8, 0, TAU);
    ctx.fillStyle = col;
    ctx.fill();
    txt(ctx, p?.name ?? "", CX + 105, y + 1, { size: 16, weight: 700, align: "right", color: "#ffffff", maxW: 140 });
    const lapTxt = r.c.fin >= 0 ? "پایان ✓" : `دور ${fa(Math.min(LAPS, Math.max(1, r.c.lap + 1)))}/${fa(LAPS)}`;
    txt(ctx, lapTxt, CX - 150, y + 1, { size: 15, weight: 800, align: "left", color: r.c.fin >= 0 ? "#4ade80" : "#e2e8f0" });
  });
}

function onFx(rc: RenderCtx, f: FxEvent) {
  const P = rc.particles;
  const col = f.c >= 0 ? rc.players[f.c]?.color ?? "#ffffff" : "#ffffff";
  switch (f.k) {
    case "lap":
      P.text(f.x, f.y - 30, f.v === LAPS - 1 ? "دور آخر!" : `دور ${fa(f.v + 1)}`, col, 26);
      P.ring(f.x, f.y, col, 60, 0.5, 4);
      sfx.play("lap");
      break;
    case "finish":
      P.burst(f.x, f.y, { k: PK.CONFETTI, n: 60, color: ["#ff3d5a", "#2f8bff", "#22d36b", "#ffc21a", "#ffffff"], speed: [80, 320], life: [1, 2], size: [3, 6], drag: 1.5, vr: 12, end: 1 });
      P.text(f.x, f.y - 36, "پایان!", "#ffd166", 34);
      sfx.play("finish");
      rc.shake(6);
      break;
    case "bump":
      P.burst(f.x, f.y, { k: PK.SPARK, n: 8, color: ["#fff1a8", "#ffffff"], speed: [80, 260], life: [0.1, 0.3], size: [1.5, 2.5], add: true, drag: 4 });
      sfx.play("bump", Math.min(1, f.v / 300));
      rc.shake(Math.min(6, f.v / 60));
      break;
  }
}

function icon(ctx: CanvasRenderingContext2D, s: number, t: number) {
  ctx.save();
  ctx.translate(s / 2, s / 2);
  ctx.scale(s / 110, s / 110);
  ctx.save();
  ctx.translate(18, -18);
  ctx.rotate(0.15 + Math.sin(t * 3) * 0.08);
  ctx.fillStyle = "#cbd5e1";
  ctx.fillRect(-2, -28, 3, 52);
  for (let r = 0; r < 4; r++)
    for (let c = 0; c < 5; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? "#ffffff" : "#111111";
      const wv = Math.sin(t * 6 + c * 0.8) * 2;
      ctx.fillRect(1 + c * 7, -28 + r * 7 + wv, 7, 7);
    }
  ctx.restore();
  ctx.strokeStyle = "rgba(255,255,255,0.6)";
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  for (let i = 0; i < 3; i++) {
    const o = ((t * 80 + i * 25) % 60) - 10;
    ctx.beginPath();
    ctx.moveTo(-48 - o * 0.3, 14 + i * 9 - 6);
    ctx.lineTo(-30 - o * 0.3, 14 + i * 9 - 6);
    ctx.stroke();
  }
  ctx.scale(1.9, 1.9);
  drawCar(ctx, { x: -2, y: 8, a: -0.12 + Math.sin(t * 2) * 0.06 }, "#2f8bff");
  ctx.restore();
}

const racing: GameDef = {
  id: "racing",
  name: "مسابقه ماشین‌ها",
  tagline: "سه دور دور پیست؛ اولین نفری که برسد برنده است!",
  howTo: ["دکمه ۱ (نگه دار): فرمان به چپ", "دکمه ۲ (نگه دار): فرمان به راست", "گاز خودکار است؛ از پیست خارج شوی کُند می‌شوی!"],
  accent: "#2f8bff",
  init,
  step,
  result: (s: S) => (s.done ? { winner: s.winner } : null),
  render,
  hud,
  onFx,
  pos: (s: S, i: number) => (s.cars[i] ? { x: s.cars[i].x, y: s.cars[i].y } : null),
  icon,
};

export default racing;
