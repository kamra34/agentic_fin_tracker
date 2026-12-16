import { useCallback, useEffect, useRef, useState } from 'react'

// A small stale-while-revalidate cache. A page shows what it had last time at once and
// refreshes in the background, so moving between pages never starts from a blank screen.

const cache = new Map() // key -> { data, at }
const inflight = new Map() // key -> Promise
const subscribers = new Map() // key -> Set<fn>

function notify(key) {
  subscribers.get(key)?.forEach((fn) => fn())
}

function load(key, fetcher) {
  if (!inflight.has(key)) {
    const p = fetcher()
      .then((data) => {
        cache.set(key, { data, at: Date.now() })
        return data
      })
      .finally(() => {
        inflight.delete(key)
        notify(key)
      })
    inflight.set(key, p)
  }
  return inflight.get(key)
}

/** Drop cached entries whose key starts with any of the prefixes, and refetch the mounted ones. */
export function invalidate(...prefixes) {
  for (const key of [...cache.keys(), ...subscribers.keys()]) {
    if (prefixes.length === 0 || prefixes.some((p) => key.startsWith(p))) {
      const entry = cache.get(key)
      if (entry) entry.at = 0
      notify(`!${key}`)
    }
  }
}

export function clearCache() {
  cache.clear()
}

export function useQuery(key, fetcher, { staleMs = 20_000, enabled = true } = {}) {
  const fetcherRef = useRef(fetcher)
  fetcherRef.current = fetcher
  const [, bump] = useState(0)
  const [error, setError] = useState(null)

  const run = useCallback(
    (force) => {
      if (!key || !enabled) return Promise.resolve()
      const entry = cache.get(key)
      if (!force && entry && Date.now() - entry.at < staleMs) return Promise.resolve(entry.data)
      return load(key, () => fetcherRef.current())
        .then((d) => { setError(null); return d })
        .catch((e) => { setError(e) })
    },
    [key, enabled, staleMs],
  )

  useEffect(() => {
    if (!key || !enabled) return undefined
    const rerender = () => bump((n) => n + 1)
    const refetch = () => { run(true) }
    for (const [k, fn] of [[key, rerender], [`!${key}`, refetch]]) {
      if (!subscribers.has(k)) subscribers.set(k, new Set())
      subscribers.get(k).add(fn)
    }
    setError(null)
    run(false)
    rerender()
    return () => {
      subscribers.get(key)?.delete(rerender)
      subscribers.get(`!${key}`)?.delete(refetch)
    }
  }, [key, enabled, run])

  const entry = key ? cache.get(key) : undefined
  const fetching = key ? inflight.has(key) : false

  const mutate = useCallback(
    (updater) => {
      const current = cache.get(key)
      if (!current) return
      const next = typeof updater === 'function' ? updater(current.data) : updater
      cache.set(key, { data: next, at: current.at })
      notify(key)
    },
    [key],
  )

  return {
    data: entry?.data,
    error: entry ? null : error,
    loading: !entry && (fetching || (enabled && !error)),
    refreshing: Boolean(entry) && fetching,
    reload: () => run(true),
    mutate,
  }
}
