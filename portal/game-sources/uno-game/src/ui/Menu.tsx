import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Bot, Copy, Crown, Gamepad2, Loader, Radio, ShieldCheck, Sparkles, Users, Wifi } from 'lucide-react';
import { COLOR_HEX, faNum, type GameState } from '../game/engine';
import { sfx, unlockAudio } from '../game/audio';

export interface StartConfig {
  mode: 'single' | 'hotseat' | 'room';
  isHost: boolean;
  code: string;
  name: string;
  bots: number;
  difficulty: 'easy' | 'normal' | 'hard';
  targetScore: number;
  turnSeconds: number;
  stack: boolean;
  challengeRule: boolean;
}

const FAN = [
  { c: 'red', t: '7' },
  { c: 'yellow', t: '+2' },
  { c: 'wild', t: '4+' },
  { c: 'green', t: '3' },
  { c: 'blue', t: '⊘' },
] as const;

function CardFace({ color, text, active }: { color: string; text: string; active: boolean }) {
  const isWild = color === 'wild';
  return (
    <div
      className="relative h-[168px] w-[112px] overflow-hidden rounded-[14px] shadow-[0_26px_50px_-18px_rgba(0,0,0,.9)]"
      style={{
        background: isWild
          ? 'conic-gradient(from 220deg, #e8332a, #f7bf1b, #12a95a, #1f74d4, #e8332a)'
          : `linear-gradient(155deg, ${color}, ${color} 55%, rgba(0,0,0,.45))`,
        border: '3px solid rgba(253,243,223,.85)',
        transform: active ? 'translateY(-14px) scale(1.06)' : undefined,
        transition: 'transform .35s cubic-bezier(.2,.9,.2,1.2)',
      }}
    >
      <div
        className="absolute left-1/2 top-1/2 h-[92px] w-[150px] -translate-x-1/2 -translate-y-1/2 -rotate-[14deg] rounded-[50%]"
        style={{ background: isWild ? 'rgba(8,11,20,.86)' : 'linear-gradient(180deg,#fffaf0,#efe0c2)' }}
      />
      <div
        className="absolute inset-0 grid place-items-center font-display"
        style={{ transform: 'rotate(-14deg)', fontSize: 58, color: isWild ? '#fdf3df' : '#141a26', textShadow: isWild ? '0 3px 0 rgba(0,0,0,.4)' : '0 2px 0 rgba(255,255,255,.5)' }}
      >
        {text}
      </div>
      <div className="absolute right-1.5 top-1 font-display text-[15px] text-cream/90">{text}</div>
      <div className="pointer-events-none absolute inset-0 shimmer" />
    </div>
  );
}

function HeroFan() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: PointerEvent) => {
      const el = ref.current;
      if (!el) return;
      const rx = (e.clientY / window.innerHeight - 0.5) * -14;
      const ry = (e.clientX / window.innerWidth - 0.5) * 22;
      el.style.setProperty('--rx', `${rx}deg`);
      el.style.setProperty('--ry', `${ry}deg`);
    };
    window.addEventListener('pointermove', h);
    return () => window.removeEventListener('pointermove', h);
  }, []);
  return (
    <div ref={ref} className="relative h-[300px] w-full [perspective:1100px]">
      <div
        className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 items-end justify-center"
        style={{ transform: 'translate(-50%,-50%) rotateX(var(--rx,0deg)) rotateY(var(--ry,0deg))', transformStyle: 'preserve-3d', transition: 'transform .5s ease-out' }}
      >
        {FAN.map((c, i) => {
          const t = i - (FAN.length - 1) / 2;
          return (
            <div
              key={i}
              className="anim-floaty"
              style={{
                transform: `translateX(${t * 74}px) rotate(${t * 9}deg) translateZ(${(2 - Math.abs(t)) * 34}px)`,
                marginRight: -18,
                animationDelay: `${i * 0.45}s`,
                zIndex: 10 - Math.abs(t),
              }}
              onMouseEnter={(e) => e.currentTarget.classList.add('z-30')}
            >
              <CardFace color={c.c === 'wild' ? 'wild' : COLOR_HEX[c.c as keyof typeof COLOR_HEX]} text={c.t} active={false} />
            </div>
          );
        })}
      </div>
      <div className="pointer-events-none absolute inset-x-10 bottom-2 h-24 rounded-[50%] bg-uno-green/20 blur-3xl" />
    </div>
  );
}

const DIFFS = [
  { id: 'easy', label: 'آسان', note: 'ربات‌ها ساده بازی می‌کنند' },
  { id: 'normal', label: 'معمولی', note: 'تعادل بین شانس و استراتژی' },
  { id: 'hard', label: 'سخت', note: 'شمارش کارت و زمان کوتاه' },
] as const;

export function Menu({ onStart, initialName }: { onStart: (c: StartConfig) => void; initialName: string }) {
  const [mode, setMode] = useState<'single' | 'hotseat' | 'room'>('single');
  const [name, setName] = useState(initialName || '');
  const [bots, setBots] = useState(3);
  const [difficulty, setDifficulty] = useState<'easy' | 'normal' | 'hard'>('normal');
  const [target, setTarget] = useState(250);
  const [turnSeconds] = useState(26);
  const [stack, setStack] = useState(true);
  const [challengeRule, setChallengeRule] = useState(true);
  const [roomMode, setRoomMode] = useState<'idle' | 'host' | 'join'>('idle');
  const [joinCode, setJoinCode] = useState('');
  const [code, setCode] = useState('');

  const start = (m: StartConfig['mode'], isHost: boolean, c: string) => {
    unlockAudio();
    sfx.click();
    onStart({
      mode: m,
      isHost,
      code: c,
      name: name.trim() || (m === 'hotseat' ? 'بازیکن' : 'من'),
      bots,
      difficulty,
      targetScore: target,
      turnSeconds,
      stack,
      challengeRule,
    });
  };

  const modes = [
    {
      id: 'single' as const,
      icon: Bot,
      title: 'تک‌نفره علیه بات‌ها',
      note: 'با ۱ تا ۳ ربات با هوش قابل تنظیم بازی کن',
      tag: 'سریع‌ترین شروع',
    },
    {
      id: 'hotseat' as const,
      icon: Users,
      title: 'چندنفره روی این دستگاه',
      note: '۲ تا ۶ نفر پشت یک میز، با پردهٔ تعویض نوبت',
      tag: 'دورهمی',
    },
    {
      id: 'room' as const,
      icon: Wifi,
      title: 'اتاق چندنفره',
      note: 'یک کد اتاق بساز؛ دوستانت از هر دستگاهی با همان کد می‌پیوندند',
      tag: 'آنلاین',
    },
  ];

  return (
    <div className="absolute inset-0 overflow-y-auto no-scrollbar" dir="rtl">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_75%_10%,rgba(18,169,90,.22),transparent_45%),radial-gradient(circle_at_20%_85%,rgba(255,194,31,.16),transparent_50%),radial-gradient(circle_at_50%_50%,rgba(31,116,212,.12),transparent_60%)]" />
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.09]"
        style={{
          backgroundImage:
            'repeating-linear-gradient(115deg, rgba(255,255,255,.6) 0 1px, transparent 1px 26px), repeating-linear-gradient(-115deg, rgba(255,255,255,.35) 0 1px, transparent 1px 34px)',
        }}
      />

      <div className="relative mx-auto grid min-h-full w-full max-w-6xl grid-cols-1 items-center gap-6 px-4 py-8 lg:grid-cols-[1.05fr_.95fr]">
        {/* left / visual */}
        <div className="order-2 lg:order-1">
          <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-white/12 bg-black/40 px-3 py-1 text-[11px] text-white/65">
            <Sparkles className="h-3.5 w-3.5 text-uno-yellow" />
            میز سه‌بعدی · افکت ذرات · نور پویا
          </div>
          <h1 className="font-display text-[clamp(3.4rem,11vw,7.5rem)] leading-[0.82] text-white text-shadow-hard">
            اونو
            <span className="ml-3 align-top font-display text-[clamp(1.4rem,4vw,2.6rem)] text-uno-red">سه‌بعدی</span>
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-white/60">
            {(['red', 'yellow', 'green', 'blue'] as const).map((c) => (
              <span key={c} className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2.5 py-1">
                <span className="h-2 w-2 rounded-full" style={{ background: COLOR_HEX[c] }} />
                {faNum(25)}
              </span>
            ))}
            <span className="rounded-full bg-uno-yellow/15 px-2.5 py-1 font-display text-base text-uno-yellow">۱۰۸ کارت</span>
          </div>
          <HeroFan />
          <div className="mt-2 flex flex-wrap gap-4 text-[12px] text-white/50">
            <span className="flex items-center gap-1.5"><ShieldCheck className="h-4 w-4 text-uno-green" /> قوانین رسمی + پیل و چالش</span>
            <span className="flex items-center gap-1.5"><Crown className="h-4 w-4 text-uno-yellow" /> امتیاز تجمعی و قهرمان میز</span>
            <span className="flex items-center gap-1.5"><Gamepad2 className="h-4 w-4 text-uno-blue" /> کنترل با ماوس، لمس و کیبورد</span>
          </div>
        </div>

        {/* right / setup */}
        <div className="order-1 rounded-[22px] border border-white/10 bg-[#080c17]/85 p-4 shadow-[0_40px_90px_-30px_rgba(0,0,0,.95)] backdrop-blur-xl sm:p-6">
          <label className="block text-[11px] uppercase tracking-[0.25em] text-white/40">نام تو</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={14}
            placeholder="مثلاً: آرش"
            className="mt-1 w-full rounded-[12px] border border-white/12 bg-black/50 px-3 py-2.5 text-lg text-white outline-none transition focus:border-uno-yellow/70 focus:ring-2 focus:ring-uno-yellow/20"
          />

          <div className="mt-5 flex flex-col gap-2">
            {modes.map((m) => {
              const on = mode === m.id;
              return (
                <button
                  key={m.id}
                  onClick={() => {
                    sfx.click();
                    setMode(m.id);
                    if (m.id !== 'room') setRoomMode('idle');
                  }}
                  className={`btn group relative flex items-center gap-3 rounded-[16px] border p-3 text-right transition-colors ${
                    on ? 'border-uno-yellow/60 bg-uno-yellow/12' : 'border-white/10 bg-white/[0.03] hover:border-white/25'
                  }`}
                >
                  <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-[12px] ${on ? 'bg-uno-yellow text-black' : 'bg-white/8 text-white/70'}`}>
                    <m.icon className="h-5 w-5" />
                  </span>
                  <span className="flex-1">
                    <span className="block font-display text-xl leading-tight text-white">{m.title}</span>
                    <span className="block text-[11.5px] leading-snug text-white/55">{m.note}</span>
                  </span>
                  <span className="hidden rounded-full bg-white/8 px-2 py-0.5 text-[10px] text-white/60 sm:block">{m.tag}</span>
                </button>
              );
            })}
          </div>

          {/* difficulty */}
          <div className="mt-5 grid grid-cols-3 gap-2">
            {DIFFS.map((d) => (
              <button
                key={d.id}
                onClick={() => {
                  sfx.tick();
                  setDifficulty(d.id);
                }}
                title={d.note}
                className={`btn rounded-[12px] border px-2 py-2 text-center transition-colors ${
                  difficulty === d.id ? 'border-uno-green bg-uno-green/18 text-white' : 'border-white/10 bg-white/[0.03] text-white/60'
                }`}
              >
                <span className="block font-display text-base">{d.label}</span>
                <span className="block text-[9.5px] text-white/45">{faNum(d.id === 'hard' ? 14 : d.id === 'normal' ? 20 : 26)}s نوبت</span>
              </button>
            ))}
          </div>

          {mode === 'single' && (
            <div className="anim-pop mt-5 rounded-[16px] border border-white/10 bg-black/35 p-3">
              <div className="flex items-center justify-between text-[12px] text-white/70">
                <span className="flex items-center gap-1.5"><Bot className="h-4 w-4 text-uno-blue" /> تعداد بات‌ها</span>
                <span className="font-display text-lg text-white">{faNum(bots + 1)} نفر</span>
              </div>
              <div className="mt-2 flex gap-1.5">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    onClick={() => {
                      sfx.tick();
                      setBots(n);
                    }}
                    className={`btn flex-1 rounded-[10px] py-2 font-display text-lg ${bots === n ? 'bg-uno-blue text-white' : 'bg-white/8 text-white/55'}`}
                  >
                    {faNum(n)}
                  </button>
                ))}
              </div>
              <div className="mt-3 flex flex-wrap gap-2 text-[11.5px]">
                <Toggle on={stack} onClick={() => setStack(!stack)} label="پیل کردن ۲+/۴+" />
                <Toggle on={challengeRule} onClick={() => setChallengeRule(!challengeRule)} label="چالش ویلساز" />
              </div>
              <div className="mt-3 flex items-center gap-2">
                <span className="text-[11px] text-white/50">امتیاز هدف</span>
                {[150, 250, 500].map((t) => (
                  <button key={t} onClick={() => setTarget(t)} className={`btn rounded-full px-2.5 py-1 text-[11px] ${target === t ? 'bg-uno-yellow text-black' : 'bg-white/8 text-white/60'}`}>
                    {faNum(t)}
                  </button>
                ))}
              </div>
            </div>
          )}

          {mode === 'hotseat' && (
            <div className="anim-pop mt-5 rounded-[16px] border border-white/10 bg-black/35 p-3 text-[12px] text-white/65">
              در لابی می‌توانی تا ۶ صندلی (انسان یا بات) اضافه کنی. بین نوبت‌ها یک پردهٔ تعویض بازیکن نمایش داده می‌شود تا کارت‌ها لو نرود.
            </div>
          )}

          {mode === 'room' && (
            <div className="anim-pop mt-5 rounded-[16px] border border-white/10 bg-black/35 p-3">
              {roomMode === 'idle' && (
                <div className="flex flex-col gap-2">
                  <button
                    onClick={() => {
                      sfx.join();
                      setRoomMode('host');
                      setCode(Math.random().toString(36).slice(2, 6).toUpperCase().replace(/[^A-Z0-9]/g, 'X'));
                    }}
                    className="btn flex items-center justify-between rounded-[12px] bg-uno-green px-3 py-2.5 font-bold text-black"
                  >
                    <span className="flex items-center gap-2"><Radio className="h-4 w-4" /> ساختن اتاق جدید</span>
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <div className="flex items-center gap-2">
                    <input
                      value={joinCode}
                      onChange={(e) => setJoinCode(e.target.value.toUpperCase().slice(0, 4))}
                      placeholder="کد اتاق"
                      className="w-full rounded-[12px] border border-white/12 bg-black/50 px-3 py-2 text-center font-display text-2xl tracking-[0.4em] text-uno-yellow outline-none"
                    />
                    <button
                      onClick={() => {
                        if (joinCode.length < 3) return;
                        sfx.join();
                        setRoomMode('join');
                        setCode(joinCode);
                      }}
                      className="btn rounded-[12px] bg-white/10 px-4 py-2 font-bold text-white"
                    >
                      پیوستن
                    </button>
                  </div>
                  <p className="text-[11px] leading-relaxed text-white/45">
                    کد اتاق را به دوستانت بده؛ از هر دستگاه و هر شهری با همین کد وارد می‌شوند.
                  </p>
                </div>
              )}
              {roomMode !== 'idle' && (
                <div className="text-center">
                  <div className="flex items-center justify-center gap-2 text-[12px] text-white/70">
                    {roomMode === 'host' ? <Loader className="h-4 w-4 animate-spin text-uno-green" /> : <Loader className="h-4 w-4 animate-spin text-uno-blue" />}
                    {roomMode === 'host' ? 'اتاق ساخته شد — در انتظار بازیکنان' : `اتصال به اتاق ${code}`}
                  </div>
                  <div className="my-2 font-display text-5xl tracking-[0.3em] text-uno-yellow">{code}</div>
                  <button
                    onClick={() => {
                      navigator.clipboard?.writeText(code).catch(() => {});
                      sfx.click();
                    }}
                    className="btn mx-auto flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-[11px] text-white/70"
                  >
                    <Copy className="h-3.5 w-3.5" /> کپی کد اتاق
                  </button>
                  <button
                    onClick={() => start('room', roomMode === 'host', code)}
                    className="btn mt-3 w-full rounded-full bg-uno-yellow py-3 font-display text-2xl text-black"
                  >
                    ورود به میز
                  </button>
                  <button onClick={() => setRoomMode('idle')} className="mt-2 text-[11px] text-white/40 underline">
                    انصراف
                  </button>
                </div>
              )}
            </div>
          )}

          {mode !== 'room' && (
            <button
              onClick={() => start(mode, true, '')}
              className="btn mt-5 w-full rounded-full bg-gradient-to-l from-uno-red to-[#ff7a1a] py-3.5 font-display text-3xl text-white shadow-[0_18px_40px_-14px_rgba(232,51,42,.8)]"
            >
              {mode === 'single' ? 'شروع بازی' : 'رفتن به لابی میز'}
            </button>
          )}
          <div className="mt-2 text-center text-[10.5px] text-white/35">
            زمان هر نوبت: {faNum(turnSeconds === 26 && difficulty === 'hard' ? 20 : turnSeconds)} ثانیه · keys 1-4 برای انتخاب رنگ
          </div>
        </div>
      </div>
    </div>
  );
}

export function Toggle({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button onClick={onClick} className="btn flex items-center gap-2 rounded-full border border-white/12 bg-white/[0.04] px-2.5 py-1.5">
      <span className={`relative h-4 w-8 rounded-full transition-colors ${on ? 'bg-uno-green' : 'bg-white/20'}`}>
        <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all ${on ? 'left-4' : 'left-0.5'}`} />
      </span>
      <span className={on ? 'text-white/85' : 'text-white/45'}>{label}</span>
    </button>
  );
}

/* ------------------------------------------------------------- lobby */
export function Lobby({
  state,
  me,
  isHost,
  code,
  dispatch,
  onStart,
  onExit,
}: {
  state: GameState;
  me: number;
  isHost: boolean;
  code: string;
  dispatch: (a: Action) => void;
  onStart: () => void;
  onExit: () => void;
}) {
  const full = state.players.length >= 2;
  return (
    <div className="pointer-events-auto absolute inset-0 z-40 grid place-items-center overflow-y-auto bg-[#05070d]/92 p-4 backdrop-blur-md no-scrollbar" dir="rtl">
      <div className="panel anim-pop w-[34rem] max-w-full rounded-[22px] p-5">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[11px] tracking-[0.3em] text-white/40">لابی اتاق</div>
            <div className="font-display text-4xl tracking-[0.2em] text-uno-yellow">{code}</div>
          </div>
          <button onClick={onExit} className="btn grid h-9 w-9 place-items-center rounded-full bg-white/10 text-white/70">
            <ArrowLeft className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex flex-col gap-1.5">
          {state.players.map((p, i) => (
            <div key={p.id} className={`flex items-center gap-2 rounded-[12px] border px-3 py-2 ${i === me ? 'border-uno-yellow/50 bg-uno-yellow/10' : 'border-white/10 bg-white/[0.03]'}`}>
              <span className="grid h-7 w-7 place-items-center rounded-[8px] font-display" style={{ background: `hsl(${p.hue} 60% 42%)` }}>
                {p.name.slice(0, 1)}
              </span>
              <span className="flex-1 truncate text-sm text-white/90">{p.name}</span>
              {p.isBot && <span className="rounded bg-white/10 px-1.5 text-[10px] text-white/60">بات</span>}
              {i === 0 && <span className="rounded bg-uno-green/20 px-1.5 text-[10px] text-uno-green">میزبان</span>}
              {p.online ? <span className="h-2 w-2 rounded-full bg-uno-green shadow-[0_0_8px_#12a95a]" /> : <span className="h-2 w-2 rounded-full bg-white/25" />}
            </div>
          ))}
          {Array.from({ length: Math.max(0, 2 - state.players.length) }).map((_, i) => (
            <div key={i} className="flex items-center gap-2 rounded-[12px] border border-dashed border-white/12 px-3 py-2 text-[12px] text-white/40">
              <Users className="h-4 w-4" /> جای خالی — در انتظار بازیکن…
            </div>
          ))}
        </div>

        {isHost ? (
          <>
            <div className="mt-4 flex flex-wrap gap-2">
              <button onClick={() => dispatch({ type: 'addBot' })} className="btn flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-[12px] text-white/85">
                <Bot className="h-4 w-4 text-uno-blue" /> افزودن بات
              </button>
              <button onClick={() => dispatch({ type: 'removeBot' })} className="btn rounded-full bg-white/10 px-3 py-1.5 text-[12px] text-white/70">
                حذف بات
              </button>
              {state.mode === 'hotseat' && (
                <>
                  <button
                    onClick={() => dispatch({ type: 'addSeat' })}
                    className="btn flex items-center gap-1.5 rounded-full bg-uno-blue/25 px-3 py-1.5 text-[12px] text-white/90"
                  >
                    <Users className="h-4 w-4 text-uno-yellow" /> افزودن بازیکن
                  </button>
                  <button onClick={() => dispatch({ type: 'removeSeat' })} className="btn rounded-full bg-white/10 px-3 py-1.5 text-[12px] text-white/70">
                    حذف صندلی آخر
                  </button>
                </>
              )}
              <Toggle on={state.settings.stack} onClick={() => dispatch({ type: 'toggle', key: 'stack' })} label="پیل ۲+/۴+" />
              <Toggle on={state.settings.challengeRule} onClick={() => dispatch({ type: 'toggle', key: 'challengeRule' })} label="چالش" />
              {(['easy', 'normal', 'hard'] as const).map((d) => (
                <button
                  key={d}
                  onClick={() => dispatch({ type: 'difficulty', value: d })}
                  className={`btn rounded-full px-3 py-1.5 text-[12px] ${state.settings.difficulty === d ? 'bg-uno-green text-black' : 'bg-white/10 text-white/60'}`}
                >
                  {d === 'easy' ? 'آسان' : d === 'normal' ? 'معمولی' : 'سخت'}
                </button>
              ))}
            </div>
            <button
              onClick={onStart}
              disabled={!full}
              className="btn mt-4 w-full rounded-full bg-uno-yellow py-3 font-display text-2xl text-black disabled:opacity-40"
            >
              {full ? 'شروع بازی' : 'حداقل دو بازیکن لازم است'}
            </button>
          </>
        ) : (
          <div className="mt-4 flex items-center justify-center gap-2 rounded-[12px] border border-white/10 bg-black/40 py-3 text-sm text-white/65">
            <Loader className="h-4 w-4 animate-spin text-uno-green" /> منتظر شروع میزبان…
          </div>
        )}
        <div className="mt-3 text-center text-[11px] text-white/35">
          برای دعوت: کد اتاق را برای دوستانت بفرست؛ آن‌ها از هر دستگاه در منو «اتاق چندنفره → پیوستن» را می‌زنند و کد را وارد می‌کنند.
        </div>
      </div>
    </div>
  );
}

import type { Action } from '../game/engine';
