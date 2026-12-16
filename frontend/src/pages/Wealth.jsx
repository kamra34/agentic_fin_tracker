import { useMemo, useState } from 'react'
import {
  ArrowDownToLine, ArrowUpFromLine, ClipboardCheck, History, Pencil, PiggyBank, Plus, RefreshCw, Trash2,
} from 'lucide-react'
import {
  createSavingsAccount, createSavingsTransaction, deleteSavingsAccount, deleteSavingsTransaction, getSavingsAccounts,
  getSavingsHistory, getSavingsTransactions, updateSavingsAccount,
} from '../lib/api'
import { SAVINGS_TYPES, savingsType } from '../lib/categories'
import { dateLabel, isoDate, monthShort, pct } from '../lib/format'
import { invalidate, useQuery } from '../lib/useQuery'
import { useApp } from '../context/AppContext'
import { Donut, LineChart } from '../components/charts'
import {
  Amt, CardSkeleton, Delta, Empty, ErrorNote, Field, Menu, Modal, PageHead, Segmented, Switch, useMedia,
} from '../components/ui'

const SERIES = ['--series-1', '--series-2', '--series-3', '--series-4', '--series-5', '--series-6', '--series-7', '--series-8']
const TX = {
  deposit: { label: 'Deposit', past: 'Deposited', Icon: ArrowDownToLine },
  withdrawal: { label: 'Withdrawal', past: 'Withdrew', Icon: ArrowUpFromLine },
  value_update: { label: 'New value', past: 'Value set to', Icon: RefreshCw },
}
const refresh = () => invalidate('wealth', 'overview')
// The API stores a timestamp; noon keeps the calendar day stable in every time zone.
const stamp = (day) => `${day}T12:00:00`

function AccountDialog({ account, onClose }) {
  const { toast, toastError } = useApp()
  const editing = Boolean(account?.id)
  const [form, setForm] = useState({
    name: account?.name || '',
    account_type: account?.account_type || 'bank_savings',
    description: account?.description || '',
    is_investment: account ? Boolean(account.is_investment) : false,
    opening: '',
  })
  const [saving, setSaving] = useState(false)
  const set = (patch) => setForm((f) => ({ ...f, ...patch }))
  const valid = form.name.trim().length > 0

  const save = async () => {
    if (!valid || saving) return
    setSaving(true)
    try {
      const payload = {
        name: form.name.trim(),
        account_type: form.account_type,
        description: form.description.trim() || null,
        is_investment: form.is_investment ? 1 : 0,
      }
      if (editing) {
        await updateSavingsAccount(account.id, payload)
      } else {
        const made = await createSavingsAccount(payload)
        if (Number(form.opening) > 0) {
          await createSavingsTransaction({ account_id: made.id, transaction_type: 'deposit', amount: Number(form.opening), transaction_date: stamp(isoDate()), notes: 'Opening balance' })
        }
      }
      refresh()
      toast(editing ? 'Account updated' : `${payload.name} added`)
      onClose()
    } catch (err) {
      toastError(err, 'Could not save the account')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      title={editing ? 'Edit account' : 'New savings account'}
      onClose={onClose}
      onSubmit={save}
      footer={<button type="submit" className="btn btn-primary" disabled={!valid || saving}>{saving ? 'Saving…' : editing ? 'Save changes' : 'Add account'}</button>}
    >
      <div className="form-grid">
        <Field label="Name" className="full">
          <input className="input" value={form.name} maxLength={100} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Index fund" required autoFocus />
        </Field>
        <Field label="Type">
          <select
            className="select"
            value={form.account_type}
            onChange={(e) => set({ account_type: e.target.value, ...(editing ? {} : { is_investment: savingsType(e.target.value).investment }) })}
          >
            {Object.entries(SAVINGS_TYPES).map(([value, t]) => <option key={value} value={value}>{t.label}</option>)}
            {!SAVINGS_TYPES[form.account_type] && <option value={form.account_type}>{savingsType(form.account_type).label}</option>}
          </select>
        </Field>
        {!editing && (
          <Field label="Balance today" hint="Optional. Recorded as the first deposit.">
            <input className="input amt" type="number" inputMode="decimal" min="0" step="0.01" value={form.opening} onChange={(e) => set({ opening: e.target.value })} placeholder="0" />
          </Field>
        )}
        <Field label="Note" className="full">
          <input className="input" value={form.description} maxLength={255} onChange={(e) => set({ description: e.target.value })} placeholder="Optional" />
        </Field>
        <div className="row between gap-3 full">
          <div>
            <div className="t-strong">Counts as an investment</div>
            <div className="t-sm t-faint">Investments show a return on what you put in. Everything else counts as your cash buffer.</div>
          </div>
          <Switch checked={form.is_investment} onChange={(v) => set({ is_investment: v })} label="Counts as an investment" />
        </div>
      </div>
    </Modal>
  )
}

function TransactionDialog({ account, type: initialType, onClose }) {
  const { fmt, toast, toastError } = useApp()
  const [type, setType] = useState(initialType || 'deposit')
  const [amount, setAmount] = useState(initialType === 'value_update' ? String(account.current_value ?? '') : '')
  const [day, setDay] = useState(isoDate())
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const valid = amount !== '' && Number(amount) >= 0 && (type === 'value_update' || Number(amount) > 0) && day

  const save = async () => {
    if (!valid || saving) return
    setSaving(true)
    try {
      await createSavingsTransaction({ account_id: account.id, transaction_type: type, amount: Number(amount), transaction_date: stamp(day), notes: notes.trim() || null })
      refresh()
      toast(`${TX[type].past} ${fmt.round(Number(amount))} · ${account.name}`)
      onClose()
    } catch (err) {
      toastError(err, 'Could not save')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      title={account.name}
      subtitle={<>Currently worth <Amt>{fmt.round(account.current_value)}</Amt></>}
      onClose={onClose}
      onSubmit={save}
      footer={<button type="submit" className="btn btn-primary" disabled={!valid || saving}>{saving ? 'Saving…' : 'Save'}</button>}
    >
      <div className="stack gap-4">
        <Segmented
          label="Kind of entry"
          value={type}
          onChange={(t) => { setType(t); if (t === 'value_update' && amount === '') setAmount(String(account.current_value ?? '')) }}
          options={Object.entries(TX).map(([value, t]) => ({ value, label: t.label }))}
        />
        <div className="amount-entry">
          <input className="amount-input amt" type="number" inputMode="decimal" min="0" step="0.01" placeholder="0" value={amount} onChange={(e) => setAmount(e.target.value)} style={{ width: `${Math.max(String(amount).length, 1) + 0.6}ch` }} aria-label="Amount" autoFocus />
          <span className="amount-unit">{fmt.symbol}</span>
        </div>
        <p className="t-sm t-faint" style={{ marginTop: -6, textAlign: 'center' }}>
          {type === 'deposit' && 'Money you moved into the account.'}
          {type === 'withdrawal' && 'Money you took out of the account.'}
          {type === 'value_update' && 'What the account is worth now. The difference from what you put in is your return.'}
        </p>
        <div className="form-grid">
          <Field label="Date"><input className="input" type="date" value={day} max={isoDate()} onChange={(e) => setDay(e.target.value)} required /></Field>
          <Field label="Note"><input className="input" value={notes} maxLength={255} onChange={(e) => setNotes(e.target.value)} placeholder="Optional" /></Field>
        </div>
      </div>
    </Modal>
  )
}

/** One sitting, every account: type what each is worth today. */
function CheckInDialog({ accounts, onClose }) {
  const { fmt, toast, toastError } = useApp()
  const [values, setValues] = useState(() => Object.fromEntries(accounts.map((a) => [a.id, String(a.current_value ?? 0)])))
  const [saving, setSaving] = useState(false)
  const changed = accounts.filter((a) => values[a.id] !== '' && Number(values[a.id]) >= 0 && Math.abs(Number(values[a.id]) - a.current_value) >= 0.005)
  const delta = changed.reduce((t, a) => t + Number(values[a.id]) - a.current_value, 0)

  const save = async () => {
    if (!changed.length || saving) return
    setSaving(true)
    try {
      await Promise.all(changed.map((a) => createSavingsTransaction({
        account_id: a.id, transaction_type: 'value_update', amount: Number(values[a.id]), transaction_date: stamp(isoDate()), notes: 'Check-in',
      })))
      refresh()
      toast(`Updated ${changed.length} ${changed.length === 1 ? 'account' : 'accounts'} (${fmt.signed(delta)})`)
      onClose()
    } catch (err) {
      refresh()
      toastError(err, 'Some values could not be saved')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      title="Value check-in"
      subtitle="Open your bank and broker apps and type what each account is worth today."
      onClose={onClose}
      onSubmit={save}
      footer={(
        <>
          <span className="t-sm t-muted" style={{ marginRight: 'auto' }}>
            {changed.length ? <>Net change <Amt className="t-strong">{fmt.signed(delta)}</Amt></> : 'Nothing changed yet'}
          </span>
          <button type="submit" className="btn btn-primary" disabled={!changed.length || saving}>{saving ? 'Saving…' : `Save ${changed.length || ''}`.trim()}</button>
        </>
      )}
    >
      <div className="stack gap-3">
        {accounts.map((a, i) => {
          const t = savingsType(a.account_type)
          const diff = values[a.id] === '' ? 0 : Number(values[a.id]) - a.current_value
          return (
            <label key={a.id} className="checkin-row">
              <span className="icon-tile sm"><t.Icon /></span>
              <span className="grow" style={{ minWidth: 0 }}>
                <span className="t-strong t-clip" style={{ display: 'block' }}>{a.name}</span>
                <span className="t-xs t-faint">
                  {Math.abs(diff) >= 0.005 ? <Amt>{fmt.signed(diff)}</Amt> : <>was <Amt>{fmt.round(a.current_value)}</Amt></>}
                </span>
              </span>
              <input
                className="input amt"
                style={{ width: 140, textAlign: 'right' }}
                type="number" inputMode="decimal" min="0" step="0.01"
                value={values[a.id]}
                onChange={(e) => setValues((v) => ({ ...v, [a.id]: e.target.value }))}
                onFocus={(e) => e.target.select()}
                aria-label={`${a.name} value today`}
                autoFocus={i === 0}
              />
            </label>
          )
        })}
      </div>
    </Modal>
  )
}

function HistoryDialog({ account, onClose }) {
  const { fmt, toast, toastError, confirm } = useApp()
  const { data, loading, error, reload } = useQuery(`wealth:tx:${account.id}`, () => getSavingsTransactions(account.id))

  const remove = async (tx) => {
    const ok = await confirm({ title: 'Delete this entry?', message: `${TX[tx.transaction_type]?.label || tx.transaction_type} of ${fmt.round(tx.amount)} on ${dateLabel(tx.transaction_date.slice(0, 10))}. The account value is recalculated.`, confirmLabel: 'Delete', danger: true })
    if (!ok) return
    try {
      await deleteSavingsTransaction(tx.id)
      refresh()
      toast('Entry deleted')
    } catch (err) {
      toastError(err, 'Could not delete the entry')
    }
  }

  return (
    <Modal title={`${account.name} history`} subtitle={data ? `${data.length} ${data.length === 1 ? 'entry' : 'entries'}` : undefined} onClose={onClose} wide>
      {loading && <div className="skeleton" style={{ height: 160 }} />}
      <ErrorNote error={error} onRetry={reload} />
      {data && data.length === 0 && <Empty title="No entries yet" />}
      {data && data.length > 0 && (
        <div className="list" style={{ margin: '0 -20px' }}>
          {data.map((tx) => {
            const t = TX[tx.transaction_type] || { label: tx.transaction_type, Icon: RefreshCw }
            return (
              <div key={tx.id} className="list-row">
                <div className="icon-tile sm"><t.Icon /></div>
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="primary">{t.label}</div>
                  <div className="secondary t-clip">{dateLabel(tx.transaction_date.slice(0, 10))}{tx.notes ? ` · ${tx.notes}` : ''}</div>
                </div>
                <Amt className="t-strong t-num">
                  {tx.transaction_type === 'withdrawal' ? '−' : tx.transaction_type === 'deposit' ? '+' : ''}{fmt.round(tx.amount)}
                </Amt>
                <button className="btn-icon sm" onClick={() => remove(tx)} aria-label="Delete entry"><Trash2 /></button>
              </div>
            )
          })}
        </div>
      )}
    </Modal>
  )
}

export default function Wealth() {
  const { fmt, toast, toastError, confirm } = useApp()
  const wide = useMedia('(min-width: 720px)')
  const { data: accounts, error, loading, reload } = useQuery('wealth:accounts', getSavingsAccounts)
  const { data: history } = useQuery('wealth:history', () => getSavingsHistory(36))
  const [range, setRange] = useState(12)
  const [active, setActive] = useState(null)
  const [dialog, setDialog] = useState(null)

  const model = useMemo(() => {
    const list = [...(accounts || [])].sort((a, b) => b.current_value - a.current_value)
    const ids = list.map((a) => a.id).sort((a, b) => a - b)
    const colorOf = (id) => { const i = ids.indexOf(id); return i >= 0 && i < SERIES.length ? `var(${SERIES[i]})` : 'var(--series-other)' }
    const inv = list.filter((a) => a.is_investment)
    const total = list.reduce((t, a) => t + a.current_value, 0)
    const invested = inv.reduce((t, a) => t + a.total_deposits - a.total_withdrawals, 0)
    const investmentValue = inv.reduce((t, a) => t + a.current_value, 0)
    return { list, colorOf, total, invested, investmentValue, gain: investmentValue - invested, buffer: total - investmentValue }
  }, [accounts])

  if (loading) {
    return (
      <div className="page">
        <div className="grid grid-12">
          <div className="span-8"><CardSkeleton height={380} /></div>
          <div className="span-4"><CardSkeleton height={380} /></div>
        </div>
      </div>
    )
  }
  if (error || !accounts) return <div className="page"><ErrorNote error={error} onRetry={reload} /></div>

  const { list, colorOf, total, invested, gain, buffer } = model
  const points = (history || []).slice(-range)
  const firstWithValue = points.findIndex((p) => p.value > 0)
  const shown = firstWithValue > 0 ? points.slice(firstWithValue) : points
  const previous = history && history.length > 1 ? history[history.length - 2].value : null
  const monthChange = previous ? ((total - previous) / previous) * 100 : null
  const start = shown.length > 1 ? shown[0].value : null
  const parts = list.filter((a) => a.current_value > 0).map((a) => ({ key: a.id, name: a.name, value: a.current_value, color: colorOf(a.id) }))
  const focus = active !== null ? parts[active] : null

  const removeAccount = async (a) => {
    const ok = await confirm({ title: `Delete ${a.name}?`, message: `The account and its ${a.transaction_count} ${a.transaction_count === 1 ? 'entry' : 'entries'} are removed from your net worth and its history. This cannot be undone.`, confirmLabel: 'Delete account', danger: true })
    if (!ok) return
    try {
      await deleteSavingsAccount(a.id)
      refresh()
      toast(`${a.name} deleted`)
    } catch (err) {
      toastError(err, 'Could not delete the account')
    }
  }

  return (
    <div className="page">
      <PageHead title="Wealth" sub="Savings, investments and how they have grown">
        {list.length > 0 && <button className="btn btn-secondary" onClick={() => setDialog({ kind: 'checkin' })}><ClipboardCheck /> Value check-in</button>}
        <button className="btn btn-primary" onClick={() => setDialog({ kind: 'account' })}><Plus /> Add account</button>
      </PageHead>

      {list.length === 0 ? (
        <div className="card">
          <Empty icon={<PiggyBank />} title="Track what you own" action={<button className="btn btn-primary" onClick={() => setDialog({ kind: 'account' })}><Plus /> Add your first account</button>}>
            Add savings accounts, funds, pensions or crypto. Record what you put in and what each is worth, and your net worth and returns are worked out for you.
          </Empty>
        </div>
      ) : (
        <div className="grid grid-12">
          <section className="card card-hero span-8" aria-label="Net worth">
            <div className="card-pad">
              <div className="row between wrap gap-3" style={{ alignItems: 'flex-start' }}>
                <div>
                  <div className="t-eyebrow">Net worth</div>
                  <Amt as="div" className="hero-figure mt-2">{fmt.round(total)}</Amt>
                  <div className="row gap-3 wrap mt-2 t-sm">
                    {monthChange !== null && <Delta value={monthChange} digits={1} label="since last month" />}
                    {start > 0 && shown.length > 2 && <span className="t-faint"><Amt>{fmt.signed(total - start)}</Amt> over {shown.length} months</span>}
                  </div>
                </div>
                {history && history.length > 12 && (
                  <Segmented label="Range" value={range} onChange={setRange} options={[{ value: 12, label: '1 year' }, { value: 24, label: '2 years' }, { value: 36, label: '3 years' }]} />
                )}
              </div>
              <div className="hero-stats">
                <div>
                  <div className="stat-label">Cash buffer</div>
                  <Amt as="div" className="hero-stat-value">{fmt.round(buffer)}</Amt>
                </div>
                <div>
                  <div className="stat-label">Put into investments</div>
                  <Amt as="div" className="hero-stat-value">{fmt.round(invested)}</Amt>
                </div>
                <div>
                  <div className="stat-label">Return</div>
                  <Amt as="div" className="hero-stat-value">{invested > 0 ? fmt.signed(gain) : '–'}</Amt>
                  {invested > 0 && <Delta value={(gain / invested) * 100} digits={1} />}
                </div>
              </div>
              <div className="row between wrap gap-2 mt-4">
                <div className="t-sm t-strong">Over time</div>
                <div className="legend">
                  <span><i className="line" style={{ background: 'var(--series-1)' }} />Net worth</span>
                  <span><i className="line" style={{ background: 'var(--series-3)' }} />Investments</span>
                  <span><i className="dash" />Put in</span>
                </div>
              </div>
              <div className="mt-2">
                {shown.length > 1 ? (
                  <LineChart
                    height={wide ? 250 : 200}
                    labels={shown.map((p) => monthShort(p.year, p.month))}
                    series={[
                      { name: 'Put in', color: 'var(--text-3)', values: shown.map((p) => p.invested), dashed: true },
                      { name: 'Investments', color: 'var(--series-3)', values: shown.map((p) => p.investment_value) },
                      { name: 'Net worth', color: 'var(--series-1)', values: shown.map((p) => p.value), area: true },
                    ]}
                    format={fmt.round}
                    tickFormat={fmt.compact}
                    ariaLabel="Net worth, investment value and money put in, per month"
                  />
                ) : <p className="t-sm t-faint" style={{ padding: '24px 0' }}>The chart fills in as you record values over the coming months.</p>}
              </div>
            </div>
          </section>

          <section className="card span-4" aria-label="Allocation">
            <div className="card-head">
              <div>
                <h2 className="card-title">Where it sits</h2>
                <p className="card-sub">Share of net worth per account</p>
              </div>
            </div>
            <div className="card-body">
              <div className="row center">
                <Donut parts={parts} size={168} thickness={20} active={active} onActive={setActive} format={fmt.round}>
                  <div className="t-xs t-faint t-clip">{focus ? focus.name : 'Total'}</div>
                  <Amt as="div" style={{ fontSize: 18, fontWeight: 640, letterSpacing: '-0.02em' }}>{fmt.round(focus ? focus.value : total)}</Amt>
                  {focus && total > 0 && <div className="t-xs t-faint">{pct((focus.value / total) * 100)}</div>}
                </Donut>
              </div>
              <div className="stack mt-3">
                {parts.map((p, i) => (
                  <div key={p.key} className="cat-row" onPointerEnter={() => setActive(i)} onPointerLeave={() => setActive(null)}>
                    <i className="dot" style={{ background: p.color }} />
                    <span className="grow t-clip">{p.name}</span>
                    <span className="t-faint t-num">{total > 0 ? pct((p.value / total) * 100) : '–'}</span>
                    <Amt className="t-strong t-num">{fmt.round(p.value)}</Amt>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {list.map((a) => {
            const t = savingsType(a.account_type)
            const put = a.total_deposits - a.total_withdrawals
            const last = a.transactions?.[0]
            return (
              <section key={a.id} className="card card-pad span-6" aria-label={a.name}>
                <div className="row gap-3" style={{ alignItems: 'flex-start' }}>
                  <div className="icon-tile" style={{ color: colorOf(a.id) }}><t.Icon /></div>
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="t-strong t-clip" style={{ fontSize: 15 }}>{a.name}</div>
                    <div className="t-xs t-faint t-clip">{t.label}{a.is_investment ? '' : ' · cash buffer'}{a.description ? ` · ${a.description}` : ''}</div>
                  </div>
                  <Menu
                    label={`Actions for ${a.name}`}
                    items={[
                      { label: 'Withdraw', icon: <ArrowUpFromLine />, onClick: () => setDialog({ kind: 'tx', account: a, type: 'withdrawal' }) },
                      { label: 'History', icon: <History />, onClick: () => setDialog({ kind: 'history', account: a }) },
                      { label: 'Edit account', icon: <Pencil />, onClick: () => setDialog({ kind: 'account', account: a }) },
                      'sep',
                      { label: 'Delete account', icon: <Trash2 />, danger: true, onClick: () => removeAccount(a) },
                    ]}
                  />
                </div>
                <div className="row between gap-3 mt-4" style={{ alignItems: 'flex-end' }}>
                  <div>
                    <Amt as="div" className="stat-value" style={{ marginTop: 0 }}>{fmt.round(a.current_value)}</Amt>
                    <div className="stat-foot">
                      {put > 0 && <Delta value={a.profit_loss_percentage} digits={1} />}
                      <span><Amt>{fmt.signed(a.profit_loss)}</Amt> on <Amt>{fmt.round(put)}</Amt> put in</span>
                    </div>
                  </div>
                </div>
                <div className="row gap-2 mt-4 wrap">
                  <button className="btn btn-secondary btn-sm" onClick={() => setDialog({ kind: 'tx', account: a, type: 'deposit' })}><ArrowDownToLine /> Deposit</button>
                  <button className="btn btn-secondary btn-sm" onClick={() => setDialog({ kind: 'tx', account: a, type: 'value_update' })}><RefreshCw /> Update value</button>
                  {last && <span className="t-xs t-faint" style={{ marginLeft: 'auto' }}>Last entry {dateLabel(last.transaction_date.slice(0, 10))}</span>}
                </div>
              </section>
            )
          })}
        </div>
      )}

      {dialog?.kind === 'account' && <AccountDialog account={dialog.account} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'tx' && <TransactionDialog account={dialog.account} type={dialog.type} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'checkin' && <CheckInDialog accounts={list} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'history' && <HistoryDialog account={dialog.account} onClose={() => setDialog(null)} />}
    </div>
  )
}
