import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Bot,
  Check,
  Copy,
  LogOut,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Timer,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  COLOR_FA,
  COLOR_HEX,
  cardLabel,
  faNum,
  legalCards,
  timeLeft,
  type Action,
  type Card,
  type GameState,
} from '../game/engine';
import { cameraFx } from '../three/fx';

export interface HudProps {
  state: GameState;
  me: number;
  viewSeat: number;
  hovered: Card | null;
  dispatch: (a: Action) => void;
  onExit: () => void;
  roomCode: string | null;
  isHost: boolean;
  muted: boolean;
  toggleMute: () => void;
  now: number;
  paused: boolean;
  togglePause: () => void;
}

const dot = (c: string) => <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: c, boxShadow: `0 0 10px ${c}` }} />;

function Flash() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      if (ref.current) {
        cameraFx.flash = Math.max(0, cameraFx.flash - 0.045);
        ref.current.style.opacity = String(cameraFx.flash * 0.55);
        ref.current.style.background = `radial-gradient(circle at 50% 45%, ${cameraFx.flashColor}, transparent 65%)`;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <div ref={ref} className="pointer-events-none absolute inset-0 z-40 opacity-0 mix-blend-screen" />;
}

export function ColorStrip({ color, size = 26 }: { color: string; size?: number }) {
  return (
    <span
      className="inline-block shrink-0 rounded-full ring-2 ring-white/25"
      style={{ width: size, height: size, background: color, boxShadow: `0 0 18px ${color}88, inset 0 -4px 8px rgba(0,0,0,.35)` }}
    />
  );
}

export function Hud(props: HudProps) {
  const { state, me, viewSeat, hovered, dispatch, roomCode, isHost, muted, toggleMute, now, paused, togglePause } = props;
  const [showRules, setShowRules] = useState(false);
  const [copied, setCopied] = useState(false);
  const myTurn = state.phase === 'playing' && state.turn === viewSeat && !state.handoff;
  const viewer = state.players[viewSeat];
  const legal = viewer && state.phase === 'playing' ? legalCards(state, viewSeat) : [];
  const left = timeLeft(state, now);
  const needColor = state.colorRequest && state.colorRequest.seat === viewSeat;
  const challengeMine = state.challenge && state.challenge.target === me && me >= 0;
  const canShout = !!viewer && viewer.hand.length === 1 && !viewer.calledUno && state.phase === 'playing';
  const locked = paused || state.phase !== 'playing';

  const act = (a: Action) => {
    if (paused) return;
    dispatch(a);
  };

  return (
    <div className="pointer-events-none absolute inset-0 z-30 select-none" dir="rtl">
      <Flash />
      {myTurn && !locked && (
        <div
          className="pointer-events-none absolute inset-0 border-2 border-uno-yellow/20"
          style={{ animation: 'glowpulse 2.2s ease-in-out infinite', boxShadow: 'inset 0 0 120px -30px rgba(255,194,31,.5)' }}
        />
      )}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-black/75 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-black/80 to-transparent" />

      {/* brand + room */}
      <div className="absolute right-3 top-3 flex items-center gap-2 sm:right-5 sm:top-5">
        <div className="panel flex items-center gap-2.5 rounded-[14px] px-3 py-2">
          <div className="flex gap-[3px]">
            {(['red', 'yellow', 'green', 'blue'] as const).map((c) => (
              <span key={c} className="h-2 w-2 rounded-full" style={{ background: COLOR_HEX[c] }} />
            ))}
          </div>
          <span className="font-display text-xl leading-none text-white">اونو سه‌بعدی</span>
          <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] text-white/60">
            {state.mode === 'single' ? 'تک‌نفره + بات' : state.mode === 'hotseat' ? 'چندنفرهٔ خانگی' : 'اتاق بازی'}
          </span>
          {state.mode === 'room' && (
            <span className={`rounded-md px-1.5 py-0.5 text-[10px] ${isHost ? 'bg-uno-green/20 text-uno-green' : 'bg-uno-blue/20 text-uno-blue'}`}>
              {isHost ? 'میزبان' : 'مهمان'}
            </span>
          )}
        </div>
        {roomCode && (
          <button
            className="btn panel flex items-center gap-2 rounded-[14px] px-3 py-2 text-sm"
            onClick={() => {
              navigator.clipboard?.writeText(roomCode).catch(() => {});
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1400);
            }}
          >
            <Radio className="h-4 w-4 text-uno-green" />
            <span className="tracking-[0.2em] text-uno-yellow">{roomCode}</span>
            <span className="text-[10px] text-white/50">{copied ? 'کپی شد' : 'کپی کد'}</span>
            <Copy className="h-3.5 w-3.5 text-white/40" />
          </button>
        )}
      </div>

      {/* utilities */}
      <div className="pointer-events-auto absolute left-3 top-3 flex items-center gap-1.5 sm:left-5 sm:top-5">
        {[
          { icon: muted ? VolumeX : Volume2, fn: toggleMute, title: muted ? 'صدا روشن' : 'صدا خاموش' },
          { icon: BookOpen, fn: () => setShowRules(true), title: 'قوانین' },
          { icon: paused ? Play : Pause, fn: togglePause, title: paused ? 'ادامه' : 'توقف' },
          { icon: LogOut, fn: props.onExit, title: 'خروج از میز' },
        ].map((b, i) => (
          <button
            key={i}
            title={b.title}
            onClick={b.fn}
            className="btn panel grid h-9 w-9 place-items-center rounded-[12px] text-white/75 hover:text-uno-yellow"
          >
            <b.icon className="h-4 w-4" />
          </button>
        ))}
      </div>

      {/* turn banner */}
      {state.phase === 'playing' && (
        <div className="absolute left-1/2 top-3 -translate-x-1/2 sm:top-5">
          <div className={`panel flex items-center gap-3 rounded-full px-4 py-1.5 ${myTurn ? 'panel-hot' : ''}`}>
            <ColorStrip color={COLOR_HEX[state.current]} size={22} />
            <div className="text-center">
              <div className="font-display text-base leading-none text-white/95">
                {myTurn ? 'نوبت توست — کارت بازی کن' : `نوبت ${viewer?.name ?? '—'}`}
              </div>
              <div className="mt-0.5 text-[10px] text-white/55">
                رنگ میز: {COLOR_FA[state.current]} · جهت: {state.direction === 1 ? 'ساعت‌گرد ↻' : 'پادساعت‌گرد ↺'} · دست {faNum(state.roundNo)}
              </div>
            </div>
            <div className="flex flex-col items-center gap-1">
              <Timer className={`h-3.5 w-3.5 ${left < 0.25 ? 'text-uno-red' : 'text-white/45'}`} />
              <div className="h-1 w-14 overflow-hidden rounded-full bg-white/15">
                <div
                  className="h-full rounded-full transition-[width] duration-200"
                  style={{
                    width: `${left * 100}%`,
                    background: left < 0.25 ? COLOR_HEX.red : left < 0.5 ? COLOR_HEX.yellow : COLOR_HEX.green,
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* log feed */}
      <div className="pointer-events-none absolute bottom-32 right-3 hidden w-[19rem] flex-col gap-1 lg:flex sm:right-5">
        {state.log.slice(0, 6).map((l, i) => (
          <div
            key={l.id}
            className="anim-slide rounded-[10px] border-r-2 bg-black/45 px-2.5 py-1 text-[11.5px] leading-snug backdrop-blur-sm"
            style={{
              opacity: 1 - i * 0.13,
              borderColor: l.tone === 'bad' ? COLOR_HEX.red : l.tone === 'good' ? COLOR_HEX.green : l.tone === 'action' ? COLOR_HEX.yellow : '#3b4a6b',
              color: l.tone === 'bad' ? '#ffc9c4' : l.tone === 'good' ? '#c6f6d5' : 'rgba(255,255,255,.8)',
            }}
          >
            {l.text}
          </div>
        ))}
      </div>

      {/* scoreboard */}
      <div className="pointer-events-auto absolute bottom-32 left-3 hidden w-[15.5rem] rounded-[14px] p-2.5 sm:left-5 lg:block">
        <div className="panel rounded-[12px] p-2.5">
          <div className="mb-2 flex items-center justify-between">
            <span className="flex items-center gap-1.5 font-display text-sm text-white/90">
              <Users className="h-3.5 w-3.5 text-uno-yellow" /> جدول امتیازها
            </span>
            <span className="text-[10px] text-white/45">هدف {faNum(state.settings.targetScore)}</span>
          </div>
          <div className="flex flex-col gap-1">
            {state.players
              .map((p, i) => ({ p, i }))
              .sort((a, b) => b.p.score - a.p.score)
              .map(({ p, i }, rank) => (
                <div
                  key={p.id}
                  className={`flex items-center gap-2 rounded-lg px-2 py-1 text-[12px] transition-colors ${
                    state.turn === i && state.phase === 'playing' ? 'bg-uno-yellow/15 text-white' : 'text-white/70'
                  }`}
                >
                  <span className="w-3 text-[10px] text-white/35">{faNum(rank + 1)}</span>
                  <span className="h-1.5 w-1.5 rounded-full" style={{ background: `hsl(${p.hue} 70% 60%)` }} />
                  <span className="flex-1 truncate">
                    {p.name} {p.isBot && <Bot className="inline h-3 w-3 text-white/40" />}
                  </span>
                  <span className="tabular-nums text-uno-yellow">{faNum(p.score)}</span>
                </div>
              ))}
          </div>
        </div>
      </div>

      {/* my tag */}
      {viewer && (
        <div className="pointer-events-none absolute bottom-4 left-4 flex items-end gap-2 sm:bottom-6 sm:left-6">
          <div className={`panel rounded-[14px] px-3 py-2 ${myTurn ? 'panel-hot' : ''}`}>
            <div className="flex items-center gap-2">
              <div
                className="grid h-9 w-9 place-items-center rounded-[10px] font-display text-lg"
                style={{ background: `hsl(${viewer.hue} 65% 45%)`, boxShadow: `0 0 22px hsl(${viewer.hue} 75% 50% / .55)` }}
              >
                {viewer.name.slice(0, 1)}
              </div>
              <div>
                <div className="font-display text-lg leading-none">{viewer.name}</div>
                <div className="mt-1 text-[11px] text-white/60">
                  {faNum(viewer.hand.length)} کارت · {faNum(viewer.score)} امتیاز
                  {viewer.hand.length === 1 && <span className="mr-1 font-display text-uno-red">UNO!</span>}
                </div>
              </div>
            </div>
          </div>
          {hovered && (
            <div className="panel anim-pop rounded-[12px] px-2.5 py-1.5 text-[11px]">
              <span className="font-display text-sm">{cardLabel(hovered)}</span>
              <span className="mx-1 text-white/30">·</span>
              <span className={legal.some((c) => c.id === hovered.id) ? 'text-uno-green' : 'text-uno-red'}>
                {legal.some((c) => c.id === hovered.id) ? 'قابل بازی' : state.phase !== 'playing' ? '—' : 'غیرقابل بازی'}
              </span>
            </div>
          )}
        </div>
      )}

      {/* actions */}
      <div className="pointer-events-auto absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-2 sm:bottom-6">
        <button
          disabled={locked || !myTurn || state.mustPass}
          onClick={() => act({ type: 'draw', seat: viewSeat })}
          className="btn panel flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-medium text-white/90 disabled:opacity-40"
        >
          <RotateCcw className="h-4 w-4 text-uno-blue" />
          {state.pending && state.turn === viewSeat ? `${faNum(state.pending.amount)} کارت بکش` : 'یک کارت بکش'}
        </button>

        {state.mustPass && myTurn && (
          <button onClick={() => act({ type: 'pass' })} className="btn panel rounded-full px-4 py-2.5 text-sm font-medium text-uno-yellow">
            پاس بده
          </button>
        )}

        <button
          onClick={() => act({ type: 'callUno', seat: viewSeat })}
          disabled={!canShout}
          className={`btn relative rounded-full px-6 py-2.5 font-display text-2xl leading-none transition-transform ${
            canShout ? 'anim-glow bg-uno-red text-white' : 'bg-white/8 text-white/25'
          }`}
          style={{ boxShadow: canShout ? '0 0 34px rgba(232,51,42,.55), inset 0 2px 0 rgba(255,255,255,.3)' : undefined }}
        >
          UNO!
        </button>

        {state.mode === 'hotseat' && viewer?.isBot === false && (
          <div className="panel rounded-full px-3 py-2 text-[11px] text-white/60">
            صندلی {faNum(viewSeat + 1)} از {faNum(state.players.length)}
          </div>
        )}
      </div>

      {/* colour request */}
      {needColor && state.colorRequest && (
        <ColorPicker onPick={(c) => act({ type: 'pickColor', color: c })} />
      )}

      {/* challenge window */}
      {challengeMine && state.challenge && (
        <div className="pointer-events-auto absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          <div className="panel anim-pop w-[22rem] rounded-[18px] p-4 text-center">
            <div className="font-display text-2xl text-uno-yellow">چالش ویلساز ‎+۴ ؟</div>
            <p className="mt-1 text-[12.5px] leading-relaxed text-white/70">
              {state.players[state.challenge.by]?.name} ادعا می‌کند کارت {COLOR_FA[state.challenge.color]} ندارد. اگر دروغ بگوید
              خودش ۴ کارت می‌کشد؛ اگر راست بگوید تو ۶ کارت می‌کشی و نوبتت می‌رود.
            </p>
            <div className="mt-3 flex justify-center gap-2">
              <button
                onClick={() => act({ type: 'challenge', accept: true })}
                className="btn flex items-center gap-1.5 rounded-full bg-uno-green px-4 py-2 text-sm font-bold text-black"
              >
                <Check className="h-4 w-4" /> چالش می‌کنم
              </button>
              <button
                onClick={() => act({ type: 'challenge', accept: false })}
                className="btn flex items-center gap-1.5 rounded-full bg-white/10 px-4 py-2 text-sm text-white/80"
              >
                <X className="h-4 w-4" /> نمی‌خواهم
              </button>
            </div>
          </div>
        </div>
      )}

      {paused && (
        <div className="pointer-events-auto absolute inset-0 grid place-items-center bg-black/70 backdrop-blur-sm">
          <div className="panel anim-pop rounded-[18px] px-8 py-6 text-center">
            <div className="font-display text-4xl text-uno-yellow">میز متوقف شد</div>
            <button onClick={togglePause} className="btn mt-3 rounded-full bg-uno-yellow px-6 py-2 font-bold text-black">
              ادامهٔ بازی
            </button>
          </div>
        </div>
      )}

      {showRules && <Rules onClose={() => setShowRules(false)} />}
    </div>
  );
}

/* ---------------------------------------------------------- colour picker */
function ColorPicker({ onPick }: { onPick: (c: 'red' | 'yellow' | 'green' | 'blue') => void }) {
  const cols = ['red', 'yellow', 'green', 'blue'] as const;
  const [key, setKey] = useState(0);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const i = ['1', '2', '3', '4'].indexOf(e.key);
      if (i >= 0) onPick(cols[i]);
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="pointer-events-auto absolute inset-0 grid place-items-center bg-black/45">
      <div className="anim-pop text-center">
        <div className="mb-3 font-display text-3xl text-white text-shadow-hard">رنگ بعدی را انتخاب کن</div>
        <div className="flex items-center justify-center gap-3">
          {cols.map((c, i) => (
            <button
              key={c}
              onClick={() => {
                onPick(c);
                setKey(key + 1);
              }}
              className="btn group relative grid h-24 w-24 place-items-center rounded-full transition-transform"
              style={{ background: COLOR_HEX[c], boxShadow: `0 18px 40px -12px ${COLOR_HEX[c]}, inset 0 -8px 18px rgba(0,0,0,.35), inset 0 6px 14px rgba(255,255,255,.35)` }}
            >
              <span className="font-display text-2xl text-white/95 text-shadow-hard">{COLOR_FA[c]}</span>
              <span className="absolute -bottom-6 text-[10px] text-white/45">کلید {faNum(i + 1)}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------- handoff */
export function HandoffGate({ state, viewSeat, onReady }: { state: GameState; viewSeat: number; onReady: () => void }) {
  const p = state.players[viewSeat];
  return (
    <div className="pointer-events-auto absolute inset-0 z-50 grid place-items-center bg-[#05070d]/95 backdrop-blur-md" dir="rtl">
      <div className="panel anim-pop w-[24rem] rounded-[20px] p-6 text-center">
        <div className="text-[11px] uppercase tracking-[0.3em] text-white/40">نوبت بعدی</div>
        <div className="mt-1 font-display text-4xl text-uno-yellow">{p?.name}</div>
        <p className="mt-2 text-[13px] leading-relaxed text-white/65">
          دستگاه را به بازیکن بعدی بده. تا وقتی دکمهٔ «شروع نوبت» را نزنی، کارت‌ها نشان داده نمی‌شوند.
        </p>
        <div className="mt-3 flex justify-center gap-1.5">
          {(['red', 'yellow', 'green', 'blue'] as const).map((c) => (
            <span key={c} className="h-2.5 w-8 rounded-full" style={{ background: COLOR_HEX[c] }} />
          ))}
        </div>
        <button onClick={onReady} className="btn mt-5 w-full rounded-full bg-uno-green py-3 font-display text-2xl text-black">
          کارت‌هایم را نشان بده
        </button>
      </div>
    </div>
  );
}

/* --------------------------------------------------------- round over */
export function RoundOver({ state, me, dispatch, onExit }: { state: GameState; me: number; dispatch: (a: Action) => void; onExit: () => void }) {
  const winner = state.winner ?? 0;
  const isMatch = state.phase === 'matchOver';
  const champ = state.matchWinner ?? 0;
  const ranking = state.players.map((p, i) => ({ p, i })).sort((a, b) => b.p.score - a.p.score);
  const mine = state.winner === me;
  return (
    <div className="pointer-events-auto absolute inset-0 z-50 grid place-items-center bg-black/70 p-4 backdrop-blur-md" dir="rtl">
      <div className="panel anim-pop w-[30rem] max-w-full rounded-[20px] p-5">
        <div className="text-center">
          <div className="text-[11px] tracking-[0.3em] text-white/40">{isMatch ? 'پایان مسابقه' : `پایان دست ${faNum(state.roundNo)}`}</div>
          <div className={`mt-1 font-display ${isMatch ? 'text-5xl' : 'text-4xl'} text-uno-yellow text-shadow-hard`}>
            {isMatch ? `${state.players[champ]?.name} قهرمان میز شد 🏆` : `${state.players[winner]?.name} دست را برد`}
          </div>
          {!isMatch && (
            <div className="mt-1 text-sm text-white/60">
              {mine ? 'عالی بود! امتیاز دست برای تو 🎉' : `حریف بعدی با ${faNum(state.settings.targetScore)} امتیاز برندهٔ مسابقه می‌شود`}
            </div>
          )}
        </div>
        <div className="mt-4 flex flex-col gap-1.5">
          {ranking.map(({ p, i }, r) => (
            <div key={p.id} className="flex items-center gap-2 rounded-[10px] bg-white/[0.04] px-3 py-2 text-sm">
              <span className="font-display text-lg text-white/40">{faNum(r + 1)}</span>
              <span className="h-2 w-2 rounded-full" style={{ background: `hsl(${p.hue} 70% 58%)` }} />
              <span className="flex-1 truncate">{p.name}</span>
              {i === winner && <span className="rounded bg-uno-yellow/20 px-1.5 text-[10px] text-uno-yellow">برندهٔ دست</span>}
              <span className="font-display text-xl text-uno-yellow tabular-nums">{faNum(p.score)}</span>
            </div>
          ))}
        </div>
        <div className="mt-4 flex gap-2">
          {!isMatch && (
            <button onClick={() => dispatch({ type: 'nextRound' })} className="btn flex-1 rounded-full bg-uno-green py-2.5 font-bold text-black">
              دست بعدی
            </button>
          )}
          <button onClick={() => dispatch({ type: 'quit' })} className="btn flex-1 rounded-full bg-white/10 py-2.5 font-bold text-white">
            لابی
          </button>
          <button onClick={onExit} className="btn rounded-full bg-uno-red/80 px-4 py-2.5 font-bold text-white">
            خروج
          </button>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------- rules */
export function Rules({ onClose }: { onClose: () => void }) {
  return (
    <div className="pointer-events-auto absolute inset-0 z-50 grid place-items-center bg-black/75 p-4 backdrop-blur" dir="rtl">
      <div className="panel anim-pop max-h-[80vh] w-[34rem] max-w-full overflow-y-auto rounded-[20px] p-5 no-scrollbar">
        <div className="flex items-center justify-between">
          <div className="font-display text-3xl text-uno-yellow">قوانین میز</div>
          <button onClick={onClose} className="btn grid h-8 w-8 place-items-center rounded-full bg-white/10">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-3 space-y-3 text-[13px] leading-relaxed text-white/75">
          {[
            ['شروع', 'به هر بازیکن ۷ کارت داده می‌شود. کارت اولِ وسط، رنگ میز را تعیین می‌کند؛ اگر کارت اول اکشن باشد، نفر اول جریمه/رد می‌شود.'],
            ['بازی کردن', 'کارتی قابل بازی است که هم‌رنگ میز باشد یا عدد/نشان آن با کارت روی میز یکی باشد. کارت ویلساز همیشه مجاز است.'],
            ['اکشن‌ها', '⊘ نوبت حریف را رد می‌کند، ⇄ جهت بازی را برمی‌گرداند (در بازی دونفره مثل رد عمل می‌کند)، ۲+ دو کارت کشیدن و رد نوبت.'],
            ['پیل کردن', 'با قانون «پیل» اگر حریف ۲+ داشته باشد می‌تواند به‌جای کشیدن، ۲+ خودش را بیندازد تا جریمه جمع شود؛ ویلساز ۴+ هم با ویلساز ۴+ پاسخ می‌گیرد.'],
            ['چالش ۴+', 'کسی که ۴+ گرفته می‌تواند چالش کند اگر اصلاً کارتی از رنگ اعلام‌شده و ویلساز نداشته باشد. چالش موفق: بازیکن ۴+ خودش ۴ کارت می‌کشد. چالش شکست‌خوردە: تو ۶ کارت می‌کشی و نوبتت می‌رود.'],
            ['فریاد ONO', 'وقتی به یک کارت رسیدی باید دکمهٔ UNO! را بزنی؛ اگر نزنی و کارت آخر را بازی کنی، ۲ کارت جریمه می‌گیری.'],
            ['امتیازها', 'کارت‌های عددی به ارزش خودشان (۰ تا ۹)، اکشن‌ها ۲۰ و ویلسازها ۵۰ امتیاز. برندهٔ دست، جمع کارت‌های دست بقیه را می‌گیرد. هرکس زودتر به امتیاز هدف برسد، قهرمان میز است.'],
            ['زمان', 'برای هر نوبت زمان محدود داری؛ اگر تمام شود بازی به‌صورت خودکار یک کارت قابل‌بازی می‌اندازد یا کارت می‌کشد.'],
          ].map(([t, d]) => (
            <div key={t} className="rounded-[12px] border-r-2 border-uno-yellow/60 bg-white/[0.04] p-3">
              <div className="font-display text-lg text-white">{t}</div>
              <div className="text-white/70">{d}</div>
            </div>
          ))}
        </div>
        <button onClick={onClose} className="btn mt-4 w-full rounded-full bg-uno-yellow py-2.5 font-bold text-black">
          فهمیدم، بریم
        </button>
      </div>
    </div>
  );
}

export { dot };
