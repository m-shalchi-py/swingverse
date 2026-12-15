import RealPeer, { DataConnection } from 'peerjs';

// Online play goes through the portal's own relay server (/sdk/relay-peer.js),
// so it needs no STUN/TURN or external services. Falls back to real PeerJS if the SDK is absent.
const Peer: typeof RealPeer = ((window as unknown as { __RelayPeer?: typeof RealPeer }).__RelayPeer) || RealPeer;
type Peer = RealPeer;
import type { MapId } from './world';

export type MatchRules = 'ffa' | 'teams' | 'coop';

export interface GameSettings {
  map: MapId;
  /** Total tanks in the match (humans + dedicated bots). */
  players: number;
  seed: number;
  winScore: number;
  /** ffa = everyone vs everyone, teams = two sides, coop = all humans vs bots. */
  rules: MatchRules;
  /** Lobby capacity for human commanders (slots 0..humanSlots-1). */
  humanSlots: number;
  /** Dedicated AI tanks appended after human slots. */
  botCount: number;
  /** For teams: players per side (2 = 2v2, 3 = 3v3…). Ignored otherwise. */
  teamSize: number;
  difficulty: 'easy' | 'normal' | 'hard';
}

export interface TankSnapshot {
  i: number;
  active: boolean;
  bot: boolean;
  connected: boolean;
  life: number;
  x: number;
  z: number;
  yaw: number;
  turret: number;
  elev: number;
  speed: number;
  hp: number;
  dead: number;
  boost: number;
  invul: number;
  reload: number;
  locked: number;
}

export interface NetState {
  tanks: TankSnapshot[];
  scores: number[];
  deaths: number[];
  winner: number | null;
  destroyed: number[];
}

export interface InputPacket {
  seq: number;
  life: number;
  throttle: number;
  steer: number;
  turretK: number;
  fire: boolean;
  boost: boolean;
  aim: number | null;
  elev: number;
  /** Client-authoritative pose so the controlling player never rubber-bands. */
  px: number;
  pz: number;
  pyaw: number;
  ptur: number;
  pelev: number;
  pspd: number;
  /** Current boost meter 0..1 so the host can relay it to spectators. */
  pb: number;
}

export type NetMessage =
  | { t: 'FIRE_REQ'; seq: number; life: number }
  | { t: 'HELLO'; name: string; claim: string }
  | { t: 'WELCOME'; slot: number; settings: GameSettings }
  | { t: 'FULL' }
  | { t: 'START'; settings: GameSettings }
  | { t: 'ROSTER'; players: { index: number; name: string; online: boolean }[] }
  | { t: 'INPUT'; p: InputPacket }
  | { t: 'STATE'; seq: number; s: NetState }
  | { t: 'FIRE'; owner: number; origin: [number, number, number]; dir: [number, number, number] }
  | { t: 'DESTROY'; id: number }
  | { t: 'TAUNT'; text: string; from: number }
  | { t: 'PING'; at: number }
  | { t: 'PONG'; at: number };

export interface RosterEntry {
  index: number;
  name: string;
  online: boolean;
}

export interface NetworkCallbacks {
  onLobbyReady: (roomCode: string) => void;
  onWelcome: (slot: number, settings: GameSettings) => void;
  onStart: (settings: GameSettings) => void;
  onPeerJoined: (roster: RosterEntry[]) => void;
  onSeatChange?: (slot: number, connected: boolean) => void;
  onRoster: (roster: RosterEntry[]) => void;
  onInput: (slot: number, packet: InputPacket) => void;
  onFireRequest: (slot: number, seq: number, life: number) => void;
  onState: (state: NetState, seq: number) => void;
  onFire: (msg: { owner: number; origin: [number, number, number]; dir: [number, number, number] }) => void;
  onDestroy: (id: number) => void;
  onTaunt: (text: string, from: number) => void;
  onPing: (ms: number) => void;
  onDisconnect: (reason: string) => void;
  onError: (msg: string) => void;
}

const PREFIX = 'tankbattle3d-r10-';
const volatileClaims = new Map<string, string>();
const ICE = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun.l.google.com:5349' },
  ],
};

/**
 * One reliable, ordered DataConnection per guest handles everything: lobby
 * messages, position/input updates and shots. A second "fast" channel was
 * tried and dropped — matching its connection back to the right seat required
 * guessing from client-supplied metadata, which could bind input from one
 * guest to another guest's tank and made shots vanish under packet loss.
 * A single ordered channel removes that whole class of bugs; the game loop
 * already smooths motion, so the extra latency is not noticeable.
 */
export class NetworkManager {
  peer: Peer | null = null;
  /** slot -> live connection object for that seat (host only). */
  conns = new Map<number, DataConnection>();
  names = new Map<number, string>();
  /** Once a claim owns a seat, disconnecting never releases it to AI or another guest. */
  private claimedSlots = new Map<number, string>();
  private claimToSlot = new Map<string, number>();
  private closingByUs = new WeakSet<DataConnection>();
  private pingTimer = 0;
  private fallbackClaim = '';
  private destroyed = false;
  private pendingStart = false;
  private cb: NetworkCallbacks;

  isHost = false;
  roomCode = '';
  slot = 0;
  maxPlayers = 10;
  connected = false;
  /** Guest: round-trip to the host. */
  ping = 0;
  /** Host: round-trip to each guest slot, measured from our own clock. */
  pings = new Map<number, number>();
  settings: GameSettings | null = null;

  constructor(cb: NetworkCallbacks) {
    this.cb = cb;
  }

  static makeCode(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let out = '';
    for (let i = 0; i < 5; i++) out += chars[Math.floor(Math.random() * chars.length)];
    return out;
  }

  static shareUrl(code: string): string {
    const u = new URL(window.location.href);
    u.searchParams.set('room', code);
    return u.toString();
  }

  roster(): RosterEntry[] {
    const out: RosterEntry[] = [];
    for (let i = 0; i < this.maxPlayers; i++) {
      if (i === 0 && this.isHost) out.push({ index: 0, name: this.names.get(0) || 'HOST', online: true });
      else if (this.conns.has(i)) out.push({ index: i, name: this.names.get(i) || `P${i + 1}`, online: !!this.conns.get(i)?.open });
      else if (this.names.has(i)) out.push({ index: i, name: this.names.get(i)!, online: false });
    }
    return out;
  }

  isHumanOwned(slot: number): boolean {
    return slot === 0 ? this.isHost : this.claimedSlots.has(slot);
  }

  isSlotConnected(slot: number): boolean {
    return slot === 0 ? this.isHost : !!this.conns.get(slot)?.open;
  }

  /**
   * One-way latency in seconds. Host: to that guest's seat. Guest: to the host.
   * Used to estimate where a networked tank actually is *right now*, so every
   * client lands on the same world position instead of its own stale copy.
   */
  oneWaySec(slot: number): number {
    const rtt = this.isHost ? (this.pings.get(slot) ?? 90) : (this.ping || 90);
    return Math.min(0.25, Math.max(0, rtt / 2000));
  }

  /** A private per-room token so a reload/reconnect returns to the same seat. */
  private resumeClaim(code: string): string {
    const key = `tankbattle3d-claim-${code}`;
    const cached = volatileClaims.get(key);
    if (cached) return cached;
    try {
      const saved = sessionStorage.getItem(key);
      if (saved) { volatileClaims.set(key, saved); return saved; }
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      const claim = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
      sessionStorage.setItem(key, claim);
      volatileClaims.set(key, claim);
      return claim;
    } catch {
      if (!this.fallbackClaim) this.fallbackClaim = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      volatileClaims.set(key, this.fallbackClaim);
      return this.fallbackClaim;
    }
  }

  /* ---------------- HOST ---------------- */
  createRoom(settings: GameSettings, hostName: string, maxPlayers = 10) {
    this.cleanup();
    this.isHost = true;
    this.slot = 0;
    this.maxPlayers = maxPlayers;
    this.settings = settings;
    this.names.set(0, hostName);
    this.roomCode = NetworkManager.makeCode();

    this.peer = new Peer(PREFIX + this.roomCode, { debug: 0, config: ICE });
    this.peer.on('open', () => this.cb.onLobbyReady(this.roomCode));
    this.peer.on('connection', conn => this.acceptGuest(conn));
    this.peer.on('error', err => {
      if (err.type === 'unavailable-id') {
        this.roomCode = NetworkManager.makeCode();
        this.createRoom(settings, hostName, maxPlayers);
        return;
      }
      this.cb.onError(`خطای شبکه: ${err.type}`);
    });
    this.peer.on('disconnected', () => { try { this.peer?.reconnect(); } catch { /* noop */ } });
  }

  private acceptGuest(conn: DataConnection) {
    if (this.destroyed) { try { conn.close(); } catch { /* noop */ } return; }

    // The seat is decided once the guest tells us its reconnect claim (HELLO),
    // not from any data available at the raw WebRTC-connection stage.
    let slot = -1;
    let bound = false;

    const bindSlot = (claim: string, name: string) => {
      let assigned = this.claimToSlot.get(claim) ?? -1;
      if (assigned >= 1) {
        // A reconnect with the same private claim replaces even a stale
        // connection that WebRTC has not yet reported as closed.
        const previous = this.conns.get(assigned);
        if (previous && previous !== conn) {
          this.closingByUs.add(previous);
          try { previous.close(); } catch { /* noop */ }
          this.conns.delete(assigned);
          this.cb.onSeatChange?.(assigned, false);
        }
      } else {
        for (let s = 1; s < this.maxPlayers; s++) {
          if (!this.claimedSlots.has(s)) { assigned = s; break; }
        }
      }
      if (assigned < 0) {
        try { conn.send({ t: 'FULL' } satisfies NetMessage); } catch { /* noop */ }
        try { conn.close(); } catch { /* noop */ }
        this.cb.onError('تمام جایگاه‌های لابی رزرو شده‌اند.');
        return;
      }

      slot = assigned;
      bound = true;
      this.claimedSlots.set(assigned, claim);
      this.claimToSlot.set(claim, assigned);
      this.conns.set(assigned, conn);
      if (!this.names.has(assigned) || name) this.names.set(assigned, name || this.names.get(assigned) || `بازیکن ${assigned + 1}`);
      this.cb.onSeatChange?.(assigned, true);
      this.sendTo(assigned, { t: 'WELCOME', slot: assigned, settings: this.settings! });
      if (this.pendingStart && this.settings) this.sendTo(assigned, { t: 'START', settings: this.settings });
      this.broadcastRoster();
      this.connected = true;
      this.cb.onPeerJoined(this.roster());
      this.startPing();
    };

    conn.on('data', raw => {
      const msg = raw as NetMessage;
      if (!msg || !msg.t) return;

      if (msg.t === 'HELLO') {
        if (!bound) bindSlot(msg.claim, msg.name);
        else if (slot >= 1) { this.names.set(slot, msg.name); this.broadcastRoster(); }
        return;
      }
      if (!bound || slot < 1) return; // ignore anything before the seat is known
      switch (msg.t) {
        case 'INPUT': this.cb.onInput(slot, msg.p); break;
        case 'FIRE_REQ': this.cb.onFireRequest(slot, msg.seq, msg.life); break;
        case 'TAUNT':
          // Trust the verified seat, not the client-supplied "from" field, and
          // relay to every other guest — the host is the only hub between them.
          this.cb.onTaunt(msg.text, slot);
          this.conns.forEach((c, s) => {
            if (s === slot) return;
            try { if (c.open) c.send({ t: 'TAUNT', text: msg.text, from: slot } satisfies NetMessage); } catch { /* noop */ }
          });
          break;
        case 'PING': this.sendPong(conn, msg.at); break;
        // msg.at is our own timestamp echoed back, so this is a true RTT.
        case 'PONG': this.pings.set(slot, Math.round(performance.now() - msg.at)); break;
        default: break;
      }
    });

    conn.on('close', () => {
      if (this.closingByUs.has(conn)) return;
      if (bound && slot >= 1 && this.conns.get(slot) === conn) {
        this.conns.delete(slot);
        this.cb.onSeatChange?.(slot, false);
        // claimedSlots / claimToSlot / names are kept: the seat is reserved.
        this.broadcastRoster();
      }
      if (this.conns.size === 0) this.connected = false;
      this.cb.onDisconnect('اتصال یک بازیکن قطع شد.');
    });

    conn.on('error', () => this.cb.onError('خطا در کانال ارتباطی.'));
  }

  /* ---------------- GUEST ---------------- */
  joinRoom(code: string, playerName: string) {
    this.cleanup();
    this.isHost = false;
    this.roomCode = code.trim().toUpperCase();
    const claim = this.resumeClaim(this.roomCode);

    this.peer = new Peer({ debug: 0, config: ICE });
    this.peer.on('open', () => {
      if (!this.peer) return;
      const conn = this.peer.connect(PREFIX + this.roomCode, { reliable: true });
      conn.on('open', () => {
        this.connected = true;
        try { conn.send({ t: 'HELLO', name: playerName, claim } satisfies NetMessage); } catch { /* noop */ }
        this.startPing();
      });
      this.wireGuest(conn);
    });
    this.peer.on('error', err => {
      this.cb.onError(
        err.type === 'peer-unavailable'
          ? `اتاق «${this.roomCode}» پیدا نشد یا بسته شده است.`
          : `خطای اتصال: ${err.type}`
      );
    });
  }

  private wireGuest(conn: DataConnection) {
    this.conns.set(0, conn); // the guest's only connection is "to the host"
    conn.on('data', raw => {
      const msg = raw as NetMessage;
      if (!msg || !msg.t) return;
      switch (msg.t) {
        case 'WELCOME':
          this.slot = msg.slot;
          this.settings = msg.settings;
          this.maxPlayers = msg.settings.humanSlots;
          this.cb.onWelcome(msg.slot, msg.settings);
          break;
        case 'FULL':
          this.cb.onError('لابی پر است (حداکثر ۱۰ بازیکن).');
          break;
        case 'START':
          this.settings = msg.settings;
          this.cb.onStart(msg.settings);
          break;
        case 'ROSTER':
          msg.players.forEach(p => this.names.set(p.index, p.name));
          this.cb.onRoster(msg.players);
          break;
        case 'STATE':
          this.cb.onState(msg.s, msg.seq);
          break;
        case 'FIRE':
          this.cb.onFire(msg);
          break;
        case 'DESTROY':
          this.cb.onDestroy(msg.id);
          break;
        case 'TAUNT':
          this.cb.onTaunt(msg.text, msg.from);
          break;
        case 'PING':
          this.sendPong(conn, msg.at);
          break;
        case 'PONG':
          this.ping = Math.round(performance.now() - msg.at);
          this.cb.onPing(this.ping);
          break;
        default:
          break;
      }
    });
    conn.on('close', () => {
      if (this.closingByUs.has(conn)) return;
      this.connected = false;
      this.cb.onDisconnect('اتصال به میزبان قطع شد.');
    });
    conn.on('error', () => this.cb.onError('خطا در کانال ارتباطی.'));
  }

  /* ---------------- shared helpers ---------------- */
  private startPing() {
    if (this.pingTimer) return;
    this.pingTimer = window.setInterval(() => {
      if (!this.connected) return;
      if (this.isHost) {
        this.conns.forEach(c => { try { if (c.open) c.send({ t: 'PING', at: performance.now() } satisfies NetMessage); } catch { /* noop */ } });
      } else {
        const c = this.conns.get(0);
        try { if (c?.open) c.send({ t: 'PING', at: performance.now() } satisfies NetMessage); } catch { /* noop */ }
      }
    }, 2000);
  }

  private sendPong(conn: DataConnection, at: number) {
    try { if (conn.open) conn.send({ t: 'PONG', at } satisfies NetMessage); } catch { /* noop */ }
  }

  private sendTo(slot: number, msg: NetMessage) {
    try {
      const c = this.conns.get(slot);
      if (c && c.open) c.send(msg);
    } catch { /* channel dropped */ }
  }

  /** Host → all guests. Guest → host (single connection, slot is ignored). */
  send(msg: NetMessage) {
    this.conns.forEach(c => { try { if (c.open) c.send(msg); } catch { /* noop */ } });
  }

  sendInput(packet: InputPacket) {
    if (this.isHost) return;
    this.sendTo(0, { t: 'INPUT', p: packet });
  }

  requestFire(seq: number, life: number) {
    if (this.isHost) return;
    this.sendTo(0, { t: 'FIRE_REQ', seq, life });
  }

  sendState(seq: number, s: NetState) {
    if (!this.isHost) return;
    this.send({ t: 'STATE', seq, s });
  }

  broadcastRoster() {
    this.send({ t: 'ROSTER', players: this.roster() });
    this.cb.onRoster(this.roster());
  }

  startMatch() {
    this.pendingStart = true;
    if (this.settings) this.send({ t: 'START', settings: this.settings });
    this.broadcastRoster();
  }

  get matchStarted() {
    return this.pendingStart;
  }

  cleanup() {
    if (this.pingTimer) { clearInterval(this.pingTimer); this.pingTimer = 0; }
    this.conns.forEach(c => { this.closingByUs.add(c); try { c.close(); } catch { /* noop */ } });
    this.conns.clear();
    this.claimedSlots.clear();
    this.claimToSlot.clear();
    this.names.clear();
    this.pings.clear();
    if (this.peer) { try { this.peer.destroy(); } catch { /* noop */ } this.peer = null; }
    this.connected = false;
  }

  destroy() {
    this.destroyed = true;
    this.cleanup();
  }
}
