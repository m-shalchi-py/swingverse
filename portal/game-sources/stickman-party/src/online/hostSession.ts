/*
  HostSession: the logic that used to live on the server (src/server/hub.ts), now running inside the
  browser of the player who created the room. It owns ONE room: players, settings, the match and the
  fixed-step simulation. Remote players (guests) talk to it through the relay (see relayHost.ts).
  Nothing here touches the network or a database; it only calls the callbacks it is given.
*/
import { createMatch, stepMatch, snapshotMatch, STEP, type MatchState } from "@/game/match";
import { GAME_IDS, isGameId } from "@/game/registry";
import { COLORS } from "@/game/util";
import type { PlayerInput } from "@/game/types";
import type { RoomInfo } from "@/game/net";

export interface SPlayer {
  id: string;
  name: string;
  color: string;
  lastSeen: number;
  connected: boolean;
  heldA: boolean;
  tapsA: number;
  usedA: number;
  seqA: number;
  heldB: boolean;
  tapsB: number;
  usedB: number;
  seqB: number;
}

export interface HostCallbacks {
  /** the host also plays: this is the host's own view of the room */
  onRoom(r: RoomInfo): void;
  onSnap(m: unknown, full: boolean): void;
  /** deliver a message to one remote guest */
  sendTo(pid: string, msg: Record<string, unknown>): void;
}

const STALE = 20000;
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const MAX_PLAYERS = 4;

/** Serializer: strips "$" private keys and rounds floats to keep packets small. */
export function ser(o: unknown): string {
  return JSON.stringify(o, (k, v) => {
    if (k.length && k.charCodeAt(0) === 36) return undefined;
    if (typeof v === "number" && !Number.isInteger(v)) return Math.round(v * 100) / 100;
    return v;
  });
}

export function cleanName(s: unknown, max = 18): string {
  return String(s ?? "")
    .replace(/[<>\n\r\t]/g, "")
    .trim()
    .slice(0, max);
}

function validColor(c: unknown): string | null {
  const s = String(c ?? "");
  return COLORS.some((x) => x.hex === s) ? s : null;
}

export function newRoomCode(): string {
  let c = "";
  for (let i = 0; i < 5; i++) c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return c;
}

function uid(): string {
  const c = typeof crypto !== "undefined" ? (crypto as Crypto & { randomUUID?: () => string }) : undefined;
  if (c && typeof c.randomUUID === "function") {
    try {
      return c.randomUUID();
    } catch {
      /* not a secure context: fall through */
    }
  }
  return Math.random().toString(36).slice(2) + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

/** A timer that keeps running at full speed even when the browser throttles a background tab. */
function makeTicker(fn: () => void, ms: number): () => void {
  try {
    const src = "var t=setInterval(function(){postMessage(0)}," + ms + ");onmessage=function(){clearInterval(t)}";
    const url = URL.createObjectURL(new Blob([src], { type: "text/javascript" }));
    const w = new Worker(url);
    w.onmessage = () => fn();
    return () => {
      try {
        w.postMessage(1);
        w.terminate();
      } catch {
        /* ignore */
      }
      URL.revokeObjectURL(url);
    };
  } catch {
    const t = setInterval(fn, ms);
    return () => clearInterval(t);
  }
}

export class HostSession {
  code: string;
  hostId: string;
  players: SPlayer[] = [];
  settings: { winsNeeded: number; pool: string[]; pickMode: "wheel" | "manual" } = { winsNeeded: 3, pool: [...GAME_IDS], pickMode: "wheel" };
  status: "lobby" | "playing" = "lobby";
  match: MatchState | null = null;
  matchPids: string[] = [];
  destroyed = false;
  private cb: HostCallbacks;
  private acc = 0;
  private lastTick = Date.now();
  private lastInfo = 0;
  private stopTicker: (() => void) | null = null;

  constructor(code: string, name: unknown, color: unknown, cb: HostCallbacks) {
    this.code = code;
    this.cb = cb;
    const p = this.newPlayer(cleanName(name) || "میزبان", validColor(color) ?? COLORS[0].hex);
    this.hostId = p.id;
    this.players.push(p);
    this.stopTicker = makeTicker(() => {
      try {
        this.tick();
      } catch (e) {
        console.error("[host] tick error", e);
      }
    }, 1000 / 30);
  }

  private newPlayer(name: string, color: string): SPlayer {
    return { id: uid(), name, color, lastSeen: Date.now(), connected: true, heldA: false, tapsA: 0, usedA: 0, seqA: 0, heldB: false, tapsB: 0, usedB: 0, seqB: 0 };
  }

  private player(pid: unknown) {
    return this.players.find((p) => p.id === pid);
  }

  private freeColor(want: string | null) {
    const used = new Set(this.players.map((p) => p.color));
    if (want && !used.has(want)) return want;
    return COLORS.find((c) => !used.has(c.hex))?.hex ?? COLORS[0].hex;
  }

  /* ------------------------------------------------------------ views */
  roomView(): RoomInfo {
    const now = Date.now();
    return {
      code: this.code,
      hostId: this.hostId,
      status: this.status,
      settings: this.settings,
      matchPids: this.matchPids,
      players: this.players.map((p) => ({ id: p.id, name: p.name, color: p.color, online: p.connected && now - p.lastSeen < 9000 })),
    };
  }

  private sendAll(msg: Record<string, unknown>) {
    for (const p of this.players) if (p.id !== this.hostId && p.connected) this.cb.sendTo(p.id, msg);
  }

  info() {
    this.lastInfo = Date.now();
    const view = this.roomView();
    this.cb.onRoom(view);
    this.sendAll({ t: "room", room: view });
  }

  /** Full snapshot for a player who just joined or lost sync. */
  sendFullSnapshot(pid: string) {
    if (!this.match) return;
    const s = ser(snapshotMatch(this.match, true));
    if (pid === this.hostId) this.cb.onSnap(JSON.parse(s), true);
    else this.cb.sendTo(pid, { t: "snap", full: 1, s });
  }

  /* ------------------------------------------------------------ player actions */
  join(name: unknown, color: unknown): { player?: SPlayer; error?: string } {
    if (this.destroyed) return { error: "اتاق پیدا نشد" };
    if (this.players.length >= MAX_PLAYERS) return { error: "ظرفیت اتاق تکمیل است" };
    const nm = cleanName(name) || `بازیکن ${this.players.length + 1}`;
    const p = this.newPlayer(nm, this.freeColor(validColor(color)));
    this.players.push(p);
    this.info();
    return { player: p };
  }

  touch(pid: unknown) {
    const p = this.player(pid);
    if (p) p.lastSeen = Date.now();
    return !!p;
  }

  setConnected(pid: string, connected: boolean) {
    const p = this.player(pid);
    if (!p || p.id === this.hostId) return;
    p.connected = connected;
    if (connected) p.lastSeen = Date.now();
    else if (!(this.status === "playing" && this.matchPids.includes(pid))) this.players = this.players.filter((x) => x.id !== pid);
    this.info();
  }

  input(pid: unknown, btn: unknown, down: boolean, seq: number) {
    const p = this.player(pid);
    if (!p) return false;
    p.lastSeen = Date.now();
    if (btn === "b") {
      if (down) p.tapsB++;
      if (!Number.isFinite(seq) || seq > p.seqB) {
        if (Number.isFinite(seq)) p.seqB = seq;
        p.heldB = down;
      }
    } else {
      if (down) p.tapsA++;
      if (!Number.isFinite(seq) || seq > p.seqA) {
        if (Number.isFinite(seq)) p.seqA = seq;
        p.heldA = down;
      }
    }
    return true;
  }

  leave(pid: unknown) {
    const before = this.players.length;
    if (pid === this.hostId) return false; // the host closes the whole room instead
    this.players = this.players.filter((p) => p.id !== pid);
    if (this.players.length !== before) this.info();
    return true;
  }

  setColor(pid: unknown, color: unknown): string | null {
    const p = this.player(pid);
    if (!p) return "بازیکن پیدا نشد";
    const c = validColor(color);
    if (!c) return "رنگ نامعتبر";
    if (this.players.some((o) => o.id !== p.id && o.color === c)) return "این رنگ را بازیکن دیگری انتخاب کرده";
    p.color = c;
    this.info();
    return null;
  }

  setName(pid: unknown, name: unknown): string | null {
    const p = this.player(pid);
    if (!p) return "بازیکن پیدا نشد";
    const nm = cleanName(name);
    if (!nm) return "نام خالی است";
    p.name = nm;
    this.info();
    return null;
  }

  setSettings(pid: unknown, s: { winsNeeded?: unknown; pool?: unknown; pickMode?: unknown }): string | null {
    if (this.hostId !== pid) return "فقط میزبان می‌تواند تنظیمات را تغییر دهد";
    const wn = Number(s.winsNeeded);
    if ([2, 3, 5, 7].includes(wn)) this.settings.winsNeeded = wn;
    if (Array.isArray(s.pool)) {
      const pool = s.pool.map(String).filter(isGameId);
      if (pool.length) this.settings.pool = [...new Set(pool)];
    }
    if (s.pickMode === "manual" || s.pickMode === "wheel") this.settings.pickMode = s.pickMode;
    this.info();
    return null;
  }

  start(pid: unknown): string | null {
    if (this.hostId !== pid) return "فقط میزبان می‌تواند بازی را شروع کند";
    const now = Date.now();
    const active = this.players.filter((p) => p.id === this.hostId || (p.connected && now - p.lastSeen < STALE));
    if (active.length < 2) return "حداقل ۲ بازیکن آنلاین لازم است";
    this.match = createMatch(active.map((p) => ({ name: p.name, color: p.color })), this.settings.winsNeeded, this.settings.pool, { pickMode: this.settings.pickMode });
    this.matchPids = active.map((p) => p.id);
    active.forEach((p) => {
      p.heldA = false;
      p.heldB = false;
      p.usedA = p.tapsA;
      p.usedB = p.tapsB;
    });
    this.status = "playing";
    this.acc = 0;
    this.lastTick = now;
    this.info();
    return null;
  }

  toLobby(pid: unknown): string | null {
    if (this.hostId !== pid) return "فقط میزبان";
    this.status = "lobby";
    this.match = null;
    this.matchPids = [];
    this.info();
    return null;
  }

  kick(pid: unknown, target: unknown): string | null {
    if (this.hostId !== pid || target === pid) return "مجاز نیست";
    this.players = this.players.filter((p) => p.id !== target);
    this.cb.sendTo(String(target), { t: "gone", reason: "میزبان شما را از اتاق خارج کرد" });
    this.info();
    return null;
  }

  /** Close the room: tell everybody and stop the simulation. */
  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.sendAll({ t: "gone", reason: "میزبان از بازی خارج شد" });
    if (this.stopTicker) this.stopTicker();
    this.stopTicker = null;
  }

  /* ------------------------------------------------------------ simulation */
  private tick() {
    if (this.destroyed) return;
    const now = Date.now();
    const host = this.player(this.hostId);
    if (host) host.lastSeen = now;
    let changed = false;
    for (const p of [...this.players]) {
      if (p.id === this.hostId) continue;
      if (now - p.lastSeen > STALE || !p.connected) {
        const inMatch = this.status === "playing" && this.matchPids.includes(p.id);
        if (!inMatch) {
          this.players = this.players.filter((x) => x !== p);
          changed = true;
        }
      }
    }

    if (this.status === "playing" && this.match) {
      const dt = Math.min(0.25, (now - this.lastTick) / 1000);
      this.lastTick = now;
      this.acc += dt;
      let steps = 0;
      while (this.acc >= STEP && steps < 12) {
        const inputs: PlayerInput[] = this.matchPids.map((id) => {
          const p = this.players.find((x) => x.id === id);
          if (!p) return { down: false, tap: false, b: false, bTap: false };
          const tap = p.tapsA > p.usedA;
          const bTap = p.tapsB > p.usedB;
          p.usedA = p.tapsA;
          p.usedB = p.tapsB;
          const online = p.connected && now - p.lastSeen < STALE;
          return { down: online && p.heldA, tap, b: online && p.heldB, bTap };
        });
        stepMatch(this.match, inputs, STEP);
        this.acc -= STEP;
        steps++;
      }
      if (steps >= 12) this.acc = 0;
      const s = ser(snapshotMatch(this.match, false));
      this.cb.onSnap(JSON.parse(s), false);
      this.sendAll({ t: "snap", full: 0, s });
    }
    if (changed || now - this.lastInfo > 3000) this.info();
  }
}
