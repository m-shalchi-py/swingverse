/*
  GuestLink: how a player who is NOT the host talks to the room: through the relay, to "sp-<CODE>".
  Messages (all plain JSON):
    guest -> host: {t:"join",name,color} {t:"in",b,d,s} {t:"act",id,action,...} {t:"ping"} {t:"resync"} {t:"leave"}
    host -> guest: {t:"welcome",pid,room} {t:"join-err",error} {t:"room",room} {t:"snap",full,s} {t:"ack",id,error?} {t:"gone",reason}
*/
/* eslint-disable @typescript-eslint/no-explicit-any */
import { MSG_HOST_LEFT, MSG_NO_RELAY, MSG_NO_ROOM, MSG_NO_SERVER, newPeer, relayAvailable, roomPeerId, type RelayConn, type RelayPeerT } from "./relay";
import type { ActionResult, Link, LinkHandlers } from "@/game/net";

export interface GuestHandlers extends LinkHandlers {
  onJoined(pid: string): void;
  onJoinError(message: string): void;
}

export class GuestLink implements Link {
  private code: string;
  private name: string;
  private color: string;
  private h: GuestHandlers;
  private peer: RelayPeerT | null = null;
  private conn: RelayConn | null = null;
  private closed = false;
  private joined = false;
  private tries = 0;
  private nextId = 1;
  private pending = new Map<number, (r: ActionResult) => void>();
  private seqA = 0;
  private seqB = 0;
  private pinger: ReturnType<typeof setInterval> | null = null;
  private joinTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(code: string, name: string, color: string, handlers: GuestHandlers) {
    this.code = code.toUpperCase();
    this.name = name;
    this.color = color;
    this.h = handlers;
  }

  start() {
    if (!relayAvailable()) {
      this.h.onJoinError(MSG_NO_RELAY);
      return;
    }
    this.h.onMode?.("connecting");
    const peer = newPeer();
    this.peer = peer;
    peer.on("open", () => this.dial());
    peer.on("error", (e) => {
      if (this.closed || this.joined) return;
      if (e && e.type === "peer-unavailable") this.retry();
      else if (e && (e.type === "socket-error" || e.type === "socket-closed" || e.type === "network" || e.type === "server-error")) this.fail(MSG_NO_SERVER);
    });
  }

  private fail(msg: string) {
    if (this.closed) return;
    this.closed = true;
    this.cleanup();
    this.h.onJoinError(msg);
  }

  /** The host may still be registering, so a missing room is retried for a few seconds. */
  private retry() {
    if (this.closed || this.joined) return;
    if (++this.tries > 5) {
      this.fail(MSG_NO_ROOM);
      return;
    }
    setTimeout(() => this.dial(), 700);
  }

  private dial() {
    if (this.closed || !this.peer) return;
    const conn = this.peer.connect(roomPeerId(this.code), { reliable: true });
    this.conn = conn;
    conn.on("open", () => {
      try {
        conn.send({ t: "join", name: this.name, color: this.color });
      } catch {
        /* ignore */
      }
      if (this.joinTimer) clearTimeout(this.joinTimer);
      this.joinTimer = setTimeout(() => this.fail(MSG_NO_SERVER), 8000);
    });
    conn.on("data", (d: any) => this.onData(d));
    conn.on("close", () => {
      if (this.closed) return;
      if (this.joined) {
        this.closed = true;
        this.cleanup();
        this.h.onGone(MSG_HOST_LEFT);
      } else this.retry();
    });
  }

  private onData(d: any) {
    if (!d || typeof d !== "object") return;
    switch (d.t) {
      case "welcome":
        this.joined = true;
        if (this.joinTimer) clearTimeout(this.joinTimer);
        this.h.onJoined(String(d.pid));
        this.h.onMode?.("live");
        this.h.onRoom(d.room);
        this.pinger = setInterval(() => this.raw({ t: "ping" }), 4000);
        break;
      case "join-err":
        this.fail(String(d.error ?? "ورود ناموفق بود"));
        break;
      case "room":
        this.h.onRoom(d.room);
        break;
      case "snap":
        try {
          this.h.onSnap(JSON.parse(String(d.s)), !!d.full);
        } catch {
          /* ignore a broken packet */
        }
        break;
      case "ack": {
        const r = this.pending.get(Number(d.id));
        if (r) {
          this.pending.delete(Number(d.id));
          r(d.error ? { error: String(d.error) } : { ok: true });
        }
        break;
      }
      case "gone":
        this.closed = true;
        this.cleanup();
        this.h.onGone(typeof d.reason === "string" ? d.reason : MSG_HOST_LEFT);
        break;
      default:
        break;
    }
  }

  private raw(o: Record<string, unknown>): boolean {
    const c = this.conn;
    if (!c || !c.open) return false;
    try {
      c.send(o);
      return true;
    } catch {
      return false;
    }
  }

  private cleanup() {
    if (this.pinger) clearInterval(this.pinger);
    if (this.joinTimer) clearTimeout(this.joinTimer);
    this.pinger = null;
    this.joinTimer = null;
    this.pending.forEach((r) => r({ ok: false, error: "network" }));
    this.pending.clear();
    try {
      this.conn?.close();
    } catch {
      /* ignore */
    }
    try {
      this.peer?.destroy();
    } catch {
      /* ignore */
    }
  }

  close() {
    this.closed = true;
    this.cleanup();
  }

  send(action: string, data: Record<string, unknown> = {}): Promise<ActionResult> {
    if (action === "ping") return Promise.resolve({ ok: true });
    if (action === "leave") {
      this.raw({ t: "leave" });
      this.close();
      return Promise.resolve({ ok: true });
    }
    return new Promise<ActionResult>((resolve) => {
      const id = this.nextId++;
      const timer = setTimeout(() => {
        if (this.pending.delete(id)) resolve({ ok: false, error: "network" });
      }, 6000);
      this.pending.set(id, (r) => {
        clearTimeout(timer);
        resolve(r);
      });
      if (!this.raw({ t: "act", id, action, ...data })) {
        this.pending.delete(id);
        clearTimeout(timer);
        resolve({ ok: false, error: "network" });
      }
    });
  }

  input(btn: "a" | "b", down: boolean) {
    const seq = btn === "b" ? ++this.seqB : ++this.seqA;
    this.raw({ t: "in", b: btn, d: down, s: seq });
  }

  resync() {
    this.raw({ t: "resync" });
  }
}
