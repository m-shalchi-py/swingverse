import { W, H, TAU, shade, clamp } from "./util";
import type { RenderCtx } from "./types";

export const FONT = 'Vazirmatn, Tahoma, "Segoe UI", Arial, sans-serif';
export const font = (size: number, weight = 800) => `${weight} ${Math.max(1, Math.round(size))}px ${FONT}`;

export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
}

/** Cached static layer, regenerated when pixel ratio changes. */
export function layer(
  rc: RenderCtx,
  key: string,
  draw: (g: CanvasRenderingContext2D) => void,
  w = W,
  h = H
): HTMLCanvasElement {
  const e = rc.cache[key] as { c: HTMLCanvasElement; k: number } | undefined;
  if (e && e.k === rc.k) return e.c;
  const c = makeCanvas(w * rc.k, h * rc.k);
  const g = c.getContext("2d")!;
  g.scale(rc.k, rc.k);
  draw(g);
  rc.cache[key] = { c, k: rc.k };
  return c;
}

/** Persistent incremental paint layer (decals, trails). */
export function paintLayer(rc: RenderCtx, key: string, w = W, h = H) {
  const e = rc.cache[key] as { c: HTMLCanvasElement; g: CanvasRenderingContext2D; k: number } | undefined;
  if (e && e.k === rc.k) return { c: e.c, g: e.g, fresh: false };
  const c = makeCanvas(w * rc.k, h * rc.k);
  const g = c.getContext("2d")!;
  g.scale(rc.k, rc.k);
  rc.cache[key] = { c, g, k: rc.k };
  return { c, g, fresh: true };
}

export function rrPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export function star(ctx: CanvasRenderingContext2D, x: number, y: number, r1: number, r2: number, n = 5, rot = -Math.PI / 2) {
  ctx.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 === 0 ? r1 : r2;
    const a = rot + (i / (n * 2)) * TAU;
    if (i === 0) ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    else ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  ctx.closePath();
}

export interface TextOpts {
  size: number;
  weight?: number;
  color?: string | CanvasGradient;
  align?: CanvasTextAlign;
  base?: CanvasTextBaseline;
  stroke?: string;
  sw?: number;
  glow?: string;
  blur?: number;
  shadow?: boolean;
  alpha?: number;
  maxW?: number;
}

export function txt(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, o: TextOpts) {
  ctx.save();
  ctx.font = font(o.size, o.weight ?? 800);
  ctx.textAlign = o.align ?? "center";
  ctx.textBaseline = o.base ?? "middle";
  ctx.direction = "rtl";
  if (o.alpha !== undefined) ctx.globalAlpha *= o.alpha;
  const mw = o.maxW;
  const fill = (dx: number, dy: number) => {
    if (mw !== undefined) ctx.fillText(s, x + dx, y + dy, mw);
    else ctx.fillText(s, x + dx, y + dy);
  };
  if (o.shadow) {
    ctx.fillStyle = "rgba(0,0,0,0.5)";
    fill(o.size * 0.03, o.size * 0.07);
  }
  if (o.stroke) {
    ctx.lineJoin = "round";
    ctx.strokeStyle = o.stroke;
    ctx.lineWidth = o.sw ?? o.size * 0.14;
    if (mw !== undefined) ctx.strokeText(s, x, y, mw);
    else ctx.strokeText(s, x, y);
  }
  if (o.glow) {
    ctx.shadowColor = o.glow;
    ctx.shadowBlur = o.blur ?? 18;
  }
  ctx.fillStyle = o.color ?? "#ffffff";
  fill(0, 0);
  ctx.restore();
}

/** Glassy rounded panel. */
export function glass(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, accent?: string) {
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.55)";
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 14;
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, "rgba(34,30,74,0.94)");
  g.addColorStop(1, "rgba(12,12,32,0.96)");
  rrPath(ctx, x, y, w, h, r);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();
  ctx.save();
  rrPath(ctx, x, y, w, h, r);
  ctx.clip();
  const sh = ctx.createLinearGradient(0, y, 0, y + h * 0.45);
  sh.addColorStop(0, "rgba(255,255,255,0.10)");
  sh.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = sh;
  ctx.fillRect(x, y, w, h * 0.45);
  ctx.restore();
  rrPath(ctx, x + 1, y + 1, w - 2, h - 2, r);
  ctx.lineWidth = 2;
  ctx.strokeStyle = accent ?? "rgba(255,255,255,0.18)";
  ctx.stroke();
}

/* ------------------------------------------------------------------ */
/*                           Stick figure                              */
/* ------------------------------------------------------------------ */

export interface Pose {
  lean: number;
  hl: number;
  kl: number;
  hr: number;
  kr: number;
  sl: number;
  el: number;
  sr: number;
  er: number;
  bob: number;
  tilt: number;
}

export function poseIdle(t: number): Pose {
  const b = Math.sin(t * 2.4);
  return { lean: 0.02 * b, hl: 0.14, kl: 0.06, hr: -0.14, kr: 0.06, sl: 0.25 + 0.06 * b, el: 0.35, sr: -0.25 - 0.06 * b, er: 0.4, bob: 1.5 * b, tilt: 0.05 * b };
}

export function poseRun(ph: number, k = 1): Pose {
  const s = Math.sin(ph);
  const c = Math.cos(ph);
  return {
    lean: 0.08 + 0.2 * k,
    hl: s * 0.85 * k,
    kl: 0.15 + Math.max(0, c) * 1.35 * k,
    hr: -s * 0.85 * k,
    kr: 0.15 + Math.max(0, -c) * 1.35 * k,
    sl: -s * 1.05 * k,
    el: 0.5 + 0.9 * k,
    sr: s * 1.05 * k,
    er: 0.5 + 0.9 * k,
    bob: -Math.abs(c) * 5 * k + 2 * k,
    tilt: 0.05 * k,
  };
}

export function poseJump(up: boolean): Pose {
  return up
    ? { lean: 0.18, hl: 1.0, kl: 1.6, hr: 0.45, kr: 1.1, sl: 2.7, el: 0.35, sr: 2.2, er: 0.5, bob: -4, tilt: -0.12 }
    : { lean: 0.1, hl: 0.5, kl: 0.6, hr: -0.1, kr: 0.4, sl: 1.6, el: 0.4, sr: 1.1, er: 0.6, bob: -2, tilt: 0.05 };
}

export function poseCheer(t: number): Pose {
  const w = Math.sin(t * 9);
  return { lean: -0.05, hl: 0.28, kl: 0.12, hr: -0.28, kr: 0.12, sl: 2.75 + w * 0.25, el: 0.25, sr: -2.75 + w * 0.25, er: -0.25, bob: -Math.abs(Math.sin(t * 6)) * 12, tilt: -0.1 + w * 0.05 };
}

export function poseAim(): Pose {
  return { lean: -0.05, hl: 0.3, kl: 0.08, hr: -0.25, kr: 0.08, sl: Math.PI / 2, el: 0, sr: 0.2, er: 0.7, bob: 0, tilt: 0 };
}

export function poseHolster(t: number): Pose {
  const tw = Math.sin(t * 13) * 0.04;
  return { lean: 0.03, hl: 0.3, kl: 0.12, hr: -0.3, kr: 0.12, sl: 0.35 + tw, el: 0.9, sr: -0.2, er: 0.5, bob: Math.sin(t * 2) * 1.2, tilt: 0.04 };
}

export function poseHandsUp(t: number): Pose {
  const w = Math.sin(t * 5) * 0.08;
  return { lean: -0.06, hl: 0.2, kl: 0.1, hr: -0.2, kr: 0.1, sl: 2.9 + w, el: -0.4, sr: -2.9 - w, er: 0.4, bob: 0, tilt: -0.15 };
}

export function poseSad(t: number): Pose {
  return { lean: 0.25, hl: 0.12, kl: 0.15, hr: -0.12, kr: 0.15, sl: 0.1, el: 0.1, sr: -0.05, er: 0.1, bob: 2 + Math.sin(t * 1.5), tilt: 0.45 };
}

export function poseKick(): Pose {
  return { lean: 0.42, hl: 1.05, kl: 1.15, hr: -0.08, kr: 0.35, sl: 1.9, el: 0.12, sr: 0.4, er: 0.85, bob: -3, tilt: 0.1 };
}

export function posePush(): Pose {
  return { lean: 0.48, hl: 0.55, kl: 0.4, hr: 0.12, kr: 0.22, sl: 1.55, el: 0.12, sr: 1.35, er: 0.18, bob: 1, tilt: 0.14 };
}

export function poseThrow(): Pose {
  return { lean: -0.12, hl: 0.35, kl: 0.2, hr: -0.25, kr: 0.15, sl: 2.55, el: 0.2, sr: 0.35, er: 0.7, bob: -2, tilt: -0.08 };
}

/** Top-down arena stickman: feet at (x, y), faces movement angle. */
export function drawArenaStick(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string,
  a: number,
  speed: number,
  time: number,
  o: StickOpts & { scale?: number; pose?: Pose } = {}
) {
  const sc = o.scale ?? 0.52;
  const face = Math.cos(a) >= 0 ? 1 : -1;
  const pose =
    o.pose ??
    (speed > 36 ? poseRun(time * (5.4 + Math.min(8, speed * 0.016)), clamp(0.35 + speed / 260, 0.35, 1.15)) : poseIdle(time));
  ctx.save();
  if (o.alpha !== undefined) ctx.globalAlpha *= o.alpha;
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.beginPath();
  ctx.ellipse(x + 4, y + 5, 22 * (sc / 0.52), 7 * (sc / 0.52), 0, 0, TAU);
  ctx.fill();
  const rest: StickOpts = { ...o, face: o.face ?? face };
  delete (rest as { scale?: number }).scale;
  delete (rest as { pose?: Pose }).pose;
  drawStick(ctx, x, y + 10, sc, color, pose, rest);
  ctx.restore();
}

export interface StickOpts {
  face?: number;
  hat?: "band" | "cowboy" | "crown" | null;
  hatColor?: string;
  alpha?: number;
  gun?: boolean;
  eyes?: "open" | "x" | "happy" | "shut";
}

export function drawStick(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string, p: Pose, o: StickOpts = {}) {
  const face = o.face ?? 1;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s * face, s);
  if (o.alpha !== undefined) ctx.globalAlpha *= o.alpha;
  const hipX = 0;
  const hipY = -50 + p.bob;
  const nX = hipX + Math.sin(p.lean) * 40;
  const nY = hipY - Math.cos(p.lean) * 40;
  const ha = p.lean + p.tilt;
  const hX = nX + Math.sin(ha) * 19;
  const hY = nY - Math.cos(ha) * 19;
  const sX = nX + (hipX - nX) * 0.12;
  const sY = nY + (hipY - nY) * 0.12;
  const leg = (h: number, k: number): number[] => {
    const kx = hipX + Math.sin(h) * 26;
    const ky = hipY + Math.cos(h) * 26;
    const a = h - k;
    return [kx, ky, kx + Math.sin(a) * 26, ky + Math.cos(a) * 26];
  };
  const arm = (a: number, e: number): number[] => {
    const ex = sX + Math.sin(a) * 20;
    const ey = sY + Math.cos(a) * 20;
    const b = a + e;
    return [ex, ey, ex + Math.sin(b) * 19, ey + Math.cos(b) * 19];
  };
  const dark = shade(color, -0.62);
  const back = shade(color, -0.3);
  const light = shade(color, 0.5);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const seg = (ox: number, oy: number, q: number[]) => {
    ctx.moveTo(ox, oy);
    ctx.lineTo(q[0], q[1]);
    ctx.lineTo(q[2], q[3]);
  };
  const aB = arm(p.sr, p.er);
  const lB = leg(p.hr, p.kr);
  const aF = arm(p.sl, p.el);
  const lF = leg(p.hl, p.kl);

  // back limbs
  ctx.beginPath();
  seg(sX, sY, aB);
  seg(hipX, hipY, lB);
  ctx.strokeStyle = dark;
  ctx.lineWidth = 13;
  ctx.stroke();
  ctx.strokeStyle = back;
  ctx.lineWidth = 8;
  ctx.stroke();

  // front outline
  ctx.strokeStyle = dark;
  ctx.beginPath();
  ctx.moveTo(hipX, hipY);
  ctx.lineTo(nX, nY);
  ctx.lineWidth = 16;
  ctx.stroke();
  ctx.beginPath();
  seg(hipX, hipY, lF);
  seg(sX, sY, aF);
  ctx.lineWidth = 13;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(hX, hY, 18.5, 0, TAU);
  ctx.fillStyle = dark;
  ctx.fill();

  // fills
  ctx.strokeStyle = color;
  ctx.beginPath();
  ctx.moveTo(hipX, hipY);
  ctx.lineTo(nX, nY);
  ctx.lineWidth = 10.5;
  ctx.stroke();
  ctx.beginPath();
  seg(hipX, hipY, lF);
  ctx.lineWidth = 8;
  ctx.stroke();

  // head
  const hg = ctx.createRadialGradient(hX - 5, hY - 6, 2, hX, hY, 17);
  hg.addColorStop(0, light);
  hg.addColorStop(1, color);
  ctx.beginPath();
  ctx.arc(hX, hY, 15.5, 0, TAU);
  ctx.fillStyle = hg;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(hX - 5, hY - 7, 4, 0, TAU);
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.fill();

  // face
  ctx.save();
  ctx.translate(hX, hY);
  ctx.rotate(ha);
  const eyes = o.eyes ?? "open";
  if (eyes === "open") {
    for (const ex of [3.5, 10.5]) {
      ctx.beginPath();
      ctx.ellipse(ex, -2, 4, 4.8, 0, 0, TAU);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ex + 1.4, -1.6, 2.3, 0, TAU);
      ctx.fillStyle = "#11131a";
      ctx.fill();
    }
  } else if (eyes === "x") {
    ctx.strokeStyle = "#11131a";
    ctx.lineWidth = 2.2;
    for (const ex of [3.5, 10.5]) {
      ctx.beginPath();
      ctx.moveTo(ex - 3, -5);
      ctx.lineTo(ex + 3, 1);
      ctx.moveTo(ex + 3, -5);
      ctx.lineTo(ex - 3, 1);
      ctx.stroke();
    }
  } else if (eyes === "happy") {
    ctx.strokeStyle = "#11131a";
    ctx.lineWidth = 2.4;
    for (const ex of [3.5, 10.5]) {
      ctx.beginPath();
      ctx.arc(ex, 0, 3.4, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(7, 4, 4, 0.2, Math.PI - 0.2);
    ctx.stroke();
  } else {
    ctx.strokeStyle = "#11131a";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(1, -1);
    ctx.lineTo(6, -1);
    ctx.moveTo(8, -1);
    ctx.lineTo(13, -1);
    ctx.stroke();
  }

  // hats
  if (o.hat === "band") {
    const hc = o.hatColor ?? "#ffffff";
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, 15.6, 0, TAU);
    ctx.clip();
    ctx.fillStyle = hc;
    ctx.fillRect(-17, -11, 34, 6);
    ctx.restore();
    const wv = Math.sin(performance.now() / 90);
    ctx.strokeStyle = hc;
    ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.moveTo(-14, -8);
    ctx.quadraticCurveTo(-24, -12 + wv * 3, -33, -6 + wv * 4);
    ctx.moveTo(-14, -7);
    ctx.quadraticCurveTo(-22, -4 - wv * 2, -30, 1 - wv * 3);
    ctx.stroke();
  } else if (o.hat === "cowboy") {
    const hc = o.hatColor ?? "#7a4a24";
    ctx.fillStyle = shade(hc, 0.12);
    ctx.strokeStyle = shade(hc, -0.55);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-12, -11);
    ctx.quadraticCurveTo(-14, -31, -4, -30);
    ctx.quadraticCurveTo(0, -26, 4, -30);
    ctx.quadraticCurveTo(14, -31, 12, -11);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fillRect(-12, -16, 24, 4.5);
    ctx.beginPath();
    ctx.ellipse(0, -11, 27, 6, 0, 0, TAU);
    ctx.fillStyle = hc;
    ctx.fill();
    ctx.stroke();
  } else if (o.hat === "crown") {
    drawCrown(ctx, 0, -22, 0.85);
  }
  ctx.restore();

  // front arm on top
  ctx.beginPath();
  seg(sX, sY, aF);
  ctx.strokeStyle = color;
  ctx.lineWidth = 8;
  ctx.stroke();

  if (o.gun) {
    const ang = Math.atan2(aF[3] - aF[1], aF[2] - aF[0]);
    ctx.save();
    ctx.translate(aF[2], aF[3]);
    ctx.rotate(ang);
    ctx.fillStyle = "#2a2d35";
    ctx.fillRect(0, -3.5, 20, 6);
    ctx.fillStyle = "#4a4f5c";
    ctx.fillRect(2, -2.5, 16, 2);
    ctx.fillStyle = "#6b4226";
    ctx.save();
    ctx.translate(2, 2);
    ctx.rotate(1.2);
    ctx.fillRect(0, -3, 10, 6);
    ctx.restore();
    ctx.restore();
  }
  ctx.restore();
}

export function drawCrown(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  const g = ctx.createLinearGradient(0, -16, 0, 10);
  g.addColorStop(0, "#fff3a8");
  g.addColorStop(0.5, "#ffc93c");
  g.addColorStop(1, "#d68a00");
  ctx.beginPath();
  ctx.moveTo(-16, 8);
  ctx.lineTo(-19, -11);
  ctx.lineTo(-8, -2);
  ctx.lineTo(0, -17);
  ctx.lineTo(8, -2);
  ctx.lineTo(19, -11);
  ctx.lineTo(16, 8);
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = "#8a5a00";
  ctx.lineWidth = 2;
  ctx.stroke();
  const gems: [number, number, string][] = [
    [0, 2, "#ff3d5a"],
    [-9, 3, "#2f8bff"],
    [9, 3, "#22d36b"],
  ];
  for (const [gx, gy, gc] of gems) {
    ctx.beginPath();
    ctx.arc(gx, gy, 2.6, 0, TAU);
    ctx.fillStyle = gc;
    ctx.fill();
  }
  ctx.restore();
}

export function drawTrophy(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, t: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  const gold = ctx.createLinearGradient(-60, 0, 60, 0);
  gold.addColorStop(0, "#a8740a");
  gold.addColorStop(0.3, "#ffd24a");
  gold.addColorStop(0.48, "#fff6c9");
  gold.addColorStop(0.62, "#ffcf3a");
  gold.addColorStop(1, "#9c6a07");
  // handles
  ctx.lineWidth = 11;
  ctx.strokeStyle = "#d9a21b";
  ctx.beginPath();
  ctx.arc(-60, -64, 24, Math.PI * 0.55, Math.PI * 1.5);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(60, -64, 24, Math.PI * 1.5, Math.PI * 0.45);
  ctx.stroke();
  // bowl
  ctx.beginPath();
  ctx.moveTo(-60, -100);
  ctx.lineTo(60, -100);
  ctx.bezierCurveTo(60, -30, 30, -10, 12, -5);
  ctx.lineTo(-12, -5);
  ctx.bezierCurveTo(-30, -10, -60, -30, -60, -100);
  ctx.closePath();
  ctx.fillStyle = gold;
  ctx.fill();
  ctx.strokeStyle = "#8a5a00";
  ctx.lineWidth = 2.5;
  ctx.stroke();
  // shine sweep
  ctx.save();
  ctx.clip();
  const sx = ((t * 0.6) % 1.6) * 200 - 160;
  ctx.fillStyle = "rgba(255,255,255,0.45)";
  ctx.beginPath();
  ctx.moveTo(sx, -110);
  ctx.lineTo(sx + 22, -110);
  ctx.lineTo(sx - 18, 0);
  ctx.lineTo(sx - 40, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  // rim
  ctx.beginPath();
  ctx.ellipse(0, -100, 60, 9, 0, 0, TAU);
  ctx.fillStyle = "#ffe68a";
  ctx.fill();
  ctx.strokeStyle = "#b07d0c";
  ctx.lineWidth = 2;
  ctx.stroke();
  // star emblem
  star(ctx, 0, -60, 17, 7.5);
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.fill();
  // stem + base
  ctx.fillStyle = gold;
  ctx.fillRect(-9, -6, 18, 30);
  rrPath(ctx, -40, 22, 80, 14, 4);
  ctx.fill();
  const wood = ctx.createLinearGradient(0, 36, 0, 62);
  wood.addColorStop(0, "#5b3a1e");
  wood.addColorStop(1, "#2e1c0d");
  rrPath(ctx, -52, 36, 104, 24, 6);
  ctx.fillStyle = wood;
  ctx.fill();
  ctx.fillStyle = "#e3b23c";
  ctx.fillRect(-22, 43, 44, 9);
  ctx.restore();
}
