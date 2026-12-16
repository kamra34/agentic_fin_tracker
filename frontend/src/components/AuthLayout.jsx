import { Link } from 'react-router-dom'
import { ChartNoAxesCombined, Repeat, ShieldCheck, Sparkles } from 'lucide-react'
import { Logo } from './Shell'

const POINTS = [
  { Icon: ChartNoAxesCombined, title: 'See the whole month at a glance', text: 'Income, spending, what is still due and what is left, with the trend behind it.' },
  { Icon: Repeat, title: 'Recurring bills in one click', text: 'Start each month from your rent, loans and subscriptions and tick them off as they are paid.' },
  { Icon: Sparkles, title: 'Ask your own numbers', text: 'An assistant that answers from your data, not from generic advice.' },
  { Icon: ShieldCheck, title: 'Yours alone', text: 'No bank connection, no ads. Hide every amount with one key when someone is watching.' },
]

/** Split screen used by sign in and sign up: pitch on the left, form on the right. */
export default function AuthLayout({ children }) {
  return (
    <div className="auth">
      <aside className="auth-art">
        <Link to="/" className="row gap-2" style={{ color: 'inherit', textDecoration: 'none' }}><Logo /><span className="brand-name">FinTrack</span></Link>
        <div>
          <h1>Know where your money goes.</h1>
          <div className="stack gap-4" style={{ marginTop: 36, maxWidth: 420 }}>
            {POINTS.map((p) => (
              <div key={p.title} className="row gap-3" style={{ alignItems: 'flex-start' }}>
                <div className="icon-tile accent"><p.Icon /></div>
                <div>
                  <div className="t-strong">{p.title}</div>
                  <div className="t-sm t-muted">{p.text}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="t-xs t-faint">Household finance, without the spreadsheet.</div>
      </aside>
      <main className="auth-form-side">
        <div className="auth-form">
          <div className="row gap-2 auth-mobile-brand"><Logo /><span className="brand-name">FinTrack</span></div>
          {children}
        </div>
      </main>
    </div>
  )
}
