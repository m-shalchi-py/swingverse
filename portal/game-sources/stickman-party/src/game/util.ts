export const W = 1280;
export const H = 720;
export const TAU = Math.PI * 2;
/** Play-field rectangle for top-down arenas (leaves room for the HUD bar). */
export const ARENA = { x: 40, y: 82, w: 1200, h: 614 };

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function wrapAngle(a: number) {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
}

export const ease = {
  outCubic: (t: number) => 1 - Math.pow(1 - t, 3),
  outQuart: (t: number) => 1 - Math.pow(1 - t, 4),
  inOut: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outBack: (t: number) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
  outElastic: (t: number) =>
    t <= 0 ? 0 : t >= 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (TAU / 3)) + 1,
};

const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
/** Convert latin digits to Persian digits. */
export function fa(v: number | string): string {
  return String(v)
    .replace(/[0-9]/g, (d) => FA_DIGITS[Number(d)])
    .replace(/\./g, "٫");
}

export function hexRgb(hex: string): [number, number, number] {
  let h = hex.replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const n = parseInt(h.slice(0, 6), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const h2 = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
export const rgbHex = (r: number, g: number, b: number) => "#" + h2(r) + h2(g) + h2(b);

export function rgba(hex: string, a: number) {
  const [r, g, b] = hexRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

/** Lighten (amt>0) or darken (amt<0) a hex color. Returns hex. */
export function shade(hex: string, amt: number) {
  const [r, g, b] = hexRgb(hex);
  const f = (c: number) => (amt >= 0 ? c + (255 - c) * amt : c * (1 + amt));
  return rgbHex(f(r), f(g), f(b));
}

export function mix(a: string, b: string, t: number) {
  const A = hexRgb(a);
  const B = hexRgb(b);
  return rgbHex(lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t));
}

export const COLORS = [
  { hex: "#ff3d5a", name: "قرمز" },
  { hex: "#2f8bff", name: "آبی" },
  { hex: "#22d36b", name: "سبز" },
  { hex: "#ffc21a", name: "زرد" },
  { hex: "#a855f7", name: "بنفش" },
  { hex: "#ff7a1a", name: "نارنجی" },
  { hex: "#19d3e6", name: "فیروزه‌ای" },
  { hex: "#ff4fc8", name: "صورتی" },
];

/**
 * Local multiplayer key pairs: P1 bottom-left, P2 bottom-right, P3 top-left, P4 top-right.
 * `a` is button 1 (also the physical left key), `b` is button 2.
 */
export const LOCAL_KEYS = [
  { a: "KeyA", b: "KeyS", label: "A", labelB: "S" },
  { a: "KeyK", b: "KeyL", label: "K", labelB: "L" },
  { a: "KeyQ", b: "KeyW", label: "Q", labelB: "W" },
  { a: "KeyO", b: "KeyP", label: "O", labelB: "P" },
];

/** Keyboard keys mapped to button 1 / button 2 in online mode. */
export const BTN_A_KEYS = new Set([
  "Space", "ArrowLeft", "ArrowDown", "KeyF", "KeyA", "KeyS", "KeyD", "KeyZ", "KeyX", "KeyC", "ShiftLeft", "ControlLeft", "Numpad1", "Numpad4",
]);
export const BTN_B_KEYS = new Set([
  "Enter", "ArrowRight", "ArrowUp", "KeyJ", "KeyK", "KeyL", "Semicolon", "Quote", "KeyN", "KeyM", "Comma", "Period", "ShiftRight", "Numpad3", "Numpad6",
]);

/** Deterministic PRNG (mulberry32). */
export function seeded(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Spawn points in arena corners: TL, BR, TR, BL. */
export function corners(n: number, inset: number) {
  const L = ARENA.x + inset;
  const R = ARENA.x + ARENA.w - inset;
  const T = ARENA.y + inset;
  const B = ARENA.y + ARENA.h - inset;
  return [
    { x: L, y: T },
    { x: R, y: B },
    { x: R, y: T },
    { x: L, y: B },
  ].slice(0, n);
}
