import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowDown, ArrowUp, ArrowUpRight, Globe, History, MessagesSquare, Pencil, PieChart, PiggyBank, Plug, Scale,
  SlidersHorizontal, Square, SquarePen, Trash2, TrendingUp, UtensilsCrossed,
} from 'lucide-react'
import {
  deleteConversation, getAssistantSettings, getConversation, getConversations, renameConversation,
} from '../lib/api'
import { ask, dismiss, stop, useRun } from '../lib/assistantRun'
import { useQuery } from '../lib/useQuery'
import { useApp } from '../context/AppContext'
import AssistantTurn, { AGENTS, modelName, Orb } from '../components/AssistantTurn'
import { Field, Menu, Modal, Skeleton, useMedia } from '../components/ui'

const SUGGESTIONS = [
  { Icon: PieChart, label: 'This month', text: 'Where did my money go this month?' },
  { Icon: Scale, label: 'Compare', text: 'How does this month compare with my usual month?' },
  { Icon: TrendingUp, label: 'Trends', text: 'Which costs have grown the most over the past year?' },
  { Icon: UtensilsCrossed, label: 'Food', text: 'How much do I spend on food, month by month?' },
  { Icon: PiggyBank, label: 'Savings', text: 'How are my savings and investments doing?' },
  { Icon: Globe, label: 'Market', text: 'What is a good savings interest rate right now, and what would it earn me?' },
]

function when(iso) {
  if (!iso) return ''
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`)
  const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 86_400_000)
  if (days <= 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days < 7) return `${days} days ago`
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })
}

/** A saved assistant message, in the shape the turn component draws. */
function turnOf(message) {
  const meta = message.meta || {}
  return {
    text: message.content || '',
    steps: (meta.steps || []).map((s) => (s.status === 'running' ? { ...s, status: 'stopped' } : s)),
    charts: meta.charts || [],
    followups: meta.followups || [],
    ms: meta.ms,
    cost: meta.cost_usd,
    usage: meta.usage,
    error: meta.error,
    stopped: meta.stopped,
  }
}

function ChatList({ items, loading, activeId, runningId, onOpen, onRename, onDelete }) {
  if (loading && !items) {
    return <div className="stack gap-2" style={{ padding: 8 }}>{[0, 1, 2, 3].map((i) => <Skeleton key={i} height={34} />)}</div>
  }
  if (!items?.length) return <p className="chat-empty">Your chats will be kept here.</p>
  return (
    <ul className="chat-list">
      {items.map((c) => (
        <li key={c.id} className={`chat-item ${c.id === activeId ? 'active' : ''}`}>
          <button type="button" className="chat-open" onClick={() => onOpen(c.id)}>
            <span className="t-clip">{c.title}</span>
            <span className="chat-when">{c.id === runningId ? <i className="dot-live" /> : null}{c.id === runningId ? 'Answering…' : when(c.updated_at)}</span>
          </button>
          <Menu
            label={`Options for ${c.title}`}
            items={[
              { label: 'Rename', icon: <Pencil />, onClick: () => onRename(c) },
              { label: 'Delete', icon: <Trash2 />, danger: true, onClick: () => onDelete(c) },
            ]}
          />
        </li>
      ))}
    </ul>
  )
}

function Hero({ firstName }) {
  return (
    <div className="hero">
      <Orb size="xl" active />
      <h1>{firstName ? <>Hi {firstName}.<br /></> : null}<span className="hero-grad">What would you like to know?</span></h1>
      <p>Ask in your own words. A small team works it out from your own numbers, and you can watch every step.</p>
    </div>
  )
}

function Suggestions({ onAsk, canAsk }) {
  return (
    <div className="suggestions">
      {SUGGESTIONS.map(({ Icon, label, text }, i) => (
        <button key={text} type="button" className="suggestion" style={{ '--i': i }} onClick={() => onAsk(text)} disabled={!canAsk}>
          <span className="suggestion-top"><Icon /><span>{label}</span><ArrowUpRight className="suggestion-go" /></span>
          <span className="suggestion-text">{text}</span>
        </button>
      ))}
    </div>
  )
}

/** Who answers: shown on the welcome screen so the names in the activity panel mean something. */
function Team({ settings }) {
  const team = settings?.roles?.filter((r) => r.key !== 'helper' && (r.key !== 'researcher' || settings.web_search)) || []
  if (team.length === 0) return null
  return (
    <div className="team-cards">
      {team.map((r, i) => {
        const { Icon } = AGENTS[r.key] || AGENTS.coordinator
        return (
          <div key={r.key} className={`team-card tone-${r.key}`} style={{ '--i': i }}>
            <span className="team-avatar"><Icon /></span>
            <div>
              <div className="team-card-name">{r.name}<span className="model-chip">{modelName(r.model, settings.models)}</span></div>
              <div className="team-card-job">{r.job}</div>
            </div>
          </div>
        )
      })}
    </div>
  )
}

export default function Assistant() {
  const { user, confirm, toast, toastError } = useApp()
  const params = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const run = useRun()
  const wide = useMedia('(min-width: 1024px)')
  const routeId = params.id ? Number(params.id) : null

  const settings = useQuery('assistant-settings', getAssistantSettings, { staleMs: 60_000 })
  const [chats, setChats] = useState(null)
  const [chatsLoading, setChatsLoading] = useState(true)
  const [thread, setThread] = useState({ id: null, title: null, messages: [], loading: false, missing: false })
  const [input, setInput] = useState('')
  const [historyOpen, setHistoryOpen] = useState(false)
  const [renaming, setRenaming] = useState(null) // null | { id, title }
  const [atBottom, setAtBottom] = useState(true)
  const [pendingKey, setPendingKey] = useState(null)   // the run started from a chat that has no number yet
  const [absorbed, setAbsorbed] = useState(null)       // a finished run already copied into the chat
  const scroller = useRef(null)
  const stick = useRef(true)
  const box = useRef(null)
  const usedPrompt = useRef(null)

  const running = run?.status === 'running'
  // The run on screen is the one that belongs to the chat being shown. A new chat has no number
  // until the server answers, so there it is matched by the run's own key.
  const mine = run && run.key !== absorbed && (thread.id === null ? run.key === pendingKey : run.conversationId === thread.id) ? run : null
  const models = settings.data?.models
  const connected = settings.data ? settings.data.connected : true

  const loadChats = useCallback(async () => {
    try {
      setChats(await getConversations())
    } catch (err) {
      toastError(err, 'Could not load your chats')
    } finally {
      setChatsLoading(false)
    }
  }, [toastError])
  useEffect(() => { loadChats() }, [loadChats])

  // ---- which chat is on screen

  const opened = useRef(false)
  useEffect(() => {
    // Nothing to do when the address already matches the chat on screen, except on arrival:
    // then an answer still underway from before has to be picked up again.
    const arriving = !opened.current
    opened.current = true
    if (!arriving && routeId === thread.id && !thread.missing) return undefined
    if (routeId === null) {
      // Coming back to the page while an answer is underway (or finished unseen): go to it.
      const current = run
      if (current && !location.state?.fresh && !location.state?.prompt) {
        if (current.conversationId) { navigate(`/assistant/${current.conversationId}`, { replace: true }); return undefined }
        setPendingKey(current.key)
        setThread({ id: null, title: null, messages: [], loading: false, missing: false })
        return undefined
      }
      if (current && current.status !== 'running' && current.conversationId === null) dismiss(current.key)
      setPendingKey(null)
      setThread({ id: null, title: null, messages: [], loading: false, missing: false })
      return undefined
    }
    let alive = true
    setThread({ id: routeId, title: null, messages: [], loading: true, missing: false })
    getConversation(routeId)
      .then((c) => {
        if (!alive) return
        let messages = c.messages
        const current = run
        if (current?.conversationId === c.id) {
          // The server already has the question of an answer still underway; the live run shows it.
          if (current.status === 'running') {
            if (messages[messages.length - 1]?.role === 'user') messages = messages.slice(0, -1)
          } else {
            dismiss(current.key)
          }
        }
        setThread({ id: c.id, title: c.title, messages, loading: false, missing: false })
        stick.current = true
      })
      .catch((err) => {
        if (!alive) return
        if (err.status === 404) setThread({ id: routeId, title: null, messages: [], loading: false, missing: true })
        else { toastError(err, 'Could not open that chat'); setThread({ id: routeId, title: null, messages: [], loading: false, missing: true }) }
      })
    return () => { alive = false }
  }, [routeId]) // eslint-disable-line react-hooks/exhaustive-deps

  // A new chat gets its number from the server once the answer starts: adopt it.
  useEffect(() => {
    if (!run || run.conversationId === null || thread.id !== null || routeId !== null || run.key !== pendingKey) return
    setThread((t) => ({ ...t, id: run.conversationId, title: run.title }))
    navigate(`/assistant/${run.conversationId}`, { replace: true })
    setChats((list) => (list?.some((c) => c.id === run.conversationId)
      ? list
      : [{ id: run.conversationId, title: run.title || run.question, updated_at: new Date().toISOString() }, ...(list || [])]))
  }, [run?.conversationId]) // eslint-disable-line react-hooks/exhaustive-deps

  // The helper names a new chat after its first answer.
  useEffect(() => {
    if (!run?.title || !run.conversationId) return
    setChats((list) => list?.map((c) => (c.id === run.conversationId ? { ...c, title: run.title } : c)))
    setThread((t) => (t.id === run.conversationId ? { ...t, title: run.title } : t))
  }, [run?.title, run?.conversationId])

  // When the answer on screen ends, it becomes part of the chat like any saved message.
  useEffect(() => {
    if (!mine || mine.status === 'running' || thread.loading) return
    setThread((t) => ({
      ...t,
      messages: [
        ...t.messages,
        { id: `q-${mine.key}`, role: 'user', content: mine.question },
        {
          id: `a-${mine.key}`,
          role: 'assistant',
          content: mine.text,
          meta: {
            steps: mine.steps, charts: mine.charts, followups: mine.followups, ms: mine.ms, cost_usd: mine.cost,
            usage: mine.usage, error: mine.error, stopped: mine.status === 'stopped',
          },
        },
      ],
    }))
    setAbsorbed(mine.key)
    if (mine.conversationId) {
      setChats((list) => {
        const found = list?.find((c) => c.id === mine.conversationId)
        if (!found) return list
        return [{ ...found, updated_at: new Date().toISOString() }, ...list.filter((c) => c !== found)]
      })
    }
  }, [mine?.status, thread.loading]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (absorbed && run?.key === absorbed) dismiss(absorbed) }, [absorbed, run])

  // ---- asking

  const send = useCallback((text) => {
    const question = String(text || '').trim()
    if (!question || running || !connected || thread.loading || thread.missing) return
    setInput('')
    stick.current = true
    const key = ask(question, thread.id)
    if (thread.id === null) setPendingKey(key)
  }, [running, connected, thread.id, thread.loading, thread.missing])

  // A question handed over from elsewhere in the app (Home, Insights, the command palette).
  useEffect(() => {
    const prompt = location.state?.prompt
    if (!prompt || usedPrompt.current === location.key) return
    usedPrompt.current = location.key
    navigate(location.pathname, { replace: true, state: { fresh: true } })
    if (running || !connected) { setInput(prompt); return }
    setThread({ id: null, title: null, messages: [], loading: false, missing: false })
    stick.current = true
    setPendingKey(ask(prompt, null))
  }, [location.key]) // eslint-disable-line react-hooks/exhaustive-deps

  const newChat = () => {
    setHistoryOpen(false)
    setInput('')
    navigate('/assistant', { state: { fresh: true } })
    setPendingKey(null)
    if (routeId === null) setThread({ id: null, title: null, messages: [], loading: false, missing: false })
    box.current?.focus()
  }

  const openChat = (id) => {
    setHistoryOpen(false)
    navigate(`/assistant/${id}`)
  }

  const removeChat = async (c) => {
    if (c.id === run?.conversationId && running) { toast('Wait for the answer to finish, or stop it, before deleting this chat.'); return }
    const ok = await confirm({ title: 'Delete this chat?', message: `“${c.title}” and its answers will be removed for good.`, confirmLabel: 'Delete', danger: true })
    if (!ok) return
    try {
      await deleteConversation(c.id)
      setChats((list) => list?.filter((x) => x.id !== c.id))
      if (c.id === thread.id) navigate('/assistant', { replace: true, state: { fresh: true } })
    } catch (err) {
      toastError(err, 'Could not delete the chat')
    }
  }

  const saveRename = async () => {
    const title = renaming.title.trim()
    if (!title) return
    try {
      const saved = await renameConversation(renaming.id, title)
      setChats((list) => list?.map((c) => (c.id === saved.id ? { ...c, title: saved.title } : c)))
      setThread((t) => (t.id === saved.id ? { ...t, title: saved.title } : t))
      setRenaming(null)
    } catch (err) {
      toastError(err, 'Could not rename the chat')
    }
  }

  // ---- keeping the newest words in view, unless you have scrolled up to read

  const onScroll = () => {
    const el = scroller.current
    if (!el) return
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 90
    stick.current = near
    setAtBottom(near)
  }
  const toBottom = (smooth) => {
    const el = scroller.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
  }
  useLayoutEffect(() => {
    if (thread.messages.length === 0 && !mine) scroller.current?.scrollTo({ top: 0 })   // the greeting starts at its top
    else if (stick.current) toBottom(false)
  }, [mine, thread.messages])

  const liveTurn = useMemo(() => (mine && mine.status === 'running' ? {
    text: mine.text, steps: mine.steps, charts: mine.charts, followups: [], startedAt: mine.startedAt,
  } : null), [mine])

  const firstName = user?.full_name?.split(' ')[0]
  const isAdmin = Boolean(user?.is_superuser)
  const empty = !thread.loading && !thread.missing && thread.messages.length === 0 && !mine
  const busyElsewhere = running && !mine
  // On a wide screen a new chat opens with the greeting, the question box and ideas together in the middle.
  const centered = empty && wide
  const canAsk = !running && connected && !thread.loading && !thread.missing
  const title = thread.title || (mine?.title) || (empty ? 'New chat' : 'Chat')
  const lastAssistant = thread.messages.reduce((acc, m, i) => (m.role === 'assistant' ? i : acc), -1)

  const list = (
    <ChatList
      items={chats}
      loading={chatsLoading}
      activeId={thread.id}
      runningId={running ? run.conversationId : null}
      onOpen={openChat}
      onRename={(c) => setRenaming({ id: c.id, title: c.title })}
      onDelete={removeChat}
    />
  )

  return (
    <div className="asst">
      <aside className="asst-rail" aria-label="Your chats">
        <button type="button" className="btn btn-secondary asst-new" onClick={newChat}><SquarePen /> New chat</button>
        <div className="asst-rail-list">{list}</div>
        <Link to="/settings#assistant" className="asst-rail-foot">
          <SlidersHorizontal /><span>Team and models</span>
        </Link>
      </aside>

      <section className={`asst-main ${centered ? 'is-centered' : ''} ${mine && running ? 'is-working' : ''}`}>
        <div className="aurora" aria-hidden="true"><i /><i /><i /></div>
        <header className="asst-head">
          <button type="button" className="btn-icon asst-only-narrow" onClick={() => setHistoryOpen(true)} aria-label="Your chats"><History /></button>
          <h1 className="asst-title t-clip">{title}</h1>
          <button type="button" className="btn-icon asst-only-narrow" onClick={newChat} aria-label="New chat"><SquarePen /></button>
        </header>

        <div className="asst-scroll" ref={scroller} onScroll={onScroll}>
          <div className="asst-thread">
            {!connected && (
              <div className="notice warn asst-notice">
                <Plug />
                <span className="grow">
                  The assistant is not connected to Claude yet. {isAdmin
                    ? 'Add the ANTHROPIC_API_KEY variable to the server, then check it under Settings.'
                    : 'Ask the person who runs this app to finish setting it up.'}
                </span>
                {isAdmin && <Link className="btn btn-sm btn-secondary" to="/settings#assistant">Open settings</Link>}
              </div>
            )}

            {thread.loading && <div className="stack gap-3"><Skeleton height={44} width="60%" style={{ alignSelf: 'flex-end' }} /><Skeleton height={120} /></div>}
            {thread.missing && (
              <div className="hero">
                <span className="hero-icon"><MessagesSquare /></span>
                <h1>That chat is not here</h1>
                <p>It may have been deleted. Start a new one, or pick another from your chats.</p>
                <button type="button" className="btn btn-primary" onClick={newChat}><SquarePen /> New chat</button>
              </div>
            )}
            {empty && <Hero firstName={firstName} />}
            {empty && !centered && (
              <>
                <Suggestions onAsk={send} canAsk={canAsk} />
                <Team settings={settings.data} />
              </>
            )}

            {thread.messages.map((m, i) => (m.role === 'user'
              ? <div key={m.id} className="question">{m.content}</div>
              : (
                <AssistantTurn
                  key={m.id}
                  turn={turnOf(m)}
                  models={models}
                  isAdmin={isAdmin}
                  isLast={i === lastAssistant && i === thread.messages.length - 1 && !mine}
                  onAsk={send}
                  canAsk={canAsk}
                  onRetry={i === thread.messages.length - 1 && thread.messages[i - 1]?.role === 'user' ? () => send(thread.messages[i - 1].content) : undefined}
                />
              )))}

            {mine && mine.status === 'running' && (
              <>
                <div className="question">{mine.question}</div>
                <AssistantTurn turn={liveTurn} live models={models} isAdmin={isAdmin} />
              </>
            )}
          </div>
        </div>

        {!atBottom && (
          <button type="button" className="asst-jump" onClick={() => { stick.current = true; toBottom(true) }} aria-label="Go to the latest">
            <ArrowDown />
          </button>
        )}

        <div className="asst-dock">
        <div className="asst-composer">
          {busyElsewhere && (
            <p className="composer-note">
              <i className="dot-live" /> Still answering in another chat.{' '}
              {run.conversationId && <button type="button" className="link" onClick={() => openChat(run.conversationId)}>Go to it</button>}
            </p>
          )}
          <form className={`composer ${mine && running ? 'is-working' : ''}`} onSubmit={(e) => { e.preventDefault(); send(input) }}>
            <textarea
              ref={box}
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(input) }
              }}
              placeholder={connected ? 'Ask anything about your money…' : 'The assistant is not connected yet'}
              aria-label="Your question"
              maxLength={4000}
              autoFocus
            />
            {mine && running ? (
              <button type="button" className="composer-btn stop" onClick={stop} aria-label="Stop answering" title="Stop"><Square /></button>
            ) : (
              <button type="submit" className="composer-btn" disabled={!input.trim() || !canAsk} aria-label="Send"><ArrowUp /></button>
            )}
          </form>
          <p className="composer-hint">Answers are written by Claude from your own data. They can be wrong, so check figures that matter.</p>
        </div>
        </div>

        {centered && (
          <div className="asst-extras">
            <Suggestions onAsk={send} canAsk={canAsk} />
            <Team settings={settings.data} />
          </div>
        )}
      </section>

      {historyOpen && (
        <Modal title="Your chats" onClose={() => setHistoryOpen(false)}>
          <div className="stack gap-3">
            <button type="button" className="btn btn-secondary" onClick={newChat}><SquarePen /> New chat</button>
            {list}
            <Link to="/settings#assistant" className="asst-rail-foot"><SlidersHorizontal /><span>Team and models</span></Link>
          </div>
        </Modal>
      )}

      {renaming && (
        <Modal
          title="Rename chat"
          onClose={() => setRenaming(null)}
          onSubmit={saveRename}
          footer={(
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setRenaming(null)}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={!renaming.title.trim()}>Save</button>
            </>
          )}
        >
          <Field label="Name">
            <input className="input" value={renaming.title} maxLength={200} onChange={(e) => setRenaming((r) => ({ ...r, title: e.target.value }))} autoFocus />
          </Field>
        </Modal>
      )}
    </div>
  )
}
