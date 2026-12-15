import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react';
import { emptyLobby, reduce, tick, uid, type Action, type GameState } from './engine';
import { openChannel, type Channel } from './relayChannel';

/* ------------------------------------------------------- core hook */
export function useEngine(init: () => GameState, runTicks: boolean) {
  const ref = useRef<GameState | null>(null);
  if (ref.current === null) ref.current = init();
  const [, force] = useReducer((x: number) => x + 1, 0);

  const commit = useCallback((next: GameState | null | undefined) => {
    if (!next) return false;
    ref.current = next;
    force();
    return true;
  }, []);

  const dispatch = useCallback(
    (a: Action) => {
      if (!ref.current) return;
      commit(reduce(ref.current, a, Date.now()));
    },
    [commit],
  );

  useEffect(() => {
    if (!runTicks) return;
    const id = window.setInterval(() => {
      if (!ref.current) return;
      commit(tick(ref.current, Date.now()));
    }, 110);
    return () => window.clearInterval(id);
  }, [runTicks, commit]);

  return { ref, state: ref.current!, commit, dispatch };
}

/* ------------------------------------------------------------- room */
export type NetMsg =
  | { t: 'hello'; id: string; name: string; hue: number }
  | { t: 'state'; state: GameState }
  | { t: 'action'; action: Action; from: string }
  | { t: 'bye'; id: string }
  | { t: 'ping'; id: string }
  | { t: 'who' };

export const makeCode = () => {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 4 }, () => abc[Math.floor(Math.random() * abc.length)]).join('');
};

export type RoomOpts = {
  mode: 'single' | 'hotseat' | 'room';
  isHost: boolean;
  code: string;
  name: string;
  difficulty: 'easy' | 'normal' | 'hard';
  targetScore: number;
  /** actions applied while the engine is created (seats, bots, start…) */
  boot?: Action[];
};

export function useRoom(opts: RoomOpts) {
  const myId = useMemo(() => (opts.mode === 'room' ? localStorageId() : 'local'), [opts.mode]);
  const isHost = opts.mode !== 'room' ? true : opts.isHost;
  const chanRef = useRef<Channel | null>(null);
  const lastSeen = useRef<Map<string, number>>(new Map());
  const [net, forceNet] = useReducer((x: number) => x + 1, 0);
  const onlineRef = useRef(0);

  const engine = useEngine(
    () => {
      const s = emptyLobby(opts.mode, { difficulty: opts.difficulty, targetScore: opts.targetScore });
      const you = {
        id: opts.mode === 'single' ? 'you' : myId,
        name: opts.name || 'شما',
        isBot: false,
        online: true,
        hand: [] as never[],
        score: 0,
        calledUno: false,
        hue: 195,
      };
      if (opts.mode === 'single') s.players = [you as never];
      else if (opts.mode === 'hotseat') s.players = [];
      else s.players = opts.isHost ? [you as never] : [];
      let cur = s;
      for (const a of opts.boot ?? []) {
        const nx = reduce(cur, a, Date.now());
        if (nx) cur = nx;
      }
      return cur;
    },
    isHost,
  );

  const stateRef = engine.ref;

  const broadcast = useCallback((msg: NetMsg) => {
    try {
      chanRef.current?.postMessage(msg);
    } catch {
      /* channel closed */
    }
  }, []);

  /**
   * Returns TRUE when the action has been handed to the network (remote client
   * forwarding) and must NOT be applied to the local engine. Local games and
   * the room host both apply actions to their own authoritative engine.
   */
  const forwardedToNet = useCallback(
    (a: Action) => {
      if (opts.mode !== 'room') return false;
      if (isHost) return false;
      broadcast({ t: 'action', action: a, from: myId });
      return true;
    },
    [broadcast, isHost, myId, opts.mode],
  );

  /** Local dispatch: host mutates the engine, clients forward to the host. */
  const dispatch = useCallback(
    (a: Action) => {
      if (!forwardedToNet(a)) engine.dispatch(a);
    },
    [forwardedToNet, engine],
  );

  // open channel
  useEffect(() => {
    if (opts.mode !== 'room') return;
    const ch = openChannel('uno3d-room-' + opts.code, isHost);
    if (!ch) return;
    chanRef.current = ch;
    ch.onmessage = (ev: { data: unknown }) => {
      const msg = ev.data as NetMsg;
      if (!msg || typeof msg !== 'object') return;
      if (isHost) {
        const s = stateRef.current;
        if (!s) return;
        switch (msg.t) {
          case 'hello': {
            lastSeen.current.set(msg.id, Date.now());
            onlineRef.current++;
            forceNet();
            if (s.phase === 'lobby') {
              const known = s.players.some((p) => p.id === msg.id);
              if (!known && s.players.length < 6) engine.dispatch({ type: 'join', id: msg.id, name: msg.name, hue: msg.hue });
            }
            window.setTimeout(() => {
              const cur = stateRef.current;
              if (cur) broadcast({ t: 'state', state: cur });
            }, 60);
            break;
          }
          case 'ping': {
            lastSeen.current.set(msg.id, Date.now());
            engine.dispatch({ type: 'ping', id: msg.id });
            break;
          }
          case 'bye': {
            lastSeen.current.delete(msg.id);
            engine.dispatch({ type: 'leave', id: msg.id });
            break;
          }
          case 'action': {
            lastSeen.current.set(msg.from, Date.now());
            const safe: Action = { ...msg.action } as Action;
            if (safe.type === 'callUno' || safe.type === 'draw' || safe.type === 'play') {
              // strip seat escalation: clients act for themselves only
              const seat = s.players.findIndex((p) => p.id === msg.from);
              if (seat < 0) return;
              if (safe.type === 'play' || safe.type === 'draw' || safe.type === 'callUno') {
                (safe as { seat?: number }).seat = seat;
              }
              if (seat !== s.turn && safe.type !== 'callUno') return;
            }
            engine.dispatch(safe);
            break;
          }
        }
      } else if (msg.t === 'state') {
        onlineRef.current = 1;
        engine.commit(msg.state);
      } else if (msg.t === 'bye' && msg.id === 'host') {
        forceNet();
      }
    };
    if (!isHost) {
      broadcast({ t: 'hello', id: myId, name: opts.name, hue: Math.floor(Math.random() * 360) });
    }
    return () => {
      if (!isHost) broadcast({ t: 'bye', id: myId });
      ch.close();
      chanRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opts.mode, opts.code, isHost]);

  // host: push state on change + heartbeat; prune ghosts
  useEffect(() => {
    if (opts.mode !== 'room' || !isHost) return;
    let posted = 0;
    const push = window.setInterval(() => {
      const s = stateRef.current;
      if (!s) return;
      if (s.version !== posted) {
        posted = s.version;
        broadcast({ t: 'state', state: s });
      }
    }, 140);
    const prune = window.setInterval(() => {
      const s = stateRef.current;
      if (!s) return;
      const now = Date.now();
      for (const p of s.players) {
        if (p.id === myId || p.isBot) continue;
        const seen = lastSeen.current.get(p.id) ?? 0;
        if (seen && now - seen > 22000) {
          lastSeen.current.delete(p.id);
          engine.dispatch({ type: 'leave', id: p.id });
        }
      }
    }, 4000);
    return () => {
      window.clearInterval(push);
      window.clearInterval(prune);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opts.mode, isHost, broadcast]);

  // client: keepalive
  useEffect(() => {
    if (opts.mode !== 'room' || isHost) return;
    const id = window.setInterval(() => broadcast({ t: 'ping', id: myId }), 3000);
    return () => window.clearInterval(id);
  }, [opts.mode, isHost, broadcast, myId]);

  // announce host presence for joiners waiting in lobby
  useEffect(() => {
    if (opts.mode !== 'room' || !isHost) return;
    const id = window.setInterval(() => {
      const s = stateRef.current;
      if (s) broadcast({ t: 'state', state: s });
    }, 2500);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opts.mode, isHost, broadcast]);

  const me = useMemo(() => {
    const s = engine.state;
    if (opts.mode === 'single') return 0;
    if (opts.mode === 'hotseat') return s.turn;
    const i = s.players.findIndex((p) => p.id === myId);
    return i;
  }, [engine.state, opts.mode, myId]);

  const waiting = opts.mode === 'room' && !isHost && !engine.state.players.some((p) => p.id === myId) && engine.state.phase === 'lobby';

  return { ...engine, dispatch, me, isHost, myId, waiting, onlineCount: onlineRef.current, net };
}

function localStorageId() {
  let id = sessionStorage.getItem('uno3d-id');
  if (!id) {
    id = 'p' + uid();
    sessionStorage.setItem('uno3d-id', id);
  }
  return id;
}

export function loadName() {
  return localStorage.getItem('uno3d-name') || '';
}
export function saveName(n: string) {
  localStorage.setItem('uno3d-name', n);
}
