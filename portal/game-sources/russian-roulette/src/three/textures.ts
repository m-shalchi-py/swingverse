import * as THREE from 'three';

const cache = new Map<string, THREE.Texture>();
function memo(key: string, make: () => THREE.Texture): THREE.Texture {
  const c = cache.get(key);
  if (c) return c;
  const t = make();
  cache.set(key, t);
  return t;
}

function makeCanvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return { c, ctx };
}

function finish(c: HTMLCanvasElement, srgb = true, repeat = false) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
  }
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

function addNoise(ctx: CanvasRenderingContext2D, w: number, h: number, amount: number, tint = [1, 1, 1]) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * amount;
    d[i] += n * tint[0];
    d[i + 1] += n * tint[1];
    d[i + 2] += n * tint[2];
  }
  ctx.putImageData(img, 0, 0);
}

function ring(ctx: CanvasRenderingContext2D, cx: number, r: number, width: number) {
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.arc(cx, cx, r, 0, Math.PI * 2);
  ctx.stroke();
}

function circularText(ctx: CanvasRenderingContext2D, text: string, cx: number, r: number) {
  const chars = [...text];
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0);
  let a = -Math.PI / 2;
  chars.forEach((ch, i) => {
    const da = (widths[i] / total) * Math.PI * 2;
    const mid = a + da / 2;
    ctx.save();
    ctx.translate(cx + Math.cos(mid) * r, cx + Math.sin(mid) * r);
    ctx.rotate(mid + Math.PI / 2);
    ctx.fillText(ch, 0, 0);
    ctx.restore();
    a += da;
  });
}

/* ------------------------------------------------------------------ */

export const feltTexture = () =>
  memo('felt', () => {
    const S = 1024;
    const { c, ctx } = makeCanvas(S, S);
    const cx = S / 2;
    const g = ctx.createRadialGradient(cx, cx, 0, cx, cx, cx);
    g.addColorStop(0, '#7e111b');
    g.addColorStop(0.55, '#5a0a12');
    g.addColorStop(0.9, '#33050b');
    g.addColorStop(1, '#1c0306');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    addNoise(ctx, S, S, 26, [1, 0.45, 0.45]);

    const gold = '#d6ad57';
    ctx.strokeStyle = gold;
    ctx.fillStyle = gold;
    ctx.globalAlpha = 0.92;
    ring(ctx, cx, 478, 7);
    ring(ctx, cx, 462, 2);

    ctx.font = 'bold 30px Georgia, "Times New Roman", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    circularText(ctx, 'РУССКАЯ РУЛЕТКА  •  '.repeat(6), cx, 433);

    ring(ctx, cx, 404, 2);
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      const r1 = 392;
      const r2 = i % 6 === 0 ? 362 : 380;
      ctx.lineWidth = i % 6 === 0 ? 3 : 1.5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r1, cx + Math.sin(a) * r1);
      ctx.lineTo(cx + Math.cos(a) * r2, cx + Math.sin(a) * r2);
      ctx.stroke();
    }

    ctx.globalAlpha = 0.5;
    ring(ctx, cx, 250, 2);
    ctx.globalAlpha = 0.9;

    // the cylinder emblem
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 - Math.PI / 2;
      const x = cx + Math.cos(a) * 150;
      const y = cx + Math.sin(a) * 150;
      const cg = ctx.createRadialGradient(x, y, 10, x, y, 60);
      cg.addColorStop(0, '#2a0307');
      cg.addColorStop(1, '#4a0910');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(x, y, 58, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y, 44, 0, Math.PI * 2);
      ctx.stroke();
      if (k === 0) {
        const bg = ctx.createRadialGradient(x - 10, y - 10, 2, x, y, 40);
        bg.addColorStop(0, '#fff1b8');
        bg.addColorStop(0.4, '#d9a543');
        bg.addColorStop(1, '#6b4511');
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.arc(x, y, 38, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#a77a2c';
        ctx.beginPath();
        ctx.arc(x, y, 12, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.fillStyle = '#2a0307';
    ctx.beginPath();
    ctx.arc(cx, cx, 36, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = gold;
    ctx.beginPath();
    ctx.arc(cx, cx, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    const eg = ctx.createRadialGradient(cx, cx, S * 0.36, cx, cx, S * 0.5);
    eg.addColorStop(0, 'rgba(0,0,0,0)');
    eg.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = eg;
    ctx.fillRect(0, 0, S, S);
    return finish(c);
  });

export const woodTexture = () =>
  memo('wood', () => {
    const W = 512;
    const H = 512;
    const { c, ctx } = makeCanvas(W, H);
    const img = ctx.createImageData(W, H);
    const d = img.data;
    const light = [128, 78, 44];
    const dark = [46, 24, 13];
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const fx = (x / W) * Math.PI * 2;
        const n = Math.sin(fx * 3 + Math.sin(y * 0.031) * 1.2) * 7 + Math.sin(fx * 11 + y * 0.01) * 2;
        const yy = y + n;
        const stripes = Math.sin(yy * 0.37) * 0.5 + 0.5;
        const bands = Math.sin(yy * 0.0613 + Math.sin(fx * 2) * 0.8) * 0.5 + 0.5;
        let t = Math.pow(stripes, 4) * 0.42 + bands * 0.45 + Math.random() * 0.12;
        t = Math.min(1, Math.max(0, t));
        const i = (y * W + x) * 4;
        d[i] = light[0] + (dark[0] - light[0]) * t;
        d[i + 1] = light[1] + (dark[1] - light[1]) * t;
        d[i + 2] = light[2] + (dark[2] - light[2]) * t;
        d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return finish(c, true, true);
  });

export const brickTexture = () =>
  memo('brick', () => {
    const S = 512;
    const { c, ctx } = makeCanvas(S, S);
    ctx.fillStyle = '#0d0807';
    ctx.fillRect(0, 0, S, S);
    const bh = 64;
    const bw = 128;
    const m = 6;
    for (let row = 0; row < S / bh; row++) {
      const off = row % 2 ? bw / 2 : 0;
      for (let col = -1; col <= S / bw; col++) {
        const x = col * bw + off;
        const y = row * bh;
        const v = 38 + Math.random() * 30;
        ctx.fillStyle = `rgb(${v + 22}, ${Math.round(v * 0.55)}, ${Math.round(v * 0.45)})`;
        ctx.fillRect(x + m / 2, y + m / 2, bw - m, bh - m);
        const g = ctx.createLinearGradient(0, y, 0, y + bh);
        g.addColorStop(0, 'rgba(255,255,255,0.05)');
        g.addColorStop(1, 'rgba(0,0,0,0.3)');
        ctx.fillStyle = g;
        ctx.fillRect(x + m / 2, y + m / 2, bw - m, bh - m);
      }
    }
    addNoise(ctx, S, S, 30);
    return finish(c, true, true);
  });

export const glowTexture = () =>
  memo('glow', () => {
    const S = 128;
    const { c, ctx } = makeCanvas(S, S);
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.22, 'rgba(255,255,255,0.7)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.15)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    return finish(c, false);
  });

export const smokeTexture = () =>
  memo('smoke', () => {
    const S = 128;
    const { c, ctx } = makeCanvas(S, S);
    for (let i = 0; i < 16; i++) {
      const x = 64 + (Math.random() - 0.5) * 44;
      const y = 64 + (Math.random() - 0.5) * 44;
      const r = 18 + Math.random() * 30;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,0.25)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, S, S);
    }
    ctx.globalCompositeOperation = 'destination-in';
    const m = ctx.createRadialGradient(64, 64, 8, 64, 64, 64);
    m.addColorStop(0, 'rgba(0,0,0,1)');
    m.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = m;
    ctx.fillRect(0, 0, S, S);
    return finish(c, false);
  });

export const flareTexture = () =>
  memo('flare', () => {
    const W = 256;
    const H = 128;
    const { c, ctx } = makeCanvas(W, H);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) {
      const g = ctx.createRadialGradient(30, 64, 0, 30, 64, 150 - i * 40);
      g.addColorStop(0, 'rgba(255,255,235,1)');
      g.addColorStop(0.18, 'rgba(255,210,110,0.9)');
      g.addColorStop(0.55, 'rgba(255,100,20,0.3)');
      g.addColorStop(1, 'rgba(255,40,0,0)');
      ctx.save();
      ctx.translate(30, 64);
      ctx.scale(1, 0.3 + i * 0.12);
      ctx.translate(-30, -64);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
    for (let i = 0; i < 7; i++) {
      const a = (Math.random() - 0.5) * 1.3;
      const len = 90 + Math.random() * 120;
      const lg = ctx.createLinearGradient(30, 64, 30 + Math.cos(a) * len, 64 + Math.sin(a) * len);
      lg.addColorStop(0, 'rgba(255,230,160,0.8)');
      lg.addColorStop(1, 'rgba(255,120,30,0)');
      ctx.strokeStyle = lg;
      ctx.lineWidth = 2 + Math.random() * 4;
      ctx.beginPath();
      ctx.moveTo(30, 64);
      ctx.lineTo(30 + Math.cos(a) * len, 64 + Math.sin(a) * len);
      ctx.stroke();
    }
    return finish(c, false);
  });

export const splatTexture = () =>
  memo('splat', () => {
    const S = 256;
    const { c, ctx } = makeCanvas(S, S);
    ctx.fillStyle = 'rgba(80,0,8,0.95)';
    ctx.beginPath();
    ctx.ellipse(128, 128, 54, 40, 0.3, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 46; i++) {
      const a = Math.random() * Math.PI * 2;
      const dist = 40 + Math.random() * 82;
      const r = Math.max(1.5, (1 - dist / 130) * 16 * Math.random() + 1.5);
      ctx.beginPath();
      ctx.arc(128 + Math.cos(a) * dist, 128 + Math.sin(a) * dist, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(80,0,8,0.9)';
    ctx.lineCap = 'round';
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2;
      const len = 60 + Math.random() * 55;
      ctx.lineWidth = 3 + Math.random() * 6;
      ctx.beginPath();
      ctx.moveTo(128, 128);
      ctx.lineTo(128 + Math.cos(a) * len, 128 + Math.sin(a) * len);
      ctx.stroke();
    }
    return finish(c);
  });

/** Neon sign texture — redrawn once the web font becomes available. */
export function neonTexture(text: string, color: string, core: string, font: string, w = 1024, h = 256, size = 150) {
  const { c, ctx } = makeCanvas(w, h);
  const tex = finish(c);
  const draw = () => {
    ctx.clearRect(0, 0, w, h);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${size}px ${font}`;
    ctx.shadowColor = color;
    ctx.fillStyle = color;
    ctx.shadowBlur = 60;
    ctx.fillText(text, w / 2, h / 2);
    ctx.shadowBlur = 28;
    ctx.fillText(text, w / 2, h / 2);
    ctx.shadowBlur = 10;
    ctx.lineWidth = 5;
    ctx.strokeStyle = color;
    ctx.strokeText(text, w / 2, h / 2);
    ctx.shadowBlur = 0;
    ctx.fillStyle = core;
    ctx.fillText(text, w / 2, h / 2);
    tex.needsUpdate = true;
  };
  draw();
  if (typeof document !== 'undefined' && document.fonts) {
    document.fonts
      .load(`900 ${size}px ${font}`)
      .then(draw)
      .catch(() => undefined);
    document.fonts.ready.then(draw).catch(() => undefined);
  }
  return tex;
}

/** neon icon: a revolver cylinder drawn with glowing strokes */
export const neonCylinderTexture = () =>
  memo('neonCyl', () => {
    const S = 512;
    const { c, ctx } = makeCanvas(S, S);
    const col = '#35e6ff';
    const strokeAll = (blur: number, width: number, style: string) => {
      ctx.shadowColor = col;
      ctx.shadowBlur = blur;
      ctx.strokeStyle = style;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.arc(256, 256, 200, 0, Math.PI * 2);
      ctx.stroke();
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2 - Math.PI / 2;
        ctx.beginPath();
        ctx.arc(256 + Math.cos(a) * 112, 256 + Math.sin(a) * 112, 52, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(256, 256, 26, 0, Math.PI * 2);
      ctx.stroke();
    };
    strokeAll(50, 14, col);
    strokeAll(20, 10, col);
    strokeAll(0, 4, '#d9fbff');
    return finish(c);
  });
