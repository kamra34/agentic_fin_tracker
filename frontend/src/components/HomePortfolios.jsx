import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, SlidersHorizontal } from 'lucide-react'
import { getSavingsAccounts, setHomePortfolios } from '../lib/api'
import { savingsType } from '../lib/categories'
import { invalidate, useQuery } from '../lib/useQuery'
import { useApp } from '../context/AppContext'
import { Amt, Delta, ErrorNote, Modal, Skeleton } from './ui'

/** Choose which accounts Home shows by themselves. The totals always count every account. */
function ChooseDialog({ shown, limits, onClose }) {
  const { fmt, toast, toastError } = useApp()
  const { data, error, loading, reload } = useQuery('wealth:accounts', getSavingsAccounts)
  const [investments, setInvestments] = useState(() => shown.investments.map((a) => a.id))
  const [savings, setSavings] = useState(() => shown.savings?.id ?? null)
  const [saving, setSaving] = useState(false)

  const list = [...(data || [])].sort((a, b) => b.current_value - a.current_value)
  const full = investments.length >= limits.investments
  const toggle = (id) => setInvestments((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : ids.length < limits.investments ? [...ids, id] : ids))

  const save = async () => {
    if (saving) return
    setSaving(true)
    try {
      // Keep the order of the list (largest first), whatever order they were ticked in.
      await setHomePortfolios({ investment_ids: list.filter((a) => investments.includes(a.id)).map((a) => a.id), savings_id: savings })
      invalidate('overview')
      toast('Home updated')
      onClose()
    } catch (err) {
      toastError(err, 'Could not save')
      setSaving(false)
    }
  }

  const row = (a, on, disabled, onClick, role) => (
    <button key={a.id} type="button" role={role} aria-checked={on} disabled={disabled} className={`pick-row ${on ? 'on' : ''}`} onClick={onClick}>
      <span className={`check ${on ? 'on' : ''}`} aria-hidden="true">{on && <Check />}</span>
      <span className="grow" style={{ minWidth: 0 }}>
        <span className="primary t-clip">{a.name}</span>
        <span className="secondary t-clip">{savingsType(a.account_type).label}</span>
      </span>
      <Amt className="t-num t-strong">{fmt.round(a.current_value)}</Amt>
    </button>
  )
  const inv = list.filter((a) => a.is_investment)
  const sav = list.filter((a) => !a.is_investment)

  return (
    <Modal
      title="Portfolios on Home"
      subtitle={`Up to ${limits.investments} investments and ${limits.savings} savings account, each shown with its own figures. The totals always count every account.`}
      onClose={onClose}
      onSubmit={save}
      footer={<button type="submit" className="btn btn-primary" disabled={saving || loading || !data}>{saving ? 'Saving…' : 'Save'}</button>}
    >
      {loading ? <Skeleton height={160} /> : error || !data ? <ErrorNote error={error} onRetry={reload} /> : (
        <div className="stack gap-4">
          <div>
            <div className="row between" style={{ marginBottom: 6 }}>
              <span className="t-eyebrow">Investments</span>
              <span className="t-xs t-faint">{investments.length} of {limits.investments} chosen</span>
            </div>
            {inv.length ? <div className="pick-list" role="group" aria-label="Investments">{inv.map((a) => row(a, investments.includes(a.id), full && !investments.includes(a.id), () => toggle(a.id), 'checkbox'))}</div>
              : <p className="t-sm t-muted">No investment accounts yet. Add one under <Link to="/control/savings" className="t-accent">Control</Link>.</p>}
          </div>
          <div>
            <div className="t-eyebrow" style={{ marginBottom: 6 }}>Savings</div>
            {sav.length ? <div className="pick-list" role="radiogroup" aria-label="Savings">{sav.map((a) => row(a, savings === a.id, false, () => setSavings(a.id), 'radio'))}</div>
              : <p className="t-sm t-muted">No savings accounts yet. Add one under <Link to="/control/savings" className="t-accent">Control</Link>.</p>}
          </div>
        </div>
      )}
    </Modal>
  )
}

/**
 * Home's row of single portfolios: up to three investments, each with its own return, and one
 * savings account. Which ones is the user's choice; until they choose, the largest are shown.
 */
export default function HomePortfolios({ portfolios }) {
  const { fmt } = useApp()
  const [choosing, setChoosing] = useState(false)
  if (!portfolios || (!portfolios.investments.length && !portfolios.savings)) return null
  const { investments, savings, available, limits, chosen } = portfolios
  const more = available.investments > investments.length || available.savings > (savings ? 1 : 0)
  const picked = chosen.investments || chosen.savings

  return (
    <>
      <div className="span-12 kpi-heading row between gap-3">
        <h2 className="t-eyebrow">Your portfolios{more && !picked ? ' · the largest' : ''}</h2>
        <button className="btn btn-ghost btn-sm" onClick={() => setChoosing(true)}><SlidersHorizontal /> Choose</button>
      </div>
      {investments.map((a) => {
        const { Icon } = savingsType(a.account_type)
        return (
          <Link key={a.id} to="/savings" className="card card-pad card-link span-3 md-6 sm-6">
            <div className="stat-label"><Icon size={14} /><span className="t-clip">{a.name}</span></div>
            <Amt as="div" className="stat-value">{fmt.round(a.current_value)}</Amt>
            <div className="stat-foot">
              {a.net_invested > 0 ? <><Delta value={a.profit_loss_percentage} digits={1} /><Amt>{fmt.signed(a.profit_loss)}</Amt></> : 'Nothing put in yet'}
            </div>
            <div className="stat-foot" style={{ marginTop: 2 }}><Amt>{fmt.round(a.net_invested)}</Amt> put in</div>
          </Link>
        )
      })}
      {savings && (() => {
        const { Icon, label } = savingsType(savings.account_type)
        return (
          <Link to="/savings" className="card card-pad card-link span-3 md-6 sm-6">
            <div className="stat-label"><Icon size={14} /><span className="t-clip">{savings.name}</span></div>
            <Amt as="div" className="stat-value">{fmt.round(savings.current_value)}</Amt>
            <div className="stat-foot">{label}</div>
            <div className="stat-foot" style={{ marginTop: 2 }}>{available.savings > 1 ? `1 of ${available.savings} savings accounts` : 'Your savings account'}</div>
          </Link>
        )
      })()}
      {choosing && <ChooseDialog shown={portfolios} limits={limits} onClose={() => setChoosing(false)} />}
    </>
  )
}
