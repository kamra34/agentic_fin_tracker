// API client. Every call goes through request(), which attaches the access token and,
// when the server answers 401, trades the refresh token for a new pair once and retries.

// VITE_API_URL is what production sets; VITE_API_BASE_URL is the name .env.example used.
export const API_BASE_URL =
  import.meta.env.VITE_API_URL || import.meta.env.VITE_API_BASE_URL || 'http://localhost:8001'

const ACCESS_KEY = 'token'
const REFRESH_KEY = 'refresh_token'

export const auth = {
  get access() { return localStorage.getItem(ACCESS_KEY) },
  get refresh() { return localStorage.getItem(REFRESH_KEY) },
  get signedIn() { return Boolean(localStorage.getItem(ACCESS_KEY) || localStorage.getItem(REFRESH_KEY)) },
  store(tokens) {
    if (tokens.access_token) localStorage.setItem(ACCESS_KEY, tokens.access_token)
    if (tokens.refresh_token) localStorage.setItem(REFRESH_KEY, tokens.refresh_token)
  },
  clear() {
    localStorage.removeItem(ACCESS_KEY)
    localStorage.removeItem(REFRESH_KEY)
    localStorage.removeItem('userCurrency')
  },
}

export class ApiError extends Error {
  constructor(message, status) {
    super(message)
    this.status = status
  }
}

function describe(detail) {
  if (!detail) return 'Something went wrong'
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail)) {
    return detail.map((d) => (d.loc ? `${d.loc.slice(1).join('.')}: ${d.msg}` : d.msg)).join('; ')
  }
  return 'Something went wrong'
}

let refreshing = null

// One shared refresh for all the requests that hit 401 at the same moment.
function refreshTokens() {
  if (!auth.refresh) return Promise.resolve(false)
  if (!refreshing) {
    refreshing = fetch(`${API_BASE_URL}/api/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: auth.refresh }),
    })
      .then(async (res) => {
        if (!res.ok) return false
        auth.store(await res.json())
        return true
      })
      .catch(() => false)
      .finally(() => { refreshing = null })
  }
  return refreshing
}

export function signOut() {
  auth.clear()
  window.location.assign('/login')
}

async function rawFetch(path, { method = 'GET', body, headers, signal } = {}) {
  return fetch(`${API_BASE_URL}${path}`, {
    method,
    signal,
    headers: {
      ...(body !== undefined && { 'Content-Type': 'application/json' }),
      ...(auth.access && { Authorization: `Bearer ${auth.access}` }),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
}

export async function authedFetch(path, options) {
  let res = await rawFetch(path, options)
  if (res.status === 401) {
    if (await refreshTokens()) {
      res = await rawFetch(path, options)
    }
    if (res.status === 401) {
      signOut()
      throw new ApiError('Your session has ended. Please sign in again.', 401)
    }
  }
  return res
}

async function request(path, options) {
  const res = await authedFetch(path, options)
  if (!res.ok) {
    const payload = await res.json().catch(() => null)
    throw new ApiError(describe(payload?.detail), res.status)
  }
  if (res.status === 204) return null
  return res.json()
}

const get = (path) => request(path)
const post = (path, body) => request(path, { method: 'POST', body: body ?? {} })
const put = (path, body) => request(path, { method: 'PUT', body })
const del = (path) => request(path, { method: 'DELETE' })

function qs(params) {
  const q = new URLSearchParams()
  Object.entries(params || {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') q.set(k, v)
  })
  const s = q.toString()
  return s ? `?${s}` : ''
}

// ---- auth

export async function login(email, password) {
  const res = await fetch(`${API_BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ username: email, password }),
  })
  if (!res.ok) {
    const payload = await res.json().catch(() => null)
    throw new ApiError(describe(payload?.detail), res.status)
  }
  const tokens = await res.json()
  auth.store(tokens)
  return tokens
}

export async function register(email, password, fullName, currency) {
  const res = await fetch(`${API_BASE_URL}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, full_name: fullName, ...(currency && { currency }) }),
  })
  if (!res.ok) {
    const payload = await res.json().catch(() => null)
    throw new ApiError(describe(payload?.detail), res.status)
  }
  return res.json()
}

export const getCurrentUser = () => get('/api/auth/me')
export const updateProfile = (data) => put('/api/auth/profile', data)

// ---- home / insights

export const getOverview = () => get('/api/dashboard/overview')
export const getDailySpend = (days = 365) => get(`/api/dashboard/daily-spend${qs({ days })}`)
export const getExpenseAnalyticsDetail = () => get('/api/dashboard/expense-analytics-detail')

// ---- month

export const getMonthlyInitialData = () => get('/api/expenses/monthly/initial-data')
export const getMonthlyAllData = (year, month) => get(`/api/expenses/monthly/all-data${qs({ year, month })}`)
export const createExpense = (data) => post('/api/expenses/', data)
export const updateExpense = (id, data) => put(`/api/expenses/${id}`, data)
export const deleteExpense = (id) => del(`/api/expenses/${id}`)
export const generateExpensesFromTemplates = (year, month) => post(`/api/expenses/generate/${year}/${month}`)
export const generateMonthlyIncomes = (month) => post(`/api/incomes/generate/${month}`)
export const createMonthlyIncome = (data) => post('/api/incomes/monthly', data)
export const updateMonthlyIncome = (id, data) => put(`/api/incomes/monthly/${id}`, data)
export const deleteMonthlyIncome = (id) => del(`/api/incomes/monthly/${id}`)

// ---- setup

export const getCategories = (includeInactive = false) =>
  get(`/api/categories/${qs({ include_inactive: includeInactive || undefined })}`)
export const getCategoriesWithStats = () => get('/api/categories/with-stats')
export const createCategory = (data) => post('/api/categories/', data)
export const updateCategory = (id, data) => put(`/api/categories/${id}`, data)
export const deleteCategory = (id) => del(`/api/categories/${id}`)
export const mergeCategories = (sourceId, targetId) =>
  post(`/api/categories/merge${qs({ source_id: sourceId, target_id: targetId })}`)
export const createSubcategory = (data) => post('/api/categories/subcategories', data)
export const updateSubcategory = (id, data) => put(`/api/categories/subcategories/${id}`, data)
export const deleteSubcategory = (id) => del(`/api/categories/subcategories/${id}`)

export const getAccounts = () => get('/api/accounts/')
export const getAccountsWithStats = () => get('/api/accounts/with-stats')
export const createAccount = (data) => post('/api/accounts/', data)
export const updateAccount = (id, data) => put(`/api/accounts/${id}`, data)
export const deleteAccount = (id) => del(`/api/accounts/${id}`)

export const getIncomeTemplates = () => get('/api/incomes/templates')
export const createIncomeTemplate = (data) => post('/api/incomes/templates', data)
export const updateIncomeTemplate = (id, data) => put(`/api/incomes/templates/${id}`, data)
export const deleteIncomeTemplate = (id) => del(`/api/incomes/templates/${id}`)

export const getExpenseTemplates = () => get('/api/expenses/templates')
export const createExpenseTemplate = (data) => post('/api/expenses/templates', data)
export const updateExpenseTemplate = (id, data) => put(`/api/expenses/templates/${id}`, data)
export const deleteExpenseTemplate = (id) => del(`/api/expenses/templates/${id}`)

// ---- wealth

export const getSavingsAccounts = () => get('/api/savings/accounts')
// Which accounts Home shows by themselves: up to three investments and one savings account.
export const setHomePortfolios = (data) => put('/api/savings/home', data)
export const getSavingsHistory = (months = 24) => get(`/api/savings/history${qs({ months })}`)
export const getSavingsTransactions = (accountId) => get(`/api/savings/accounts/${accountId}/transactions`)
export const createSavingsAccount = (data) => post('/api/savings/accounts', data)
export const updateSavingsAccount = (id, data) => put(`/api/savings/accounts/${id}`, data)
export const deleteSavingsAccount = (id) => del(`/api/savings/accounts/${id}`)
export const createSavingsTransaction = (data) => post('/api/savings/transactions', data)
export const updateSavingsTransaction = (id, data) => put(`/api/savings/transactions/${id}`, data)
export const deleteSavingsTransaction = (id) => del(`/api/savings/transactions/${id}`)

// ---- admin

export const getAdminUsers = () => get('/api/admin/users')
export const getAdminLoginHistory = (params) =>
  get(`/api/admin/login-history${qs({ user_id: params?.userId, limit: params?.limit })}`)
export const getAdminActivity = (params) =>
  get(`/api/admin/activity${qs({ user_id: params?.userId, limit: params?.limit })}`)

// ---- assistant

export const getConversations = () => get('/api/chat/conversations')
export const getConversation = (id) => get(`/api/chat/conversations/${id}`)
export const renameConversation = (id, title) => request(`/api/chat/conversations/${id}`, { method: 'PATCH', body: { title } })
export const deleteConversation = (id) => del(`/api/chat/conversations/${id}`)
export const getAssistantSettings = () => get('/api/chat/settings')
export const saveAssistantSettings = (data) => put('/api/chat/settings', data)
export const testAssistantConnection = () => post('/api/chat/settings/test')

/**
 * Ask the assistant and receive its progress as events (server-sent events over fetch, because
 * EventSource cannot send the Authorization header). Aborting the signal closes the connection,
 * which also stops the work on the server.
 */
export async function streamChatMessage(message, conversationId, onEvent, signal) {
  const res = await authedFetch('/api/chat/stream', {
    method: 'POST',
    body: { message, conversation_id: conversationId ?? null },
    signal,
  })
  if (!res.ok) {
    const payload = await res.json().catch(() => null)
    throw new ApiError(describe(payload?.detail), res.status)
  }
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      // A network chunk can end mid-line, so only complete lines are parsed.
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop()
      for (const line of lines) {
        if (!line.startsWith('data: ')) continue
        const data = line.slice(6).trim()
        if (!data) continue
        let event
        try {
          event = JSON.parse(data)
        } catch {
          continue // a malformed event should not end the whole stream
        }
        onEvent(event)
      }
    }
  } finally {
    reader.releaseLock()
  }
}
