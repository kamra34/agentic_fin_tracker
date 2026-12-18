import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import {
  CalendarDays, CornerDownLeft, Eye, EyeOff, Home, LineChart, LogOut, Moon, PiggyBank, Plus, Search, Settings,
  ShieldCheck, SlidersHorizontal, Sparkles, Sun,
} from 'lucide-react'
import { signOut } from '../lib/api'
import { useApp } from '../context/AppContext'

/** Ctrl/Cmd+K: jump anywhere, run an action, or hand the typed text to the assistant. */
export default function CommandPalette({ onClose, onNewExpense, onAsk }) {
  const navigate = useNavigate()
  const { user, theme, setTheme, privacy, setPrivacy } = useApp()
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const listRef = useRef(null)

  const commands = useMemo(() => {
    const go = (path) => () => navigate(path)
    return [
      { group: 'Actions', label: 'New expense', hint: 'N', icon: <Plus />, run: () => onNewExpense() },
      { group: 'Actions', label: 'Ask the assistant', hint: 'A', icon: <Sparkles />, run: () => onAsk('') },
      { group: 'Actions', label: privacy ? 'Show amounts' : 'Hide amounts', hint: 'P', icon: privacy ? <Eye /> : <EyeOff />, run: () => setPrivacy(!privacy) },
      {
        group: 'Actions',
        label: document.documentElement.dataset.theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme',
        icon: document.documentElement.dataset.theme === 'light' ? <Moon /> : <Sun />,
        run: () => setTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'),
      },
      { group: 'Go to', label: 'Home', icon: <Home />, run: go('/dashboard') },
      { group: 'Go to', label: 'This month', icon: <CalendarDays />, run: go('/monthly') },
      { group: 'Go to', label: 'Insights', icon: <LineChart />, run: go('/insights') },
      { group: 'Go to', label: 'Wealth', keywords: 'savings investments portfolio', icon: <PiggyBank />, run: go('/savings') },
      { group: 'Go to', label: 'Control: recurring bills', keywords: 'setup manage templates expenses subscriptions', icon: <SlidersHorizontal />, run: go('/control/recurring') },
      { group: 'Go to', label: 'Control: income sources', keywords: 'setup salary', icon: <SlidersHorizontal />, run: go('/control/income') },
      { group: 'Go to', label: 'Control: payment accounts', keywords: 'setup cards bank', icon: <SlidersHorizontal />, run: go('/control/accounts') },
      { group: 'Go to', label: 'Control: categories', keywords: 'setup manage', icon: <SlidersHorizontal />, run: go('/control/categories') },
      { group: 'Go to', label: 'Control: savings and investments', keywords: 'setup funds pension stocks', icon: <SlidersHorizontal />, run: go('/control/savings') },
      { group: 'Go to', label: 'Settings', keywords: 'profile goals currency password theme', icon: <Settings />, run: go('/settings') },
      user?.is_superuser && { group: 'Go to', label: 'Admin', icon: <ShieldCheck />, run: go('/admin') },
      { group: 'Account', label: 'Sign out', icon: <LogOut />, run: () => signOut() },
    ].filter(Boolean)
  }, [navigate, onNewExpense, onAsk, privacy, setPrivacy, setTheme, theme, user]) // eslint-disable-line react-hooks/exhaustive-deps

  const q = query.trim().toLowerCase()
  const results = useMemo(() => {
    const matched = q
      ? commands.filter((c) => `${c.label} ${c.keywords || ''}`.toLowerCase().includes(q))
      : commands
    if (q.length > 2) {
      matched.push({ group: 'Assistant', label: `Ask: “${query.trim()}”`, icon: <Sparkles />, run: () => onAsk(query.trim()) })
    }
    return matched
  }, [q, commands, query, onAsk])

  useEffect(() => { setIndex(0) }, [q])
  useEffect(() => {
    listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [index])

  const run = (cmd) => {
    onClose()
    cmd.run()
  }

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setIndex((i) => Math.min(i + 1, results.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setIndex((i) => Math.max(i - 1, 0)) }
    else if (e.key === 'Enter') { e.preventDefault(); if (results[index]) run(results[index]) }
    else if (e.key === 'Escape') { e.preventDefault(); onClose() }
  }

  let lastGroup = null
  return createPortal(
    <div className="overlay palette-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Command palette">
        <div className="palette-input">
          <Search />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Search pages and actions, or ask a question…"
            aria-label="Search commands"
          />
          <span className="kbd hide-sm">esc</span>
        </div>
        <div className="palette-list" ref={listRef}>
          {results.length === 0 && <div className="empty" style={{ padding: 28 }}><p>Nothing matches “{query}”.</p></div>}
          {results.map((c, i) => {
            const header = c.group !== lastGroup ? c.group : null
            lastGroup = c.group
            return (
              <div key={`${c.group}-${c.label}`}>
                {header && <div className="palette-group">{header}</div>}
                <button
                  type="button"
                  className="palette-item"
                  data-active={i === index}
                  onMouseMove={() => setIndex(i)}
                  onClick={() => run(c)}
                >
                  {c.icon}
                  <span className="grow t-clip">{c.label}</span>
                  {i === index ? <CornerDownLeft className="t-faint" /> : c.hint && <span className="kbd">{c.hint}</span>}
                </button>
              </div>
            )
          })}
        </div>
      </div>
    </div>,
    document.body,
  )
}
