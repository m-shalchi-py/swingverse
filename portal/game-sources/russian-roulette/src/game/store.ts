import { create } from 'zustand';
import { audio } from './audio';
import { fx } from './fx';
import {
  CHAMBERS,
  DEFAULT_NAMES,
  MAX_PLAYERS,
  MIN_PLAYERS,
  PLAYER_COLORS,
  WEAPON_INFO,
  type WeaponType,
} from './constants';

export type Phase = 'menu' | 'choosing' | 'turn' | 'spinning' | 'click' | 'bang' | 'reloading' | 'gameover';
export type Mode = 'classic' | 'random' | 'tactical';
export type CameraMode = 'cinematic' | 'third';
export type ShotEvent = 'spin' | 'click';

export interface PlayerSetup {
  id: number;
  name: string;
  color: string;
}

export interface Player extends PlayerSetup {
  alive: boolean;
  survived: number;
  spinsLeft: number;
  deathRound: number | null;
}

export interface LogEntry {
  id: number;
  text: string;
  kind: 'info' | 'death' | 'safe';
}

const now = () => performance.now() / 1000;
const rand = (n: number) => Math.floor(Math.random() * n);

let timers: number[] = [];
const later = (fn: () => void, ms: number) => {
  timers.push(window.setTimeout(fn, ms));
};
const clearTimers = () => {
  timers.forEach((t) => clearTimeout(t));
  timers = [];
};

function loadChambers(bullets: number) {
  const c: boolean[] = new Array(CHAMBERS).fill(false);
  let placed = 0;
  while (placed < Math.min(bullets, CHAMBERS - 1)) {
    const i = rand(CHAMBERS);
    if (!c[i]) {
      c[i] = true;
      placed++;
    }
  }
  return c;
}

/**
 * Exact Bayesian probability that the next trigger pull fires a bullet,
 * given only what the players have observed since the last reload.
 */
export function deathProbability(bullets: number, events: ShotEvent[]): number {
  const sets: number[] = [];
  for (let m = 0; m < 1 << CHAMBERS; m++) {
    let c = 0;
    for (let b = 0; b < CHAMBERS; b++) if ((m >> b) & 1) c++;
    if (c === bullets) sets.push(m);
  }
  let w = sets.map(() => new Array<number>(CHAMBERS).fill(1));
  for (const e of events) {
    if (e === 'spin') {
      w = w.map((row) => {
        const sum = row.reduce((a, b) => a + b, 0);
        return row.map(() => sum / CHAMBERS);
      });
    } else {
      w = w.map((row, si) => {
        const next = new Array<number>(CHAMBERS).fill(0);
        row.forEach((v, p) => {
          if (!((sets[si] >> p) & 1)) next[(p + 1) % CHAMBERS] += v;
        });
        return next;
      });
    }
  }
  let hit = 0;
  let total = 0;
  w.forEach((row, si) =>
    row.forEach((v, p) => {
      total += v;
      if ((sets[si] >> p) & 1) hit += v;
    }),
  );
  return total > 0 ? hit / total : 1;
}

function nextAlive(players: Player[], from: number) {
  const n = players.length;
  for (let k = 1; k <= n; k++) {
    const i = (from + k) % n;
    if (players[i]?.alive) return i;
  }
  return from;
}

let idCounter = 10;
let logId = 0;

interface GameState {
  phase: Phase;
  phaseStart: number;
  setup: PlayerSetup[];
  players: Player[];
  mode: Mode;
  bullets: number;
  weapon: WeaponType;
  cameraMode: CameraMode;
  chambers: boolean[];
  pointer: number;
  events: ShotEvent[];
  clicksSinceSpin: number;
  probability: number;
  current: number;
  round: number;
  drumSteps: number;
  holding: boolean;
  holdProgress: number;
  turnId: number;
  shotId: number;
  clickId: number;
  spinId: number;
  victim: number | null;
  winner: number | null;
  log: LogEntry[];
  muted: boolean;

  addPlayer: () => void;
  removePlayer: (id: number) => void;
  renamePlayer: (id: number, name: string) => void;
  cycleColor: (id: number) => void;
  setMode: (m: Mode) => void;
  setBullets: (b: number) => void;
  setWeapon: (w: WeaponType) => void;
  setCameraMode: (c: CameraMode) => void;
  toggleMute: () => void;

  startGame: () => void;
  playAgain: () => void;
  toMenu: () => void;
  spin: () => void;
  holdStart: () => void;
  holdEnd: () => void;
  setHoldProgress: (p: number) => void;
  fire: () => void;
}

export const useGame = create<GameState>()((set, get) => {
  const log = (text: string, kind: LogEntry['kind'] = 'info') =>
    set((s) => ({ log: [...s.log.slice(-4), { id: ++logId, text, kind }] }));

  const doSpin = () => {
    const s = get();
    const events: ShotEvent[] = [...s.events, 'spin'];
    set({
      phase: 'spinning',
      phaseStart: now(),
      pointer: rand(CHAMBERS),
      events,
      clicksSinceSpin: 0,
      probability: deathProbability(s.bullets, events),
      drumSteps: s.drumSteps + 12 + rand(CHAMBERS),
      spinId: s.spinId + 1,
      holding: false,
      holdProgress: 0,
    });
    audio.spinStart();
    later(() => {
      if (get().phase === 'spinning') set({ phase: 'turn', phaseStart: now() });
    }, 1900);
  };

  const beginTurn = (i: number) => {
    const s = get();
    set({ current: i, turnId: s.turnId + 1, holding: false, holdProgress: 0, victim: null });
    audio.stinger();
    if (s.mode === 'random') doSpin();
    else set({ phase: 'turn', phaseStart: now() });
  };

  return {
    phase: 'menu',
    phaseStart: now(),
    setup: [
      { id: 1, name: DEFAULT_NAMES[0], color: PLAYER_COLORS[0] },
      { id: 2, name: DEFAULT_NAMES[1], color: PLAYER_COLORS[1] },
      { id: 3, name: DEFAULT_NAMES[2], color: PLAYER_COLORS[2] },
    ],
    players: [],
    mode: 'classic',
    bullets: 1,
    weapon: 'revolver',
    cameraMode: 'cinematic',
    chambers: loadChambers(1),
    pointer: 0,
    events: [],
    clicksSinceSpin: 0,
    probability: 1 / CHAMBERS,
    current: 0,
    round: 0,
    drumSteps: 0,
    holding: false,
    holdProgress: 0,
    turnId: 0,
    shotId: 0,
    clickId: 0,
    spinId: 0,
    victim: null,
    winner: null,
    log: [],
    muted: false,

    /* ---------------- setup ---------------- */
    addPlayer: () => {
      const { setup } = get();
      if (setup.length >= MAX_PLAYERS) return;
      const usedNames = new Set(setup.map((p) => p.name));
      const usedColors = new Set(setup.map((p) => p.color));
      const name = DEFAULT_NAMES.find((n) => !usedNames.has(n)) ?? `بازیکن ${setup.length + 1}`;
      const color = PLAYER_COLORS.find((c) => !usedColors.has(c)) ?? PLAYER_COLORS[0];
      set({ setup: [...setup, { id: ++idCounter, name, color }] });
    },
    removePlayer: (id) => {
      const { setup } = get();
      if (setup.length <= MIN_PLAYERS) return;
      set({ setup: setup.filter((p) => p.id !== id) });
    },
    renamePlayer: (id, name) => set((s) => ({ setup: s.setup.map((p) => (p.id === id ? { ...p, name: name.slice(0, 16) } : p)) })),
    cycleColor: (id) =>
      set((s) => {
        const me = s.setup.find((p) => p.id === id);
        if (!me) return {};
        const used = new Set(s.setup.filter((p) => p.id !== id).map((p) => p.color));
        let idx = PLAYER_COLORS.indexOf(me.color);
        for (let k = 0; k < PLAYER_COLORS.length; k++) {
          idx = (idx + 1) % PLAYER_COLORS.length;
          if (!used.has(PLAYER_COLORS[idx])) break;
        }
        return { setup: s.setup.map((p) => (p.id === id ? { ...p, color: PLAYER_COLORS[idx] } : p)) };
      }),
    setMode: (mode) => set({ mode }),
    setBullets: (b) => set({ bullets: Math.max(1, Math.min(3, b)) }),
    setWeapon: (weapon) => {
      audio.setWeapon(weapon);
      set({ weapon });
    },
    setCameraMode: (cameraMode) => set({ cameraMode }),
    toggleMute: () => {
      const m = !get().muted;
      audio.setMuted(m);
      set({ muted: m });
    },

    /* ---------------- game flow ---------------- */
    startGame: () => {
      audio.init();
      audio.setWeapon(get().weapon);
      audio.startAmbience();
      clearTimers();
      const { setup, mode, bullets } = get();
      const players: Player[] = setup.map((p, i) => ({
        ...p,
        name: p.name.trim() || `بازیکن ${i + 1}`,
        alive: true,
        survived: 0,
        spinsLeft: mode === 'tactical' ? 1 : 0,
        deathRound: null,
      }));
      const first = rand(players.length);
      set({
        players,
        phase: 'choosing',
        phaseStart: now(),
        chambers: loadChambers(bullets),
        pointer: rand(CHAMBERS),
        events: [],
        clicksSinceSpin: 0,
        probability: deathProbability(bullets, []),
        current: first,
        round: 0,
        victim: null,
        winner: null,
        holding: false,
        holdProgress: 0,
        log: [],
      });
      log('🎲 اسلحه می‌چرخه تا نفر اول انتخاب بشه...');
      audio.tableSpin(3.4);
      later(() => beginTurn(first), 4100);
    },

    playAgain: () => get().startGame(),

    toMenu: () => {
      clearTimers();
      set({ phase: 'menu', phaseStart: now(), holding: false, holdProgress: 0, victim: null, winner: null });
    },

    spin: () => {
      const s = get();
      if (s.phase !== 'turn' || s.mode !== 'tactical') return;
      const p = s.players[s.current];
      if (!p || p.spinsLeft <= 0) return;
      set({ players: s.players.map((pl, i) => (i === s.current ? { ...pl, spinsLeft: pl.spinsLeft - 1 } : pl)) });
      log(`🔄 ${p.name} خشاب رو چرخوند`);
      doSpin();
    },

    holdStart: () => {
      if (get().phase === 'turn') set({ holding: true });
    },
    holdEnd: () => {
      if (get().holding) set({ holding: false });
    },
    setHoldProgress: (p) => set({ holdProgress: p }),

    fire: () => {
      const s = get();
      if (s.phase !== 'turn') return;
      const shooter = s.players[s.current];
      if (!shooter) return;
      const round = s.round + 1;
      const loaded = s.chambers[s.pointer];

      if (loaded) {
        const chambers = [...s.chambers];
        chambers[s.pointer] = false;
        const players = s.players.map((p, i) => (i === s.current ? { ...p, alive: false, deathRound: round } : p));
        set({
          phase: 'bang',
          phaseStart: now(),
          chambers,
          players,
          round,
          drumSteps: s.drumSteps + 1,
          victim: s.current,
          shotId: s.shotId + 1,
          holding: false,
          holdProgress: 0,
        });
        fx.bang(WEAPON_INFO[s.weapon].power);
        audio.bang();
        log(`💀 ${shooter.name} حذف شد`, 'death');

        const alive = players.filter((p) => p.alive);
        if (alive.length <= 1) {
          later(() => {
            const w = get().players.findIndex((p) => p.alive);
            set({ phase: 'gameover', phaseStart: now(), winner: w, current: Math.max(0, w) });
            audio.win();
            if (w >= 0) log(`🏆 ${get().players[w].name} برنده شد!`, 'safe');
          }, 3700);
        } else {
          later(() => {
            const st = get();
            const next = nextAlive(st.players, st.current);
            set({
              phase: 'reloading',
              phaseStart: now(),
              current: next,
              chambers: loadChambers(st.bullets),
              pointer: rand(CHAMBERS),
              events: [],
              clicksSinceSpin: 0,
              probability: deathProbability(st.bullets, []),
              drumSteps: st.drumSteps + 18 + rand(CHAMBERS),
              spinId: st.spinId + 1,
            });
            audio.reload(st.bullets);
            log('🔁 اسلحه دوباره پر شد و خشاب چرخید');
            later(() => beginTurn(next), 2700);
          }, 3700);
        }
      } else {
        const events: ShotEvent[] = [...s.events, 'click'];
        const players = s.players.map((p, i) => (i === s.current ? { ...p, survived: p.survived + 1 } : p));
        set({
          phase: 'click',
          phaseStart: now(),
          pointer: (s.pointer + 1) % CHAMBERS,
          events,
          clicksSinceSpin: s.clicksSinceSpin + 1,
          probability: deathProbability(s.bullets, events),
          players,
          round,
          drumSteps: s.drumSteps + 1,
          clickId: s.clickId + 1,
          holding: false,
          holdProgress: 0,
        });
        fx.click();
        audio.dryFire();
        log(`😮‍💨 ${shooter.name} زنده موند`, 'safe');
        later(() => {
          const st = get();
          beginTurn(nextAlive(st.players, st.current));
        }, 2000);
      }
    },
  };
});
