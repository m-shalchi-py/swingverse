/* eslint-disable @typescript-eslint/no-explicit-any */
const ANGLE_KEYS = new Set(["a", "aim"]);

/** Generic deep interpolation between two snapshots of identical shape. */
export function lerpState(a: any, b: any, t: number, key?: string): any {
  if (a === undefined || a === null) return b;
  if (typeof b === "number") {
    if (typeof a !== "number") return b;
    if (Number.isInteger(a) && Number.isInteger(b)) return b;
    if (key && ANGLE_KEYS.has(key)) {
      let d = b - a;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      return a + d * t;
    }
    if (Math.abs(b - a) > 200) return b;
    return a + (b - a) * t;
  }
  if (Array.isArray(b)) {
    if (!Array.isArray(a) || a.length !== b.length) return b;
    const out = new Array(b.length);
    for (let i = 0; i < b.length; i++) out[i] = lerpState(a[i], b[i], t);
    return out;
  }
  if (b && typeof b === "object") {
    if (typeof a !== "object" || Array.isArray(a)) return b;
    if ("id" in b && a.id !== b.id) return b;
    const out: Record<string, any> = {};
    for (const k in b) {
      if (k.charCodeAt(0) === 95) out[k] = b[k];
      else out[k] = lerpState(a[k], b[k], t, k);
    }
    return out;
  }
  return b;
}

export interface RoomPlayer {
  id: string;
  name: string;
  color: string;
  online: boolean;
}

export interface RoomInfo {
  code: string;
  hostId: string;
  status: "lobby" | "playing";
  settings: { winsNeeded: number; pool: string[]; pickMode: "wheel" | "manual" };
  matchPids: string[];
  players: RoomPlayer[];
}

/** Callbacks shared by the host link and the guest link. */
export interface LinkHandlers {
  onRoom(r: RoomInfo): void;
  onSnap(m: any, full: boolean): void;
  /** the room is closed (reason is a short Persian message) */
  onGone(reason?: string): void;
  /** connection quality indicator for the little label in the corner */
  onMode?(mode: "live" | "connecting"): void;
}

export interface ActionResult {
  ok?: boolean;
  error?: string;
}

/** What OnlineRoom talks to. Implemented by HostLink (room owner) and GuestLink (everyone else). */
export interface Link {
  start(): void;
  close(): void;
  send(action: string, data?: Record<string, unknown>): Promise<ActionResult>;
  input(btn: "a" | "b", down: boolean): void;
  /** ask for a full snapshot (used when a delta could not be applied) */
  resync(): void;
}
