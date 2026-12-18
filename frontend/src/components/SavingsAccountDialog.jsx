import { useState } from 'react'
import { createSavingsAccount, createSavingsTransaction, updateSavingsAccount } from '../lib/api'
import { SAVINGS_TYPES, savingsType } from '../lib/categories'
import { isoDate } from '../lib/format'
import { invalidate } from '../lib/useQuery'
import { useApp } from '../context/AppContext'
import { Field, Modal, Switch } from './ui'

// The API stores a timestamp; noon keeps the calendar day stable in every time zone.
const stamp = (day) => `${day}T12:00:00`

/** Add a savings or investment account, or change its name, type and whether it counts as an investment. Used on Wealth and on Control. */
export default function SavingsAccountDialog({ account, onClose }) {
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
      invalidate('wealth', 'overview')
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
