import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowRight, Banknote, BarChart3, CalendarClock, Check, CheckCircle2, CircleAlert, Info, Landmark, Lightbulb, PiggyBank, Plus, Scale,
  Sparkles, TrendingUp, TriangleAlert, Wallet,
} from 'lucide-react'
import { getOverview, updateExpense } from '../lib/api'
import { categoryIcon, makeCategoryColors } from '../lib/categories'
import { dayLabel, greeting, monthLabel, MONTHS, pct } from '../lib/format'
import { invalidate, useQuery } from '../lib/useQuery'
import { useApp } from '../context/AppContext'
import { ColumnChart, Donut, LineChart, Ring, Sparkline } from '../components/charts'
import { useReferenceData } from '../components/ExpenseEditor'
import HomePortfolios from '../components/HomePortfolios'
import { useShell } from '../components/Shell'
import { Amt, CardSkeleton, Delta, Empty, ErrorNote, useMedia } from '../components/ui'

const TONE_ICON = { good: CheckCircle2, warn: TriangleAlert, bad: CircleAlert, info: Info }
const TONE_CLASS = { good: 'badge-good', warn: 'badge-warn', bad: 'badge-bad', info: 'badge-info' }

function fill(text, item, fmt) {
  return text
    .replace('{amount}', item.amount !== undefined ? fmt.round(item.amount) : '')
    .replace('{goal}', item.goal !== undefined ? fmt.round(item.goal) : '')
    .replace('{percent}', item.percent !== undefined ? pct(item.percent) : '')
}

function GetStarted() {
  const { data: ref } = useReferenceData()
  const steps = [
    { done: (ref?.accounts?.length || 0) > 0, label: 'Add a payment account', hint: 'The card or bank account your expenses are paid from.', to: '/control/accounts' },
    { done: (ref?.categories?.length || 0) > 0, label: 'Create your categories', hint: 'Housing, food, transport, whatever fits how you think about money.', to: '/control/categories' },
    { done: false, label: 'Add income sources and recurring bills', hint: 'They are copied into each month with one click.', to: '/control/income' },
    { done: false, label: 'Open this month and record your first expense', hint: 'Or press N anywhere.', to: '/monthly' },
  ]
  return (
    <div className="card card-pad card-hero">
      <div className="t-eyebrow">Getting started</div>
      <h2 style={{ fontSize: 22, marginTop: 8 }}>Four steps and your overview fills itself in</h2>
      <div className="stack gap-2 mt-4">
        {steps.map((s, i) => (
          <Link key={s.label} to={s.to} className="onboard-step">
            <span className={`onboard-num ${s.done ? 'done' : ''}`}>{s.done ? <Check /> : i + 1}</span>
            <span className="grow">
              <span className="t-strong">{s.label}</span>
              <span className="t-sm t-faint" style={{ display: 'block' }}>{s.hint}</span>
            </span>
            <ArrowRight className="t-faint" style={{ width: 16, height: 16 }} />
          </Link>
        ))}
      </div>
    </div>
  )
}

export default function Home() {
  const { user, fmt, toast, toastError } = useApp()
  const { openExpense, openAssistant } = useShell()
  const navigate = useNavigate()
  const { data, error, loading, reload, mutate } = useQuery('overview', getOverview)
  const { data: ref } = useReferenceData()
  const [activeSlice, setActiveSlice] = useState(null)
  const [paying, setPaying] = useState(null)
  const wide = useMedia('(min-width: 1024px)')

  const colorOf = useMemo(() => makeCategoryColors(ref?.categories || data?.month?.categories || []), [ref, data])

  if (loading) {
    return (
      <div className="page">
        <div className="grid grid-12">
          <div className="span-8"><CardSkeleton height={380} /></div>
          <div className="span-4"><CardSkeleton height={380} /></div>
          <div className="span-12"><CardSkeleton height={120} /></div>
        </div>
      </div>
    )
  }
  if (error || !data) return <div className="page"><ErrorNote error={error} onRetry={reload} /></div>

  const m = data.month
  const firstName = user?.full_name?.split(' ')[0]
  const left = m.income - m.spent - m.planned
  const hasAnything = data.series.some((s) => s.income || s.expenses) || data.wealth.summary.account_count > 0

  // --- pace chart: running total by day, this month against last
  const dayCount = Math.max(m.days_in_month, m.prev_cumulative.length)
  const dayLabels = Array.from({ length: dayCount }, (_, i) => `${i + 1}`)
  const thisRun = dayLabels.map((_, i) => (i < m.cumulative.length ? m.cumulative[i] : null))
  const prevRun = dayLabels.map((_, i) => (i < m.prev_cumulative.length ? m.prev_cumulative[i] : null))
  const prevName = MONTHS[(m.month + 10) % 12]

  // --- category split
  const spentCats = m.categories.filter((c) => c.amount > 0)
  const top = spentCats.slice(0, 6)
  const rest = spentCats.slice(6)
  const parts = top.map((c) => ({ key: c.id, name: c.name, value: c.amount, color: colorOf(c.id), usual: c.avg3 }))
  if (rest.length) {
    parts.push({ key: 'other', name: `${rest.length} more`, value: rest.reduce((s, c) => s + c.amount, 0), color: 'var(--series-other)', usual: rest.reduce((s, c) => s + c.avg3, 0) })
  }
  const focus = activeSlice !== null ? parts[activeSlice] : null

  // --- wealth
  const w = data.wealth.summary
  const hist = data.wealth.history
  const lastMonthValue = hist.length > 1 ? hist[hist.length - 2].value : null
  const wealthChange = lastMonthValue ? ((w.total_value - lastMonthValue) / lastMonthValue) * 100 : null

  const savedGoal = data.goals.monthly_savings_goal
  const savedSoFar = m.income - m.spent - m.planned
  const h = data.health
  const r = data.recurring
  const netMonthly = r.income_total - r.expense_total

  const markPaid = async (e) => {
    setPaying(e.id)
    try {
      await updateExpense(e.id, { status: true })
      mutate((d) => ({
        ...d,
        month: { ...d.month, unpaid: d.month.unpaid.filter((x) => x.id !== e.id), unpaid_count: d.month.unpaid_count - 1 },
      }))
      invalidate('month:', 'overview')
      toast(`${e.subcategory_name || e.category_name} marked as paid`)
    } catch (err) {
      toastError(err)
    } finally {
      setPaying(null)
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">{greeting()}{firstName ? `, ${firstName}` : ''}</h1>
          <p className="page-sub">{monthLabel(m.year, m.month)} · day {m.day} of {m.days_in_month}</p>
        </div>
        <div className="row gap-2 hide-sm">
          <button className="btn btn-secondary" onClick={() => openAssistant()}><Sparkles /> Ask</button>
          <button className="btn btn-primary" onClick={() => openExpense()}><Plus /> New expense</button>
        </div>
      </div>

      {!hasAnything ? <GetStarted /> : (
        <div className="grid grid-12">
          {/* ---- standing figures: not one month, but what the recurring plan and the accounts add up to ---- */}
          <h2 className="t-eyebrow span-12 kpi-heading">Every month · from your recurring income and bills</h2>
          <Link to="/control/income" className="card card-pad card-link span-3 md-6 sm-6">
            <div className="stat-label"><Banknote size={14} />Monthly income</div>
            <Amt as="div" className="stat-value">{fmt.round(r.income_total)}</Amt>
            <div className="stat-foot">{r.income_count} active {r.income_count === 1 ? 'source' : 'sources'}</div>
          </Link>
          <Link to="/control/recurring" className="card card-pad card-link span-3 md-6 sm-6">
            <div className="stat-label"><CalendarClock size={14} />Recurring expenses</div>
            <Amt as="div" className="stat-value">{fmt.round(r.expense_total)}</Amt>
            <div className="stat-foot">
              {r.expense_count} monthly {r.expense_count === 1 ? 'bill' : 'bills'}{h.fixed_cost_ratio === null ? '' : ` · ${pct(h.fixed_cost_ratio)} of income`}
            </div>
          </Link>
          <Link to="/control/recurring" className="card card-pad card-link span-3 md-6 sm-6">
            <div className="stat-label"><Scale size={14} />Net monthly</div>
            <Amt as="div" className={`stat-value ${netMonthly < 0 ? 't-down' : ''}`}>{fmt.round(netMonthly)}</Amt>
            <div className="stat-foot">{netMonthly < 0 ? 'Recurring bills exceed recurring income' : 'Left after recurring expenses'}</div>
          </Link>
          <Link to="/insights" className="card card-pad card-link span-3 md-6 sm-6">
            <div className="stat-label"><PiggyBank size={14} />Savings rate</div>
            <div className="stat-value">{h.savings_rate === null ? '–' : pct(h.savings_rate)}</div>
            <div className="stat-foot">Average of the last 3 full months</div>
          </Link>

          <h2 className="t-eyebrow span-12 kpi-heading">Savings and investments · in total</h2>
          <Link to="/savings" className="card card-pad card-link span-3 md-6 sm-6">
            <div className="stat-label"><BarChart3 size={14} />Investments</div>
            <Amt as="div" className="stat-value">{fmt.round(w.investment_value)}</Amt>
            <div className="stat-foot">{w.total_invested > 0 ? <><Amt>{fmt.round(w.total_invested)}</Amt> put in</> : 'No investments yet'}</div>
          </Link>
          <Link to="/savings" className="card card-pad card-link span-3 md-6 sm-6">
            <div className="stat-label"><Landmark size={14} />Savings</div>
            <Amt as="div" className="stat-value">{fmt.round(w.total_buffer)}</Amt>
            <div className="stat-foot">{h.buffer_months === null ? 'Cash in savings accounts' : `Covers ${h.buffer_months} months of spending`}</div>
          </Link>
          <Link to="/savings" className="card card-pad card-link span-3 md-6 sm-6">
            <div className="stat-label"><TrendingUp size={14} />Investment return</div>
            <Amt as="div" className="stat-value">{fmt.signed(w.total_profit_loss)}</Amt>
            <div className="stat-foot">
              {w.total_invested > 0 ? <Delta value={w.profit_loss_percentage} digits={1} label="on what you put in" /> : 'No investments yet'}
            </div>
          </Link>
          <Link to="/savings" className="card card-pad card-link span-3 md-6 sm-6">
            <div className="stat-label"><Wallet size={14} />Net worth</div>
            <div className="row between gap-2">
              <Amt as="div" className="stat-value">{fmt.round(w.total_value)}</Amt>
              <span className="hide-sm"><Sparkline values={hist.slice(-12).map((p) => p.value)} /></span>
            </div>
            <div className="stat-foot">{wealthChange !== null ? <Delta value={wealthChange} digits={1} label="vs last month" /> : 'Savings and investments'}</div>
          </Link>

          <HomePortfolios portfolios={data.wealth.portfolios} />

          <h2 className="t-eyebrow span-12 kpi-heading">{monthLabel(m.year, m.month)}</h2>
          {/* ---- this month ---- */}
          <section className="card card-hero span-8" aria-label="This month">
            <div className="card-pad">
              <div className="row between wrap gap-3" style={{ alignItems: 'flex-start' }}>
                <div>
                  <div className="t-eyebrow">Left this month</div>
                  <Amt as="div" className={`hero-figure mt-2 ${left < 0 ? 't-down' : ''}`}>{fmt.round(left)}</Amt>
                  <p className="t-sm t-muted mt-2">
                    Income minus what is paid{m.planned > 0 ? ' and what is still planned' : ''}.
                    {m.projected_spend !== null && m.income > 0 && Math.abs(m.projected_spend - m.spent - m.planned) > 1 && (
                      <> At your usual pace you finish with about <Amt className="t-strong">{fmt.round(m.income - m.projected_spend)}</Amt>.</>
                    )}
                  </p>
                </div>
                <Link to="/monthly" className="btn btn-secondary btn-sm">Open month <ArrowRight /></Link>
              </div>

              <div className="hero-stats">
                <div>
                  <div className="stat-label"><i className="dot" style={{ background: 'var(--income)' }} />Income</div>
                  <Amt as="div" className="hero-stat-value">{fmt.round(m.income)}</Amt>
                </div>
                <div>
                  <div className="stat-label"><i className="dot" style={{ background: 'var(--expense)' }} />Spent</div>
                  <Amt as="div" className="hero-stat-value">{fmt.round(m.spent)}</Amt>
                </div>
                <div>
                  <div className="stat-label"><i className="dot" />Planned</div>
                  <Amt as="div" className="hero-stat-value">{fmt.round(m.planned)}</Amt>
                </div>
              </div>

              <div className="row between wrap gap-2 mt-4">
                <div className="t-sm t-strong">Spending pace</div>
                <div className="legend">
                  <span><i className="line" style={{ background: 'var(--expense)' }} />{MONTHS[m.month - 1]}</span>
                  <span><i className="dash" />{prevName}</span>
                </div>
              </div>
              <div className="mt-2">
                <LineChart
                  height={190}
                  labels={dayLabels}
                  series={[
                    { name: prevName, color: 'var(--text-3)', values: prevRun, dashed: true },
                    { name: MONTHS[m.month - 1], color: 'var(--expense)', values: thisRun, area: true },
                  ]}
                  format={fmt.round}
                  tickFormat={fmt.compact}
                  ariaLabel="Running total of spending by day, this month against last month"
                />
              </div>
            </div>
          </section>

          {/* ---- health ---- */}
          <section className="card span-4" aria-label="Financial health">
            <div className="card-pad stack gap-4" style={{ height: '100%' }}>
              <div className="row gap-4">
                <Ring value={h.score} size={92} thickness={9} color={h.score >= 70 ? 'var(--accent)' : h.score >= 45 ? 'var(--warning)' : 'var(--critical)'}>
                  <div>
                    <div style={{ fontSize: 26, fontWeight: 650, letterSpacing: '-0.03em', lineHeight: 1 }}>{h.score}</div>
                    <div className="t-xs t-faint">of 100</div>
                  </div>
                </Ring>
                <div>
                  <div className="t-eyebrow">Money health</div>
                  <div className="t-strong" style={{ fontSize: 17, marginTop: 4 }}>
                    {h.score >= 80 ? 'In great shape' : h.score >= 60 ? 'On solid ground' : h.score >= 40 ? 'Room to improve' : 'Needs attention'}
                  </div>
                  <div className="t-sm t-faint">A rough guide from your last 3 full months.</div>
                </div>
              </div>
              <div className="stack gap-3">
                {h.parts.map((p) => (
                  <div key={p.key} title={p.hint}>
                    <div className="row between t-sm">
                      <span className="t-muted">{p.label}</span>
                      <span className="t-num t-strong">
                        {p.value === null ? '–' : p.unit === 'months' ? `${p.value} mo` : pct(p.value)}
                      </span>
                    </div>
                    <div className="meter thin mt-1" role="img" aria-label={`${p.label}: ${p.points} of ${p.max} points`}>
                      <span style={{ width: `${(p.points / p.max) * 100}%` }} />
                    </div>
                    <div className="t-xs t-faint hide-sm" style={{ marginTop: 5 }}>{p.hint}</div>
                  </div>
                ))}
              </div>
              {savedGoal > 0 && (
                <div className="goal-box">
                  <div className="row between t-sm">
                    <span className="t-muted">Savings goal this month</span>
                    <span className="t-num"><Amt className="t-strong">{fmt.round(Math.max(savedSoFar, 0))}</Amt> <span className="t-faint">/ {fmt.round(savedGoal)}</span></span>
                  </div>
                  <div className="meter mt-2"><span style={{ width: `${Math.max(0, Math.min(100, (savedSoFar / savedGoal) * 100))}%` }} /></div>
                </div>
              )}
            </div>
          </section>

          {/* ---- cash flow ---- */}
          <section className="card span-8" aria-label="Cash flow">
            <div className="card-head">
              <div>
                <h2 className="card-title">Cash flow</h2>
                <p className="card-sub">Last 12 months. Select a month to open it.</p>
              </div>
              <div className="legend">
                <span><i style={{ background: 'var(--income)' }} />Income</span>
                <span><i style={{ background: 'var(--expense)' }} />Spending</span>
              </div>
            </div>
            <div className="card-body">
              <ColumnChart
                height={wide ? 330 : 220}
                groups={data.series.map((s) => ({
                  label: MONTHS[s.month - 1].slice(0, 3),
                  title: monthLabel(s.year, s.month),
                  values: [s.income, s.expenses],
                  extra: [{ name: 'Net', value: fmt.signed(s.net) }],
                }))}
                series={[{ name: 'Income', color: 'var(--income)' }, { name: 'Spending', color: 'var(--expense)' }]}
                format={fmt.round}
                tickFormat={fmt.compact}
                onSelect={(i) => navigate(`/monthly?m=${data.series[i].year}-${String(data.series[i].month).padStart(2, '0')}`)}
                ariaLabel="Income and spending per month"
              />
            </div>
          </section>

          {/* ---- categories ---- */}
          <section className="card span-4" aria-label="Spending by category">
            <div className="card-head">
              <div>
                <h2 className="card-title">Where it went</h2>
                <p className="card-sub">{MONTHS[m.month - 1]} so far, against your usual month</p>
              </div>
            </div>
            <div className="card-body">
              {parts.length === 0 ? (
                <Empty title="Nothing spent yet">Paid expenses for this month show up here.</Empty>
              ) : (
                <>
                  <div className="row center">
                    <Donut parts={parts} size={168} thickness={20} active={activeSlice} onActive={setActiveSlice} format={fmt.round}>
                      <div className="t-xs t-faint t-clip">{focus ? focus.name : 'Spent'}</div>
                      <Amt as="div" style={{ fontSize: 19, fontWeight: 640, letterSpacing: '-0.02em' }}>
                        {fmt.round(focus ? focus.value : m.spent)}
                      </Amt>
                      {focus && <div className="t-xs t-faint">{pct((focus.value / m.spent) * 100)}</div>}
                    </Donut>
                  </div>
                  <div className="stack mt-3">
                    {parts.map((p, i) => {
                      const Icon = p.key === 'other' ? null : categoryIcon(p.name)
                      const diff = p.usual > 0 ? ((p.value - p.usual) / p.usual) * 100 : null
                      return (
                        <div
                          key={p.key}
                          className="cat-row"
                          onPointerEnter={() => setActiveSlice(i)}
                          onPointerLeave={() => setActiveSlice(null)}
                        >
                          <i className="dot" style={{ background: p.color }} />
                          {Icon && <Icon size={14} className="t-faint" />}
                          <span className="grow t-clip">{p.name}</span>
                          {diff !== null && Math.abs(diff) >= 1 && <span className="hide-sm"><Delta value={diff} goodWhen="down" /></span>}
                          <Amt className="t-strong">{fmt.round(p.value)}</Amt>
                        </div>
                      )
                    })}
                  </div>
                </>
              )}
            </div>
          </section>

          {/* ---- insights ---- */}
          <section className="card span-6" aria-label="Worth knowing">
            <div className="card-head">
              <h2 className="card-title row gap-2"><Lightbulb size={16} />Worth knowing</h2>
              <Link to="/insights" className="btn btn-ghost btn-sm">Insights <ArrowRight /></Link>
            </div>
            <div className="list mt-2">
              {data.insights.length === 0 && <Empty title="Nothing to flag">Observations appear here once there is a little history.</Empty>}
              {data.insights.map((it) => {
                const Icon = TONE_ICON[it.tone] || Info
                return (
                  <div key={it.kind} className="list-row" style={{ alignItems: 'flex-start' }}>
                    <span className={`badge ${TONE_CLASS[it.tone] || ''}`} style={{ height: 26, width: 26, padding: 0, justifyContent: 'center', marginTop: 2 }}>
                      <Icon style={{ width: 14, height: 14 }} />
                    </span>
                    <div className="grow">
                      <div className="primary">{it.title}</div>
                      <div className="secondary reveal-on-hover">
                        {fill(it.detail, it, fmt).split(/(\S*\d[\d\s.,]*\S*)/).map((chunk, i) => (/\d/.test(chunk) ? <Amt key={i}>{chunk}</Amt> : chunk))}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </section>

          {/* ---- still to pay / recent ---- */}
          <section className="card span-6" aria-label={m.unpaid.length ? 'Still to pay' : 'Latest expenses'}>
            <div className="card-head">
              <div>
                <h2 className="card-title">{m.unpaid.length ? 'Still to pay' : 'Latest expenses'}</h2>
                {m.unpaid.length > 0 && (
                  <p className="card-sub"><Amt>{fmt.round(m.planned)}</Amt> across {m.unpaid_count} planned {m.unpaid_count === 1 ? 'expense' : 'expenses'}</p>
                )}
              </div>
              <Link to="/monthly" className="btn btn-ghost btn-sm">All <ArrowRight /></Link>
            </div>
            <div className="list mt-2">
              {(m.unpaid.length ? m.unpaid.slice(0, 6) : m.recent).map((e) => {
                const Icon = categoryIcon(e.category_name)
                return (
                  <div key={e.id} className="list-row">
                    <div className="icon-tile"><Icon /></div>
                    <div className="grow">
                      <div className="primary t-clip">{e.subcategory_name || e.category_name}</div>
                      <div className="secondary t-clip">{dayLabel(e.date)} · {e.category_name}{e.account_name ? ` · ${e.account_name}` : ''}</div>
                    </div>
                    <Amt className="t-strong">{fmt.round(e.amount)}</Amt>
                    {!e.paid && (
                      <button className="btn btn-secondary btn-sm" onClick={() => markPaid(e)} disabled={paying === e.id} aria-label={`Mark ${e.subcategory_name || e.category_name} as paid`}>
                        <Check /> <span className="hide-sm">Paid</span>
                      </button>
                    )}
                  </div>
                )
              })}
              {m.unpaid.length === 0 && m.recent.length === 0 && (
                <Empty title="No expenses this month yet" action={<button className="btn btn-primary" onClick={() => openExpense()}><Plus /> New expense</button>}>
                  Record one, or copy your recurring bills into the month from the Month page.
                </Empty>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
