import { useEffect, useState } from 'react'
import { Check, Globe, Plug, PlugZap, RotateCcw, TriangleAlert, X } from 'lucide-react'
import { getAssistantSettings, saveAssistantSettings, testAssistantConnection } from '../lib/api'
import { useQuery } from '../lib/useQuery'
import { useApp } from '../context/AppContext'
import { AGENTS, modelName } from './AssistantTurn'
import { CardSkeleton, ErrorNote, Switch } from './ui'

const price = (m) => `$${m.input < 1 ? m.input.toFixed(2) : m.input} in / $${m.output < 1 ? m.output.toFixed(2) : m.output} out per million tokens`

/**
 * Settings → Assistant: who is on the assistant's team and which Claude model each one runs on.
 * Everyone can see it; only an admin can change it, and a change applies to every user.
 */
export default function AssistantSettings() {
  const { toast, toastError } = useApp()
  const { data, error, loading, reload, mutate } = useQuery('assistant-settings', getAssistantSettings, { staleMs: 0 })
  const [form, setForm] = useState(null)   // { roles: { key: { model, effort } }, web_search }
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [test, setTest] = useState(null)   // { ok, message, models: [{ model, ok, message }] }

  useEffect(() => {
    if (!data) return
    setForm({
      roles: Object.fromEntries(data.roles.map((r) => [r.key, { model: r.model, effort: r.effort }])),
      web_search: data.web_search,
    })
  }, [data])

  if (loading || !form) return error ? <ErrorNote error={error} onRetry={reload} /> : <CardSkeleton height={320} />

  const canEdit = data.can_edit
  const dirty = data.web_search !== form.web_search
    || data.roles.some((r) => form.roles[r.key].model !== r.model || form.roles[r.key].effort !== r.effort)
  const isDefault = data.roles.every((r) => form.roles[r.key].model === r.default_model && form.roles[r.key].effort === r.default_effort)
  const setRole = (key, patch) => setForm((f) => ({ ...f, roles: { ...f.roles, [key]: { ...f.roles[key], ...patch } } }))

  const save = async () => {
    if (!dirty || saving) return
    setSaving(true)
    try {
      mutate(await saveAssistantSettings(form))
      setTest(null)
      toast('Assistant settings saved. They apply from the next question.')
    } catch (err) {
      toastError(err, 'Could not save the assistant settings')
    } finally {
      setSaving(false)
    }
  }

  const runTest = async () => {
    setTesting(true)
    setTest(null)
    try {
      setTest(await testAssistantConnection())
    } catch (err) {
      toastError(err, 'Could not run the test')
    } finally {
      setTesting(false)
    }
  }

  return (
    <form className="card settings-card" aria-label="Assistant" onSubmit={(e) => { e.preventDefault(); save() }}>
      <div className="settings-head">
        <h2 className="card-title">Assistant</h2>
        <p className="card-sub">
          The assistant is a small team. Each member runs on a Claude model, and you can choose which one and how hard it thinks.
          {canEdit ? ' A change applies to everyone who uses this app.' : ' Only an administrator can change these.'}
        </p>
      </div>

      <div className="settings-body">
        <div className={`notice ${data.connected ? '' : 'warn'}`}>
          {data.connected ? <PlugZap /> : <Plug />}
          <div className="grow">
            <div className="t-strong">{data.connected ? 'Connected to Claude' : 'Not connected to Claude yet'}</div>
            <div className="t-sm t-faint">
              {data.connected
                ? 'The server has an API key. Use the test to check that it works with the models chosen below.'
                : 'Add a variable named ANTHROPIC_API_KEY, holding your Claude API key, to the server (in Railway: the service, then Variables). The app restarts by itself and this turns green.'}
            </div>
            {test && (
              <ul className="test-results">
                {test.models.length === 0 && <li className="bad"><X />{test.message}</li>}
                {test.models.map((m) => (
                  <li key={m.model} className={m.ok ? 'good' : 'bad'}>
                    {m.ok ? <Check /> : <X />}<strong>{modelName(m.model, data.models)}</strong><span>{m.message}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {canEdit && data.connected && (
            <button type="button" className="btn btn-sm btn-secondary" onClick={runTest} disabled={testing || dirty} title={dirty ? 'Save your changes first' : undefined}>
              {testing ? 'Testing…' : 'Test connection'}
            </button>
          )}
        </div>

        <div className="role-list">
          {data.roles.map((r) => {
            const choice = form.roles[r.key]
            const { Icon } = AGENTS[r.key] || AGENTS.coordinator
            const model = data.models.find((m) => m.id === choice.model)
            const effort = data.efforts.find((e) => e.id === choice.effort)
            const recommended = choice.model === r.default_model && choice.effort === r.default_effort
            const off = r.key === 'researcher' && !form.web_search
            return (
              <div key={r.key} className={`role tone-${r.key} ${off ? 'off' : ''}`}>
                <span className="team-avatar"><Icon /></span>
                <div className="role-text">
                  <div className="t-strong role-name">{r.name}{recommended && <span className="badge badge-accent">Recommended setup</span>}</div>
                  <div className="t-sm t-faint">{r.job}</div>
                </div>
                <label className="role-pick">
                  <span className="t-xs t-faint">Model</span>
                  <select className="select input-sm" value={choice.model} disabled={!canEdit} onChange={(e) => setRole(r.key, { model: e.target.value })}>
                    {data.models.map((m) => <option key={m.id} value={m.id}>{modelName(m.id, data.models)}{m.id === r.default_model ? ' (recommended)' : ''}</option>)}
                  </select>
                </label>
                <label className="role-pick">
                  <span className="t-xs t-faint">Effort</span>
                  <select className="select input-sm" value={choice.effort} disabled={!canEdit} onChange={(e) => setRole(r.key, { effort: e.target.value })}>
                    {data.efforts.map((e) => <option key={e.id} value={e.id}>{e.name}{e.id === r.default_effort ? ' (recommended)' : ''}</option>)}
                  </select>
                </label>
                <p className="role-note t-xs t-faint">
                  {model ? `${model.note} ${price(model)}.` : ''} {effort ? `Effort: ${effort.note.toLowerCase()}` : ''}
                </p>
              </div>
            )
          })}
        </div>

        <div className="row between gap-3">
          <div>
            <div className="t-strong row gap-2"><Globe size={15} /> Web research</div>
            <div className="t-sm t-faint">
              Lets the market researcher search the web for current prices and rates. Only the search words leave the app, never your figures.
              Web search must also be switched on for your Claude API account.
            </div>
          </div>
          <Switch checked={form.web_search} onChange={(v) => canEdit && setForm((f) => ({ ...f, web_search: v }))} label="Web research" />
        </div>

        <p className="t-xs t-faint row gap-2" style={{ alignItems: 'flex-start' }}>
          <TriangleAlert size={14} style={{ flex: 'none', marginTop: 1 }} />
          <span>
            Bigger models and higher effort give better answers on hard questions, and are slower and cost more per question.
            The cost is charged to the Claude API key on the server.
          </span>
        </p>

        {canEdit && (
          <div className="row gap-2" style={{ justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={isDefault}
              onClick={() => setForm((f) => ({ ...f, roles: Object.fromEntries(data.roles.map((r) => [r.key, { model: r.default_model, effort: r.default_effort }])) }))}
            >
              <RotateCcw /> Use recommended
            </button>
            <button type="submit" className="btn btn-primary" disabled={!dirty || saving}>{saving ? 'Saving…' : 'Save'}</button>
          </div>
        )}
      </div>
    </form>
  )
}
