import { Fragment, useEffect, useRef, useState } from 'react'
import { ArrowUp, RotateCcw, Sparkles, X } from 'lucide-react'
import { clearChatHistory, streamChatMessage } from '../lib/api'
import { useApp } from '../context/AppContext'

const STORE_KEY = 'assistant.messages'

const SUGGESTIONS = [
  'How much did I spend this month compared with last month?',
  'Which categories grew the most over the last year?',
  'What is my savings rate, and how could I improve it?',
  'How is my investment portfolio performing?',
  'Where could I cut 2 000 a month without much pain?',
  'Summarise my recurring bills.',
]

// --- a small, safe markdown renderer (headings, lists, tables, bold, italic, code). Text only: no HTML is ever injected.

function inline(text, keyBase) {
  const out = []
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*)/g
  let last = 0
  let m
  let k = 0
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index))
    const t = m[0]
    if (t.startsWith('**')) out.push(<strong key={`${keyBase}-${k}`}>{t.slice(2, -2)}</strong>)
    else if (t.startsWith('`')) out.push(<code key={`${keyBase}-${k}`}>{t.slice(1, -1)}</code>)
    else out.push(<em key={`${keyBase}-${k}`}>{t.slice(1, -1)}</em>)
    k += 1
    last = m.index + t.length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

function Markdown({ text }) {
  const lines = String(text || '').replace(/\r/g, '').split('\n')
  const blocks = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) { i += 1; continue }
    const heading = line.match(/^(#{1,4})\s+(.*)$/)
    if (heading) { blocks.push(<h4 key={i}>{inline(heading[2], i)}</h4>); i += 1; continue }
    if (/^\s*\|.*\|\s*$/.test(line) && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1] || '')) {
      const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())
      const head = cells(line)
      const rows = []
      i += 2
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) { rows.push(cells(lines[i])); i += 1 }
      blocks.push(
        <div className="table-wrap" key={`t${i}`}>
          <table className="table">
            <thead><tr>{head.map((h, j) => <th key={j}>{inline(h, `h${j}`)}</th>)}</tr></thead>
            <tbody>{rows.map((r, ri) => <tr key={ri}>{r.map((c, j) => <td key={j}>{inline(c, `c${ri}-${j}`)}</td>)}</tr>)}</tbody>
          </table>
        </div>,
      )
      continue
    }
    const isBullet = (l) => /^\s*[-*•]\s+/.test(l)
    const isNumbered = (l) => /^\s*\d+[.)]\s+/.test(l)
    if (isBullet(line) || isNumbered(line)) {
      const ordered = isNumbered(line)
      const items = []
      while (i < lines.length && (ordered ? isNumbered(lines[i]) : isBullet(lines[i]))) {
        items.push(lines[i].replace(/^\s*(?:[-*•]|\d+[.)])\s+/, ''))
        i += 1
      }
      const List = ordered ? 'ol' : 'ul'
      blocks.push(<List key={`l${i}`}>{items.map((it, j) => <li key={j}>{inline(it, `li${j}`)}</li>)}</List>)
      continue
    }
    const para = []
    while (i < lines.length && lines[i].trim() && !/^(#{1,4})\s/.test(lines[i]) && !isBullet(lines[i]) && !isNumbered(lines[i])) {
      para.push(lines[i])
      i += 1
    }
    blocks.push(<p key={`p${i}`}>{para.map((l, j) => <Fragment key={j}>{j > 0 && <br />}{inline(l, `p${i}-${j}`)}</Fragment>)}</p>)
  }
  return <div className="md">{blocks}</div>
}

/** Slide-over chat with the multi-agent assistant. Shows which specialist is working while it thinks. */
export default function Assistant({ onClose, initialPrompt }) {
  const { toastError, user } = useApp()
  const [messages, setMessages] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem(STORE_KEY)) || [] } catch { return [] }
  })
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [agents, setAgents] = useState([]) // [{ name, done }]
  const scroller = useRef(null)
  const sentInitial = useRef(false)
  const abort = useRef(null)

  useEffect(() => { sessionStorage.setItem(STORE_KEY, JSON.stringify(messages.slice(-40))) }, [messages])
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' })
  }, [messages, agents, busy])
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey); abort.current?.abort() }
  }, [onClose])

  const send = async (text) => {
    const question = text.trim()
    if (!question || busy) return
    setInput('')
    setBusy(true)
    setAgents([])
    setMessages((m) => [...m, { role: 'user', content: question }])
    const controller = new AbortController()
    abort.current = controller
    let answered = false
    try {
      await streamChatMessage(question, (event) => {
        if (event.type === 'agent_start' && event.agent !== 'Orchestrator') {
          setAgents((a) => (a.some((x) => x.name === event.agent) ? a : [...a, { name: event.agent, done: false }]))
        } else if (event.type === 'agent_complete') {
          setAgents((a) => a.map((x) => (x.name === event.agent ? { ...x, done: true } : x)))
        } else if (event.type === 'response') {
          answered = true
          setMessages((m) => [...m, { role: 'assistant', content: event.response, agents: event.agents_consulted || [] }])
        } else if (event.type === 'error') {
          answered = true
          setMessages((m) => [...m, { role: 'assistant', error: true, content: 'The assistant could not answer that just now. Please try again.' }])
        }
      }, controller.signal)
      if (!answered && !controller.signal.aborted) {
        setMessages((m) => [...m, { role: 'assistant', error: true, content: 'No answer came back. Please try again.' }])
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setMessages((m) => [...m, { role: 'assistant', error: true, content: err.message || 'The assistant is unavailable right now.' }])
      }
    } finally {
      setBusy(false)
      setAgents([])
    }
  }

  useEffect(() => {
    if (initialPrompt && !sentInitial.current) {
      sentInitial.current = true
      send(initialPrompt)
    }
  }, [initialPrompt]) // eslint-disable-line react-hooks/exhaustive-deps

  const reset = async () => {
    setMessages([])
    try { await clearChatHistory() } catch (err) { toastError(err) }
  }

  const firstName = user?.full_name?.split(' ')[0]

  return (
    <div className="assistant-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <aside className="assistant-panel" role="dialog" aria-label="Assistant">
        <header className="assistant-head">
          <div className="row gap-2">
            <div className="icon-tile sm accent"><Sparkles /></div>
            <strong>Assistant</strong>
          </div>
          <div className="row gap-1">
            {messages.length > 0 && (
              <button className="btn btn-ghost btn-sm" onClick={reset} disabled={busy}><RotateCcw /> New chat</button>
            )}
            <button className="btn-icon" onClick={onClose} aria-label="Close assistant"><X /></button>
          </div>
        </header>

        <div className="assistant-body" ref={scroller}>
          {messages.length === 0 && !busy && (
            <div className="assistant-welcome">
              <h2>{firstName ? `Hi ${firstName}. ` : ''}Ask anything about your money.</h2>
              <p className="t-muted">
                It reads your expenses, income and savings to answer, and can look up market data. Answers are generated
                and can be wrong, so check figures that matter.
              </p>
              <div className="assistant-suggestions">
                {SUGGESTIONS.map((s) => (
                  <button key={s} className="assistant-suggestion" onClick={() => send(s)}>{s}</button>
                ))}
              </div>
            </div>
          )}
          {messages.map((m, i) => (
            <div key={i} className={`bubble ${m.role} ${m.error ? 'error' : ''}`}>
              {m.role === 'assistant' ? <Markdown text={m.content} /> : m.content}
              {m.agents?.length > 0 && (
                <div className="bubble-agents">Consulted: {m.agents.join(', ')}</div>
              )}
            </div>
          ))}
          {busy && (
            <div className="bubble assistant thinking" aria-live="polite">
              <span className="typing"><i /><i /><i /></span>
              <span>
                {agents.length === 0
                  ? 'Thinking…'
                  : agents.map((a) => `${a.name}${a.done ? ' ✓' : '…'}`).join('  ·  ')}
              </span>
            </div>
          )}
        </div>

        <form className="assistant-input" onSubmit={(e) => { e.preventDefault(); send(input) }}>
          <textarea
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(input) } }}
            placeholder="Ask about spending, income, savings…"
            aria-label="Message"
            autoFocus
          />
          <button type="submit" className="btn btn-primary btn-icon" disabled={!input.trim() || busy} aria-label="Send">
            <ArrowUp />
          </button>
        </form>
      </aside>
    </div>
  )
}
