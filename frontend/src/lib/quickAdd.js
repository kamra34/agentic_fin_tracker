import { isoDate } from './format'

const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')

// Longest name that appears as whole words in the text wins, so "home insurance" beats "home".
function findNamed(text, items, getName) {
  let best = null
  for (const item of items) {
    const name = norm(getName(item)).trim()
    if (name.length < 2) continue
    const idx = text.search(new RegExp(`(^|[^a-z0-9])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9])`))
    if (idx >= 0 && (!best || name.length > best.name.length)) best = { item, name }
  }
  return best
}

const GENERIC = new Set(['card', 'account', 'bank', 'the', 'and', 'bills', 'main'])

// Fallback for accounts: one distinctive word ("everyday" for "Everyday Card", or the
// owner's name) is enough, as long as it points at exactly one account.
function findByWord(text, accounts) {
  const words = text.split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !GENERIC.has(w))
  for (const word of words) {
    const hits = accounts.filter((a) => `${norm(a.name)} ${norm(a.owner_name)}`.split(/[^a-z0-9]+/).includes(word))
    if (hits.length === 1) return { item: hits[0], name: word }
  }
  return null
}

/**
 * Turn "groceries 450 everyday card yesterday" into an expense draft.
 * Returns { amount, category, subcategory, account, date, note, unpaid } with whatever was recognised.
 */
export function parseQuickAdd(input, { categories = [], accounts = [] }, today = new Date()) {
  const result = { amount: null, category: null, subcategory: null, account: null, date: null, note: '', unpaid: false }
  let text = ` ${norm(input)} `

  const take = (re) => {
    const m = text.match(re)
    if (m) text = text.replace(m[0], ' ')
    return m
  }

  if (take(/\b(unpaid|planned|not paid|later)\b/)) result.unpaid = true

  if (take(/\byesterday\b/)) {
    const d = new Date(today)
    d.setDate(d.getDate() - 1)
    result.date = isoDate(d)
  } else if (take(/\btoday\b/)) {
    result.date = isoDate(today)
  } else {
    const iso = take(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/)
    if (iso) {
      result.date = `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`
    } else {
      const dm = take(/\b(\d{1,2})[/.](\d{1,2})\b(?![.,]?\d)/)
      if (dm && Number(dm[2]) >= 1 && Number(dm[2]) <= 12 && Number(dm[1]) >= 1 && Number(dm[1]) <= 31) {
        result.date = `${today.getFullYear()}-${dm[2].padStart(2, '0')}-${dm[1].padStart(2, '0')}`
      }
    }
  }

  let account = findNamed(text, accounts, (a) => a.name)
  if (account) {
    result.account = account.item
    text = text.replace(account.name, ' ')
  }

  const subs = categories.flatMap((c) => (c.subcategories || []).filter((s) => s.is_active !== false).map((s) => ({ ...s, category: c })))
  const sub = findNamed(text, subs, (s) => s.name)
  const cat = findNamed(text, categories, (c) => c.name)
  if (sub && (!cat || sub.name.length >= cat.name.length)) {
    result.subcategory = sub.item
    result.category = sub.item.category
    text = text.replace(sub.name, ' ')
  } else if (cat) {
    result.category = cat.item
    text = text.replace(cat.name, ' ')
  }

  if (!account) {
    account = findByWord(text, accounts)
    if (account) {
      result.account = account.item
      text = text.replace(new RegExp(`(^|[^a-z0-9])${account.name}(?=$|[^a-z0-9])`), ' ')
    }
  }

  // 1 234,50 / 1234.50 / 12k
  const amount = take(/(\d{1,3}(?:[  ]\d{3})+|\d+)(?:[.,](\d{1,2}))?\s*(k)?\b/)
  if (amount) {
    let n = Number(amount[1].replace(/[  ]/g, '') + (amount[2] ? `.${amount[2]}` : ''))
    if (amount[3]) n *= 1000
    if (n > 0) result.amount = n
  }

  result.note = text.replace(/\b(kr|sek|eur|usd|on|at|with|from|for|paid)\b/g, ' ').replace(/\s+/g, ' ').trim()
  return result
}
