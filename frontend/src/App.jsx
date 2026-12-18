import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useParams } from 'react-router-dom'
import { auth } from './lib/api'
import { AppProvider } from './context/AppContext'
import Shell from './components/Shell'

const Landing = lazy(() => import('./pages/Landing'))
const Login = lazy(() => import('./pages/Login'))
const Register = lazy(() => import('./pages/Register'))
const Home = lazy(() => import('./pages/Home'))
const Month = lazy(() => import('./pages/Month'))
const Insights = lazy(() => import('./pages/Insights'))
const Wealth = lazy(() => import('./pages/Wealth'))
const Assistant = lazy(() => import('./pages/Assistant'))
const Control = lazy(() => import('./pages/Control'))
const Settings = lazy(() => import('./pages/Settings'))
const Admin = lazy(() => import('./pages/Admin'))

function Protected() {
  if (!auth.signedIn) return <Navigate to="/login" replace />
  return (
    <AppProvider>
      <Shell />
    </AppProvider>
  )
}

function PublicOnly({ children }) {
  if (auth.signedIn) return <Navigate to="/dashboard" replace />
  return <AppProvider signedIn={false}>{children}</AppProvider>
}

// Old /setup/<section> and /management/<section> links keep working.
const SECTIONS = ['recurring', 'income', 'accounts', 'categories', 'savings']
const controlPath = (section) => `/control/${SECTIONS.includes(section) ? section : 'recurring'}`
function LegacySetup() {
  return <Navigate to={controlPath(useParams().tab)} replace />
}
function LegacyManagement() {
  return <Navigate to={controlPath(useParams()['*']?.split('/')[0])} replace />
}

export default function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={null}>
        <Routes>
          <Route path="/" element={<PublicOnly><Landing /></PublicOnly>} />
          <Route path="/login" element={<PublicOnly><Login /></PublicOnly>} />
          <Route path="/register" element={<PublicOnly><Register /></PublicOnly>} />

          <Route element={<Protected />}>
            <Route path="/dashboard" element={<Home />} />
            <Route path="/monthly" element={<Month />} />
            <Route path="/insights" element={<Insights />} />
            <Route path="/savings" element={<Wealth />} />
            <Route path="/assistant" element={<Assistant />} />
            <Route path="/assistant/:id" element={<Assistant />} />
            <Route path="/control" element={<Navigate to="/control/recurring" replace />} />
            <Route path="/control/:tab" element={<Control />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/admin" element={<Admin />} />

            <Route path="/expense-analysis" element={<Navigate to="/insights" replace />} />
            <Route path="/control-center" element={<Navigate to="/control/recurring" replace />} />
            <Route path="/setup" element={<Navigate to="/control/recurring" replace />} />
            <Route path="/setup/:tab" element={<LegacySetup />} />
            <Route path="/management/*" element={<LegacyManagement />} />
            <Route path="/profile" element={<Navigate to="/settings" replace />} />
          </Route>

          <Route path="*" element={<Navigate to={auth.signedIn ? '/dashboard' : '/'} replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  )
}
