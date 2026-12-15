import * as THREE from 'three';
import { COLORS, COLOR_HEX, type Card } from '../game/engine';

const W = 512;
const H = 768;

function canvas(w = W, h = H) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return { c, ctx };
}

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function grain(ctx: CanvasRenderingContext2D, amount = 900, alpha = 0.05) {
  for (let i = 0; i < amount; i++) {
    ctx.fillStyle = `rgba(255,255,255,${Math.random() * alpha})`;
    ctx.fillRect(Math.random() * W, Math.random() * H, 1.6, 1.6);
  }
}

function arrowHead(ctx: CanvasRenderingContext2D, x: number, y: number, ang: number, s = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.scale(s, s);
  ctx.beginPath();
  ctx.moveTo(46, 0);
  ctx.lineTo(-18, -46);
  ctx.lineTo(-18, 46);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

const INK = '#141a26';

function drawGlyph(ctx: CanvasRenderingContext2D, card: Card, size = 1) {
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.rotate(-0.2);
  ctx.scale(size, size);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = INK;
  ctx.strokeStyle = INK;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (/^\d$/.test(card.value)) {
    ctx.font = '900 300px "Arial Black", "Helvetica Neue", Impact, sans-serif';
    ctx.shadowColor = 'rgba(0,0,0,0.28)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 10;
    ctx.fillText(card.value, 0, 18);
  } else if (card.value === 'skip') {
    ctx.lineWidth = 34;
    ctx.beginPath();
    ctx.arc(0, 0, 104, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 30;
    ctx.beginPath();
    ctx.moveTo(-74, 74);
    ctx.lineTo(74, -74);
    ctx.stroke();
  } else if (card.value === 'reverse') {
    ctx.lineWidth = 30;
    ctx.beginPath();
    ctx.moveTo(-86, -44);
    ctx.lineTo(38, -44);
    ctx.stroke();
    arrowHead(ctx, 44, -44, 0);
    ctx.beginPath();
    ctx.moveTo(86, 44);
    ctx.lineTo(-38, 44);
    ctx.stroke();
    arrowHead(ctx, -44, 44, Math.PI);
  } else if (card.value === 'draw2' || card.value === 'wild4') {
    ctx.font = '900 250px "Arial Black", "Helvetica Neue", Impact, sans-serif';
    ctx.shadowColor = 'rgba(0,0,0,0.3)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 8;
    ctx.fillText(card.value === 'draw2' ? '+2' : '+4', 0, 12);
  } else {
    ctx.font = '900 150px "Arial Black", "Helvetica Neue", Impact, sans-serif';
    ctx.fillStyle = '#fdf3df';
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 20;
    ctx.fillText('WILD', 0, 6);
  }
  ctx.restore();
}

function corner(ctx: CanvasRenderingContext2D, card: Card) {
  const label = /^\d$/.test(card.value)
    ? card.value
    : card.value === 'draw2'
      ? '+2'
      : card.value === 'wild4'
        ? '+4'
        : card.value === 'skip'
          ? '⊘'
          : card.value === 'reverse'
            ? '⇄'
            : '★';
  ctx.save();
  ctx.font = '900 92px "Arial Black", "Helvetica Neue", Impact, sans-serif';
  ctx.fillStyle = '#fdf3df';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 10;
  ctx.fillText(label, 74, 96);
  ctx.restore();
}

/* ------------------------------------------------------------ card face */
const faceCache = new Map<string, THREE.Texture>();

export function cardFaceTexture(card: Card): THREE.Texture {
  const key = card.color + card.value;
  const hit = faceCache.get(key);
  if (hit) return hit;

  const { c, ctx } = canvas();
  const wild = card.color === 'wild';

  ctx.clearRect(0, 0, W, H);
  rr(ctx, 0, 0, W, H, 64);
  ctx.fillStyle = wild ? '#0e1220' : COLOR_HEX[card.color as keyof typeof COLOR_HEX];
  ctx.fill();

  ctx.save();
  rr(ctx, 0, 0, W, H, 64);
  ctx.clip();

  if (wild) {
    // pinwheel of the four colours
    const cx = W / 2;
    const cy = H / 2;
    const R = 250;
    COLORS.forEach((col, i) => {
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      const a0 = -Math.PI / 2 + (i * Math.PI) / 2 + Math.PI / 4;
      ctx.arc(cx, cy, R, a0, a0 + Math.PI / 2);
      ctx.closePath();
      ctx.fillStyle = COLOR_HEX[col];
      ctx.fill();
    });
    ctx.beginPath();
    ctx.arc(cx, cy, 132, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(10,13,22,0.92)';
    ctx.fill();
  } else {
    // top light sweep
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, 'rgba(255,255,255,0.22)');
    g.addColorStop(0.45, 'rgba(255,255,255,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.24)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  // cream oval band
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.rotate(-0.2);
  const eg = ctx.createLinearGradient(0, -190, 0, 190);
  eg.addColorStop(0, '#fffaf0');
  eg.addColorStop(1, '#f0e0bd');
  ctx.fillStyle = wild ? 'rgba(12,16,26,0.0)' : eg;
  if (!wild) {
    ctx.beginPath();
    ctx.ellipse(0, 0, 232, 176, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 16;
    ctx.strokeStyle = 'rgba(20,26,38,0.16)';
    ctx.stroke();
  }
  ctx.restore();

  // inner frame
  ctx.lineWidth = 14;
  ctx.strokeStyle = 'rgba(253,243,223,0.55)';
  rr(ctx, 30, 30, W - 60, H - 60, 44);
  ctx.stroke();

  drawGlyph(ctx, card);
  corner(ctx, card);
  grain(ctx);
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  faceCache.set(key, tex);
  return tex;
}

/* ------------------------------------------------------------ card back */
let backTex: THREE.Texture | null = null;
export function cardBackTexture(): THREE.Texture {
  if (backTex) return backTex;
  const { c, ctx } = canvas();
  ctx.fillStyle = '#0b1020';
  rr(ctx, 0, 0, W, H, 64);
  ctx.fill();

  ctx.save();
  rr(ctx, 0, 0, W, H, 64);
  ctx.clip();
  ctx.globalAlpha = 0.16;
  ctx.strokeStyle = '#8de9ff';
  ctx.lineWidth = 6;
  for (let i = -H; i < W + H; i += 26) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + H, H);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  const g = ctx.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, 460);
  g.addColorStop(0, 'rgba(90,140,255,0.35)');
  g.addColorStop(1, 'rgba(0,0,0,0.75)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  ctx.translate(W / 2, H / 2);
  ctx.rotate(-0.2);
  ctx.beginPath();
  ctx.ellipse(0, 0, 232, 168, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#fdf3df';
  ctx.fill();
  ctx.lineWidth = 18;
  ctx.strokeStyle = '#e8332a';
  ctx.stroke();

  ctx.fillStyle = '#e8332a';
  ctx.font = '900 150px "Arial Black", Impact, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 8;
  ctx.fillText('UNO', 0, -6);
  ctx.restore();

  ctx.save();
  ctx.translate(W / 2, H - 96);
  ctx.fillStyle = 'rgba(253,243,223,0.55)';
  ctx.font = '700 40px "Vazirmatn", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('3D TABLE', 0, 0);
  ctx.restore();

  grain(ctx, 700, 0.05);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  backTex = tex;
  return tex;
}

/* ------------------------------------------------------- ambient extras */
let _shadow: THREE.Texture | null = null;
export function shadowTexture(): THREE.Texture {
  if (_shadow) return _shadow;
  const { c, ctx } = canvas(256, 256);
  const g = ctx.createRadialGradient(128, 128, 6, 128, 128, 126);
  g.addColorStop(0, 'rgba(0,0,0,0.62)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.26)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  _shadow = t;
  return t;
}

let _glow: THREE.Texture | null = null;
export function glowTexture(): THREE.Texture {
  if (_glow) return _glow;
  const { c, ctx } = canvas(256, 256);
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.34)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  _glow = t;
  return t;
}

let _sky: THREE.Texture | null = null;
export function skyTexture(): THREE.Texture {
  if (_sky) return _sky;
  const { c, ctx } = canvas(64, 512);
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, '#04050b');
  g.addColorStop(0.42, '#0a1128');
  g.addColorStop(0.62, '#17265a');
  g.addColorStop(0.8, '#0b1330');
  g.addColorStop(1, '#05070f');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 512);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  _sky = t;
  return t;
}

let _felt: THREE.Texture | null = null;
export function feltTexture(): THREE.Texture {
  if (_felt) return _felt;
  const { c, ctx } = canvas(512, 512);
  ctx.fillStyle = '#123a37';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 26000; i++) {
    const v = Math.random();
    ctx.fillStyle = `rgba(${v > 0.5 ? '255,255,255' : '0,0,0'},${Math.random() * 0.05})`;
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  const g = ctx.createRadialGradient(256, 256, 30, 256, 256, 300);
  g.addColorStop(0, 'rgba(255,255,255,0.10)');
  g.addColorStop(1, 'rgba(0,0,0,0.4)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(5, 5);
  t.anisotropy = 4;
  _felt = t;
  return t;
}

/* --------------------------------------------------------- shared geom */
export const CARD_W = 0.94;
export const CARD_H = 1.4;
export const CARD_T = 0.03;

let cardGeo: THREE.ExtrudeGeometry | null = null;
export function cardGeometry(): THREE.ExtrudeGeometry {
  if (cardGeo) return cardGeo;
  const w = CARD_W;
  const h = CARD_H;
  const r = 0.1;
  const s = new THREE.Shape();
  s.moveTo(-w / 2 + r, -h / 2);
  s.lineTo(w / 2 - r, -h / 2);
  s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
  s.lineTo(w / 2, h / 2 - r);
  s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
  s.lineTo(-w / 2 + r, h / 2);
  s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
  s.lineTo(-w / 2, -h / 2 + r);
  s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);

  const g = new THREE.ExtrudeGeometry(s, { depth: CARD_T, bevelEnabled: false, steps: 1, curveSegments: 5 });
  g.translate(0, 0, -CARD_T / 2);
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, (pos.getX(i) + w / 2) / w, (pos.getY(i) + h / 2) / h);
  }
  uv.needsUpdate = true;
  g.clearGroups();
  g.addGroup(0, pos.count, 0);
  g.computeVertexNormals();
  cardGeo = g;
  return g;
}

/* --------------------------------------------------------- material cache */
const faceMats = new Map<string, THREE.Material>();
let backMat: THREE.Material | null = null;

/** Shared, cached material for a card face (one per colour+value pair). */
export function cardMaterial(card: Card): THREE.Material {
  const key = card.color + card.value;
  const hit = faceMats.get(key);
  if (hit) return hit;
  const tex = cardFaceTexture(card);
  const m = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.44,
    metalness: 0.05,
    side: THREE.DoubleSide,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: tex,
    emissiveIntensity: 0.08,
  });
  faceMats.set(key, m);
  return m;
}

export function cardBackMaterial(): THREE.Material {
  if (backMat) return backMat;
  const tex = cardBackTexture();
  backMat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.5,
    metalness: 0.12,
    side: THREE.DoubleSide,
    emissive: new THREE.Color('#1c2c4d'),
    emissiveMap: tex,
    emissiveIntensity: 0.35,
  });
  return backMat;
}

export function disposeAll() {
  faceCache.clear();
  faceMats.clear();
  backMat = null;
}
