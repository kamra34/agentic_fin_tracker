import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Eye, LogOut, Monitor, Moon, Sun } from 'lucide-react'
import { signOut, updateProfile } from '../lib/api'
import { CURRENCIES, initials } from '../lib/format'
import { invalidate } from '../lib/useQuery'
import { useApp } from '../context/AppContext'
import AssistantSettings from '../components/AssistantSettings'
import { CardSkeleton, Field, PageHead, Segmented, Switch, useHashScroll } from '../components/ui'

const HOUSING = [['', 'Not set'], ['apartment', 'Apartment'], ['house', 'House'], ['townhouse', 'Townhouse'], ['condo', 'Condo'], ['other', 'Other']]
const numberOrNull = (v) => (v === '' || v === null || v === undefined ? null : Number(v))

function Section({ title, sub, children, onSubmit, dirty, saving }) {
  const Tag = onSubmit ? 'form' : 'section'
  return (
    <Tag className="card settings-card" onSubmit={onSubmit ? (e) => { e.preventDefault(); onSubmit() } : undefined} aria-label={title}>
      <div className="settings-head">
        <h2 className="card-title">{title}</h2>
        {sub && <p className="card-sub">{sub}</p>}
      </div>
      <div className="settings-body">
        {children}
        {onSubmit && (
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="submit" className="btn btn-primary" disabled={!dirty || saving}>{saving ? 'Saving…' : 'Save'}</button>
          </div>
        )}
      </div>
    </Tag>
  )
}

/** A form bound to a slice of the profile: tracks edits and saves only what changed. */
function useProfileForm(user, fields, toPayload) {
  const { reloadUser, toast, toastError } = useApp()
  const pick = () => Object.fromEntries(fields.map((f) => [f, user?.[f] ?? '']))
  const [form, setForm] = useState(pick)
  const [saving, setSaving] = useState(false)
  useEffect(() => { setForm(pick()) }, [user]) // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = fields.some((f) => String(form[f] ?? '') !== String(user?.[f] ?? ''))
  const save = async (message = 'Saved') => {
    if (!dirty || saving) return
    setSaving(true)
    try {
      await updateProfile(toPayload ? toPayload(form) : form)
      await reloadUser()
      invalidate('overview')
      toast(message)
    } catch (err) {
      toastError(err, 'Could not save')
    } finally {
      setSaving(false)
    }
  }
  return { form, set: (patch) => setForm((f) => ({ ...f, ...patch })), dirty, saving, save }
}

export default function Settings() {
  const { user, theme, setTheme, privacy, setPrivacy, fmt, toast, toastError } = useApp()
  const navigate = useNavigate()

  const profile = useProfileForm(user, ['full_name', 'email', 'currency'])
  const goals = useProfileForm(user, ['monthly_income_goal', 'monthly_savings_goal'], (f) => ({
    monthly_income_goal: numberOrNull(f.monthly_income_goal), monthly_savings_goal: numberOrNull(f.monthly_savings_goal),
  }))
  const household = useProfileForm(user, ['household_members', 'num_vehicles', 'housing_type', 'house_size_sqm'], (f) => ({
    household_members: numberOrNull(f.household_members), num_vehicles: numberOrNull(f.num_vehicles),
    housing_type: f.housing_type || null, house_size_sqm: numberOrNull(f.house_size_sqm),
  }))
  const [pw, setPw] = useState({ next: '', again: '' })
  const [pwSaving, setPwSaving] = useState(false)
  const pwValid = pw.next.length >= 8 && pw.next === pw.again
  useHashScroll(Boolean(user))

  if (!user) return <div className="page page-narrow"><CardSkeleton height={260} /></div>

  const changePassword = async () => {
    if (!pwValid || pwSaving) return
    setPwSaving(true)
    try {
      await updateProfile({ password: pw.next })
      setPw({ next: '', again: '' })
      toast('Password changed. Other devices are signed out when their session refreshes.')
    } catch (err) {
      toastError(err, 'Could not change the password')
    } finally {
      setPwSaving(false)
    }
  }

  return (
    <div className="page page-narrow">
      <PageHead title="Settings" sub="Your profile, goals, the assistant and how the app looks" />
      <div className="stack gap-4">
        <div className="card card-pad row gap-4">
          <span className="avatar" style={{ width: 52, height: 52, fontSize: 18 }}>{initials(user.full_name || user.email)}</span>
          <div className="grow" style={{ minWidth: 0 }}>
            <div className="t-strong t-clip" style={{ fontSize: 17 }}>{user.full_name || 'Your account'}</div>
            <div className="t-sm t-faint t-clip">{user.email}</div>
          </div>
          <button className="btn btn-secondary" onClick={() => { signOut(); navigate('/login') }}><LogOut /> <span className="hide-sm">Sign out</span></button>
        </div>

        <Section title="Appearance" sub="Stored on this device.">
          <div className="row between gap-3 wrap">
            <div>
              <div className="t-strong">Theme</div>
              <div className="t-sm t-faint">System follows your device setting.</div>
            </div>
            <Segmented
              label="Theme"
              value={theme}
              onChange={setTheme}
              options={[{ value: 'system', label: 'System', icon: <Monitor /> }, { value: 'light', label: 'Light', icon: <Sun /> }, { value: 'dark', label: 'Dark', icon: <Moon /> }]}
            />
          </div>
          <hr className="divider" />
          <div className="row between gap-3">
            <div>
              <div className="t-strong row gap-2"><Eye size={15} /> Hide amounts</div>
              <div className="t-sm t-faint">Blurs every figure and chart, for when someone is looking over your shoulder. Press P anywhere to toggle.</div>
            </div>
            <Switch checked={privacy} onChange={setPrivacy} label="Hide amounts" />
          </div>
        </Section>

        <Section title="Profile" onSubmit={() => profile.save('Profile saved')} dirty={profile.dirty} saving={profile.saving}>
          <div className="form-grid">
            <Field label="Name"><input className="input" value={profile.form.full_name} onChange={(e) => profile.set({ full_name: e.target.value })} autoComplete="name" /></Field>
            <Field label="Email"><input className="input" type="email" value={profile.form.email} onChange={(e) => profile.set({ email: e.target.value })} autoComplete="email" required /></Field>
            <Field label="Currency" hint="Changes how amounts are shown. Existing figures are not converted.">
              <select className="select" value={profile.form.currency} onChange={(e) => profile.set({ currency: e.target.value })}>
                {Object.entries(CURRENCIES).map(([code, c]) => <option key={code} value={code}>{code} · {c.name}</option>)}
                {!CURRENCIES[profile.form.currency] && <option value={profile.form.currency}>{profile.form.currency}</option>}
              </select>
            </Field>
          </div>
        </Section>

        <Section title="Goals" sub="Shown on Home and used by the money health score and the assistant." onSubmit={() => goals.save('Goals saved')} dirty={goals.dirty} saving={goals.saving}>
          <div className="form-grid">
            <Field label={`Monthly income goal (${fmt.symbol})`}>
              <input className="input amt" type="number" inputMode="decimal" min="0" step="1" value={goals.form.monthly_income_goal} onChange={(e) => goals.set({ monthly_income_goal: e.target.value })} placeholder="Not set" />
            </Field>
            <Field label={`Monthly savings goal (${fmt.symbol})`} hint="What you aim to have left each month.">
              <input className="input amt" type="number" inputMode="decimal" min="0" step="1" value={goals.form.monthly_savings_goal} onChange={(e) => goals.set({ monthly_savings_goal: e.target.value })} placeholder="Not set" />
            </Field>
          </div>
        </Section>

        <Section title="Household" sub="Optional context that lets the assistant compare your costs sensibly." onSubmit={() => household.save('Household saved')} dirty={household.dirty} saving={household.saving}>
          <div className="form-grid">
            <Field label="People in the household"><input className="input" type="number" min="1" max="20" value={household.form.household_members} onChange={(e) => household.set({ household_members: e.target.value })} /></Field>
            <Field label="Vehicles"><input className="input" type="number" min="0" max="20" value={household.form.num_vehicles} onChange={(e) => household.set({ num_vehicles: e.target.value })} /></Field>
            <Field label="Home">
              <select className="select" value={household.form.housing_type || ''} onChange={(e) => household.set({ housing_type: e.target.value })}>
                {HOUSING.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
                {household.form.housing_type && !HOUSING.some(([v]) => v === household.form.housing_type) && <option value={household.form.housing_type}>{household.form.housing_type}</option>}
              </select>
            </Field>
            <Field label="Size (m²)"><input className="input" type="number" min="0" value={household.form.house_size_sqm} onChange={(e) => household.set({ house_size_sqm: e.target.value })} /></Field>
          </div>
        </Section>

        <div id="assistant" className="anchor-target"><AssistantSettings /></div>

        <Section title="Password" onSubmit={changePassword} dirty={pwValid} saving={pwSaving}>
          <div className="form-grid">
            <Field label="New password" hint="At least 8 characters.">
              <input className="input" type="password" value={pw.next} onChange={(e) => setPw((p) => ({ ...p, next: e.target.value }))} autoComplete="new-password" minLength={8} />
            </Field>
            <Field label="Repeat it" hint={pw.again && pw.next !== pw.again ? 'The two entries differ.' : undefined}>
              <input className="input" type="password" value={pw.again} onChange={(e) => setPw((p) => ({ ...p, again: e.target.value }))} autoComplete="new-password" />
            </Field>
          </div>
        </Section>
      </div>
    </div>
  )
}
