import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { Check, CircleAlert } from 'lucide-react'
import { getCurrentUser } from '../lib/api'
import { makeMoney } from '../lib/format'
import { useQuery } from '../lib/useQuery'
import { Modal } from '../components/ui'

const AppContext = createContext(null)

const THEME_KEY = 'theme' // 'system' | 'dark' | 'light'
const PRIVACY_KEY = 'privacy'

function resolveTheme(pref) {
  if (pref === 'light' || pref === 'dark') return pref
  return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
}

function applyTheme(pref) {
  const resolved = resolveTheme(pref)
  document.documentElement.dataset.theme = resolved
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', resolved === 'light' ? '#f5f5f2' : '#0b0c0e')
}

// Applied before React renders so the first paint already has the right theme.
applyTheme(localStorage.getItem(THEME_KEY) || 'system')
document.documentElement.dataset.privacy = localStorage.getItem(PRIVACY_KEY) === 'on' ? 'on' : 'off'

export function AppProvider({ children, signedIn = true }) {
  const userQuery = useQuery(signedIn ? 'me' : null, getCurrentUser, { staleMs: 5 * 60_000 })
  const user = userQuery.data

  // --- theme
  const [theme, setThemeState] = useState(() => localStorage.getItem(THEME_KEY) || 'system')
  const setTheme = useCallback((next) => {
    localStorage.setItem(THEME_KEY, next)
    setThemeState(next)
    applyTheme(next)
  }, [])
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: light)')
    const onChange = () => { if ((localStorage.getItem(THEME_KEY) || 'system') === 'system') applyTheme('system') }
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  // --- privacy mode
  const [privacy, setPrivacyState] = useState(() => localStorage.getItem(PRIVACY_KEY) === 'on')
  const setPrivacy = useCallback((on) => {
    localStorage.setItem(PRIVACY_KEY, on ? 'on' : 'off')
    document.documentElement.dataset.privacy = on ? 'on' : 'off'
    setPrivacyState(on)
  }, [])

  // --- money formatting
  const currency = user?.currency || localStorage.getItem('userCurrency') || 'SEK'
  useEffect(() => { if (user?.currency) localStorage.setItem('userCurrency', user.currency) }, [user?.currency])
  const fmt = useMemo(() => makeMoney(currency), [currency])

  // --- toasts
  const [toasts, setToasts] = useState([])
  const toastId = useRef(0)
  const dismiss = useCallback((id) => setToasts((t) => t.filter((x) => x.id !== id)), [])
  const toast = useCallback((message, { tone = 'good', action, duration = 3800 } = {}) => {
    const id = ++toastId.current
    setToasts((t) => [...t.slice(-2), { id, message, tone, action }])
    setTimeout(() => dismiss(id), action ? 6000 : duration)
    return id
  }, [dismiss])
  const toastError = useCallback((err, fallback = 'Something went wrong') => {
    toast(err?.message || fallback, { tone: 'bad', duration: 5200 })
  }, [toast])

  // --- confirm dialog (promise based, replaces window.confirm)
  const [confirmState, setConfirmState] = useState(null)
  const confirm = useCallback((options) => new Promise((resolve) => {
    setConfirmState({ ...options, resolve })
  }), [])
  const closeConfirm = (answer) => {
    confirmState?.resolve(answer)
    setConfirmState(null)
  }

  const value = useMemo(() => ({
    user, reloadUser: userQuery.reload, userLoading: userQuery.loading,
    theme, setTheme, privacy, setPrivacy,
    currency, fmt,
    toast, toastError, confirm,
  }), [user, userQuery.reload, userQuery.loading, theme, setTheme, privacy, setPrivacy, currency, fmt, toast, toastError, confirm])

  return (
    <AppContext.Provider value={value}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="toast">
            {t.tone === 'bad' ? <CircleAlert /> : <Check />}
            <span>{t.message}</span>
            {t.action && (
              <button onClick={() => { t.action.onClick(); dismiss(t.id) }}>{t.action.label}</button>
            )}
          </div>
        ))}
      </div>
      {confirmState && (
        <Modal
          title={confirmState.title}
          onClose={() => closeConfirm(false)}
          footer={(
            <>
              <button className="btn btn-secondary" onClick={() => closeConfirm(false)}>{confirmState.cancelLabel || 'Cancel'}</button>
              <button
                className={`btn ${confirmState.danger ? 'btn-danger' : 'btn-primary'}`}
                onClick={() => closeConfirm(true)}
                autoFocus
              >
                {confirmState.confirmLabel || 'Confirm'}
              </button>
            </>
          )}
        >
          <p className="t-muted">{confirmState.message}</p>
        </Modal>
      )}
    </AppContext.Provider>
  )
}

export function useApp() {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp must be used inside AppProvider')
  return ctx
}
