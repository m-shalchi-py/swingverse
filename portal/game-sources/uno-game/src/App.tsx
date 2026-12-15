import { useEffect, useMemo, useState } from 'react';
import { Menu, Lobby, type StartConfig } from './ui/Menu';
import { Hud, HandoffGate, RoundOver } from './ui/Hud';
import { Scene } from './three/Scene';
import { useRoom } from './game/store';
import { useGameEvents } from './game/events';
import { legalCards, type Card } from './game/engine';
import { setMuted as setAudioMuted, sfx, unlockAudio } from './game/audio';
import { Radio } from 'lucide-react';

export default function App() {
  const [cfg, setCfg] = useState<StartConfig | null>(null);
  const [session, setSession] = useState(0);
  const [muted, setMuted] = useState(false);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#05070d] text-white">
      {cfg ? (
        <Game
          key={session}
          cfg={cfg}
          muted={muted}
          toggleMute={() =>
            setMuted((m) => {
              setAudioMuted(!m);
              return !m;
            })
          }
          onExit={() => setCfg(null)}
        />
      ) : (
        <Menu
          initialName={localStorage.getItem('uno3d-name') || ''}
          onStart={(c) => {
            localStorage.setItem('uno3d-name', c.name);
            unlockAudio();
            setCfg(c);
            setSession((s) => s + 1);
          }}
        />
      )}
    </div>
  );
}

function Game({ cfg, onExit, muted, toggleMute }: { cfg: StartConfig; onExit: () => void; muted: boolean; toggleMute: () => void }) {
  const boot = useMemo<import('./game/engine').Action[]>(() => {
    const list: import('./game/engine').Action[] = [
      { type: 'toggle', key: 'stack', value: cfg.stack },
      { type: 'toggle', key: 'challengeRule', value: cfg.challengeRule },
      { type: 'difficulty', value: cfg.difficulty },
      { type: 'targetScore', value: cfg.targetScore },
      { type: 'turnSeconds', value: cfg.difficulty === 'hard' ? 20 : cfg.difficulty === 'easy' ? 34 : 26 },
    ];
    if (cfg.mode === 'single') {
      for (let i = 0; i < cfg.bots; i++) list.push({ type: 'addBot' });
      list.push({ type: 'start' });
    } else if (cfg.mode === 'hotseat') {
      list.push({ type: 'addSeat', name: cfg.name });
      list.push({ type: 'addSeat', name: 'بازیکن ۲' });
    } else {
      list.push({ type: 'rename', name: cfg.name });
    }
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const g = useRoom({
    mode: cfg.mode,
    isHost: cfg.isHost,
    code: cfg.code,
    name: cfg.name,
    difficulty: cfg.difficulty,
    targetScore: cfg.targetScore,
    boot,
  });
  const { state, dispatch, me } = g;
  const viewSeat = me >= 0 ? me : -1;
  const [hovered, setHovered] = useState<Card | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    setAudioMuted(muted);
  }, [muted]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 180);
    return () => window.clearInterval(id);
  }, []);

  useGameEvents(state, viewSeat);

  const myTurn = state.phase === 'playing' && state.turn === viewSeat && !state.handoff;
  const legal = useMemo(
    () => (viewSeat >= 0 && state.phase === 'playing' && myTurn ? legalCards(state, viewSeat).map((c) => c.id) : []),
    [state.version, viewSeat, myTurn, state.phase],
  );
  const legalSet = useMemo(() => new Set(legal), [legal]);
  const inputLocked = paused || state.phase !== 'playing' || state.handoff || !!state.challenge || !!state.colorRequest;

  // keyboard helpers
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      const k = e.key.toLowerCase();
      if (k === 'd' && myTurn) {
        sfx.click();
        dispatch({ type: 'draw', seat: viewSeat });
      }
      if (k === 'u' && state.players[viewSeat]?.hand.length === 1) dispatch({ type: 'callUno', seat: viewSeat });
      if (k === 'p') setPaused((p) => !p);
      if (k === 'escape') onExit();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myTurn, viewSeat, state.version]);

  const hoverCard = (c: Card | null) => {
    if (c && legalSet.has(c.id)) sfx.hover();
    setHovered(c);
  };

  return (
    <div className="absolute inset-0">
      <Scene
        state={state}
        viewSeat={viewSeat}
        me={me}
        legalIds={legalSet}
        inputLocked={inputLocked}
        onPlay={(c) => {
          if (inputLocked) return;
          sfx.throw(false);
          dispatch({ type: 'play', cardId: c.id, seat: viewSeat });
        }}
        onDraw={() => {
          if (inputLocked) return;
          dispatch({ type: 'draw', seat: viewSeat });
        }}
        onHoverCard={hoverCard}
      />

      <Hud
        state={state}
        me={me}
        viewSeat={viewSeat}
        hovered={hovered}
        dispatch={dispatch}
        onExit={onExit}
        roomCode={cfg.mode === 'room' ? cfg.code : null}
        isHost={g.isHost}
        muted={muted}
        toggleMute={toggleMute}
        now={now}
        paused={paused}
        togglePause={() => setPaused((p) => !p)}
      />

      {state.phase === 'lobby' && (
        <Lobby
          state={state}
          me={me}
          isHost={g.isHost}
          code={cfg.mode === 'room' ? cfg.code : 'میز خانگی'}
          dispatch={dispatch}
          onStart={() => {
            sfx.click();
            dispatch({ type: 'start' });
          }}
          onExit={onExit}
        />
      )}

      {state.handoff && state.phase === 'playing' && <HandoffGate state={state} viewSeat={viewSeat} onReady={() => dispatch({ type: 'handoffDone' })} />}

      {(state.phase === 'roundOver' || state.phase === 'matchOver') && (
        <RoundOver state={state} me={me} dispatch={dispatch} onExit={onExit} />
      )}

      {g.waiting && (
        <div className="pointer-events-auto absolute inset-0 z-50 grid place-items-center bg-black/85 p-4 text-center" dir="rtl">
          <div className="panel anim-pop rounded-[20px] px-8 py-6">
            <Radio className="mx-auto h-7 w-7 animate-pulse text-uno-green" />
            <div className="mt-2 font-display text-3xl">در حال اتصال به اتاق {cfg.code}…</div>
            <p className="mt-1 max-w-sm text-[12.5px] leading-relaxed text-white/60">
              چند ثانیه صبر کن تا به اتاق وصل شوی. اگر وصل نشد، کد را دوباره بررسی کن و مطمئن شو میزبان اتاق را ساخته و صفحهٔ بازی را باز نگه داشته است. اگر میزبان تو هستی، گزینهٔ «ساختن اتاق» را انتخاب کن.
            </p>
            <button onClick={onExit} className="btn mt-4 rounded-full bg-white/10 px-5 py-2 text-sm">
              بازگشت به منو
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
