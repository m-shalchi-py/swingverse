import type { GameDef, PlayerInfo, PlayerInput, RenderCtx, SimCtx, FxEvent } from "../types";
import { W, H, TAU, clamp, shade, rgba, seeded, fa, ease } from "../util";
import { layer, txt, rrPath, drawStick, poseRun, poseIdle, poseCheer, poseSad, type Pose } from "../draw";
import { PK, sfx } from "../fx";

interface Jm { d: number; v: number; alive: boolean; fin: number; warn: number; sl: number; ph: number }
interface S {
  seed: number;
  t: number;
  green: boolean;
  lightT: number;
  len: number;
  jm: Jm[];
  done: boolean;
  winner: number;
  order: number[];
  camD: number;
  goT: number;
}

const TOP = 78;
const FINISH = 3400;
const WALK_V = 142;
const RUN_V = 288;
const WALK_BRAKE = 980;
const RUN_BRAKE = 305;
const WALK_ACC = 900;
const RUN_ACC = 720;
const RED_LIMIT = 26;
const RED_GRACE = 0.24;
const NOIN: PlayerInput = { down: false, tap: false, b: false, bTap: false };

function init(players: PlayerInfo[], ctx: SimCtx): S {
  return {
    seed: Math.floor(ctx.rand() * 1e9),
    t: 0,
    green: true,
    lightT: 0,
    len: 3.4,
    jm: players.map(() => ({ d: 0, v: 0, alive: true, fin: -1, warn: 0, sl: 0, ph: Math.random() * TAU })),
    done: false,
    winner: -1,
    order: [],
    camD: 0,
    goT: 0.6,
  };
}

function step(s: S, inputs: PlayerInput[], dt: number, ctx: SimCtx) {
  s.t += dt;
  s.goT = Math.max(0, s.goT - dt);
  s.lightT += dt;
  if (s.lightT >= s.len) {
    s.lightT = 0;
    s.green = !s.green;
    s.goT = RED_GRACE;
    const fast = s.green ? 2.9 : 1.5;
    s.len = s.green ? 1.9 + Math.random() * fast : 1.5 + Math.random() * 2.1;
    ctx.emit(s.green ? "green" : "red", 0, 0, -1, s.len);
  }

  s.jm.forEach((j, i) => {
    if (!j.alive || j.fin >= 0) {
      if (j.fin >= 0) j.v *= Math.exp(-3 * dt);
      return;
    }
    const inp = inputs[i] ?? NOIN;
    const running = inp.b && !inp.down;
    const walking = inp.down && !inp.b;
    const accel = running ? RUN_ACC : WALK_ACC;
    const maxV = running ? RUN_V : WALK_V;
    if (running || walking) {
      j.v += accel * dt;
      if (j.v > maxV) j.v = Math.max(maxV, j.v - 620 * dt);
    } else {
      // Running momentum slides much farther than a controlled walk.
      const brake = j.v > WALK_V * 0.92 ? RUN_BRAKE : WALK_BRAKE;
      j.v = Math.max(0, j.v - brake * dt);
      if (j.v > 40) j.sl = 1;
    }
    j.sl = Math.max(0, j.sl - dt * 2.6);
    j.d += j.v * dt;
    j.ph += j.v * dt * 0.045;

    if (j.d >= FINISH) {
      j.fin = s.t;
      s.order.push(i);
      ctx.emit("finish", FINISH, 0, i, s.order.length);
    }
  });

  // Red light: anyone still moving is caught (short grace so braking is fair).
  if (!s.green && s.goT <= 0) {
    s.jm.forEach((j, i) => {
      if (!j.alive || j.fin >= 0) return;
      if (j.v > RED_LIMIT) {
        j.alive = false;
        j.warn = 1;
        j.v = 0;
        ctx.emit("caught", j.d, 0, i, j.v);
      } else if (j.v > 2) {
        j.warn = 1;
      }
    });
  } else {
    s.jm.forEach((j) => {
      if (!j.alive) return;
      j.warn = Math.max(0, j.warn - dt * 1.4);
      if (!s.green && j.v > 4 && j.fin < 0) j.warn = Math.min(1, j.warn + dt * 2);
    });
  }

  let lead = 0;
  for (const j of s.jm) lead = Math.max(lead, j.d);
  const target = clamp(lead - 260, 0, FINISH - 200);
  s.camD += (target - s.camD) * (1 - Math.exp(-4 * dt));

  if (!s.done) {
    if (s.order.length) {
      s.done = true;
      s.winner = s.order[0];
    } else {
      const alive = s.jm.filter((j) => j.alive);
      if (alive.length <= 1 && s.jm.length > 1) {
        s.done = true;
        s.winner = alive.length === 1 ? s.jm.indexOf(alive[0]) : -1;
      } else if (alive.length === 0) {
        s.done = true;
        s.winner = -1;
      }
    }
    if (!s.done && s.t > 220) {
      s.done = true;
      let bi = -1;
      s.jm.forEach((j, i) => {
        if (j.alive && (bi < 0 || j.d > s.jm[bi].d)) bi = i;
      });
      s.winner = bi;
    }
  }
}

function poseSlide(): Pose {
  return { lean: 1.05, hl: -0.42, kl: 0.36, hr: 0.58, kr: 0.32, sl: 1.35, el: 0.15, sr: 1.2, er: 0.12, bob: 15, tilt: 0.42 };
}

function drawBg(g: CanvasRenderingContext2D, seed: number) {
  const R = seeded(seed + 8);
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, "#2c4b7c");
  sky.addColorStop(0.28, "#7390c0");
  sky.addColorStop(0.52, "#c6c6b0");
  sky.addColorStop(1, "#8a7c5c");
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  // distant skyline
  for (let i = 0; i < 26; i++) {
    const bw = 40 + R() * 62;
    const bh = 60 + R() * 120;
    const x = i * 52 - 10;
    g.fillStyle = `rgba(${60 + R() * 30},${62 + R() * 26},${82 + R() * 26},0.85)`;
    g.fillRect(x, TOP + 210 - bh, bw, bh + 40);
    g.fillStyle = "rgba(255,220,140,0.18)";
    for (let wy = TOP + 218 - bh; wy < TOP + 240; wy += 13)
      for (let wx = x + 7; wx < x + bw - 6; wx += 11) {
        if (R() < 0.42) g.fillRect(wx, wy, 5, 7);
      }
  }
  // fence line
  g.fillStyle = "#6b6450";
  g.fillRect(0, TOP + 244, W, 16);
  g.fillStyle = "#4e4838";
  for (let x = 0; x < W; x += 42) g.fillRect(x, TOP + 244, 6, 22);
  // sandy ground
  const gg = g.createLinearGradient(0, TOP + 260, 0, H);
  gg.addColorStop(0, "#c8b183");
  gg.addColorStop(0.5, "#b29a6c");
  gg.addColorStop(1, "#8d7752");
  g.fillStyle = gg;
  g.fillRect(0, TOP + 254, W, H - TOP - 254);
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = R() < 0.5 ? "rgba(90,70,42,0.16)" : "rgba(255,235,190,0.14)";
    g.fillRect(R() * W, TOP + 254 + R() * (H - TOP - 254), 3, 2);
  }
  for (let i = 0; i < 110; i++) {
    const x = R() * W;
    const y = TOP + 262 + R() * (H - TOP - 282);
    const r = 2 + R() * 7 * ((y - TOP - 250) / (H - TOP - 250));
    g.fillStyle = "rgba(105,86,52,0.35)";
    g.beginPath();
    g.ellipse(x, y, r * 1.5, r * 0.7, 0, 0, TAU);
    g.fill();
  }
  const vg = g.createRadialGradient(W / 2, H / 2, 300, W / 2, H / 2, 820);
  vg.addColorStop(0, "rgba(0,0,0,0)");
  vg.addColorStop(1, "rgba(24,12,4,0.42)");
  g.fillStyle = vg;
  g.fillRect(0, 0, W, H);
}

function drawLight(g: CanvasRenderingContext2D, green: boolean, x: number, y: number) {
  g.save();
  g.translate(x, y);
  // pole
  const pg = g.createLinearGradient(-7, 0, 7, 0);
  pg.addColorStop(0, "#8b929e");
  pg.addColorStop(0.5, "#d9dee7");
  pg.addColorStop(1, "#63697a");
  g.fillStyle = pg;
  rrPath(g, -8, 70, 16, 150, 6);
  g.fill();
  // housing
  const hg = g.createLinearGradient(0, -70, 0, 70);
  hg.addColorStop(0, "#3b4252");
  hg.addColorStop(1, "#191d28");
  rrPath(g, -46, -76, 92, 152, 24);
  g.fillStyle = hg;
  g.fill();
  g.strokeStyle = "#0b0e16";
  g.lineWidth = 4;
  g.stroke();
  for (let i = 0; i < 2; i++) {
    const cy = i === 0 ? -38 : 38;
    const on = (i === 0) === green;
    const col = i === 0 ? "#ff4757" : "#22d36b";
    const glow = g.createRadialGradient(0, cy, 3, 0, cy, 34);
    glow.addColorStop(0, on ? rgba(col, 1) : rgba(col, 0.18));
    glow.addColorStop(1, rgba(col, 0));
    g.fillStyle = glow;
    g.beginPath();
    g.arc(0, cy, 34, 0, TAU);
    g.fill();
    const bulb = g.createRadialGradient(-9, cy - 10, 2, 0, cy, 24);
    bulb.addColorStop(0, on ? "#ffffff" : "rgba(255,255,255,0.12)");
    bulb.addColorStop(0.45, on ? col : "rgba(255,255,255,0.06)");
    bulb.addColorStop(1, on ? shade(col, -0.55) : "rgba(20,22,30,0.9)");
    g.fillStyle = bulb;
    g.beginPath();
    g.arc(0, cy, 24, 0, TAU);
    g.fill();
    g.strokeStyle = "rgba(255,255,255,0.25)";
    g.lineWidth = 3;
    g.stroke();
  }
  // hood
  for (let i = 0; i < 2; i++) {
    const cy = i === 0 ? -38 : 38;
    g.fillStyle = "rgba(12,14,20,0.72)";
    g.beginPath();
    g.arc(0, cy, 30, Math.PI * 1.06, Math.PI * 1.94);
    g.closePath();
    g.fill();
  }
  g.restore();
}

function render(rc: RenderCtx, s: S) {
  const { ctx } = rc;
  ctx.drawImage(layer(rc, "rl-bg", (g) => drawBg(g, s.seed)), 0, 0, W, H);
  const n = s.jm.length;
  const laneH = (H - TOP) / n;
  const sc = laneH / 205;
  const cam = s.camD * sc;
  const groundBase = TOP + laneH * 0.72;

  // finish line + distance markers, shared across lanes
  const fx = FINISH * sc - cam + 210;
  if (fx > -160 && fx < W + 160) {
    for (let i = 0; i < n; i++) {
      const y = TOP + i * laneH;
      const h = laneH;
      const sq = Math.max(8, 13 * sc);
      for (let yy = y + 8, k = 0; yy < y + h - 8; yy += sq, k++)
        for (let c = 0; c < 2; c++) {
          ctx.fillStyle = (k + c) % 2 === 0 ? "#ffffff" : "#16181d";
          ctx.fillRect(fx + c * sq - sq, yy, sq, Math.min(sq, y + h - 8 - yy));
        }
    }
    ctx.fillStyle = "#a8a29e";
    ctx.fillRect(fx - 6, TOP, 10, H - TOP);
    rrPath(ctx, fx - 116, TOP + 12, 232, 54, 12);
    const bg = ctx.createLinearGradient(0, TOP + 12, 0, TOP + 66);
    bg.addColorStop(0, "#ef4444");
    bg.addColorStop(1, "#991b1b");
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 3;
    ctx.stroke();
    txt(ctx, "خط پایان", fx, TOP + 40, { size: 27, weight: 900, color: "#fff" });
  }
  for (let m = 400; m < FINISH; m += 400) {
    const x = m * sc - cam + 210;
    if (x < -80 || x > W + 80) continue;
    ctx.strokeStyle = "rgba(255,255,255,0.16)";
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 12]);
    ctx.beginPath();
    ctx.moveTo(x, TOP + 8);
    ctx.lineTo(x, H - 10);
    ctx.stroke();
    ctx.setLineDash([]);
    txt(ctx, `${fa(m / 10)}م`, x, H - 26, { size: 18, weight: 900, color: "rgba(255,255,255,0.3)" });
  }

  s.jm.forEach((j, i) => {
    const top = TOP + i * laneH;
    const ground = top + laneH - 16 * Math.max(0.72, sc);
    const col = rc.players[i]?.color ?? "#fff";
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, top, W, laneH);
    ctx.clip();
    // lane divider
    ctx.fillStyle = "rgba(255,255,255,0.07)";
    ctx.fillRect(0, top + 2, W, 3);
    const x = j.d * sc - cam + 210;
    // road marks under runner
    const mo = (j.d * sc) % 120;
    ctx.fillStyle = "rgba(255,255,255,0.1)";
    for (let k = -mo; k < W; k += 120) ctx.fillRect(k, ground + 12, 46, 3);

    if (j.alive) {
      const sh = Math.max(0.35, 1 - 0.2);
      ctx.fillStyle = `rgba(60,40,18,${0.26 * sh})`;
      ctx.beginPath();
      ctx.ellipse(x, ground + 3, 26 * sc, 5 * sc, 0, 0, TAU);
      ctx.fill();
      if (j.sl > 0.3 && Math.random() < rc.dt * 30)
        rc.particles.burst(x - 10 * sc, ground + 4, {
          k: PK.SMOKE,
          n: 1,
          color: ["#c8b183", "#e2d3b4"],
          angle: Math.PI,
          spread: 1,
          speed: [30, 90],
          life: [0.35, 0.7],
          size: [3 * sc + 1, 7 * sc + 2],
          end: 2.2,
          drag: 2.2,
        });
      const running = j.v > WALK_V * 1.05;
      const pose = running ? poseRun(j.ph, clamp(j.v / RUN_V, 0.35, 1.15)) : j.v > 8 ? poseRun(j.ph * 0.7, 0.42) : j.warn > 0.4 ? poseIdle(rc.time) : poseSlide();
      drawStick(ctx, x, ground - 2, sc * 0.52, col, pose, { hat: "band", hatColor: shade(col, 0.55) });
      if (j.warn > 0.05) {
        ctx.save();
        ctx.globalAlpha = 0.25 + 0.55 * j.warn;
        ctx.strokeStyle = "#ff3d3d";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(x, ground - 34 * sc, 34 * sc + Math.sin(rc.time * 18) * 5, 0, TAU);
        ctx.stroke();
        ctx.restore();
        txt(ctx, "!", x, ground - 86 * sc, { size: 32 * sc + 8, weight: 900, color: "#ff4d4d", stroke: "#3b0a0a", sw: 5, alpha: 0.5 + 0.5 * Math.sin(rc.time * 14) });
      }
    } else if (j.fin < 0) {
      ctx.save();
      ctx.translate(x, ground - 2);
      ctx.rotate(-0.35);
      drawStick(ctx, 0, 0, sc * 0.52, col, poseSad(rc.time), { eyes: "x" });
      ctx.restore();
    } else {
      const place = s.order.indexOf(i);
      drawStick(ctx, x, ground - 2, sc * 0.52, col, poseCheer(rc.time), { eyes: "happy", hat: "crown" });
      if (place >= 0) {
        const medal = ["#ffd166", "#cbd5e1", "#d4915a", "#94a3b8"][place] ?? "#94a3b8";
        ctx.beginPath();
        ctx.arc(x, ground - 128 * sc, 15, 0, TAU);
        ctx.fillStyle = medal;
        ctx.fill();
        ctx.strokeStyle = shade(medal, -0.5);
        ctx.lineWidth = 3;
        ctx.stroke();
        txt(ctx, fa(place + 1), x, ground - 127 * sc, { size: 17, weight: 900, color: "#1f2937" });
      }
    }
    const tg = ctx.createLinearGradient(0, 0, 170, 0);
    tg.addColorStop(0, rgba(col, 0.92));
    tg.addColorStop(1, rgba(col, 0));
    ctx.fillStyle = tg;
    ctx.fillRect(0, top + 8, 170, 30);
    txt(ctx, rc.players[i]?.name ?? "", 12, top + 23, { size: 17, weight: 800, align: "left", color: "#fff", stroke: "rgba(0,0,0,0.55)", sw: 4, maxW: 140 });
    if (!j.alive && j.fin < 0) {
      ctx.fillStyle = "rgba(12,10,20,0.5)";
      ctx.fillRect(0, top, W, laneH);
      txt(ctx, "گیر افتاد!", W / 2, top + laneH / 2, { size: Math.min(38, laneH * 0.28), weight: 900, color: "#fff", alpha: 0.92 });
    }
    ctx.restore();
  });

  drawLight(ctx, s.green, W - 150, TOP + 150);
  if (s.goT > 0 && s.t < 3) {
    txt(ctx, "سبز شد — بدو!", W / 2, TOP + 74, { size: 34, weight: 900, color: "#7dffb2", stroke: "rgba(0,20,10,0.75)", sw: 7, alpha: s.goT / 3 + 0.35 });
  }
}

function hud(rc: RenderCtx, s: S) {
  const { ctx } = rc;
  const label = s.green ? "چراغ سبز — بدو!" : "چراغ قرمز — بایست!";
  const col = s.green ? "#22d36b" : "#ff4757";
  const pulse = s.green ? 1 : 1 + Math.sin(rc.time * 16) * 0.06;
  const w = 330 * pulse;
  rrPath(ctx, W / 2 - w / 2, 88, w, 46, 23);
  ctx.fillStyle = "rgba(8,10,22,0.82)";
  ctx.fill();
  ctx.strokeStyle = col;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(W / 2 - w / 2 + 26, 111, 11, 0, TAU);
  ctx.fillStyle = col;
  ctx.fill();
  txt(ctx, label, W / 2 + 14, 112, { size: 23, weight: 900, color: col });
  const remain = clamp(1 - s.lightT / s.len, 0, 1);
  rrPath(ctx, W / 2 - w / 2 + 16, 140, w - 32, 7, 4);
  ctx.fillStyle = "rgba(255,255,255,0.12)";
  ctx.fill();
  rrPath(ctx, W / 2 - w / 2 + 16, 140, (w - 32) * remain, 7, 4);
  ctx.fillStyle = col;
  ctx.fill();
  if (rc.phase === "play" && s.t < 6) {
    txt(ctx, "۱ = راه رفتن (ایست سریع)  •  ۲ = دویدن (سریع‌تر ولی سُرمی‌خورد)", W / 2, 178, {
      size: 21,
      weight: 900,
      color: "#fff",
      stroke: "rgba(0,0,0,0.68)",
      sw: 5,
      alpha: 0.7 + 0.3 * Math.sin(rc.time * 8),
    });
  }
}

function onFx(rc: RenderCtx, f: FxEvent) {
  const P = rc.particles;
  switch (f.k) {
    case "red":
      P.ring(W - 150, TOP + 112, "#ff4757", 120, 0.55, 8);
      sfx.play("bell");
      break;
    case "green":
      P.ring(W - 150, TOP + 188, "#22d36b", 120, 0.55, 8);
      sfx.play("go");
      break;
    case "caught": {
      const col = f.c >= 0 ? rc.players[f.c]?.color ?? "#fff" : "#fff";
      const x = 210;
      const y = TOP + ((H - TOP) / Math.max(1, rc.players.length)) * (f.c + 0.55);
      P.burst(x, y, { k: PK.STAR, n: 16, color: ["#ff4757", "#ffffff", col], speed: [80, 300], life: [0.35, 0.8], size: [5, 11], add: true, drag: 2.6, vr: 8 });
      P.ring(x, y, "#ff4757", 110, 0.5, 6);
      P.text(x, y - 46, "گرفتارت!", "#ff6b6b", 32);
      sfx.play("early");
      rc.shake(11);
      break;
    }
    case "finish":
      P.burst(210, TOP + ((H - TOP) / Math.max(1, rc.players.length)) * (f.c + 0.5), {
        k: PK.CONFETTI,
        n: f.v === 1 ? 80 : 26,
        color: [rc.players[f.c]?.color ?? "#fff", "#ffd166", "#22d36b", "#ffffff"],
        speed: [100, 380],
        life: [1, 2],
        size: [4, 8],
        g: 220,
        drag: 1.5,
        vr: 12,
        end: 1,
      });
      sfx.play(f.v === 1 ? "finish" : "lap");
      rc.shake(f.v === 1 ? 8 : 3);
      break;
  }
}

function icon(ctx: CanvasRenderingContext2D, s: number, t: number) {
  ctx.save();
  ctx.translate(s / 2, s / 2);
  ctx.scale(s / 110, s / 110);
  const gg = ctx.createLinearGradient(0, -50, 0, 55);
  gg.addColorStop(0, "#7390c0");
  gg.addColorStop(0.62, "#c8b183");
  gg.addColorStop(1, "#8d7752");
  ctx.fillStyle = gg;
  ctx.beginPath();
  ctx.arc(0, 0, 53, 0, TAU);
  ctx.fill();
  const green = Math.sin(t * 1.2) > -0.15;
  ctx.save();
  ctx.translate(-22, -2);
  ctx.scale(0.42, 0.42);
  drawLight(ctx, green, 0, 0);
  ctx.restore();
  const run = Math.cos(t * 2.4);
  drawStick(ctx, 20 + run * 9, 34, 0.52, "#ff3d5a", run > 0 ? poseRun(t * 12, 1) : poseIdle(t), { hat: "band", hatColor: "#fff" });
  ctx.restore();
  void ease;
}

const redlight: GameDef = {
  id: "redlight",
  name: "چراغ قرمز، چراغ سبز",
  tagline: "در چراغ سبز بدو، در چراغ قرمز کاملاً بایست!",
  howTo: [
    "دکمه ۱ (نگه دار): راه رفتن — سریع می‌ایستد",
    "دکمه ۲ (نگه دار): دویدن — سریع‌تر ولی سُرمی‌خورد!",
    "اگر در چراغ قرمز حرکت کنی حذف می‌شوی؛ اولین نفر روی خط پایان برنده است",
  ],
  accent: "#ff4757",
  init,
  step,
  result: (s: S) => (s.done ? { winner: s.winner } : null),
  render,
  hud,
  onFx,
  pos: (s: S, i: number) => {
    const j = s.jm[i];
    if (!j) return null;
    const cam = s.camD;
    return { x: clamp(j.d - cam + 210, 0, W), y: TOP + ((H - TOP) / Math.max(1, s.jm.length)) * (i + 0.35) };
  },
  icon,
};

export default redlight;
