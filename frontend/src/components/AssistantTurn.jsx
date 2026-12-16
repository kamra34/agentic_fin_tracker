import { memo, useEffect, useMemo, useState } from 'react'
import {
  BarChart3, Brain, Check, ChevronRight, CircleStop, Copy, Database, ExternalLink, Globe, ListFilter,
  MessageSquareText, PenLine, RotateCcw, Search, Sparkles, TriangleAlert, WandSparkles, X,
} from 'lucide-react'
import { useApp } from '../context/AppContext'
import { ColumnChart, Donut, LineChart } from './charts'
import Markdown from './Markdown'

// One answer from the assistant: what the team did to get it (live while it happens, kept
// afterwards), any charts, the written answer, and suggested next questions.

export const AGENTS = {
  coordinator: { name: 'Coordinator', Icon: Sparkles },
  analyst: { name: 'Data analyst', Icon: Database },
  researcher: { name: 'Market researcher', Icon: Globe },
  helper: { name: 'Helper', Icon: WandSparkles },
}

const KIND_ICON = {
  thinking: Brain, sql: Database, search: Search, sift: ListFilter, write: PenLine,
  chart: BarChart3, note: MessageSquareText,
}

const SERIES = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `var(--series-${n})`)

/** The assistant's mark: a small glowing sphere that turns faster while it is working. */
export function Orb({ size = 'md', active = false }) {
  return <span className={`orb orb-${size} ${active ? 'is-active' : ''}`} aria-hidden="true"><i /><i /><i /></span>
}

export function modelName(id, models) {
  const known = models?.find((m) => m.id === id)
  if (known) return known.name.replace(/^Claude\s+/, '')
  return String(id || '').replace(/^claude-/, '').replace(/-(\d+)-(\d+)$/, ' $1.$2').replace(/^\w/, (c) => c.toUpperCase())
}

export function duration(ms) {
  if (ms === null || ms === undefined) return ''
  if (ms < 950) return '<1 s'
  const s = ms / 1000
  if (s < 10) return `${s.toFixed(1)} s`
  if (s < 60) return `${Math.round(s)} s`
  return `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`
}

/** A clock that ticks only while something is running. */
function useNow(active) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return undefined
    const t = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(t)
  }, [active])
  return now
}

// ---------------------------------------------------------------------------- the trace

const SQL_WORDS = /\b(select|from|where|group by|order by|having|limit|with|as|and|or|not|in|is|null|join|left|right|inner|outer|on|case|when|then|else|end|distinct|between|like|ilike|desc|asc|union|all|over|partition by|interval|filter|true|false)\b/gi

function Sql({ sql, typing }) {
  const parts = useMemo(() => {
    const out = []
    // Strings first, so a keyword inside quotes is left alone.
    String(sql || '').split(/('(?:[^']|'')*'?)/g).forEach((chunk, i) => {
      if (i % 2) { out.push(<span key={`s${i}`} className="sql-str">{chunk}</span>); return }
      let last = 0
      let m
      SQL_WORDS.lastIndex = 0
      while ((m = SQL_WORDS.exec(chunk))) {
        if (m.index > last) out.push(chunk.slice(last, m.index))
        out.push(<span key={`k${i}-${m.index}`} className="sql-kw">{m[0]}</span>)
        last = m.index + m[0].length
      }
      if (last < chunk.length) out.push(chunk.slice(last))
    })
    return out
  }, [sql])
  return <pre className="sql"><code>{parts}{typing && <span className="caret" />}</code></pre>
}

function cell(v) {
  if (v === null || v === undefined) return '–'
  if (typeof v === 'number') return Number.isInteger(v) ? v.toLocaleString('en-US').replace(/,/g, ' ') : v.toLocaleString('en-US', { maximumFractionDigits: 2 }).replace(/,/g, ' ')
  if (typeof v === 'boolean') return v ? 'yes' : 'no'
  return String(v)
}

function ResultPreview({ detail }) {
  const { columns, rows, row_count: count, truncated } = detail
  if (!Array.isArray(columns)) return null
  if (!count) return <p className="step-note">The query ran and found nothing.</p>
  const shown = rows || []
  const right = columns.map((_, j) => shown.every((r) => r[j] === null || typeof r[j] === 'number'))
  return (
    <>
      <div className="table-wrap step-result private">
        <table className="table">
          <thead><tr>{columns.map((c, j) => <th key={j} className={right[j] ? 'num' : undefined}>{c}</th>)}</tr></thead>
          <tbody>{shown.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j} className={right[j] ? 'num' : undefined}>{cell(v)}</td>)}</tr>)}</tbody>
        </table>
      </div>
      <p className="step-note">
        {count === 1 ? '1 row' : `${count} rows`}
        {truncated ? ' (there were more; only the first ones were read)' : ''}
        {shown.length < count ? `, first ${shown.length} shown` : ''}
      </p>
    </>
  )
}

function Sources({ sources }) {
  if (!sources?.length) return null
  return (
    <ul className="step-sources">
      {sources.map((s, i) => {
        let host = ''
        try { host = new URL(s.url).hostname.replace(/^www\./, '') } catch { /* not a link we can show */ }
        if (!host) return null
        return (
          <li key={i}>
            <a href={s.url} target="_blank" rel="noopener noreferrer">
              <ExternalLink /><span className="t-clip">{s.title || host}</span><em>{host}</em>
            </a>
          </li>
        )
      })}
    </ul>
  )
}

function hasBody(step) {
  const d = step.detail || {}
  return Boolean(d.text || d.sql || d.error || d.report || d.sources?.length || Array.isArray(d.columns))
}

function StatusMark({ status }) {
  if (status === 'running') return <span className="step-mark running" aria-label="Working" />
  if (status === 'error') return <span className="step-mark error" aria-label="Did not work"><X /></span>
  if (status === 'stopped') return <span className="step-mark stopped" aria-label="Stopped"><CircleStop /></span>
  return <span className="step-mark done" aria-label="Done"><Check /></span>
}

const Step = memo(function Step({ step, kids, models, now, nested }) {
  const running = step.status === 'running'
  const isAgent = step.kind === 'agent'
  const d = step.detail || {}
  // A query is shown while it is being written and run; everything else opens on request.
  const [chosen, setChosen] = useState(null)
  const open = chosen ?? (running && step.kind === 'sql')
  const expandable = hasBody(step)
  const agent = AGENTS[step.agent] || AGENTS.coordinator
  const Icon = isAgent ? agent.Icon : (KIND_ICON[step.kind] || Sparkles)
  const elapsed = step.ms ?? (running && step.t0 ? now - step.t0 : null)
  const ticker = running && !open && step.kind === 'thinking' && d.text ? d.text.replace(/\s+/g, ' ').slice(-150) : ''
  const failed = step.status === 'error'

  return (
    <li className={`step is-${step.status} ${isAgent ? 'is-agent' : ''} tone-${step.agent}`}>
      <div className="step-rail"><StatusMark status={step.status} /></div>
      <div className="step-main">
        <button
          type="button"
          className="step-head"
          onClick={() => expandable && setChosen(!open)}
          aria-expanded={expandable ? open : undefined}
          disabled={!expandable}
        >
          <span className={`step-icon ${isAgent ? 'agent' : ''}`}><Icon /></span>
          <span className="step-text">
            {isAgent ? (
              <>
                <span className="step-who">
                  <strong>{step.agent_name}</strong>
                  <span className="model-chip">{modelName(step.model, models)}</span>
                  {d.summary && !running && <span className="step-meta">{d.summary}</span>}
                </span>
                <span className={`step-title ${running ? 'shimmer-text' : ''}`}>{step.title}</span>
              </>
            ) : (
              <span className={`step-title ${running ? 'shimmer-text' : ''}`}>
                {!nested && <strong className="step-by">{step.agent_name}</strong>}
                {step.title}
              </span>
            )}
            {ticker && <span className="step-ticker">{ticker}</span>}
          </span>
          {!isAgent && !nested && <span className="model-chip hide-sm">{modelName(step.model, models)}</span>}
          {elapsed !== null && <span className="step-time">{duration(elapsed)}</span>}
          {expandable && <ChevronRight className={`step-chevron ${open ? 'open' : ''}`} />}
        </button>

        {open && expandable && (
          <div className="step-body">
            {d.text && <p className="step-thought private">{d.text}{running && <span className="caret" />}</p>}
            {d.sql && <Sql sql={d.sql} typing={running && !Array.isArray(d.columns)} />}
            {d.error && <p className="step-error"><TriangleAlert />{d.error}{failed && nested ? ' The analyst will try another way.' : ''}</p>}
            <ResultPreview detail={d} />
            {d.report && <div className="step-report private"><Markdown text={d.report} /></div>}
            <Sources sources={d.sources} />
          </div>
        )}

        {kids?.length > 0 && (
          <ol className="steps nested">
            {kids.map((k) => <Step key={k.id} step={k} models={models} now={now} nested />)}
          </ol>
        )}
      </div>
    </li>
  )
})

/** Who is on the job right now: the coordinator, and each specialist it has called. */
function TeamStrip({ steps, models, writing }) {
  const seen = []
  steps.forEach((s) => { if (!seen.includes(s.agent)) seen.push(s.agent) })
  if (!seen.includes('coordinator')) seen.unshift('coordinator')
  const order = ['coordinator', 'analyst', 'researcher'].filter((a) => seen.includes(a))
  const busy = (a) => steps.some((s) => s.agent === a && s.status === 'running') || (a === 'coordinator' && writing)
  const modelOf = (a) => steps.find((s) => s.agent === a)?.model
  return (
    <div className="team-strip" aria-hidden="true">
      {order.map((a, i) => {
        const { name, Icon } = AGENTS[a]
        const active = busy(a)
        return (
          <div key={a} className={`team-member tone-${a} ${active ? 'active' : ''}`}>
            {i > 0 && <span className={`team-link ${active ? 'flow' : ''}`} />}
            <span className="team-avatar"><Icon /></span>
            <span className="team-label">
              <strong>{name}</strong>
              <span>{modelOf(a) ? modelName(modelOf(a), models) : ' '}</span>
            </span>
          </div>
        )
      })}
    </div>
  )
}

function nowDoing(steps, hasText) {
  const running = steps.filter((s) => s.status === 'running')
  const agents = running.filter((s) => s.kind === 'agent')
  const leaf = [...running].reverse().find((s) => s.kind !== 'agent')
  const names = [...new Set(agents.map((a) => a.agent_name))]
  if (names.length > 1) return `${names.join(' and ')} are working`
  if (agents.length > 1) return `${names[0]} is working on ${agents.length} questions`
  if (agents.length === 1) return leaf && leaf.agent === agents[0].agent ? `${agents[0].agent_name} · ${leaf.title}` : `${agents[0].agent_name} is on it`
  if (leaf) return `${leaf.agent_name} · ${leaf.title}`
  if (hasText) return 'Coordinator · Writing the answer'
  return steps.length ? 'Coordinator · Deciding the next step' : 'Coordinator · Reading your question'
}

function Activity({ turn, live, models }) {
  const steps = turn.steps || []
  const now = useNow(live)
  const [chosen, setChosen] = useState(null)
  const open = chosen ?? live
  const tree = useMemo(() => {
    const kids = {}
    steps.forEach((s) => { if (s.parent) (kids[s.parent] ||= []).push(s) })
    return { top: steps.filter((s) => !s.parent), kids }
  }, [steps])

  if (!live && steps.length === 0) return null

  const specialists = [...new Set(steps.filter((s) => s.kind === 'agent').map((s) => s.agent_name))]
  const elapsed = live ? now - turn.startedAt : turn.ms
  const summary = live
    ? nowDoing(steps, Boolean(turn.text))
    : [
      turn.stopped ? 'Stopped' : turn.error ? 'Did not finish' : 'Worked',
      elapsed ? `for ${duration(elapsed)}` : '',
    ].filter(Boolean).join(' ')
      + (specialists.length ? ` · asked the ${specialists.join(' and the ').toLowerCase()}` : ' · answered directly')

  return (
    <section className={`activity ${live ? 'live' : ''} ${open ? 'open' : ''}`} aria-label="How the answer was worked out">
      <button type="button" className="activity-head" onClick={() => setChosen(!open)} aria-expanded={open}>
        <Orb size="sm" active={live} />
        <span className={`activity-now ${live ? 'shimmer-text' : ''}`} aria-live="polite">{summary}</span>
        {live && <span className="step-time">{duration(Math.max(elapsed, 0))}</span>}
        <ChevronRight className={`step-chevron ${open ? 'open' : ''}`} />
      </button>
      {open && (
        <div className="activity-body">
          <TeamStrip steps={steps} models={models} writing={live && Boolean(turn.text)} />
          {tree.top.length > 0 && (
            <ol className="steps">
              {tree.top.map((s) => <Step key={s.id} step={s} kids={tree.kids[s.id]} models={models} now={now} />)}
            </ol>
          )}
          {live && tree.top.length === 0 && <p className="step-note">Getting the team together…</p>}
        </div>
      )}
    </section>
  )
}

// --------------------------------------------------------------------------- charts

function AnswerChart({ chart }) {
  const { fmt } = useApp()
  const [active, setActive] = useState(null)
  const unit = chart.unit || 'number'
  const plain = (v) => Number(v).toLocaleString('en-US', { maximumFractionDigits: 1 }).replace(/,/g, ' ')
  const format = unit === 'currency' ? fmt.round : unit === 'percent' ? (v) => `${plain(v)}%` : plain
  const tick = unit === 'currency' ? fmt.compact : unit === 'percent' ? (v) => `${v}%` : undefined
  const series = chart.series.map((s, i) => ({ name: s.name, color: SERIES[i % SERIES.length], values: s.values }))

  let body
  if (chart.kind === 'donut') {
    let parts = chart.labels.map((name, i) => ({ key: name, name, value: Math.max(Number(chart.series[0].values[i]) || 0, 0) }))
      .sort((a, b) => b.value - a.value)
    if (parts.length > 8) {
      const rest = parts.slice(7).reduce((s, p) => s + p.value, 0)
      parts = [...parts.slice(0, 7), { key: 'other', name: 'Everything else', value: rest, other: true }]
    }
    parts = parts.map((p, i) => ({ ...p, color: p.other ? 'var(--series-other)' : SERIES[i] }))
    const total = parts.reduce((s, p) => s + p.value, 0)
    const shown = active !== null && parts[active] ? parts[active] : null
    body = (
      <div className="chart-donut">
        <Donut parts={parts} size={172} thickness={20} active={active} onActive={setActive} format={format}>
          <div className="t-xs t-faint t-clip">{shown ? shown.name : 'Total'}</div>
          <div className="donut-total">{format(shown ? shown.value : total)}</div>
          {shown && total > 0 && <div className="t-xs t-faint">{Math.round((shown.value / total) * 100)}%</div>}
        </Donut>
        <ul className="donut-legend">
          {parts.map((p, i) => (
            <li key={p.key} onPointerEnter={() => setActive(i)} onPointerLeave={() => setActive(null)} className={active === i ? 'active' : ''}>
              <i style={{ background: p.color }} />
              <span className="t-clip grow">{p.name}</span>
              <span className="num">{format(p.value)}</span>
              <span className="share">{total > 0 ? `${Math.round((p.value / total) * 100)}%` : ''}</span>
            </li>
          ))}
        </ul>
      </div>
    )
  } else if (chart.kind === 'line') {
    body = (
      <LineChart
        height={230}
        labels={chart.labels}
        series={series.map((s, i) => ({ ...s, area: series.length === 1 && i === 0 }))}
        format={format}
        tickFormat={tick}
        ariaLabel={chart.title}
      />
    )
  } else {
    body = (
      <ColumnChart
        height={230}
        groups={chart.labels.map((label, i) => ({ label, values: series.map((s) => Number(s.values[i]) || 0) }))}
        series={series}
        format={format}
        tickFormat={tick}
        ariaLabel={chart.title}
      />
    )
  }

  return (
    <figure className="answer-chart card">
      <figcaption className="row between wrap gap-2">
        <span className="t-strong">{chart.title}</span>
        {chart.kind !== 'donut' && series.length > 1 && (
          <span className="legend">
            {series.map((s) => <span key={s.name}><i className={chart.kind === 'line' ? 'line' : ''} style={{ background: s.color }} />{s.name}</span>)}
          </span>
        )}
      </figcaption>
      {body}
    </figure>
  )
}

// ------------------------------------------------------------------------- the turn

function CopyButton({ text }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    } catch { /* clipboard not available: nothing to do */ }
  }
  return (
    <button type="button" className="turn-action" onClick={copy} aria-label="Copy the answer">
      {copied ? <Check /> : <Copy />}{copied ? 'Copied' : 'Copy'}
    </button>
  )
}

/**
 * turn: { text, steps, charts, followups, ms, cost, usage, error, stopped, startedAt }
 * live: the answer is still being worked out.
 */
export default function AssistantTurn({ turn, live, models, isAdmin, isLast, onAsk, onRetry, canAsk }) {
  const usedModels = useMemo(() => {
    const ids = turn.usage ? Object.keys(turn.usage) : [...new Set((turn.steps || []).map((s) => s.model))]
    return ids.map((id) => modelName(id, models))
  }, [turn.usage, turn.steps, models])

  return (
    <article className={`turn ${live ? 'live' : ''}`}>
      <Activity turn={turn} live={live} models={models} />

      {turn.charts?.map((c, i) => <AnswerChart key={i} chart={c} />)}

      {turn.text && (
        <div className={`answer private ${live ? 'streaming' : ''}`}>
          <Markdown text={turn.text} />
        </div>
      )}

      {!live && turn.error && (
        <div className="notice bad" role="alert">
          <TriangleAlert />
          <span className="grow">{turn.error}</span>
          {onRetry && <button type="button" className="btn btn-sm btn-secondary" onClick={onRetry} disabled={!canAsk}><RotateCcw /> Try again</button>}
        </div>
      )}
      {!live && turn.stopped && (
        <p className="turn-stopped"><CircleStop /> You stopped this answer{turn.text ? ' part-way.' : ' before it was written.'}</p>
      )}

      {!live && turn.text && !turn.error && (
        <footer className="turn-foot">
          <CopyButton text={turn.text} />
          {turn.ms ? <span>{duration(turn.ms)}</span> : null}
          {usedModels.length > 0 && <span className="hide-sm">{usedModels.join(', ')}</span>}
          {isAdmin && turn.cost ? <span title="Estimated from the published prices per token">about ${turn.cost < 0.01 ? turn.cost.toFixed(3) : turn.cost.toFixed(2)}</span> : null}
        </footer>
      )}

      {!live && isLast && turn.followups?.length > 0 && (
        <div className="followups">
          {turn.followups.map((q) => (
            <button key={q} type="button" className="followup" onClick={() => onAsk(q)} disabled={!canAsk}>
              <ChevronRight />{q}
            </button>
          ))}
        </div>
      )}
    </article>
  )
}
