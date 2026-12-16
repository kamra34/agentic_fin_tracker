import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { login, register } from '../lib/api'
import { CURRENCIES } from '../lib/format'
import AuthLayout from '../components/AuthLayout'
import { Field } from '../components/ui'

export default function Register() {
  const navigate = useNavigate()
  const [form, setForm] = useState({ name: '', email: '', password: '', currency: 'SEK' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (patch) => setForm((f) => ({ ...f, ...patch }))
  const valid = form.name.trim() && form.email.trim() && form.password.length >= 8

  const submit = async (e) => {
    e.preventDefault()
    if (busy || !valid) return
    setBusy(true)
    setError('')
    try {
      await register(form.email.trim(), form.password, form.name.trim(), form.currency)
      await login(form.email.trim(), form.password)
      navigate('/dashboard', { replace: true })
    } catch (err) {
      setError(err.message || 'Could not create the account. Try again in a moment.')
      setBusy(false)
    }
  }

  return (
    <AuthLayout>
      <h2>Create your account</h2>
      <p className="t-muted mt-1">It takes a minute. You can change everything later.</p>
      <form className="stack gap-4 mt-4" onSubmit={submit}>
        {error && <div className="notice bad" role="alert">{error}</div>}
        <Field label="Name">
          <input className="input" value={form.name} onChange={(e) => set({ name: e.target.value })} autoComplete="name" required autoFocus />
        </Field>
        <Field label="Email">
          <input className="input" type="email" value={form.email} onChange={(e) => set({ email: e.target.value })} autoComplete="username" inputMode="email" autoCapitalize="none" required />
        </Field>
        <Field label="Password" hint="At least 8 characters.">
          <input className="input" type="password" value={form.password} onChange={(e) => set({ password: e.target.value })} autoComplete="new-password" minLength={8} required />
        </Field>
        <Field label="Currency">
          <select className="select" value={form.currency} onChange={(e) => set({ currency: e.target.value })}>
            {Object.entries(CURRENCIES).map(([code, c]) => <option key={code} value={code}>{code} · {c.name}</option>)}
          </select>
        </Field>
        <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy || !valid}>{busy ? 'Creating…' : 'Create account'}</button>
      </form>
      <p className="t-sm t-muted mt-4" style={{ textAlign: 'center' }}>Already have an account? <Link to="/login" className="t-accent t-strong">Sign in</Link></p>
    </AuthLayout>
  )
}
