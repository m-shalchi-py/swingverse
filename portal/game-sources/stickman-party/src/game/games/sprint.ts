import type { GameDef, PlayerInfo, PlayerInput, RenderCtx, SimCtx, FxEvent } from "../types";
import { W, H, TAU, clamp, shade, rgba, seeded, fa } from "../util";
import { layer, txt, rrPath, drawStick, poseRun, poseIdle, poseCheer, makeCanvas } from "../draw";
import { PK, sfx } from "../fx";

interface Rn { x: number; v: number; ph: number; fin: number; last: number }
interface S { seed: number; t: number; rn: Rn[]; done: boolean; winner: number; order: number[] }

const DIST = 100;
const TRACK_Y = 336;
const TRACK_B = 700;
const NOIN: PlayerInput = { down: false, tap: false, b: false, bTap: false };
const CROWD = ["#ff3d5a", "#2f8bff", "#22d36b", "#ffc21a", "#ffffff", "#a855f7", "#ff7a1a", "#19d3e6", "#ff4fc8", "#1f2937"];
const SKIN = ["#f1c27d", "#e0ac69", "#c68642", "#8d5524", "#ffdbac"];

function init(players: PlayerInfo[], ctx: SimCtx): S {
  return { seed: Math.floor(ctx.rand() * 1e9), t: 0, rn: players.map(() => ({ x: 0, v: 0, ph: 0, fin: -1, last: -1 })), done: false, winner: -1, order: [] };
}

function step(s: S, inputs: PlayerInput[], dt: number, ctx: SimCtx) {
  s.t += dt;
  s.rn.forEach((r, i) => {
    const inp = inputs[i] ?? NOIN;
    if (r.fin < 0 && (inp.tap || inp.bTap)) {
      const btn = inp.tap ? 0 : 1;
      const good = r.last !== btn;
      r.last = btn;
      r.v = Math.min(15, r.v + (good ? 1.15 : 0.42));
    }
    r.v = Math.max(0, r.v - (1.2 + r.v * 0.45) * dt);
    if (r.fin >= 0) r.v = Math.max(0, r.v - 5 * dt);
    r.x += r.v * dt;
    r.ph += r.v * dt * 1.3;
    if (r.fin < 0 && r.x >= DIST) {
      r.fin = s.t;
      s.order.push(i);
      ctx.emit("finish", 0, 0, i, s.order.length);
    }
  });
  if (!s.done) {
    if (s.order.length) {
      s.done = true;
      s.winner = s.order[0];
    } else if (s.t > 45) {
      s.done = true;
      let bi = 0;
      s.rn.forEach((r, i) => { if (r.x > s.rn[bi].x) bi = i; });
      s.winner = bi;
    }
  }
}

/* ------------------------------ render ------------------------------ */

function drawStands(g: CanvasRenderingContext2D, seed: number) {
  const R = seeded(seed + 9);
  const w = 1280;
  const h = 236;
  const bg = g.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, "#1e2638");
  bg.addColorStop(1, "#2c3650");
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  const rows = 9;
  for (let r = 0; r < rows; r++) {
    const y = 18 + r * 22;
    g.fillStyle = r % 2 === 0 ? "#3a4560" : "#33405a";
    g.fillRect(0, y + 8, w, 14);
    for (let x = 4 + (r % 2) * 7; x < w; x += 14) {
      if (R() < 0.08) continue;
      const shirt = CROWD[Math.floor(R() * CROWD.length)];
      const skin = SKIN[Math.floor(R() * SKIN.length)];
      g.fillStyle = shirt;
      rrPath(g, x - 5, y + 4, 10, 12, 4);
      g.fill();
      g.fillStyle = skin;
      g.beginPath();
      g.arc(x, y + 1, 4.2, 0, TAU);
      g.fill();
      if (R() < 0.25) {
        g.strokeStyle = skin;
        g.lineWidth = 2.2;
        g.beginPath();
        g.moveTo(x - 4, y + 6);
        g.lineTo(x - 7, y - 5);
        g.moveTo(x + 4, y + 6);
        g.lineTo(x + 7, y - 5);
        g.stroke();
      }
      if (R() < 0.03) {
        g.fillStyle = CROWD[Math.floor(R() * 6)];
        g.fillRect(x - 9, y - 16, 18, 10);
      }
    }
  }
  g.fillStyle = "#c7cfdc";
  g.fillRect(0, h - 22, w, 4);
  for (let x = 0; x < w; x += 22) g.fillRect(x, h - 22, 2.5, 22);
  g.fillStyle = "rgba(0,0,0,0.25)";
  g.fillRect(0, 0, w, 10);
}

function drawAds(g: CanvasRenderingContext2D) {
  const cols = ["#e0262f", "#1d4ed8", "#f59e0b", "#059669", "#7c3aed", "#0f172a"];
  for (let i = 0; i < 8; i++) {
    const x = i * 160;
    const c = cols[i % cols.length];
    const gr = g.createLinearGradient(0, 0, 0, 34);
    gr.addColorStop(0, shade(c, 0.2));
    gr.addColorStop(1, shade(c, -0.3));
    g.fillStyle = gr;
    g.fillRect(x + 2, 0, 156, 34);
    g.fillStyle = "rgba(255,255,255,0.9)";
    g.font = '900 16px "Segoe UI", Arial, sans-serif';
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(["STICK", "PARTY", "SPRINT", "GO!", "ARENA", "100M"][i % 6], x + 80, 17);
  }
}

function drawTrackTile(g: CanvasRenderingContext2D, seed: number) {
  const R = seeded(seed + 2);
  g.fillStyle = "#c4553b";
  g.fillRect(0, 0, 256, TRACK_B - TRACK_Y);
  for (let i = 0; i < 2200; i++) {
    g.fillStyle = R() < 0.5 ? "rgba(90,25,15,0.25)" : "rgba(255,180,150,0.12)";
    g.fillRect(R() * 256, R() * (TRACK_B - TRACK_Y), 2, 2);
  }
}

function render(rc: RenderCtx, s: S) {
  const { ctx } = rc;
  const n = s.rn.length;
  let leader = -Infinity;
  let trail = Infinity;
  for (const r of s.rn) {
    leader = Math.max(leader, r.x);
    trail = Math.min(trail, r.x);
  }
  const span = clamp(leader - trail + 16, 22, 60);
  const mid = (leader + trail) / 2;
  const tx = mid - span * 0.42;
  const cam: { x: number; span: number } = (rc.cache.spCam ??= { x: tx, span });
  const kk = 1 - Math.exp(-rc.dt * 5);
  cam.x += (tx - cam.x) * kk;
  cam.span += (span - cam.span) * kk;
  const ppm = W / cam.span;
  const sx = (m: number) => (m - cam.x) * ppm;

  const sky = ctx.createLinearGradient(0, 0, 0, 120);
  sky.addColorStop(0, "#5aa8ff");
  sky.addColorStop(1, "#bfe3ff");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, 120);
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  for (let i = 0; i < 4; i++) {
    const x = (((i * 380 - cam.x * 4) % 1600) + 1600) % 1600 - 160;
    ctx.beginPath();
    ctx.ellipse(x, 40 + (i % 2) * 22, 60, 14, 0, 0, TAU);
    ctx.ellipse(x + 40, 34 + (i % 2) * 22, 40, 14, 0, 0, TAU);
    ctx.fill();
  }
  const stands = layer(rc, "sp-stands", (g) => drawStands(g, s.seed), 1280, 236);
  const so = (((cam.x * 20 * 0.35) % 1280) + 1280) % 1280;
  ctx.drawImage(stands, -so, 64, 1280, 236);
  ctx.drawImage(stands, 1280 - so, 64, 1280, 236);
  for (let i = 0; i < 3; i++) {
    if (Math.random() < rc.dt * 6) {
      rc.particles.add({ k: PK.GLOW, x: Math.random() * W, y: 80 + Math.random() * 190, life: 0.15, s0: 14, s1: 4, color: "#ffffff", add: true });
    }
  }
  const ads = layer(rc, "sp-ads", drawAds, 1280, 34);
  const ao = (((cam.x * ppm) % 1280) + 1280) % 1280;
  ctx.drawImage(ads, -ao, 300, 1280, 34);
  ctx.drawImage(ads, 1280 - ao, 300, 1280, 34);
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(0, 333, W, 3);

  const tile = layer(rc, "sp-tile", (g) => drawTrackTile(g, s.seed), 256, TRACK_B - TRACK_Y);
  const to = (((cam.x * ppm) % 256) + 256) % 256;
  for (let x = -to; x < W; x += 256) ctx.drawImage(tile, x, TRACK_Y, 256, TRACK_B - TRACK_Y);
  ctx.fillStyle = "#2f7a3a";
  ctx.fillRect(0, TRACK_B, W, H - TRACK_B);
  const laneH = (TRACK_B - TRACK_Y - 12) / n;
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  for (let i = 0; i <= n; i++) ctx.fillRect(0, TRACK_Y + 6 + i * laneH - 1.5, W, 3);
  for (let m = 0; m <= DIST; m += 10) {
    const x = sx(m);
    if (x < -80 || x > W + 80) continue;
    ctx.fillStyle = m === 0 ? "#ffffff" : "rgba(255,255,255,0.45)";
    ctx.fillRect(x - (m === 0 ? 3 : 1.5), TRACK_Y + 6, m === 0 ? 6 : 3, TRACK_B - TRACK_Y - 12);
    if (m > 0 && m < DIST) txt(ctx, fa(m), x + 30, TRACK_B - 26, { size: 34, weight: 900, color: "rgba(255,255,255,0.28)" });
  }
  const fx = sx(DIST);
  if (fx > -60 && fx < W + 60) {
    const sq = 12;
    for (let yy = TRACK_Y + 6, k = 0; yy < TRACK_B - 6; yy += sq, k++)
      for (let c = 0; c < 2; c++) {
        ctx.fillStyle = (k + c) % 2 === 0 ? "#ffffff" : "#111111";
        ctx.fillRect(fx + c * sq - sq, yy, sq, Math.min(sq, TRACK_B - 6 - yy));
      }
    ctx.fillStyle = "#9ca3af";
    ctx.fillRect(fx - 64, 196, 8, 140);
    ctx.fillRect(fx + 56, 196, 8, 140);
    const bg = ctx.createLinearGradient(0, 196, 0, 250);
    bg.addColorStop(0, "#ef4444");
    bg.addColorStop(1, "#991b1b");
    rrPath(ctx, fx - 120, 192, 240, 56, 10);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 3;
    ctx.stroke();
    txt(ctx, "خط پایان", fx, 221, { size: 28, weight: 900, color: "#ffffff" });
  }
  s.rn.forEach((r, i) => {
    const col = rc.players[i]?.color ?? "#ffffff";
    const ground = TRACK_Y + 6 + (i + 1) * laneH - 10;
    const scale = clamp(laneH / 120, 0.55, 1.2);
    const x = sx(r.x);
    ctx.save();
    ctx.globalAlpha = 0.85;
    rrPath(ctx, 8, ground - laneH + 18, 34, laneH - 22, 8);
    ctx.fillStyle = rgba(col, 0.85);
    ctx.fill();
    ctx.restore();
    txt(ctx, fa(i + 1), 25, ground - laneH / 2 + 4, { size: 20, weight: 900, color: "#ffffff" });
    if (x < -20) {
      const by = ground - 40 * scale;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(52, by);
      ctx.lineTo(70, by - 12);
      ctx.lineTo(70, by + 12);
      ctx.closePath();
      ctx.fill();
      txt(ctx, `${fa(Math.round(cam.x - r.x))}م`, 95, by, { size: 16, weight: 800, color: "#ffffff", stroke: "rgba(0,0,0,0.6)", sw: 4 });
      return;
    }
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.beginPath();
    ctx.ellipse(x, ground + 2, 26 * scale, 6 * scale, 0, 0, TAU);
    ctx.fill();
    if (r.v > 9) {
      ctx.strokeStyle = rgba("#ffffff", Math.min(0.6, (r.v - 9) / 8));
      ctx.lineWidth = 3;
      for (let k = 0; k < 4; k++) {
        const ly = ground - (20 + k * 22) * scale;
        const lx = x - (40 + ((rc.time * 900 + k * 40) % 80)) * scale;
        ctx.beginPath();
        ctx.moveTo(lx, ly);
        ctx.lineTo(lx - 40 * scale, ly);
        ctx.stroke();
      }
    }
    const pose = r.fin >= 0 && r.v < 2 ? poseCheer(rc.time + i) : r.v > 0.3 ? poseRun(r.ph * Math.PI, clamp(r.v / 10, 0.3, 1)) : poseIdle(rc.time + i);
    drawStick(ctx, x, ground, scale, col, pose, { hat: "band", hatColor: "#ffffff", eyes: r.fin >= 0 ? "happy" : "open" });
    const last: number[] = (rc.cache.spPh ??= []);
    const stepIdx = Math.floor(r.ph);
    if (last[i] !== undefined && stepIdx !== last[i] && r.v > 2) {
      rc.particles.burst(x - 6 * scale, ground, { k: PK.SMOKE, n: 2, color: ["#e8b4a0", "#d99a85"], angle: Math.PI, spread: 1.2, speed: [20, 60], life: [0.3, 0.5], size: [3 * scale, 5 * scale], end: 2, drag: 3 });
      if (r.v > 6) sfx.play("step");
    }
    last[i] = stepIdx;
    const place = s.order.indexOf(i);
    if (place >= 0) {
      const medal = ["#ffd166", "#cbd5e1", "#d4915a", "#94a3b8"][place] ?? "#94a3b8";
      ctx.beginPath();
      ctx.arc(x, ground - 150 * scale, 16, 0, TAU);
      ctx.fillStyle = medal;
      ctx.fill();
      ctx.strokeStyle = shade(medal, -0.5);
      ctx.lineWidth = 3;
      ctx.stroke();
      txt(ctx, fa(place + 1), x, ground - 149 * scale, { size: 18, weight: 900, color: "#1f2937" });
    }
  });
}

function hud(rc: RenderCtx, s: S) {
  const { ctx } = rc;
  const x0 = 240;
  const x1 = 1040;
  const y = 92;
  rrPath(ctx, x0 - 20, y - 16, x1 - x0 + 40, 32, 16);
  ctx.fillStyle = "rgba(10,14,30,0.6)";
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.25)";
  ctx.fillRect(x0, y - 2, x1 - x0, 4);
  for (let k = 0; k < 4; k++) {
    ctx.fillStyle = (k % 2 === 0) ? "#ffffff" : "#111111";
    ctx.fillRect(x1 + (k % 2) * 5, y - 10 + Math.floor(k / 2) * 10, 5, 10);
  }
  s.rn.forEach((r, i) => {
    const px = x0 + (x1 - x0) * clamp(r.x / DIST, 0, 1);
    ctx.beginPath();
    ctx.arc(px, y, 9, 0, TAU);
    ctx.fillStyle = rc.players[i]?.color ?? "#ffffff";
    ctx.fill();
    ctx.strokeStyle = "#0b1020";
    ctx.lineWidth = 2.5;
    ctx.stroke();
  });
  if (rc.phase === "play" && s.t < 4) {
    txt(ctx, "متناوب بزن: ۱ • ۲ • ۱ • ۲", W / 2, 140, { size: 34, weight: 900, color: "#ffd166", stroke: "rgba(0,0,0,0.6)", sw: 7, alpha: 0.7 + 0.3 * Math.sin(rc.time * 14) });
  }
}

function onFx(rc: RenderCtx, f: FxEvent) {
  if (f.k !== "finish") return;
  const col = rc.players[f.c]?.color ?? "#ffffff";
  rc.particles.burst(W * 0.6, 240, { k: PK.CONFETTI, n: f.v === 1 ? 90 : 30, color: [col, "#ffffff", "#ffd166", "#22d36b", "#2f8bff"], speed: [100, 380], life: [1.2, 2.2], size: [4, 7], g: 260, drag: 1.4, vr: 12, end: 1 });
  sfx.play(f.v === 1 ? "finish" : "lap");
  rc.shake(f.v === 1 ? 6 : 2);
}

function icon(ctx: CanvasRenderingContext2D, s: number, t: number) {
  ctx.save();
  ctx.translate(s / 2, s / 2);
  ctx.scale(s / 110, s / 110);
  ctx.strokeStyle = "rgba(255,255,255,0.55)";
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  for (let k = 0; k < 4; k++) {
    const y = -26 + k * 14;
    const o = (t * 120 + k * 30) % 50;
    ctx.beginPath();
    ctx.moveTo(-52 + o * 0.2, y);
    ctx.lineTo(-30 + o * 0.2, y);
    ctx.stroke();
  }
  ctx.fillStyle = "#c4553b";
  ctx.fillRect(-55, 34, 110, 10);
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  ctx.fillRect(-55, 33, 110, 2);
  drawStick(ctx, 4, 36, 0.62, "#22d36b", poseRun(t * 10, 1), { hat: "band", hatColor: "#ffffff" });
  ctx.restore();
}

const sprint: GameDef = {
  id: "sprint",
  name: "دوی ۱۰۰ متر",
  tagline: "هر چه سریع‌تر دکمه را بزنی، تندتر می‌دوی!",
  howTo: ["دکمه ۱ و ۲ را به‌طور متناوب بزن (۱ ۲ ۱ ۲...)", "ضربه‌های متناوب و هماهنگ = دویدن سریع‌تر", "اولین نفری که به خط پایان برسد برنده است"],
  accent: "#22d36b",
  init,
  step,
  result: (s: S) => (s.done ? { winner: s.winner } : null),
  render,
  hud,
  onFx,
  icon,
};

void makeCanvas;
export default sprint;
