/*
  Typings and helpers for the portal's relay SDK (/sdk/relay-peer.js), which defines window.__RelayPeer:
  a PeerJS-compatible class that talks to the portal server over WebSocket (no STUN/TURN needed).
*/
/* eslint-disable @typescript-eslint/no-explicit-any */
export interface RelayConn {
  peer: string;
  open: boolean;
  on(ev: "open" | "data" | "close" | "error", fn: (a?: any) => void): RelayConn;
  send(data: unknown): void;
  close(): void;
}
export interface RelayPeerT {
  id: string;
  open: boolean;
  on(ev: "open" | "connection" | "error" | "disconnected" | "close", fn: (a?: any) => void): RelayPeerT;
  connect(id: string, opts?: Record<string, unknown>): RelayConn;
  reconnect(): void;
  destroy(): void;
}

export const MSG_NO_RELAY = "بازی آنلاین در این حالت در دسترس نیست";
export const MSG_NO_SERVER = "اتصال به سرور بازی آنلاین برقرار نشد";
export const MSG_NO_ROOM = "اتاق پیدا نشد";
export const MSG_HOST_LEFT = "میزبان از بازی خارج شد";

export function relayAvailable(): boolean {
  return typeof (window as any).__RelayPeer === "function";
}

export function newPeer(id?: string): RelayPeerT {
  const P = (window as any).__RelayPeer as new (id?: string) => RelayPeerT;
  return id ? new P(id) : new P();
}

/** Peer id of a room on the relay. */
export const roomPeerId = (code: string) => "sp-" + code.toUpperCase();
