import * as THREE from 'three';

const cache = new Map<string, THREE.Texture>();

function build(key: string, w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void, srgb: boolean, rx: number, ry: number) {
  const hit = cache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  draw(ctx);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = 4;
  t.needsUpdate = true;
  cache.set(key, t);
  return t;
}

/** fine twill weave used as a bump map on all cloth */
export const fabricBump = (rx = 6, ry = 6) =>
  build(
    `fabric${rx}x${ry}`,
    128,
    128,
    (ctx) => {
      const img = ctx.createImageData(128, 128);
      for (let y = 0; y < 128; y++) {
        for (let x = 0; x < 128; x++) {
          const weave = ((x + y) % 4 < 2 ? 1 : -1) * 16;
          const v = 128 + weave + (Math.random() - 0.5) * 60;
          const i = (y * 128 + x) * 4;
          img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
          img.data[i + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
    },
    false,
    rx,
    ry,
  );

/** soft pores / skin micro relief */
export const skinBump = () =>
  build(
    'skin',
    128,
    128,
    (ctx) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 1800; i++) {
        const v = 100 + Math.random() * 56;
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.beginPath();
        ctx.arc(Math.random() * 128, Math.random() * 128, 0.6 + Math.random() * 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    false,
    5,
    5,
  );

/** classic chalk pinstripe suit cloth */
export const pinstripe = (base: string) =>
  build(
    `pin${base}`,
    256,
    256,
    (ctx) => {
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, 256, 256);
      ctx.fillStyle = 'rgba(235,235,245,0.32)';
      for (let x = 8; x < 256; x += 16) ctx.fillRect(x, 0, 1.6, 256);
      const img = ctx.getImageData(0, 0, 256, 256);
      for (let i = 0; i < img.data.length; i += 4) {
        const n = (Math.random() - 0.5) * 16;
        img.data[i] += n;
        img.data[i + 1] += n;
        img.data[i + 2] += n;
      }
      ctx.putImageData(img, 0, 0);
    },
    true,
    3,
    3,
  );
