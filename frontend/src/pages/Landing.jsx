import { Link } from 'react-router-dom'
import {
  ArrowRight, CalendarCheck, ChartNoAxesCombined, Check, EyeOff, HeartPulse, Keyboard, PiggyBank, Repeat, Sparkles, Users,
} from 'lucide-react'
import { Logo } from '../components/Shell'
import { Ring, Sparkline } from '../components/charts'

const FEATURES = [
  { Icon: CalendarCheck, title: 'A month you can read in seconds', text: 'What came in, what went out, what is still due and what is left. Tick bills off as they are paid.' },
  { Icon: Repeat, title: 'Recurring bills, one click', text: 'Rent, loans and subscriptions are copied into each month as planned expenses, ready to confirm.' },
  { Icon: Users, title: 'Built for a household', text: 'See what each account needs this month and what is left per person, shared accounts included.' },
  { Icon: ChartNoAxesCombined, title: 'Patterns, not just totals', text: 'Year-on-year changes per category, a spending calendar, and what your subscriptions cost per year.' },
  { Icon: PiggyBank, title: 'Net worth that keeps itself up to date', text: 'A two-minute value check-in each month charts your savings, investments and returns.' },
  { Icon: HeartPulse, title: 'A money health score', text: 'Savings rate, fixed costs, cash buffer and investing, rolled into one number you can move.' },
  { Icon: Sparkles, title: 'Ask your own numbers', text: 'An assistant that queries your data to answer questions like “what did we spend on food this summer?”' },
  { Icon: Keyboard, title: 'Fast by design', text: 'Type “groceries 450 yesterday” to add an expense. Jump anywhere with the command palette.' },
  { Icon: EyeOff, title: 'Private when you need it', text: 'One key blurs every amount on screen. No bank connections and no ads.' },
]

const BARS = [42, 58, 47, 66, 52, 49, 71, 55, 50, 48, 53, 38]

function Preview() {
  return (
    <div className="landing-preview" aria-hidden="true">
      <div className="card card-hero card-pad">
        <div className="t-eyebrow">Left this month</div>
        <div className="hero-figure mt-2" style={{ fontSize: 44 }}>18 420 kr</div>
        <div className="hero-stats">
          <div><div className="stat-label"><i className="dot" style={{ background: 'var(--income)' }} />Income</div><div className="hero-stat-value">64 000 kr</div></div>
          <div><div className="stat-label"><i className="dot" style={{ background: 'var(--expense)' }} />Spent</div><div className="hero-stat-value">31 280 kr</div></div>
          <div><div className="stat-label"><i className="dot" />Planned</div><div className="hero-stat-value">14 300 kr</div></div>
        </div>
        <div className="landing-bars">
          {BARS.map((h, i) => <span key={i} style={{ height: `${h}%`, background: i === BARS.length - 1 ? 'var(--expense)' : 'var(--surface-3)' }} />)}
        </div>
      </div>
      <div className="landing-preview-row">
        <div className="card card-pad row gap-3">
          <Ring value={81} size={58} thickness={6}><strong style={{ fontSize: 17 }}>81</strong></Ring>
          <div><div className="t-xs t-faint">Money health</div><div className="t-strong">In great shape</div></div>
        </div>
        <div className="card card-pad">
          <div className="t-xs t-faint">Net worth</div>
          <div className="row between gap-2"><div className="t-strong" style={{ fontSize: 18 }}>352 381 kr</div><Sparkline values={[12, 14, 13, 17, 19, 18, 22, 25, 24, 29, 33]} width={72} /></div>
        </div>
      </div>
      <div className="card landing-preview-list">
        {[['Mortgage', 'Housing', '14 500 kr', true], ['Groceries', 'Food', '2 140 kr', true], ['Car insurance', 'Transport', '690 kr', false]].map(([name, cat, amount, paid]) => (
          <div key={name} className="list-row">
            <span className={`check ${paid ? 'on' : ''}`}><Check /></span>
            <div className="grow"><div className="primary">{name}</div><div className="secondary">{cat}{paid ? '' : ' · planned'}</div></div>
            <span className="t-strong t-num">{amount}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

export default function Landing() {
  return (
    <div className="landing">
      <header className="landing-nav">
        <Link to="/" className="row gap-2" style={{ color: 'inherit', textDecoration: 'none' }}><Logo /><span className="brand-name">FinTrack</span></Link>
        <div className="row gap-2">
          <Link to="/login" className="btn btn-ghost">Sign in</Link>
          <Link to="/register" className="btn btn-primary">Get started</Link>
        </div>
      </header>

      <section className="landing-hero">
        <div>
          <span className="badge badge-accent"><Sparkles /> Household finance, without the spreadsheet</span>
          <h1>Know where your money goes, and what is left.</h1>
          <p className="landing-lede">
            FinTrack turns your income, bills and savings into one calm overview: this month at a glance, the trends behind it, and an assistant that answers from your own numbers.
          </p>
          <div className="row gap-3 wrap" style={{ marginTop: 28 }}>
            <Link to="/register" className="btn btn-primary btn-lg">Create a free account <ArrowRight /></Link>
            <Link to="/login" className="btn btn-secondary btn-lg">Sign in</Link>
          </div>
        </div>
        <Preview />
      </section>

      <section className="landing-features" aria-label="Features">
        {FEATURES.map((f) => (
          <div key={f.title} className="card card-pad">
            <div className="icon-tile accent"><f.Icon /></div>
            <h3 style={{ fontSize: 16, marginTop: 14 }}>{f.title}</h3>
            <p className="t-sm t-muted mt-1">{f.text}</p>
          </div>
        ))}
      </section>

      <section className="landing-cta card card-hero">
        <h2>Start with this month.</h2>
        <p className="t-muted">Add your income and recurring bills once. Everything else builds from there.</p>
        <Link to="/register" className="btn btn-primary btn-lg" style={{ marginTop: 20 }}>Get started <ArrowRight /></Link>
      </section>

      <footer className="landing-foot t-xs t-faint">FinTrack · personal finance for households</footer>
    </div>
  )
}
