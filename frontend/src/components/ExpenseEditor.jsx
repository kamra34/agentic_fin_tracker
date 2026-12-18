import { useEffect, useMemo, useState } from 'react'
import { Sparkles, Trash2 } from 'lucide-react'
import { createExpense, deleteExpense, getMonthlyInitialData, updateExpense } from '../lib/api'
import { isoDate } from '../lib/format'
import { parseQuickAdd } from '../lib/quickAdd'
import { invalidate, useQuery } from '../lib/useQuery'
import { useApp } from '../context/AppContext'
import { Field, Modal, Switch } from './ui'

const LAST_ACCOUNT_KEY = 'lastAccountId'

/** Categories and payment accounts, shared by every screen that needs them. */
export function useReferenceData() {
  return useQuery('reference', getMonthlyInitialData, { staleMs: 60_000 })
}

function blank(defaults) {
  return {
    amount: '',
    category_id: '',
    subcategory_id: '',
    custom_subcategory: '',
    account_id: localStorage.getItem(LAST_ACCOUNT_KEY) || '',
    date: isoDate(),
    paid: true,
    ...defaults,
  }
}

function fromExpense(e) {
  return {
    amount: e.amount ?? '',
    category_id: e.category_id ? String(e.category_id) : '',
    subcategory_id: e.subcategory_id ? String(e.subcategory_id) : '',
    custom_subcategory: e.subcategory_id ? '' : (e.subcategory || ''),
    account_id: e.account_id ? String(e.account_id) : '',
    date: e.date,
    paid: e.status !== false,
  }
}

/**
 * Add or edit one expense. When adding, a single sentence ("groceries 450 everyday card
 * yesterday") fills the form; every field stays editable before saving.
 */
export default function ExpenseEditor({ expense, defaults, onClose, onSaved }) {
  const { fmt, toast, toastError, confirm } = useApp()
  const { data: ref } = useReferenceData()
  const categories = useMemo(() => (ref?.categories || []).filter((c) => c.category_type !== 'income'), [ref])
  const accounts = ref?.accounts || []
  const editing = Boolean(expense?.id)

  const [form, setForm] = useState(() => (expense ? { ...blank(), ...fromExpense(expense) } : blank(defaults)))
  const [quick, setQuick] = useState('')
  const [saving, setSaving] = useState(false)
  const set = (patch) => setForm((f) => ({ ...f, ...patch }))

  const category = categories.find((c) => String(c.id) === String(form.category_id))
  const subcategories = (category?.subcategories || []).filter((s) => s.is_active !== false)

  // Only one account: preselect it.
  useEffect(() => {
    if (!form.account_id && accounts.length === 1) set({ account_id: String(accounts[0].id) })
  }, [accounts.length]) // eslint-disable-line react-hooks/exhaustive-deps

  const parsed = useMemo(
    () => (quick.trim() ? parseQuickAdd(quick, { categories, accounts }) : null),
    [quick, categories, accounts],
  )

  useEffect(() => {
    if (!parsed) return
    const patch = {}
    if (parsed.amount) patch.amount = String(parsed.amount)
    if (parsed.category) {
      patch.category_id = String(parsed.category.id)
      patch.subcategory_id = parsed.subcategory ? String(parsed.subcategory.id) : ''
      patch.custom_subcategory = parsed.subcategory ? '' : parsed.note
    }
    if (parsed.account) patch.account_id = String(parsed.account.id)
    if (parsed.date) patch.date = parsed.date
    if (parsed.unpaid) patch.paid = false
    if (Object.keys(patch).length) set(patch)
  }, [parsed]) // eslint-disable-line react-hooks/exhaustive-deps

  const valid = Number(form.amount) > 0 && form.category_id && form.account_id && form.date

  const save = async (addAnother) => {
    if (!valid || saving) return
    setSaving(true)
    try {
      const payload = {
        amount: Number(form.amount),
        category_id: Number(form.category_id),
        account_id: Number(form.account_id),
        date: form.date,
        status: form.paid,
        subcategory_id: form.subcategory_id ? Number(form.subcategory_id) : null,
        subcategory: form.subcategory_id ? null : (form.custom_subcategory.trim() || null),
      }
      const saved = editing ? await updateExpense(expense.id, payload) : await createExpense(payload)
      localStorage.setItem(LAST_ACCOUNT_KEY, String(payload.account_id))
      invalidate('month:', 'overview', 'insights')
      toast(editing ? 'Expense updated' : `Added ${fmt.round(payload.amount)} to ${category?.name || 'expenses'}`)
      onSaved?.(saved)
      if (addAnother) {
        setForm((f) => ({ ...blank(), account_id: f.account_id, date: f.date }))
        setQuick('')
      } else {
        onClose()
      }
    } catch (err) {
      toastError(err, 'Could not save the expense')
    } finally {
      setSaving(false)
    }
  }

  const remove = async () => {
    const ok = await confirm({
      title: 'Delete this expense?',
      message: 'It will be removed from this month and from every total. This cannot be undone.',
      confirmLabel: 'Delete',
      danger: true,
    })
    if (!ok) return
    try {
      await deleteExpense(expense.id)
      invalidate('month:', 'overview', 'insights')
      toast('Expense deleted')
      onClose()
    } catch (err) {
      toastError(err, 'Could not delete the expense')
    }
  }

  return (
    <Modal
      title={editing ? 'Edit expense' : 'New expense'}
      onClose={onClose}
      onSubmit={() => save(false)}
      footer={(
        <>
          {editing && (
            <button type="button" className="btn btn-ghost" onClick={remove} style={{ marginRight: 'auto', flex: 'none' }}>
              <Trash2 /> <span className="hide-sm">Delete</span>
            </button>
          )}
          {!editing && (
            <button type="button" className="btn btn-secondary hide-sm" disabled={!valid || saving} onClick={() => save(true)}>
              Save and add another
            </button>
          )}
          <button type="submit" className="btn btn-primary" disabled={!valid || saving}>
            {saving ? 'Saving…' : editing ? 'Save changes' : 'Add expense'}
          </button>
        </>
      )}
    >
      <div className="stack gap-4">
        {!editing && (
          <div>
            <div className="input-group">
              <Sparkles />
              <input
                className="input"
                value={quick}
                onChange={(e) => setQuick(e.target.value)}
                placeholder="Type it in one line: groceries 450 yesterday"
                aria-label="Describe the expense in one line"
                autoFocus
              />
            </div>
            <p className="field-hint mt-1">
              Amount, category or subcategory, account, and “yesterday”, a date like 14/12 or “unpaid” are picked up as you type.
            </p>
          </div>
        )}

        <div className="amount-entry">
          <input
            className="amount-input amt"
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0"
            placeholder="0"
            value={form.amount}
            onChange={(e) => set({ amount: e.target.value })}
            style={{ width: `${Math.max(String(form.amount).length, 1) + 0.6}ch` }}
            aria-label="Amount"
            autoFocus={editing}
          />
          <span className="amount-unit">{fmt.symbol}</span>
        </div>

        <div className="form-grid">
          <Field label="Category">
            <select
              className="select"
              value={form.category_id}
              onChange={(e) => set({ category_id: e.target.value, subcategory_id: '' })}
              required
            >
              <option value="">Choose…</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="Subcategory">
            <select
              className="select"
              value={form.subcategory_id}
              onChange={(e) => set({ subcategory_id: e.target.value })}
              disabled={!subcategories.length}
            >
              <option value="">{subcategories.length ? 'None' : 'None available'}</option>
              {subcategories.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </Field>
          {!form.subcategory_id && (
            <Field label="Note" className="full" hint="Shown in place of a subcategory.">
              <input
                className="input"
                maxLength={50}
                value={form.custom_subcategory}
                onChange={(e) => set({ custom_subcategory: e.target.value })}
                placeholder="Optional, e.g. birthday dinner"
              />
            </Field>
          )}
          <Field label="Paid from">
            <select className="select" value={form.account_id} onChange={(e) => set({ account_id: e.target.value })} required>
              <option value="">Choose…</option>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} · {a.owner_name}</option>)}
            </select>
          </Field>
          <Field label="Date">
            <input className="input" type="date" value={form.date} onChange={(e) => set({ date: e.target.value })} required />
          </Field>
        </div>

        <div className="row between gap-3">
          <div>
            <div className="t-strong">Paid</div>
            <div className="t-sm t-faint">Unpaid expenses are planned and stay out of the totals until you mark them paid.</div>
          </div>
          <Switch checked={form.paid} onChange={(paid) => set({ paid })} label="Paid" />
        </div>

        {accounts.length === 0 && ref && (
          <div className="notice">Add a payment account under Control before recording expenses.</div>
        )}
      </div>
    </Modal>
  )
}
