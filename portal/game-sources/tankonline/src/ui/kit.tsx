import type { ReactNode } from 'react';

/** Small, consistent building blocks shared by every screen. */

export function TankMark({ color = 'currentColor', size = 20 }: { color?: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M3 15h18v3H3z" fill={color} opacity=".85" />
      <circle cx="6.5" cy="18.5" r="1.8" fill={color} />
      <circle cx="12" cy="18.5" r="1.8" fill={color} />
      <circle cx="17.5" cy="18.5" r="1.8" fill={color} />
      <path d="M6 9h9l3 4H6z" fill={color} />
      <path d="M14 10.4h8" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function Button({
  children, onClick, variant = 'ghost', disabled, className = '', title,
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: 'primary' | 'ghost' | 'danger';
  disabled?: boolean;
  className?: string;
  title?: string;
}) {
  return (
    <button type="button" title={title} disabled={disabled} onClick={onClick} className={`btn btn-${variant} ${className}`}>
      {children}
    </button>
  );
}

export function IconButton({ children, onClick, label }: { children: ReactNode; onClick: () => void; label: string }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className="btn btn-ghost btn-icon">
      {children}
    </button>
  );
}

/** A selectable option with a title and (optionally) one short sentence. */
export function Choice({
  selected, onClick, title, desc, badge,
}: {
  selected: boolean; onClick: () => void; title: string; desc?: string; badge?: string;
}) {
  return (
    <button type="button" aria-pressed={selected} onClick={onClick} className="choice w-full p-3.5">
      <span className="flex items-center justify-between gap-2">
        <span className="font-bold text-[15px]">{title}</span>
        {badge && <span className="num text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-white/60">{badge}</span>}
      </span>
      {desc && <span className="block text-[12.5px] text-white/55 mt-1 leading-6">{desc}</span>}
    </button>
  );
}

export function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="space-y-2.5">
      <div>
        <h2 className="text-[13px] font-bold text-[#e8c46a]">{title}</h2>
        {hint && <p className="text-[12px] text-white/50 mt-0.5 leading-5">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

export function Segmented<T extends string | number>({
  value, options, onChange,
}: {
  value: T; options: { value: T; label: string }[]; onChange: (v: T) => void;
}) {
  return (
    <div className="grid gap-1 p-1 rounded-xl bg-black/40 border border-white/10" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map(o => (
        <button
          key={String(o.value)} type="button" onClick={() => onChange(o.value)} aria-pressed={o.value === value}
          className="py-2 rounded-lg text-[13px] font-bold transition-colors"
          style={{
            background: o.value === value ? '#e8c46a' : 'transparent',
            color: o.value === value ? '#17130a' : 'rgba(232,229,216,.7)',
          }}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Slider({
  label, value, min, max, onChange, hint,
}: {
  label: string; value: number; min: number; max: number; onChange: (n: number) => void; hint?: string;
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between mb-1">
        <label className="text-[13px] text-white/75">{label}</label>
        <span className="num text-lg font-bold text-[#e8c46a]">{value}</span>
      </div>
      <input
        type="range" min={min} max={max} value={value} disabled={min === max}
        onChange={e => onChange(+e.target.value)} className="w-full"
      />
      {hint && <p className="text-[12px] text-white/45 mt-1">{hint}</p>}
    </div>
  );
}

export function Bar({ value, color, height = 6 }: { value: number; color: string; height?: number }) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    <div className="w-full rounded-full overflow-hidden bg-white/10" style={{ height }}>
      <div className="h-full rounded-full transition-[width] duration-150" style={{ width: `${pct}%`, background: color }} />
    </div>
  );
}

export function Key({ children }: { children: ReactNode }) {
  return (
    <kbd className="num inline-block min-w-6 text-center px-1.5 py-0.5 rounded-md text-[11px] text-[#f0dda0] bg-black/50 border border-white/20">
      {children}
    </kbd>
  );
}

export function Modal({ children, onClose, title }: { children: ReactNode; onClose?: () => void; title?: string }) {
  return (
    <div
      className="absolute inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm fade-in"
      dir="rtl" onClick={onClose} role="dialog" aria-modal="true" aria-label={title}
    >
      <div className="surface w-full max-w-sm p-5 shadow-2xl" onClick={e => e.stopPropagation()}>
        {title && <h2 className="text-lg font-black mb-4">{title}</h2>}
        {children}
      </div>
    </div>
  );
}
