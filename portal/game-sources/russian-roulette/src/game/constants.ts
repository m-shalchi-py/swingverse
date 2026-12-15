export const TABLE_Y = 0.92; // height of the felt surface
export const TABLE_R = 2.0; // table radius
export const SEAT_R = 2.85; // distance of each seat from the table center
export const HEAD_Y = 1.5; // world height of a seated avatar's head
export const GUN_SCALE = 1.25;
export const GUN_AIM_Y = 1.42; // height of the gun while aiming
export const CHAMBERS = 6;
export const HOLD_TIME = 1.55; // seconds to fully squeeze the trigger
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;

export const PLAYER_COLORS = [
  '#ff3348',
  '#33c3ff',
  '#ffc933',
  '#59ff7a',
  '#c06bff',
  '#ff8a33',
  '#ff5fd2',
  '#f5f5f5',
];

export const DEFAULT_NAMES = ['آرش', 'سارا', 'کیان', 'نیلوفر', 'بهراد', 'مهسا'];

/** angle (radians) of seat i around the table */
export const seatAngle = (i: number, n: number) => Math.PI / 2 + (i / Math.max(1, n)) * Math.PI * 2;

/** unit direction (x, z) from table center toward seat i */
export const seatDir = (i: number, n: number): [number, number] => {
  const a = seatAngle(i, n);
  return [Math.cos(a), Math.sin(a)];
};

const faFormatterCache = new Map<number, Intl.NumberFormat>();
export const faNum = (n: number, digits = 0) => {
  let f = faFormatterCache.get(digits);
  if (!f) {
    f = new Intl.NumberFormat('fa-IR', { maximumFractionDigits: digits, minimumFractionDigits: digits });
    faFormatterCache.set(digits, f);
  }
  return f.format(n);
};

export const MODE_INFO = {
  classic: {
    title: 'کلاسیک',
    icon: '🎯',
    desc: 'خشاب فقط یک بار می‌چرخه؛ با هر شلیک خالی، احتمال مرگ بیشتر میشه.',
  },
  random: {
    title: 'شانس محض',
    icon: '🎲',
    desc: 'قبل از هر نوبت خشاب خودکار می‌چرخه. همیشه همون احتمال.',
  },
  tactical: {
    title: 'تاکتیکی',
    icon: '🧠',
    desc: 'هر بازیکن فقط یک بار در کل بازی حق چرخاندن خشاب داره. کی ازش استفاده می‌کنی؟',
  },
} as const;

export type WeaponType = 'revolver' | 'shotgun';

export const WEAPON_INFO = {
  revolver: {
    title: 'رولور',
    sub: 'کلاسیک · خشاب ۶ خانه',
    icon: '🔫',
    desc: 'هفت‌تیر دست‌ساز با خشاب گردان؛ صدای ریز و متالیک و ضربه‌ی تیز.',
    noun: 'گلوله',
    mag: 'خشاب',
    power: 1,
  },
  shotgun: {
    title: 'شات‌گان',
    sub: 'پمپی · لوله‌ی ۶ فشنگی',
    icon: '💥',
    desc: 'ساچمه‌زن پمپی؛ بلندتر، سنگین‌تر و با پس‌زدن شدید. هر نوبت یک بار پمپ میشه.',
    noun: 'فشنگ',
    mag: 'لوله',
    power: 1.7,
  },
} as const;

/** geometric / feel parameters of each weapon model */
export const WEAPON_SPEC = {
  revolver: { scale: 1.25, muzzleX: 0.6, muzzleY: 0.075, restY: 0.137, reach: 1.2, recoil: 1, flash: 1 },
  shotgun: { scale: 1.0, muzzleX: 1.16, muzzleY: 0.085, restY: 0.06, reach: 0.95, recoil: 1.7, flash: 1.5 },
} as const;
