import type { GameDef, PlayerInfo, PlayerInput, RenderCtx, SimCtx, FxEvent } from "../types";
import { W, H, TAU, clamp, shade, rgba, seeded, fa } from "../util";
import { layer, txt, rrPath, drawStick, poseRun, poseJump, type Pose } from "../draw";
import { PK, sfx } from "../fx";

interface Jm { y: number; vy: number; alive: boolean; dt: number; sl: number; coy: number }
interface Ob { id: number; x: number; k: number; ph: number; w: number }
interface S { seed: number; t: number; d: number; sp: number; obs: Ob[]; oid: number; next: number; jm: Jm[]; done: boolean; winner: number; pat: number }

const RUN_X = 200;
const TOP = 78;
const NOIN: PlayerInput = { down: false, tap: false, b: false, bTap: false };

/** 0 hurdle, 1 crate, 2 spikes, 3 bird, 4 pit, 5 saw, 6 log, 7 low beam, 8 slime, 9 fireball */
function poseSlide(): Pose {
  return { lean: 1.15, hl: -0.5, kl: 0.4, hr: 0.62, kr: 0.35, sl: 1.45, el: 0.12, sr: 1.25, er: 0.08, bob: 17, tilt: 0.45 };
}

function hb(o: Ob, time: number): { w: number; h: number; b: number; ox: number } {
  const wob = Math.sin(time * 3.1 + o.ph);
  switch (o.k) {
    case 0: return { w: 24, h: 50, b: 0, ox: 0 };
    case 1: return { w: 52, h: 96, b: 0, ox: 0 };
    case 2: return { w: o.w || 88, h: 22, b: 0, ox: 0 };
    case 3: return { w: 48, h: 34, b: 62 + wob * 30, ox: 0 };
    case 4: return { w: o.w || 110, h: 28, b: -8, ox: 0 };
    case 5: return { w: 42, h: 42, b: 10 + (0.5 + 0.5 * Math.sin(time * 4.2 + o.ph)) * 64, ox: 0 };
    case 6: return { w: 46, h: 46, b: 0, ox: 0 };
    case 7: return { w: o.w || 92, h: 26, b: 0, ox: 0 };
    case 8: return { w: 40, h: 40, b: Math.abs(Math.sin(time * 3.6 + o.ph)) * 92, ox: 0 };
    default: return { w: 30, h: 30, b: 36 + wob * 38, ox: Math.sin(time * 5 + o.ph) * 36 };
  }
}

function add(s: S, x: number, k: number, w = 0) {
  s.obs.push({ id: ++s.oid, x, k, ph: (s.oid * 1.7) % TAU, w });
}

function spawn(s: S, ctx: SimCtx) {
  const t = s.t;
  const x = s.next;
  const r = ctx.rand();
  const hard = Math.min(1, Math.max(0, (t - 6) / 28));
  s.pat++;
  let span = 340 - hard * 110 + ctx.rand() * 90;
  if (t < 4) {
    add(s, x, 0);
    span = 480;
  } else if (r < 0.12) {
    add(s, x, 0);
    if (hard > 0.25) add(s, x + 70 + ctx.rand() * 30, 0);
    if (hard > 0.7) add(s, x + 150, 0);
  } else if (r < 0.22) {
    add(s, x, 1);
    span += 40;
  } else if (r < 0.34) {
    add(s, x, 2, 70 + hard * 50);
  } else if (r < 0.46) {
    add(s, x, 3);
    if (hard > 0.4 && ctx.rand() < 0.45) add(s, x + 160, 0);
  } else if (r < 0.56 && t > 8) {
    add(s, x, 4, 90 + hard * 70);
    span += 50;
  } else if (r < 0.66 && t > 10) {
    add(s, x, 5);
  } else if (r < 0.74) {
    add(s, x, 6);
    if (hard > 0.35) add(s, x + 80, 6);
  } else if (r < 0.84 && t > 7) {
    add(s, x, 7, 80 + hard * 40);
  } else if (r < 0.92 && t > 12) {
    add(s, x, 8);
  } else if (t > 9) {
    add(s, x, 9);
    if (hard > 0.5) add(s, x + 90, 9);
  } else add(s, x, 0);

  // Combos: jump then immediately slide, or the reverse.
  if (t > 14 && ctx.rand() < 0.35) {
    const last = s.obs[s.obs.length - 1];
    if (last && last.k !== 3 && last.k !== 7) add(s, last.x + 130, ctx.rand() < 0.5 ? 3 : 7);
    span += 40;
  }
  if (t > 20 && ctx.rand() < 0.22) {
    add(s, x + span * 0.45, 9);
  }
  s.next = x + Math.max(240, span);
}

function init(players: PlayerInfo[], ctx: SimCtx): S {
  return {
    seed: Math.floor(ctx.rand() * 1e9),
    t: 0,
    d: 0,
    sp: 360,
    obs: [],
    oid: 0,
    next: 1280,
    jm: players.map(() => ({ y: 0, vy: 0, alive: true, dt: -1, sl: 0, coy: 0 })),
    done: false,
    winner: -1,
    pat: 0,
  };
}

function step(s: S, inputs: PlayerInput[], dt: number, ctx: SimCtx) {
  s.t += dt;
  while (s.next - s.d < 2100) spawn(s, ctx);
  s.jm.forEach((j, i) => {
    if (!j.alive) return;
    const inp = inputs[i] ?? NOIN;
    const ground = j.y <= 0.001;
    if (ground) j.coy = 0.09;
    else j.coy = Math.max(0, j.coy - dt);
    const slide = inp.b && ground;
    j.sl = clamp(j.sl + (slide ? dt * 10 : -dt * 8), 0, 1);
    if ((inp.tap || inp.bTap) && j.coy > 0 && !slide) {
      j.vy = 780;
      j.y = 0.01;
      j.coy = 0;
      ctx.emit("jump", 0, 0, i);
    }
    const g = j.vy > 0 && inp.down ? 1280 : 3050;
    j.vy -= g * dt;
    j.y += j.vy * dt;
    if (j.y <= 0) {
      j.y = 0;
      j.vy = 0;
    }
    const bh = 58 - j.sl * 36;
    for (const o of s.obs) {
      const box = hb(o, s.t);
      const ox = o.x + box.ox - s.d;
      const hitX = ox < RUN_X + 13 && ox + box.w > RUN_X - 13;
      if (!hitX) continue;
      if (o.k === 4) {
        if (j.y < 16) {
          j.alive = false;
          j.dt = s.t;
          ctx.emit("crash", 0, j.y, i, o.k);
          break;
        }
        continue;
      }
      if (j.y < box.b + box.h && j.y + bh > box.b) {
        j.alive = false;
        j.dt = s.t;
        ctx.emit("crash", 0, j.y, i, o.k);
        break;
      }
    }
  });
  s.d += s.sp * dt;
  s.sp = Math.min(980, 360 + s.t * 17);
  if (s.obs.length && s.obs[0].x - s.d < -360) s.obs = s.obs.filter((o) => o.x - s.d > -360);
  if (!s.done) {
    const alive = s.jm.filter((j) => j.alive);
    if (alive.length <= 1 && s.jm.length > 1) {
      s.done = true;
      s.winner = alive.length === 1 ? s.jm.indexOf(alive[0]) : -1;
    } else if (alive.length === 0) {
      s.done = true;
      s.winner = -1;
    }
  }
}

function drawSky(g: CanvasRenderingContext2D, h: number, seed: number) {
  const R = seeded(seed + 21);
  const sk = g.createLinearGradient(0, 0, 0, h);
  sk.addColorStop(0, "#4f9cff");
  sk.addColorStop(0.7, "#a7d8ff");
  sk.addColorStop(1, "#e6f6ff");
  g.fillStyle = sk;
  g.fillRect(0, 0, W, h);
  const sg = g.createRadialGradient(1040, h * 0.28, 4, 1040, h * 0.28, h * 0.5);
  sg.addColorStop(0, "rgba(255,250,220,1)");
  sg.addColorStop(0.15, "rgba(255,240,180,0.9)");
  sg.addColorStop(1, "rgba(255,240,180,0)");
  g.fillStyle = sg;
  g.fillRect(0, 0, W, h);
  g.fillStyle = "rgba(255,255,255,0.75)";
  for (let i = 0; i < 6; i++) {
    const x = R() * W;
    const y = R() * h * 0.5;
    const s2 = h / 160;
    g.beginPath();
    g.ellipse(x, y, 46 * s2, 10 * s2, 0, 0, TAU);
    g.ellipse(x + 26 * s2, y - 6 * s2, 30 * s2, 11 * s2, 0, 0, TAU);
    g.fill();
  }
}

function drawHills(g: CanvasRenderingContext2D, h: number, color: string, amp: number, base: number, f: number[]) {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(0, h);
  for (let x = 0; x <= W; x += 8) {
    const u = (x / W) * TAU;
    const y = base - amp * (0.5 * Math.sin(u * f[0] + 1.3) + 0.3 * Math.sin(u * f[1] + 0.4) + 0.2 * Math.sin(u * f[2] + 2.1));
    g.lineTo(x, y);
  }
  g.lineTo(W, h);
  g.closePath();
  g.fill();
}

function drawObstacle(ctx: CanvasRenderingContext2D, o: Ob, x: number, ground: number, sc: number, time: number) {
  const box = hb(o, time);
  const X = x + box.ox * sc;
  const Y = ground - box.b * sc;
  const ww = box.w * sc;
  const hh = box.h * sc;
  const k = o.k;
  if (k !== 4) {
    ctx.fillStyle = "rgba(0,0,0,0.22)";
    ctx.beginPath();
    ctx.ellipse(X + ww / 2, ground + 2, ww * 0.55 + 4, 4 * sc, 0, 0, TAU);
    ctx.fill();
  }
  if (k === 0) {
    ctx.fillStyle = "#e5e7eb";
    ctx.fillRect(X + 1, Y - hh, 4 * sc, hh);
    ctx.fillRect(X + ww - 4 * sc - 1, Y - hh, 4 * sc, hh);
    ctx.fillStyle = "#111827";
    ctx.fillRect(X - 3, Y - 3 * sc, ww + 6, 3 * sc);
    ctx.save();
    rrPath(ctx, X - 6, Y - hh, ww + 12, 10 * sc, 3);
    ctx.clip();
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 === 0 ? "#ef4444" : "#ffffff";
      ctx.fillRect(X - 6 + (i * (ww + 12)) / 6, Y - hh, (ww + 12) / 6 + 1, 10 * sc);
    }
    ctx.restore();
    ctx.strokeStyle = "#7f1d1d";
    ctx.lineWidth = 1.5;
    rrPath(ctx, X - 6, Y - hh, ww + 12, 10 * sc, 3);
    ctx.stroke();
  } else if (k === 1) {
    const gr = ctx.createLinearGradient(X, 0, X + ww, 0);
    gr.addColorStop(0, "#c08457");
    gr.addColorStop(1, "#7a4520");
    ctx.fillStyle = gr;
    ctx.fillRect(X, Y - hh, ww, hh);
    ctx.strokeStyle = "#4a2a12";
    ctx.lineWidth = 2.5;
    ctx.strokeRect(X, Y - hh, ww, hh);
    ctx.beginPath();
    ctx.moveTo(X, Y - hh);
    ctx.lineTo(X + ww, Y);
    ctx.moveTo(X + ww, Y - hh);
    ctx.lineTo(X, Y);
    ctx.stroke();
    ctx.fillStyle = "rgba(255,220,170,0.18)";
    ctx.fillRect(X + 6 * sc, Y - hh + 8 * sc, ww - 12 * sc, 10 * sc);
  } else if (k === 2) {
    const n = Math.max(3, Math.round(ww / (14 * sc)));
    const sw = ww / n;
    for (let i = 0; i < n; i++) {
      const gr = ctx.createLinearGradient(X + i * sw, 0, X + (i + 1) * sw, 0);
      gr.addColorStop(0, "#e2e8f0");
      gr.addColorStop(0.5, "#94a3b8");
      gr.addColorStop(1, "#334155");
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.moveTo(X + i * sw, Y);
      ctx.lineTo(X + i * sw + sw / 2, Y - hh);
      ctx.lineTo(X + (i + 1) * sw, Y);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    ctx.fillStyle = "#334155";
    ctx.fillRect(X - 2, Y - 3, ww + 4, 4);
  } else if (k === 3) {
    const flap = Math.sin(time * 18) * 0.9;
    const cx = X + ww / 2;
    const cy = Y - hh / 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(sc, sc);
    ctx.fillStyle = "#3b2a5a";
    ctx.beginPath();
    ctx.moveTo(-4, 0);
    ctx.quadraticCurveTo(-14, -18 * flap - 4, -26, -14 * flap);
    ctx.quadraticCurveTo(-12, 2, -4, 4);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(4, 0);
    ctx.quadraticCurveTo(14, -18 * flap - 4, 26, -14 * flap);
    ctx.quadraticCurveTo(12, 2, 4, 4);
    ctx.fill();
    const bg = ctx.createRadialGradient(-3, -3, 1, 0, 0, 13);
    bg.addColorStop(0, "#6d4fa8");
    bg.addColorStop(1, "#2e1f4a");
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.ellipse(0, 2, 14, 10, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#ffb703";
    ctx.beginPath();
    ctx.moveTo(-13, 0);
    ctx.lineTo(-22, 3);
    ctx.lineTo(-13, 6);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(-7, -1, 3.4, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#111111";
    ctx.beginPath();
    ctx.arc(-8, -1, 1.7, 0, TAU);
    ctx.fill();
    ctx.restore();
  } else if (k === 4) {
    ctx.fillStyle = "#1a0f08";
    ctx.fillRect(X, ground - 8 * sc, ww, 28 * sc);
    const pg = ctx.createLinearGradient(0, ground, 0, ground + 24 * sc);
    pg.addColorStop(0, "rgba(0,0,0,0.85)");
    pg.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = pg;
    ctx.fillRect(X, ground, ww, 26 * sc);
    ctx.fillStyle = "#6b3f22";
    ctx.fillRect(X - 6 * sc, ground - 10 * sc, 8 * sc, 14 * sc);
    ctx.fillRect(X + ww - 2 * sc, ground - 10 * sc, 8 * sc, 14 * sc);
  } else if (k === 5) {
    const cx = X + ww / 2;
    const cy = Y - hh / 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(time * 8 + o.ph);
    ctx.fillStyle = "#94a3b8";
    for (let i = 0; i < 10; i++) {
      ctx.rotate(TAU / 10);
      ctx.beginPath();
      ctx.moveTo(hh * 0.22, -3 * sc);
      ctx.lineTo(hh * 0.62, 0);
      ctx.lineTo(hh * 0.22, 3 * sc);
      ctx.closePath();
      ctx.fill();
    }
    const bg = ctx.createRadialGradient(-4, -4, 1, 0, 0, hh / 2);
    bg.addColorStop(0, "#e2e8f0");
    bg.addColorStop(1, "#475569");
    ctx.beginPath();
    ctx.arc(0, 0, hh * 0.28, 0, TAU);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.fillStyle = "#ef4444";
    ctx.beginPath();
    ctx.arc(0, 0, 4 * sc, 0, TAU);
    ctx.fill();
    ctx.restore();
  } else if (k === 6) {
    const cx = X + ww / 2;
    const cy = Y - hh / 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-time * 6);
    const bg = ctx.createRadialGradient(-6, -6, 2, 0, 0, hh / 2);
    bg.addColorStop(0, "#d6b48c");
    bg.addColorStop(1, "#6b4423");
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(0, 0, hh / 2, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = "#3f2a14";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.strokeStyle = "rgba(90,50,20,0.55)";
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(-hh / 2, ((i - 1.5) * hh) / 5);
      ctx.lineTo(hh / 2, ((i - 1.5) * hh) / 5);
      ctx.stroke();
    }
    ctx.restore();
  } else if (k === 7) {
    ctx.fillStyle = "#1f2937";
    ctx.fillRect(X, Y - hh, ww, hh);
    ctx.fillStyle = "#fbbf24";
    ctx.fillRect(X, Y - hh, ww, 4 * sc);
    ctx.fillRect(X, Y - 6 * sc, ww, 4 * sc);
    ctx.strokeStyle = "#111827";
    ctx.lineWidth = 2;
    ctx.strokeRect(X, Y - hh, ww, hh);
    txt(ctx, "سُر!", X + ww / 2, Y - hh - 10 * sc, { size: 12 * sc + 8, weight: 900, color: "#fbbf24" });
  } else if (k === 8) {
    const cx = X + ww / 2;
    const cy = Y - hh / 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1 + Math.sin(time * 8) * 0.08, 1 - Math.sin(time * 8) * 0.08);
    const bg = ctx.createRadialGradient(-6, -8, 2, 0, 0, hh / 2);
    bg.addColorStop(0, "#bbf7d0");
    bg.addColorStop(1, "#16a34a");
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.ellipse(0, 0, ww / 2, hh / 2, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#052e16";
    ctx.beginPath();
    ctx.arc(-6 * sc, -4 * sc, 3 * sc, 0, TAU);
    ctx.arc(6 * sc, -4 * sc, 3 * sc, 0, TAU);
    ctx.fill();
    ctx.restore();
  } else {
    const cx = X + ww / 2;
    const cy = Y - hh / 2;
    ctx.save();
    ctx.translate(cx, cy);
    const bg = ctx.createRadialGradient(-4, -4, 1, 0, 0, hh / 2);
    bg.addColorStop(0, "#fff7ed");
    bg.addColorStop(0.4, "#fb923c");
    bg.addColorStop(1, "#9a3412");
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(0, 0, hh / 2, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.5)";
    ctx.beginPath();
    ctx.arc(-3 * sc, -4 * sc, 3 * sc, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
}

function render(rc: RenderCtx, s: S) {
  const { ctx } = rc;
  const n = s.jm.length;
  const laneH = (H - TOP) / n;
  const sc = laneH / 215;
  ctx.fillStyle = "#0b1020";
  ctx.fillRect(0, 0, W, H);
  const sky = layer(rc, "hu-sky", (g) => drawSky(g, laneH, s.seed), W, laneH);
  const far = layer(rc, "hu-far", (g) => {
    drawHills(g, laneH, "#8fb6d9", laneH * 0.22, laneH * 0.62, [2, 5, 9]);
  }, W, laneH);
  const near = layer(rc, "hu-near", (g) => {
    drawHills(g, laneH, "#5d9c59", laneH * 0.12, laneH * 0.8, [3, 7, 11]);
    drawHills(g, laneH, "#4b8a48", laneH * 0.08, laneH * 0.86, [4, 6, 13]);
  }, W, laneH);
  for (let i = 0; i < n; i++) {
    const top = TOP + i * laneH;
    const ground = top + laneH - 16 * Math.max(0.7, sc);
    const col = rc.players[i]?.color ?? "#ffffff";
    const j = s.jm[i];
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, top, W, laneH);
    ctx.clip();
    ctx.drawImage(sky, 0, top, W, laneH);
    const fo = (((s.d * 0.12) % W) + W) % W;
    ctx.drawImage(far, -fo, top, W, laneH);
    ctx.drawImage(far, W - fo, top, W, laneH);
    const no = (((s.d * 0.35) % W) + W) % W;
    ctx.drawImage(near, -no, top, W, laneH);
    ctx.drawImage(near, W - no, top, W, laneH);
    const gg = ctx.createLinearGradient(0, ground, 0, top + laneH);
    gg.addColorStop(0, "#9b6a3c");
    gg.addColorStop(1, "#6b4423");
    ctx.fillStyle = gg;
    ctx.fillRect(0, ground, W, top + laneH - ground);
    ctx.fillStyle = "#58b947";
    ctx.fillRect(0, ground - 3, W, 6);
    ctx.fillStyle = "#3f8f33";
    const go = (s.d * sc) % 24;
    for (let x = -go; x < W; x += 24) ctx.fillRect(x, ground + 3, 12, 2);
    for (const o of s.obs) {
      const x = (o.x - s.d - RUN_X) * sc + RUN_X * sc + 90;
      if (x < -240 || x > W + 80) continue;
      drawObstacle(ctx, o, x, ground, sc, s.t);
    }
    const px = RUN_X * sc + 90;
    if (j.alive) {
      const sh = Math.max(0.35, 1 - j.y / 220);
      ctx.fillStyle = `rgba(0,0,0,${0.25 * sh})`;
      ctx.beginPath();
      ctx.ellipse(px, ground + 1, 22 * sc * sh + 4, 4 * sc, 0, 0, TAU);
      ctx.fill();
      const pose = j.y > 0.5 ? poseJump(j.vy > 0) : j.sl > 0.45 ? poseSlide() : poseRun(s.d * 0.035, 1);
      drawStick(ctx, px, ground - j.y * sc, sc * 0.5, col, pose, { hat: "band", hatColor: shade(col, 0.6) });
      if (j.sl > 0.45 && Math.random() < rc.dt * 26)
        rc.particles.burst(px - 10 * sc, ground, { k: PK.SMOKE, n: 1, color: ["#d6b48c", "#efe0c8"], angle: Math.PI, spread: 0.8, speed: [40, 120], life: [0.3, 0.6], size: [3 * sc + 1, 6 * sc + 2], end: 2, drag: 2.5 });
    } else {
      const since = Math.max(0, s.t - j.dt);
      const back = since * s.sp * sc;
      const rot = Math.min(Math.PI / 2, since * 7);
      ctx.save();
      ctx.translate(px - back, ground - Math.max(0, j.y * sc * (1 - since * 3)));
      ctx.rotate(-rot);
      drawStick(ctx, 0, 0, sc * 0.5, col, poseJump(false), { eyes: "x", alpha: Math.max(0, 1 - since * 0.8) });
      ctx.restore();
    }
    const tg = ctx.createLinearGradient(0, 0, 160, 0);
    tg.addColorStop(0, rgba(col, 0.9));
    tg.addColorStop(1, rgba(col, 0));
    ctx.fillStyle = tg;
    ctx.fillRect(0, top + 6, 160, 30);
    txt(ctx, rc.players[i]?.name ?? "", 12, top + 21, { size: 17, weight: 800, align: "left", color: "#ffffff", stroke: "rgba(0,0,0,0.5)", sw: 4, maxW: 140 });
    if (!j.alive) {
      ctx.fillStyle = "rgba(10,12,25,0.45)";
      ctx.fillRect(0, top, W, laneH);
      txt(ctx, "حذف شد", W / 2, top + laneH / 2, { size: Math.min(40, laneH * 0.3), weight: 900, color: "#ffffff", alpha: 0.9 });
    }
    ctx.restore();
    ctx.fillStyle = "#0b1020";
    ctx.fillRect(0, top + laneH - 2, W, 4);
  }
}

function hud(rc: RenderCtx, s: S) {
  const { ctx } = rc;
  rrPath(ctx, W - 210, 86, 190, 38, 19);
  ctx.fillStyle = "rgba(10,14,30,0.65)";
  ctx.fill();
  txt(ctx, `${fa(Math.floor(s.d / 40))} متر`, W - 115, 106, { size: 20, weight: 900, color: "#ffd166" });
  if (rc.phase === "play" && s.t < 4) {
    txt(ctx, "۱ = پرش  •  ۲ = سُر  •  چاله و اره را جدی بگیر!", W / 2, 140, {
      size: 24,
      weight: 900,
      color: "#ffffff",
      stroke: "rgba(0,0,0,0.65)",
      sw: 6,
      alpha: 0.75 + 0.25 * Math.sin(rc.time * 10),
    });
  }
}

function onFx(rc: RenderCtx, f: FxEvent, s: S) {
  const n = s.jm.length;
  const laneH = (H - TOP) / n;
  const sc = laneH / 215;
  const top = TOP + f.c * laneH;
  const ground = top + laneH - 16 * Math.max(0.7, sc);
  const px = RUN_X * sc + 90;
  if (f.k === "jump") {
    rc.particles.burst(px, ground, { k: PK.SMOKE, n: 5, color: ["#d6b48c", "#b88f63"], angle: Math.PI, spread: 1.6, speed: [30, 90], life: [0.25, 0.5], size: [3 * sc + 2, 6 * sc + 2], end: 2, drag: 3 });
    sfx.play("jump");
  } else if (f.k === "crash") {
    const col = rc.players[f.c]?.color ?? "#ffffff";
    const y = ground - f.y * sc - 30 * sc;
    rc.particles.burst(px, y, { k: PK.STAR, n: 10, color: ["#fff6b0", "#ffffff", col], speed: [80, 260], life: [0.3, 0.6], size: [5, 9], add: true, drag: 3, vr: 8 });
    rc.particles.burst(px, ground, { k: PK.SMOKE, n: 10, color: ["#d6b48c", "#b88f63"], speed: [30, 120], life: [0.4, 0.8], size: [5, 10], end: 2.2 });
    rc.particles.text(px + 30, y - 20, "آخ!", col, 26);
    sfx.play("crash");
    rc.shake(7);
  }
}

function icon(ctx: CanvasRenderingContext2D, s: number, t: number) {
  ctx.save();
  ctx.translate(s / 2, s / 2);
  ctx.scale(s / 110, s / 110);
  ctx.fillStyle = "#58b947";
  ctx.fillRect(-55, 38, 110, 6);
  ctx.fillStyle = "#8b5a2b";
  ctx.fillRect(-55, 44, 110, 8);
  drawObstacle(ctx, { id: 1, x: 0, k: 0, ph: 0, w: 0 }, -8, 40, 0.9, t);
  const ph = (t * 1.2) % 1;
  const jy = Math.sin(ph * Math.PI) * 56;
  const jx = -40 + ph * 70;
  drawStick(ctx, jx, 40 - jy, 0.5, "#ffc21a", ph > 0.05 && ph < 0.95 ? poseJump(ph < 0.5) : poseRun(t * 10, 1), { hat: "band", hatColor: "#ffffff" });
  ctx.restore();
}

const hurdles: GameDef = {
  id: "hurdles",
  name: "پرش از موانع",
  tagline: "ده نوع مانع متحرک؛ پرش، سُر و زنده ماندن!",
  howTo: ["ضربه دکمه ۱: پرش (نگه داشتن = پرش بلندتر)", "نگه داشتن دکمه ۲: سُر خوردن زیر پرنده و تیرک کوتاه", "مراقب چاله، اره چرخان، جعبه و گلوله‌آتش باش"],
  accent: "#ffc21a",
  init,
  step,
  result: (s: S) => (s.done ? { winner: s.winner } : null),
  render,
  hud,
  onFx,
  icon,
};

export default hurdles;
