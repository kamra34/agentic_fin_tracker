import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, BarChart3, Sparkles, X } from 'lucide-react'
import { getDailySpend, getExpenseAnalyticsDetail, getExpenseTemplates } from '../lib/api'
import { categoryIcon, makeCategoryColors } from '../lib/categories'
import { monthKey, monthLabel, MONTHS_SHORT, pct } from '../lib/format'
import { useQuery } from '../lib/useQuery'
import { useApp } from '../context/AppContext'
import { CalendarHeatmap, ColumnChart, Sparkline } from '../components/charts'
import { useShell } from '../components/Shell'
import { Amt, CardSkeleton, Delta, Empty, ErrorNote, PageHead, Segmented, useMedia } from '../components/ui'

export default function Insights() {
  const { fmt } = useApp()
  const { openAssistant } = useShell()
  const navigate = useNavigate()
  const wide = useMedia('(min-width: 720px)')
  const { data, error, loading, reload } = useQuery('insights:detail', getExpenseAnalyticsDetail, { staleMs: 60_000 })
  const { data: daily } = useQuery('insights:daily', () => getDailySpend(371), { staleMs: 60_000 })
  const { data: templates } = useQuery('templates:expense', getExpenseTemplates, { staleMs: 60_000 })
  const [range, setRange] = useState(12)
  const [selected, setSelected] = useState(null)

  const colorOf = useMemo(() => makeCategoryColors(data?.categories || []), [data])

  if (loading) {
    return (
      <div className="page">
        <div className="grid grid-12">
          {[0, 1, 2, 3].map((i) => <div key={i} className="span-3 md-6 sm-6"><CardSkeleton height={110} /></div>)}
          <div className="span-12"><CardSkeleton height={320} /></div>
        </div>
      </div>
    )
  }
  if (error || !data) return <div className="page"><ErrorNote error={error} onRetry={reload} /></div>

  const s = data.summary
  if (!s.expense_count) {
    return (
      <div className="page">
        <PageHead title="Insights" sub="Patterns in your spending" />
        <div className="card">
          <Empty icon={<BarChart3 />} title="Nothing to analyse yet" action={<Link to="/monthly" className="btn btn-primary">Open this month <ArrowRight /></Link>}>
            Once a few paid expenses are recorded, trends, category breakdowns and a spending calendar appear here.
          </Empty>
        </div>
      </div>
    )
  }

  const category = selected !== null ? data.categories.find((c) => c.id === selected) : null
  const months = category
    ? (data.category_monthly[String(category.id)] || [])
    : data.monthly_totals.slice(-range)
  const average = months.length ? months.reduce((t, m) => t + m.total, 0) / months.length : 0
  const cats = [...data.categories].sort((a, b) => b.last_12_total - a.last_12_total)
  const last12 = s.last_12_total || 0

  const movers = cats
    .filter((c) => c.prev_12_total > 0 || c.last_12_total > 0)
    .map((c) => ({ ...c, change: c.last_12_total - c.prev_12_total }))
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change))
    .slice(0, 5)
  const hasPrevYear = s.prev_12_total > 0

  const recurring = (templates || []).filter((t) => t.is_active !== false).sort((a, b) => b.amount - a.amount)
  const recurringMonthly = recurring.reduce((t, r) => t + r.amount, 0)

  const sparkFor = (id) => {
    const rows = data.category_monthly[String(id)] || []
    return rows.map((r) => r.total)
  }

  return (
    <div className="page">
      <PageHead title="Insights" sub={`${s.months_of_data} ${s.months_of_data === 1 ? 'month' : 'months'} of history · ${fmt.number(s.expense_count)} paid expenses`}>
        <button className="btn btn-secondary" onClick={() => openAssistant('What stands out in my spending over the last 12 months?')}><Sparkles /> Ask about this</button>
      </PageHead>

      <div className="grid grid-12">
        <div className="card card-pad span-3 md-6 sm-6">
          <div className="stat-label">Last 12 months</div>
          <Amt as="div" className="stat-value">{fmt.round(last12)}</Amt>
          <div className="stat-foot">{hasPrevYear ? <Delta value={s.yoy_change_pct} goodWhen="down" digits={1} label="vs the 12 before" /> : 'Paid expenses'}</div>
        </div>
        <div className="card card-pad span-3 md-6 sm-6">
          <div className="stat-label">Average month</div>
          <Amt as="div" className="stat-value">{fmt.round(s.avg_monthly)}</Amt>
          <div className="stat-foot">Across all {s.months_of_data} months</div>
        </div>
        <div className="card card-pad span-3 md-6 sm-6">
          <div className="stat-label">Average expense</div>
          <Amt as="div" className="stat-value">{fmt.round(s.avg_transaction)}</Amt>
          <div className="stat-foot">{fmt.number(s.expense_count)} recorded</div>
        </div>
        <Link
          className="card card-pad card-link span-3 md-6 sm-6"
          to={s.peak_month ? `/monthly?m=${monthKey(s.peak_month.year, s.peak_month.month)}` : '/monthly'}
        >
          <div className="stat-label">Most expensive month</div>
          <Amt as="div" className="stat-value">{fmt.round(s.peak_month?.total || 0)}</Amt>
          <div className="stat-foot">{s.peak_month ? monthLabel(s.peak_month.year, s.peak_month.month) : '–'}</div>
        </Link>

        {/* ---- trend ---- */}
        <section className="card span-12" aria-label="Spending per month">
          <div className="card-head">
            <div>
              <h2 className="card-title row gap-2">
                {category ? (
                  <>
                    <i className="dot" style={{ background: colorOf(category.id) }} />
                    {category.name} per month
                    <button className="btn-icon sm" onClick={() => setSelected(null)} aria-label="Show all spending"><X /></button>
                  </>
                ) : 'Spending per month'}
              </h2>
              <p className="card-sub">
                Average <Amt>{fmt.round(average)}</Amt>. {category ? 'Last 12 months of this category.' : 'Select a column to open that month.'}
              </p>
            </div>
            {!category && data.monthly_totals.length > 12 && (
              <Segmented label="Range" value={range} onChange={setRange} options={[{ value: 12, label: '12 months' }, { value: 24, label: '24 months' }]} />
            )}
          </div>
          <div className="card-body">
            <ColumnChart
              height={wide ? 280 : 220}
              groups={months.map((m) => ({
                label: m.month === 1 || months.length <= 12 ? (m.month === 1 ? `${MONTHS_SHORT[0]} ’${String(m.year).slice(2)}` : MONTHS_SHORT[m.month - 1]) : MONTHS_SHORT[m.month - 1],
                title: monthLabel(m.year, m.month),
                values: [m.total],
                extra: average > 0 ? [{ name: 'vs average', value: `${m.total >= average ? '+' : '−'}${pct(Math.abs((m.total - average) / average) * 100)}` }] : [],
              }))}
              series={[{ name: category ? category.name : 'Spending', color: category ? colorOf(category.id) : 'var(--expense)' }]}
              format={fmt.round}
              tickFormat={fmt.compact}
              refLines={average > 0 ? [{ value: average, label: 'Average' }] : []}
              onSelect={(i) => navigate(`/monthly?m=${monthKey(months[i].year, months[i].month)}`)}
              ariaLabel="Spending per month"
            />
          </div>
        </section>

        {/* ---- categories ---- */}
        <section className="card span-8" aria-label="Categories">
          <div className="card-head">
            <div>
              <h2 className="card-title">Categories</h2>
              <p className="card-sub">Last 12 months. Select a row to chart it above.</p>
            </div>
          </div>
          <div className="table-wrap mt-2">
            <table className="table">
              <thead>
                <tr>
                  <th>Category</th>
                  <th className="num">12 months</th>
                  <th className="num hide-sm">Share</th>
                  <th className="num hide-sm">Per month</th>
                  {hasPrevYear && <th className="num">Year on year</th>}
                  <th className="hide-sm" style={{ width: 110 }}>Trend</th>
                </tr>
              </thead>
              <tbody>
                {cats.map((c) => {
                  const Icon = categoryIcon(c.name)
                  return (
                    <tr
                      key={c.id}
                      className={selected === c.id ? 'selected' : ''}
                      onClick={() => { setSelected(selected === c.id ? null : c.id); window.scrollTo({ top: 0, behavior: 'smooth' }) }}
                      style={{ cursor: 'pointer' }}
                    >
                      <td>
                        <span className="row gap-2">
                          <i className="dot" style={{ background: colorOf(c.id) }} />
                          <Icon size={15} className="t-faint hide-sm" />
                          <span className="t-strong">{c.name}</span>
                        </span>
                      </td>
                      <td className="num"><Amt>{fmt.round(c.last_12_total)}</Amt></td>
                      <td className="num hide-sm">{last12 > 0 ? pct((c.last_12_total / last12) * 100) : '–'}</td>
                      <td className="num hide-sm"><Amt>{fmt.round(c.avg_monthly_12)}</Amt></td>
                      {hasPrevYear && <td className="num">{c.prev_12_total > 0 ? <Delta value={c.yoy_change} goodWhen="down" /> : <span className="t-faint">new</span>}</td>}
                      <td className="hide-sm"><Sparkline values={sparkFor(c.id)} endColor={colorOf(c.id)} /></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* ---- movers ---- */}
        <section className="card span-4" aria-label="Biggest changes">
          <div className="card-head">
            <div>
              <h2 className="card-title">Biggest changes</h2>
              <p className="card-sub">{hasPrevYear ? 'Last 12 months against the 12 before.' : 'Needs more than a year of history.'}</p>
            </div>
          </div>
          <div className="list mt-2">
            {!hasPrevYear && <Empty title="Not enough history yet">Come back once there is more than a year of expenses.</Empty>}
            {hasPrevYear && movers.map((c) => (
              <div key={c.id} className="list-row">
                <i className="dot" style={{ background: colorOf(c.id) }} />
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="primary t-clip">{c.name}</div>
                  <div className="secondary"><Amt>{fmt.round(c.prev_12_total)}</Amt> → <Amt>{fmt.round(c.last_12_total)}</Amt></div>
                </div>
                <div className="t-right">
                  <Amt as="div" className="t-strong t-num">{fmt.signed(c.change)}</Amt>
                  {c.prev_12_total > 0 && <Delta value={c.yoy_change} goodWhen="down" />}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* ---- calendar ---- */}
        <section className="card span-12" aria-label="Spending calendar">
          <div className="card-head">
            <div>
              <h2 className="card-title">Spending calendar</h2>
              <p className="card-sub">Each square is a day. A stronger colour means more went out, relative to your own typical day.</p>
            </div>
          </div>
          <div className="card-body">
            {daily ? <CalendarHeatmap days={daily} format={fmt.round} /> : <div className="skeleton" style={{ height: 130 }} />}
          </div>
        </section>

        {/* ---- recurring, per year ---- */}
        <section className="card span-12" aria-label="Recurring costs per year">
          <div className="card-head">
            <div>
              <h2 className="card-title">What your recurring bills cost per year</h2>
              <p className="card-sub">
                {recurring.length
                  ? <><Amt>{fmt.round(recurringMonthly)}</Amt> a month is <Amt>{fmt.round(recurringMonthly * 12)}</Amt> a year. Small subscriptions add up.</>
                  : 'Add recurring bills under Control to see them here.'}
              </p>
            </div>
            <Link to="/control/recurring" className="btn btn-ghost btn-sm">Manage <ArrowRight /></Link>
          </div>
          {recurring.length > 0 && (
            <div className="recurring-grid">
              {recurring.map((r) => {
                const Icon = categoryIcon(r.category_name || r.name)
                return (
                  <div key={r.id} className="recurring-item">
                    <div className="icon-tile sm"><Icon /></div>
                    <div className="grow" style={{ minWidth: 0 }}>
                      <div className="t-strong t-clip">{r.name}</div>
                      <div className="t-xs t-faint t-clip"><Amt>{fmt.round(r.amount)}</Amt> a month · {r.category_name}</div>
                    </div>
                    <div className="t-right">
                      <Amt as="div" className="t-strong t-num">{fmt.round(r.amount * 12)}</Amt>
                      <div className="t-xs t-faint">per year</div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
