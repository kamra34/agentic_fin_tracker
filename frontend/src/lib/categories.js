import {
  Home, UtensilsCrossed, Car, Repeat, Baby, HeartPulse, Plane, ShoppingBag, Zap, Shirt, GraduationCap,
  PawPrint, Gift, Dumbbell, Wifi, Landmark, Briefcase, PiggyBank, Receipt, Tag, Gamepad2, Wrench, Shield,
  Bitcoin, TrendingUp, Wallet, Coffee, Smartphone,
} from 'lucide-react'

// Icon chosen from words in the name, so a category the user invents still gets a fitting one.
const ICON_RULES = [
  [/hous|home|rent|mortgage|bostad|hyra/i, Home],
  [/grocer|food|mat|dining|restaurant|lunch/i, UtensilsCrossed],
  [/coffee|cafe|fika/i, Coffee],
  [/car|transport|fuel|gas|commut|travel pass|bil|parking/i, Car],
  [/subscri|recurr|stream|membership/i, Repeat],
  [/kid|child|baby|barn|school fee|preschool/i, Baby],
  [/health|medic|pharma|dent|doctor|care/i, HeartPulse],
  [/travel|trip|vacation|holiday|flight|leisure|resa/i, Plane],
  [/shop|retail|amazon/i, ShoppingBag],
  [/electric|util|energy|power|water|heating/i, Zap],
  [/cloth|fashion|apparel/i, Shirt],
  [/educat|course|book|tuition|study/i, GraduationCap],
  [/pet|dog|cat|vet/i, PawPrint],
  [/gift|donat|charit/i, Gift],
  [/gym|sport|fitness|training/i, Dumbbell],
  [/internet|broadband|wifi/i, Wifi],
  [/phone|mobile/i, Smartphone],
  [/tax|fee|bank|loan|interest|debt/i, Landmark],
  [/work|business|office/i, Briefcase],
  [/saving|invest/i, PiggyBank],
  [/entertain|game|hobby|fun/i, Gamepad2],
  [/repair|mainten|service/i, Wrench],
  [/insur/i, Shield],
  [/bill|invoice/i, Receipt],
]

export function categoryIcon(name = '') {
  for (const [re, Icon] of ICON_RULES) if (re.test(name)) return Icon
  return Tag
}

const SERIES = ['--series-1', '--series-2', '--series-3', '--series-4', '--series-5', '--series-6', '--series-7', '--series-8']

/**
 * Colour follows the category, never its rank: slots are handed out in id order, so a
 * category keeps its colour on every chart and after every filter. There are eight
 * distinguishable slots; categories past the eighth share the neutral "other" colour and
 * are told apart by their label.
 */
export function makeCategoryColors(categories = []) {
  const ids = [...new Set(categories.map((c) => c.id).filter((id) => id !== null && id !== undefined))].sort((a, b) => a - b)
  const map = new Map(ids.map((id, i) => [id, i < SERIES.length ? `var(${SERIES[i]})` : 'var(--series-other)']))
  return (id) => map.get(id) || 'var(--series-other)'
}

export const SAVINGS_TYPES = {
  investment: { label: 'Investment', Icon: TrendingUp, investment: true },
  crypto: { label: 'Crypto', Icon: Bitcoin, investment: true },
  pension: { label: 'Pension', Icon: Landmark, investment: true },
  stocks: { label: 'Stocks', Icon: TrendingUp, investment: true },
  bank_savings: { label: 'Bank savings', Icon: PiggyBank, investment: false },
  cash: { label: 'Cash', Icon: Wallet, investment: false },
  other: { label: 'Other', Icon: Wallet, investment: false },
}

export function savingsType(type) {
  return SAVINGS_TYPES[type] || { label: (type || 'Other').replace(/_/g, ' '), Icon: Wallet, investment: true }
}
