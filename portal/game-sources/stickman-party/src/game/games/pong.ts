import type { GameDef, PlayerInfo, PlayerInput, RenderCtx, SimCtx, FxEvent } from "../types";
import { W, H, TAU, shade, rgba, seeded, fa, clamp } from "../util";
import { layer, txt, rrPath } from "../draw";
import { PK, sfx, glowSprite } from "../fx";

interface Pad { p: number; lives: number; flash: number; dead: boolean }
interface S {
  seed: number;
  t: number;
  bx: number;
  by: number;
  vx: number;
  vy: number;
  pads: Pad[];
  walls: number[];
  serve: number;
  spd: number;
  done: boolean;
  winner: number;
  flash: number;
  _tr: number[];
}

const PB = { x: 34, y: 88, w: 1212, h: 606 };
const POFF = 30;
const BR = 11;
const LIVES = 3;
const NOIN: PlayerInput = { down: false, tap: false, b: false, bTap: false };
/** wall 0 = top, 1 = bottom, 2 = left, 3 = right */
const padLen = (w: number) => (w < 2 ? 156 : 134);
const CX = PB.x + PB.w / 2;
const CY = PB.y + PB.h / 2;

function init(players: PlayerInfo[], ctx: SimCtx): S {
  const n = players.length;
  const walls = n === 2 ? [0, 1] : n === 3 ? [0, 1, 2] : [0, 1, 2, 3];
  return {
    seed: Math.floor(ctx.rand() * 1e9),
    t: 0,
    bx: CX,
    by: CY,
    vx: 0,
    vy: 0,
    pads: players.map((_, i) => ({ p: walls[i] < 2 ? PB.x + PB.w / 2 : PB.y + PB.h / 2, lives: LIVES, flash: 0, dead: false })),
    walls,
    serve: 1.6,
    spd: 345,
    done: false,
    winner: -1,
    flash: 0,
    _tr: [],
  };
}

const wallMid = (w: number) => (w < 2 ? PB.x + PB.w / 2 : PB.y + PB.h / 2);

function step(st: S, inputs: PlayerInput[], dt: number, ctx: SimCtx) {
  st.t += dt;
  st.flash = Math.max(0, st.flash - dt * 2.2);
  st.pads.forEach((pd, i) => {
    pd.flash = Math.max(0, pd.flash - dt * 3);
    if (pd.dead) return;
    const inp = inputs[i] ?? NOIN;
    const horiz = st.walls[i] < 2;
    const len = padLen(st.walls[i]);
    const dir = (inp.b ? 1 : 0) - (inp.down ? 1 : 0);
    if (dir !== 0) pd.p += dir * 455 * dt;
    const lo = (horiz ? PB.x : PB.y) + len / 2 + 10;
    const hi = (horiz ? PB.x + PB.w : PB.y + PB.h) - len / 2 - 10;
    pd.p = clamp(pd.p, lo, hi);
  });
  if (st.serve > 0) {
    st.serve -= dt;
    if (st.serve <= 0) {
      const live = st.pads.map((p, i) => (p.dead ? -1 : i)).filter((i) => i >= 0);
      const ti = live.length ? live[Math.floor(Math.random() * live.length)] : 0;
      const w = st.walls[ti];
      let ang = w === 0 ? Math.PI / 2 : w === 1 ? -Math.PI / 2 : w === 2 ? 0 : Math.PI;
      ang += (Math.random() - 0.5) * 0.7;
      st.bx = CX;
      st.by = CY;
      st.vx = Math.cos(ang) * st.spd;
      st.vy = Math.sin(ang) * st.spd;
      st._tr.length = 0;
      ctx.emit("serve", CX, CY, ti, st.spd);
    }
    return;
  }
  const hitPad = (w: number, pi: number) => {
    const pd = st.pads[pi];
    const len = padLen(w);
    const horiz = w < 2;
    const off = clamp((horiz ? st.bx - pd.p : st.by - pd.p) / (len / 2 + BR), -1, 1);
    const ang = off * 0.95;
    st.spd = Math.min(770, st.spd + 11);
    if (w === 0) {
      st.vx = Math.sin(ang) * st.spd;
      st.vy = Math.cos(ang) * st.spd;
      st.by = PB.y + POFF + 9 + BR;
    } else if (w === 1) {
      st.vx = Math.sin(ang) * st.spd;
      st.vy = -Math.cos(ang) * st.spd;
      st.by = PB.y + PB.h - POFF - 9 - BR;
    } else if (w === 2) {
      st.vy = Math.sin(ang) * st.spd;
      st.vx = Math.cos(ang) * st.spd;
      st.bx = PB.x + POFF + 9 + BR;
    } else {
      st.vy = Math.sin(ang) * st.spd;
      st.vx = -Math.cos(ang) * st.spd;
      st.bx = PB.x + PB.w - POFF - 9 - BR;
    }
    pd.flash = 1;
    ctx.emit("hit", st.bx, st.by, pi, st.spd);
  };
  const goal = (w: number, pi: number) => {
    if (pi >= 0 && !st.pads[pi].dead) {
      st.pads[pi].lives--;
      st.flash = 1;
      ctx.emit("goal", st.bx, st.by, pi, st.pads[pi].lives);
      if (st.pads[pi].lives <= 0) {
        st.pads[pi].dead = true;
        ctx.emit("elim", CX, CY, pi);
      }
    }
    st.bx = CX;
    st.by = CY;
    st.vx = 0;
    st.vy = 0;
    st.spd = Math.max(340, st.spd - 70);
    st.serve = 1.35;
    st._tr.length = 0;
  };
  const collide = (): boolean => {
    const owner = (w: number) => st.walls.indexOf(w);
    const o0 = owner(0);
    const o1 = owner(1);
    const o2 = owner(2);
    const o3 = owner(3);
    const solid0 = o0 < 0 || st.pads[o0].dead;
    const solid1 = o1 < 0 || st.pads[o1].dead;
    const solid2 = o2 < 0 || st.pads[o2].dead;
    const solid3 = o3 < 0 || st.pads[o3].dead;
    if (st.by + BR < PB.y) {
      goal(0, o0);
      return true;
    }
    if (st.by - BR > PB.y + PB.h) {
      goal(1, o1);
      return true;
    }
    if (st.bx + BR < PB.x) {
      goal(2, o2);
      return true;
    }
    if (st.bx - BR > PB.x + PB.w) {
      goal(3, o3);
      return true;
    }
    if (st.vy < 0 && st.by - BR <= PB.y + POFF + 9) {
      if (!solid0 && Math.abs(st.bx - st.pads[o0].p) < padLen(0) / 2 + BR) {
        hitPad(0, o0);
        return true;
      }
      if (solid0 && st.by - BR < PB.y + 6) {
        st.by = PB.y + 6 + BR;
        st.vy = Math.abs(st.vy) + 8;
        st.vx += (Math.random() - 0.5) * 40;
        ctx.emit("wall", st.bx, PB.y + 6, -1, 0);
        return true;
      }
    }
    if (st.vy > 0 && st.by + BR >= PB.y + PB.h - POFF - 9) {
      if (!solid1 && Math.abs(st.bx - st.pads[o1].p) < padLen(1) / 2 + BR) {
        hitPad(1, o1);
        return true;
      }
      if (solid1 && st.by + BR > PB.y + PB.h - 6) {
        st.by = PB.y + PB.h - 6 - BR;
        st.vy = -Math.abs(st.vy) - 8;
        st.vx += (Math.random() - 0.5) * 40;
        ctx.emit("wall", st.bx, PB.y + PB.h - 6, -1, 1);
        return true;
      }
    }
    if (st.vx < 0 && st.bx - BR <= PB.x + POFF + 9) {
      if (!solid2 && Math.abs(st.by - st.pads[o2].p) < padLen(2) / 2 + BR) {
        hitPad(2, o2);
        return true;
      }
      if (solid2 && st.bx - BR < PB.x + 6) {
        st.bx = PB.x + 6 + BR;
        st.vx = Math.abs(st.vx) + 8;
        st.vy += (Math.random() - 0.5) * 40;
        ctx.emit("wall", PB.x + 6, st.by, -1, 2);
        return true;
      }
    }
    if (st.vx > 0 && st.bx + BR >= PB.x + PB.w - POFF - 9) {
      if (!solid3 && Math.abs(st.by - st.pads[o3].p) < padLen(3) / 2 + BR) {
        hitPad(3, o3);
        return true;
      }
      if (solid3 && st.bx + BR > PB.x + PB.w - 6) {
        st.bx = PB.x + PB.w - 6 - BR;
        st.vx = -Math.abs(st.vx) - 8;
        st.vy += (Math.random() - 0.5) * 40;
        ctx.emit("wall", PB.x + PB.w - 6, st.by, -1, 3);
        return true;
      }
    }
    return false;
  };
  let rem = Math.hypot(st.vx, st.vy) * dt;
  for (let guard = 0; guard < 60 && rem > 0; guard++) {
    const mag = Math.hypot(st.vx, st.vy) || 1;
    const d = Math.min(7, rem);
    rem -= d;
    st.bx += (st.vx / mag) * d;
    st.by += (st.vy / mag) * d;
    if (collide()) {
      if (st.serve > 0) break;
    }
  }
  st._tr.push(Math.round(st.bx * 10) / 10, Math.round(st.by * 10) / 10);
  if (st._tr.length > 34) st._tr.splice(0, st._tr.length - 34);
  if (!st.done) {
    const alive = st.pads.filter((p) => !p.dead);
    if (alive.length <= 1) {
      st.done = true;
      st.winner = alive.length === 1 ? st.pads.indexOf(alive[0]) : -1;
    } else if (st.t > 180) {
      st.done = true;
      st.winner = -1;
    }
  }
}

/* ------------------------------ render ------------------------------ */

function drawBg(g: CanvasRenderingContext2D, seed: number) {
  g.fillStyle = "#04060f";
  g.fillRect(0, 0, W, H);
  const R = seeded(seed + 6);
  const gr = g.createRadialGradient(CX, CY, 30, CX, CY, 780);
  gr.addColorStop(0, "#12224a");
  gr.addColorStop(0.6, "#081029");
  gr.addColorStop(1, "#03050e");
  g.fillStyle = gr;
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 180; i++) {
    g.fillStyle = `rgba(160,200,255,${0.06 + R() * 0.16})`;
    g.fillRect(R() * W, R() * H, 2, 2);
  }
  g.save();
  g.beginPath();
  g.rect(PB.x, PB.y, PB.w, PB.h);
  g.clip();
  g.strokeStyle = "rgba(80,140,255,0.10)";
  g.lineWidth = 1.5;
  for (let x = PB.x; x <= PB.x + PB.w; x += 44) {
    g.beginPath();
    g.moveTo(x, PB.y);
    g.lineTo(x, PB.y + PB.h);
    g.stroke();
  }
  for (let y = PB.y; y <= PB.y + PB.h; y += 44) {
    g.beginPath();
    g.moveTo(PB.x, y);
    g.lineTo(PB.x + PB.w, y);
    g.stroke();
  }
  g.strokeStyle = "rgba(120,180,255,0.28)";
  g.lineWidth = 3;
  g.beginPath();
  g.arc(CX, CY, 92, 0, TAU);
  g.stroke();
  g.beginPath();
  g.arc(CX, CY, 10, 0, TAU);
  g.fillStyle = "rgba(120,180,255,0.3)";
  g.fill();
  g.setLineDash([16, 14]);
  g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(PB.x, CY);
  g.lineTo(PB.x + PB.w, CY);
  g.stroke();
  g.beginPath();
  g.moveTo(CX, PB.y);
  g.lineTo(CX, PB.y + PB.h);
  g.stroke();
  g.setLineDash([]);
  g.restore();
  g.strokeStyle = "rgba(120,180,255,0.55)";
  g.lineWidth = 4;
  g.strokeRect(PB.x, PB.y, PB.w, PB.h);
  g.strokeStyle = "rgba(190,225,255,0.18)";
  g.lineWidth = 1.5;
  g.strokeRect(PB.x + 5, PB.y + 5, PB.w - 10, PB.h - 10);
}

function padRect(w: number, p: number): [number, number, number, number] {
  const len = padLen(w);
  if (w === 0) return [p - len / 2, PB.y + POFF - 9, len, 18];
  if (w === 1) return [p - len / 2, PB.y + PB.h - POFF - 9, len, 18];
  if (w === 2) return [PB.x + POFF - 9, p - len / 2, 18, len];
  return [PB.x + PB.w - POFF - 9, p - len / 2, 18, len];
}

function render(rc: RenderCtx, st: S) {
  const { ctx } = rc;
  ctx.drawImage(layer(rc, "pg-bg", (g) => drawBg(g, st.seed)), 0, 0, W, H);
  st.pads.forEach((pd, i) => {
    const w = st.walls[i];
    const col = rc.players[i]?.color ?? "#ffffff";
    const [x, y, pw, ph] = padRect(w, pd.p);
    const horiz = w < 2;
    // goal strip on the wall
    ctx.save();
    const sg = horiz
      ? ctx.createLinearGradient(0, w === 0 ? PB.y - 4 : PB.y + PB.h + 4, 0, w === 0 ? PB.y + 26 : PB.y + PB.h - 26)
      : ctx.createLinearGradient(w === 2 ? PB.x - 4 : PB.x + PB.w + 4, 0, w === 2 ? PB.x + 26 : PB.x + PB.w - 26, 0);
    sg.addColorStop(0, rgba(col, pd.dead ? 0.1 : 0.85));
    sg.addColorStop(1, rgba(col, 0));
    ctx.fillStyle = sg;
    if (horiz) ctx.fillRect(PB.x, w === 0 ? PB.y - 4 : PB.y + PB.h - 4, PB.w, 30);
    else ctx.fillRect(w === 2 ? PB.x - 4 : PB.x + PB.w - 4, PB.y, 30, PB.h);
    ctx.restore();
    // paddle
    ctx.save();
    ctx.shadowColor = col;
    ctx.shadowBlur = pd.dead ? 0 : 16 + pd.flash * 22;
    const g = ctx.createLinearGradient(x, y, x + pw, y + ph);
    g.addColorStop(0, pd.dead ? "#3f4453" : shade(col, 0.55));
    g.addColorStop(0.5, pd.dead ? "#2b2f3a" : col);
    g.addColorStop(1, pd.dead ? "#1c1f27" : shade(col, -0.45));
    rrPath(ctx, x, y, pw, ph, 9);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.restore();
    rrPath(ctx, x + 2, y + 2, pw - 4, ph - 4, 7);
    ctx.strokeStyle = pd.dead ? "rgba(255,255,255,0.15)" : "rgba(255,255,255,0.65)";
    ctx.lineWidth = 2;
    ctx.stroke();
    if (pd.flash > 0) {
      rrPath(ctx, x - 5, y - 5, pw + 10, ph + 10, 12);
      ctx.strokeStyle = rgba("#ffffff", pd.flash * 0.8);
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    // lives
    for (let k = 0; k < LIVES; k++) {
      const on = k < pd.lives;
      const lx = horiz ? x + 12 + k * 16 : x + pw / 2 + (k - (LIVES - 1) / 2) * 16;
      const ly = horiz ? y + ph / 2 + (k - (LIVES - 1) / 2) * 16 : y + 12 + k * 16;
      ctx.beginPath();
      ctx.arc(lx, ly, 5, 0, TAU);
      ctx.fillStyle = on ? col : "rgba(255,255,255,0.14)";
      ctx.fill();
      if (on) {
        ctx.strokeStyle = "rgba(255,255,255,0.7)";
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
    }
    const label = pd.dead ? `${rc.players[i]?.name ?? ""} (حذف)` : rc.players[i]?.name ?? "";
    const nx = horiz ? x + pw / 2 : w === 2 ? x - 26 : x + pw + 26;
    const ny = horiz ? (w === 0 ? y - 26 : y + ph + 26) : y + ph / 2;
    txt(ctx, label, nx, ny, { size: 15, weight: 800, color: pd.dead ? "#6b7280" : col, stroke: "rgba(0,0,0,0.7)", sw: 4, maxW: 200 });
  });
  // ball trail
  const tr = st._tr;
  for (let i = 0; i + 1 < tr.length; i += 2) {
    const a = (i / tr.length) * 0.5;
    ctx.fillStyle = `rgba(180,220,255,${a})`;
    ctx.beginPath();
    ctx.arc(tr[i], tr[i + 1], BR * (0.3 + a), 0, TAU);
    ctx.fill();
  }
  if (st.serve <= 0) {
    ctx.globalCompositeOperation = "lighter";
    ctx.drawImage(glowSprite("#7dd3fc"), st.bx - 30, st.by - 30, 60, 60);
    ctx.globalCompositeOperation = "source-over";
    const bg = ctx.createRadialGradient(st.bx - 3, st.by - 3, 1, st.bx, st.by, BR);
    bg.addColorStop(0, "#ffffff");
    bg.addColorStop(0.6, "#dbeafe");
    bg.addColorStop(1, "#60a5fa");
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(st.bx, st.by, BR, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = "#1e3a8a";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  } else {
    const n = Math.max(1, Math.ceil(st.serve));
    txt(ctx, fa(n), CX, CY, { size: 120, weight: 900, color: "#7dd3fc", stroke: "#0b1030", sw: 12, alpha: 0.9, glow: "#38bdf8", blur: 26 });
    txt(ctx, "آماده...", CX, CY + 90, { size: 24, weight: 800, color: "#cbd5e1" });
  }
  if (st.flash > 0) {
    ctx.fillStyle = `rgba(255,255,255,${st.flash * 0.16})`;
    ctx.fillRect(0, 0, W, H);
  }
}

function onFx(rc: RenderCtx, f: FxEvent) {
  const P = rc.particles;
  const col = f.c >= 0 ? rc.players[f.c]?.color ?? "#ffffff" : "#7dd3fc";
  switch (f.k) {
    case "hit":
      P.ring(f.x, f.y, col, 46, 0.35, 4);
      P.burst(f.x, f.y, { k: PK.SPARK, n: 10, color: ["#ffffff", col], speed: [80, 260], life: [0.12, 0.3], size: [1.5, 3], add: true, drag: 4 });
      P.text(f.x, f.y - 26, "تق!", col, 22);
      sfx.play("bump", 0.55 + Math.min(0.5, f.v / 900));
      rc.shake(3 + Math.min(7, f.v / 120));
      break;
    case "wall":
      P.burst(f.x, f.y, { k: PK.SPARK, n: 5, color: ["#bae6fd", "#ffffff"], speed: [50, 180], life: [0.1, 0.25], size: [1.2, 2.4], add: true, drag: 4 });
      sfx.play("ric");
      break;
    case "serve":
      P.ring(CX, CY, "#7dd3fc", 90, 0.5, 5);
      sfx.play("tick");
      break;
    case "goal":
      P.burst(f.x, f.y, { k: PK.DOT, n: 30, color: [col, "#ffffff", shade(col, 0.5)], speed: [60, 300], life: [0.3, 0.8], size: [2, 5], add: true, g: 200, drag: 2 });
      P.ring(f.x, f.y, col, 180, 0.6, 7);
      P.text(f.x, f.y, "گل شد!", col, 34);
      sfx.play("crash");
      rc.shake(12);
      break;
    case "elim":
      P.burst(CX, CY, { k: PK.STAR, n: 18, color: ["#ffffff", col], speed: [100, 320], life: [0.4, 0.9], size: [5, 11], add: true, drag: 2.5, vr: 6 });
      sfx.play("die");
      break;
  }
}

function icon(ctx: CanvasRenderingContext2D, s: number, t: number) {
  ctx.save();
  ctx.translate(s / 2, s / 2);
  ctx.scale(s / 110, s / 110);
  ctx.strokeStyle = "rgba(120,180,255,0.5)";
  ctx.lineWidth = 3;
  ctx.strokeRect(-48, -38, 96, 76);
  ctx.setLineDash([8, 7]);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-48, 0);
  ctx.lineTo(48, 0);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(0, 0, 14, 0, TAU);
  ctx.stroke();
  const bob = Math.sin(t * 3) * 16;
  ctx.shadowColor = "#ff3d5a";
  ctx.shadowBlur = 12;
  rrPath(ctx, -46, -36 + bob, 34, 9, 5);
  ctx.fillStyle = "#ff3d5a";
  ctx.fill();
  ctx.shadowColor = "#2f8bff";
  rrPath(ctx, 12, -6 - bob, 34, 9, 5);
  ctx.fillStyle = "#2f8bff";
  ctx.fill();
  ctx.shadowBlur = 0;
  const bx = -30 + ((t * 90) % 60);
  const by = -20 - bob + Math.sin(t * 6) * 8;
  ctx.globalCompositeOperation = "lighter";
  ctx.drawImage(glowSprite("#7dd3fc"), bx - 14, by - 14, 28, 28);
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(bx, by, 5, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = "rgba(180,220,255,0.7)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(bx - 18, by);
  ctx.lineTo(bx - 6, by);
  ctx.stroke();
  ctx.restore();
}

const pong: GameDef = {
  id: "pong",
  name: "پینگ‌پنگ چهارسو",
  tagline: "بازیکنی که توپ از دروازه‌اش رد شود یک جان از دست می‌دهد!",
  howTo: ["دکمه ۱ (نگه دار): حرکت راکت به چپ (یا بالا)", "دکمه ۲ (نگه دار): حرکت راکت به راست (یا پایین)", "۳ جان داری؛ آخرین بازیکنِ زنده برنده است"],
  accent: "#38bdf8",
  init,
  step,
  result: (st: S) => (st.done ? { winner: st.winner } : null),
  render,
  onFx,
  pos: (st: S, i: number) => {
    const w = st.walls[i];
    if (w === undefined) return null;
    const [x, y, pw, ph] = padRect(w, st.pads[i].p);
    if (w === 0) return { x: x + pw / 2, y: y + ph + 46 };
    if (w === 1) return { x: x + pw / 2, y: y - 46 };
    if (w === 2) return { x: x + pw + 46, y: y + ph / 2 };
    return { x: x - 46, y: y + ph / 2 };
  },
  icon,
};

export default pong;
