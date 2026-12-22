import { Link } from 'react-router-dom'
import { ArrowRight, Banknote, CalendarClock, Scale } from 'lucide-react'
import { monthShort, pct } from '../lib/format'
import { useApp } from '../context/AppContext'
import { AreaSpark, LineChart, Ring, SplitBar } from './charts'
import { Amt, Delta, useCountUp } from './ui'

// One colour per thing on Home, the same in every row: income, recurring expenses,
// investments, savings. Figures and names stay in the text colours; only marks carry these.
export const HOME_COLOR = {
  income: 'var(--income)',
  bills: 'var(--expense)',
  investments: 'var(--series-3)',
  savings: 'var(--series-7)',
}

const share = (part, whole) => (whole > 0 ? Math.round((part / whole) * 100) : null)

/**
 * Every month, from the recurring plan: income minus recurring expenses is what is left,
 * written as that sum, with one bar showing how the income splits. Savings rate sits beside it.
 */
export function MonthlyPlan({ recurring, health }) {
  const { fmt } = useApp()
  const income = recurring.income_total
  const bills = recurring.expense_total
  const net = income - bills
  const shownNet = useCountUp(net)
  const billShare = share(bills, income)
  const rate = health.savings_rate

  const parts = net >= 0
    ? [{ name: 'Recurring expenses', value: bills, color: HOME_COLOR.bills }, { name: 'Left', value: net, color: HOME_COLOR.income }]
    : [{ name: 'Covered by income', value: income, color: HOME_COLOR.income }, { name: 'More than your income', value: -net, color: HOME_COLOR.bills }]

  return (
    <section className="card span-12 plan" aria-label="Every month">
      <div className="plan-main">
        <div className="row between gap-3 wrap">
          <h2 className="t-eyebrow">Every month</h2>
          <span className="t-xs t-faint">From your recurring income and bills</span>
        </div>

        <div className="plan-sum">
          <Link to="/control/income" className="plan-term">
            <span className="stat-label"><span className="plan-icon" style={{ '--tone': HOME_COLOR.income }}><Banknote /></span>Monthly income</span>
            <Amt className="plan-value">{fmt.round(income)}</Amt>
            <span className="stat-foot">{recurring.income_count} active {recurring.income_count === 1 ? 'source' : 'sources'}</span>
          </Link>
          <span className="plan-op" aria-hidden="true">−</span>
          <Link to="/control/recurring" className="plan-term">
            <span className="stat-label"><span className="plan-icon" style={{ '--tone': HOME_COLOR.bills }}><CalendarClock /></span>Recurring expenses</span>
            <Amt className="plan-value">{fmt.round(bills)}</Amt>
            <span className="stat-foot">{recurring.expense_count} monthly {recurring.expense_count === 1 ? 'bill' : 'bills'}</span>
          </Link>
          <span className="plan-op" aria-hidden="true">=</span>
          <Link to="/control/recurring" className="plan-term plan-result">
            <span className="stat-label"><span className="plan-icon" style={{ '--tone': 'var(--accent)' }}><Scale /></span>Net monthly</span>
            <Amt className={`plan-value ${net < 0 ? 't-down' : ''}`}>{fmt.round(Math.round(shownNet))}</Amt>
            <span className="stat-foot">{net < 0 ? 'Recurring bills exceed recurring income' : 'Left after recurring expenses'}</span>
          </Link>
        </div>

        {income > 0 || bills > 0 ? (
          <>
            <SplitBar parts={parts} format={fmt.round} height={14} />
            {net >= 0 && billShare !== null && (
              <div className="plan-legend">
                <span><i className="dot" style={{ background: HOME_COLOR.bills }} />{billShare}% of income goes to recurring expenses</span>
                <span><i className="dot" style={{ background: HOME_COLOR.income }} />{100 - billShare}% is left</span>
              </div>
            )}
            {net < 0 && (
              <div className="plan-legend">
                <span><i className="dot" style={{ background: HOME_COLOR.income }} />Covered by income</span>
                <span><i className="dot" style={{ background: HOME_COLOR.bills }} /><Amt>{fmt.round(-net)}</Amt> more than your income</span>
              </div>
            )}
          </>
        ) : (
          <p className="t-sm t-faint">Add your income and recurring bills in Control to see what is left every month.</p>
        )}
      </div>

      <Link to="/insights" className="plan-side">
        <Ring value={Math.max(0, rate ?? 0)} max={100} size={104} thickness={10}>
          <span className="plan-rate">{rate === null ? '–' : pct(rate)}</span>
        </Ring>
        <span>
          <span className="t-strong" style={{ display: 'block' }}>Savings rate</span>
          <span className="t-xs t-faint">Average of the last 3 full months</span>
        </span>
      </Link>
    </section>
  )
}

/** Net worth as the headline, and what it is made of: investments and savings in one bar. */
export function NetWorth({ summary, health, change, history }) {
  const { fmt } = useApp()
  const shown = useCountUp(summary.total_value)
  const invShare = share(summary.investment_value, summary.total_value)
  const year = history.slice(-12).map((p) => ({ label: monthShort(p.year, p.month), value: p.value }))
  return (
    <section className="card card-hero card-pad span-5 worth" aria-label="Net worth">
      <div className="row between gap-3">
        <h2 className="t-eyebrow">Net worth</h2>
        <Link to="/savings" className="btn btn-ghost btn-sm worth-link">Wealth <ArrowRight /></Link>
      </div>
      <Amt as="div" className="worth-figure">{fmt.round(Math.round(shown))}</Amt>
      <div className="stat-foot">
        {change !== null ? <Delta value={change} digits={1} label="vs last month" /> : 'Savings and investments together'}
      </div>

      {year.length > 1 && (
        <div className="worth-trend">
          <AreaSpark points={year} color="var(--text-2)" height={60} format={fmt.round} ariaLabel="Net worth month by month over the last year" />
        </div>
      )}

      <div className="worth-split">
        <SplitBar
          height={12} format={fmt.round}
          parts={[
            { name: 'Investments', value: summary.investment_value, color: HOME_COLOR.investments },
            { name: 'Savings', value: summary.total_buffer, color: HOME_COLOR.savings },
          ]}
        />
      </div>
      <div className="worth-rows">
        <Link to="/savings" className="worth-row">
          <i className="dot" style={{ background: HOME_COLOR.investments }} />
          <span className="grow"><span className="t-strong">Investments</span>{invShare !== null && <span className="t-faint"> · {invShare}%</span>}</span>
          <Amt className="t-strong t-num">{fmt.round(summary.investment_value)}</Amt>
        </Link>
        <Link to="/savings" className="worth-row">
          <i className="dot" style={{ background: HOME_COLOR.savings }} />
          <span className="grow">
            <span className="t-strong">Savings</span>
            <span className="t-faint">{invShare !== null ? ` · ${100 - invShare}%` : ''}{health.buffer_months === null ? '' : ` · covers ${health.buffer_months} months of spending`}</span>
          </span>
          <Amt className="t-strong t-num">{fmt.round(summary.total_buffer)}</Amt>
        </Link>
      </div>
    </section>
  )
}

/** All investments together: worth now against what was put in, and the gap between them over a year. */
export function Investments({ summary, history }) {
  const { fmt } = useApp()
  const year = history.slice(-12)
  const has = summary.total_invested > 0 || summary.investment_value > 0
  return (
    <section className="card span-7 invest" aria-label="Investments in total">
      <div className="invest-head">
        <div className="row between gap-3 wrap">
          <h2 className="t-eyebrow">Investments · in total</h2>
          {has && year.length > 1 && (
            <div className="legend">
              <span><i className="line" style={{ background: HOME_COLOR.investments }} />Worth</span>
              <span><i className="dash" />Put in</span>
            </div>
          )}
        </div>
        <div className="invest-figs">
          <Link to="/savings">
            <span className="stat-label">Investments</span>
            <Amt as="span" className="stat-value">{fmt.round(summary.investment_value)}</Amt>
          </Link>
          <Link to="/savings">
            <span className="stat-label">Put in</span>
            <Amt as="span" className="stat-value">{fmt.round(summary.total_invested)}</Amt>
          </Link>
          <Link to="/savings">
            <span className="stat-label">Investment return</span>
            <span className="row gap-2 wrap" style={{ alignItems: 'baseline' }}>
              <Amt as="span" className="stat-value">{fmt.signed(summary.total_profit_loss)}</Amt>
              {summary.total_invested > 0 && <Delta value={summary.profit_loss_percentage} digits={1} />}
            </span>
          </Link>
        </div>
      </div>
      <div className="invest-chart">
        {has && year.length > 1 ? (
          <LineChart
            height={168}
            labels={year.map((p) => monthShort(p.year, p.month))}
            series={[
              { name: 'Worth', color: HOME_COLOR.investments, values: year.map((p) => p.investment_value), area: true },
              { name: 'Put in', color: 'var(--text-3)', values: year.map((p) => p.invested), dashed: true },
            ]}
            format={fmt.round}
            tickFormat={fmt.compact}
            ariaLabel="What your investments are worth against what you put in, month by month"
          />
        ) : (
          <p className="t-sm t-faint" style={{ padding: '8px 0 4px' }}>
            {has ? 'The chart fills in as the months go by.' : 'No investments yet. Add one under Control and its value shows here.'}
          </p>
        )}
      </div>
    </section>
  )
}
