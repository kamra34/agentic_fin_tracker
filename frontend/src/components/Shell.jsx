import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  CalendarDays, ChevronsLeft, ChevronsRight, Eye, EyeOff, Home, LineChart, LogOut, Monitor, Moon, PiggyBank, Plus,
  Search, Settings, ShieldCheck, SlidersHorizontal, Sparkles, Sun,
} from 'lucide-react'
import { signOut } from '../lib/api'
import { initials } from '../lib/format'
import { useApp } from '../context/AppContext'
import Assistant from './Assistant'
import CommandPalette from './CommandPalette'
import ExpenseEditor from './ExpenseEditor'
import { Modal, Segmented } from './ui'

const ShellContext = createContext(null)
export const useShell = () => useContext(ShellContext)

const NAV = [
  { to: '/dashboard', label: 'Home', Icon: Home },
  { to: '/monthly', label: 'Month', Icon: CalendarDays },
  { to: '/insights', label: 'Insights', Icon: LineChart },
  { to: '/savings', label: 'Wealth', Icon: PiggyBank },
  { to: '/setup', label: 'Setup', Icon: SlidersHorizontal },
]

export function Logo({ size = 30 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="var(--accent)" />
      <path d="M8.5 21.5 13.5 15l4 3.5 6-8" fill="none" stroke="var(--accent-ink)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="23.5" cy="10.5" r="2.1" fill="var(--accent-ink)" />
    </svg>
  )
}

const isTyping = (el) => el && (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable)
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

export default function Shell() {
  const { user, theme, setTheme, privacy, setPrivacy, confirm } = useApp()
  const navigate = useNavigate()
  const location = useLocation()
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('sidebar') === 'collapsed')
  const [palette, setPalette] = useState(false)
  const [expense, setExpense] = useState(null) // null | { expense?, defaults? }
  const [assistant, setAssistant] = useState(null) // null | { prompt }
  const [more, setMore] = useState(false)

  const openExpense = useCallback((opts = {}) => setExpense(opts), [])
  const openAssistant = useCallback((prompt = '') => setAssistant({ prompt }), [])
  const shell = useMemo(() => ({ openExpense, openAssistant, openPalette: () => setPalette(true) }), [openExpense, openAssistant])

  useEffect(() => { localStorage.setItem('sidebar', collapsed ? 'collapsed' : 'open') }, [collapsed])
  useEffect(() => { setMore(false); window.scrollTo(0, 0) }, [location.pathname])

  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPalette((p) => !p)
        return
      }
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target) || document.querySelector('.overlay')) return
      const k = e.key.toLowerCase()
      if (k === 'n') { e.preventDefault(); openExpense() }
      else if (k === 'a') { e.preventDefault(); openAssistant() }
      else if (k === 'p') { e.preventDefault(); setPrivacy(!privacy) }
      else if (k === '/') { e.preventDefault(); setPalette(true) }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [openExpense, openAssistant, privacy, setPrivacy])

  const logout = async () => {
    if (await confirm({ title: 'Sign out?', message: 'You will need your password to sign back in.', confirmLabel: 'Sign out' })) signOut()
  }

  const themeOptions = [
    { value: 'system', label: 'Auto', icon: <Monitor /> },
    { value: 'light', label: 'Light', icon: <Sun /> },
    { value: 'dark', label: 'Dark', icon: <Moon /> },
  ]

  return (
    <ShellContext.Provider value={shell}>
      <div className={`shell ${collapsed ? 'is-collapsed' : ''}`}>
        <aside className="sidebar">
          <div className="sidebar-brand">
            <NavLink to="/dashboard" className="row gap-3" aria-label="FinTrack home">
              <Logo />
              <span className="brand-name">FinTrack</span>
            </NavLink>
            <button
              className="btn-icon sm sidebar-collapse"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {collapsed ? <ChevronsRight /> : <ChevronsLeft />}
            </button>
          </div>

          <button className="btn btn-primary sidebar-add" onClick={() => openExpense()} title="New expense (N)">
            <Plus /><span>New expense</span>
          </button>

          <button className="sidebar-search" onClick={() => setPalette(true)} title="Search and commands">
            <Search /><span className="grow">Search</span><span className="kbd">{isMac ? '⌘K' : 'Ctrl K'}</span>
          </button>

          <nav className="sidebar-nav" aria-label="Main">
            {NAV.map(({ to, label, Icon }) => (
              <NavLink key={to} to={to} className="nav-item" title={label}>
                <Icon /><span>{label}</span>
              </NavLink>
            ))}
            <button className="nav-item" onClick={() => openAssistant()} title="Assistant (A)">
              <Sparkles /><span>Assistant</span>
            </button>
          </nav>

          <div className="sidebar-foot">
            {user?.is_superuser && (
              <NavLink to="/admin" className="nav-item" title="Admin"><ShieldCheck /><span>Admin</span></NavLink>
            )}
            <button className="nav-item" onClick={() => setPrivacy(!privacy)} title="Hide or show amounts (P)" aria-pressed={privacy}>
              {privacy ? <EyeOff /> : <Eye />}<span>{privacy ? 'Amounts hidden' : 'Hide amounts'}</span>
            </button>
            <NavLink to="/settings" className="nav-item" title="Settings"><Settings /><span>Settings</span></NavLink>
            <div className="sidebar-user">
              <div className="avatar">{initials(user?.full_name)}</div>
              <div className="grow">
                <div className="t-clip t-strong t-sm">{user?.full_name || ' '}</div>
                <div className="t-clip t-xs t-faint">{user?.email}</div>
              </div>
              <button className="btn-icon sm" onClick={logout} aria-label="Sign out" title="Sign out"><LogOut /></button>
            </div>
          </div>
        </aside>

        <header className="topbar">
          <NavLink to="/dashboard" className="row gap-2" aria-label="FinTrack home">
            <Logo size={28} />
            <span className="brand-name">FinTrack</span>
          </NavLink>
          <div className="row gap-1">
            <button className="btn-icon" onClick={() => setPrivacy(!privacy)} aria-label={privacy ? 'Show amounts' : 'Hide amounts'}>
              {privacy ? <EyeOff /> : <Eye />}
            </button>
            <button className="btn-icon" onClick={() => openAssistant()} aria-label="Assistant"><Sparkles /></button>
            <button className="avatar" onClick={() => setMore(true)} aria-label="Menu">{initials(user?.full_name)}</button>
          </div>
        </header>

        <main className="main"><Outlet /></main>

        <nav className="tabbar" aria-label="Main">
          <NavLink to="/dashboard" className="tab"><Home /><span>Home</span></NavLink>
          <NavLink to="/monthly" className="tab"><CalendarDays /><span>Month</span></NavLink>
          <button className="tab-add" onClick={() => openExpense()} aria-label="New expense"><Plus /></button>
          <NavLink to="/insights" className="tab"><LineChart /><span>Insights</span></NavLink>
          <NavLink to="/savings" className="tab"><PiggyBank /><span>Wealth</span></NavLink>
        </nav>
      </div>

      {more && (
        <Modal title={user?.full_name || 'Menu'} subtitle={user?.email} onClose={() => setMore(false)}>
          <div className="stack gap-1 more-menu">
            <button className="menu-item" onClick={() => navigate('/setup')}><SlidersHorizontal />Setup</button>
            <button className="menu-item" onClick={() => navigate('/settings')}><Settings />Settings</button>
            {user?.is_superuser && <button className="menu-item" onClick={() => navigate('/admin')}><ShieldCheck />Admin</button>}
            <button className="menu-item" onClick={() => { setMore(false); setPalette(true) }}><Search />Search</button>
            <div className="menu-sep" />
            <div className="row between gap-3" style={{ padding: '8px 10px' }}>
              <span>Theme</span>
              <Segmented value={theme} onChange={setTheme} options={themeOptions} label="Theme" />
            </div>
            <div className="menu-sep" />
            <button className="menu-item danger" onClick={logout}><LogOut />Sign out</button>
          </div>
        </Modal>
      )}

      {palette && (
        <CommandPalette
          onClose={() => setPalette(false)}
          onNewExpense={() => openExpense()}
          onAsk={(prompt) => openAssistant(prompt)}
        />
      )}
      {expense && (
        <ExpenseEditor
          expense={expense.expense}
          defaults={expense.defaults}
          onSaved={expense.onSaved}
          onClose={() => setExpense(null)}
        />
      )}
      {assistant && <Assistant initialPrompt={assistant.prompt} onClose={() => setAssistant(null)} />}
    </ShellContext.Provider>
  )
}
