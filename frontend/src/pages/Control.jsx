import { useState } from 'react'
import { Link, Navigate, NavLink, useParams } from 'react-router-dom'
import { ArrowRight, CreditCard, Merge, Pencil, PiggyBank, Plus, Repeat, Tags, Trash2, Wallet, X } from 'lucide-react'
import {
  createAccount, createCategory, createExpenseTemplate, createIncomeTemplate, createSubcategory, deleteAccount, deleteCategory,
  deleteExpenseTemplate, deleteIncomeTemplate, deleteSavingsAccount, deleteSubcategory, getAccountsWithStats, getCategoriesWithStats,
  getExpenseTemplates, getIncomeTemplates, getSavingsAccounts, mergeCategories, updateAccount, updateCategory, updateExpenseTemplate,
  updateIncomeTemplate, updateSubcategory,
} from '../lib/api'
import { categoryIcon, makeCategoryColors, savingsType } from '../lib/categories'
import { initials } from '../lib/format'
import { invalidate, useQuery } from '../lib/useQuery'
import { useApp } from '../context/AppContext'
import SavingsAccountDialog from '../components/SavingsAccountDialog'
import { Amt, CardSkeleton, Empty, ErrorNote, Field, Menu, Modal, PageHead } from '../components/ui'

const TABS = [
  { id: 'recurring', label: 'Recurring bills', Icon: Repeat },
  { id: 'income', label: 'Income', Icon: Wallet },
  { id: 'accounts', label: 'Accounts', Icon: CreditCard },
  { id: 'categories', label: 'Categories', Icon: Tags },
  { id: 'savings', label: 'Savings and investments', Icon: PiggyBank },
]
const changed = () => invalidate('setup', 'reference', 'templates', 'overview', 'month:', 'insights')
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** One text field: used to name or rename a category or subcategory. */
function NameDialog({ title, subtitle, initial = '', label = 'Name', placeholder, action = 'Save', onSave, onClose }) {
  const { toastError } = useApp()
  const [name, setName] = useState(initial)
  const [saving, setSaving] = useState(false)
  const valid = name.trim().length > 0 && name.trim() !== initial
  const save = async () => {
    if (!valid || saving) return
    setSaving(true)
    try {
      await onSave(name.trim())
      onClose()
    } catch (err) {
      toastError(err, 'Could not save')
      setSaving(false)
    }
  }
  return (
    <Modal title={title} subtitle={subtitle} onClose={onClose} onSubmit={save} footer={<button type="submit" className="btn btn-primary" disabled={!valid || saving}>{saving ? 'Saving…' : action}</button>}>
      <Field label={label}>
        <input className="input" value={name} maxLength={50} onChange={(e) => setName(e.target.value)} placeholder={placeholder} autoFocus required />
      </Field>
    </Modal>
  )
}

/* ------------------------------------------------------------------ categories */

function MergeDialog({ source, categories, onClose }) {
  const { toast, toastError } = useApp()
  const [target, setTarget] = useState('')
  const [saving, setSaving] = useState(false)
  const save = async () => {
    if (!target || saving) return
    setSaving(true)
    try {
      await mergeCategories(source.id, Number(target))
      changed()
      toast(`${source.name} merged into ${categories.find((c) => String(c.id) === target)?.name}`)
      onClose()
    } catch (err) {
      toastError(err, 'Could not merge')
      setSaving(false)
    }
  }
  return (
    <Modal
      title={`Merge ${source.name} into…`}
      subtitle={`All ${count(source.expense_count, 'expense')} move to the category you pick and ${source.name} is removed. This cannot be undone.`}
      onClose={onClose}
      onSubmit={save}
      footer={<button type="submit" className="btn btn-primary" disabled={!target || saving}>{saving ? 'Merging…' : 'Merge'}</button>}
    >
      <Field label="Move everything to">
        <select className="select" value={target} onChange={(e) => setTarget(e.target.value)} required autoFocus>
          <option value="">Choose a category…</option>
          {categories.filter((c) => c.id !== source.id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </Field>
    </Modal>
  )
}

function Categories() {
  const { fmt, toast, toastError, confirm } = useApp()
  const { data, error, loading, reload } = useQuery('setup:categories', getCategoriesWithStats)
  const [dialog, setDialog] = useState(null)
  if (loading) return <CardSkeleton height={300} />
  if (error || !data) return <ErrorNote error={error} onRetry={reload} />

  const categories = [...data].sort((a, b) => a.name.localeCompare(b.name))
  const colorOf = makeCategoryColors(categories)

  const removeCategory = async (c) => {
    const ok = await confirm({
      title: `Remove ${c.name}?`,
      message: c.expense_count
        ? `It disappears from pickers and from this list. Its ${count(c.expense_count, 'expense')} stay in your history. To move them elsewhere first, use Merge.`
        : 'It disappears from pickers and from this list.',
      confirmLabel: 'Remove',
      danger: true,
    })
    if (!ok) return
    try { await deleteCategory(c.id); changed(); toast(`${c.name} removed`) } catch (err) { toastError(err, 'Could not remove the category') }
  }
  const removeSub = async (c, s) => {
    const ok = await confirm({
      title: `Remove ${s.name}?`,
      message: s.expense_count ? `${count(s.expense_count, 'expense')} keep the ${c.name} category but lose this subcategory label in pickers.` : `It is removed from ${c.name}.`,
      confirmLabel: 'Remove',
      danger: true,
    })
    if (!ok) return
    try { await deleteSubcategory(s.id); changed(); toast(`${s.name} removed`) } catch (err) { toastError(err, 'Could not remove the subcategory') }
  }

  return (
    <>
      <div className="row between wrap gap-3" style={{ marginBottom: 16 }}>
        <p className="t-sm t-muted" style={{ maxWidth: 560 }}>
          Categories group your spending on every chart. Subcategories are the specific things inside one, such as Groceries under Food.
        </p>
        <button className="btn btn-primary" onClick={() => setDialog({ kind: 'new' })}><Plus /> New category</button>
      </div>
      {categories.length === 0 ? (
        <div className="card"><Empty icon={<Tags />} title="No categories yet" action={<button className="btn btn-primary" onClick={() => setDialog({ kind: 'new' })}><Plus /> New category</button>}>Start with the big ones: housing, food, transport.</Empty></div>
      ) : (
        <div className="grid grid-2">
          {categories.map((c) => {
            const Icon = categoryIcon(c.name)
            const subs = (c.subcategories || []).filter((s) => s.is_active !== false)
            return (
              <section key={c.id} className="card card-pad" aria-label={c.name}>
                <div className="row gap-3">
                  <div className="icon-tile" style={{ color: colorOf(c.id) }}><Icon /></div>
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="t-strong t-clip" style={{ fontSize: 15 }}>{c.name}</div>
                    <div className="t-xs t-faint">{count(c.expense_count, 'expense')} · <Amt>{fmt.round(c.total_amount)}</Amt> all time</div>
                  </div>
                  <Menu
                    label={`Actions for ${c.name}`}
                    items={[
                      { label: 'Rename', icon: <Pencil />, onClick: () => setDialog({ kind: 'rename', category: c }) },
                      categories.length > 1 && { label: 'Merge into…', icon: <Merge />, onClick: () => setDialog({ kind: 'merge', category: c }) },
                      'sep',
                      { label: 'Remove', icon: <Trash2 />, danger: true, onClick: () => removeCategory(c) },
                    ]}
                  />
                </div>
                <div className="row gap-2 wrap mt-3">
                  {subs.map((s) => (
                    <span key={s.id} className="sub-chip">
                      <button type="button" onClick={() => setDialog({ kind: 'renameSub', category: c, sub: s })} title={`${count(s.expense_count || 0, 'expense')}. Select to rename.`}>{s.name}</button>
                      <button type="button" className="sub-chip-x" onClick={() => removeSub(c, s)} aria-label={`Remove ${s.name}`}><X /></button>
                    </span>
                  ))}
                  <button type="button" className="chip" onClick={() => setDialog({ kind: 'newSub', category: c })}><Plus /> Subcategory</button>
                </div>
              </section>
            )
          })}
        </div>
      )}

      {dialog?.kind === 'new' && (
        <NameDialog title="New category" placeholder="e.g. Pets" action="Add category" onClose={() => setDialog(null)}
          onSave={async (name) => { await createCategory({ name, category_type: 'expense' }); changed(); toast(`${name} added`) }} />
      )}
      {dialog?.kind === 'rename' && (
        <NameDialog title="Rename category" subtitle="Past expenses follow the new name." initial={dialog.category.name} onClose={() => setDialog(null)}
          onSave={async (name) => { await updateCategory(dialog.category.id, { name }); changed(); toast('Category renamed') }} />
      )}
      {dialog?.kind === 'newSub' && (
        <NameDialog title={`New subcategory in ${dialog.category.name}`} placeholder="e.g. Groceries" action="Add" onClose={() => setDialog(null)}
          onSave={async (name) => { await createSubcategory({ name, category_id: dialog.category.id }); changed(); toast(`${name} added to ${dialog.category.name}`) }} />
      )}
      {dialog?.kind === 'renameSub' && (
        <NameDialog title="Rename subcategory" initial={dialog.sub.name} onClose={() => setDialog(null)}
          onSave={async (name) => { await updateSubcategory(dialog.sub.id, { name }); changed(); toast('Subcategory renamed') }} />
      )}
      {dialog?.kind === 'merge' && <MergeDialog source={dialog.category} categories={categories} onClose={() => setDialog(null)} />}
    </>
  )
}

/* ------------------------------------------------------------------ recurring bills */

function RecurringDialog({ item, categories, accounts, onClose }) {
  const { fmt, toast, toastError } = useApp()
  const editing = Boolean(item?.id)
  const [form, setForm] = useState({
    name: item?.name || '',
    amount: item?.amount ?? '',
    category_id: item?.category_id ? String(item.category_id) : '',
    subcategory_id: item?.subcategory_id ? String(item.subcategory_id) : '',
    account_id: item?.account_id ? String(item.account_id) : '',
  })
  const [saving, setSaving] = useState(false)
  const set = (patch) => setForm((f) => ({ ...f, ...patch }))
  const subs = (categories.find((c) => String(c.id) === form.category_id)?.subcategories || []).filter((s) => s.is_active !== false)
  const valid = form.name.trim() && form.amount !== '' && Number(form.amount) >= 0 && form.category_id

  const save = async () => {
    if (!valid || saving) return
    setSaving(true)
    const payload = {
      name: form.name.trim(),
      amount: Number(form.amount),
      category_id: Number(form.category_id),
      subcategory_id: form.subcategory_id ? Number(form.subcategory_id) : null,
      account_id: form.account_id ? Number(form.account_id) : null,
    }
    try {
      if (editing) await updateExpenseTemplate(item.id, payload)
      else await createExpenseTemplate(payload)
      changed()
      toast(editing ? 'Recurring bill updated' : `${payload.name} added`)
      onClose()
    } catch (err) {
      toastError(err, 'Could not save')
      setSaving(false)
    }
  }

  return (
    <Modal
      title={editing ? 'Edit recurring bill' : 'New recurring bill'}
      subtitle={editing ? 'Applies from the next month you copy bills into. Months already filled in keep their amounts.' : 'Copied into a month as a planned expense when you add recurring bills.'}
      onClose={onClose}
      onSubmit={save}
      footer={<button type="submit" className="btn btn-primary" disabled={!valid || saving}>{saving ? 'Saving…' : editing ? 'Save changes' : 'Add bill'}</button>}
    >
      <div className="form-grid">
        <Field label="Name" className="full">
          <input className="input" value={form.name} maxLength={100} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Rent" autoFocus required />
        </Field>
        <Field label={`Amount per month (${fmt.symbol})`}>
          <input className="input amt" type="number" inputMode="decimal" min="0" step="0.01" value={form.amount} onChange={(e) => set({ amount: e.target.value })} required />
        </Field>
        <Field label="Paid from">
          <select className="select" value={form.account_id} onChange={(e) => set({ account_id: e.target.value })}>
            <option value="">Not set</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} · {a.owner_name}</option>)}
          </select>
        </Field>
        <Field label="Category">
          <select className="select" value={form.category_id} onChange={(e) => set({ category_id: e.target.value, subcategory_id: '' })} required>
            <option value="">Choose…</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="Subcategory">
          <select className="select" value={form.subcategory_id} onChange={(e) => set({ subcategory_id: e.target.value })} disabled={!subs.length}>
            <option value="">{subs.length ? 'None' : 'None available'}</option>
            {subs.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
      </div>
    </Modal>
  )
}

function Recurring() {
  const { fmt, toast, toastError, confirm } = useApp()
  const { data, error, loading, reload } = useQuery('setup:recurring', getExpenseTemplates)
  const { data: categories } = useQuery('setup:categories', getCategoriesWithStats)
  const { data: accounts } = useQuery('setup:accounts', getAccountsWithStats)
  const [dialog, setDialog] = useState(null)
  if (loading) return <CardSkeleton height={300} />
  if (error || !data) return <ErrorNote error={error} onRetry={reload} />

  const items = data.filter((t) => t.is_active !== false)
  const total = items.reduce((t, i) => t + i.amount, 0)
  const groups = new Map()
  for (const item of items) {
    const key = item.category_name || 'Uncategorised'
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(item)
  }
  const sections = [...groups.entries()].map(([name, list]) => ({ name, list: list.sort((a, b) => b.amount - a.amount), total: list.reduce((t, i) => t + i.amount, 0) })).sort((a, b) => b.total - a.total)

  const remove = async (item) => {
    const ok = await confirm({ title: `Remove ${item.name}?`, message: 'It is no longer copied into new months. Expenses already recorded are not touched.', confirmLabel: 'Remove', danger: true })
    if (!ok) return
    try { await deleteExpenseTemplate(item.id); changed(); toast(`${item.name} removed`) } catch (err) { toastError(err, 'Could not remove') }
  }

  return (
    <>
      <div className="row between wrap gap-3" style={{ marginBottom: 16 }}>
        <p className="t-sm t-muted" style={{ maxWidth: 560 }}>
          {items.length
            ? <><Amt className="t-strong">{fmt.round(total)}</Amt> a month across {count(items.length, 'bill')}, or <Amt>{fmt.round(total * 12)}</Amt> a year. Copy them into any month from that month’s menu.</>
            : 'Rent, loans, insurance, subscriptions: anything that returns every month.'}
        </p>
        <button className="btn btn-primary" onClick={() => setDialog({})}><Plus /> New recurring bill</button>
      </div>
      {items.length === 0 ? (
        <div className="card"><Empty icon={<Repeat />} title="No recurring bills yet" action={<button className="btn btn-primary" onClick={() => setDialog({})}><Plus /> New recurring bill</button>}>Add them once and start every month with one click.</Empty></div>
      ) : (
        <div className="card">
          {sections.map((s) => {
            const Icon = categoryIcon(s.name)
            return (
              <div key={s.name} className="exp-group">
                <div className="exp-group-head"><span className="row gap-2"><Icon size={13} />{s.name}</span><Amt>{fmt.round(s.total)}</Amt></div>
                {s.list.map((item) => (
                  <div key={item.id} className="list-row clickable" onClick={() => setDialog(item)}>
                    <div className="grow" style={{ minWidth: 0 }}>
                      <div className="primary t-clip">{item.name}</div>
                      <div className="secondary t-clip">{[item.subcategory_name, item.account_name || 'No account set'].filter(Boolean).join(' · ')}</div>
                    </div>
                    <Amt className="t-strong t-num">{fmt.round(item.amount)}</Amt>
                    <Menu label={`Actions for ${item.name}`} items={[
                      { label: 'Edit', icon: <Pencil />, onClick: () => setDialog(item) },
                      { label: 'Remove', icon: <Trash2 />, danger: true, onClick: () => remove(item) },
                    ]} />
                  </div>
                ))}
              </div>
            )
          })}
        </div>
      )}
      {dialog && <RecurringDialog item={dialog.id ? dialog : null} categories={categories || []} accounts={accounts || []} onClose={() => setDialog(null)} />}
    </>
  )
}

/* ------------------------------------------------------------------ income */

function IncomeSourceDialog({ item, accounts, onClose }) {
  const { fmt, toast, toastError } = useApp()
  const editing = Boolean(item?.id)
  const [form, setForm] = useState({ source_name: item?.source_name || '', current_amount: item?.current_amount ?? '', account_id: item?.account_id ? String(item.account_id) : '' })
  const [saving, setSaving] = useState(false)
  const set = (patch) => setForm((f) => ({ ...f, ...patch }))
  const valid = form.source_name.trim() && form.current_amount !== '' && Number(form.current_amount) >= 0

  const save = async () => {
    if (!valid || saving) return
    setSaving(true)
    const payload = { source_name: form.source_name.trim(), current_amount: Number(form.current_amount), account_id: form.account_id ? Number(form.account_id) : null }
    try {
      if (editing) await updateIncomeTemplate(item.id, payload)
      else await createIncomeTemplate(payload)
      changed()
      toast(editing ? 'Income source updated' : `${payload.source_name} added`)
      onClose()
    } catch (err) {
      toastError(err, 'Could not save')
      setSaving(false)
    }
  }

  return (
    <Modal
      title={editing ? 'Edit income source' : 'New income source'}
      subtitle={editing ? 'A new amount applies to months you fill in from now on.' : 'Income that arrives every month, such as a salary.'}
      onClose={onClose}
      onSubmit={save}
      footer={<button type="submit" className="btn btn-primary" disabled={!valid || saving}>{saving ? 'Saving…' : editing ? 'Save changes' : 'Add source'}</button>}
    >
      <div className="form-grid">
        <Field label="Source" className="full">
          <input className="input" value={form.source_name} maxLength={100} onChange={(e) => set({ source_name: e.target.value })} placeholder="e.g. Salary" autoFocus required />
        </Field>
        <Field label={`Amount per month (${fmt.symbol})`}>
          <input className="input amt" type="number" inputMode="decimal" min="0" step="0.01" value={form.current_amount} onChange={(e) => set({ current_amount: e.target.value })} required />
        </Field>
        <Field label="Lands in">
          <select className="select" value={form.account_id} onChange={(e) => set({ account_id: e.target.value })}>
            <option value="">Not assigned</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} · {a.owner_name}</option>)}
          </select>
        </Field>
      </div>
    </Modal>
  )
}

function Income() {
  const { fmt, toast, toastError, confirm } = useApp()
  const { data, error, loading, reload } = useQuery('setup:income', getIncomeTemplates)
  const { data: accounts } = useQuery('setup:accounts', getAccountsWithStats)
  const [dialog, setDialog] = useState(null)
  if (loading) return <CardSkeleton height={220} />
  if (error || !data) return <ErrorNote error={error} onRetry={reload} />

  const items = data.filter((t) => t.is_active !== false).sort((a, b) => b.current_amount - a.current_amount)
  const total = items.reduce((t, i) => t + i.current_amount, 0)
  const remove = async (item) => {
    const ok = await confirm({ title: `Remove ${item.source_name}?`, message: 'It is no longer copied into new months. Income already recorded is not touched.', confirmLabel: 'Remove', danger: true })
    if (!ok) return
    try { await deleteIncomeTemplate(item.id); changed(); toast(`${item.source_name} removed`) } catch (err) { toastError(err, 'Could not remove') }
  }

  return (
    <>
      <div className="row between wrap gap-3" style={{ marginBottom: 16 }}>
        <p className="t-sm t-muted" style={{ maxWidth: 560 }}>
          {items.length
            ? <><Amt className="t-strong">{fmt.round(total)}</Amt> a month from {count(items.length, 'source')}. One-off income, such as a bonus, is added on the month itself.</>
            : 'Salaries and other income that arrives every month.'}
        </p>
        <button className="btn btn-primary" onClick={() => setDialog({})}><Plus /> New income source</button>
      </div>
      {items.length === 0 ? (
        <div className="card"><Empty icon={<Wallet />} title="No income sources yet" action={<button className="btn btn-primary" onClick={() => setDialog({})}><Plus /> New income source</button>}>Add your salary so each month knows what comes in.</Empty></div>
      ) : (
        <div className="card list">
          {items.map((item) => {
            const account = (accounts || []).find((a) => a.id === item.account_id)
            return (
              <div key={item.id} className="list-row clickable" onClick={() => setDialog(item)}>
                <div className="icon-tile"><Wallet /></div>
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="primary t-clip">{item.source_name}</div>
                  <div className="secondary t-clip">{account ? `Lands in ${account.name} · ${account.owner_name}` : 'No account assigned'}</div>
                </div>
                <Amt className="t-strong t-num">{fmt.round(item.current_amount)}</Amt>
                <Menu label={`Actions for ${item.source_name}`} items={[
                  { label: 'Edit', icon: <Pencil />, onClick: () => setDialog(item) },
                  { label: 'Remove', icon: <Trash2 />, danger: true, onClick: () => remove(item) },
                ]} />
              </div>
            )
          })}
        </div>
      )}
      {dialog && <IncomeSourceDialog item={dialog.id ? dialog : null} accounts={accounts || []} onClose={() => setDialog(null)} />}
    </>
  )
}

/* ------------------------------------------------------------------ payment accounts */

function AccountDialog({ item, accounts, onClose }) {
  const { toast, toastError } = useApp()
  const editing = Boolean(item?.id)
  const owners = [...new Set(accounts.map((a) => a.owner_name))]
  const [form, setForm] = useState({ name: item?.name || '', owner_name: item?.owner_name || owners[0] || '', funded_by_account_id: item?.funded_by_account_id ? String(item.funded_by_account_id) : '' })
  const [saving, setSaving] = useState(false)
  const set = (patch) => setForm((f) => ({ ...f, ...patch }))
  const valid = form.name.trim() && form.owner_name.trim()

  const save = async () => {
    if (!valid || saving) return
    setSaving(true)
    const payload = { name: form.name.trim(), owner_name: form.owner_name.trim(), funded_by_account_id: form.funded_by_account_id ? Number(form.funded_by_account_id) : null }
    try {
      if (editing) await updateAccount(item.id, payload)
      else await createAccount(payload)
      changed()
      toast(editing ? 'Account updated' : `${payload.name} added`)
      onClose()
    } catch (err) {
      toastError(err, 'Could not save')
      setSaving(false)
    }
  }

  return (
    <Modal
      title={editing ? 'Edit payment account' : 'New payment account'}
      onClose={onClose}
      onSubmit={save}
      footer={<button type="submit" className="btn btn-primary" disabled={!valid || saving}>{saving ? 'Saving…' : editing ? 'Save changes' : 'Add account'}</button>}
    >
      <div className="form-grid">
        <Field label="Name">
          <input className="input" value={form.name} maxLength={100} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Joint card" autoFocus required />
        </Field>
        <Field label="Owner" hint="Used for the per-person view on each month.">
          <input className="input" value={form.owner_name} maxLength={100} onChange={(e) => set({ owner_name: e.target.value })} list="owner-names" placeholder="e.g. Alex" required />
          <datalist id="owner-names">{owners.map((o) => <option key={o} value={o} />)}</datalist>
        </Field>
        <Field label="Funded from" className="full" hint="Pick an account if this one is topped up from it, such as a shared bills account filled from a salary account. Its spending then counts against that account’s owner.">
          <select className="select" value={form.funded_by_account_id} onChange={(e) => set({ funded_by_account_id: e.target.value })}>
            <option value="">Nothing, it stands on its own</option>
            {accounts.filter((a) => a.id !== item?.id && !a.funded_by_account_id).map((a) => <option key={a.id} value={a.id}>{a.name} · {a.owner_name}</option>)}
          </select>
        </Field>
      </div>
    </Modal>
  )
}

function Accounts() {
  const { fmt, toast, toastError, confirm } = useApp()
  const { data, error, loading, reload } = useQuery('setup:accounts', getAccountsWithStats)
  const [dialog, setDialog] = useState(null)
  if (loading) return <CardSkeleton height={220} />
  if (error || !data) return <ErrorNote error={error} onRetry={reload} />

  const remove = async (a) => {
    const ok = await confirm({ title: `Delete ${a.name}?`, message: 'Only accounts with no expenses can be deleted.', confirmLabel: 'Delete', danger: true })
    if (!ok) return
    try { await deleteAccount(a.id); changed(); toast(`${a.name} deleted`) } catch (err) { toastError(err, 'Could not delete the account') }
  }

  return (
    <>
      <div className="row between wrap gap-3" style={{ marginBottom: 16 }}>
        <p className="t-sm t-muted" style={{ maxWidth: 560 }}>
          The cards and bank accounts your expenses are paid from. Each month shows how much every account needs.
        </p>
        <button className="btn btn-primary" onClick={() => setDialog({})}><Plus /> New account</button>
      </div>
      {data.length === 0 ? (
        <div className="card"><Empty icon={<CreditCard />} title="No payment accounts yet" action={<button className="btn btn-primary" onClick={() => setDialog({})}><Plus /> New account</button>}>You need at least one before recording expenses.</Empty></div>
      ) : (
        <div className="card list">
          {data.map((a) => {
            const source = data.find((x) => x.id === a.funded_by_account_id)
            return (
              <div key={a.id} className="list-row clickable" onClick={() => setDialog(a)}>
                <span className="avatar">{initials(a.owner_name)}</span>
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="primary t-clip">{a.name}</div>
                  <div className="secondary t-clip">{a.owner_name}{source ? ` · funded from ${source.name}` : ''} · {count(a.expense_count, 'expense')}</div>
                </div>
                <div className="t-right hide-sm">
                  <Amt as="div" className="t-strong t-num">{fmt.round(a.total_amount)}</Amt>
                  <div className="t-xs t-faint">paid all time</div>
                </div>
                <Menu label={`Actions for ${a.name}`} items={[
                  { label: 'Edit', icon: <Pencil />, onClick: () => setDialog(a) },
                  { label: 'Delete', icon: <Trash2 />, danger: true, onClick: () => remove(a) },
                ]} />
              </div>
            )
          })}
        </div>
      )}
      {dialog && <AccountDialog item={dialog.id ? dialog : null} accounts={data} onClose={() => setDialog(null)} />}
    </>
  )
}

/* ------------------------------------------------------------------ savings and investments */

function Savings() {
  const { fmt, toast, toastError, confirm } = useApp()
  const { data, error, loading, reload } = useQuery('wealth:accounts', getSavingsAccounts)
  const [dialog, setDialog] = useState(null)
  if (loading) return <CardSkeleton height={220} />
  if (error || !data) return <ErrorNote error={error} onRetry={reload} />

  const items = [...data].sort((a, b) => b.current_value - a.current_value)
  const total = items.reduce((t, a) => t + a.current_value, 0)
  const remove = async (a) => {
    const ok = await confirm({ title: `Delete ${a.name}?`, message: `The account and its ${count(a.transaction_count, 'entry', 'entries')} are removed from your net worth and its history. This cannot be undone.`, confirmLabel: 'Delete account', danger: true })
    if (!ok) return
    try { await deleteSavingsAccount(a.id); invalidate('wealth', 'overview'); toast(`${a.name} deleted`) } catch (err) { toastError(err, 'Could not delete the account') }
  }

  return (
    <>
      <div className="row between wrap gap-3" style={{ marginBottom: 16 }}>
        <p className="t-sm t-muted" style={{ maxWidth: 560 }}>
          {items.length
            ? <><Amt className="t-strong">{fmt.round(total)}</Amt> in {count(items.length, 'account')}. Deposits, withdrawals and new values are recorded on <Link to="/savings" className="t-accent">Wealth</Link>.</>
            : 'Your savings, funds and pension. Their value and return then show up on Home and Wealth.'}
        </p>
        <button className="btn btn-primary" onClick={() => setDialog({})}><Plus /> New savings account</button>
      </div>
      {items.length === 0 ? (
        <div className="card"><Empty icon={<PiggyBank />} title="No savings accounts yet" action={<button className="btn btn-primary" onClick={() => setDialog({})}><Plus /> New savings account</button>}>Add an account for each place you keep savings or investments.</Empty></div>
      ) : (
        <div className="card list">
          {items.map((a) => {
            const type = savingsType(a.account_type)
            return (
              <div key={a.id} className="list-row clickable" onClick={() => setDialog(a)}>
                <div className="icon-tile"><type.Icon /></div>
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="primary t-clip">{a.name}</div>
                  <div className="secondary t-clip">{type.label} · {a.is_investment ? 'in your investments' : 'in your savings'}</div>
                </div>
                <Amt className="t-strong t-num">{fmt.round(a.current_value)}</Amt>
                <Menu label={`Actions for ${a.name}`} items={[
                  { label: 'Edit', icon: <Pencil />, onClick: () => setDialog(a) },
                  { label: 'Delete', icon: <Trash2 />, danger: true, onClick: () => remove(a) },
                ]} />
              </div>
            )
          })}
        </div>
      )}
      {items.length > 0 && <Link to="/savings" className="btn btn-ghost btn-sm" style={{ marginTop: 12 }}>Record values on Wealth <ArrowRight /></Link>}
      {dialog && <SavingsAccountDialog account={dialog.id ? dialog : null} onClose={() => setDialog(null)} />}
    </>
  )
}

const PANELS = { recurring: Recurring, income: Income, accounts: Accounts, categories: Categories, savings: Savings }

/**
 * Control: everything the months are built from, each with its own part.
 * Recurring bills, income, payment accounts, categories, and savings and investment accounts.
 */
export default function Control() {
  const { tab } = useParams()
  const Panel = PANELS[tab]
  if (!Panel) return <Navigate to="/control/recurring" replace />
  return (
    <div className="page">
      <PageHead title="Control" sub="Your recurring bills, income, accounts, categories and savings" />
      <nav className="tabs" aria-label="Control sections">
        {TABS.map((t) => (
          <NavLink key={t.id} to={`/control/${t.id}`} className={({ isActive }) => `tab-link ${isActive ? 'active' : ''}`} replace>
            <t.Icon /> {t.label}
          </NavLink>
        ))}
      </nav>
      <Panel />
    </div>
  )
}
