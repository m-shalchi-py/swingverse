import { useGame, type Mode } from '../game/store';
import { MAX_PLAYERS, MIN_PLAYERS, MODE_INFO, WEAPON_INFO, faNum, type WeaponType } from '../game/constants';
import { audio } from '../game/audio';

function BulletIcon({ dim = false }: { dim?: boolean }) {
  return (
    <svg width="10" height="22" viewBox="0 0 10 22" className={dim ? 'opacity-25' : ''}>
      <path d="M5 0 C8 3 9 6 9 9 L1 9 C1 6 2 3 5 0 Z" fill="#c98a4b" />
      <rect x="1" y="9" width="8" height="11" fill="#e2b45a" />
      <rect x="0.5" y="19.5" width="9" height="2.5" rx="0.5" fill="#b8892f" />
    </svg>
  );
}

function ShellIcon() {
  return (
    <svg width="12" height="24" viewBox="0 0 12 24">
      <rect x="1" y="0" width="10" height="16" rx="2" fill="#b3121b" />
      <rect x="1" y="2" width="10" height="2" fill="#7a0b12" />
      <rect x="0.5" y="16" width="11" height="8" rx="1" fill="#d9a843" />
    </svg>
  );
}

function WeaponIcon({ type }: { type: WeaponType }) {
  if (type === 'revolver') {
    return (
      <svg viewBox="0 0 120 64" className="h-14 w-full" fill="currentColor">
        <rect x="54" y="13" width="62" height="9" rx="2.5" />
        <rect x="58" y="24" width="48" height="5" rx="2" opacity="0.8" />
        <circle cx="45" cy="23" r="13" opacity="0.92" />
        <circle cx="45" cy="23" r="3" fill="#0b0b0f" />
        {[0, 1, 2, 3, 4, 5].map((k) => (
          <circle key={k} cx={45 + Math.cos((k / 6) * Math.PI * 2) * 8} cy={23 + Math.sin((k / 6) * Math.PI * 2) * 8} r="2.6" fill="#0b0b0f" />
        ))}
        <path d="M20 10 H36 V38 H29 L27 46 Q25 58 14 60 Q5 57 8 46 L14 28 Z" />
        <path d="M30 38 Q36 52 48 40" fill="none" stroke="currentColor" strokeWidth="2.5" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 170 44" className="h-14 w-full" fill="currentColor">
      <rect x="64" y="10" width="102" height="6.5" rx="3" />
      <rect x="64" y="19" width="76" height="4.5" rx="2" opacity="0.85" />
      <rect x="92" y="16" width="30" height="10" rx="4" opacity="0.95" />
      {[0, 1, 2, 3].map((k) => (
        <rect key={k} x={97 + k * 6} y="16" width="1.6" height="10" fill="#0b0b0f" opacity="0.7" />
      ))}
      <rect x="38" y="7" width="32" height="15" rx="3" />
      <path d="M38 8 L8 11 L3 31 L10 33 L27 25 L35 25 L40 38 L47 38 L47 22 Z" />
    </svg>
  );
}

export function Menu() {
  const setup = useGame((s) => s.setup);
  const mode = useGame((s) => s.mode);
  const bullets = useGame((s) => s.bullets);
  const cameraMode = useGame((s) => s.cameraMode);
  const weapon = useGame((s) => s.weapon);
  const muted = useGame((s) => s.muted);
  const { addPlayer, removePlayer, renamePlayer, cycleColor, setMode, setBullets, setWeapon, setCameraMode, startGame, toggleMute } =
    useGame.getState();

  const click = (fn: () => void) => () => {
    audio.init();
    audio.ui();
    fn();
  };

  return (
    <div className="absolute inset-0 z-30 overflow-y-auto nice-scroll">
      <div
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'linear-gradient(to left, rgba(4,2,3,0.92) 0%, rgba(4,2,3,0.7) 32%, rgba(4,2,3,0.15) 62%, rgba(0,0,0,0) 80%)',
        }}
      />
      <button
        onClick={click(toggleMute)}
        className="fixed left-4 top-4 z-40 h-11 w-11 rounded-full glass text-lg hover:scale-105 transition"
        title="صدا"
      >
        {muted ? '🔇' : '🔊'}
      </button>

      <div className="relative z-10 flex min-h-full w-full max-w-[580px] flex-col justify-center gap-4 p-4 sm:p-8">
        <div className="fade-up">
          <div className="text-[11px] font-bold tracking-[0.45em] text-red-400/80">بازی مرگبار شانس · چندنفره</div>
          <h1 className="glitch title-neon mt-2 text-6xl font-black leading-[1.15] sm:text-7xl" data-text="رولت روسی">
            رولت روسی
          </h1>
          <p className="mt-3 text-sm text-white/60 sm:text-base">
            ۶ خانه، چند گلوله و یک میز. نوبتی ماشه رو بکشید؛ فقط یک نفر زنده از این میز بلند میشه.
          </p>
        </div>

        <section className="glass fade-up rounded-2xl p-4" style={{ animationDelay: '0.08s' }}>
          <header className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-extrabold">
              بازیکن‌ها{' '}
              <span className="text-sm font-bold text-white/40">
                ({faNum(setup.length)} از {faNum(MAX_PLAYERS)})
              </span>
            </h2>
            <button
              onClick={click(addPlayer)}
              disabled={setup.length >= MAX_PLAYERS}
              className="rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-sm font-bold transition hover:bg-white/10 disabled:opacity-30"
            >
              + افزودن بازیکن
            </button>
          </header>
          <div className="flex flex-col gap-2">
            {setup.map((p, i) => (
              <div key={p.id} className="flex items-center gap-2 rounded-xl border border-white/5 bg-white/[0.04] px-2 py-1.5">
                <span className="w-6 text-center text-sm font-bold text-white/30">{faNum(i + 1)}</span>
                <button
                  onClick={click(() => cycleColor(p.id))}
                  title="تغییر رنگ"
                  className="h-7 w-7 shrink-0 rounded-full border-2 border-white/25 transition hover:scale-110"
                  style={{ background: p.color, boxShadow: `0 0 14px ${p.color}99` }}
                />
                <input
                  value={p.name}
                  onChange={(e) => renamePlayer(p.id, e.target.value)}
                  maxLength={16}
                  placeholder="نام بازیکن"
                  className="min-w-0 flex-1 rounded-lg bg-transparent px-2 py-1.5 font-bold text-white outline-none placeholder:text-white/25 focus:bg-white/5"
                />
                <button
                  onClick={click(() => removePlayer(p.id))}
                  disabled={setup.length <= MIN_PLAYERS}
                  className="h-8 w-8 shrink-0 rounded-lg text-white/40 transition hover:bg-red-500/10 hover:text-red-400 disabled:opacity-20"
                  title="حذف"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        </section>

        <section className="glass fade-up rounded-2xl p-4" style={{ animationDelay: '0.12s' }}>
          <h2 className="mb-3 text-lg font-extrabold">انتخاب سلاح</h2>
          <div className="grid grid-cols-2 gap-2">
            {(Object.keys(WEAPON_INFO) as WeaponType[]).map((w) => {
              const on = weapon === w;
              return (
                <button
                  key={w}
                  onClick={click(() => setWeapon(w))}
                  className={`rounded-xl border p-3 text-right transition ${
                    on
                      ? 'border-amber-400/70 bg-amber-400/10 shadow-[0_0_26px_rgba(255,180,40,0.22)]'
                      : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.07]'
                  }`}
                >
                  <div className={on ? 'text-amber-200' : 'text-white/55'} dir="ltr">
                    <WeaponIcon type={w} />
                  </div>
                  <div className="mt-1 font-extrabold">{WEAPON_INFO[w].title}</div>
                  <div className="text-[11px] font-bold text-amber-300/80">{WEAPON_INFO[w].sub}</div>
                  <div className="mt-1 text-[11px] leading-5 text-white/50">{WEAPON_INFO[w].desc}</div>
                </button>
              );
            })}
          </div>
        </section>

        <section className="glass fade-up rounded-2xl p-4" style={{ animationDelay: '0.16s' }}>
          <h2 className="mb-3 text-lg font-extrabold">حالت بازی</h2>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {(Object.keys(MODE_INFO) as Mode[]).map((m) => {
              const on = mode === m;
              return (
                <button
                  key={m}
                  onClick={click(() => setMode(m))}
                  className={`rounded-xl border p-3 text-right transition ${
                    on
                      ? 'border-red-500/70 bg-red-500/10 shadow-[0_0_26px_rgba(255,0,40,0.25)]'
                      : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.07]'
                  }`}
                >
                  <div className="text-2xl">{MODE_INFO[m].icon}</div>
                  <div className="mt-1 font-extrabold">{MODE_INFO[m].title}</div>
                  <div className="mt-1 text-[11px] leading-5 text-white/50">{MODE_INFO[m].desc}</div>
                </button>
              );
            })}
          </div>
        </section>

        <section className="glass fade-up grid grid-cols-1 gap-4 rounded-2xl p-4 sm:grid-cols-2" style={{ animationDelay: '0.24s' }}>
          <div>
            <h3 className="mb-2 font-bold">تعداد {WEAPON_INFO[weapon].noun}</h3>
            <div className="flex gap-2">
              {[1, 2, 3].map((b) => (
                <button
                  key={b}
                  onClick={click(() => setBullets(b))}
                  className={`flex flex-1 items-center justify-center gap-1 rounded-xl border py-2 transition ${
                    bullets === b ? 'border-amber-400/70 bg-amber-400/10' : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.07]'
                  }`}
                >
                  {Array.from({ length: b }).map((_, k) => (weapon === 'shotgun' ? <ShellIcon key={k} /> : <BulletIcon key={k} />))}
                </button>
              ))}
            </div>
            <div className="mt-2 text-[11px] text-white/45">
              احتمال مرگ در اولین شلیک: <b className="text-amber-300">{faNum((bullets / 6) * 100, 1)}٪</b>
            </div>
          </div>
          <div>
            <h3 className="mb-2 font-bold">دوربین</h3>
            <div className="flex gap-2">
              {(
                [
                  ['cinematic', '🎬 سینمایی'],
                  ['third', '🎥 سوم‌شخص'],
                ] as const
              ).map(([c, label]) => (
                <button
                  key={c}
                  onClick={click(() => setCameraMode(c))}
                  className={`flex-1 rounded-xl border py-2 text-sm font-bold transition ${
                    cameraMode === c ? 'border-cyan-400/70 bg-cyan-400/10' : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.07]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="mt-2 text-[11px] leading-5 text-white/45">
              {cameraMode === 'cinematic'
                ? 'موقع کشیدن ماشه از چشم بازیکن مستقیم توی لوله نگاه می‌کنی.'
                : 'همیشه از بیرون و پشت اسلحه صحنه رو می‌بینی.'}
            </div>
          </div>
        </section>

        <button
          onClick={() => {
            audio.init();
            startGame();
          }}
          className="btn-blood fade-up rounded-2xl py-4 text-2xl font-black tracking-wide"
          style={{ animationDelay: '0.32s' }}
        >
          🔫 شروع بازی
        </button>

        <div className="fade-up text-center text-xs leading-7 text-white/40" style={{ animationDelay: '0.4s' }}>
          <span className="rounded-md border border-white/15 bg-white/5 px-1.5 py-0.5 font-mono text-white/70">Space</span> را نگه دار
          تا ماشه کشیده بشه ·{' '}
          <span className="rounded-md border border-white/15 bg-white/5 px-1.5 py-0.5 font-mono text-white/70">R</span> چرخاندن خشاب ·{' '}
          <span className="rounded-md border border-white/15 bg-white/5 px-1.5 py-0.5 font-mono text-white/70">C</span> دوربین
          <br />
          دستگاه رو بین بازیکن‌ها دست به دست کنید 🎮
        </div>
      </div>
    </div>
  );
}
