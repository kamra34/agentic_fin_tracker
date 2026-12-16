import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { getAdminActivity, getAdminLoginHistory, getAdminUsers } from '../lib/api'
import { dateTimeLabel, initials } from '../lib/format'
import { useQuery } from '../lib/useQuery'
import { useApp } from '../context/AppContext'
import { CardSkeleton, Empty, ErrorNote, PageHead, Segmented } from '../components/ui'

export default function Admin() {
  const { user } = useApp()
  const [view, setView] = useState('users')
  const [userId, setUserId] = useState('')
  const allowed = Boolean(user?.is_superuser)
  const filter = userId ? { user_id: userId } : {}
  const users = useQuery(allowed ? 'admin:users' : null, getAdminUsers)
  const logins = useQuery(allowed && view === 'logins' ? `admin:logins:${userId}` : null, () => getAdminLoginHistory({ ...filter, limit: 200 }))
  const activity = useQuery(allowed && view === 'activity' ? `admin:activity:${userId}` : null, () => getAdminActivity({ ...filter, limit: 300 }))

  if (!user) return <div className="page"><CardSkeleton height={260} /></div>
  if (!allowed) return <Navigate to="/dashboard" replace />
  const current = view === 'users' ? users : view === 'logins' ? logins : activity

  return (
    <div className="page">
      <PageHead title="Admin" sub="Accounts, sign-ins and API activity">
        <Segmented label="View" value={view} onChange={setView} options={[{ value: 'users', label: 'Users' }, { value: 'logins', label: 'Sign-ins' }, { value: 'activity', label: 'Activity' }]} />
        {view !== 'users' && (
          <select className="select input-sm" style={{ width: 200 }} value={userId} onChange={(e) => setUserId(e.target.value)} aria-label="Filter by user">
            <option value="">Everyone</option>
            {(users.data || []).map((u) => <option key={u.id} value={u.id}>{u.full_name || u.email}</option>)}
          </select>
        )}
      </PageHead>

      {current.loading && <CardSkeleton height={300} />}
      <ErrorNote error={current.error} onRetry={current.reload} />

      {current.data && (
        <div className="card">
          {current.data.length === 0 && <Empty title="Nothing here yet" />}
          {current.data.length > 0 && (
            <div className="table-wrap">
              {view === 'users' && (
                <table className="table">
                  <thead><tr><th>User</th><th>Role</th><th>Joined</th><th>Last sign-in</th><th className="num">Sign-ins</th><th className="num">Requests</th></tr></thead>
                  <tbody>
                    {current.data.map((u) => (
                      <tr key={u.id}>
                        <td>
                          <span className="row gap-3">
                            <span className="avatar">{initials(u.full_name || u.email)}</span>
                            <span><span className="t-strong" style={{ display: 'block' }}>{u.full_name || '–'}</span><span className="t-xs t-faint">{u.email}</span></span>
                          </span>
                        </td>
                        <td>
                          <span className={`badge ${u.is_superuser ? 'badge-accent' : ''}`}>{u.is_superuser ? 'Admin' : 'Member'}</span>
                          {!u.is_active && <span className="badge badge-warn" style={{ marginLeft: 6 }}>Disabled</span>}
                        </td>
                        <td>{dateTimeLabel(u.created_at)}</td>
                        <td>{dateTimeLabel(u.last_login)}</td>
                        <td className="num">{u.login_count}</td>
                        <td className="num">{u.activity_count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {view === 'logins' && (
                <table className="table">
                  <thead><tr><th>When</th><th>User</th><th>Result</th><th>Device</th><th>IP address</th></tr></thead>
                  <tbody>
                    {current.data.map((l) => (
                      <tr key={l.id}>
                        <td style={{ whiteSpace: 'nowrap' }}>{dateTimeLabel(l.created_at)}</td>
                        <td><span className="t-strong">{l.user_name || '–'}</span> <span className="t-xs t-faint">{l.email}</span></td>
                        <td><span className={`badge ${l.success ? 'badge-good' : 'badge-bad'}`}>{l.success ? 'Signed in' : 'Failed'}</span></td>
                        <td title={l.user_agent}>{l.device || '–'}</td>
                        <td className="t-num">{l.ip_address || '–'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {view === 'activity' && (
                <table className="table">
                  <thead><tr><th>When</th><th>User</th><th>Request</th><th className="num">Status</th><th>IP address</th></tr></thead>
                  <tbody>
                    {current.data.map((a) => (
                      <tr key={a.id}>
                        <td style={{ whiteSpace: 'nowrap' }}>{dateTimeLabel(a.created_at)}</td>
                        <td>{a.user_name || a.email || '–'}</td>
                        <td><span className="kbd">{a.method}</span> <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12.5 }}>{a.path}</span></td>
                        <td className="num"><span className={`badge ${a.status_code >= 400 ? 'badge-bad' : 'badge-good'}`}>{a.status_code}</span></td>
                        <td className="t-num">{a.ip_address || '–'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
