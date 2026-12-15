/**
 * UNO 3D — game engine.
 * A pure, transport-agnostic state machine: the same engine powers single
 * player vs bots, hot-seat play and room multiplayer (host authoritative).
 */

export type UnoColor = 'red' | 'yellow' | 'green' | 'blue';
export type CardValue =
  | '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9'
  | 'skip' | 'reverse' | 'draw2' | 'wild' | 'wild4';

export interface Card {
  id: string;
  color: UnoColor | 'wild';
  value: CardValue;
}

export interface Player {
  id: string;
  name: string;
  isBot: boolean;
  online: boolean;
  hand: Card[];
  score: number;
  calledUno: boolean;
  hue: number;
}

export type EffectKind =
  | 'play' | 'draw' | 'skip' | 'reverse' | 'penalty' | 'uno' | 'color' | 'win' | 'challenge' | 'stack';

export interface Effect {
  id: number;
  kind: EffectKind;
  seat: number;
  text: string;
  color: UnoColor | null;
  amount: number;
  at: number;
}

export interface LogEntry {
  id: number;
  text: string;
  tone: 'info' | 'action' | 'bad' | 'good';
  seat: number;
  at: number;
}

export interface Pending {
  kind: 'draw2' | 'wild4';
  amount: number;
  from: number;
}

export interface GameState {
  phase: 'lobby' | 'playing' | 'roundOver' | 'matchOver';
  mode: 'single' | 'hotseat' | 'room';
  players: Player[];
  stream: Card[];
  discard: Card[];
  current: UnoColor;
  top: Card | null;
  turn: number;
  direction: 1 | -1;
  pending: Pending | null;
  skipNext: number;
  mustPass: boolean;
  challenge: { by: number; target: number; color: UnoColor; expiresAt: number } | null;
  colorRequest: { seat: number; cardId: string } | null;
  unoDue: { seat: number; expiresAt: number } | null;
  handoff: boolean;
  roundNo: number;
  starter: number;
  turnDeadline: number;
  botThinkUntil: number;
  log: LogEntry[];
  effects: Effect[];
  lastPlay: { seat: number; card: Card; at: number } | null;
  lastDraw: { seat: number; amount: number; at: number } | null;
  winner: number | null;
  matchWinner: number | null;
  seq: number;
  rng: number;
  version: number;
  updatedAt: number;
  settings: {
    stack: boolean;
    challengeRule: boolean;
    turnSeconds: number;
    targetScore: number;
    difficulty: 'easy' | 'normal' | 'hard';
  };
}

export type Action =
  | { type: 'start' }
  | { type: 'play'; cardId: string; color?: UnoColor; seat?: number }
  | { type: 'pickColor'; color: UnoColor }
  | { type: 'draw'; seat?: number }
  | { type: 'pass' }
  | { type: 'challenge'; accept: boolean }
  | { type: 'callUno'; seat?: number }
  | { type: 'nextRound' }
  | { type: 'handoffDone' }
  | { type: 'addBot' }
  | { type: 'addSeat'; name?: string }
  | { type: 'removeSeat'; index?: number }
  | { type: 'removeBot' }
  | { type: 'rename'; name: string }
  | { type: 'toggle'; key: 'stack' | 'challengeRule'; value?: boolean }
  | { type: 'difficulty'; value: 'easy' | 'normal' | 'hard' }
  | { type: 'turnSeconds'; value: number }
  | { type: 'targetScore'; value: number }
  | { type: 'quit' }
  | { type: 'join'; id: string; name: string; hue: number }
  | { type: 'leave'; id: string }
  | { type: 'ping'; id: string };

export const COLORS: UnoColor[] = ['red', 'yellow', 'green', 'blue'];

export const COLOR_HEX: Record<UnoColor, string> = {
  red: '#e8332a',
  yellow: '#f7bf1b',
  green: '#12a95a',
  blue: '#1f74d4',
};

export const COLOR_FA: Record<UnoColor, string> = {
  red: 'قرمز',
  yellow: 'زرد',
  green: 'سبز',
  blue: 'آبی',
};

export const FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
export const faNum = (n: number | string) =>
  String(n).split('').map((c) => (/\d/.test(c) ? FA_DIGITS[+c] : c)).join('');

export const isWild = (c: Card) => c.color === 'wild';
export const isAction = (c: Card) => c.value === 'skip' || c.value === 'reverse' || c.value === 'draw2';

export function cardLabel(c: Card): string {
  if (c.value === 'wild') return 'ویلساز';
  if (c.value === 'wild4') return '۴+ ویلساز';
  if (c.value === 'skip') return 'رد کردن ⊘';
  if (c.value === 'reverse') return 'برگشت ⇄';
  if (c.value === 'draw2') return '۲+ کارت';
  return faNum(Number(c.value));
}

export function cardPoints(c: Card): number {
  if (isWild(c)) return 50;
  if (isAction(c)) return 20;
  return Math.max(Number(c.value), 1);
}

/* ------------------------------------------------------------------ RNG */
function rnd(s: GameState) {
  s.rng = (s.rng + 0x6d2b79f5) | 0;
  let t = s.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function shuffle<T>(arr: T[], s: GameState): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rnd(s) * (i + 1));
    const t = arr[i];
    arr[i] = arr[j];
    arr[j] = t;
  }
  return arr;
}

export function buildDeck(s: GameState): Card[] {
  const out: Card[] = [];
  let n = 0;
  for (const color of COLORS) {
    out.push({ id: 'c' + n++, color, value: '0' });
    for (let v = 1; v <= 9; v++) {
      out.push({ id: 'c' + n++, color, value: String(v) as CardValue });
      out.push({ id: 'c' + n++, color, value: String(v) as CardValue });
    }
    for (const a of ['skip', 'reverse', 'draw2'] as CardValue[]) {
      out.push({ id: 'c' + n++, color, value: a });
      out.push({ id: 'c' + n++, color, value: a });
    }
  }
  for (let i = 0; i < 4; i++) {
    out.push({ id: 'c' + n++, color: 'wild', value: 'wild' });
    out.push({ id: 'c' + n++, color: 'wild', value: 'wild4' });
  }
  return shuffle(out, s);
}

/* ------------------------------------------------------------- creation */
export const uid = () => Math.random().toString(36).slice(2, 9);

export function makePlayer(name: string, isBot: boolean, hue = Math.floor(Math.random() * 360)): Player {
  return { id: uid(), name, isBot, online: true, hand: [], score: 0, calledUno: false, hue };
}

export function emptyLobby(mode: GameState['mode'], settings?: Partial<GameState['settings']>): GameState {
  return {
    phase: 'lobby',
    mode,
    players: [],
    stream: [],
    discard: [],
    current: 'yellow',
    top: null,
    turn: 0,
    direction: 1,
    pending: null,
    skipNext: 0,
    mustPass: false,
    challenge: null,
    colorRequest: null,
    unoDue: null,
    handoff: false,
    roundNo: 0,
    starter: 0,
    turnDeadline: 0,
    botThinkUntil: 0,
    log: [],
    effects: [],
    lastPlay: null,
    lastDraw: null,
    winner: null,
    matchWinner: null,
    seq: 1,
    rng: (Math.random() * 1e9) | 0,
    version: 0,
    updatedAt: Date.now(),
    settings: { stack: true, challengeRule: true, turnSeconds: 26, targetScore: 250, difficulty: 'normal', ...settings },
  };
}

function log(s: GameState, text: string, tone: LogEntry['tone'], seat = -1) {
  s.log.unshift({ id: s.seq++, text, tone, seat, at: Date.now() });
  if (s.log.length > 40) s.log.length = 40;
}

function fx(s: GameState, kind: EffectKind, seat: number, text: string, color: UnoColor | null, amount = 0) {
  s.effects.push({ id: s.seq++, kind, seat, text, color, amount, at: Date.now() });
  if (s.effects.length > 18) s.effects.shift();
}

export const nameOf = (s: GameState, seat: number) => s.players[seat]?.name ?? '—';

/* ------------------------------------------------------------ rules api */
export function matches(s: GameState, c: Card): boolean {
  const top = s.top;
  if (!top) return true;
  if (isWild(c)) return true;
  if (c.color === s.current) return true;
  return c.value === top.value;
}

function pendingStackCards(s: GameState, seat: number): Card[] {
  const p = s.players[seat];
  if (!s.pending || !s.settings.stack || !p) return [];
  if (s.pending.kind === 'draw2') return p.hand.filter((c) => c.value === 'draw2');
  return p.hand.filter((c) => c.value === 'wild4');
}

export function legalCards(s: GameState, seat = s.turn): Card[] {
  const p = s.players[seat];
  if (!p || !s.top) return [];
  if (s.pending && s.pending.amount > 0) return pendingStackCards(s, seat);
  return p.hand.filter((c) => matches(s, c));
}

export function canAnswerChallenge(s: GameState, seat: number): boolean {
  if (!s.challenge || s.challenge.target !== seat) return false;
  const p = s.players[seat];
  if (!p) return false;
  const col = s.challenge.color;
  return !p.hand.some((c) => isWild(c) || c.color === col);
}

/* ------------------------------------------------------------ draw/deal */
function drawInto(s: GameState, p: Player) {
  if (!s.stream.length) {
    if (s.discard.length <= 1) return;
    const keep = s.discard[s.discard.length - 1];
    s.stream = shuffle(s.discard.slice(0, -1), s);
    s.discard = [keep];
  }
  const c = s.stream.pop();
  if (c) p.hand.push(c);
}

function reshuffleIfNeeded(s: GameState) {
  if (s.stream.length < 5 && s.discard.length > 3) {
    const keep = s.discard[s.discard.length - 1];
    s.stream = shuffle(s.discard.slice(0, -1), s);
    s.discard = [keep];
    s.top = keep;
    log(s, 'دفتر کارت‌ها دوباره زده شد', 'info');
  }
}

function nextSeat(s: GameState, from: number, steps = 1) {
  const n = s.players.length;
  if (n <= 1) return from;
  let i = from;
  for (let k = 0; k < steps; k++) i = (i + s.direction + n) % n;
  return i;
}

function beginTurn(s: GameState, now: number) {
  const steps = 1 + (s.skipNext || 0);
  s.skipNext = 0;
  s.turn = nextSeat(s, s.turn, steps);
  s.mustPass = false;
  s.handoff = s.mode === 'hotseat';
  s.turnDeadline = now + s.settings.turnSeconds * 1000;
  const cur = s.players[s.turn];
  const d = s.settings.difficulty;
  s.botThinkUntil = cur?.isBot ? now + (d === 'easy' ? 1000 : d === 'hard' ? 480 : 720) + rnd(s) * 700 : 0;
  if (cur && cur.hand.length !== 1) cur.calledUno = false;
}

/* ------------------------------------------------------------- reducer */
export function reduce(state: GameState, action: Action, now = Date.now()): GameState | null {
  const s: GameState = structuredClone(state);
  s.version++;
  s.updatedAt = now;
  let changed = true;

  switch (action.type) {
    case 'join': {
      const i = s.players.findIndex((p) => p.id === action.id);
      if (i >= 0) {
        s.players[i].online = true;
        if (action.name) s.players[i].name = action.name;
      } else if (s.players.length < 6) {
        s.players.push({ ...makePlayer(action.name, false, action.hue), id: action.id });
        log(s, `${action.name} به میز پیوست`, 'good');
      } else {
        return null;
      }
      break;
    }
    case 'leave': {
      const i = s.players.findIndex((p) => p.id === action.id);
      if (i < 0) return null;
      if (s.phase === 'lobby') {
        log(s, `${s.players[i].name} اتاق را ترک کرد`, 'info');
        s.players.splice(i, 1);
        s.turn = Math.min(s.turn, Math.max(0, s.players.length - 1));
      } else {
        s.players[i].isBot = true;
        s.players[i].online = false;
        s.players[i].name = s.players[i].name.replace(/ 🤖$/, '') + ' 🤖';
        log(s, `${s.players[i].name} قطع کرد — بات کنترل را گرفت`, 'bad');
      }
      break;
    }
    case 'ping': {
      const p = s.players.find((x) => x.id === action.id);
      if (p && !p.online) {
        p.online = true;
        changed = true;
      } else changed = false;
      break;
    }
    case 'addBot': {
      if (s.players.length >= 6) break;
      const names = ['اونوبات', 'پیکسل', 'سایبر', 'دک‌مستر', 'قره‌قیر', 'رَبِت'];
      const used = new Set(s.players.map((p) => p.name));
      const name = names.find((n) => !used.has(n)) ?? `بات ${faNum(s.players.length + 1)}`;
      s.players.push(makePlayer(name, true));
      log(s, `${name} پشت میز نشست`, 'info');
      break;
    }
    case 'addSeat': {
      if (s.players.length >= 6 || s.phase !== 'lobby') break;
      const name = (action.name ?? '').trim() || `بازیکن ${faNum(s.players.length + 1)}`;
      s.players.push(makePlayer(name, false, Math.floor(Math.random() * 360)));
      log(s, `${name} پشت میز نشست`, 'info');
      break;
    }
    case 'removeSeat': {
      const i = action.index ?? s.players.length - 1;
      if (s.phase !== 'lobby' || i < 1 || i >= s.players.length) break;
      log(s, `${s.players[i].name} از میز رفت`, 'info');
      s.players.splice(i, 1);
      s.turn = Math.min(s.turn, Math.max(0, s.players.length - 1));
      break;
    }
    case 'removeBot': {
      for (let i = s.players.length - 1; i >= 0; i--) {
        if (s.players[i].isBot) {
          log(s, `${s.players[i].name} میز را ترک کرد`, 'info');
          s.players.splice(i, 1);
          s.turn = Math.min(s.turn, Math.max(0, s.players.length - 1));
          break;
        }
      }
      break;
    }
    case 'rename': {
      const p = s.players[0];
      if (p) p.name = action.name.slice(0, 14) || p.name;
      break;
    }
    case 'toggle': {
      s.settings[action.key] = action.value ?? !s.settings[action.key];
      break;
    }
    case 'difficulty': {
      s.settings.difficulty = action.value;
      break;
    }
    case 'turnSeconds': {
      s.settings.turnSeconds = Math.max(12, Math.min(90, action.value));
      break;
    }
    case 'targetScore': {
      s.settings.targetScore = Math.max(100, Math.min(1000, action.value));
      break;
    }
    case 'start': {
      if (s.players.length < 2) {
        log(s, 'برای شروع حداقل دو بازیکن لازم است', 'bad');
        break;
      }
      s.phase = 'playing';
      s.roundNo = 1;
      s.winner = null;
      s.matchWinner = null;
      for (const p of s.players) p.score = 0;
      s.direction = 1;
      s.starter = Math.floor(rnd(s) * s.players.length);
      startRound(s, now);
      break;
    }
    case 'nextRound': {
      if (s.phase !== 'roundOver') break;
      s.phase = 'playing';
      s.roundNo++;
      s.starter = nextSeat(s, s.starter, 1);
      s.direction = 1;
      startRound(s, now);
      break;
    }
    case 'handoffDone': {
      if (!s.handoff) return null;
      s.handoff = false;
      s.turnDeadline = now + s.settings.turnSeconds * 1000;
      const cur = s.players[s.turn];
      if (cur?.isBot) s.botThinkUntil = now + 650;
      break;
    }
    case 'quit': {
      s.phase = 'lobby';
      s.players = s.players.filter((p) => !p.isBot);
      s.stream = [];
      s.discard = [];
      s.top = null;
      s.pending = null;
      s.challenge = null;
      s.colorRequest = null;
      s.unoDue = null;
      s.winner = null;
      s.effects = [];
      s.lastPlay = null;
      for (const p of s.players) {
        p.hand = [];
        p.score = 0;
        p.calledUno = false;
      }
      log(s, 'به لابی برگشتی', 'info');
      break;
    }
    case 'callUno': {
      const seat = action.seat ?? s.turn;
      const p = s.players[seat];
      if (!p || p.hand.length !== 1 || p.calledUno) return null;
      p.calledUno = true;
      s.unoDue = null;
      fx(s, 'uno', seat, 'UNO!', null, 0);
      log(s, `${p.name} فریاد زد ONO!`, 'good', seat);
      break;
    }
    case 'pickColor': {
      const req = s.colorRequest;
      if (!req) return null;
      s.colorRequest = null;
      if (!playCard(s, req.seat, req.cardId, action.color, now)) return null;
      break;
    }
    case 'play': {
      if (s.phase !== 'playing') break;
      const seat = action.seat ?? s.turn;
      if (seat !== s.turn) return null;
      if (s.colorRequest) return null;
      const card = s.players[seat]?.hand.find((c) => c.id === action.cardId);
      if (card && isWild(card) && !action.color) {
        s.colorRequest = { seat, cardId: card.id };
        break;
      }
      if (!playCard(s, seat, action.cardId, action.color, now)) return null;
      break;
    }
    case 'draw': {
      if (s.phase !== 'playing') break;
      if ((action.seat ?? s.turn) !== s.turn) return null;
      doDraw(s, s.turn, now);
      break;
    }
    case 'pass': {
      if (s.phase !== 'playing' || !s.mustPass) return null;
      log(s, `${nameOf(s, s.turn)} نوبت را رد کرد`, 'action', s.turn);
      s.mustPass = false;
      beginTurn(s, now);
      break;
    }
    case 'challenge': {
      const ch = s.challenge;
      if (!ch) return null;
      s.challenge = null;
      const bluffer = s.players[ch.by];
      const victim = s.players[ch.target];
      if (action.accept) {
        const lied = bluffer.hand.some((c) => !isWild(c) && c.color === ch.color);
        if (lied) {
          for (let i = 0; i < 4; i++) drawInto(s, bluffer);
          s.pending = null;
          fx(s, 'challenge', ch.by, 'چالش موفق', null, 4);
          log(s, `چالش جواب داد! ${bluffer.name} ۴ کارت جریمه کشید`, 'good', ch.target);
          s.turn = ch.target;
          s.turnDeadline = now + s.settings.turnSeconds * 1000;
          s.botThinkUntil = victim?.isBot ? now + 700 : 0;
        } else {
          for (let i = 0; i < 6; i++) drawInto(s, victim);
          s.pending = null;
          fx(s, 'challenge', ch.target, 'چالش شکست خورد', null, 6);
          log(s, `چالش بی‌نتیجه — ${victim.name} ۶ کارت کشید`, 'bad', ch.target);
          beginTurn(s, now);
        }
      } else {
        applyPendingAndAdvance(s, now);
      }
      reshuffleIfNeeded(s);
      break;
    }
    default:
      changed = false;
  }
  return changed ? s : null;
}

function startRound(s: GameState, now: number) {
  s.stream = buildDeck(s);
  s.discard = [];
  s.top = null;
  s.pending = null;
  s.skipNext = 0;
  s.mustPass = false;
  s.challenge = null;
  s.colorRequest = null;
  s.unoDue = null;
  s.lastPlay = null;
  s.lastDraw = null;
  s.winner = null;
  s.effects = [];
  s.handoff = false;
  for (const p of s.players) {
    p.hand = [];
    p.calledUno = false;
  }
  for (let i = 0; i < 7; i++) for (const p of s.players) drawInto(s, p);
  let first = s.stream.pop()!;
  let guard = 0;
  while ((isWild(first) || first.value === 'wild4') && guard++ < 30) {
    s.stream.unshift(first);
    first = s.stream.pop()!;
  }
  s.discard = [first];
  s.top = first;
  s.current = first.color as UnoColor;
  s.turn = s.starter;
  s.turnDeadline = now + s.settings.turnSeconds * 1000;
  log(s, `دست ${faNum(s.roundNo)} — شروع با ${COLOR_FA[s.current]}، نوبت ${nameOf(s, s.turn)}`, 'good', s.turn);
  // first card effects, applied to the opening player
  if (first.value === 'draw2') {
    s.pending = { kind: 'draw2', amount: 2, from: s.starter };
    log(s, `کارت اول ‎+۲ — ${nameOf(s, s.turn)} دو کارت می‌کشد`, 'bad', s.turn);
  } else if (first.value === 'skip' || (first.value === 'reverse' && s.players.length === 2)) {
    s.skipNext = 1;
    log(s, `کارت اول ${first.value === 'skip' ? '⊘' : '⇄'} — بازیکن اول رد شد`, 'action', s.turn);
  } else if (first.value === 'reverse') {
    s.direction = -1;
  }
  if (s.skipNext) beginTurn(s, now);
  const cur = s.players[s.turn];
  s.botThinkUntil = cur?.isBot ? now + 1100 : 0;
  // hot-seat: always start behind the privacy gate so the right person sits down
  if (s.mode === 'hotseat' && !cur?.isBot) s.handoff = true;
}

function applyPendingAndAdvance(s: GameState, now: number) {
  const victim = s.players[s.turn];
  if (s.pending && victim) {
    const amt = s.pending.amount;
    for (let i = 0; i < amt; i++) drawInto(s, victim);
    s.lastDraw = { seat: s.turn, amount: amt, at: now };
    fx(s, 'draw', s.turn, `${faNum(amt)} کارت جریمه`, null, amt);
    log(s, `${victim.name} ${faNum(amt)} کارت جریمه کشید — نوبتش هم رفت`, 'bad', s.turn);
    s.pending = null;
  }
  beginTurn(s, now);
  reshuffleIfNeeded(s);
  void now;
}

function doDraw(s: GameState, seat: number, now: number) {
  const p = s.players[seat];
  if (!p) return;
  if (s.pending && s.pending.amount > 0) {
    applyPendingAndAdvance(s, now);
    return;
  }
  drawInto(s, p);
  const drawn = p.hand[p.hand.length - 1];
  s.lastDraw = { seat, amount: 1, at: now };
  fx(s, 'draw', seat, 'یک کارت', null, 1);
  log(s, `${p.name} یک کارت کشید`, 'action', seat);
  if (drawn && matches(s, drawn)) {
    s.mustPass = true;
    s.turnDeadline = now + Math.min(14, s.settings.turnSeconds) * 1000;
    if (p.isBot) s.botThinkUntil = now + 620;
  } else {
    beginTurn(s, now);
  }
  reshuffleIfNeeded(s);
}

function playCard(s: GameState, seat: number, cardId: string, color: UnoColor | undefined, now: number): boolean {
  if (s.challenge || s.phase !== 'playing') return false;
  const p = s.players[seat];
  if (!p) return false;
  const idx = p.hand.findIndex((c) => c.id === cardId);
  if (idx < 0) return false;
  const card = p.hand[idx];

  if (s.pending && s.pending.amount > 0) {
    if (!pendingStackCards(s, seat).some((c) => c.id === cardId)) {
      log(s, 'برای جواب دادن فقط کارت پیل‌کننده مجاز است', 'bad', seat);
      return false;
    }
  } else if (!matches(s, card)) {
    log(s, 'این کارت روی میز قابل بازی نیست', 'bad', seat);
    return false;
  }

  p.hand.splice(idx, 1);
  s.discard.push(card);
  s.top = card;
  s.lastPlay = { seat, card, at: now };
  s.colorRequest = null;
  s.mustPass = false;

  if (isWild(card)) {
    s.current = color ?? pickColorFor(s, seat);
    fx(s, 'color', seat, COLOR_FA[s.current], s.current, 0);
    log(s, `${p.name} رنگ میز را ${COLOR_FA[s.current]} کرد`, 'action', seat);
  } else {
    s.current = card.color as UnoColor;
  }
  fx(s, 'play', seat, cardLabel(card), isWild(card) ? s.current : (card.color as UnoColor), 0);

  const target = nextSeat(s, seat, 1);
  const victim = s.players[target];
  let turnMoved = false;

  if (card.value === 'skip') {
    s.skipNext = 1;
    fx(s, 'skip', target, 'نوبت حریف رد شد', null, 0);
    log(s, `${victim?.name ?? '—'} با ⊘ رد شد`, 'action', seat);
  } else if (card.value === 'reverse') {
    if (s.players.length === 2) {
      s.skipNext = 1;
      fx(s, 'skip', target, 'نوبت حریف رد شد', null, 0);
    } else {
      s.direction = (s.direction * -1) as 1 | -1;
      fx(s, 'reverse', seat, s.direction === 1 ? 'ساعت‌گرد' : 'پادساعت‌گرد', null, 0);
    }
    log(s, `برگشت ⇄ جهت ${s.direction === 1 ? 'ساعت‌گرد' : 'پادساعت‌گرد'}`, 'action', seat);
  } else if (card.value === 'draw2' || card.value === 'wild4') {
    const kind = card.value === 'draw2' ? 'draw2' : 'wild4';
    const canStack =
      s.settings.stack && victim && pendingStackCards(s, target).length > 0 && !s.pending;
    if (canStack) {
      s.pending = { kind, amount: card.value === 'draw2' ? 2 : 4, from: seat };
      log(s, `${victim!.name} با ${card.value === 'draw2' ? '+۲' : 'ویلساز'} می‌تواند پیل کند`, 'action', seat);
      s.turn = target;
      s.mustPass = false;
      s.turnDeadline = now + s.settings.turnSeconds * 1000;
      s.botThinkUntil = victim!.isBot ? now + 700 : 0;
    } else {
      s.pending = {
        kind,
        amount: (s.pending?.amount ?? 0) + (card.value === 'draw2' ? 2 : 4),
        from: seat,
      };
      fx(s, 'penalty', target, card.value === 'draw2' ? '۲+ کارت بکش' : '۴+ کارت بکش', s.current, s.pending.amount);
      s.turn = target;
      s.mustPass = false;
      const eligible = !!victim && !victim.hand.some((c) => isWild(c) || c.color === s.current);
      if (card.value === 'wild4' && s.settings.challengeRule && eligible) {
        s.challenge = { by: seat, target, color: s.current, expiresAt: now + 6500 };
        s.turnDeadline = now + 6500;
        s.botThinkUntil = victim ? (victim.isBot ? now + 1200 : 0) : 0;
        log(s, `${p.name} ویلساز ‎+۴ انداخت${victim && canAnswerChallenge(s, target) ? ' — چالش ممکن است!' : ''}`, 'bad', seat);
      } else {
        applyPendingAndAdvance(s, now);
        turnMoved = true;
      }
      log(s, `${p.name} ${card.value === 'draw2' ? '‎+۲' : '‎+۴'} زد ← ${victim?.name ?? '—'}`, 'bad', seat);
    }
  }

  if (p.hand.length === 1) {
    s.unoDue = { seat, expiresAt: now + 4000 };
    if (!p.calledUno) log(s, `${p.name} فقط یک کارت دارد!`, 'info', seat);
  }

  if (p.hand.length === 0) {
    if (!p.calledUno) {
      for (let i = 0; i < 2; i++) drawInto(s, p);
      s.unoDue = null;
      fx(s, 'penalty', seat, 'ONO نگفتی! ۲+ جریمه', null, 2);
      log(s, `${p.name} کارت آخرش را زد اما ONO نگفت — ۲ کارت جریمه`, 'bad', seat);
      if (!s.challenge && !turnMoved) beginTurn(s, now);
    } else {
      finishRound(s, seat, now);
      return true;
    }
  } else if (!s.challenge && !s.pending && !turnMoved) {
    beginTurn(s, now);
  }

  reshuffleIfNeeded(s);
  return true;
}

function finishRound(s: GameState, seat: number, now: number) {
  const winner = s.players[seat];
  let pts = 0;
  for (const p of s.players) if (p !== winner) for (const c of p.hand) pts += cardPoints(c);
  winner.score += pts;
  s.winner = seat;
  s.phase = 'roundOver';
  s.challenge = null;
  s.pending = null;
  s.colorRequest = null;
  fx(s, 'win', seat, `${winner.name} برنده دست شد`, null, pts);
  log(s, `${winner.name} دست را برد — ${faNum(pts)} امتیاز`, 'good', seat);
  const champ = s.players.reduce((a, b) => (b.score > a.score ? b : a), s.players[0]);
  if (champ && champ.score >= s.settings.targetScore) {
    s.matchWinner = s.players.indexOf(champ);
    s.phase = 'matchOver';
    log(s, `${champ.name} با ${faNum(champ.score)} امتیاز قهرمان میز شد 🏆`, 'good');
  }
  void now;
}

function pickColorFor(s: GameState, seat: number): UnoColor {
  const p = s.players[seat];
  const count: Record<UnoColor, number> = { red: 0, yellow: 0, green: 0, blue: 0 };
  for (const c of p.hand) if (c.color !== 'wild') count[c.color] += 2.2;
  for (const c of s.discard) if (c.color !== 'wild') count[c.color] -= 0.5;
  let best: UnoColor = s.current;
  let bestV = -Infinity;
  for (const col of COLORS) {
    const v = count[col] + rnd(s) * 1.2;
    if (v > bestV) {
      bestV = v;
      best = col;
    }
  }
  return best;
}

/* --------------------------------------------------------------- bot AI */
export function botAction(s: GameState, seat: number): Action | null {
  const p = s.players[seat];
  if (!p) return null;
  const diff = s.settings.difficulty;
  const noise = diff === 'easy' ? 0.75 : diff === 'hard' ? 0.08 : 0.3;

  if (s.challenge && s.challenge.target === seat) {
    const eligible = canAnswerChallenge(s, seat);
    const risk = diff === 'hard' ? 0.8 : diff === 'normal' ? 0.55 : 0.2;
    return { type: 'challenge', accept: eligible && rnd(s) < risk };
  }
  if (s.colorRequest && s.colorRequest.seat === seat) return { type: 'pickColor', color: pickColorFor(s, seat) };
  if (s.handoff) return { type: 'handoffDone' };
  if (s.mustPass) return { type: 'pass' };

  const legal = legalCards(s, seat);
  if (!legal.length) return { type: 'draw' };

  if (s.pending && s.pending.amount > 0) {
    const stackers = pendingStackCards(s, seat);
    if (stackers.length && rnd(s) < (diff === 'easy' ? 0.35 : 0.92)) {
      const c = stackers[0];
      return { type: 'play', cardId: c.id, seat, color: isWild(c) ? pickColorFor(s, seat) : undefined };
    }
    return { type: 'draw', seat };
  }

  const after = s.players[nextSeat(s, seat, 1)];
  const ranked = legal
    .map((c) => {
      let v = 10;
      if (!isWild(c)) v += 10;
      if (c.color === s.current && !isWild(c)) v += 3;
      if (c.value === 'wild4') v -= after && after.hand.length <= 3 ? 8 : 16;
      if (c.value === 'wild') v -= 7;
      if (c.value === 'draw2') v += after && after.hand.length <= 3 ? 9 : 5;
      if (c.value === 'skip') v += after && after.hand.length <= 2 ? 9 : 4;
      if (c.value === 'reverse') v += 3;
      if (/^\d$/.test(c.value)) v += Number(c.value) * 0.7;
      if (!isWild(c)) v += p.hand.filter((x) => x.color === c.color).length * 1.4;
      if (p.hand.length === 2 && !isWild(c)) v += 13;
      if (p.hand.length === 2 && c.value === 'wild4') v += 22;
      return { c, v: v + rnd(s) * noise * 24 };
    })
    .sort((a, b) => b.v - a.v);

  const pick = ranked[0].c;
  return { type: 'play', cardId: pick.id, seat, color: isWild(pick) ? pickColorFor(s, seat) : undefined };
}

/* ----------------------------------------------------------- clock tick */
export function tick(state: GameState, now: number): GameState | null {
  if (state.phase !== 'playing') return null;
  const s = state;

  if (s.challenge && now > s.challenge.expiresAt) {
    return reduce(s, { type: 'challenge', accept: false }, now);
  }
  if (s.unoDue && now > s.unoDue.expiresAt) {
    const c = structuredClone(s);
    c.unoDue = null;
    c.version++;
    return c;
  }
  if (s.handoff) {
    // a bot never needs the privacy gate — release it automatically
    if (s.players[s.turn]?.isBot) return reduce(s, { type: 'handoffDone' }, now);
    return null;
  }

  if (s.colorRequest) {
    if (now > s.turnDeadline) return reduce(s, { type: 'pickColor', color: COLORS[Math.floor(Math.random() * 4)] }, now);
    return null;
  }

  const cur = s.players[s.turn];
  if (!cur) return null;

  if (cur.isBot) {
    if (now < s.botThinkUntil) return null;
    const a = botAction(s, s.turn);
    if (!a) return null;
    const actingSeat = s.turn;
    const next = reduce(s, a, now);
    if (!next) return { ...structuredClone(s), botThinkUntil: now + 800 };
    if (next.players[actingSeat]?.hand.length === 1 && !next.players[actingSeat].calledUno) {
      const chance = next.settings.difficulty === 'easy' ? 0.72 : 0.97;
      if (Math.random() < chance) {
        const shouted = reduce(next, { type: 'callUno', seat: actingSeat }, now);
        if (shouted) return shouted;
      }
    }
    return next;
  }

  if (now > s.turnDeadline) {
    if (s.pending) return reduce(s, { type: 'draw', seat: s.turn }, now);
    if (s.mustPass) return reduce(s, { type: 'pass' }, now);
    const legal = legalCards(s, s.turn);
    if (legal.length) {
      const safe = legal.find((c) => !isWild(c)) ?? legal[0];
      const next = reduce(s, { type: 'play', cardId: safe.id, color: isWild(safe) ? pickColorFor(s, s.turn) : undefined }, now);
      if (next) {
        log(next, `زمان ${cur.name} تمام شد — کارت خودکار بازی شد`, 'bad', s.turn);
        next.version++;
      }
      return next;
    }
    return reduce(s, { type: 'draw', seat: s.turn }, now);
  }
  return null;
}

export function timeLeft(s: GameState, now: number) {
  if (s.phase !== 'playing') return 1;
  return Math.max(0, Math.min(1, (s.turnDeadline - now) / (s.settings.turnSeconds * 1000)));
}

export function seatOfId(s: GameState, id: string) {
  return s.players.findIndex((p) => p.id === id);
}
