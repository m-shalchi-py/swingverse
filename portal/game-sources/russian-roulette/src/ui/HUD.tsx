import { useEffect, type PointerEvent as ReactPointerEvent } from 'react';
import { useGame } from '../game/store';
import { MODE_INFO, WEAPON_INFO, faNum } from '../game/constants';
import { audio } from '../game/audio';

function probColor(p: number) {
  if (p < 0.2) return '#3ddc84';
  if (p < 0.34) return '#ffd23f';
  if (p < 0.55) return '#ff8a3b';
  return '#ff2b45';
}

function ChamberRing() {
  const clicks = useGame((s) => s.clicksSinceSpin);
  const phase = useGame((s) => s.phase);
  const probability = useGame((s) => s.probability);
  const spinning = phase === 'spinning' || phase === 'reloading' || phase === 'choosing';
  const col = probColor(probability);
  const slots = Array.from({ length: 6 }, (_, j) => {
    const a = (j / 6) * Math.PI * 2 - Math.PI / 2;
    const state = j === 0 ? 'next' : j >= 6 - clicks ? 'empty' : 'unknown';
    return { x: 50 + Math.cos(a) * 30, y: 50 + Math.sin(a) * 30, state };
  });
  return (
    <div className="relative h-[92px] w-[92px] shrink-0">
      <svg viewBox="0 0 100 100" className={`h-full w-full ${spinning ? 'spin-slow' : ''}`}>
        <defs>
          <radialGradient id="drumGrad" cx="40%" cy="35%" r="70%">
            <stop offset="0%" stopColor="#5b6170" />
            <stop offset="100%" stopColor="#15171c" />
          </radialGradient>
        </defs>
        <circle cx="50" cy="50" r="47" fill="url(#drumGrad)" stroke="rgba(255,255,255,0.18)" strokeWidth="1.5" />
        <circle cx="50" cy="50" r="6" fill="#0b0c0f" stroke="rgba(255,255,255,0.25)" />
        {slots.map((s, j) => (
          <g key={j}>
            <circle
              cx={s.x}
              cy={s.y}
              r="11"
              fill={s.state === 'empty' ? '#07080a' : '#0f1013'}
              stroke={spinning ? 'rgba(255,255,255,0.25)' : s.state === 'next' ? col : 'rgba(255,255,255,0.22)'}
              strokeWidth={s.state === 'next' && !spinning ? 2.6 : 1.2}
            />
            {!spinning && s.state === 'empty' && (
              <path
                d={`M${s.x - 4} ${s.y - 4} L${s.x + 4} ${s.y + 4} M${s.x + 4} ${s.y - 4} L${s.x - 4} ${s.y + 4}`}
                stroke="rgba(255,255,255,0.35)"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            )}
            {!spinning && s.state !== 'empty' && (
              <text x={s.x} y={s.y + 4} textAnchor="middle" fontSize="11" fontWeight="900" fill={s.state === 'next' ? col : 'rgba(255,255,255,0.35)'}>
                ?
              </text>
            )}
          </g>
        ))}
      </svg>
      {!spinning && (
        <div
          className="absolute -top-1.5 left-1/2 h-0 w-0 -translate-x-1/2"
          style={{ borderLeft: '6px solid transparent', borderRight: '6px solid transparent', borderTop: `8px solid ${col}` }}
        />
      )}
    </div>
  );
}

function ProbabilityGauge() {
  const probability = useGame((s) => s.probability);
  const phase = useGame((s) => s.phase);
  const col = probColor(probability);
  const unknown = phase === 'spinning' || phase === 'reloading' || phase === 'choosing';
  return (
    <div className="flex min-w-[118px] flex-col items-center">
      <div className="text-[11px] font-bold text-white/50">احتمال مرگ</div>
      <div
        className="text-3xl font-black tabular-nums leading-tight transition-colors"
        style={{ color: unknown ? '#aaa' : col, textShadow: `0 0 18px ${unknown ? 'transparent' : col + '88'}` }}
      >
        {unknown ? '؟' : `${faNum(probability * 100, probability === 1 ? 0 : 1)}٪`}
      </div>
      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{ width: `${unknown ? 0 : Math.max(3, probability * 100)}%`, background: col, boxShadow: `0 0 10px ${col}` }}
        />
      </div>
      {probability >= 0.999 && !unknown && <div className="mt-1 text-[10px] font-black text-red-400 pulse-soft">گلوله قطعاً اینجاست!</div>}
    </div>
  );
}

function HoldButton() {
  const phase = useGame((s) => s.phase);
  const p = useGame((s) => s.holdProgress);
  const holding = useGame((s) => s.holding);
  const enabled = phase === 'turn';
  const C = 2 * Math.PI * 52;
  const start = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (!enabled) return;
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    useGame.getState().holdStart();
  };
  const end = () => useGame.getState().holdEnd();
  return (
    <button
      onPointerDown={start}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
      onContextMenu={(e) => e.preventDefault()}
      disabled={!enabled}
      className={`relative h-[118px] w-[118px] shrink-0 touch-none select-none rounded-full transition-transform ${
        enabled ? 'cursor-pointer danger-glow' : 'cursor-not-allowed opacity-40'
      } ${holding ? 'scale-95' : 'hover:scale-[1.03]'}`}
      style={{
        background: 'radial-gradient(circle at 50% 35%, #3a0a12 0%, #1a0306 60%, #0a0102 100%)',
        border: '1px solid rgba(255,80,100,0.35)',
      }}
    >
      <svg viewBox="0 0 120 120" className="absolute inset-0 h-full w-full -rotate-90">
        <circle cx="60" cy="60" r="52" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="7" />
        <circle
          cx="60"
          cy="60"
          r="52"
          fill="none"
          stroke="#ff2340"
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={C}
          strokeDashoffset={C * (1 - p)}
          className="hold-ring"
          style={{ filter: 'drop-shadow(0 0 8px #ff2340)' }}
        />
      </svg>
      <div className="relative flex flex-col items-center justify-center">
        <span className="text-3xl leading-none">{p > 0.01 ? '😰' : '🔫'}</span>
        <span className="mt-1 text-sm font-black">{p > 0.01 ? `${faNum(Math.round(p * 100))}٪` : 'شلیک'}</span>
        <span className="text-[10px] font-bold text-white/50">{enabled ? 'نگه دار' : '...'}</span>
      </div>
    </button>
  );
}

function SpinButton() {
  const phase = useGame((s) => s.phase);
  const players = useGame((s) => s.players);
  const current = useGame((s) => s.current);
  const holding = useGame((s) => s.holding);
  const me = players[current];
  const left = me?.spinsLeft ?? 0;
  const enabled = phase === 'turn' && left > 0 && !holding;
  return (
    <button
      onClick={() => {
        audio.ui();
        useGame.getState().spin();
      }}
      disabled={!enabled}
      className={`flex h-[74px] w-[104px] shrink-0 flex-col items-center justify-center rounded-2xl border transition ${
        enabled ? 'border-cyan-400/50 bg-cyan-400/10 hover:bg-cyan-400/20' : 'border-white/10 bg-white/[0.03] opacity-40'
      }`}
    >
      <span className="text-2xl leading-none">🔄</span>
      <span className="mt-1 text-xs font-black">چرخاندن (R)</span>
      <span className="text-[10px] text-white/55">{left > 0 ? `${faNum(left)} بار باقی‌مانده` : 'استفاده شده'}</span>
    </button>
  );
}

function PhaseCaption() {
  const phase = useGame((s) => s.phase);
  const bullets = useGame((s) => s.bullets);
  const players = useGame((s) => s.players);
  const current = useGame((s) => s.current);
  const holding = useGame((s) => s.holding);
  const weapon = useGame((s) => s.weapon);
  const info = WEAPON_INFO[weapon];
  const name = players[current]?.name ?? '';
  let text = '';
  if (phase === 'choosing') text = '🎲 اسلحه روی میز می‌چرخه... ببینیم لوله به سمت کی می‌ایسته';
  else if (phase === 'spinning') text = weapon === 'shotgun' ? '🔄 فشنگ‌های لوله دارن قاطی میشن...' : '🔄 خشاب داره می‌چرخه...';
  else if (phase === 'reloading') text = `🔁 ${faNum(bullets)} ${info.noun} تازه داخل ${info.mag} شد · نفر بعدی: ${name}`;
  else if (phase === 'turn' && !holding) text = `${name}، دکمه یا Space رو نگه دار تا ماشه رو بکشی`;
  else if (phase === 'turn' && holding) text = 'ولش کنی، ماشه برمی‌گرده...';
  if (!text) return null;
  return (
    <div key={phase + String(holding)} className="fade-in rounded-full bg-black/50 px-4 py-1.5 text-center text-xs font-bold text-white/75 backdrop-blur sm:text-sm">
      {text}
    </div>
  );
}

export function HUD() {
  const phase = useGame((s) => s.phase);
  const players = useGame((s) => s.players);
  const current = useGame((s) => s.current);
  const round = useGame((s) => s.round);
  const mode = useGame((s) => s.mode);
  const muted = useGame((s) => s.muted);
  const cameraMode = useGame((s) => s.cameraMode);
  const log = useGame((s) => s.log);
  const me = players[current];

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const g = useGame.getState();
      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) g.holdStart();
      } else if (e.code === 'KeyR' && !e.repeat) g.spin();
      else if (e.code === 'KeyC' && !e.repeat) g.setCameraMode(g.cameraMode === 'cinematic' ? 'third' : 'cinematic');
      else if (e.code === 'KeyM' && !e.repeat) g.toggleMute();
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault();
        useGame.getState().holdEnd();
      }
    };
    const blur = () => useGame.getState().holdEnd();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, []);

  const showDeck = phase !== 'choosing';
  const aliveCount = players.filter((p) => p.alive).length;

  return (
    <div className="pointer-events-none absolute inset-0 z-30">
      {/* top bar */}
      <div className="flex items-start justify-between gap-3 p-3 sm:p-4">
        <div className="glass pointer-events-auto flex items-center gap-3 rounded-2xl px-4 py-2">
          <span className="title-neon text-xl font-black">رولت روسی</span>
          <span className="h-5 w-px bg-white/15" />
          <span className="text-sm font-bold text-white/70">شلیک {faNum(round + (phase === 'turn' ? 1 : 0))}</span>
          <span className="hidden rounded-full bg-white/10 px-2 py-0.5 text-xs font-bold text-white/70 sm:inline">
            {MODE_INFO[mode].icon} {MODE_INFO[mode].title}
          </span>
          <span className="hidden text-xs text-white/50 sm:inline">زنده: {faNum(aliveCount)}</span>
        </div>
        <div className="pointer-events-auto flex gap-2">
          <button
            onClick={() => useGame.getState().setCameraMode(cameraMode === 'cinematic' ? 'third' : 'cinematic')}
            className="glass h-11 rounded-full px-3 text-sm font-bold transition hover:scale-105"
            title="تغییر دوربین (C)"
          >
            {cameraMode === 'cinematic' ? '🎬 سینمایی' : '🎥 سوم‌شخص'}
          </button>
          <button onClick={() => useGame.getState().toggleMute()} className="glass h-11 w-11 rounded-full text-lg transition hover:scale-105" title="صدا (M)">
            {muted ? '🔇' : '🔊'}
          </button>
          <button
            onClick={() => {
              if (window.confirm('بازی تموم بشه و برگردیم به منو؟')) useGame.getState().toMenu();
            }}
            className="glass h-11 w-11 rounded-full text-lg transition hover:scale-105"
            title="منو"
          >
            ✕
          </button>
        </div>
      </div>

      {/* players list */}
      <div className="absolute right-3 top-20 flex w-[210px] flex-col gap-1.5 sm:right-4">
        {players.map((p, i) => {
          const active = i === current && p.alive;
          return (
            <div
              key={p.id}
              className="glass flex items-center gap-2 rounded-xl px-3 py-2 transition-all duration-300"
              style={{
                borderColor: active ? p.color : undefined,
                boxShadow: active ? `0 0 22px ${p.color}55, inset 0 0 0 1px ${p.color}` : undefined,
                opacity: p.alive ? 1 : 0.45,
                transform: active ? 'translateX(-6px)' : undefined,
              }}
            >
              <span
                className="h-3 w-3 shrink-0 rounded-full"
                style={{ background: p.alive ? p.color : '#444', boxShadow: p.alive ? `0 0 10px ${p.color}` : 'none' }}
              />
              <span className={`min-w-0 flex-1 truncate text-sm font-extrabold ${p.alive ? '' : 'line-through'}`}>{p.name}</span>
              {p.alive ? (
                <span className="text-[11px] font-bold text-white/50">
                  ✓{faNum(p.survived)}
                  {mode === 'tactical' && <span className={p.spinsLeft > 0 ? 'text-cyan-300' : 'text-white/20'}> 🔄</span>}
                </span>
              ) : (
                <span className="text-sm">💀</span>
              )}
            </div>
          );
        })}
      </div>

      {/* log */}
      <div className="absolute bottom-4 right-4 hidden w-[230px] flex-col gap-1 lg:flex">
        {log.map((l) => (
          <div
            key={l.id}
            className={`fade-in rounded-lg bg-black/45 px-2.5 py-1 text-[11px] font-bold backdrop-blur ${
              l.kind === 'death' ? 'text-red-300' : l.kind === 'safe' ? 'text-emerald-300' : 'text-white/60'
            }`}
          >
            {l.text}
          </div>
        ))}
      </div>

      {/* bottom deck */}
      <div className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-2 p-3 sm:p-5">
        <PhaseCaption />
        {showDeck && me && (
          <div className="glass pointer-events-auto flex max-w-[96vw] flex-wrap items-center justify-center gap-3 rounded-3xl px-4 py-3 sm:flex-nowrap sm:gap-5 sm:px-6 fade-up">
            <div className="hidden flex-col items-center sm:flex">
              <div className="text-[11px] font-bold text-white/50">نوبتِ</div>
              <div className="max-w-[120px] truncate text-xl font-black" style={{ color: me.color, textShadow: `0 0 16px ${me.color}88` }}>
                {me.name}
              </div>
            </div>
            <ChamberRing />
            <ProbabilityGauge />
            <HoldButton />
            {mode === 'tactical' && <SpinButton />}
          </div>
        )}
      </div>
    </div>
  );
}
