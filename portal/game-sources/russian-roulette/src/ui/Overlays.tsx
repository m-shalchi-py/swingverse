import { useEffect, useMemo, useRef } from 'react';
import { useGame } from '../game/store';
import { fx } from '../game/fx';

function mulberry32(a: number) {
  return () => {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function Splatter({ seed }: { seed: number }) {
  const blobs = useMemo(() => {
    const rnd = mulberry32(seed);
    const spots = [
      { x: -6, y: -8, s: 48 },
      { x: 74, y: -10, s: 40 },
      { x: -8, y: 66, s: 42 },
      { x: 80, y: 70, s: 34 },
      { x: 38, y: -14, s: 26 },
    ];
    return spots.map((sp) => {
      const circles: { cx: number; cy: number; r: number }[] = [{ cx: 100, cy: 100, r: 38 + rnd() * 18 }];
      for (let i = 0; i < 9; i++) {
        const a = rnd() * Math.PI * 2;
        const d = 25 + rnd() * 35;
        circles.push({ cx: 100 + Math.cos(a) * d, cy: 100 + Math.sin(a) * d, r: 10 + rnd() * 16 });
      }
      for (let i = 0; i < 26; i++) {
        const a = rnd() * Math.PI * 2;
        const d = 50 + rnd() * 48;
        circles.push({ cx: 100 + Math.cos(a) * d, cy: 100 + Math.sin(a) * d, r: 1.5 + rnd() * 5 });
      }
      return { ...sp, rot: rnd() * 360, circles };
    });
  }, [seed]);

  return (
    <>
      <svg width="0" height="0" className="absolute">
        <defs>
          <filter id="bloodFilter" x="-20%" y="-20%" width="140%" height="140%">
            <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed={seed % 97} result="n" />
            <feDisplacementMap in="SourceGraphic" in2="n" scale="22" />
          </filter>
        </defs>
      </svg>
      {blobs.map((b, i) => (
        <div
          key={i}
          className="absolute"
          style={{ left: `${b.x}%`, top: `${b.y}%`, width: `${b.s}vmin`, height: `${b.s}vmin`, transform: `rotate(${b.rot}deg)` }}
        >
          <svg viewBox="0 0 200 200" className="splat h-full w-full" style={{ animationDelay: `${0.04 + i * 0.03}s` }}>
            <g filter="url(#bloodFilter)" fill="#5e000d">
              {b.circles.map((c, k) => (
                <circle key={k} cx={c.cx} cy={c.cy} r={c.r} />
              ))}
            </g>
            <g filter="url(#bloodFilter)" fill="#a1001a" opacity="0.55">
              {b.circles.slice(0, 6).map((c, k) => (
                <circle key={k} cx={c.cx - 4} cy={c.cy - 5} r={c.r * 0.55} />
              ))}
            </g>
          </svg>
        </div>
      ))}
    </>
  );
}

function BangOverlay() {
  const shotId = useGame((s) => s.shotId);
  const phase = useGame((s) => s.phase);
  const victim = useGame((s) => s.victim);
  const weapon = useGame((s) => s.weapon);
  const players = useGame((s) => s.players);
  if (phase !== 'bang' || victim === null || !players[victim]) return null;
  const v = players[victim];
  return (
    <div key={shotId} className="pointer-events-none absolute inset-0 z-40 overflow-hidden">
      <div
        className="flash-red absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(255,0,20,0.12) 0%, rgba(140,0,10,0.5) 60%, rgba(40,0,0,0.92) 100%)',
        }}
      />
      <Splatter seed={shotId * 7919 + 13} />
      <div className="flash-white absolute inset-0 bg-white" />
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <div className="screen-shake">
          <div className="bang-text text-center">
            <div
              className="text-[20vmin] font-black leading-none text-white"
              style={{ textShadow: '0 0 30px #ff0030, 0 0 80px #ff0030, 0 8px 0 #5a0010' }}
            >
              {weapon === 'shotgun' ? 'بووم!' : 'بنگ!'}
            </div>
            <div className="mt-4 text-2xl font-black sm:text-4xl" style={{ color: v.color, textShadow: '0 2px 12px rgba(0,0,0,0.9)' }}>
              💀 {v.name} <span className="text-white">حذف شد</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function ClickOverlay() {
  const clickId = useGame((s) => s.clickId);
  const phase = useGame((s) => s.phase);
  const players = useGame((s) => s.players);
  const current = useGame((s) => s.current);
  if (phase !== 'click') return null;
  const p = players[current];
  return (
    <div key={clickId} className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center">
      <div
        className="relief-flash absolute inset-0"
        style={{ background: 'radial-gradient(ellipse at center, rgba(140,255,210,0.14) 0%, rgba(0,0,0,0) 65%)' }}
      />
      <div className="click-text text-center">
        <div className="text-[13vmin] font-black leading-none text-white" style={{ textShadow: '0 0 30px rgba(120,255,200,0.55)' }}>
          کلیک...
        </div>
        <div className="mt-3 text-xl font-black text-emerald-300 sm:text-3xl" style={{ textShadow: '0 2px 12px rgba(0,0,0,0.9)' }}>
          {p?.name} زنده موند 😮‍💨
        </div>
      </div>
    </div>
  );
}

function TurnBanner() {
  const turnId = useGame((s) => s.turnId);
  const phase = useGame((s) => s.phase);
  const players = useGame((s) => s.players);
  const current = useGame((s) => s.current);
  if (turnId === 0 || (phase !== 'turn' && phase !== 'spinning')) return null;
  const p = players[current];
  if (!p) return null;
  return (
    <div key={turnId} className="pointer-events-none absolute inset-x-0 top-[20%] z-30 flex flex-col items-center">
      <div className="turn-banner max-w-[92vw] px-4 text-center">
        <div className="text-sm font-bold tracking-[0.5em] text-white/60">نوبتِ</div>
        <div
          className="break-words text-5xl font-black leading-tight sm:text-8xl"
          style={{ color: p.color, textShadow: `0 0 40px ${p.color}aa, 0 4px 0 rgba(0,0,0,0.6)` }}
        >
          {p.name}
        </div>
      </div>
      <div
        className="banner-line mt-3 h-[2px] w-[40vw] max-w-md"
        style={{ background: `linear-gradient(90deg, transparent, ${p.color}, transparent)` }}
      />
    </div>
  );
}

function TensionOverlay() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      const s = useGame.getState();
      const inTurn = s.phase === 'turn';
      const p = inTurn ? s.holdProgress : 0;
      const base = inTurn ? Math.min(0.3, s.probability * 0.35) : 0;
      const pulse = inTurn ? fx.heartPulse * (0.12 + p * 0.35) : 0;
      if (ref.current) ref.current.style.opacity = String(Math.min(1, base + p * 0.7 + pulse));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div
      ref={ref}
      className="pointer-events-none absolute inset-0 z-20"
      style={{
        opacity: 0,
        background: 'radial-gradient(ellipse at center, rgba(0,0,0,0) 38%, rgba(120,0,15,0.5) 74%, rgba(50,0,6,0.92) 100%)',
      }}
    />
  );
}

function StartFade() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const anim = el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 2200, delay: 250, easing: 'ease-out', fill: 'forwards' });
    anim.onfinish = () => {
      el.style.display = 'none';
    };
    return () => anim.cancel();
  }, []);
  return <div ref={ref} className="pointer-events-none absolute inset-0 z-[60] bg-black" />;
}

export function Overlays() {
  return (
    <>
      <TensionOverlay />
      <TurnBanner />
      <ClickOverlay />
      <BangOverlay />
      <StartFade />
    </>
  );
}
