import { GAMES } from "@/game/registry";
import { GameIcon } from "@/components/GameIcon";
import { fa } from "@/game/util";

export default function Home() {
  return (
    <main className="overflow-x-hidden">
      {/* HERO */}
      <section className="relative min-h-[92vh] overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(900px_500px_at_20%_30%,rgba(236,72,153,0.28),transparent_60%),radial-gradient(800px_500px_at_85%_70%,rgba(47,139,255,0.25),transparent_60%)]" />
        <div className="absolute inset-0 bg-gradient-to-l from-[#070816] via-[#070816]/80 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#070816] via-transparent to-[#070816]/40" />
        <nav className="relative z-10 mx-auto flex max-w-7xl items-center justify-between px-5 py-5">
          <a href="#/" className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-pink-500 to-orange-400 text-2xl shadow-lg shadow-pink-500/30">🎮</span>
            <span className="text-2xl font-black">استیک پارتی</span>
          </a>
          <div className="flex items-center gap-2 text-sm font-bold">
            <a href="#/online" className="hidden rounded-xl px-4 py-2 text-slate-200 hover:bg-white/10 sm:block">
              🌐 آنلاین
            </a>
          </div>
        </nav>

        <div className="relative z-10 mx-auto flex max-w-7xl flex-col px-5 pt-10 sm:pt-20">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-4 py-1.5 text-sm font-bold backdrop-blur">
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" /> بازی گروهی • محلی و آنلاین • ۲ تا ۴ نفر
            </span>
            <h1 className="mt-6 text-6xl font-black leading-tight sm:text-8xl">
              <span className="title-gradient">استیک پارتی</span>
            </h1>
            <p className="mt-5 text-lg leading-8 text-slate-200 sm:text-xl">
              {fa(GAMES.length)} مینی‌گیم پرهیجان با گرافیک چشم‌نواز؛ نبرد تانک، مسابقه ماشین، مارهای نئونی، گلوله‌برفی، سیب‌زمینی داغ، نبرد رنگ‌ها، سکوهای فرو‌ریز و... هر بازیکن فقط <b className="text-white">دو دکمه</b> دارد — ساده برای یادگیری، دیوانه‌وار برای رقابت!
            </p>
            <div className="mt-9 flex flex-wrap gap-4">
              <a href="#/local" className="btn btn-primary px-8 py-4 text-xl">
                🕹️ بازی محلی
              </a>
              <a href="#/online" className="btn btn-blue px-8 py-4 text-xl">
                🌐 بازی آنلاین
              </a>
            </div>
            <div className="mt-10 flex flex-wrap gap-6 text-sm text-slate-300">
              <div>
                <div className="text-3xl font-black text-white">{fa(GAMES.length)}</div>مینی‌گیم
              </div>
              <div>
                <div className="text-3xl font-black text-white">{fa(4)}</div>بازیکن همزمان
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* GAMES */}
      <section className="relative mx-auto max-w-7xl px-5 py-16">
        <div className="mb-10 text-center">
          <h2 className="text-4xl font-black sm:text-5xl">مینی‌گیم‌ها</h2>
          <p className="mt-3 text-slate-300">هر دور، چرخ شانس یک بازی را انتخاب می‌کند. اولین کسی که به تعداد بردِ هدف برسد قهرمان است!</p>
        </div>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {GAMES.map((g, i) => (
            <div
              key={g.id}
              className={`card-hover relative overflow-hidden rounded-3xl border border-white/10 p-5 ${i === 0 ? "lg:col-span-2 lg:row-span-1" : ""}`}
              style={{ background: `linear-gradient(160deg, ${g.accent}38 0%, rgba(12,12,34,0.85) 55%)`, boxShadow: `0 20px 50px ${g.accent}1f` }}
            >
              <div className="absolute -left-16 -top-16 h-48 w-48 rounded-full blur-3xl" style={{ background: `${g.accent}35` }} />
              <div className="relative flex items-center justify-center py-2">
                <GameIcon id={g.id} size={i === 0 ? 170 : 130} />
              </div>
              <h3 className="relative mt-2 text-2xl font-black">{g.name}</h3>
              <p className="relative mt-1 text-sm leading-6 text-slate-300">{g.tagline}</p>
              <ul className="relative mt-3 space-y-1 text-xs text-slate-400">
                {g.howTo.map((h) => (
                  <li key={h} className="flex items-center gap-2">
                    <span className="h-1.5 w-1.5 rounded-full" style={{ background: g.accent }} />
                    {h}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {/* HOW */}
      <section className="mx-auto max-w-7xl px-5 pb-16">
        <div className="grid gap-5 md:grid-cols-3">
          {[
            { t: "بازی محلی", e: "📱", d: "همه دور یک گوشی، تبلت یا لپ‌تاپ. هر نفر دو دکمه لمسی در گوشه خودش دارد (کلیدهای A/S، K/L، Q/W، O/P) و دسته بازی هم پشتیبانی می‌شود.", c: "#ff3d7f" },
            { t: "بازی آنلاین", e: "🌐", d: "یک اتاق بساز، لینک دعوت را بفرست و هر کس از دستگاه خودش وصل شود. همه‌چیز لحظه‌ای بین دستگاه‌ها همگام می‌شود.", c: "#2f8bff" },
            { t: "قهرمانی", e: "🏆", d: "برنده هر دور یک ستاره می‌گیرد. هر کس زودتر به تعداد بردِ هدف برسد، قهرمان مهمانی است!", c: "#ffc21a" },
          ].map((x) => (
            <div key={x.t} className="glass rounded-3xl p-6">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl text-3xl" style={{ background: `${x.c}25`, boxShadow: `0 0 30px ${x.c}30` }}>
                {x.e}
              </div>
              <h3 className="text-2xl font-black">{x.t}</h3>
              <p className="mt-2 leading-7 text-slate-300">{x.d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="mx-auto max-w-7xl px-5 pb-20">
        <div className="relative overflow-hidden rounded-[2rem] border border-white/10 bg-gradient-to-l from-fuchsia-600/30 via-indigo-600/25 to-cyan-500/25 p-10 text-center">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(255,255,255,0.12),transparent_50%)]" />
          <h2 className="relative text-4xl font-black">آماده‌ی مهمانی هستید؟</h2>
          <p className="relative mt-3 text-slate-200">دوستانت را جمع کن، دکمه‌ها را بگیرید و مسابقه شروع شود!</p>
          <div className="relative mt-7 flex flex-wrap justify-center gap-4">
            <a href="#/local" className="btn btn-primary px-8 py-4 text-lg">
              شروع بازی محلی
            </a>
            <a href="#/online" className="btn btn-blue px-8 py-4 text-lg">
              ساخت اتاق آنلاین
            </a>
          </div>
        </div>
      </section>

      <footer className="border-t border-white/5 py-8 text-center text-sm text-slate-500">ساخته شده با ❤️ برای شب‌های بازی با دوستان • استیک پارتی</footer>
    </main>
  );
}
