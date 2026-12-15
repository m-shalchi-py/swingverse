import type { ReactNode } from 'react';
import { Bot, Users, Globe, Volume2, VolumeX, Info, Copy, Check, Share2 } from 'lucide-react';
import type { Difficulty, Mode } from '../game/engine';
import type { GameSettings, MatchRules, RosterEntry } from '../game/network';
import { MAP_NAMES, MapId } from '../game/world';
import { Button, Choice, IconButton, Key, Section, Segmented, Slider, TankMark } from './kit';

export interface SetupState {
  mapId: MapId;
  rules: MatchRules;
  humanSlots: number;
  botCount: number;
  teamSize: number;
  difficulty: Difficulty;
}
type Patch = (p: Partial<SetupState>) => void;

const RULE_OPTIONS: { value: MatchRules; label: string }[] = [
  { value: 'ffa', label: 'همه علیه همه' },
  { value: 'teams', label: 'تیمی' },
  { value: 'coop', label: 'همکاری علیه بات' },
];
const RULE_HELP: Record<MatchRules, string> = {
  ffa: 'هر بازیکن برای خودش می‌جنگد؛ اولین نفری که به هدف برسد برنده است.',
  teams: 'دو تیم آبی و سرخ. شلیک به هم‌تیمی اثر ندارد و مجموع شکار تیم حساب می‌شود.',
  coop: 'همهٔ بازیکن‌ها یک تیم‌اند و فقط بات‌ها دشمن هستند.',
};
const MAP_INFO: Record<MapId, string> = {
  plains: 'دشت باز با مخازن سوخت',
  base: 'کوچه‌های بتنی و ساختمان‌ها',
  valley: 'دو رشته‌کوه و سه گذرگاه',
};

export function rulesTitle(rules: MatchRules, teamSize: number) {
  return rules === 'ffa' ? 'همه علیه همه' : rules === 'teams' ? `تیمی ${teamSize}v${teamSize}` : 'همکاری علیه بات';
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/* ------------------------------------------------------------------ */
/*  Page shell: one column, back button, sticky action bar              */
/* ------------------------------------------------------------------ */
function Shell({
  title, subtitle, onBack, children, footer,
}: {
  title: string; subtitle?: string; onBack?: () => void; children: ReactNode; footer?: ReactNode;
}) {
  return (
    <div className="menu-bg absolute inset-0 overflow-y-auto" dir="rtl">
      <div className="mx-auto flex min-h-full max-w-xl flex-col px-4">
        <header className="flex items-center gap-3 py-5">
          {onBack && (
            <button type="button" onClick={onBack} aria-label="بازگشت" className="btn btn-ghost btn-icon text-lg">→</button>
          )}
          <div>
            <h1 className="text-xl font-black">{title}</h1>
            {subtitle && <p className="mt-0.5 text-[13px] text-white/50">{subtitle}</p>}
          </div>
        </header>
        <main className="flex-1 space-y-6 pb-6 fade-in">{children}</main>
        {footer && (
          <div className="sticky bottom-0 -mx-4 border-t border-white/10 bg-[#0a0d0a]/95 px-4 py-3 backdrop-blur">{footer}</div>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  1 · Home                                                            */
/* ------------------------------------------------------------------ */
function ModeTile({ icon, title, desc, onClick }: { icon: ReactNode; title: string; desc: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="choice flex flex-col gap-3 p-5 text-right">
      <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#e8c46a]/12 text-[#e8c46a]">{icon}</span>
      <span>
        <span className="block text-lg font-black">{title}</span>
        <span className="mt-1 block text-[13px] leading-6 text-white/55">{desc}</span>
      </span>
    </button>
  );
}

export function HomeScreen({
  onSolo, onLocal, onOnline, onHelp, muted, onSound,
}: {
  onSolo: () => void; onLocal: () => void; onOnline: () => void; onHelp: () => void; muted: boolean; onSound: () => void;
}) {
  return (
    <div className="menu-bg absolute inset-0 overflow-y-auto" dir="rtl">
      <div className="mx-auto flex min-h-full max-w-4xl flex-col px-4">
        <div className="flex justify-end gap-2 pt-4">
          <IconButton label={muted ? 'روشن کردن صدا' : 'قطع صدا'} onClick={onSound}>
            {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </IconButton>
          <IconButton label="راهنمای کنترل" onClick={onHelp}><Info size={18} /></IconButton>
        </div>

        <div className="flex flex-1 flex-col justify-center py-8 fade-in">
          <div className="mb-10 text-center">
            <div className="inline-flex"><TankMark color="#e8c46a" size={46} /></div>
            <h1 className="mt-3 text-4xl font-black md:text-5xl">نبرد تانک‌ها</h1>
            <p className="mt-2 text-white/55">نبرد سه‌بعدی تانک تا ۱۰ بازیکن</p>
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            <ModeTile icon={<Bot size={22} />} title="تک‌نفره" desc="مقابل تانک‌های هوش مصنوعی بجنگید." onClick={onSolo} />
            <ModeTile icon={<Users size={22} />} title="دو نفره" desc="دو بازیکن روی یک سیستم، صفحهٔ دوتکه." onClick={onLocal} />
            <ModeTile icon={<Globe size={22} />} title="آنلاین" desc="با کد یا لینک اتاق، تا ۱۰ بازیکن." onClick={onOnline} />
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  2 · Match setup (solo · local · online host)                        */
/* ------------------------------------------------------------------ */
function Counts({ s, patch, solo }: { s: SetupState; patch: Patch; solo: boolean }) {
  if (s.rules === 'teams') {
    const total = s.teamSize * 2;
    const humans = clamp(s.humanSlots, 2, total);
    return (
      <div className="space-y-4">
        <Segmented
          value={s.teamSize}
          onChange={n => patch({ teamSize: n, humanSlots: Math.min(s.humanSlots, n * 2) })}
          options={[1, 2, 3, 4, 5].map(n => ({ value: n, label: `${n}v${n}` }))}
        />
        {solo ? (
          <p className="text-[13px] leading-6 text-white/55">شما در تیم آبی هستید؛ بقیهٔ تانک‌ها (هم‌تیمی و دشمن) بات‌اند.</p>
        ) : (
          <Slider
            label="تعداد بازیکن‌های واقعی" value={humans} min={2} max={total} onChange={n => patch({ humanSlots: n })}
            hint={`${total - humans} بات · ${humans} جایگاه بازیکن`}
          />
        )}
      </div>
    );
  }

  if (s.rules === 'coop') {
    const maxH = solo ? 1 : 6;
    const h = solo ? 1 : clamp(s.humanSlots, 1, maxH);
    const maxB = 10 - h;
    const b = clamp(s.botCount, 1, maxB);
    return (
      <div className="space-y-4">
        {!solo && (
          <Slider
            label="تعداد بازیکن‌های واقعی" value={h} min={1} max={maxH}
            onChange={n => patch({ humanSlots: n, botCount: clamp(s.botCount, 1, 10 - n) })}
          />
        )}
        <Slider label="تعداد بات دشمن" value={b} min={1} max={maxB} onChange={n => patch({ botCount: n })} />
      </div>
    );
  }

  const maxH = solo ? 1 : 8;
  const h = solo ? 1 : clamp(s.humanSlots, 2, maxH);
  const maxB = 10 - h;
  const minB = solo ? 1 : 0;
  const b = clamp(s.botCount, minB, maxB);
  return (
    <div className="space-y-4">
      {!solo && (
        <Slider
          label="تعداد بازیکن‌های واقعی" value={h} min={2} max={maxH}
          onChange={n => patch({ humanSlots: n, botCount: clamp(s.botCount, 0, 10 - n) })}
        />
      )}
      <Slider
        label="تعداد بات" value={b} min={minB} max={maxB} onChange={n => patch({ botCount: n })}
        hint={b === 0 ? 'بدون بات؛ فقط بازیکن‌های واقعی' : undefined}
      />
    </div>
  );
}

export function SetupScreen({
  mode, s, patch, preview, onBack, onStart, startLabel,
}: {
  mode: Mode; s: SetupState; patch: Patch; preview: GameSettings; onBack: () => void; onStart: () => void; startLabel: string;
}) {
  const solo = mode === 'bot';
  const local = mode === 'pvp';
  const title = local ? 'دو نفره روی یک سیستم' : solo ? 'تک‌نفره' : 'ساخت اتاق';
  const summary = local
    ? '۲ بازیکن · صفحهٔ دوتکه'
    : `${preview.players} تانک · ${preview.humanSlots} بازیکن · ${preview.botCount} بات`;

  return (
    <Shell
      title={title}
      subtitle={local ? 'فقط نقشه را انتخاب کنید' : solo ? 'قوانین و تعداد بات‌ها را تعیین کنید' : 'تنظیمات اتاق را مشخص کنید'}
      onBack={onBack}
      footer={
        <div className="flex items-center gap-3">
          <p className="flex-1 text-[13px] leading-6 text-white/60">{summary}</p>
          <Button variant="primary" className="min-w-36" onClick={onStart}>{startLabel}</Button>
        </div>
      }
    >
      {!local && (
        <Section title="قوانین">
          <Segmented value={s.rules} options={RULE_OPTIONS} onChange={rules => patch({ rules })} />
          <p className="text-[13px] leading-6 text-white/55">{RULE_HELP[s.rules]}</p>
        </Section>
      )}

      {!local && (
        <Section title="تعداد">
          <Counts s={s} patch={patch} solo={solo} />
        </Section>
      )}

      <Section title="نقشه">
        <div className="grid gap-2 sm:grid-cols-3">
          {(['plains', 'base', 'valley'] as MapId[]).map(m => (
            <Choice key={m} selected={s.mapId === m} onClick={() => patch({ mapId: m })} title={MAP_NAMES[m]} desc={MAP_INFO[m]} />
          ))}
        </div>
      </Section>

      {!local && preview.botCount > 0 && (
        <Section title="سختی بات‌ها">
          <Segmented
            value={s.difficulty} onChange={difficulty => patch({ difficulty })}
            options={[{ value: 'easy', label: 'آسان' }, { value: 'normal', label: 'معمولی' }, { value: 'hard', label: 'سخت' }]}
          />
        </Section>
      )}

      {local && (
        <Section title="کنترل‌ها">
          <div className="surface space-y-2 p-4 text-[13px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-white/70">بازیکن ۱ (چپ)</span>
              <span className="flex items-center gap-1"><Key>W</Key><Key>A</Key><Key>S</Key><Key>D</Key><span className="text-white/40">· شلیک</span><Key>Space</Key></span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-white/70">بازیکن ۲ (راست)</span>
              <span className="flex items-center gap-1"><Key>←</Key><Key>↑</Key><Key>↓</Key><Key>→</Key><span className="text-white/40">· شلیک</span><Key>Enter</Key></span>
            </div>
          </div>
        </Section>
      )}
    </Shell>
  );
}

/* ------------------------------------------------------------------ */
/*  3 · Online: create or join                                          */
/* ------------------------------------------------------------------ */
export function OnlineScreen({
  tab, setTab, name, setName, code, setCode, onCreate, onJoin, onBack, message,
}: {
  tab: 'create' | 'join'; setTab: (t: 'create' | 'join') => void;
  name: string; setName: (n: string) => void;
  code: string; setCode: (c: string) => void;
  onCreate: () => void; onJoin: () => void; onBack: () => void; message: string;
}) {
  return (
    <Shell title="آنلاین" subtitle="اتاق بسازید یا با کد وارد شوید" onBack={onBack}>
      <Segmented
        value={tab} onChange={setTab}
        options={[{ value: 'create', label: 'ساخت اتاق' }, { value: 'join', label: 'ورود با کد' }]}
      />

      <Section title="نام شما">
        <input className="field" value={name} maxLength={16} onChange={e => setName(e.target.value)} placeholder="مثلاً فرمانده" />
      </Section>

      {tab === 'create' ? (
        <div className="space-y-3">
          <p className="text-[13px] leading-6 text-white/55">در مرحلهٔ بعد قوانین، تعداد بازیکن و نقشه را انتخاب می‌کنید و کد اتاق را برای دوستانتان می‌فرستید.</p>
          <Button variant="primary" className="w-full" onClick={onCreate}>ادامه</Button>
        </div>
      ) : (
        <Section title="کد اتاق">
          <input
            className="field num text-center text-lg tracking-[0.4em]" dir="ltr" maxLength={6} placeholder="A8B2X"
            value={code} onChange={e => setCode(e.target.value.toUpperCase())}
          />
          <Button variant="primary" className="w-full" disabled={code.trim().length < 4} onClick={onJoin}>ورود به اتاق</Button>
        </Section>
      )}

      {message && <p className="fade-in rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-[13px] text-amber-200">{message}</p>}
    </Shell>
  );
}

/* ------------------------------------------------------------------ */
/*  4 · Lobby                                                           */
/* ------------------------------------------------------------------ */
export function LobbyScreen({
  roomCode, roster, settings, isHost, canStart, onStart, onLeave, onCopy, copied, message,
}: {
  roomCode: string; roster: RosterEntry[]; settings: GameSettings | null; isHost: boolean; canStart: boolean;
  onStart: () => void; onLeave: () => void; onCopy: (k: 'code' | 'link') => void; copied: '' | 'code' | 'link'; message: string;
}) {
  const seats = settings?.humanSlots ?? 2;
  const online = roster.filter(r => r.online).length;
  return (
    <Shell
      title="لابی"
      subtitle={settings ? `${rulesTitle(settings.rules, settings.teamSize)} · ${MAP_NAMES[settings.map]} · ${settings.botCount} بات` : undefined}
      footer={
        <div className="flex items-center gap-3">
          {isHost ? (
            <Button variant="primary" className="flex-1" disabled={!canStart} onClick={onStart}>شروع نبرد</Button>
          ) : (
            <p className="flex flex-1 items-center gap-2 text-[13px] text-amber-200">
              <span className="h-2 w-2 animate-pulse rounded-full bg-amber-300" /> منتظر شروع میزبان…
            </p>
          )}
          <Button variant="ghost" onClick={onLeave}>خروج</Button>
        </div>
      }
    >
      <Section title="کد اتاق" hint="این کد یا لینک را برای دوستانتان بفرستید.">
        <div className="surface flex items-center justify-between gap-3 p-4">
          <span className="num text-3xl font-bold tracking-[0.3em] text-[#e8c46a]" dir="ltr">{roomCode}</span>
          <div className="flex gap-2">
            <Button onClick={() => onCopy('code')}>{copied === 'code' ? <><Check size={16} /> کپی شد</> : <><Copy size={16} /> کد</>}</Button>
            <Button onClick={() => onCopy('link')}>{copied === 'link' ? <><Check size={16} /> کپی شد</> : <><Share2 size={16} /> لینک</>}</Button>
          </div>
        </div>
      </Section>

      <Section title={`بازیکن‌ها (${online}/${seats})`} hint="جایگاه هر بازیکن تا پایان بازی برای خودش محفوظ می‌ماند.">
        <ul className="space-y-1.5">
          {Array.from({ length: seats }).map((_, i) => {
            const p = roster.find(r => r.index === i);
            const team = !settings || settings.rules === 'ffa' ? -1 : settings.rules === 'coop' ? 0 : i % 2;
            return (
              <li key={i} className="surface flex items-center gap-3 px-3.5 py-2.5">
                <span className="num w-5 text-center text-[12px] text-white/40">{i + 1}</span>
                <span className={p ? 'flex-1 truncate font-bold' : 'flex-1 text-white/35'}>{p ? p.name : 'جای خالی'}</span>
                {team >= 0 && (
                  <span className="rounded px-2 py-0.5 text-[11px]" style={{ background: team === 0 ? 'rgba(56,189,248,.16)' : 'rgba(251,146,60,.16)', color: team === 0 ? '#7dd3fc' : '#fdba74' }}>
                    {settings?.rules === 'coop' ? 'ما' : team === 0 ? 'آبی' : 'سرخ'}
                  </span>
                )}
                {i === 0 && <span className="text-[11px] text-[#e8c46a]">میزبان</span>}
                {p && !p.online && <span className="text-[11px] text-white/45">قطع</span>}
              </li>
            );
          })}
        </ul>
      </Section>

      {isHost && !canStart && (
        <p className="text-[13px] text-white/55">برای شروع حداقل یک بازیکن دیگر باید وارد شود.</p>
      )}
      {message && <p className="text-[13px] text-amber-200">{message}</p>}
    </Shell>
  );
}

/* ------------------------------------------------------------------ */
/*  5 · Connecting                                                      */
/* ------------------------------------------------------------------ */
export function ConnectingScreen({ message, onCancel }: { message: string; onCancel: () => void }) {
  return (
    <Shell title="در حال اتصال">
      <div className="surface flex flex-col items-center gap-4 p-8 text-center">
        <div className="h-12 w-12 animate-spin rounded-full border-2 border-[#e8c46a]/30 border-t-[#e8c46a]" />
        <p className="text-[14px] leading-7 text-white/70">{message || 'لطفاً صبر کنید…'}</p>
        <Button onClick={onCancel}>انصراف</Button>
      </div>
    </Shell>
  );
}
