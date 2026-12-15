import type { PlayerInfo, PlayerInput, FxEvent, SimCtx } from "./types";
import { getGame, GAME_IDS, isGameId } from "./registry";

export const STEP = 1 / 60;
export const T_WHEEL = 3.4;
export const T_PICK = 14;
export const T_INTRO_MAX = 10;
export const T_INTRO_MIN = 1.4;
export const T_COUNT = 3;
export const T_AFTER = 1.9;
export const T_ROUNDEND = 4.4;

export type Phase = "wheel" | "pick" | "intro" | "countdown" | "play" | "roundEnd" | "matchEnd";
export type PickMode = "wheel" | "manual";

export interface MatchState {
  mid: number;
  players: PlayerInfo[];
  scores: number[];
  winsNeeded: number;
  pool: string[];
  history: string[];
  round: number;
  phase: Phase;
  t: number;
  clock: number;
  gameId: string;
  game: any; // eslint-disable-line @typescript-eslint/no-explicit-any
  ready: boolean[];
  roundWinner: number;
  endT: number;
  champion: number;
  fxId: number;
  _fx: FxEvent[];
  pickMode: PickMode;
  pickIdx: number[];
  pickVote: number[];
  pickHold: number[];
  pickLock: boolean[];
}

function pickGame(m: MatchState): string {
  const pool = m.pool.length ? m.pool : GAME_IDS;
  const recent = m.history.slice(-Math.min(2, pool.length - 1));
  const options = pool.filter((id) => !recent.includes(id));
  const list = options.length ? options : pool;
  return list[Math.floor(Math.random() * list.length)];
}

export function createMatch(
  players: PlayerInfo[],
  winsNeeded: number,
  pool: string[],
  opts?: { pickMode?: PickMode }
): MatchState {
  const validPool = pool.filter(isGameId);
  const pickMode: PickMode = opts?.pickMode === "manual" ? "manual" : "wheel";
  const m: MatchState = {
    mid: Math.floor(Math.random() * 1e9),
    players: players.map((p) => ({ name: p.name, color: p.color })),
    scores: players.map(() => 0),
    winsNeeded,
    pool: validPool.length ? validPool : [...GAME_IDS],
    history: [],
    round: 1,
    phase: pickMode === "manual" ? "pick" : "wheel",
    t: 0,
    clock: 0,
    gameId: "",
    game: null,
    ready: players.map(() => false),
    roundWinner: -1,
    endT: -1,
    champion: -1,
    fxId: 0,
    _fx: [],
    pickMode,
    pickIdx: players.map(() => 0),
    pickVote: players.map(() => -1),
    pickHold: players.map(() => 0),
    pickLock: players.map(() => false),
  };
  if (pickMode === "wheel") m.gameId = pickGame(m);
  return m;
}

function enter(m: MatchState, phase: Phase) {
  m.phase = phase;
  m.t = 0;
}

function beginPick(m: MatchState) {
  const last = m.history[m.history.length - 1];
  const idx = Math.max(0, last ? m.pool.indexOf(last) : 0);
  m.pickIdx = m.players.map(() => (idx >= 0 ? idx : 0));
  m.pickVote = m.players.map(() => -1);
  m.pickHold = m.players.map(() => 0);
  m.pickLock = m.players.map(() => false);
  m.gameId = m.pool[idx] ?? m.pool[0] ?? "";
  m.game = null;
  enter(m, "pick");
}

function resolvePick(m: MatchState): string {
  const n = m.pool.length || 1;
  const votes = new Array(n).fill(0);
  m.players.forEach((_, i) => {
    const v = m.pickVote[i] >= 0 ? m.pickVote[i] : m.pickIdx[i] ?? 0;
    votes[((v % n) + n) % n]++;
  });
  let best = 0;
  let ties: number[] = [0];
  votes.forEach((c, i) => {
    if (c > best) {
      best = c;
      ties = [i];
    } else if (c === best) ties.push(i);
  });
  const avoid = m.history[m.history.length - 1];
  const filtered = ties.filter((i) => m.pool[i] !== avoid);
  const use = (filtered.length ? filtered : ties)[Math.floor(Math.random() * (filtered.length ? filtered.length : ties.length))];
  return m.pool[use] ?? pickGame(m);
}

function startRound(m: MatchState, ctx: SimCtx) {
  m.game = getGame(m.gameId).init(m.players, ctx);
  m.history.push(m.gameId);
  m.ready = m.players.map(() => false);
  m.endT = -1;
  m.roundWinner = -1;
  enter(m, "intro");
}

export function stepMatch(m: MatchState, inputs: PlayerInput[], dt: number) {
  m.t += dt;
  m.clock += dt;
  if (m._fx.length && m.clock - m._fx[0].t > 2) m._fx = m._fx.filter((f) => m.clock - f.t <= 2);
  const ctx: SimCtx = {
    emit: (k, x = 0, y = 0, c = -1, v = 0) => {
      m._fx.push({ id: ++m.fxId, k, x, y, c, v, t: m.clock });
    },
    rand: Math.random,
  };
  switch (m.phase) {
    case "wheel":
      if (m.t >= T_WHEEL) startRound(m, ctx);
      break;
    case "pick": {
      const n = Math.max(1, m.pool.length);
      inputs.forEach((inp, i) => {
        if (!m.pickLock[i]) {
          const dir = (inp.b ? 1 : 0) - (inp.down ? 1 : 0);
          if (dir !== 0) {
            const was = m.pickHold[i];
            m.pickHold[i] += dt;
            const tick = was <= 0 || (was > 0.3 && Math.floor((m.pickHold[i] - 0.3) / 0.16) > Math.floor((was - 0.3) / 0.16));
            if (tick) {
              m.pickIdx[i] = (((m.pickIdx[i] + dir) % n) + n) % n;
              ctx.emit("click", 0, 0, i, m.pickIdx[i]);
            }
          } else m.pickHold[i] = 0;
          if ((inp.tap || inp.bTap) && m.t > 0.25) {
            m.pickVote[i] = m.pickIdx[i];
            m.pickLock[i] = true;
            ctx.emit("ready", 0, 0, i);
          }
        }
      });
      m.gameId = m.pool[m.pickIdx[0]] ?? m.pool[0] ?? m.gameId;
      if ((m.pickLock.every(Boolean) && m.t > 0.8) || m.t >= T_PICK) {
        m.gameId = resolvePick(m);
        startRound(m, ctx);
      }
      break;
    }
    case "intro":
      inputs.forEach((inp, i) => {
        if ((inp.tap || inp.bTap) && m.t > 0.5 && !m.ready[i]) {
          m.ready[i] = true;
          ctx.emit("ready", 0, 0, i);
        }
      });
      if ((m.ready.every(Boolean) && m.t > T_INTRO_MIN) || m.t >= T_INTRO_MAX) enter(m, "countdown");
      break;
    case "countdown": {
      const before = Math.ceil(T_COUNT - (m.t - dt));
      const after = Math.ceil(T_COUNT - m.t);
      if (m.t - dt <= 0 || (after !== before && after > 0)) ctx.emit("tick", 0, 0, -1, Math.max(1, after));
      if (m.t >= T_COUNT) {
        enter(m, "play");
        ctx.emit("go");
      }
      break;
    }
    case "play": {
      const def = getGame(m.gameId);
      def.step(m.game, inputs, dt, ctx);
      if (m.endT < 0) {
        const r = def.result(m.game);
        if (r) {
          m.endT = m.t;
          m.roundWinner = r.winner;
          if (r.winner >= 0 && r.winner < m.scores.length) m.scores[r.winner]++;
          ctx.emit("roundover", 0, 0, r.winner);
        }
      } else if (m.t - m.endT >= T_AFTER) {
        enter(m, "roundEnd");
      }
      break;
    }
    case "roundEnd":
      if (m.t >= T_ROUNDEND) {
        const champ = m.scores.findIndex((s) => s >= m.winsNeeded);
        if (champ >= 0) {
          m.champion = champ;
          enter(m, "matchEnd");
          ctx.emit("champion", 0, 0, champ);
        } else {
          m.round++;
          m.game = null;
          if (m.pickMode === "manual") beginPick(m);
          else {
            m.gameId = pickGame(m);
            enter(m, "wheel");
          }
        }
      }
      break;
    case "matchEnd":
      break;
  }
}

export function snapshotMatch(m: MatchState, full: boolean) {
  const def = m.game ? getGame(m.gameId) : null;
  const game = m.game && def ? (def.snapshot ? def.snapshot(m.game, full) : m.game) : null;
  const fx = m._fx.filter((f) => m.clock - f.t < 1.2);
  return { ...m, game, _fx: fx };
}

export function applyMatchSnapshot(prev: MatchState | null, snap: MatchState): MatchState {
  if (snap.game) {
    const def = getGame(snap.gameId);
    if (def.applySnapshot) {
      const pg = prev && prev.mid === snap.mid && prev.round === snap.round && prev.game ? prev.game : null;
      snap.game = def.applySnapshot(pg, snap.game);
    }
  }
  return snap;
}
