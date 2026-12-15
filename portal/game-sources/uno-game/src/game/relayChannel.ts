/*
  RelayChannel: same API as BroadcastChannel (postMessage / onmessage / close) but works
  between DIFFERENT devices through the portal's relay server (/sdk/relay-peer.js).
  - host  : registers the peer id "<room name>" and receives every guest message;
            its own messages go to all connected guests.
  - guest : connects to the host (retrying until the host exists) and talks only to it.
  If the relay SDK is missing (e.g. static hosting) the game falls back to BroadcastChannel (same browser only).
*/
type Handler = (ev: { data: unknown }) => void;

/* eslint-disable @typescript-eslint/no-explicit-any */
export class RelayChannel {
  onmessage: Handler | null = null;
  private peer: any;
  private conns = new Set<any>();
  private hostConn: any = null;
  private queue: unknown[] = [];
  private closed = false;
  private timer: number | undefined;

  constructor(private name: string, private isHost: boolean) {
    const P = (window as any).__RelayPeer;
    if (isHost) {
      this.peer = new P(name);
      this.peer.on('connection', (c: any) => this.acceptGuest(c));
    } else {
      this.peer = new P();
      this.peer.on('open', () => this.connectToHost());
      this.peer.on('error', (e: { type: string }) => {
        if (e.type === 'peer-unavailable') this.retry(); // host not there yet: keep trying
      });
      this.peer.on('disconnected', () => { if (!this.closed) this.retry(); });
    }
  }

  private emit(data: unknown) { this.onmessage?.({ data }); }

  private acceptGuest(c: any) {
    this.conns.add(c);
    let uid = '';
    c.on('data', (d: any) => {
      if (d && typeof d === 'object') uid = d.id || d.from || uid;
      this.emit(d);
    });
    c.on('close', () => {
      this.conns.delete(c);
      if (uid) this.emit({ t: 'bye', id: uid }); // tell the game this guest left
    });
  }

  private connectToHost() {
    if (this.closed) return;
    const c = this.peer.connect(this.name, { reliable: true });
    c.on('open', () => {
      this.hostConn = c;
      const q = this.queue; this.queue = [];
      q.forEach((m) => { try { c.send(m); } catch { /* ignore */ } });
    });
    c.on('data', (d: unknown) => this.emit(d));
    c.on('close', () => {
      if (this.hostConn === c) this.hostConn = null;
      if (this.closed) return;
      this.emit({ t: 'bye', id: 'host' });
      this.retry();
    });
  }

  private retry() {
    if (this.closed || this.timer) return;
    this.timer = window.setTimeout(() => {
      this.timer = undefined;
      if (this.closed) return;
      if (this.peer.disconnected && !this.peer.destroyed) { try { this.peer.reconnect(); } catch { /* ignore */ } return; }
      if (this.peer.open) this.connectToHost();
    }, 1500);
  }

  postMessage(msg: unknown) {
    if (this.closed) return;
    if (this.isHost) {
      this.conns.forEach((c) => { try { if (c.open) c.send(msg); } catch { /* ignore */ } });
    } else if (this.hostConn?.open) {
      try { this.hostConn.send(msg); } catch { /* ignore */ }
    } else if (this.queue.length < 30) {
      this.queue.push(msg);
    }
  }

  close() {
    this.closed = true;
    if (this.timer) window.clearTimeout(this.timer);
    try { this.peer?.destroy(); } catch { /* ignore */ }
  }
}

export interface Channel {
  onmessage: ((ev: { data: unknown }) => void) | null;
  postMessage(msg: unknown): void;
  close(): void;
}

/** Relay when the portal SDK is present, otherwise same-browser BroadcastChannel. */
export function openChannel(name: string, isHost: boolean): Channel | null {
  if ((window as any).__RelayPeer) return new RelayChannel(name, isHost);
  if (typeof BroadcastChannel !== 'undefined') return new BroadcastChannel(name) as unknown as Channel;
  return null;
}
