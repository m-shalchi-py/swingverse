import { useGame } from '../game/store';
import { faNum } from '../game/constants';
import { audio } from '../game/audio';

export function GameOver() {
  const players = useGame((s) => s.players);
  const winner = useGame((s) => s.winner);
  const round = useGame((s) => s.round);
  const w = winner !== null && winner >= 0 ? players[winner] : null;

  const ranking = [...players].sort((a, b) => {
    if (a.alive !== b.alive) return a.alive ? -1 : 1;
    return (b.deathRound ?? 0) - (a.deathRound ?? 0);
  });

  return (
    <div className="pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-between gap-4 overflow-y-auto p-4 sm:p-8">
      <div className="winner-pop mt-2 text-center">
        <div className="float-y text-6xl">🏆</div>
        <div className="mt-2 text-sm font-bold tracking-[0.5em] text-amber-200/70">آخرین بازمانده</div>
        <div className="gold-text max-w-[92vw] break-words text-5xl font-black leading-tight sm:text-8xl">{w?.name ?? '—'}</div>
        <div className="mt-1 text-white/60">بعد از {faNum(round)} بار کشیدن ماشه، فقط او زنده از پشت میز بلند شد.</div>
      </div>

      <div className="glass fade-up pointer-events-auto w-full max-w-lg rounded-3xl p-5" style={{ animationDelay: '0.8s' }}>
        <h3 className="mb-3 text-center font-extrabold text-white/80">جدول نهایی</h3>
        <div className="flex flex-col gap-2">
          {ranking.map((p, i) => (
            <div
              key={p.id}
              className="flex items-center gap-3 rounded-xl border px-3 py-2"
              style={{
                borderColor: i === 0 ? 'rgba(255,211,107,0.5)' : 'rgba(255,255,255,0.06)',
                background: i === 0 ? 'rgba(255,200,80,0.08)' : 'rgba(255,255,255,0.03)',
              }}
            >
              <span className="w-7 text-center text-lg font-black">{i === 0 ? '👑' : faNum(i + 1)}</span>
              <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: p.color, boxShadow: `0 0 8px ${p.color}` }} />
              <span className="min-w-0 flex-1 truncate font-extrabold">{p.name}</span>
              <span className="text-xs text-white/50">✓ {faNum(p.survived)} شلیک خالی</span>
              <span className="w-24 text-left text-xs font-bold">
                {p.alive ? (
                  <span className="text-amber-300">زنده موند</span>
                ) : (
                  <span className="text-red-300/80">💀 شلیک {faNum(p.deathRound ?? 0)}</span>
                )}
              </span>
            </div>
          ))}
        </div>
        <div className="mt-4 flex gap-3">
          <button
            onClick={() => {
              audio.ui();
              useGame.getState().playAgain();
            }}
            className="btn-blood flex-1 rounded-2xl py-3 text-lg font-black"
          >
            🔁 یک دست دیگه
          </button>
          <button
            onClick={() => {
              audio.ui();
              useGame.getState().toMenu();
            }}
            className="flex-1 rounded-2xl border border-white/15 bg-white/5 py-3 text-lg font-black transition hover:bg-white/10"
          >
            🏠 منوی اصلی
          </button>
        </div>
      </div>
    </div>
  );
}
