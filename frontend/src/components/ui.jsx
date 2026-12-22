import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowDownRight, ArrowUpRight, ChevronLeft, ChevronRight, Minus, MoreHorizontal, X } from 'lucide-react'
import { MONTHS, MONTHS_SHORT } from '../lib/format'

/** Dialog on desktop, bottom sheet on phones. Closes on Escape and on backdrop click. */
export function Modal({ title, subtitle, onClose, children, footer, wide, onSubmit }) {
  const ref = useRef(null)

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose?.() } }
    document.addEventListener('keydown', onKey, true)
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey, true)
      document.body.style.overflow = previous
    }
  }, [onClose])

  useEffect(() => {
    const el = ref.current
    if (!el || el.contains(document.activeElement)) return
    const target = el.querySelector('[autofocus], input:not([type=hidden]), select, textarea, button.btn-primary')
    target?.focus({ preventScroll: true })
  }, [])

  const Body = onSubmit ? 'form' : 'div'
  return createPortal(
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.() }}>
      <Body
        ref={ref}
        className={`dialog ${wide ? 'wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onSubmit={onSubmit ? (e) => { e.preventDefault(); onSubmit(e) } : undefined}
      >
        {title && (
          <div className="dialog-head">
            <div>
              <h2 className="dialog-title">{title}</h2>
              {subtitle && <p className="t-sm t-faint mt-1">{subtitle}</p>}
            </div>
            <button type="button" className="btn-icon" onClick={onClose} aria-label="Close"><X /></button>
          </div>
        )}
        <div className="dialog-body">{children}</div>
        {footer && <div className="dialog-foot">{footer}</div>}
      </Body>
    </div>,
    document.body,
  )
}

export function Field({ label, hint, children, className = '' }) {
  return (
    <label className={`field ${className}`}>
      {label && <span className="field-label">{label}</span>}
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  )
}

export function Segmented({ value, onChange, options, label }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => {
        const opt = typeof o === 'string' ? { value: o, label: o } : o
        return (
          <button key={opt.value} type="button" aria-pressed={value === opt.value} onClick={() => onChange(opt.value)}>
            {opt.icon}{opt.label}
          </button>
        )
      })}
    </div>
  )
}

export function Switch({ checked, onChange, label }) {
  return (
    <button
      type="button"
      className="switch"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
    />
  )
}

/** A money figure. Everything wrapped in this blurs in privacy mode. */
export function Amt({ children, className = '', as: Tag = 'span', ...rest }) {
  return <Tag className={`amt ${className}`} {...rest}>{children}</Tag>
}

/** A number that runs up to its value when it first shows, and from the old value when it changes. */
export function useCountUp(value, ms = 900) {
  const [shown, setShown] = useState(value)
  const from = useRef(0)
  useEffect(() => {
    if (!Number.isFinite(value) || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { setShown(value); from.current = value; return undefined }
    const start = from.current
    const t0 = performance.now()
    let id = requestAnimationFrame(function step(now) {
      const k = Math.min(1, (now - t0) / ms)
      const eased = 1 - (1 - k) ** 3
      setShown(start + (value - start) * eased)
      if (k < 1) id = requestAnimationFrame(step)
      else from.current = value
    })
    return () => { cancelAnimationFrame(id); from.current = value }
  }, [value, ms])
  return shown
}

/**
 * Change indicator. `goodWhen` says which direction is good news: spending going down is
 * good, income going up is good. Direction is always shown by the arrow and sign as well
 * as the colour.
 */
export function Delta({ value, goodWhen = 'up', suffix = '%', digits = 0, label }) {
  if (value === null || value === undefined || !Number.isFinite(value)) return null
  const flat = Math.abs(value) < 0.5 * 10 ** -digits
  const up = value > 0
  const tone = flat ? 'flat' : (up ? goodWhen === 'up' : goodWhen === 'down') ? 'good' : 'bad'
  const Icon = flat ? Minus : up ? ArrowUpRight : ArrowDownRight
  return (
    <span className={`delta ${tone}`}>
      <Icon />
      {Math.abs(value).toFixed(digits)}{suffix}
      {label && <span className="t-faint" style={{ fontWeight: 450, marginLeft: 4 }}>{label}</span>}
    </span>
  )
}

export function Skeleton({ height = 16, width = '100%', radius, style }) {
  return <div className="skeleton" style={{ height, width, borderRadius: radius, ...style }} />
}

export function CardSkeleton({ height = 180 }) {
  return (
    <div className="card card-pad">
      <Skeleton width={120} height={12} />
      <Skeleton width="55%" height={28} style={{ marginTop: 14 }} />
      <Skeleton height={Math.max(height - 80, 20)} style={{ marginTop: 18 }} />
    </div>
  )
}

export function Empty({ icon, title, children, action }) {
  return (
    <div className="empty">
      {icon && <div className="icon-tile">{icon}</div>}
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  )
}

export function ErrorNote({ error, onRetry }) {
  if (!error) return null
  return (
    <div className="notice bad" role="alert">
      <span className="grow">{error.message || 'Could not load this.'}</span>
      {onRetry && <button className="btn btn-sm btn-secondary" onClick={onRetry}>Retry</button>}
    </div>
  )
}

/** Kebab menu. Items: { label, icon, onClick, danger } or 'sep'. */
export function Menu({ items, label = 'More actions', icon }) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState(null)
  const btn = useRef(null)
  const menu = useRef(null)

  useLayoutEffect(() => {
    if (!open || !btn.current) return
    const r = btn.current.getBoundingClientRect()
    const w = menu.current?.offsetWidth || 200
    const h = menu.current?.offsetHeight || 160
    const left = Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8))
    const top = r.bottom + h + 8 > window.innerHeight ? Math.max(8, r.top - h - 4) : r.bottom + 4
    setPos({ left, top })
  }, [open])

  useEffect(() => {
    if (!open) return undefined
    const close = (e) => {
      if (menu.current?.contains(e.target) || btn.current?.contains(e.target)) return
      setOpen(false)
    }
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', onKey)
    window.addEventListener('scroll', close, true)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', close, true)
    }
  }, [open])

  return (
    <>
      <button
        ref={btn}
        type="button"
        className="btn-icon sm"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) => { e.stopPropagation(); setOpen((o) => !o) }}
      >
        {icon || <MoreHorizontal />}
      </button>
      {open && createPortal(
        <div
          ref={menu}
          className="menu"
          role="menu"
          style={{ position: 'fixed', left: pos?.left ?? -9999, top: pos?.top ?? -9999 }}
          onClick={(e) => e.stopPropagation()}
        >
          {items.filter(Boolean).map((item, i) => (item === 'sep'
            ? <div key={i} className="menu-sep" />
            : (
              <button
                key={i}
                type="button"
                role="menuitem"
                className={`menu-item ${item.danger ? 'danger' : ''}`}
                onClick={() => { setOpen(false); item.onClick() }}
              >
                {item.icon}{item.label}
              </button>
            )))}
        </div>,
        document.body,
      )}
    </>
  )
}

/** ‹ December 2026 › with a month grid on click. */
export function MonthStepper({ year, month, onChange, maxYear, maxMonth, hasData }) {
  const [open, setOpen] = useState(false)
  const [viewYear, setViewYear] = useState(year)
  const ref = useRef(null)
  const atMax = maxYear !== undefined && (year > maxYear || (year === maxYear && month >= maxMonth))

  useEffect(() => { if (open) setViewYear(year) }, [open, year])
  useEffect(() => {
    if (!open) return undefined
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false) }
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', onKey) }
  }, [open])

  const step = (delta) => {
    const index = year * 12 + (month - 1) + delta
    onChange(Math.floor(index / 12), (index % 12) + 1)
  }
  const beyond = (y, m) => maxYear !== undefined && (y > maxYear || (y === maxYear && m > maxMonth))

  return (
    <div className="month-stepper" ref={ref}>
      <button type="button" className="btn-icon" onClick={() => step(-1)} aria-label="Previous month"><ChevronLeft /></button>
      <button type="button" className="month-stepper-label" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        {MONTHS[month - 1]} <span className="t-faint">{year}</span>
      </button>
      <button type="button" className="btn-icon" onClick={() => step(1)} disabled={atMax} aria-label="Next month"><ChevronRight /></button>
      {open && (
        <div className="month-grid menu">
          <div className="row between" style={{ padding: '4px 4px 8px' }}>
            <button type="button" className="btn-icon sm" onClick={() => setViewYear((y) => y - 1)} aria-label="Previous year"><ChevronLeft /></button>
            <strong>{viewYear}</strong>
            <button
              type="button"
              className="btn-icon sm"
              onClick={() => setViewYear((y) => y + 1)}
              disabled={maxYear !== undefined && viewYear >= maxYear}
              aria-label="Next year"
            >
              <ChevronRight />
            </button>
          </div>
          <div className="month-grid-cells">
            {MONTHS_SHORT.map((name, i) => {
              const m = i + 1
              const selected = viewYear === year && m === month
              return (
                <button
                  key={name}
                  type="button"
                  disabled={beyond(viewYear, m)}
                  className={`${selected ? 'selected' : ''} ${hasData?.(viewYear, m) ? 'has-data' : ''}`}
                  onClick={() => { onChange(viewYear, m); setOpen(false) }}
                >
                  {name}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

export function PageHead({ title, sub, children }) {
  return (
    <div className="page-head">
      <div>
        <h1 className="page-title">{title}</h1>
        {sub && <p className="page-sub">{sub}</p>}
      </div>
      {children && <div className="row gap-2 wrap">{children}</div>}
    </div>
  )
}

/** Scrolls to and flashes the element whose id matches the URL hash. */
export function useHashScroll(ready = true) {
  useEffect(() => {
    if (!ready || !window.location.hash) return
    const el = document.getElementById(window.location.hash.slice(1))
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [ready])
}

/** True while the CSS media query matches. */
export function useMedia(query) {
  const [match, setMatch] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const on = () => setMatch(mq.matches)
    on()
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [query])
  return match
}
