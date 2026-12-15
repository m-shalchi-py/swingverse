import { useEffect, useState } from "react";
import { StickAvatar } from "./GameIcon";
import { COLORS } from "@/game/util";
import { sfx } from "@/game/fx";
import { createRoom, markAutoJoin } from "@/online/relayHost";

export const PROFILE_KEY = "stickparty.profile.v1";

export function loadProfile(): { name: string; color: string } {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (raw) {
      const p = JSON.parse(raw) as { name?: string; color?: string };
      return { name: p.name ?? "", color: COLORS.some((c) => c.hex === p.color) ? (p.color as string) : COLORS[1].hex };
    }
  } catch {
    /* ignore */
  }
  return { name: "", color: COLORS[1].hex };
}

export function saveProfile(name: string, color: string) {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify({ name, color }));
  } catch {
    /* ignore */
  }
}

export default function OnlineLobby() {
  const [name, setName] = useState("");
  const [color, setColor] = useState(COLORS[1].hex);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    const p = loadProfile();
    setName(p.name);
    setColor(p.color);
  }, []);

  useEffect(() => {
    saveProfile(name, color);
  }, [name, color]);

  const needName = () => {
    if (!name.trim()) {
      setErr("اول یک نام برای خودت انتخاب کن");
      return true;
    }
    return false;
  };

  const create = async () => {
    sfx.unlock();
    if (needName()) return;
    setBusy(true);
    setErr("");
    try {
      const h = await createRoom(name, color);
      window.location.hash = `#/online/${h.code}`;
    } catch (e) {
      setErr(e instanceof Error ? e.message : "خطا در ساخت اتاق");
      setBusy(false);
    }
  };

  const join = (c: string) => {
    sfx.unlock();
    if (needName()) return;
    const cc = c.trim().toUpperCase();
    if (cc.length < 4) {
      setErr("کد اتاق را درست وارد کن");
      return;
    }
    markAutoJoin(cc);
    window.location.hash = `#/online/${cc}`;
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-20 pt-8">
      <a href="#/" className="text-sm text-indigo-300 hover:text-white">
        → بازگشت به خانه
      </a>
      <h1 className="mt-2 text-4xl font-black sm:text-5xl">
        بازی <span className="title-gradient">آنلاین</span>
      </h1>
      <p className="mt-2 text-slate-300">اتاق بساز، کد را برای دوستانت بفرست و با هم رقابت کنید — هر کس از دستگاه خودش.</p>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_1.2fr]">
        <section className="glass rounded-3xl p-6">
          <h2 className="mb-4 text-2xl font-black">پروفایل شما</h2>
          <div className="flex items-center gap-5">
            <div className="rounded-2xl bg-black/30 p-2" style={{ boxShadow: `0 0 30px ${color}44` }}>
              <StickAvatar color={color} size={110} mood="cheer" />
            </div>
            <div className="flex-1">
              <label className="mb-1 block text-sm text-slate-400">نام نمایشی</label>
              <input
                value={name}
                maxLength={18}
                onChange={(e) => setName(e.target.value)}
                placeholder="مثلاً: علی قهرمان"
                className="w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-lg font-bold outline-none focus:border-white/40"
              />
              <div className="mt-3 flex flex-wrap gap-2">
                {COLORS.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    title={c.name}
                    onClick={() => setColor(c.hex)}
                    className="h-8 w-8 rounded-full border-2 transition hover:scale-110"
                    style={{ background: c.hex, borderColor: color === c.hex ? "#fff" : "transparent", boxShadow: color === c.hex ? `0 0 12px ${c.hex}` : "none" }}
                  />
                ))}
              </div>
            </div>
          </div>

          <div className="mt-8 grid gap-4">
            <div className="rounded-2xl border border-white/10 bg-gradient-to-l from-pink-500/15 to-orange-400/10 p-5">
              <h3 className="text-xl font-black">ساخت اتاق جدید</h3>
              <p className="mt-1 text-sm text-slate-300">شما میزبان می‌شوید و تنظیمات مسابقه را انتخاب می‌کنید. کد اتاق را برای دوستانت بفرست.</p>
              <button type="button" disabled={busy} onClick={create} className="btn btn-primary mt-4 w-full py-3 text-lg">
                ✨ ساخت اتاق
              </button>
            </div>
            <div className="rounded-2xl border border-white/10 bg-gradient-to-l from-sky-500/15 to-cyan-400/10 p-5">
              <h3 className="text-xl font-black">ورود با کد</h3>
              <div className="mt-3 flex gap-2">
                <input
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void join(code);
                  }}
                  maxLength={6}
                  placeholder="مثلاً ABCD2"
                  dir="ltr"
                  className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-center font-mono text-xl font-black tracking-[0.3em] outline-none focus:border-white/40"
                />
                <button type="button" disabled={busy} onClick={() => join(code)} className="btn btn-blue px-6">
                  ورود
                </button>
              </div>
            </div>
            {err && <div className="rounded-xl border border-red-400/30 bg-red-500/15 px-4 py-3 text-sm font-bold text-red-200">{err}</div>}
          </div>
        </section>

        <section className="glass rounded-3xl p-6">
          <h2 className="mb-4 text-2xl font-black">چطور کار می‌کند؟</h2>
          <ol className="grid gap-3 text-slate-200">
            {[
              ["۱", "یک نفر «ساخت اتاق» را می‌زند و میزبان می‌شود؛ یک کد ۵ حرفی می‌گیرد."],
              ["۲", "کد را برای دوستانت می‌فرستد (از چت‌روم سایت هم می‌شود)."],
              ["۳", "بقیه کد را در «ورود با کد» می‌نویسند و وارد اتاق می‌شوند. تا ۴ نفر."],
              ["۴", "میزبان مسابقه را شروع می‌کند و همه با هم بازی می‌کنند."],
            ].map(([n, t]) => (
              <li key={n} className="flex items-start gap-3 rounded-2xl border border-white/10 bg-white/5 p-4">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-pink-500/25 font-black text-pink-200">{n}</span>
                <span className="leading-7">{t}</span>
              </li>
            ))}
          </ol>
          <div className="mt-5 rounded-2xl bg-amber-400/10 p-4 text-sm leading-7 text-amber-100">
            <b>نکته:</b> بازی روی دستگاه میزبان اجرا می‌شود؛ پس میزبان باید تب بازی را باز نگه دارد. اگر خارج شود، اتاق بسته می‌شود.
          </div>
          <div className="mt-4 rounded-2xl bg-black/25 p-4 text-sm leading-7 text-slate-300">
            <b className="text-white">راهنما:</b> در بازی آنلاین هر بازیکن دو دکمه دارد: <b>نیمه چپ</b> صفحه یا <b>Space</b> = دکمه ۱، و <b>نیمه راست</b> صفحه یا <b>Enter</b> = دکمه ۲. دسته بازی هم پشتیبانی می‌شود. ۲ تا ۴ نفر در هر اتاق.
          </div>
        </section>
      </div>
    </div>
  );
}
