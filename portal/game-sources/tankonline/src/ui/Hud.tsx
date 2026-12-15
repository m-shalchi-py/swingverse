import { useRef, useState, type ReactNode } from 'react';
import { Check, Copy, Volume2, VolumeX } from 'lucide-react';
import type { HudPlayer, HudState } from '../game/engine';
import { Bar, Button, IconButton, Key, Modal, TankMark } from './kit';

const TAUNTS = ['هدف رو بزن! 🎯', 'سپر دارم 🛡️', 'نیترو! ⚡', 'خوب زدی 🔥', 'عقب‌نشینی 🏳️'];
const BLUE = '#38bdf8';
const ORANGE = '#fb923c';

/* ------------------------------------------------------------------ */
/*  Center-screen aim marker + own-wreck message                        */
/* ------------------------------------------------------------------ */
function Reticle({ p, hit, left, width, label }: { p: HudPlayer; hit: number; left: string; width: string; label?: string }) {
  const c = p.locked ? '#ef4444' : '#f1eedf';
  return (
    <div className="pointer-events-none absolute inset-y-0 z-20" style={{ left, width }}>
      {label && (
        <div className="absolute left-1/2 top-3 -translate-x-1/2 rounded-md bg-black/60 px-2.5 py-1 text-[11px] font-bold" style={{ color: p.color }}>{label}</div>
      )}
      <div className="absolute left-1/2 top-[46%] -translate-x-1/2 -translate-y-1/2">
        <svg width="84" height="84" viewBox="0 0 84 84" aria-hidden>
          <circle cx="42" cy="42" r={p.locked ? 15 : 22} fill="none" stroke={c} strokeOpacity={p.locked ? 1 : 0.7} strokeWidth="1.6" strokeDasharray={p.locked ? '4 3' : undefined} className="transition-all duration-150" />
          <circle cx="42" cy="42" r="1.7" fill={c} />
          {[0, 90, 180, 270].map(a => (
            <line key={a} x1="42" y1="8" x2="42" y2="17" stroke={c} strokeWidth="1.8" transform={`rotate(${a} 42 42)`} />
          ))}
          {hit > 0.02 && [45, 135, 225, 315].map(a => (
            <line key={a} x1="42" y1="23" x2="42" y2="31" stroke="#f87171" strokeWidth="3" opacity={hit} transform={`rotate(${a} 42 42)`} />
          ))}
        </svg>
      </div>
      {!p.alive && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-red-950/40" dir="rtl">
          <div className="text-3xl font-black text-red-300">تانک منهدم شد</div>
          <div className="rounded-lg bg-black/60 px-4 py-1.5 text-[13px] text-white/85">
            بازگشت تا <b className="num text-amber-300">{Math.ceil(p.dead)}</b> ثانیه دیگر
          </div>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Own tank status: armor, reload, nitro                               */
/* ------------------------------------------------------------------ */
function StatusPanel({ p, target, label }: { p: HudPlayer; target?: number; label?: string }) {
  const hpColor = p.hp > 55 ? '#8bd450' : p.hp > 25 ? '#eab308' : '#ef4444';
  const ready = p.reload >= 1;
  return (
    <div className="hud-surface w-[min(92vw,340px)] px-3.5 py-3" dir="rtl">
      <div className="mb-2 flex items-center justify-between">
        <span className="flex min-w-0 items-center gap-2">
          <TankMark color={p.color} size={18} />
          <span className="truncate text-[13px] font-bold" style={{ color: p.color }}>{label ?? p.name}</span>
        </span>
        <span className="text-[12px] text-white/50">
          شکار <b className="num text-base text-[#e8c46a]">{p.kills}</b>
          {target !== undefined && <span className="text-white/35"> / {target}</span>}
        </span>
      </div>

      <div className="mb-1 flex justify-between text-[11px] text-white/55">
        <span>زره</span><span className="num" style={{ color: hpColor }}>{p.hp}%</span>
      </div>
      <Bar value={p.hp / 100} color={hpColor} height={9} />

      <div className="mt-2.5 grid grid-cols-2 gap-4 text-[11px] text-white/55">
        <div>
          <div className="mb-1 flex justify-between"><span>گلوله</span><span className={ready ? 'text-lime-300' : 'text-amber-300'}>{ready ? 'آماده' : '…'}</span></div>
          <Bar value={p.reload} color={ready ? '#a3e635' : '#eab308'} />
        </div>
        <div>
          <div className="mb-1 flex justify-between"><span>نیترو</span><span className="num text-sky-300">{Math.round(p.boost * 100)}</span></div>
          <Bar value={p.boost} color={BLUE} />
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Top-center match chip                                               */
/* ------------------------------------------------------------------ */
function MatchChip({ hud }: { hud: HudState }) {
  const isPvp = hud.mode === 'pvp';
  const label = isPvp ? 'دو نفره' : hud.rules === 'coop' ? 'همکاری' : hud.rules === 'teams' ? 'تیمی' : 'همه علیه همه';
  return (
    <div className="hud-surface flex items-center gap-3 px-4 py-1.5 text-[12px]" dir="rtl">
      <span className="text-white/60">{label}</span>
      {isPvp ? (
        <span className="num text-sm font-bold">
          <span style={{ color: hud.players[0]?.color }}>{hud.players[0]?.kills}</span>
          <span className="mx-1 text-white/30">:</span>
          <span style={{ color: hud.players[1]?.color }}>{hud.players[1]?.kills}</span>
        </span>
      ) : hud.rules === 'ffa' ? (
        <span className="text-white/60">هدف <b className="num text-[#e8c46a]">{hud.winScore}</b> شکار</span>
      ) : (
        <span className="num text-sm font-bold">
          <span style={{ color: BLUE }}>{hud.teamScores[0]}</span>
          <span className="mx-1 text-white/30">:</span>
          <span style={{ color: ORANGE }}>{hud.teamScores[1]}</span>
          <span className="mr-2 text-[11px] font-normal text-white/35">/ {hud.winScore}</span>
        </span>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Scoreboard (hold Tab)                                               */
/* ------------------------------------------------------------------ */
function Scoreboard({ hud }: { hud: HudState }) {
  const rows = hud.players.filter(p => p.active).sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
  return (
    <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center p-4 fade-in" dir="rtl">
      <div className="surface w-full max-w-md p-4 shadow-2xl">
        <h2 className="mb-3 text-base font-black">جدول امتیاز</h2>
        <div className="mb-1 grid grid-cols-[1fr_44px_44px] px-2 text-[11px] text-white/40">
          <span>بازیکن</span><span className="text-center">شکار</span><span className="text-center">مرگ</span>
        </div>
        <ul className="space-y-1">
          {rows.map(p => (
            <li key={p.idx} className="grid grid-cols-[1fr_44px_44px] items-center rounded-lg px-2 py-1.5" style={{ background: p.isLocal ? 'rgba(232,196,106,.12)' : 'rgba(255,255,255,.03)', opacity: p.alive ? 1 : 0.55 }}>
              <span className="flex min-w-0 items-center gap-2">
                <span className="h-4 w-1.5 shrink-0 rounded-sm" style={{ background: p.color }} />
                <span className="truncate text-[13px] font-bold">{p.name}</span>
                {p.isBot && <span className="rounded bg-white/10 px-1 text-[10px] text-white/55">بات</span>}
                {hud.mode === 'online' && !p.isBot && !p.connected && <span className="rounded bg-white/10 px-1 text-[10px] text-white/55">قطع</span>}
                {hud.rules !== 'ffa' && (
                  <span className="rounded px-1 text-[10px]" style={{ color: p.team === 0 ? BLUE : ORANGE, background: p.team === 0 ? 'rgba(56,189,248,.14)' : 'rgba(251,146,60,.14)' }}>
                    {hud.rules === 'coop' ? (p.team === 0 ? 'ما' : 'دشمن') : p.team === 0 ? 'آبی' : 'سرخ'}
                  </span>
                )}
              </span>
              <span className="num text-center text-sm font-bold text-[#e8c46a]">{p.kills}</span>
              <span className="num text-center text-sm text-white/55">{p.deaths}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Overlays: help · menu · victory · connection lost                   */
/* ------------------------------------------------------------------ */
export function HelpSheet({ onClose }: { onClose: () => void }) {
  const rows: [string, ReactNode][] = [
    ['حرکت', <><Key>W</Key> <Key>A</Key> <Key>S</Key> <Key>D</Key></>],
    ['هدف‌گیری', <span className="text-[12px] text-white/70">ماوس (چپ/راست برجک، بالا/پایین لوله)</span>],
    ['شلیک', <><Key>کلیک</Key> <Key>Space</Key></>],
    ['نیترو', <><Key>Shift</Key> <Key>کلیک راست</Key></>],
    ['جدول امتیاز', <><Key>Tab</Key> <span className="text-[12px] text-white/50">نگه دارید</span></>],
    ['منو', <Key>Esc</Key>],
  ];
  return (
    <Modal title="راهنمای کنترل" onClose={onClose}>
      <ul className="mb-4 space-y-2.5">
        {rows.map(([k, v]) => (
          <li key={k} className="flex items-center justify-between gap-3 text-[13px]">
            <span className="text-white/70">{k}</span><span className="flex items-center gap-1">{v}</span>
          </li>
        ))}
      </ul>
      <p className="mb-4 text-[12px] leading-6 text-white/45">دو نفره: بازیکن ۱ با WASD و Space؛ بازیکن ۲ با جهت‌نماها و Enter (برجک: ، و .).</p>
      <Button variant="primary" className="w-full" onClick={onClose}>متوجه شدم</Button>
    </Modal>
  );
}

export function PauseMenu({
  isOnline, muted, onResume, onHelp, onSound, onLeave,
}: {
  isOnline: boolean; muted: boolean; onResume: () => void; onHelp: () => void; onSound: () => void; onLeave: () => void;
}) {
  return (
    <Modal title="منو" onClose={onResume}>
      <div className="space-y-2">
        <Button variant="primary" className="w-full" onClick={onResume}>ادامهٔ بازی</Button>
        <Button className="w-full" onClick={onHelp}>راهنمای کنترل</Button>
        <Button className="w-full" onClick={onSound}>{muted ? 'روشن کردن صدا' : 'قطع صدا'}</Button>
        <Button variant="danger" className="w-full" onClick={onLeave}>خروج به منوی اصلی</Button>
      </div>
      {isOnline && <p className="mt-3 text-[12px] text-white/45">بازی آنلاین هنگام باز بودن منو متوقف نمی‌شود.</p>}
    </Modal>
  );
}

function victoryTitle(hud: HudState, localSlot: number) {
  const w = hud.winner ?? 0;
  if (hud.rules === 'coop') return hud.winnerTeam === 0 ? 'پیروزی! بات‌ها شکست خوردند' : 'بات‌ها پیروز شدند';
  if (hud.rules === 'teams') return hud.winnerTeam === 0 ? 'تیم آبی پیروز شد' : 'تیم سرخ پیروز شد';
  if (hud.mode === 'pvp') return `بازیکن ${w === 0 ? '۱' : '۲'} پیروز شد`;
  return w === localSlot ? 'پیروزی!' : `${hud.players[w]?.name ?? ''} پیروز شد`;
}

function Victory({ hud, localSlot, onAgain, onLeave }: { hud: HudState; localSlot: number; onAgain: () => void; onLeave: () => void }) {
  const w = hud.winner ?? 0;
  const color = hud.winnerTeam === 0 ? BLUE : hud.winnerTeam === 1 ? ORANGE : hud.players[w]?.color ?? '#e8c46a';
  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm fade-in" dir="rtl">
      <div className="surface w-full max-w-sm p-6 text-center shadow-2xl">
        <h1 className="text-3xl font-black" style={{ color }}>{victoryTitle(hud, localSlot)}</h1>
        <p className="mt-2 text-[13px] text-white/55">{hud.mapName}</p>
        <div className="mt-6 space-y-2">
          {hud.isAuthority
            ? <Button variant="primary" className="w-full" onClick={onAgain}>نبرد دوباره</Button>
            : <p className="rounded-lg bg-white/5 px-3 py-2.5 text-[13px] text-white/60">منتظر میزبان برای نبرد دوباره…</p>}
          <Button className="w-full" onClick={onLeave}>بازگشت به منو</Button>
        </div>
      </div>
    </div>
  );
}

export function ConnectionLost({ busy, message, onRetry, onLeave }: { busy: boolean; message: string; onRetry: () => void; onLeave: () => void }) {
  return (
    <Modal title="ارتباط قطع شد">
      <p className="mb-4 text-[13px] leading-7 text-white/65">جایگاه و تانک شما محفوظ است و بات کنترل آن را نمی‌گیرد. برای ادامه دوباره وصل شوید.</p>
      {message && <p className="mb-3 text-[12px] text-white/45">{message}</p>}
      <div className="flex gap-2">
        <Button variant="primary" className="flex-1" disabled={busy} onClick={onRetry}>{busy ? 'در حال اتصال…' : 'اتصال دوباره'}</Button>
        <Button onClick={onLeave}>منو</Button>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/*  HUD root                                                            */
/* ------------------------------------------------------------------ */
export interface HudProps {
  hud: HudState;
  localSlot: number;
  roomCode: string;
  muted: boolean;
  showBoard: boolean;
  showHint: boolean;
  copied: boolean;
  onCopyCode: () => void;
  onToggleSound: () => void;
  onOpenMenu: () => void;
  onTaunt: (text: string) => void;
  onAgain: () => void;
  onLeave: () => void;
  attachRadar: (cv: HTMLCanvasElement | null) => void;
}

export function Hud(p: HudProps) {
  const { hud, localSlot } = p;
  const isPvp = hud.mode === 'pvp';
  const isOnline = hud.mode === 'online';
  const me = hud.players[isPvp ? 0 : localSlot];
  const [chatOpen, setChatOpen] = useState(false);

  // Kill-feed lines disappear on their own after a few seconds.
  const seen = useRef(new Map<number, number>());
  const now = Date.now();
  for (const f of hud.feed) if (!seen.current.has(f.id)) seen.current.set(f.id, now);
  const feed = hud.feed.filter(f => now - (seen.current.get(f.id) ?? now) < 6000).slice(-4);

  const target = hud.rules === 'ffa' ? hud.winScore : undefined;

  return (
    <>
      {/* floating damage numbers */}
      {hud.floaters.map(f => (
        <div key={f.id} className="pointer-events-none absolute z-20 font-black"
          style={{ left: f.x, top: f.y, color: f.color, opacity: f.o, transform: `translate(-50%,-50%) scale(${f.s})`, fontSize: f.text.length > 8 ? 14 : 18, textShadow: '0 2px 8px rgba(0,0,0,.9)' }}>
          {f.text}
        </div>
      ))}

      {isPvp && <div className="pointer-events-none absolute inset-y-0 left-1/2 z-20 w-[3px] -translate-x-1/2 bg-black/85" />}

      {isPvp ? (
        <>
          {hud.players[0] && <Reticle p={hud.players[0]} hit={hud.hitMarks[0] ?? 0} left="0" width="50%" label="بازیکن ۱" />}
          {hud.players[1] && <Reticle p={hud.players[1]} hit={hud.hitMarks[1] ?? 0} left="50%" width="50%" label="بازیکن ۲" />}
        </>
      ) : me ? (
        <Reticle p={me} hit={hud.hitMark} left="0" width="100%" />
      ) : null}

      {/* top-center: match chip */}
      <div className="absolute left-1/2 top-3 z-30 -translate-x-1/2"><MatchChip hud={hud} /></div>

      {/* top-left: room + feed */}
      <div className="pointer-events-none absolute left-3 top-3 z-30 flex flex-col items-start gap-2" dir="rtl">
        {isOnline && p.roomCode && (
          <button type="button" onClick={p.onCopyCode} title="کپی کد اتاق" className="hud-surface pointer-events-auto flex items-center gap-2 px-3 py-1.5 text-[12px]">
            <span className="text-white/50">کد اتاق</span>
            <span className="num font-bold tracking-widest text-[#f0dda0]" dir="ltr">{p.roomCode}</span>
            {p.copied ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} className="text-white/40" />}
            <span className={`num text-[11px] ${hud.ping < 90 ? 'text-emerald-400' : hud.ping < 180 ? 'text-amber-400' : 'text-red-400'}`}>{hud.ping}ms</span>
          </button>
        )}
        <ul className="space-y-1">
          {feed.map(f => (
            <li key={f.id} className="fade-in rounded-md border-r-2 bg-black/60 px-2.5 py-1 text-[12px]" style={{ borderColor: f.color }}>{f.text}</li>
          ))}
        </ul>
      </div>

      {/* top-right: controls + radar */}
      <div className="absolute right-3 top-3 z-30 flex flex-col items-end gap-2">
        <div className="flex gap-2">
          {isOnline && <IconButton label="پیام سریع" onClick={() => setChatOpen(o => !o)}>💬</IconButton>}
          <IconButton label={p.muted ? 'روشن کردن صدا' : 'قطع صدا'} onClick={p.onToggleSound}>
            {p.muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
          </IconButton>
          <IconButton label="منو (Esc)" onClick={p.onOpenMenu}>☰</IconButton>
        </div>
        {chatOpen && isOnline && (
          <div className="hud-surface flex flex-col gap-1 p-1.5" dir="rtl">
            {TAUNTS.map(t => (
              <button key={t} type="button" onClick={() => { p.onTaunt(t); setChatOpen(false); }}
                className="rounded-md px-3 py-1.5 text-right text-[12px] text-white/80 hover:bg-white/10">{t}</button>
            ))}
          </div>
        )}
        {!isPvp && (
          <div className="hud-surface p-1.5">
            <canvas ref={p.attachRadar} width={150} height={150} className="block h-[150px] w-[150px]" />
          </div>
        )}
      </div>

      {/* bottom: own status */}
      {isPvp ? (
        <>
          {hud.players[0] && <div className="absolute bottom-3 left-1/4 z-30 -translate-x-1/2"><StatusPanel p={hud.players[0]} label="بازیکن ۱" /></div>}
          {hud.players[1] && <div className="absolute bottom-3 left-3/4 z-30 -translate-x-1/2"><StatusPanel p={hud.players[1]} label="بازیکن ۲" /></div>}
        </>
      ) : me ? (
        <div className="absolute bottom-3 left-1/2 z-30 -translate-x-1/2"><StatusPanel p={me} target={target} /></div>
      ) : null}

      {/* one-time hint */}
      <div className={`pointer-events-none absolute bottom-[132px] left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-md bg-black/55 px-3 py-1.5 text-[11px] text-white/65 transition-opacity duration-1000 ${p.showHint && !isPvp ? 'opacity-100' : 'opacity-0'}`} dir="rtl">
        <Key>W</Key><Key>A</Key><Key>S</Key><Key>D</Key> حرکت · ماوس هدف‌گیری · کلیک شلیک · <Key>Shift</Key> نیترو · <Key>Tab</Key> جدول · <Key>Esc</Key> منو
      </div>

      {/* feedback */}
      <div className="pointer-events-none absolute inset-0 z-10 transition-opacity duration-200"
        style={{ opacity: hud.damageFlash * 0.6, background: 'radial-gradient(circle, transparent 45%, rgba(220,38,38,.55) 100%)' }} />
      {me && me.alive && me.hp < 30 && (
        <div className="pointer-events-none absolute inset-0 z-10 animate-pulse" style={{ boxShadow: 'inset 0 0 150px rgba(220,38,38,.4)' }} />
      )}

      {p.showBoard && <Scoreboard hud={hud} />}
      {hud.winner !== null && <Victory hud={hud} localSlot={localSlot} onAgain={p.onAgain} onLeave={p.onLeave} />}
    </>
  );
}
