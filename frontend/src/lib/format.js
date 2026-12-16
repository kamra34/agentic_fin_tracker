export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const MONTHS_SHORT = MONTHS.map((m) => m.slice(0, 3))

export const CURRENCIES = {
  SEK: { symbol: 'kr', after: true, locale: 'sv-SE', name: 'Swedish krona' },
  EUR: { symbol: '€', after: false, locale: 'en-IE', name: 'Euro' },
  USD: { symbol: '$', after: false, locale: 'en-US', name: 'US dollar' },
  GBP: { symbol: '£', after: false, locale: 'en-GB', name: 'British pound' },
  NOK: { symbol: 'kr', after: true, locale: 'nb-NO', name: 'Norwegian krone' },
  DKK: { symbol: 'kr', after: true, locale: 'da-DK', name: 'Danish krone' },
  CHF: { symbol: 'Fr', after: true, locale: 'de-CH', name: 'Swiss franc' },
  CAD: { symbol: '$', after: false, locale: 'en-CA', name: 'Canadian dollar' },
  AUD: { symbol: '$', after: false, locale: 'en-AU', name: 'Australian dollar' },
  JPY: { symbol: '¥', after: false, locale: 'ja-JP', name: 'Japanese yen' },
  CNY: { symbol: '¥', after: false, locale: 'zh-CN', name: 'Chinese yuan' },
}

const NBSP = ' '

/** Build the money formatters for one currency code. */
export function makeMoney(code = 'SEK') {
  const c = CURRENCIES[code] || { symbol: code, after: true, locale: 'en-US' }
  const full = new Intl.NumberFormat(c.locale, { minimumFractionDigits: 0, maximumFractionDigits: 2 })
  const whole = new Intl.NumberFormat(c.locale, { maximumFractionDigits: 0 })
  const compactFmt = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })
  const wrap = (text, negative) => {
    const body = c.after ? `${text}${NBSP}${c.symbol}` : `${c.symbol}${text}`
    return negative ? `−${body}` : body
  }
  const num = (v) => {
    const n = Number(v)
    return Number.isFinite(n) ? n : 0
  }
  return {
    code,
    symbol: c.symbol,
    /** 12 345,67 kr — cents only when there are any. */
    money: (v) => wrap(full.format(Math.abs(num(v))), num(v) < 0),
    /** 12 346 kr — rounded, for headlines and charts. */
    round: (v) => wrap(whole.format(Math.abs(Math.round(num(v)))), Math.round(num(v)) < 0),
    /** +12 346 kr / −12 346 kr — always signed. */
    signed: (v) => {
      const n = Math.round(num(v))
      const body = c.after ? `${whole.format(Math.abs(n))}${NBSP}${c.symbol}` : `${c.symbol}${whole.format(Math.abs(n))}`
      return `${n < 0 ? '−' : '+'}${body}`
    },
    /** 12.3K — axis ticks. */
    compact: (v) => compactFmt.format(num(v)),
    number: (v) => whole.format(num(v)),
  }
}

export function pct(v, digits = 0) {
  if (v === null || v === undefined || !Number.isFinite(Number(v))) return '–'
  return `${Number(v).toFixed(digits)}%`
}

export function signedPct(v, digits = 0) {
  if (v === null || v === undefined || !Number.isFinite(Number(v))) return '–'
  const n = Number(v)
  return `${n < 0 ? '−' : '+'}${Math.abs(n).toFixed(digits)}%`
}

export const monthKey = (year, month) => `${year}-${String(month).padStart(2, '0')}`
export const monthLabel = (year, month) => `${MONTHS[month - 1]} ${year}`
export const monthShort = (year, month) => `${MONTHS_SHORT[month - 1]} ’${String(year).slice(2)}`

export function shiftMonth(year, month, delta) {
  const index = year * 12 + (month - 1) + delta
  return { year: Math.floor(index / 12), month: (index % 12) + 1 }
}

/** YYYY-MM-DD for a local date (toISOString would shift it to UTC). */
export function isoDate(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function parseISODate(s) {
  const [y, m, d] = String(s).slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d)
}

const dayFmt = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
const dayYearFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
const timeFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

export function dayLabel(s) {
  const d = parseISODate(s)
  const today = new Date()
  const diff = Math.round((new Date(today.getFullYear(), today.getMonth(), today.getDate()) - d) / 86400000)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Yesterday'
  if (diff === -1) return 'Tomorrow'
  return dayFmt.format(d)
}

export const dateLabel = (s) => dayYearFmt.format(parseISODate(s))
// The API sends naive UTC timestamps; mark them as UTC so they show in local time.
export const dateTimeLabel = (s) => (s ? timeFmt.format(new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`)) : '–')

export function greeting(now = new Date()) {
  const h = now.getHours()
  if (h < 5) return 'Good night'
  if (h < 12) return 'Good morning'
  if (h < 18) return 'Good afternoon'
  return 'Good evening'
}

export function initials(name = '') {
  return name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() || '').join('') || '?'
}

export function downloadCsv(filename, rows) {
  const esc = (v) => {
    let s = v === null || v === undefined ? '' : String(v)
    // Stop spreadsheets from treating user text as a formula.
    if (/^[=+\-@\t\r]/.test(s) && typeof v !== 'number') s = `'${s}`
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const csv = rows.map((r) => r.map(esc).join(',')).join('\n')
  const url = URL.createObjectURL(new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
