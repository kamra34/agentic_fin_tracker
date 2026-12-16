/**
 * Money and dates as text. Written by hand rather than with Intl, so every
 * phone shows exactly the same thing.
 */
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

type Currency = { symbol: string; after: boolean; group: string; decimal: string };
const SPACE = " ";
const CURRENCIES: Record<string, Currency> = {
  SEK: { symbol: "kr", after: true, group: SPACE, decimal: "," },
  NOK: { symbol: "kr", after: true, group: SPACE, decimal: "," },
  DKK: { symbol: "kr", after: true, group: ".", decimal: "," },
  EUR: { symbol: "€", after: false, group: ",", decimal: "." },
  USD: { symbol: "$", after: false, group: ",", decimal: "." },
  GBP: { symbol: "£", after: false, group: ",", decimal: "." },
  CHF: { symbol: "Fr", after: true, group: "’", decimal: "." },
  CAD: { symbol: "$", after: false, group: ",", decimal: "." },
  AUD: { symbol: "$", after: false, group: ",", decimal: "." },
  JPY: { symbol: "¥", after: false, group: ",", decimal: "." },
  CNY: { symbol: "¥", after: false, group: ",", decimal: "." },
};

function grouped(whole: number, separator: string): string {
  return String(Math.trunc(whole)).replace(/\B(?=(\d{3})+(?!\d))/g, separator);
}

function num(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

export type Money = ReturnType<typeof makeMoney>;

/** The money formatters for one currency code. */
export function makeMoney(code: string | null | undefined) {
  const c = CURRENCIES[code ?? "SEK"] ?? { symbol: code ?? "", after: true, group: SPACE, decimal: "." };
  const wrap = (text: string) => (c.after ? `${text}${SPACE}${c.symbol}` : `${c.symbol}${text}`);
  const round = (value: unknown) => {
    const n = Math.round(num(value));
    return `${n < 0 ? "−" : ""}${wrap(grouped(Math.abs(n), c.group))}`;
  };
  return {
    symbol: c.symbol,
    decimal: c.decimal,
    /** 12 346 kr: rounded, for headlines and lists. */
    round,
    /** 12 345,67 kr: cents only when there are any. */
    money: (value: unknown) => {
      const n = Math.round(Math.abs(num(value)) * 100) / 100;
      const cents = Math.round((n - Math.trunc(n)) * 100);
      const text = grouped(n, c.group) + (cents ? `${c.decimal}${String(cents).padStart(2, "0")}` : "");
      return `${num(value) < 0 ? "−" : ""}${wrap(text)}`;
    },
    /** +12 346 kr or −12 346 kr: always with its sign. */
    signed: (value: unknown) => {
      const n = Math.round(num(value));
      return `${n < 0 ? "−" : "+"}${wrap(grouped(Math.abs(n), c.group))}`;
    },
    /** 12.3K: for the edges of a chart. */
    compact: (value: unknown) => {
      const n = num(value);
      const abs = Math.abs(n);
      const short = abs >= 1e6 ? `${trim(abs / 1e6)}M` : abs >= 1e3 ? `${trim(abs / 1e3)}K` : String(Math.round(abs));
      return `${n < 0 ? "−" : ""}${short}`;
    },
  };
}

function trim(value: number): string {
  return value >= 100 ? String(Math.round(value)) : String(Math.round(value * 10) / 10);
}

export function percent(value: unknown, digits = 0): string {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return "–";
  return `${Number(value).toFixed(digits)}%`;
}

export function signedPercent(value: unknown, digits = 0): string {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return "–";
  const n = Number(value);
  return `${n < 0 ? "−" : "+"}${Math.abs(n).toFixed(digits)}%`;
}

export function monthLabel(year: number, month: number): string {
  return `${MONTHS[month - 1]} ${year}`;
}

export function monthShort(year: number, month: number): string {
  return `${MONTHS[month - 1].slice(0, 3)} ’${String(year).slice(2)}`;
}

export function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const index = year * 12 + (month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

/** YYYY-MM-DD for a local date (toISOString would shift it to UTC). */
export function isoDate(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function parseISODate(text: string): Date {
  const [y, m, d] = String(text).slice(0, 10).split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

/** "Today", "Yesterday" or "Tue 3 Dec". */
export function dayLabel(text: string): string {
  const d = parseISODate(text);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = Math.round((today.getTime() - d.getTime()) / 86_400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  if (diff === -1) return "Tomorrow";
  const base = `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`;
  return d.getFullYear() === now.getFullYear() ? base : `${base} ${d.getFullYear()}`;
}

/** Read an amount as typed: "1 234,50", "1234.5" and "1,234.50" all work. */
export function parseAmount(text: string): number | null {
  let cleaned = text.replace(/[^\d.,]/g, "");
  if (!cleaned) return null;
  const lastComma = cleaned.lastIndexOf(",");
  const lastDot = cleaned.lastIndexOf(".");
  const decimalAt = Math.max(lastComma, lastDot);
  if (decimalAt >= 0 && cleaned.length - decimalAt - 1 <= 2) {
    cleaned = `${cleaned.slice(0, decimalAt).replace(/[.,]/g, "")}.${cleaned.slice(decimalAt + 1)}`;
  } else {
    cleaned = cleaned.replace(/[.,]/g, "");
  }
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}
