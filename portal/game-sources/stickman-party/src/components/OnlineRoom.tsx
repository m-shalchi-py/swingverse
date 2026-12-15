import { useCallback, useEffect, useRef, useState } from "react";
import GameStage from "./GameStage";
import { GameIcon, StickAvatar } from "./GameIcon";
import { loadProfile, saveProfile } from "./OnlineLobby";
import { GAMES } from "@/game/registry";
import { applyMatchSnapshot, type MatchState, type Phase } from "@/game/match";
import { lerpState, type Link, type LinkHandlers, type RoomInfo } from "@/game/net";
import { COLORS, BTN_A_KEYS, BTN_B_KEYS, fa } from "@/game/util";
import { sfx } from "@/game/fx";
import { GuestLink } from "@/online/guestLink";
import { HostLink, getHosted, takeAutoJoin } from "@/online/relayHost";
import { MSG_NO_ROOM } from "@/online/relay";

interface SnapBuf {
  prev: MatchState | null;
  cur: MatchState | null;
  at: number;
}

export default function OnlineRoom({ code }: { code: string }) {
  const [pid, setPid] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const [joining, setJoining] = useState(false);
  const [room, setRoom] = useState<RoomInfo | null>(null);
  const [goneMsg, setGoneMsg] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase | "">("");
  const [mode, setMode] = useState<"live" | "connecting" | "">("");
  const [name, setName] = useState("");
  const [color, setColor] = useState(COLORS[1].hex);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  const [downA, setDownA] = useState(false);
  const [downB, setDownB] = useState(false);
  const [muted, setMuted] = useState(false);
  const linkRef = useRef<Link | null>(null);
  const snaps = useRef<SnapBuf>({ prev: null, cur: null, at: 0 });
  const phaseRef = useRef("");
  const held = useRef({ a: false, b: false });
  const ptrs = useRef(new Map<number, "a" | "b">());
  const pad = useRef<[boolean, boolean]>([false, false]);

  /** Callbacks shared by the host link and the guest link. */
  const handlers = useCallback((): LinkHandlers => {
    return {
      onRoom: (r) => {
        setRoom(r);
        if (r.status === "lobby") {
          snaps.current = { prev: null, cur: null, at: 0 };
          if (phaseRef.current !== "") {
            phaseRef.current = "";
            setPhase("");
          }
        }
      },
      onSnap: (m: MatchState, full: boolean) => {
        const s = snaps.current;
        const base = full ? null : s.cur;
        const applied = applyMatchSnapshot(base && base.mid === m.mid ? base : null, m);
        if (applied.game && (applied.game as { needFull?: boolean }).needFull) linkRef.current?.resync();
        s.prev = full ? null : s.cur;
        s.cur = applied;
        s.at = performance.now();
        if (applied.phase !== phaseRef.current) {
          phaseRef.current = applied.phase;
          setPhase(applied.phase);
        }
      },
      onGone: (reason) => setGoneMsg(reason ?? MSG_NO_ROOM),
      onMode: (md) => setMode(md),
    };
  }, []);

  /** Join somebody else's room through the relay. */
  const startGuest = useCallback(
    (nm: string, col: string) => {
      linkRef.current?.close();
      setErr("");
      setJoining(true);
      const link = new GuestLink(code, nm, col, {
        ...handlers(),
        onJoined: (p) => {
          setPid(p);
          setJoining(false);
        },
        onJoinError: (msg) => {
          setJoining(false);
          if (msg === MSG_NO_ROOM) setGoneMsg(msg);
          else setErr(msg);
        },
      });
      linkRef.current = link;
      link.start();
    },
    [code, handlers],
  );

  useEffect(() => {
    const p = loadProfile();
    setName(p.name);
    setColor(p.color);
    const hosted = getHosted(code);
    if (hosted) {
      const link = new HostLink(hosted, handlers());
      linkRef.current = link;
      setPid(hosted.pid);
      link.start();
    } else if (p.name.trim() && takeAutoJoin(code)) {
      startGuest(p.name, p.color);
    }
    setChecked(true);
    return () => {
      linkRef.current?.close(); // a host link only detaches; the room itself stays open until "exit"
      linkRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  const me = room && pid ? room.matchPids.indexOf(pid) : -1;
  const isHost = !!room && room.hostId === pid;
  const playing = room?.status === "playing";

  const setInput = useCallback((btn: "a" | "b", v: boolean) => {
    if (held.current[btn] === v) return;
    held.current[btn] = v;
    if (btn === "a") setDownA(v);
    else setDownB(v);
    linkRef.current?.input(btn, v);
    if (v) sfx.unlock();
  }, []);

  useEffect(() => {
    if (!playing) return;
    const kd = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      const btn = BTN_A_KEYS.has(e.code) ? "a" : BTN_B_KEYS.has(e.code) ? "b" : null;
      if (btn) {
        e.preventDefault();
        if (!e.repeat) setInput(btn, true);
      }
    };
    const ku = (e: KeyboardEvent) => {
      const btn = BTN_A_KEYS.has(e.code) ? "a" : BTN_B_KEYS.has(e.code) ? "b" : null;
      if (btn) setInput(btn, false);
    };
    const bl = () => {
      setInput("a", false);
      setInput("b", false);
    };
    window.addEventListener("keydown", kd);
    window.addEventListener("keyup", ku);
    window.addEventListener("blur", bl);
    return () => {
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
      window.removeEventListener("blur", bl);
    };
  }, [playing, setInput]);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const pads = typeof navigator !== "undefined" && navigator.getGamepads ? navigator.getGamepads() : [];
      const gp = pads[0];
      if (!gp) return;
      const a = !!(gp.buttons[0]?.pressed || gp.buttons[2]?.pressed || gp.buttons[14]?.pressed);
      const b = !!(gp.buttons[1]?.pressed || gp.buttons[3]?.pressed || gp.buttons[15]?.pressed);
      if (a !== pad.current[0]) {
        pad.current[0] = a;
        setInput("a", a);
      }
      if (b !== pad.current[1]) {
        pad.current[1] = b;
        setInput("b", b);
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playing, setInput]);

  const getState = useCallback(() => {
    const s = snaps.current;
    if (!s.cur) return null;
    if (!s.prev || s.prev.round !== s.cur.round || s.prev.mid !== s.cur.mid || s.prev.phase !== s.cur.phase) return s.cur;
    const a = Math.min(1, Math.max(0, (performance.now() - s.at) / (1000 / 30)));
    return lerpState(s.prev, s.cur, a) as MatchState;
  }, []);

  const act = async (action: string, data: Record<string, unknown> = {}) => {
    sfx.unlock();
    sfx.play("click");
    const r = await linkRef.current?.send(action, data);
    if (r?.error) {
      setErr(r.error);
      setTimeout(() => setErr(""), 3500);
    }
  };

  const joinRoom = () => {
    sfx.unlock();
    if (!name.trim()) {
      setErr("یک نام وارد کن");
      return;
    }
    saveProfile(name, color);
    startGuest(name, color);
  };

  const leave = async () => {
    await linkRef.current?.send("leave", {});
    window.location.hash = "#/online";
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.href.split("#")[0]}#/online/${code}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* ignore */
    }
  };

  if (goneMsg) {
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-lg flex-col items-center justify-center px-4 text-center">
        <div className="mb-4 text-7xl">🚪</div>
        <h1 className="text-3xl font-black">{goneMsg}</h1>
        <p className="mt-2 text-slate-300">این اتاق بسته شده یا کد اشتباه است.</p>
        <a href="#/online" className="btn btn-primary mt-6">
          بازگشت به لابی آنلاین
        </a>
      </div>
    );
  }

  if (joining) {
    return (
      <div className="flex min-h-[70vh] flex-col items-center justify-center gap-4">
        <div className="h-14 w-14 animate-spin rounded-full border-4 border-white/10 border-t-pink-400" />
        <p className="text-slate-300">در حال اتصال به اتاق...</p>
      </div>
    );
  }

  if (!checked) return null;

  if (!pid) {
    return (
      <div className="mx-auto flex min-h-[80vh] max-w-lg flex-col justify-center px-4">
        <div className="glass rounded-3xl p-7">
          <p className="text-sm text-indigo-300">دعوت به اتاق</p>
          <h1 className="mt-1 text-3xl font-black">
            ورود به اتاق <span dir="ltr" className="font-mono text-pink-300">{code}</span>
          </h1>
          <div className="mt-5 flex items-center gap-4">
            <StickAvatar color={color} size={96} mood="cheer" />
            <div className="flex-1">
              <input
                value={name}
                maxLength={18}
                onChange={(e) => setName(e.target.value)}
                placeholder="نام شما"
                className="w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-lg font-bold outline-none focus:border-white/40"
              />
              <div className="mt-3 flex flex-wrap gap-2">
                {COLORS.map((c) => (
                  <button key={c.hex} type="button" onClick={() => setColor(c.hex)} className="h-7 w-7 rounded-full border-2" style={{ background: c.hex, borderColor: color === c.hex ? "#fff" : "transparent" }} />
                ))}
              </div>
            </div>
          </div>
          {err && <div className="mt-4 rounded-xl bg-red-500/15 px-4 py-2 text-sm text-red-200">{err}</div>}
          <button type="button" onClick={joinRoom} className="btn btn-primary mt-6 w-full py-3 text-lg">
            ورود به اتاق
          </button>
          <a href="#/online" className="mt-3 block text-center text-sm text-slate-400 hover:text-white">
            انصراف
          </a>
        </div>
      </div>
    );
  }

  if (!room) {
    return (
      <div className="flex min-h-[70vh] flex-col items-center justify-center gap-4">
        <div className="h-14 w-14 animate-spin rounded-full border-4 border-white/10 border-t-pink-400" />
        <p className="text-slate-300">در حال اتصال به اتاق...</p>
      </div>
    );
  }

  /* ------------------------------ PLAYING ------------------------------ */
  if (playing) {
    const myColor = me >= 0 ? room.players.find((p) => p.id === pid)?.color ?? "#ffffff" : "#64748b";
    return (
      <div className="no-touch fixed inset-0 z-50 select-none overflow-hidden bg-[#04050c]">
        <div
          className="absolute inset-0"
          onPointerDown={(e) => {
            if (me < 0) return;
            e.preventDefault();
            const btn = e.button === 2 ? "b" : e.clientX < window.innerWidth / 2 ? "a" : "b";
            ptrs.current.set(e.pointerId, btn);
            setInput(btn, true);
          }}
          onPointerUp={(e) => {
            const btn = ptrs.current.get(e.pointerId);
            if (!btn) return;
            ptrs.current.delete(e.pointerId);
            setInput(btn, false);
          }}
          onPointerCancel={(e) => {
            const btn = ptrs.current.get(e.pointerId);
            if (!btn) return;
            ptrs.current.delete(e.pointerId);
            setInput(btn, false);
          }}
          onContextMenu={(e) => e.preventDefault()}
        >
          <GameStage getState={getState} opts={{ mode: "online", me, keys: [] }} />
        </div>

        {me >= 0 ? (
          <>
            <div
              className="pointer-events-none absolute bottom-4 left-4 flex h-24 w-28 flex-col items-center justify-center rounded-3xl border-4 text-white transition-transform duration-75 sm:h-28 sm:w-32"
              style={{
                background: `linear-gradient(135deg, ${myColor}dd, ${myColor}55)`,
                borderColor: downA ? "#fff" : myColor,
                transform: downA ? "scale(0.93)" : "scale(1)",
                boxShadow: downA ? `0 0 36px ${myColor}` : `0 6px 20px rgba(0,0,0,0.5)`,
                opacity: 0.9,
              }}
            >
              <span className="text-3xl font-black">۱</span>
              <span className="text-[11px] font-bold">نیمه چپ / Space</span>
            </div>
            <div
              className="pointer-events-none absolute bottom-4 right-4 flex h-24 w-28 flex-col items-center justify-center rounded-3xl border-4 text-white transition-transform duration-75 sm:h-28 sm:w-32"
              style={{
                background: `linear-gradient(225deg, ${myColor}dd, ${myColor}55)`,
                borderColor: downB ? "#fff" : myColor,
                transform: downB ? "scale(0.93)" : "scale(1)",
                boxShadow: downB ? `0 0 36px ${myColor}` : `0 6px 20px rgba(0,0,0,0.5)`,
                opacity: 0.9,
              }}
            >
              <span className="text-3xl font-black">۲</span>
              <span className="text-[11px] font-bold">نیمه راست / Enter</span>
            </div>
          </>
        ) : (
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-black/60 px-5 py-2 text-sm font-bold text-white backdrop-blur">
            👀 در حال تماشا — در مسابقه بعدی وارد می‌شوید
          </div>
        )}

        <div className="absolute bottom-4 left-1/2 hidden -translate-x-1/2 rounded-full bg-black/50 px-4 py-1.5 text-[11px] text-slate-200 backdrop-blur sm:block">
          نیمه چپ صفحه = دکمه ۱ • نیمه راست = دکمه ۲
        </div>

        <div className="absolute right-4 top-[72px] flex gap-2">
          <button
            type="button"
            onClick={() => {
              sfx.muted = !sfx.muted;
              setMuted(sfx.muted);
            }}
            className="rounded-full bg-black/50 px-4 py-2 text-sm font-bold text-white backdrop-blur hover:bg-black/70"
          >
            {muted ? "🔇" : "🔊"}
          </button>
          <button type="button" onClick={leave} className="rounded-full bg-black/50 px-4 py-2 text-sm font-bold text-white backdrop-blur hover:bg-red-500/70">
            خروج
          </button>
        </div>
        <div className="pointer-events-none absolute left-3 top-[72px] rounded-full bg-black/40 px-3 py-1 text-[10px] text-slate-300">
          {mode === "live" ? "● اتصال زنده" : "..."}
        </div>

        {phase === "matchEnd" && (
          <div className="absolute bottom-28 left-1/2 flex -translate-x-1/2 flex-col items-center gap-3">
            {isHost ? (
              <div className="flex flex-wrap justify-center gap-3">
                <button type="button" className="btn btn-primary" onClick={() => act("start")}>
                  🔁 مسابقه دوباره
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => act("lobby")}>
                  بازگشت به لابی
                </button>
              </div>
            ) : (
              <div className="rounded-full bg-black/60 px-5 py-2 text-sm font-bold">منتظر تصمیم میزبان...</div>
            )}
          </div>
        )}
        {err && <div className="absolute left-1/2 top-24 -translate-x-1/2 rounded-xl bg-red-500/80 px-4 py-2 text-sm font-bold">{err}</div>}
        <div className="rotate-hint absolute inset-0 z-50 flex-col items-center justify-center gap-4 bg-[#070816]/95 p-8 text-center">
          <div className="text-6xl">📱↻</div>
          <p className="text-xl font-bold">برای تجربه بهتر، گوشی را افقی بچرخانید</p>
        </div>
      </div>
    );
  }

  /* ------------------------------ LOBBY ------------------------------ */
  const mine = room.players.find((p) => p.id === pid);
  const onlineCount = room.players.filter((p) => p.online).length;
  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-20 pt-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <button type="button" onClick={leave} className="text-sm text-indigo-300 hover:text-white">
            → خروج از اتاق
          </button>
          <h1 className="mt-2 text-4xl font-black">لابی اتاق</h1>
          <p className="mt-1 text-slate-300">{isHost ? "شما میزبان هستید؛ وقتی همه آمدند بازی را شروع کنید. این تب را باز و روی صفحه نگه دارید، چون بازی روی دستگاه شماست." : "منتظر بمانید تا میزبان بازی را شروع کند."}</p>
        </div>
        <div className="glass flex items-center gap-4 rounded-2xl px-5 py-3">
          <div>
            <div className="text-xs text-slate-400">کد اتاق</div>
            <div dir="ltr" className="font-mono text-3xl font-black tracking-[0.25em] text-pink-300">
              {room.code}
            </div>
          </div>
          <button type="button" onClick={copyLink} className="btn btn-ghost px-4 py-2 text-sm">
            {copied ? "کپی شد ✓" : "🔗 کپی لینک دعوت"}
          </button>
        </div>
      </div>

      <section className="glass mb-6 rounded-3xl p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-2xl font-black">بازیکن‌ها ({fa(room.players.length)}/۴)</h2>
          <span className="text-xs text-slate-400">{fa(onlineCount)} نفر آنلاین</span>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => {
            const p = room.players[i];
            if (!p)
              return (
                <div key={i} className="flex min-h-[230px] flex-col items-center justify-center rounded-2xl border-2 border-dashed border-white/10 text-slate-500">
                  <div className="text-4xl">＋</div>
                  <div className="mt-2 text-sm">منتظر بازیکن...</div>
                </div>
              );
            const isMe = p.id === pid;
            return (
              <div key={p.id} className="relative overflow-hidden rounded-2xl border border-white/10 bg-white/5 p-4 text-center" style={{ boxShadow: `inset 0 0 0 1px ${p.color}55, 0 12px 30px ${p.color}22` }}>
                <div className="absolute -right-10 -top-10 h-32 w-32 rounded-full blur-2xl" style={{ background: `${p.color}40` }} />
                <div className="relative flex items-center justify-between text-xs">
                  <span className={`flex items-center gap-1 ${p.online ? "text-emerald-300" : "text-slate-500"}`}>
                    <span className={`h-2 w-2 rounded-full ${p.online ? "bg-emerald-400" : "bg-slate-500"}`} /> {p.online ? "آنلاین" : "قطع"}
                  </span>
                  {room.hostId === p.id && <span className="rounded-md bg-amber-400/20 px-2 py-0.5 font-bold text-amber-300">👑 میزبان</span>}
                </div>
                <div className="relative flex justify-center">
                  <StickAvatar color={p.color} size={96} mood={isMe ? "cheer" : "idle"} crown={room.hostId === p.id} />
                </div>
                <div className="relative text-lg font-black">{p.name}</div>
                {isMe && <div className="relative text-xs font-bold text-pink-300">(شما)</div>}
                {isHost && !isMe && (
                  <button type="button" onClick={() => act("kick", { target: p.id })} className="relative mt-2 text-xs text-slate-400 hover:text-red-300">
                    اخراج
                  </button>
                )}
              </div>
            );
          })}
        </div>
        {mine && (
          <div className="mt-5 flex flex-wrap items-center gap-3 rounded-2xl bg-black/25 p-4">
            <span className="text-sm font-bold text-slate-300">رنگ شما:</span>
            {COLORS.map((c) => {
              const taken = room.players.some((p) => p.id !== pid && p.color === c.hex);
              return (
                <button
                  key={c.hex}
                  type="button"
                  disabled={taken}
                  title={taken ? "انتخاب شده" : c.name}
                  onClick={() => act("color", { color: c.hex })}
                  className={`h-8 w-8 rounded-full border-2 transition ${taken ? "cursor-not-allowed opacity-25" : "hover:scale-110"}`}
                  style={{ background: c.hex, borderColor: mine.color === c.hex ? "#fff" : "transparent", boxShadow: mine.color === c.hex ? `0 0 12px ${c.hex}` : "none" }}
                />
              );
            })}
          </div>
        )}
      </section>

      <section className="glass mb-6 rounded-3xl p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-2xl font-black">تنظیمات مسابقه</h2>
          <div className="flex items-center gap-2">
            <span className="text-sm text-slate-400">تعداد برد لازم:</span>
            <div className="flex gap-1 rounded-xl bg-black/30 p-1">
              {[2, 3, 5, 7].map((n) => (
                <button
                  key={n}
                  type="button"
                  disabled={!isHost}
                  onClick={() => act("settings", { winsNeeded: n })}
                  className={`rounded-lg px-3 py-1.5 font-black transition ${room.settings.winsNeeded === n ? "bg-amber-400 text-slate-900" : "text-slate-300"} ${isHost ? "hover:bg-white/10" : "cursor-default"}`}
                >
                  {fa(n)}★
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm text-slate-400">انتخاب بازی هر دور:</span>
          <div className="flex gap-1 rounded-xl bg-black/30 p-1">
            {(
              [
                ["wheel", "🎰 چرخ شانس"],
                ["manual", "✋ انتخاب دستی"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                disabled={!isHost}
                onClick={() => act("settings", { pickMode: id })}
                className={`rounded-lg px-3 py-1.5 text-sm font-black transition ${(room.settings.pickMode ?? "wheel") === id ? "bg-fuchsia-500 text-white" : "text-slate-300"} ${isHost ? "hover:bg-white/10" : "cursor-default"}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {GAMES.map((g) => {
            const on = room.settings.pool.includes(g.id);
            return (
              <button
                key={g.id}
                type="button"
                disabled={!isHost}
                onClick={() => {
                  const pool = on ? room.settings.pool.filter((x) => x !== g.id) : [...room.settings.pool, g.id];
                  if (pool.length) void act("settings", { pool });
                }}
                className={`relative rounded-2xl border p-2 text-center transition ${on ? "border-white/25" : "border-white/5 opacity-35 grayscale"} ${isHost ? "" : "cursor-default"}`}
                style={{ background: `linear-gradient(160deg, ${g.accent}30, rgba(10,10,30,0.6))` }}
              >
                <div className="flex justify-center">
                  <GameIcon id={g.id} size={70} />
                </div>
                <div className="mt-1 text-[11px] font-black leading-5">{g.name}</div>
              </button>
            );
          })}
        </div>
        {!isHost && <p className="mt-3 text-xs text-slate-400">فقط میزبان می‌تواند تنظیمات را تغییر دهد.</p>}
      </section>

      <div className="flex flex-col items-center gap-3">
        {isHost ? (
          <button type="button" onClick={() => act("start")} disabled={onlineCount < 2} className="btn btn-primary px-12 py-4 text-2xl disabled:cursor-not-allowed disabled:opacity-40">
            ▶ شروع مسابقه
          </button>
        ) : (
          <div className="flex items-center gap-3 rounded-full bg-white/5 px-6 py-3 text-slate-300">
            <span className="h-3 w-3 animate-ping rounded-full bg-pink-400" /> منتظر میزبان برای شروع...
          </div>
        )}
        {isHost && onlineCount < 2 && <p className="text-sm text-slate-400">برای شروع حداقل ۲ بازیکن آنلاین لازم است. لینک دعوت را برای دوستانت بفرست!</p>}
        <p className="max-w-lg text-center text-xs leading-6 text-slate-400">
          در بازی آنلاین هر بازیکن دو دکمه دارد: نیمه چپ صفحه یا Space = دکمه ۱، نیمه راست صفحه یا Enter = دکمه ۲. دسته بازی هم پشتیبانی می‌شود.
        </p>
        {err && <div className="rounded-xl bg-red-500/20 px-4 py-2 text-sm font-bold text-red-200">{err}</div>}
      </div>
    </div>
  );
}
