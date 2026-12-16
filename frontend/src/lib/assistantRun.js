import { useSyncExternalStore } from 'react'
import { streamChatMessage } from './api'

// The answer being worked on right now. It lives outside React so it keeps arriving when
// you leave the Assistant page and is still there when you come back. One answer at a time.
//
// A run looks like:
//   { key, conversationId, question, status: 'running' | 'done' | 'error' | 'stopped',
//     text, steps, charts, followups, title, error, ms, cost, startedAt }

let draft = null      // the working copy, changed as events arrive
let snapshot = null   // what React sees: replaced, never changed in place
let controller = null
let frame = 0
const listeners = new Set()

function flush() {
  frame = 0
  snapshot = draft ? { ...draft } : null
  listeners.forEach((l) => l())
}

// Events can arrive dozens of times a second while text streams, so the screen is told once
// per frame. Anything that ends the run is shown at once (a hidden tab pauses frames).
function changed(now = false) {
  if (now || typeof requestAnimationFrame !== 'function' || document.hidden) {
    if (frame) cancelAnimationFrame(frame)
    flush()
  } else if (!frame) {
    frame = requestAnimationFrame(flush)
  }
}

function subscribe(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function apply(run, event) {
  switch (event.type) {
    case 'start':
      run.conversationId = event.conversation_id
      run.title = event.title
      break
    case 'step': {
      const i = run.steps.findIndex((s) => s.id === event.step.id)
      // t0: when this step was first seen here, for the ticking time shown while it runs.
      const step = { ...event.step, t0: i === -1 ? Date.now() : run.steps[i].t0 }
      run.steps = i === -1 ? [...run.steps, step] : run.steps.map((s, j) => (j === i ? step : s))
      break
    }
    case 'step_text':
      run.steps = run.steps.map((s) => (
        s.id === event.id ? { ...s, detail: { ...s.detail, text: (s.detail?.text || '') + event.delta } } : s
      ))
      break
    case 'text':
      run.text += event.delta
      break
    case 'text_reset':
      run.text = ''
      break
    case 'chart':
      run.charts = [...run.charts, event.chart]
      break
    case 'followups':
      run.followups = event.items || []
      break
    case 'title':
      run.title = event.title
      break
    case 'done':
      run.status = 'done'
      run.messageId = event.message_id
      run.ms = event.meta?.ms ?? Date.now() - run.startedAt
      run.cost = event.meta?.cost_usd
      run.usage = event.meta?.usage
      if (event.meta?.steps) run.steps = event.meta.steps
      break
    case 'error':
      run.status = 'error'
      run.error = event.message
      run.ms = Date.now() - run.startedAt
      break
    default:
  }
}

/** Ask a question. `conversationId` is null for a new chat. Returns the run's key, or null if an answer is already underway. */
export function ask(question, conversationId = null) {
  if (draft?.status === 'running') return null
  const run = {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    conversationId,
    question,
    status: 'running',
    text: '',
    steps: [],
    charts: [],
    followups: [],
    title: null,
    error: null,
    ms: null,
    cost: null,
    startedAt: Date.now(),
  }
  draft = run
  const mine = new AbortController()
  controller = mine
  changed(true)

  const live = () => draft === run
  streamChatMessage(question, conversationId, (event) => {
    if (!live()) return
    apply(run, event)
    changed(event.type === 'done' || event.type === 'error' || event.type === 'start')
  }, mine.signal)
    .then(() => {
      if (!live() || run.status !== 'running') return
      run.status = 'error'
      run.error = 'The connection closed before the answer was finished. Whatever was worked out so far is kept in this chat.'
      run.ms = Date.now() - run.startedAt
    })
    .catch((err) => {
      if (!live() || run.status !== 'running') return
      run.ms = Date.now() - run.startedAt
      if (mine.signal.aborted) {
        run.status = 'stopped'
      } else {
        run.status = 'error'
        run.error = err?.status ? err.message : 'Could not reach the server. Check your connection and try again.'
      }
    })
    .finally(() => {
      if (!live()) return
      // Nothing is still happening once the run has ended, whatever the last event said.
      run.steps = run.steps.map((s) => (s.status === 'running' ? { ...s, status: run.status === 'done' ? 'done' : 'stopped' } : s))
      if (controller === mine) controller = null
      changed(true)
    })
  return run.key
}

/** Stop the answer underway. The server stops working on it and keeps what there was. */
export function stop() {
  controller?.abort()
}

/** Forget a finished run (after the page has put it into the chat it belongs to). */
export function dismiss(key) {
  if (!draft || draft.status === 'running' || (key && draft.key !== key)) return
  draft = null
  changed(true)
}

export function currentRun() {
  return snapshot
}

export function useRun() {
  return useSyncExternalStore(subscribe, currentRun)
}
