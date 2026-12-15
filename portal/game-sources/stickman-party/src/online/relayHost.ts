/*
  Creating and running a room: this browser registers "sp-<CODE>" on the relay, runs a HostSession and
  accepts guests. Also contains HostLink, the Link used by the host's own UI (no network involved).
*/
/* eslint-disable @typescript-eslint/no-explicit-any */
import { HostSession, newRoomCode } from "./hostSession";
import { MSG_NO_RELAY, MSG_NO_SERVER, newPeer, relayAvailable, roomPeerId, type RelayConn, type RelayPeerT } from "./relay";
import type { ActionResult, Link, LinkHandlers } from "@/game/net";

export interface HostHandle {
  code: string;
  pid: string;
  session: HostSession;
  peer: RelayPeerT;
  handlers: LinkHandlers | null;
}

let current: HostHandle | null = null;
let autoJoin: string | null = null;

/** The room this browser currently hosts (if any) */
export function getHosted(code: string): HostHandle | null {
  return current && current.code === code.toUpperCase() && !current.session.destroyed ? current : null;
}

/** Close the room hosted by this browser: guests are told and the relay registration is dropped. */
export function closeHosted() {
  const h = current;
  current = null;
  if (!h) return;
  try {
    h.session.destroy();
  } catch {
    /* ignore */
  }
  setTimeout(() => {
    try {
      h.peer.destroy();
    } catch {
      /* ignore */
    }
  }, 300); // let the "gone" messages leave first
}

/** Remember that the user pressed "join" in the lobby, so the room page can join without asking again. */
export function markAutoJoin(code: string) {
  autoJoin = code.toUpperCase();
}
export function takeAutoJoin(code: string): boolean {
  const ok = autoJoin === code.toUpperCase();
  if (ok) autoJoin = null;
  return ok;
}

if (typeof window !== "undefined") window.addEventListener("pagehide", () => closeHosted());

export function createRoom(name: unknown, color: unknown): Promise<HostHandle> {
  if (!relayAvailable()) return Promise.reject(new Error(MSG_NO_RELAY));
  closeHosted();
  return attempt(name, color, 0);
}

function attempt(name: unknown, color: unknown, n: number): Promise<HostHandle> {
  return new Promise<HostHandle>((resolve, reject) => {
    const code = newRoomCode();
    const peer = newPeer(roomPeerId(code));
    const guests = new Map<string, RelayConn>(); // pid -> connection
    let settled = false;
    let handle: HostHandle | null = null;
    let reconnecting: ReturnType<typeof setInterval> | null = null;

    const fail = (msg: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      try {
        peer.destroy();
      } catch {
        /* ignore */
      }
      reject(new Error(msg));
    };
    const timeout = setTimeout(() => fail(MSG_NO_SERVER), 7000);

    peer.on("error", (e) => {
      if (settled) return;
      if (e && e.type === "unavailable-id" && n < 5) {
        settled = true;
        clearTimeout(timeout);
        try {
          peer.destroy();
        } catch {
          /* ignore */
        }
        resolve(attempt(name, color, n + 1)); // that code was taken: try another one
        return;
      }
      fail(MSG_NO_SERVER);
    });

    peer.on("open", () => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      const session = new HostSession(code, name, color, {
        onRoom: (r) => handle?.handlers?.onRoom(r),
        onSnap: (m, full) => handle?.handlers?.onSnap(m, full),
        sendTo: (pid, msg) => {
          const c = guests.get(pid);
          if (!c || !c.open) return;
          try {
            c.send(msg);
          } catch {
            /* ignore */
          }
          if (msg.t === "gone")
            setTimeout(() => {
              try {
                c.close();
              } catch {
                /* ignore */
              }
            }, 150);
        },
      });
      handle = { code, pid: session.hostId, session, peer, handlers: null };
      current = handle;

      // if our own relay socket drops, keep trying to come back under the same code
      peer.on("disconnected", () => {
        if (session.destroyed || reconnecting) return;
        reconnecting = setInterval(() => {
          if (session.destroyed || peer.open) {
            if (reconnecting) clearInterval(reconnecting);
            reconnecting = null;
            return;
          }
          try {
            peer.reconnect();
          } catch {
            /* ignore */
          }
        }, 1500);
      });

      peer.on("connection", (conn: RelayConn) => {
        let pid: string | null = null;
        const timer = setTimeout(() => {
          if (!pid) conn.close();
        }, 8000);
        const reply = (o: Record<string, unknown>) => {
          try {
            if (conn.open) conn.send(o);
          } catch {
            /* ignore */
          }
        };
        conn.on("data", (d: any) => {
          if (!d || typeof d !== "object" || session.destroyed) return;
          if (!pid) {
            if (d.t !== "join") return;
            const r = session.join(d.name, d.color);
            clearTimeout(timer);
            if (r.error || !r.player) {
              reply({ t: "join-err", error: r.error ?? "خطا" });
              setTimeout(() => conn.close(), 250);
              return;
            }
            pid = r.player.id;
            guests.set(pid, conn);
            reply({ t: "welcome", pid, room: session.roomView() });
            session.sendFullSnapshot(pid);
            return;
          }
          switch (d.t) {
            case "in":
              session.input(pid, d.b, !!d.d, Number(d.s));
              break;
            case "ping":
              session.touch(pid);
              break;
            case "resync":
              session.sendFullSnapshot(pid);
              break;
            case "leave":
              guests.delete(pid);
              session.leave(pid);
              conn.close();
              break;
            case "act":
              reply({ t: "ack", id: d.id, error: runAction(session, pid, d.action, d) ?? undefined });
              break;
            default:
              break;
          }
        });
        conn.on("close", () => {
          clearTimeout(timer);
          if (pid && guests.get(pid) === conn) {
            guests.delete(pid);
            session.setConnected(pid, false);
          }
        });
      });

      resolve(handle);
    });
  });
}

/** The room actions a player may ask for (the same list the old server API had). */
export function runAction(session: HostSession, pid: string, action: unknown, d: Record<string, unknown>): string | null {
  switch (action) {
    case "color":
      return session.setColor(pid, d.color);
    case "name":
      return session.setName(pid, d.name);
    case "settings":
      return session.setSettings(pid, { winsNeeded: d.winsNeeded, pool: d.pool, pickMode: d.pickMode });
    case "start":
      return session.start(pid);
    case "lobby":
      return session.toLobby(pid);
    case "kick":
      return session.kick(pid, d.target);
    default:
      return "unknown action";
  }
}

/** The host's own connection to its room: direct calls, no network. */
export class HostLink implements Link {
  private h: HostHandle;
  private handlers: LinkHandlers;
  private seqA = 0;
  private seqB = 0;

  constructor(h: HostHandle, handlers: LinkHandlers) {
    this.h = h;
    this.handlers = handlers;
  }

  start() {
    this.h.handlers = this.handlers;
    this.handlers.onMode?.("live");
    this.handlers.onRoom(this.h.session.roomView());
    this.h.session.sendFullSnapshot(this.h.session.hostId);
  }

  close() {
    if (this.h.handlers === this.handlers) this.h.handlers = null;
  }

  async send(action: string, data: Record<string, unknown> = {}): Promise<ActionResult> {
    if (action === "leave") {
      closeHosted();
      return { ok: true };
    }
    if (action === "ping") return { ok: true };
    const error = runAction(this.h.session, this.h.pid, action, data);
    return error ? { error } : { ok: true };
  }

  input(btn: "a" | "b", down: boolean) {
    const seq = btn === "b" ? ++this.seqB : ++this.seqA;
    this.h.session.input(this.h.pid, btn, down, seq);
  }

  resync() {
    this.h.session.sendFullSnapshot(this.h.pid);
  }
}
