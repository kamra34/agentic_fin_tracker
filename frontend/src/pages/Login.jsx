import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Eye, EyeOff } from 'lucide-react'
import { login } from '../lib/api'
import AuthLayout from '../components/AuthLayout'
import { Field } from '../components/ui'

export default function Login() {
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await login(email.trim(), password)
      navigate('/dashboard', { replace: true })
    } catch (err) {
      setError(err.status === 401 ? 'That email and password do not match. Check both and try again.' : (err.message || 'Could not sign in. Try again in a moment.'))
      setBusy(false)
    }
  }

  return (
    <AuthLayout>
      <h2>Welcome back</h2>
      <p className="t-muted mt-1">Sign in to pick up where you left off.</p>
      <form className="stack gap-4 mt-4" onSubmit={submit}>
        {error && <div className="notice bad" role="alert">{error}</div>}
        <Field label="Email">
          <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" inputMode="email" autoCapitalize="none" required autoFocus />
        </Field>
        <Field label="Password">
          <div className="input-group">
            <input className="input" style={{ paddingLeft: 12, paddingRight: 44 }} type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
            <button type="button" className="btn-icon sm" style={{ position: 'absolute', right: 6 }} onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'}>
              {show ? <EyeOff /> : <Eye />}
            </button>
          </div>
        </Field>
        <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
      <p className="t-sm t-muted mt-4" style={{ textAlign: 'center' }}>New here? <Link to="/register" className="t-accent t-strong">Create an account</Link></p>
    </AuthLayout>
  )
}
