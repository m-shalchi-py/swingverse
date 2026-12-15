import type { MatchState } from "./match";
import { T_WHEEL, T_PICK, T_COUNT, T_INTRO_MAX, T_ROUNDEND } from "./match";
import { getGame } from "./registry";
import type { FxEvent, GameDef, RenderCtx } from "./types";
import { Particles, PK, sfx } from "./fx";
import { W, H, TAU, clamp, ease, fa, rgba, shade, seeded } from "./util";
import { txt, rrPath, layer, glass, drawStick, poseCheer, poseIdle, poseSad, drawTrophy, star } from "./draw";

export interface RenderOpts {
  mode: "local" | "online";
  me: number;
  /** per-player key labels: [button1, button2] */
  keys: [string, string][];
}

const CONF = ["#ff3d5a", "#2f8bff", "#22d36b", "#ffc21a", "#a855f7", "#19d3e6", "#ff7a1a", "#ffffff"];

function reelItems(pool: string[], round: number) {
  const R = seeded(round * 7919 + 13);
  const base = [...pool];
  for (let i = base.length - 1; i > 0; i--) {
    const j = Math.floor(R() * (i + 1));
    [base[i], base[j]] = [base[j], base[i]];
  }
  const items: string[] = [];
  for (let k = 0; k < 7; k++) items.push(...base);
  return { items, base };
}

export class GameRenderer {
  particles = new Particles();
  cache: Record<string, any> = {}; // eslint-disable-line @typescript-eslint/no-explicit-any
  round = -1;
  mid = -1;
  lastFx = 0;
  shakeAmt = 0;
  time = 0;
  phase = "";
  lastReel = -999;
  popDone = false;
  fwT = 0;

  frame(ctx: CanvasRenderingContext2D, cw: number, ch: number, m: MatchState, dt: number, opts: RenderOpts) {
    this.time += dt;
    const sc = Math.min(cw / W, ch / H);
    const ox = (cw - W * sc) / 2;
    const oy = (ch - H * sc) / 2;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "#04050c";
    ctx.fillRect(0, 0, cw, ch);
    if (m.mid !== this.mid) {
      this.mid = m.mid;
      this.lastFx = 0;
      this.round = -1;
    }
    if (m.round !== this.round) {
      this.round = m.round;
      this.cache = {};
      this.particles.list.length = 0;
      this.lastReel = -999;
    }
    if (m.phase !== this.phase) {
      this.phase = m.phase;
      this.popDone = false;
      if (m.phase === "matchEnd") this.particles.list.length = 0;
    }
    this.shakeAmt *= Math.exp(-dt * 9);
    const sx = (Math.random() * 2 - 1) * this.shakeAmt;
    const sy = (Math.random() * 2 - 1) * this.shakeAmt;
    ctx.setTransform(sc, 0, 0, sc, ox + sx * sc, oy + sy * sc);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    ctx.clip();
    const rc: RenderCtx = {
      ctx,
      time: this.time,
      dt,
      players: m.players,
      phase: m.phase,
      phaseT: m.t,
      cache: this.cache,
      particles: this.particles,
      shake: (a: number) => {
        this.shakeAmt = Math.max(this.shakeAmt, a);
      },
      k: clamp(Math.round(sc * 4) / 4, 1, 2),
      online: opts.mode === "online",
    };
    const def = m.gameId ? getGame(m.gameId) : null;
    for (const f of m._fx) {
      if (f.id <= this.lastFx) continue;
      this.lastFx = f.id;
      if (m.clock - f.t > 0.7) continue;
      if (!(f.k === "go" && m.gameId === "duel")) this.globalFx(rc, f);
      if (def && m.game && def.onFx) def.onFx(rc, f, m.game);
    }
    this.particles.update(dt);
    switch (m.phase) {
      case "wheel":
        this.wheel(rc, m);
        this.particles.draw(ctx);
        break;
      case "pick":
        this.pick(rc, m, opts);
        this.particles.draw(ctx);
        break;
      case "intro":
        if (def && m.game) def.render(rc, m.game);
        this.particles.draw(ctx);
        this.hud(rc, m, opts);
        if (def) this.intro(rc, m, def, opts);
        break;
      case "countdown":
        if (def && m.game) {
          def.render(rc, m.game);
          this.particles.draw(ctx);
          def.hud?.(rc, m.game);
        }
        this.hud(rc, m, opts);
        this.me(rc, m, def, opts);
        this.countdown(rc, m);
        break;
      case "play":
        if (def && m.game) {
          def.render(rc, m.game);
          this.particles.draw(ctx);
          def.hud?.(rc, m.game);
        }
        this.hud(rc, m, opts);
        this.me(rc, m, def, opts);
        this.go(rc, m);
        if (m.endT >= 0) this.endFlash(rc, m);
        break;
      case "roundEnd":
        if (def && m.game) def.render(rc, m.game);
        this.roundEnd(rc, m, opts);
        this.particles.draw(ctx);
        break;
      case "matchEnd":
        this.champion(rc, m, opts);
        break;
    }
    ctx.restore();
  }

  private globalFx(rc: RenderCtx, f: FxEvent) {
    switch (f.k) {
      case "tick":
        sfx.play("tick");
        this.particles.ring(W / 2, H / 2, "#ffffff", 230, 0.55, 8);
        break;
      case "go":
        sfx.play("go");
        this.particles.ring(W / 2, H / 2, "#ffd34d", 460, 0.6, 12);
        this.particles.burst(W / 2, H / 2, { k: PK.STAR, n: 24, color: ["#ffd34d", "#ffffff", "#ff8fab"], speed: [200, 600], life: [0.4, 0.8], size: [6, 12], add: true, drag: 3, vr: 6 });
        break;
      case "ready":
        sfx.play("ready");
        break;
      case "click":
        sfx.play("click");
        break;
      case "roundover":
        sfx.play(f.c >= 0 ? "round" : "early");
        rc.shake(4);
        break;
      case "champion":
        sfx.play("win");
        break;
    }
  }

  /* ------------------------------ backdrop ------------------------------ */

  private backdrop(rc: RenderCtx, accent: string, cy = 400) {
    const { ctx } = rc;
    const bg = layer(rc, "backdrop", (g) => {
      const gr = g.createRadialGradient(W / 2, H * 0.55, 40, W / 2, H * 0.55, 900);
      gr.addColorStop(0, "#2a1a63");
      gr.addColorStop(0.5, "#140d3a");
      gr.addColorStop(1, "#05040f");
      g.fillStyle = gr;
      g.fillRect(0, 0, W, H);
      const R = seeded(42);
      for (let i = 0; i < 160; i++) {
        g.fillStyle = `rgba(255,255,255,${0.15 + R() * 0.5})`;
        const r = R() * 1.6;
        g.beginPath();
        g.arc(R() * W, R() * H, r, 0, TAU);
        g.fill();
      }
      g.strokeStyle = "rgba(140,120,255,0.06)";
      g.lineWidth = 1;
      for (let x = 0; x < W; x += 48) {
        g.beginPath();
        g.moveTo(x, 0);
        g.lineTo(x, H);
        g.stroke();
      }
      for (let y = 0; y < H; y += 48) {
        g.beginPath();
        g.moveTo(0, y);
        g.lineTo(W, y);
        g.stroke();
      }
    });
    ctx.drawImage(bg, 0, 0, W, H);
    ctx.save();
    ctx.translate(W / 2, cy);
    ctx.rotate(this.time * 0.12);
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 18; i++) {
      ctx.rotate(TAU / 18);
      const g = ctx.createLinearGradient(0, 0, 900, 0);
      g.addColorStop(0, rgba(accent, 0.12));
      g.addColorStop(1, rgba(accent, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(950, -70);
      ctx.lineTo(950, 70);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    if (Math.random() < rc.dt * 8) {
      this.particles.add({ k: PK.GLOW, x: Math.random() * W, y: H + 10, vy: -30 - Math.random() * 50, life: 4, s0: 3 + Math.random() * 4, s1: 1, color: accent, add: true });
    }
  }

  /* ------------------------------ wheel ------------------------------ */

  private card(rc: RenderCtx, def: GameDef, x: number, y: number, sc: number, alpha: number, sel: boolean) {
    const { ctx } = rc;
    const w = 250;
    const h = 300;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(sc, sc);
    ctx.globalAlpha = alpha;
    ctx.save();
    ctx.shadowColor = sel ? def.accent : "rgba(0,0,0,0.6)";
    ctx.shadowBlur = sel ? 50 : 30;
    ctx.shadowOffsetY = sel ? 0 : 12;
    rrPath(ctx, -w / 2, -h / 2, w, h, 28);
    const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    g.addColorStop(0, shade(def.accent, -0.05));
    g.addColorStop(1, shade(def.accent, -0.72));
    ctx.fillStyle = g;
    ctx.fill();
    ctx.restore();
    ctx.save();
    rrPath(ctx, -w / 2, -h / 2, w, h, 28);
    ctx.clip();
    const sh = ctx.createLinearGradient(0, -h / 2, 0, 0);
    sh.addColorStop(0, "rgba(255,255,255,0.28)");
    sh.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = sh;
    ctx.fillRect(-w / 2, -h / 2, w, h / 2);
    const ig = ctx.createRadialGradient(0, -30, 10, 0, -30, 120);
    ig.addColorStop(0, "rgba(255,255,255,0.35)");
    ig.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = ig;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.restore();
    ctx.save();
    ctx.translate(-85, -125);
    def.icon(ctx, 170, this.time);
    ctx.restore();
    rrPath(ctx, -w / 2 + 14, h / 2 - 82, w - 28, 66, 18);
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.fill();
    txt(ctx, def.name, 0, h / 2 - 49, { size: 27, weight: 900, color: "#ffffff", maxW: w - 40 });
    rrPath(ctx, -w / 2 + 1.5, -h / 2 + 1.5, w - 3, h - 3, 27);
    ctx.strokeStyle = sel ? "#ffe08a" : "rgba(255,255,255,0.3)";
    ctx.lineWidth = sel ? 5 : 2.5;
    ctx.stroke();
    ctx.restore();
  }

  private wheel(rc: RenderCtx, m: MatchState) {
    const { ctx } = rc;
    const sel = getGame(m.gameId);
    this.backdrop(rc, sel.accent, 420);
    txt(ctx, `دور ${fa(m.round)}`, W / 2, 92, { size: 58, weight: 900, color: "#ffffff", shadow: true, glow: "#a78bfa", blur: 24 });
    txt(ctx, "در حال انتخاب مینی‌گیم...", W / 2, 148, { size: 24, weight: 700, color: "#c4b5fd" });
    const { items, base } = reelItems(m.pool, m.round);
    const target = base.length * 5 + Math.max(0, base.indexOf(m.gameId));
    const spacing = 290;
    const p = clamp(m.t / (T_WHEEL - 0.75), 0, 1);
    const pos = ease.outQuart(p) * target;
    const ci = Math.round(pos);
    if (ci !== this.lastReel) {
      if (this.lastReel !== -999) sfx.play("reel");
      this.lastReel = ci;
    }
    const cy = 420;
    for (let i = Math.floor(pos) - 3; i <= Math.floor(pos) + 4; i++) {
      if (i < 0 || i >= items.length) continue;
      const x = W / 2 + (i - pos) * spacing;
      const dc = Math.abs(i - pos);
      const isSel = p >= 1 && i === target;
      const s = (1 - Math.min(0.28, dc * 0.14)) * (isSel ? 1.06 + 0.04 * Math.sin(this.time * 8) : 1);
      this.card(rc, getGame(items[i]), x, cy, s, 1 - Math.min(0.65, dc * 0.3), isSel);
    }
    ctx.fillStyle = "#ffe08a";
    for (const dir of [-1, 1]) {
      const y = cy + dir * 178;
      ctx.beginPath();
      ctx.moveTo(W / 2 - 18, y + dir * 18);
      ctx.lineTo(W / 2 + 18, y + dir * 18);
      ctx.lineTo(W / 2, y);
      ctx.closePath();
      ctx.fill();
    }
    if (p >= 1) {
      if (!this.popDone) {
        this.popDone = true;
        this.particles.burst(W / 2, cy, { k: PK.STAR, n: 30, color: ["#ffe08a", "#ffffff", sel.accent], speed: [200, 600], life: [0.5, 1], size: [6, 12], add: true, drag: 3, vr: 6 });
        this.particles.ring(W / 2, cy, "#ffe08a", 300, 0.6, 8);
        sfx.play("ready");
      }
      txt(ctx, sel.tagline, W / 2, 650, { size: 24, weight: 700, color: "#ffffff", alpha: clamp((m.t - (T_WHEEL - 0.75)) * 4, 0, 1) });
    }
    this.miniScores(rc, m);
  }

  private pick(rc: RenderCtx, m: MatchState, opts: RenderOpts) {
    const { ctx } = rc;
    const focus = opts.mode === "online" && opts.me >= 0 ? opts.me : 0;
    const selId = m.pool[m.pickIdx[focus] ?? 0] ?? m.gameId;
    const sel = getGame(selId);
    this.backdrop(rc, sel.accent, 360);
    txt(ctx, `دور ${fa(m.round)}`, W / 2, 78, { size: 46, weight: 900, color: "#ffffff", shadow: true, glow: "#a78bfa", blur: 20 });
    txt(ctx, "بازی را خودتان انتخاب کنید", W / 2, 126, { size: 26, weight: 800, color: "#c4b5fd" });
    txt(ctx, "۱ = قبلی • ۲ = بعدی • ضربه = رأی دادن", W / 2, 164, { size: 18, weight: 700, color: "#94a3b8" });
    const n = m.pool.length;
    const cols = Math.min(7, Math.max(3, n));
    const rows = Math.ceil(n / cols);
    const cw = 148;
    const ch = 168;
    const gap = 14;
    const gridW = cols * cw + (cols - 1) * gap;
    const gridH = rows * ch + (rows - 1) * gap;
    const ox = W / 2 - gridW / 2;
    const oy = 196;
    m.pool.forEach((id, gi) => {
      const col = gi % cols;
      const row = Math.floor(gi / cols);
      const x = ox + col * (cw + gap);
      const y = oy + row * (ch + gap);
      const def = getGame(id);
      const voters = m.players.map((_, i) => i).filter((i) => (m.pickLock[i] ? m.pickVote[i] : m.pickIdx[i]) === gi);
      const mine = voters.includes(focus);
      rrPath(ctx, x, y, cw, ch, 22);
      const g = ctx.createLinearGradient(x, y, x, y + ch);
      g.addColorStop(0, rgba(def.accent, mine ? 0.55 : 0.28));
      g.addColorStop(1, "rgba(10,10,28,0.88)");
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = mine ? "#ffe08a" : rgba(def.accent, 0.45);
      ctx.lineWidth = mine ? 4 : 2;
      ctx.stroke();
      ctx.save();
      ctx.translate(x + 24, y + 8);
      def.icon(ctx, 100, this.time);
      ctx.restore();
      txt(ctx, def.name, x + cw / 2, y + ch - 38, { size: 15, weight: 900, color: "#ffffff", maxW: cw - 16 });
      if (voters.length) {
        voters.forEach((pi, k) => {
          const px = x + cw - 18 - k * 16;
          ctx.beginPath();
          ctx.arc(px, y + 18, 8, 0, TAU);
          ctx.fillStyle = m.players[pi]?.color ?? "#fff";
          ctx.fill();
          ctx.strokeStyle = m.pickLock[pi] ? "#4ade80" : "rgba(255,255,255,0.7)";
          ctx.lineWidth = 2;
          ctx.stroke();
        });
      }
    });
    const left = Math.max(0, T_PICK - m.t);
    rrPath(ctx, W / 2 - 160, oy + gridH + 18, 320, 10, 5);
    ctx.fillStyle = "rgba(255,255,255,0.1)";
    ctx.fill();
    rrPath(ctx, W / 2 - 160, oy + gridH + 18, 320 * (1 - left / T_PICK), 10, 5);
    ctx.fillStyle = sel.accent;
    ctx.fill();
    txt(ctx, `${fa(Math.ceil(left))} ثانیه تا شروع`, W / 2, oy + gridH + 46, { size: 16, weight: 800, color: "#e2e8f0" });
    const locked = m.pickLock.filter(Boolean).length;
    txt(ctx, `${fa(locked)}/${fa(m.players.length)} رأی ثبت شد`, W / 2, oy + gridH + 72, { size: 18, weight: 900, color: locked === m.players.length ? "#4ade80" : "#ffd166" });
    this.miniScores(rc, m);
    void gridH;
  }

  private miniScores(rc: RenderCtx, m: MatchState) {
    const { ctx } = rc;
    const n = m.players.length;
    const w = 150;
    const total = n * w + (n - 1) * 10;
    m.players.forEach((p, i) => {
      const x = W / 2 + total / 2 - (i + 1) * w - i * 10;
      const y = 676;
      rrPath(ctx, x, y, w, 34, 17);
      ctx.fillStyle = "rgba(0,0,0,0.45)";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x + w - 17, y + 17, 9, 0, TAU);
      ctx.fillStyle = p.color;
      ctx.fill();
      txt(ctx, p.name, x + w - 32, y + 18, { size: 14, weight: 700, align: "right", color: "#ffffff", maxW: 80 });
      txt(ctx, `${fa(m.scores[i])}★`, x + 22, y + 18, { size: 15, weight: 900, color: "#ffd166" });
    });
  }

  /* ------------------------------ intro ------------------------------ */

  private intro(rc: RenderCtx, m: MatchState, def: GameDef, opts: RenderOpts) {
    const { ctx } = rc;
    const a = clamp(m.t * 4, 0, 1);
    ctx.fillStyle = `rgba(5,6,20,${0.72 * a})`;
    ctx.fillRect(0, 0, W, H);
    const pw = 860;
    const ph = 500;
    const px = W / 2 - pw / 2;
    const py = 120 + (1 - ease.outBack(a)) * 60;
    ctx.save();
    ctx.globalAlpha = a;
    glass(ctx, px, py, pw, ph, 30, rgba(def.accent, 0.8));
    const ig = ctx.createRadialGradient(W / 2, py + 95, 10, W / 2, py + 95, 120);
    ig.addColorStop(0, rgba(def.accent, 0.5));
    ig.addColorStop(1, rgba(def.accent, 0));
    ctx.fillStyle = ig;
    ctx.fillRect(px, py, pw, 220);
    ctx.save();
    ctx.translate(W / 2 - 70, py + 22);
    def.icon(ctx, 140, this.time);
    ctx.restore();
    txt(ctx, def.name, W / 2, py + 196, { size: 52, weight: 900, color: "#ffffff", glow: def.accent, blur: 20 });
    txt(ctx, def.tagline, W / 2, py + 244, { size: 21, weight: 700, color: "#d6dcff", maxW: pw - 60 });
    def.howTo.forEach((line, i) => {
      const y = py + 292 + i * 34;
      txt(ctx, line, W / 2 - 8, y, { size: 21, weight: 700, color: "#ffffff" });
      ctx.font = `700 21px Vazirmatn, Tahoma, sans-serif`;
      const tw = ctx.measureText(line).width;
      ctx.beginPath();
      ctx.arc(W / 2 - 8 + tw / 2 + 16, y, 5, 0, TAU);
      ctx.fillStyle = def.accent;
      ctx.fill();
    });
    const n = m.players.length;
    const cw = 186;
    const total = n * cw + (n - 1) * 12;
    m.players.forEach((p, i) => {
      const x = W / 2 + total / 2 - (i + 1) * cw - i * 12;
      const y = py + ph - 82;
      const rd = m.ready[i];
      rrPath(ctx, x, y, cw, 58, 18);
      ctx.fillStyle = rd ? rgba(p.color, 0.35) : "rgba(255,255,255,0.06)";
      ctx.fill();
      ctx.strokeStyle = rd ? p.color : "rgba(255,255,255,0.15)";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x + cw - 26, y + 29, 14, 0, TAU);
      ctx.fillStyle = p.color;
      ctx.fill();
      txt(ctx, p.name, x + cw - 48, y + 20, { size: 16, weight: 800, align: "right", color: "#ffffff", maxW: cw - 60 });
      const hint =
        opts.mode === "local"
          ? `دکمه‌های ${opts.keys[i]?.[0] ?? ""} و ${opts.keys[i]?.[1] ?? ""} را بزن`
          : opts.me === i
            ? "هر یک از دو دکمه را بزن!"
            : "منتظر...";
      const pulse = 0.55 + 0.45 * Math.sin(this.time * 6 + i);
      txt(ctx, rd ? "✓ آماده" : hint, x + cw - 48, y + 41, { size: 14, weight: 800, align: "right", color: rd ? "#4ade80" : "#ffd166", alpha: rd ? 1 : pulse, maxW: cw - 60 });
    });
    const prog = clamp(m.t / T_INTRO_MAX, 0, 1);
    rrPath(ctx, px + 40, py + ph - 14, pw - 80, 5, 3);
    ctx.fillStyle = "rgba(255,255,255,0.1)";
    ctx.fill();
    rrPath(ctx, px + 40 + (pw - 80) * prog, py + ph - 14, (pw - 80) * (1 - prog), 5, 3);
    ctx.fillStyle = def.accent;
    ctx.fill();
    ctx.restore();
  }

  /* ------------------------------ countdown / go ------------------------------ */

  private countdown(rc: RenderCtx, m: MatchState) {
    const { ctx } = rc;
    const n = Math.max(1, Math.ceil(T_COUNT - m.t));
    const lt = 1 - (T_COUNT - m.t - (n - 1));
    const s = lt < 0.25 ? 2.2 - 1.2 * ease.outBack(lt / 0.25) : 1;
    const al = lt > 0.75 ? 1 - (lt - 0.75) / 0.25 : 1;
    ctx.fillStyle = `rgba(5,6,20,${0.35 * (1 - m.t / T_COUNT)})`;
    ctx.fillRect(0, 0, W, H);
    const cols = ["#22d36b", "#ffc21a", "#ff3d5a"];
    txt(ctx, fa(n), W / 2, H / 2, { size: 230 * s, weight: 900, color: cols[n - 1] ?? "#ffffff", stroke: "#0b0820", sw: 18, alpha: al, glow: cols[n - 1], blur: 40 });
    txt(ctx, "آماده باش!", W / 2, H / 2 + 150, { size: 30, weight: 800, color: "#ffffff", alpha: 0.85 });
  }

  private go(rc: RenderCtx, m: MatchState) {
    if (m.t > 0.9 || m.gameId === "duel") return;
    const p = m.t / 0.9;
    const s = 0.6 + ease.outBack(Math.min(1, p * 2.5)) * 0.6 + p * 0.3;
    txt(rc.ctx, "برو!", W / 2, H / 2, { size: 200 * s, weight: 900, color: "#ffd34d", stroke: "#2a0f00", sw: 18, alpha: 1 - Math.max(0, p - 0.55) / 0.45, glow: "#ff9a3c", blur: 40 });
  }

  private endFlash(rc: RenderCtx, m: MatchState) {
    const e = m.t - m.endT;
    if (e > 1.5) return;
    const p = clamp(e / 0.3, 0, 1);
    const w = m.roundWinner;
    const label = w >= 0 ? `${m.players[w]?.name ?? ""} برد!` : "مساوی!";
    const col = w >= 0 ? m.players[w]?.color ?? "#ffffff" : "#e2e8f0";
    rc.ctx.save();
    rc.ctx.globalAlpha = Math.min(1, (1.5 - e) * 3);
    const y = 140 + (1 - ease.outBack(p)) * -100;
    rrPath(rc.ctx, W / 2 - 260, y - 42, 520, 84, 42);
    rc.ctx.fillStyle = "rgba(8,8,24,0.82)";
    rc.ctx.fill();
    rc.ctx.strokeStyle = col;
    rc.ctx.lineWidth = 3;
    rc.ctx.stroke();
    txt(rc.ctx, label, W / 2, y + 2, { size: 42, weight: 900, color: col, maxW: 480 });
    rc.ctx.restore();
  }

  /* ------------------------------ HUD ------------------------------ */

  private hud(rc: RenderCtx, m: MatchState, opts: RenderOpts) {
    const { ctx } = rc;
    const n = m.players.length;
    const cw = 232;
    const gap = 14;
    const total = n * cw + (n - 1) * gap;
    m.players.forEach((p, i) => {
      const x = W / 2 + total / 2 - (i + 1) * cw - i * gap;
      const y = 12;
      const me = opts.mode === "online" && opts.me === i;
      rrPath(ctx, x, y, cw, 52, 26);
      const g = ctx.createLinearGradient(x, y, x + cw, y);
      g.addColorStop(0, "rgba(8,10,28,0.72)");
      g.addColorStop(1, rgba(p.color, 0.38));
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = me ? "#ffffff" : rgba(p.color, 0.75);
      ctx.lineWidth = me ? 3 : 2;
      ctx.stroke();
      const hx = x + cw - 26;
      const hy = y + 26;
      const hg = ctx.createRadialGradient(hx - 4, hy - 5, 2, hx, hy, 18);
      hg.addColorStop(0, shade(p.color, 0.5));
      hg.addColorStop(1, p.color);
      ctx.beginPath();
      ctx.arc(hx, hy, 18, 0, TAU);
      ctx.fillStyle = hg;
      ctx.fill();
      ctx.strokeStyle = shade(p.color, -0.6);
      ctx.lineWidth = 2.5;
      ctx.stroke();
      const pair = opts.keys[i] ?? ["", ""];
      const label = opts.mode === "local" ? `${pair[0]}·${pair[1]}` : me ? "شما" : fa(i + 1);
      txt(ctx, label, hx, hy + 1, { size: opts.mode === "local" ? 11 : me ? 12 : 17, weight: 900, color: "#ffffff", stroke: "rgba(0,0,0,0.45)", sw: 3 });
      txt(ctx, p.name, x + cw - 52, y + 18, { size: 16, weight: 800, align: "right", color: "#ffffff", maxW: cw - 70 });
      for (let k = 0; k < m.winsNeeded; k++) {
        const px = x + cw - 58 - k * 17;
        const py = y + 37;
        const on = k < m.scores[i];
        star(ctx, px, py, 7, 3.2);
        ctx.fillStyle = on ? "#ffd166" : "rgba(255,255,255,0.16)";
        ctx.fill();
        if (on) {
          ctx.strokeStyle = "#a16207";
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }
    });
  }

  private me(rc: RenderCtx, m: MatchState, def: GameDef | null, opts: RenderOpts) {
    if (opts.mode !== "online" || opts.me < 0 || !def?.pos || !m.game) return;
    if (!(m.phase === "countdown" || (m.phase === "play" && m.t < 2.5))) return;
    const p = def.pos(m.game, opts.me);
    if (!p) return;
    const { ctx } = rc;
    const b = Math.abs(Math.sin(this.time * 6)) * 10;
    const y = p.y - 52 - b;
    const col = m.players[opts.me]?.color ?? "#ffffff";
    ctx.fillStyle = col;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(p.x, y + 18);
    ctx.lineTo(p.x - 13, y);
    ctx.lineTo(p.x + 13, y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    txt(ctx, "شما", p.x, y - 16, { size: 20, weight: 900, color: "#ffffff", stroke: "rgba(0,0,0,0.8)", sw: 5 });
  }

  /* ------------------------------ round end ------------------------------ */

  private roundEnd(rc: RenderCtx, m: MatchState, opts: RenderOpts) {
    const { ctx } = rc;
    const a = clamp(m.t * 3, 0, 1);
    ctx.fillStyle = `rgba(5,6,20,${0.7 * a})`;
    ctx.fillRect(0, 0, W, H);
    const pw = 820;
    const n = m.players.length;
    const ph = 250 + n * 74;
    const px = W / 2 - pw / 2;
    const py = (H - ph) / 2 + (1 - ease.outBack(a)) * 80;
    const w = m.roundWinner;
    const wc = w >= 0 ? m.players[w]?.color ?? "#ffffff" : "#94a3b8";
    ctx.save();
    ctx.globalAlpha = a;
    glass(ctx, px, py, pw, ph, 30, rgba(wc, 0.85));
    if (w >= 0) {
      drawStick(ctx, px + pw - 110, py + 175, 1.1, wc, poseCheer(this.time), { eyes: "happy", hat: "crown" });
    } else {
      drawStick(ctx, px + pw - 110, py + 175, 1.1, "#94a3b8", poseSad(this.time), { eyes: "shut" });
    }
    const title = w >= 0 ? `${m.players[w]?.name ?? ""} این دور را برد!` : "این دور مساوی شد!";
    txt(ctx, title, W / 2 - 60, py + 70, { size: 40, weight: 900, color: wc, maxW: pw - 260, glow: wc, blur: 16 });
    txt(ctx, `اولین نفری که به ${fa(m.winsNeeded)} ستاره برسد قهرمان است`, W / 2 - 60, py + 118, { size: 19, weight: 700, color: "#c7d2fe", maxW: pw - 260 });
    const order = m.players.map((p, i) => ({ p, i })).sort((x, y) => m.scores[y.i] - m.scores[x.i] || x.i - y.i);
    order.forEach(({ p, i }, r) => {
      const y = py + 170 + r * 74;
      const x0 = px + 40;
      const rw = pw - 230;
      rrPath(ctx, x0, y, rw, 60, 20);
      ctx.fillStyle = i === w ? rgba(p.color, 0.28) : "rgba(255,255,255,0.05)";
      ctx.fill();
      ctx.strokeStyle = rgba(p.color, 0.6);
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x0 + rw - 32, y + 30, 17, 0, TAU);
      ctx.fillStyle = p.color;
      ctx.fill();
      txt(ctx, fa(r + 1), x0 + rw - 32, y + 31, { size: 16, weight: 900, color: "#ffffff" });
      txt(ctx, p.name, x0 + rw - 60, y + 31, { size: 21, weight: 800, align: "right", color: "#ffffff", maxW: 170 });
      for (let k = 0; k < m.winsNeeded; k++) {
        const sx = x0 + 34 + k * 34;
        const filled = k < m.scores[i];
        const isNew = i === w && k === m.scores[i] - 1;
        let s = 1;
        if (isNew) {
          const e = m.t - 0.7;
          if (e < 0) {
            s = 0;
          } else {
            s = ease.outElastic(Math.min(1, e / 0.8));
            if (!this.popDone) {
              this.popDone = true;
              this.particles.burst(sx, y + 30, { k: PK.STAR, n: 16, color: ["#ffd166", "#ffffff"], speed: [80, 260], life: [0.4, 0.8], size: [4, 9], add: true, drag: 3, vr: 8 });
              this.particles.ring(sx, y + 30, "#ffd166", 60, 0.5, 5);
              sfx.play("ready");
            }
          }
        }
        star(ctx, sx, y + 30, 14, 6.3);
        ctx.fillStyle = "rgba(255,255,255,0.12)";
        ctx.fill();
        if (filled && s > 0) {
          ctx.save();
          ctx.translate(sx, y + 30);
          ctx.scale(s, s);
          star(ctx, 0, 0, 14, 6.3);
          const sg = ctx.createLinearGradient(0, -14, 0, 14);
          sg.addColorStop(0, "#fff3b0");
          sg.addColorStop(1, "#f59e0b");
          ctx.fillStyle = sg;
          ctx.fill();
          ctx.strokeStyle = "#92400e";
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.restore();
        }
      }
    });
    const prog = clamp(m.t / T_ROUNDEND, 0, 1);
    rrPath(ctx, px + 40, py + ph - 16, (pw - 80) * prog, 5, 3);
    ctx.fillStyle = wc;
    ctx.fill();
    ctx.restore();
    void opts;
  }

  /* ------------------------------ champion ------------------------------ */

  private champion(rc: RenderCtx, m: MatchState, opts: RenderOpts) {
    const { ctx } = rc;
    const c = m.champion >= 0 ? m.champion : 0;
    const cp = m.players[c];
    const col = cp?.color ?? "#ffd166";
    this.backdrop(rc, col, 330);
    const order = m.players.map((p, i) => ({ p, i })).sort((x, y) => m.scores[y.i] - m.scores[x.i] || (x.i === c ? -1 : y.i === c ? 1 : x.i - y.i));
    const podium = [
      { x: W / 2, h: 170, w: 210 },
      { x: W / 2 + 230, h: 120, w: 190 },
      { x: W / 2 - 230, h: 85, w: 190 },
    ];
    const base = 690;
    const rise = ease.outCubic(clamp(m.t / 1.2, 0, 1));
    order.forEach(({ p, i }, r) => {
      const slot = podium[r];
      if (!slot) {
        drawStick(ctx, W / 2 - 430, base, 0.9, p.color, poseSad(this.time), { eyes: "shut" });
        txt(ctx, p.name, W / 2 - 430, base - 125, { size: 18, weight: 800, color: p.color, stroke: "rgba(0,0,0,0.6)", sw: 4 });
        return;
      }
      const h = slot.h * rise;
      const top = base - h;
      const g = ctx.createLinearGradient(0, top, 0, base);
      const pc = ["#ffd166", "#cbd5e1", "#d4915a"][r];
      g.addColorStop(0, shade(pc, 0.2));
      g.addColorStop(1, shade(pc, -0.55));
      rrPath(ctx, slot.x - slot.w / 2, top, slot.w, h + 20, 14);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = shade(pc, -0.6);
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,0.25)";
      ctx.fillRect(slot.x - slot.w / 2 + 10, top + 8, slot.w - 20, 4);
      if (h > 50) txt(ctx, fa(r + 1), slot.x, top + Math.min(h / 2, 60), { size: 54, weight: 900, color: "rgba(255,255,255,0.85)", stroke: "rgba(0,0,0,0.35)", sw: 6 });
      const pose = r === 0 ? poseCheer(this.time) : poseIdle(this.time + r);
      drawStick(ctx, slot.x, top, r === 0 ? 1.25 : 1.0, p.color, pose, { eyes: r === 0 ? "happy" : "open", hat: r === 0 ? "crown" : null });
      txt(ctx, `${p.name} • ${fa(m.scores[i])}★`, slot.x, top - (r === 0 ? 205 : 160), { size: r === 0 ? 24 : 19, weight: 900, color: "#ffffff", stroke: "rgba(0,0,0,0.6)", sw: 5, maxW: 260 });
    });
    const tp = ease.outBack(clamp((m.t - 0.3) / 0.8, 0, 1));
    if (tp > 0) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const gl = ctx.createRadialGradient(W / 2 - 360, 250, 10, W / 2 - 360, 250, 160);
      gl.addColorStop(0, "rgba(255,220,120,0.5)");
      gl.addColorStop(1, "rgba(255,220,120,0)");
      ctx.fillStyle = gl;
      ctx.fillRect(W / 2 - 560, 60, 400, 400);
      ctx.restore();
      drawTrophy(ctx, W / 2 - 360, 300, 1.15 * tp, this.time);
    }
    const ta = ease.outBack(clamp(m.t / 0.6, 0, 1));
    txt(ctx, "قهرمان مسابقه!", W / 2 + 120, 120, { size: 72 * ta, weight: 900, color: "#ffd166", stroke: "#3b1d00", sw: 12, glow: "#ffb703", blur: 30 });
    txt(ctx, cp?.name ?? "", W / 2 + 120, 200, { size: 52 * ta, weight: 900, color: col, stroke: "rgba(0,0,0,0.65)", sw: 10, maxW: 600 });
    if (Math.random() < rc.dt * 40) {
      this.particles.add({ k: PK.CONFETTI, x: Math.random() * W, y: -10, vx: (Math.random() - 0.5) * 80, vy: 80 + Math.random() * 120, life: 5, s0: 4 + Math.random() * 3, s1: 4, color: CONF[Math.floor(Math.random() * CONF.length)], vr: (Math.random() - 0.5) * 10, drag: 0.4, g: 30 });
    }
    this.fwT -= rc.dt;
    if (this.fwT <= 0) {
      this.fwT = 0.6 + Math.random() * 0.9;
      const fx = 120 + Math.random() * (W - 240);
      const fy = 80 + Math.random() * 260;
      const fc = Math.random() < 0.5 ? col : CONF[Math.floor(Math.random() * CONF.length)];
      this.particles.burst(fx, fy, { k: PK.SPARK, n: 46, color: [fc, "#ffffff", shade(fc, 0.5)], speed: [120, 360], life: [0.7, 1.3], size: [1.5, 3], add: true, g: 120, drag: 1.6 });
      this.particles.burst(fx, fy, { k: PK.GLOW, n: 1, color: fc, speed: [0, 0], life: [0.3, 0.3], size: [80, 80], add: true, end: 0.2 });
      sfx.play("firework");
    }
    this.particles.draw(ctx);
    if (opts.mode === "local" || opts.mode === "online") {
      txt(ctx, "مسابقه به پایان رسید", W / 2 + 120, 252, { size: 20, weight: 700, color: "#c7d2fe", alpha: clamp(m.t - 1, 0, 1) });
    }
  }
}
