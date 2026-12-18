import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Check, CheckCheck, Download, Pencil, Plus, Receipt, Repeat, Search, Trash2, Wallet, X,
} from 'lucide-react'
import {
  createMonthlyIncome, deleteMonthlyIncome, generateExpensesFromTemplates, generateMonthlyIncomes, getMonthlyAllData,
  updateExpense, updateMonthlyIncome,
} from '../lib/api'
import { categoryIcon, makeCategoryColors } from '../lib/categories'
import { dayLabel, downloadCsv, initials, isoDate, monthKey, monthLabel, MONTHS, pct } from '../lib/format'
import { invalidate, useQuery } from '../lib/useQuery'
import { useApp } from '../context/AppContext'
import { FlowChart } from '../components/charts'
import { useReferenceData } from '../components/ExpenseEditor'
import { useShell } from '../components/Shell'
import {
  Amt, CardSkeleton, Delta, Empty, ErrorNote, Field, Menu, Modal, MonthStepper, Segmented, useMedia,
} from '../components/ui'

const sum = (list, pick = (x) => x.amount) => list.reduce((s, x) => s + (Number(pick(x)) || 0), 0)
const expenseName = (e) => e.subcategory_obj?.name || e.subcategory || e.category_name || 'Expense'

function IncomeDialog({ income, month, accounts, onClose }) {
  const { fmt, toast, toastError } = useApp()
  const editing = Boolean(income?.id)
  const [form, setForm] = useState({
    source_name: income?.source_name || '',
    amount: income?.amount ?? '',
    account_id: income?.account_id ? String(income.account_id) : '',
    description: income?.description || '',
  })
  const [saving, setSaving] = useState(false)
  const set = (patch) => setForm((f) => ({ ...f, ...patch }))
  const valid = form.source_name.trim() && Number(form.amount) >= 0 && form.amount !== ''

  const save = async () => {
    if (!valid || saving) return
    setSaving(true)
    const payload = {
      source_name: form.source_name.trim(),
      amount: Number(form.amount),
      account_id: form.account_id ? Number(form.account_id) : null,
      description: form.description.trim() || null,
    }
    try {
      if (editing) await updateMonthlyIncome(income.id, payload)
      else await createMonthlyIncome({ ...payload, month, is_one_time: true })
      invalidate('month:', 'overview', 'insights')
      toast(editing ? 'Income updated' : `Added ${fmt.round(payload.amount)} of income`)
      onClose()
    } catch (err) {
      toastError(err, 'Could not save the income')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      title={editing ? 'Edit income' : 'Add income'}
      subtitle={editing ? 'Changes apply to this month only.' : 'A one-off for this month, such as a bonus or a refund.'}
      onClose={onClose}
      onSubmit={save}
      footer={<button type="submit" className="btn btn-primary" disabled={!valid || saving}>{saving ? 'Saving…' : editing ? 'Save changes' : 'Add income'}</button>}
    >
      <div className="form-grid">
        <Field label="Source" className="full">
          <input className="input" value={form.source_name} maxLength={100} onChange={(e) => set({ source_name: e.target.value })} placeholder="e.g. Bonus" required autoFocus />
        </Field>
        <Field label={`Amount (${fmt.symbol})`}>
          <input className="input amt" type="number" inputMode="decimal" min="0" step="0.01" value={form.amount} onChange={(e) => set({ amount: e.target.value })} required />
        </Field>
        <Field label="Lands in">
          <select className="select" value={form.account_id} onChange={(e) => set({ account_id: e.target.value })}>
            <option value="">Not assigned</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} · {a.owner_name}</option>)}
          </select>
        </Field>
        <Field label="Note" className="full">
          <input className="input" value={form.description} maxLength={255} onChange={(e) => set({ description: e.target.value })} placeholder="Optional" />
        </Field>
      </div>
    </Modal>
  )
}

export default function Month() {
  const { fmt, toast, toastError, confirm } = useApp()
  const { openExpense } = useShell()
  const [params, setParams] = useSearchParams()
  const today = new Date()
  const match = /^(\d{4})-(\d{2})$/.exec(params.get('m') || '')
  const year = match ? Number(match[1]) : today.getFullYear()
  const month = match ? Math.min(12, Math.max(1, Number(match[2]))) : today.getMonth() + 1
  const key = monthKey(year, month)
  const isCurrent = year === today.getFullYear() && month === today.getMonth() + 1
  const isPast = year * 12 + month < today.getFullYear() * 12 + today.getMonth() + 1
  const wide = useMedia('(min-width: 720px)')

  const { data, error, loading, reload, mutate } = useQuery(`month:${key}`, () => getMonthlyAllData(year, month))
  const { data: ref } = useReferenceData()
  const accounts = ref?.accounts || []
  const colorOf = useMemo(() => makeCategoryColors(ref?.categories || []), [ref])
  const monthsWithData = useMemo(() => new Set((ref?.months || []).map((m) => monthKey(m.year, m.month))), [ref])

  const [status, setStatus] = useState('all')
  const [groupBy, setGroupBy] = useState('day')
  const [query, setQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState(null)
  const [accountFilter, setAccountFilter] = useState(null)
  const [incomeDialog, setIncomeDialog] = useState(null)
  const [busy, setBusy] = useState(false)

  const setMonth = (y, m) => {
    setCategoryFilter(null)
    setAccountFilter(null)
    setParams(y === today.getFullYear() && m === today.getMonth() + 1 ? {} : { m: monthKey(y, m) }, { replace: true })
  }

  const expenses = data?.expenses || []
  const incomes = data?.incomes || []
  const model = useMemo(() => {
    const paid = expenses.filter((e) => e.status)
    const unpaid = expenses.filter((e) => !e.status)
    const income = sum(incomes)
    const spent = sum(paid)
    const planned = sum(unpaid)

    const cats = new Map()
    const accts = new Map()
    for (const e of expenses) {
      const c = cats.get(e.category_id) || { id: e.category_id, name: e.category_name || 'Uncategorised', paid: 0, planned: 0, count: 0 }
      c[e.status ? 'paid' : 'planned'] += e.amount
      c.count += 1
      cats.set(e.category_id, c)
      const a = accts.get(e.account_id) || { id: e.account_id, name: e.account?.name || 'No account', owner: e.account?.owner_name, funded: e.account?.funded_by_account_id, paid: 0, planned: 0, count: 0 }
      a[e.status ? 'paid' : 'planned'] += e.amount
      a.count += 1
      accts.set(e.account_id, a)
    }
    const categories = [...cats.values()].map((c) => ({ ...c, total: c.paid + c.planned })).sort((a, b) => b.total - a.total)
    const byAccount = [...accts.values()].map((a) => ({ ...a, total: a.paid + a.planned })).sort((a, b) => b.total - a.total)
    return { paid, unpaid, income, spent, planned, left: income - spent - planned, categories, byAccount }
  }, [expenses, incomes])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return expenses.filter((e) => {
      if (status === 'paid' && !e.status) return false
      if (status === 'planned' && e.status) return false
      if (categoryFilter !== null && e.category_id !== categoryFilter) return false
      if (accountFilter !== null && e.account_id !== accountFilter) return false
      if (!q) return true
      return [expenseName(e), e.category_name, e.account?.name, String(e.amount)].some((t) => (t || '').toLowerCase().includes(q))
    })
  }, [expenses, status, query, categoryFilter, accountFilter])

  const groups = useMemo(() => {
    const map = new Map()
    const sorted = [...visible].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id))
    for (const e of sorted) {
      const k = groupBy === 'day' ? e.date : e.category_id
      if (!map.has(k)) map.set(k, { key: k, label: groupBy === 'day' ? dayLabel(e.date) : (e.category_name || 'Uncategorised'), items: [] })
      map.get(k).items.push(e)
    }
    const list = [...map.values()].map((g) => ({ ...g, total: sum(g.items) }))
    return groupBy === 'category' ? list.sort((a, b) => b.total - a.total) : list
  }, [visible, groupBy])

  if (loading) {
    return (
      <div className="page">
        <div className="grid grid-12">
          {[0, 1, 2, 3].map((i) => <div key={i} className="span-3 md-6 sm-6"><CardSkeleton height={110} /></div>)}
          <div className="span-8"><CardSkeleton height={420} /></div>
          <div className="span-4"><CardSkeleton height={420} /></div>
        </div>
      </div>
    )
  }
  if (error || !data) return <div className="page"><ErrorNote error={error} onRetry={reload} /></div>

  const { income, spent, planned, left } = model
  const cmp = data.comparison || { prev_total: 0, avg3_total: 0, by_category: {} }
  const usual = cmp.avg3_total || 0
  const empty = expenses.length === 0 && incomes.length === 0
  const defaultDate = isCurrent ? isoDate() : `${key}-01`
  const filtered = status !== 'all' || query.trim() || categoryFilter !== null || accountFilter !== null

  const togglePaid = async (e) => {
    const next = !e.status
    mutate((d) => ({ ...d, expenses: d.expenses.map((x) => (x.id === e.id ? { ...x, status: next } : x)) }))
    try {
      await updateExpense(e.id, { status: next })
      invalidate('overview', 'insights')
    } catch (err) {
      mutate((d) => ({ ...d, expenses: d.expenses.map((x) => (x.id === e.id ? { ...x, status: e.status } : x)) }))
      toastError(err, 'Could not update the expense')
    }
  }

  const markAllPaid = async () => {
    const targets = model.unpaid
    const ok = await confirm({
      title: `Mark ${targets.length} planned ${targets.length === 1 ? 'expense' : 'expenses'} as paid?`,
      message: `${fmt.round(planned)} moves from planned into what you have spent in ${MONTHS[month - 1]}.`,
      confirmLabel: 'Mark all paid',
    })
    if (!ok) return
    setBusy(true)
    try {
      await Promise.all(targets.map((e) => updateExpense(e.id, { status: true })))
      toast(`${targets.length} marked as paid`)
    } catch (err) {
      toastError(err, 'Some expenses could not be updated')
    } finally {
      invalidate('month:', 'overview', 'insights')
      setBusy(false)
    }
  }

  const addRecurringBills = async () => {
    setBusy(true)
    try {
      const made = await generateExpensesFromTemplates(year, month)
      invalidate('month:', 'overview', 'insights', 'reference')
      toast(made.length ? `Added ${made.length} recurring ${made.length === 1 ? 'bill' : 'bills'} as planned` : 'Recurring bills are already in this month')
    } catch (err) {
      toastError(err, 'Could not add the recurring bills')
    } finally {
      setBusy(false)
    }
  }

  const addRecurringIncome = async () => {
    setBusy(true)
    try {
      const made = await generateMonthlyIncomes(key)
      invalidate('month:', 'overview', 'insights')
      toast(made.length ? `Added ${made.length} recurring income ${made.length === 1 ? 'source' : 'sources'}` : 'Recurring income is already in this month')
    } catch (err) {
      toastError(err, 'Could not add the recurring income')
    } finally {
      setBusy(false)
    }
  }

  const removeIncome = async (inc) => {
    const ok = await confirm({ title: `Remove ${inc.source_name}?`, message: `${fmt.round(inc.amount)} is taken out of ${monthLabel(year, month)}. The recurring source itself is not changed.`, confirmLabel: 'Remove', danger: true })
    if (!ok) return
    try {
      await deleteMonthlyIncome(inc.id)
      invalidate('month:', 'overview', 'insights')
      toast('Income removed')
    } catch (err) {
      toastError(err, 'Could not remove the income')
    }
  }

  const exportCsv = () => {
    const rows = [['Date', 'Category', 'Subcategory', 'Paid from', 'Owner', 'Amount', 'Paid']]
    for (const e of [...expenses].sort((a, b) => (a.date < b.date ? -1 : 1))) {
      rows.push([e.date, e.category_name || '', e.subcategory_obj?.name || e.subcategory || '', e.account?.name || '', e.account?.owner_name || '', e.amount, e.status ? 'yes' : 'no'])
    }
    downloadCsv(`expenses-${key}.csv`, rows)
  }

  // --- money flow: income sources on the left, categories and what is left on the right
  const bySource = new Map()
  for (const inc of incomes) bySource.set(inc.source_name, (bySource.get(inc.source_name) || 0) + inc.amount)
  const flowLeft = [...bySource.entries()].map(([name, value]) => ({ key: name, name, value, color: 'var(--income)' }))
  const outflow = spent + planned
  if (outflow > income && income > 0) flowLeft.push({ key: '_short', name: 'Not covered', value: outflow - income, color: 'var(--series-other)' })
  const topCats = model.categories.length > 8 ? model.categories.slice(0, 7) : model.categories
  const restCats = model.categories.slice(topCats.length)
  const flowRight = topCats.map((c) => ({ key: c.id, name: c.name, value: c.total, color: colorOf(c.id) }))
  if (restCats.length) flowRight.push({ key: '_rest', name: `${restCats.length} more`, value: sum(restCats, (c) => c.total), color: 'var(--series-other)' })
  if (left > 0) flowRight.push({ key: '_left', name: isPast ? 'Kept' : 'Left over', value: left, color: 'var(--accent)' })
  const showFlow = income > 0 && outflow > 0

  const catMax = Math.max(1, ...model.categories.map((c) => Math.max(c.total, cmp.by_category?.[c.id]?.avg3 || 0)))
  const people = (data.owner_net?.owners || []).filter((o) => o.income_total > 0 || o.expense_total > 0)
  const activeCategory = categoryFilter !== null ? model.categories.find((c) => c.id === categoryFilter) : null
  const activeAccount = accountFilter !== null ? model.byAccount.find((a) => a.id === accountFilter) : null

  return (
    <div className="page">
      <div className="page-head month-head">
        <MonthStepper
          year={year}
          month={month}
          onChange={setMonth}
          maxYear={today.getFullYear() + 1}
          maxMonth={12}
          hasData={(y, m) => monthsWithData.has(monthKey(y, m))}
        />
        <div className="row gap-2">
          {!isCurrent && <button className="btn btn-ghost btn-sm" onClick={() => setMonth(today.getFullYear(), today.getMonth() + 1)}>Today</button>}
          <button className="btn btn-primary hide-sm" onClick={() => openExpense({ defaults: { date: defaultDate } })}><Plus /> New expense</button>
          <Menu
            label="Month actions"
            items={[
              { label: 'Add recurring bills', icon: <Repeat />, onClick: addRecurringBills },
              { label: 'Add recurring income', icon: <Wallet />, onClick: addRecurringIncome },
              { label: 'Add one-off income', icon: <Plus />, onClick: () => setIncomeDialog({}) },
              'sep',
              model.unpaid.length > 0 && { label: 'Mark everything as paid', icon: <CheckCheck />, onClick: markAllPaid },
              expenses.length > 0 && { label: 'Export expenses (CSV)', icon: <Download />, onClick: exportCsv },
            ]}
          />
        </div>
      </div>

      {empty ? (
        <div className="card">
          <Empty
            icon={<Receipt />}
            title={`Nothing recorded for ${monthLabel(year, month)}`}
            action={(
              <div className="row gap-2 wrap center">
                <button className="btn btn-primary" disabled={busy} onClick={async () => { await addRecurringIncome(); await addRecurringBills() }}><Repeat /> Start from recurring</button>
                <button className="btn btn-secondary" onClick={() => openExpense({ defaults: { date: defaultDate } })}><Plus /> New expense</button>
              </div>
            )}
          >
            Copy in your recurring income and bills with one click, or add things one at a time. Recurring items are managed under <Link to="/control/recurring" className="t-accent">Control</Link>.
          </Empty>
        </div>
      ) : (
        <div className="grid grid-12">
          {/* ---- summary ---- */}
          <div className="card card-pad span-3 md-6 sm-6">
            <div className="stat-label"><i className="dot" style={{ background: 'var(--income)' }} />Income</div>
            <Amt as="div" className="stat-value">{fmt.round(income)}</Amt>
            <div className="stat-foot">{incomes.length} {incomes.length === 1 ? 'source' : 'sources'}</div>
          </div>
          <div className="card card-pad span-3 md-6 sm-6">
            <div className="stat-label"><i className="dot" style={{ background: 'var(--expense)' }} />Spent</div>
            <Amt as="div" className="stat-value">{fmt.round(spent)}</Amt>
            <div className="stat-foot">
              {isPast && cmp.prev_total > 0
                ? <Delta value={((spent - cmp.prev_total) / cmp.prev_total) * 100} goodWhen="down" label="vs the month before" />
                : usual > 0 ? `${pct((spent / usual) * 100)} of a usual month` : `${model.paid.length} paid`}
            </div>
          </div>
          <div className="card card-pad span-3 md-6 sm-6">
            <div className="stat-label"><i className="dot" />Planned</div>
            <Amt as="div" className="stat-value">{fmt.round(planned)}</Amt>
            <div className="stat-foot">
              {model.unpaid.length ? `${model.unpaid.length} not paid yet` : 'Everything is paid'}
            </div>
          </div>
          <div className="card card-pad card-hero span-3 md-6 sm-6">
            <div className="stat-label">{isPast ? 'Kept' : 'Left'}</div>
            <Amt as="div" className={`stat-value ${left < 0 ? 't-down' : ''}`}>{fmt.round(left)}</Amt>
            <div className="stat-foot">
              {income > 0 ? `${pct((left / income) * 100)} of income` : 'No income recorded'}
            </div>
          </div>

          {/* ---- flow + categories ---- */}
          {showFlow && (
            <section className="card span-7" aria-label="Money flow">
              <div className="card-head">
                <div>
                  <h2 className="card-title">Money flow</h2>
                  <p className="card-sub">Where {MONTHS[month - 1]}’s income comes from and where it goes{planned > 0 ? ', planned included' : ''}.</p>
                </div>
              </div>
              <div className="card-body">
                <FlowChart left={flowLeft} right={flowRight} height={wide ? 340 : Math.max(300, Math.max(flowLeft.length, flowRight.length) * 32 + 16)} format={fmt.round} />
              </div>
            </section>
          )}
          <section className={`card ${showFlow ? 'span-5' : 'span-12'}`} aria-label="Categories">
            <div className="card-head">
              <div>
                <h2 className="card-title">By category</h2>
                <p className="card-sub">{usual > 0 ? 'The tick marks your average over the previous 3 months.' : 'Select one to filter the list below.'}</p>
              </div>
            </div>
            <div className="card-body stack gap-1">
              {model.categories.length === 0 && <Empty title="No expenses yet" />}
              {model.categories.map((c) => {
                const avg = cmp.by_category?.[c.id]?.avg3 || 0
                const diff = avg > 0 ? ((c.total - avg) / avg) * 100 : null
                const Icon = categoryIcon(c.name)
                return (
                  <button
                    key={c.id}
                    type="button"
                    className={`cat-bar ${categoryFilter === c.id ? 'active' : ''}`}
                    aria-pressed={categoryFilter === c.id}
                    onClick={() => setCategoryFilter(categoryFilter === c.id ? null : c.id)}
                    title={avg > 0 ? `Usual: ${fmt.round(avg)}` : undefined}
                  >
                    <span className="row gap-2">
                      <Icon size={14} className="t-faint" />
                      <span className="grow t-clip" style={{ textAlign: 'left' }}>{c.name}</span>
                      {isPast && diff !== null && Math.abs(diff) >= 1 && <Delta value={diff} goodWhen="down" />}
                      <Amt className="t-strong t-num">{fmt.round(c.total)}</Amt>
                    </span>
                    <span className="cat-bar-track chart-private">
                      <span className="cat-bar-fill" style={{ width: `${(c.paid / catMax) * 100}%`, background: colorOf(c.id) }} />
                      {c.planned > 0 && <span className="cat-bar-fill planned" style={{ width: `${(c.planned / catMax) * 100}%`, background: colorOf(c.id) }} />}
                      {avg > 0 && <span className="cat-bar-tick" style={{ left: `${(avg / catMax) * 100}%` }} />}
                    </span>
                  </button>
                )
              })}
              {planned > 0 && model.categories.length > 0 && (
                <div className="legend mt-2">
                  <span><i style={{ background: 'var(--text-2)' }} />Paid</span>
                  <span><i style={{ background: 'var(--text-2)', opacity: 0.35 }} />Planned</span>
                </div>
              )}
            </div>
          </section>

          {/* ---- expenses ---- */}
          <section className="card span-8" aria-label="Expenses" id="expenses">
            <div className="card-head">
              <div>
                <h2 className="card-title">Expenses</h2>
                <p className="card-sub">
                  {filtered
                    ? <><Amt>{fmt.round(sum(visible))}</Amt> across {visible.length} of {expenses.length}</>
                    : `${expenses.length} this month. Tick one off when it is paid.`}
                </p>
              </div>
              <button className="btn btn-secondary btn-sm" onClick={() => openExpense({ defaults: { date: defaultDate } })}><Plus /> Add</button>
            </div>
            <div className="exp-toolbar">
              <div className="input-group grow">
                <Search />
                <input className="input input-sm" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search expenses" aria-label="Search expenses" />
              </div>
              <Segmented
                label="Status"
                value={status}
                onChange={setStatus}
                options={[{ value: 'all', label: 'All' }, { value: 'paid', label: 'Paid' }, { value: 'planned', label: `Planned${model.unpaid.length ? ` ${model.unpaid.length}` : ''}` }]}
              />
              <Segmented label="Group by" value={groupBy} onChange={setGroupBy} options={[{ value: 'day', label: 'By day' }, { value: 'category', label: 'By category' }]} />
            </div>
            {(activeCategory || activeAccount) && (
              <div className="row gap-2 wrap" style={{ padding: '0 20px 10px' }}>
                {activeCategory && <button className="chip" aria-pressed="true" onClick={() => setCategoryFilter(null)}>{activeCategory.name} <X /></button>}
                {activeAccount && <button className="chip" aria-pressed="true" onClick={() => setAccountFilter(null)}>{activeAccount.name} <X /></button>}
              </div>
            )}
            {visible.length === 0 ? (
              <Empty title={expenses.length ? 'No expenses match' : 'No expenses yet'}>
                {expenses.length ? 'Try a different search or clear the filters.' : 'Add one, or copy in your recurring bills from the menu at the top.'}
              </Empty>
            ) : groups.map((g) => (
              <div key={g.key} className="exp-group">
                <div className="exp-group-head">
                  <span>{g.label}</span>
                  <Amt>{fmt.round(g.total)}</Amt>
                </div>
                {g.items.map((e) => {
                  const Icon = categoryIcon(e.category_name)
                  return (
                    <div
                      key={e.id}
                      className={`list-row clickable exp-row ${e.status ? '' : 'is-planned'}`}
                      onClick={() => openExpense({ expense: e })}
                      onKeyDown={(ev) => { if (ev.key === 'Enter' && ev.target === ev.currentTarget) openExpense({ expense: e }) }}
                      tabIndex={0}
                      role="button"
                      aria-label={`Edit ${expenseName(e)}, ${fmt.round(e.amount)}`}
                    >
                      <button
                        type="button"
                        className={`check ${e.status ? 'on' : ''}`}
                        role="checkbox"
                        aria-checked={e.status}
                        aria-label={`${expenseName(e)} paid`}
                        title={e.status ? 'Paid. Select to mark as planned.' : 'Planned. Select to mark as paid.'}
                        onClick={(ev) => { ev.stopPropagation(); togglePaid(e) }}
                      >
                        <Check />
                      </button>
                      <div className="icon-tile sm hide-sm" style={{ color: colorOf(e.category_id) }}><Icon /></div>
                      <div className="grow" style={{ minWidth: 0 }}>
                        <div className="primary t-clip">{expenseName(e)}</div>
                        <div className="secondary t-clip">
                          {groupBy === 'day' ? e.category_name : dayLabel(e.date)}
                          {e.account?.name ? ` · ${e.account.name}` : ''}
                          {!e.status && ' · planned'}
                        </div>
                      </div>
                      <Amt className="t-strong t-num">{fmt.money(e.amount)}</Amt>
                    </div>
                  )
                })}
              </div>
            ))}
          </section>

          {/* ---- side column ---- */}
          <div className="span-4 stack gap-4">
            <section className="card" aria-label="Income">
              <div className="card-head">
                <div>
                  <h2 className="card-title">Income</h2>
                  <p className="card-sub"><Amt>{fmt.round(income)}</Amt> this month</p>
                </div>
                <button className="btn btn-secondary btn-sm" onClick={() => setIncomeDialog({})}><Plus /> Add</button>
              </div>
              <div className="list mt-2">
                {incomes.length === 0 && (
                  <Empty title="No income yet" action={<button className="btn btn-secondary btn-sm" disabled={busy} onClick={addRecurringIncome}><Repeat /> Add recurring income</button>} />
                )}
                {incomes.map((inc) => {
                  const account = accounts.find((a) => a.id === inc.account_id)
                  return (
                    <div key={inc.id} className="list-row">
                      <div className="grow" style={{ minWidth: 0 }}>
                        <div className="primary t-clip">{inc.source_name}</div>
                        <div className="secondary t-clip">
                          {inc.is_one_time ? 'One-off' : 'Recurring'}{account ? ` · ${account.name}` : ''}{inc.description ? ` · ${inc.description}` : ''}
                        </div>
                      </div>
                      <Amt className="t-strong t-num">{fmt.round(inc.amount)}</Amt>
                      <Menu
                        label={`Actions for ${inc.source_name}`}
                        items={[
                          { label: 'Edit', icon: <Pencil />, onClick: () => setIncomeDialog(inc) },
                          { label: 'Remove', icon: <Trash2 />, danger: true, onClick: () => removeIncome(inc) },
                        ]}
                      />
                    </div>
                  )
                })}
              </div>
            </section>

            {model.byAccount.length > 0 && (
              <section className="card" aria-label="By account">
                <div className="card-head">
                  <div>
                    <h2 className="card-title">Needed on each account</h2>
                    <p className="card-sub">Paid so far against everything due from it.</p>
                  </div>
                </div>
                <div className="card-body stack gap-3">
                  {model.byAccount.map((a) => {
                    const source = a.funded ? accounts.find((x) => x.id === a.funded) : null
                    return (
                      <button
                        key={a.id}
                        type="button"
                        className={`acct-row ${accountFilter === a.id ? 'active' : ''}`}
                        aria-pressed={accountFilter === a.id}
                        onClick={() => { setAccountFilter(accountFilter === a.id ? null : a.id); document.getElementById('expenses')?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }}
                      >
                        <span className="row between gap-2">
                          <span className="t-clip t-strong">{a.name}</span>
                          <Amt className="t-strong t-num">{fmt.round(a.total)}</Amt>
                        </span>
                        <span className="row between gap-2 t-xs t-faint">
                          <span className="t-clip">{a.owner}{source ? ` · funded from ${source.name}` : ''}</span>
                          <span>{a.planned > 0 ? <><Amt>{fmt.round(a.planned)}</Amt> still to pay</> : 'all paid'}</span>
                        </span>
                        <span className="meter thin chart-private" style={{ marginTop: 6 }}>
                          <span style={{ width: `${a.total > 0 ? (a.paid / a.total) * 100 : 0}%` }} />
                        </span>
                      </button>
                    )
                  })}
                </div>
              </section>
            )}

            {people.length > 0 && (
              <section className="card" aria-label="Per person">
                <div className="card-head">
                  <div>
                    <h2 className="card-title">Left per person</h2>
                    <p className="card-sub">Income minus paid expenses, with funded accounts counted on whoever funds them.</p>
                  </div>
                </div>
                <div className="list mt-2">
                  {people.map((o) => (
                    <div key={o.owner_name} className="list-row">
                      <span className="avatar">{initials(o.owner_name)}</span>
                      <div className="grow" style={{ minWidth: 0 }}>
                        <div className="primary t-clip">{o.owner_name}</div>
                        <div className="secondary"><Amt>{fmt.round(o.income_total)}</Amt> in · <Amt>{fmt.round(o.expense_total)}</Amt> out</div>
                      </div>
                      <Amt className={`t-strong t-num ${o.net < 0 ? 't-down' : ''}`}>{fmt.round(o.net)}</Amt>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>
      )}

      {incomeDialog && <IncomeDialog income={incomeDialog.id ? incomeDialog : null} month={key} accounts={accounts} onClose={() => setIncomeDialog(null)} />}
    </div>
  )
}
