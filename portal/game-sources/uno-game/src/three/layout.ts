export const TABLE_R = 8.4;
export const SEAT_R = 5.15;
export const PILE: [number, number, number] = [0, 0.06, 0.55];
export const DECK: [number, number, number] = [-3.05, 0.06, 1.35];
export const HAND_Y = 1.42;
export const HAND_Z = 3.62;

export const slotOf = (seat: number, viewSeat: number, n: number) =>
  n <= 0 ? 0 : (((seat - viewSeat) % n) + n) % n;

export function seatPosition(n: number, slot: number, r = SEAT_R): [number, number, number] {
  const total = Math.max(n, 2);
  const a = Math.PI / 2 - (slot * 2 * Math.PI) / total;
  return [Math.cos(a) * r, 0, Math.sin(a) * r];
}

/** yaw so a seat's "front" faces the table centre */
export function faceCenterYaw(p: [number, number, number]) {
  return Math.atan2(-p[0], -p[2]);
}

export function handLayout(count: number) {
  const k = Math.max(count, 1);
  const spacing = Math.min(0.72, 7.1 / k);
  const out: { x: number; y: number; z: number; rz: number; ry: number }[] = [];
  for (let i = 0; i < k; i++) {
    const t = i - (k - 1) / 2;
    const edge = Math.abs(t) / (k / 2 || 1);
    out.push({
      x: t * spacing,
      y: HAND_Y - edge * 0.16,
      z: HAND_Z + edge * 0.2,
      rz: -t * 0.055,
      ry: -t * 0.045,
    });
  }
  return out;
}

export const easeOutBack = (x: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};
export const easeOutCubic = (x: number) => 1 - Math.pow(1 - x, 3);
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

export function hash(str: string) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}
