import { useCallback, useEffect, useRef, useState } from "react";
import GameStage from "./GameStage";
import { GameIcon, StickAvatar } from "./GameIcon";
import { GAMES } from "@/game/registry";
import { createMatch, stepMatch, STEP, type MatchState, type Phase, type PickMode } from "@/game/match";
import { COLORS, LOCAL_KEYS, fa } from "@/game/util";
import { sfx } from "@/game/fx";
import type { PlayerInput } from "@/game/types";

interface Slot {
  name: string;
  color: string;
}
interface InState {
  srcA: Set<string>;
  srcB: Set<string>;
  tapsA: number;
  usedA: number;
  tapsB: number;
  usedB: number;
}

const DEFAULT_SLOTS: Slot[] = [
  { name: "بازیکن ۱", color: COLORS[0].hex },
  { name: "بازیکن ۲", color: COLORS[1].hex },
  { name: "بازیکن ۳", color: COLORS[2].hex },
  { name: "بازیکن ۴", color: COLORS[3].hex },
];
const CORNER = [
  "bottom-3 left-3 sm:bottom-5 sm:left-5",
  "bottom-3 right-3 sm:bottom-5 sm:right-5",
  "top-3 left-3 sm:top-5 sm:left-5",
  "top-3 right-3 sm:top-5 sm:right-5",
];
const STORE = "stickparty.local.v2";
const mkIn = (): InState => ({ srcA: new Set(), srcB: new Set(), tapsA: 0, usedA: 0, tapsB: 0, usedB: 0 });

export default function LocalGame() {
  const [count, setCount] = useState(2);
  const [slots, setSlots] = useState<Slot[]>(DEFAULT_SLOTS);
  const [wins, setWins] = useState(3);
  const [pool, setPool] = useState<string[]>(GAMES.map((g) => g.id));
  const [pickMode, setPickMode] = useState<PickMode>("wheel");
  const [playing, setPlaying] = useState(false);
  const [phase, setPhase] = useState<Phase | "">("");
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [pressed, setPressed] = useState<[boolean, boolean][]>([
    [false, false],
    [false, false],
    [false, false],
    [false, false],
  ]);
  const matchRef = useRef<MatchState | null>(null);
  const inRef = useRef<InState[]>([mkIn(), mkIn(), mkIn(), mkIn()]);
  const accRef = useRef(0);
  const phaseRef = useRef<string>("");
  const pausedRef = useRef(false);
  const padRef = useRef<[boolean, boolean][]>([
    [false, false],
    [false, false],
    [false, false],
    [false, false],
  ]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORE);
      if (raw) {
        const d = JSON.parse(raw) as { count?: number; slots?: Slot[]; wins?: number; pool?: string[]; pickMode?: PickMode };
        if (d.count && d.count >= 2 && d.count <= 4) setCount(d.count);
        if (Array.isArray(d.slots) && d.slots.length === 4) setSlots(d.slots);
        if (d.wins) setWins(d.wins);
        if (Array.isArray(d.pool) && d.pool.length) setPool(d.pool.filter((id) => GAMES.some((g) => g.id === id)));
        if (d.pickMode === "manual" || d.pickMode === "wheel") setPickMode(d.pickMode);
      }
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORE, JSON.stringify({ count, slots, wins, pool, pickMode }));
    } catch {
      /* ignore */
    }
  }, [count, slots, wins, pool, pickMode]);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  const refreshPressed = useCallback(() => {
    setPressed(inRef.current.map((s) => [s.srcA.size > 0, s.srcB.size > 0] as [boolean, boolean]));
  }, []);

  const press = useCallback(
    (i: number, btn: 0 | 1, src: string) => {
      const s = inRef.current[i];
      if (!s) return;
      const set = btn === 0 ? s.srcA : s.srcB;
      if (set.size === 0) {
        if (btn === 0) s.tapsA++;
        else s.tapsB++;
      }
      set.add(src);
      sfx.unlock();
      refreshPressed();
    },
    [refreshPressed]
  );

  const release = useCallback(
    (i: number, btn: 0 | 1, src: string) => {
      const s = inRef.current[i];
      if (!s) return;
      (btn === 0 ? s.srcA : s.srcB).delete(src);
      refreshPressed();
    },
    [refreshPressed]
  );

  useEffect(() => {
    if (!playing) return;
    const down = (e: KeyboardEvent) => {
      if (e.code === "Escape") {
        setPaused((p) => !p);
        return;
      }
      const i = LOCAL_KEYS.findIndex((k) => k.a === e.code || k.b === e.code);
      if (i >= 0 && i < count) {
        e.preventDefault();
        if (!e.repeat) press(i, LOCAL_KEYS[i].b === e.code ? 1 : 0, "key");
      }
    };
    const up = (e: KeyboardEvent) => {
      const i = LOCAL_KEYS.findIndex((k) => k.a === e.code || k.b === e.code);
      if (i >= 0 && i < count) release(i, LOCAL_KEYS[i].b === e.code ? 1 : 0, "key");
    };
    const blur = () => {
      inRef.current.forEach((s) => {
        s.srcA.clear();
        s.srcB.clear();
      });
      refreshPressed();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [playing, count, press, release, refreshPressed]);

  const getState = useCallback(
    (dt: number) => {
      const m = matchRef.current;
      if (!m) return null;
      const pads = typeof navigator !== "undefined" && navigator.getGamepads ? navigator.getGamepads() : [];
      for (let i = 0; i < count; i++) {
        const gp = pads[i];
        if (!gp) continue;
        const a = gp.buttons[0]?.pressed || gp.buttons[2]?.pressed || gp.buttons[14]?.pressed;
        const b = gp.buttons[1]?.pressed || gp.buttons[3]?.pressed || gp.buttons[15]?.pressed;
        if (!!a !== padRef.current[i][0]) {
          padRef.current[i][0] = !!a;
          if (a) press(i, 0, "pad");
          else release(i, 0, "pad");
        }
        if (!!b !== padRef.current[i][1]) {
          padRef.current[i][1] = !!b;
          if (b) press(i, 1, "pad");
          else release(i, 1, "pad");
        }
      }
      if (!pausedRef.current) {
        accRef.current += dt;
        let steps = 0;
        while (accRef.current >= STEP && steps < 8) {
          const inputs: PlayerInput[] = inRef.current.slice(0, m.players.length).map((s) => {
            const tap = s.tapsA > s.usedA;
            const bTap = s.tapsB > s.usedB;
            s.usedA = s.tapsA;
            s.usedB = s.tapsB;
            return { down: s.srcA.size > 0, tap, b: s.srcB.size > 0, bTap };
          });
          stepMatch(m, inputs, STEP);
          accRef.current -= STEP;
          steps++;
        }
        if (steps >= 8) accRef.current = 0;
      }
      if (m.phase !== phaseRef.current) {
        phaseRef.current = m.phase;
        setPhase(m.phase);
      }
      return m;
    },
    [count, press, release]
  );

  const start = () => {
    sfx.unlock();
    sfx.play("click");
    const players = slots.slice(0, count).map((s, i) => ({ name: s.name.trim() || `بازیکن ${fa(i + 1)}`, color: s.color }));
    matchRef.current = createMatch(players, wins, pool.length ? pool : GAMES.map((g) => g.id), { pickMode });
    inRef.current = [mkIn(), mkIn(), mkIn(), mkIn()];
    accRef.current = 0;
    phaseRef.current = "";
    setPaused(false);
    setPlaying(true);
  };

  const exit = () => {
    matchRef.current = null;
    setPlaying(false);
    setPhase("");
    setPaused(false);
  };

  const setSlot = (i: number, patch: Partial<Slot>) => setSlots((ss) => ss.map((s, k) => (k === i ? { ...s, ...patch } : s)));

  const pickColor = (i: number, hex: string) => {
    setSlots((ss) => {
      const other = ss.findIndex((s, k) => k !== i && k < count && s.color === hex);
      return ss.map((s, k) => {
        if (k === i) return { ...s, color: hex };
        if (k === other) return { ...s, color: ss[i].color };
        return s;
      });
    });
    sfx.unlock();
    sfx.play("click");
  };

  const toggleGame = (id: string) => setPool((p) => (p.includes(id) ? (p.length > 1 ? p.filter((x) => x !== id) : p) : [...p, id]));

  const toggleMute = () => {
    sfx.muted = !sfx.muted;
    setMuted(sfx.muted);
  };

  /* ------------------------------ PLAY ------------------------------ */
  if (playing) {
    const players = matchRef.current?.players ?? [];
    return (
      <div className="no-touch fixed inset-0 z-50 select-none overflow-hidden bg-[#04050c]">
        <GameStage
          getState={getState}
          opts={{ mode: "local", me: -1, keys: LOCAL_KEYS.map((k) => [k.label, k.labelB] as [string, string]) }}
        />

        {players.map((p, i) => (
          <div key={i} className={`no-touch absolute ${CORNER[i]} flex items-end gap-1.5 sm:gap-2`}>
            {([0, 1] as const).map((btn) => {
              const on = pressed[i]?.[btn];
              const key = btn === 0 ? LOCAL_KEYS[i].label : LOCAL_KEYS[i].labelB;
              return (
                <button
                  key={btn}
                  type="button"
                  aria-label={`دکمه ${btn + 1} بازیکن ${p.name}`}
                  className="no-touch flex h-20 w-20 flex-col items-center justify-center rounded-full border-4 text-white transition-transform duration-75 sm:h-24 sm:w-24"
                  style={{
                    background: `radial-gradient(circle at 35% 30%, ${p.color}ee, ${p.color}77 65%, ${p.color}33)`,
                    borderColor: on ? "#ffffff" : p.color,
                    boxShadow: on ? `0 0 34px ${p.color}, inset 0 0 18px rgba(255,255,255,0.5)` : `0 6px 18px rgba(0,0,0,0.5), 0 0 14px ${p.color}55`,
                    transform: on ? "scale(0.9)" : "scale(1)",
                    opacity: 0.92,
                  }}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
                    press(i, btn, `ptr${e.pointerId}`);
                  }}
                  onPointerUp={(e) => release(i, btn, `ptr${e.pointerId}`)}
                  onPointerCancel={(e) => release(i, btn, `ptr${e.pointerId}`)}
                  onLostPointerCapture={(e) => release(i, btn, `ptr${e.pointerId}`)}
                  onContextMenu={(e) => e.preventDefault()}
                >
                  <span className="text-2xl font-black leading-none drop-shadow sm:text-3xl">{key}</span>
                  <span className="mt-0.5 text-[10px] font-bold opacity-90">دکمه {fa(btn + 1)}</span>
                  {btn === 0 && <span className="max-w-[74px] truncate text-[10px] font-bold opacity-80">{p.name}</span>}
                </button>
              );
            })}
          </div>
        ))}

        <div className="absolute bottom-2 left-1/2 flex -translate-x-1/2 gap-2">
          <button type="button" onClick={() => setPaused(true)} className="rounded-full bg-black/50 px-4 py-2 text-sm font-bold text-white backdrop-blur hover:bg-black/70">
            ⏸ مکث
          </button>
          <button type="button" onClick={toggleMute} className="rounded-full bg-black/50 px-4 py-2 text-sm font-bold text-white backdrop-blur hover:bg-black/70">
            {muted ? "🔇" : "🔊"}
          </button>
        </div>

        {paused && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
            <div className="glass w-[min(92vw,420px)] rounded-3xl p-8 text-center">
              <h2 className="mb-6 text-4xl font-black">مکث</h2>
              <div className="flex flex-col gap-3">
                <button type="button" className="btn btn-primary" onClick={() => setPaused(false)}>
                  ادامه بازی
                </button>
                <button type="button" className="btn btn-ghost" onClick={start}>
                  شروع دوباره
                </button>
                <button type="button" className="btn btn-ghost" onClick={exit}>
                  خروج به تنظیمات
                </button>
              </div>
            </div>
          </div>
        )}

        {phase === "matchEnd" && (
          <div className="absolute bottom-20 left-1/2 flex -translate-x-1/2 flex-col items-center gap-3 sm:bottom-24">
            <div className="flex flex-wrap justify-center gap-3">
              <button type="button" className="btn btn-primary" onClick={start}>
                🔁 مسابقه دوباره
              </button>
              <button type="button" className="btn btn-ghost" onClick={exit}>
                ⚙️ تنظیمات
              </button>
              <a href="#/" className="btn btn-ghost">
                🏠 خانه
              </a>
            </div>
          </div>
        )}

        <div className="rotate-hint absolute inset-0 z-50 flex-col items-center justify-center gap-4 bg-[#070816]/95 p-8 text-center">
          <div className="text-6xl">📱↻</div>
          <p className="text-xl font-bold">برای تجربه بهتر، گوشی را افقی بچرخانید</p>
        </div>
      </div>
    );
  }

  /* ------------------------------ SETUP ------------------------------ */
  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-20 pt-8">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <a href="#/" className="text-sm text-indigo-300 hover:text-white">
            → بازگشت به خانه
          </a>
          <h1 className="mt-2 text-4xl font-black sm:text-5xl">
            بازی <span className="title-gradient">محلی</span>
          </h1>
          <p className="mt-2 text-slate-300">۲ تا ۴ نفر روی یک دستگاه؛ هر نفر <b className="text-white">دو دکمه</b> دارد!</p>
        </div>
        <button type="button" onClick={start} className="btn btn-primary px-10 py-4 text-xl">
          ▶ شروع مسابقه
        </button>
      </div>

      <section className="glass mb-6 rounded-3xl p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-2xl font-black">بازیکن‌ها</h2>
          <div className="flex gap-2 rounded-2xl bg-black/30 p-1">
            {[2, 3, 4].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => {
                  setCount(n);
                  sfx.unlock();
                  sfx.play("click");
                }}
                className={`rounded-xl px-5 py-2 text-lg font-black transition ${count === n ? "bg-gradient-to-l from-pink-500 to-orange-400 text-white shadow-lg" : "text-slate-300 hover:bg-white/10"}`}
              >
                {fa(n)} نفر
              </button>
            ))}
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {slots.map((s, i) => {
            const active = i < count;
            const K = LOCAL_KEYS[i];
            return (
              <div
                key={i}
                className={`relative overflow-hidden rounded-2xl border p-4 transition ${active ? "border-white/15 bg-white/5" : "pointer-events-none border-white/5 bg-white/[0.02] opacity-35"}`}
                style={active ? { boxShadow: `inset 0 0 0 1px ${s.color}55, 0 10px 30px ${s.color}22` } : undefined}
              >
                <div className="absolute -left-10 -top-10 h-32 w-32 rounded-full blur-2xl" style={{ background: `${s.color}33` }} />
                <div className="relative flex items-center justify-between">
                  <span className="rounded-lg bg-black/40 px-2 py-1 text-xs font-bold text-slate-300">بازیکن {fa(i + 1)}</span>
                  <span className="flex gap-1">
                    <span className="rounded-lg border border-white/20 bg-black/40 px-2.5 py-1 font-mono text-sm font-black">{K.label}</span>
                    <span className="rounded-lg border border-white/20 bg-black/40 px-2.5 py-1 font-mono text-sm font-black">{K.labelB}</span>
                  </span>
                </div>
                <div className="relative flex justify-center">
                  <StickAvatar color={s.color} size={92} />
                </div>
                <input
                  value={s.name}
                  maxLength={18}
                  onChange={(e) => setSlot(i, { name: e.target.value })}
                  className="relative mt-1 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-center font-bold outline-none focus:border-white/40"
                />
                <div className="relative mt-3 flex flex-wrap justify-center gap-1.5">
                  {COLORS.map((c) => (
                    <button
                      key={c.hex}
                      type="button"
                      title={c.name}
                      onClick={() => pickColor(i, c.hex)}
                      className="h-6 w-6 rounded-full border-2 transition hover:scale-110"
                      style={{ background: c.hex, borderColor: s.color === c.hex ? "#fff" : "transparent", boxShadow: s.color === c.hex ? `0 0 10px ${c.hex}` : "none" }}
                    />
                  ))}
                </div>
                <p className="relative mt-3 text-center text-[11px] leading-5 text-slate-400">
                  دکمه‌های گوشه {["پایین چپ", "پایین راست", "بالا چپ", "بالا راست"][i]} • کلیدهای {K.label} و {K.labelB} • دسته {fa(i + 1)}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      <section className="glass mb-6 rounded-3xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-black">هدف مسابقه</h2>
            <p className="text-sm text-slate-400">اولین نفری که به این تعداد برد برسد، قهرمان است.</p>
          </div>
          <div className="flex gap-2 rounded-2xl bg-black/30 p-1">
            {[3, 5, 7].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setWins(n)}
                className={`rounded-xl px-5 py-2 text-lg font-black transition ${wins === n ? "bg-gradient-to-l from-amber-400 to-yellow-300 text-slate-900 shadow-lg" : "text-slate-300 hover:bg-white/10"}`}
              >
                {fa(n)} ★
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="glass mb-6 rounded-3xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-black">انتخاب بازی هر دور</h2>
            <p className="text-sm text-slate-400">چرخ شانس تصادفی است؛ در حالت دستی همه رأی می‌دهند.</p>
          </div>
          <div className="flex gap-2 rounded-2xl bg-black/30 p-1">
            {(
              [
                ["wheel", "🎰 چرخ شانس"],
                ["manual", "✋ انتخاب دستی"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setPickMode(id)}
                className={`rounded-xl px-5 py-2 text-base font-black transition ${pickMode === id ? "bg-gradient-to-l from-fuchsia-500 to-violet-400 text-white shadow-lg" : "text-slate-300 hover:bg-white/10"}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="glass rounded-3xl p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-2xl font-black">مینی‌گیم‌ها ({fa(GAMES.length)} بازی)</h2>
          <div className="flex gap-2">
            <button type="button" className="btn btn-ghost px-4 py-2 text-sm" onClick={() => setPool(GAMES.map((g) => g.id))}>
              انتخاب همه
            </button>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {GAMES.map((g) => {
            const on = pool.includes(g.id);
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => toggleGame(g.id)}
                className={`group relative overflow-hidden rounded-2xl border p-4 text-right transition ${on ? "border-white/20" : "border-white/5 opacity-40 grayscale"}`}
                style={{ background: `linear-gradient(160deg, ${g.accent}33, rgba(10,10,30,0.6))` }}
              >
                <div className="flex justify-center">
                  <GameIcon id={g.id} size={104} />
                </div>
                <div className="mt-2 text-lg font-black">{g.name}</div>
                <div className="mt-1 text-xs leading-5 text-slate-300">{g.tagline}</div>
                <span className={`absolute left-3 top-3 flex h-7 w-7 items-center justify-center rounded-full text-sm font-black ${on ? "bg-emerald-400 text-slate-900" : "bg-white/10 text-white/40"}`}>
                  {on ? "✓" : ""}
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
