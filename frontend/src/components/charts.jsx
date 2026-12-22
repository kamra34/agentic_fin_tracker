import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'

// Hand-drawn SVG charts sized to their container. Shared rules: one y-axis per chart,
// hairline grid, 2px lines, bars capped at 24px with a rounded data end, a 2px surface
// gap between touching marks, and a hover/focus readout on every mark.

export function useSize(ref) {
  const [size, setSize] = useState({ width: 0, height: 0 })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return undefined
    const measure = () => setSize({ width: el.clientWidth, height: el.clientHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref])
  return size
}

/** Round axis maximum and evenly spaced ticks from zero (or a negative minimum). */
export function niceScale(min, max, count = 4) {
  if (!Number.isFinite(max) || max <= 0) max = 1
  if (!Number.isFinite(min) || min > 0) min = 0
  const span = max - min
  const rough = span / count
  const pow = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= rough) || 10 * pow
  const lo = Math.floor(min / step) * step
  const hi = Math.ceil(max / step) * step
  const ticks = []
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v * 1e6) / 1e6)
  return { min: lo, max: hi, ticks }
}

function Tip({ tip, width }) {
  if (!tip) return null
  const left = Math.max(70, Math.min(tip.x, width - 70))
  return (
    <div className="chart-tip" style={{ left, top: Math.max(tip.y - 10, 0) }} role="status">
      {tip.title && <div className="tip-title">{tip.title}</div>}
      {tip.rows.map((r, i) => (
        <div className="tip-row" key={i}>
          <span className="tip-key">{r.color && <i style={{ background: r.color }} />}{r.name}</span>
          <span className="tip-val">{r.value}</span>
        </div>
      ))}
    </div>
  )
}

const defaultTick = (v) => new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(v)

/**
 * Lines over a shared x axis, with an optional wash under the first series.
 * series: [{ name, color, values, area, dashed }] — values may be shorter than labels
 * (a month in progress) or contain null.
 * refLines: [{ value, label }] drawn dashed across the plot.
 */
export function LineChart({
  series, labels, height = 220, format = String, tickFormat = defaultTick, refLines = [],
  xTicks, yMin, privacy = true, ariaLabel,
}) {
  const ref = useRef(null)
  const { width } = useSize(ref)
  const [hover, setHover] = useState(null)
  const pad = { top: 12, right: 12, bottom: 24, left: 44 }
  const innerW = Math.max(width - pad.left - pad.right, 10)
  const innerH = height - pad.top - pad.bottom
  const n = labels.length

  const all = series.flatMap((s) => s.values.filter((v) => v !== null && v !== undefined)).concat(refLines.map((r) => r.value))
  const scale = niceScale(yMin ?? Math.min(0, ...all), Math.max(...all, 0))
  const x = (i) => pad.left + (n <= 1 ? innerW / 2 : (i / (n - 1)) * innerW)
  const y = (v) => pad.top + innerH - ((v - scale.min) / (scale.max - scale.min || 1)) * innerH

  const path = (values) => {
    let d = ''
    let pen = false
    values.forEach((v, i) => {
      if (v === null || v === undefined) { pen = false; return }
      d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`
      pen = true
    })
    return d
  }

  const ticksX = xTicks || (() => {
    const max = Math.max(2, Math.floor(innerW / 72))
    const every = Math.max(1, Math.ceil(n / max))
    const out = labels.map((_, i) => i).filter((i) => i % every === 0)
    // Always label the last point; drop its neighbour when the two would collide.
    if (out[out.length - 1] !== n - 1) {
      if (out.length > 1 && n - 1 - out[out.length - 1] < every * 0.75) out.pop()
      out.push(n - 1)
    }
    return out
  })()

  const onMove = (e) => {
    const rect = ref.current.getBoundingClientRect()
    const px = e.clientX - rect.left
    const i = Math.max(0, Math.min(n - 1, Math.round(((px - pad.left) / innerW) * (n - 1))))
    setHover(i)
  }

  const tip = hover === null ? null : {
    x: x(hover),
    y: Math.min(...series.map((s) => (s.values[hover] ?? null) === null ? Infinity : y(s.values[hover])), pad.top + innerH),
    title: labels[hover],
    rows: series
      .filter((s) => s.values[hover] !== null && s.values[hover] !== undefined)
      .map((s) => ({ name: s.name, color: s.color, value: format(s.values[hover]) })),
  }

  return (
    <div className={`chart ${privacy ? 'chart-private' : ''}`} ref={ref} style={{ height }}>
      {width > 0 && (
        <svg
          height={height}
          role="img"
          aria-label={ariaLabel}
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
        >
          {scale.ticks.map((t) => (
            <g key={t}>
              <line x1={pad.left} x2={pad.left + innerW} y1={y(t)} y2={y(t)} stroke="var(--grid)" strokeWidth="1" />
              <text x={pad.left - 8} y={y(t) + 4} textAnchor="end">{tickFormat(t)}</text>
            </g>
          ))}
          {ticksX.map((i) => (
            <text key={i} x={x(i)} y={height - 6} textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}>{labels[i]}</text>
          ))}
          {refLines.map((r) => (
            <g key={r.label}>
              <line
                x1={pad.left} x2={pad.left + innerW} y1={y(r.value)} y2={y(r.value)}
                stroke="var(--text-3)" strokeWidth="1.5" strokeDasharray="6 4"
              />
              <text x={pad.left + innerW} y={y(r.value) - 6} textAnchor="end" style={{ fill: 'var(--text-2)' }}>{r.label}</text>
            </g>
          ))}
          {series.map((s) => {
            const lastIdx = s.values.reduce((acc, v, i) => (v !== null && v !== undefined ? i : acc), -1)
            const d = path(s.values)
            return (
              <g key={s.name}>
                {s.area && lastIdx > 0 && (
                  <path
                    d={`${d}L${x(lastIdx).toFixed(1)},${y(Math.max(scale.min, 0)).toFixed(1)}L${x(0).toFixed(1)},${y(Math.max(scale.min, 0)).toFixed(1)}Z`}
                    fill={s.color}
                    opacity="0.1"
                  />
                )}
                <path
                  d={d} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round"
                  strokeDasharray={s.dashed ? '5 5' : undefined}
                  opacity={s.dashed ? 0.75 : 1}
                />
                {!s.dashed && lastIdx >= 0 && hover === null && (
                  <circle cx={x(lastIdx)} cy={y(s.values[lastIdx])} r="4" fill={s.color} stroke="var(--surface)" strokeWidth="2" />
                )}
              </g>
            )
          })}
          {hover !== null && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={pad.top} y2={pad.top + innerH} stroke="var(--axis)" strokeWidth="1" />
              {series.map((s) => (s.values[hover] === null || s.values[hover] === undefined ? null : (
                <circle key={s.name} cx={x(hover)} cy={y(s.values[hover])} r="4.5" fill={s.color} stroke="var(--surface)" strokeWidth="2" />
              )))}
            </g>
          )}
          <rect x={pad.left} y={pad.top} width={innerW} height={innerH} fill="transparent" />
        </svg>
      )}
      <Tip tip={tip} width={width} />
    </div>
  )
}

/**
 * Columns side by side per group (for example income and spending per month).
 * groups: [{ label, values: [..] }], series: [{ name, color }].
 */
export function ColumnChart({
  groups, series, height = 220, format = String, tickFormat = defaultTick, selected, onSelect, refLines = [], ariaLabel,
}) {
  const ref = useRef(null)
  const { width } = useSize(ref)
  const [hover, setHover] = useState(null)
  const pad = { top: 12, right: 8, bottom: 24, left: 44 }
  const innerW = Math.max(width - pad.left - pad.right, 10)
  const innerH = height - pad.top - pad.bottom
  const all = groups.flatMap((g) => g.values).concat(refLines.map((r) => r.value))
  const scale = niceScale(Math.min(0, ...all), Math.max(...all, 0))
  const y = (v) => pad.top + innerH - ((v - scale.min) / (scale.max - scale.min || 1)) * innerH
  const band = innerW / Math.max(groups.length, 1)
  const k = series.length
  const gap = 2
  const barW = Math.max(3, Math.min(24, (band * 0.72 - gap * (k - 1)) / k))
  const groupW = barW * k + gap * (k - 1)
  const labelEvery = Math.max(1, Math.ceil(groups.length / Math.max(2, Math.floor(innerW / 52))))
  const zero = y(0)

  const active = hover ?? null
  const tip = active === null ? null : {
    x: pad.left + band * active + band / 2,
    y: Math.min(...groups[active].values.map((v) => y(Math.max(v, 0)))),
    title: groups[active].title || groups[active].label,
    rows: series.map((s, i) => ({ name: s.name, color: s.color, value: format(groups[active].values[i]) }))
      .concat(groups[active].extra || []),
  }

  return (
    <div className="chart chart-private" ref={ref} style={{ height }}>
      {width > 0 && (
        <svg height={height} role="img" aria-label={ariaLabel}>
          {scale.ticks.map((t) => (
            <g key={t}>
              <line x1={pad.left} x2={pad.left + innerW} y1={y(t)} y2={y(t)} stroke={t === 0 ? 'var(--axis)' : 'var(--grid)'} strokeWidth="1" />
              <text x={pad.left - 8} y={y(t) + 4} textAnchor="end">{tickFormat(t)}</text>
            </g>
          ))}
          {groups.map((g, gi) => {
            const gx = pad.left + band * gi + (band - groupW) / 2
            const dim = (active !== null && active !== gi) || (active === null && selected !== undefined && selected !== null && selected !== gi)
            return (
              <g
                key={gi}
                opacity={dim ? 0.45 : 1}
                tabIndex={0}
                role={onSelect ? 'button' : 'img'}
                aria-label={`${g.title || g.label}: ${series.map((s, i) => `${s.name} ${format(g.values[i])}`).join(', ')}`}
                onPointerEnter={() => setHover(gi)}
                onPointerLeave={() => setHover(null)}
                onFocus={() => setHover(gi)}
                onBlur={() => setHover(null)}
                onClick={() => onSelect?.(gi)}
                onKeyDown={(e) => { if (onSelect && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onSelect(gi) } }}
                style={{ cursor: onSelect ? 'pointer' : 'default', outline: 'none', transition: 'opacity 120ms' }}
              >
                <rect x={pad.left + band * gi} y={pad.top} width={band} height={innerH + pad.bottom} fill="transparent" />
                {g.values.map((v, si) => {
                  const h = Math.abs(y(v) - zero)
                  const top = v >= 0 ? zero - h : zero
                  const r = Math.min(4, barW / 2, h)
                  const bx = gx + si * (barW + gap)
                  // rounded at the data end, square on the baseline
                  const d = v >= 0
                    ? `M${bx},${zero}V${top + r}Q${bx},${top} ${bx + r},${top}H${bx + barW - r}Q${bx + barW},${top} ${bx + barW},${top + r}V${zero}Z`
                    : `M${bx},${zero}V${top + h - r}Q${bx},${top + h} ${bx + r},${top + h}H${bx + barW - r}Q${bx + barW},${top + h} ${bx + barW},${top + h - r}V${zero}Z`
                  return h > 0.5 ? <path key={si} d={d} fill={series[si].color} /> : null
                })}
                {(gi % labelEvery === 0) && (
                  <text x={pad.left + band * gi + band / 2} y={height - 6} textAnchor="middle" style={gi === selected ? { fill: 'var(--text)', fontWeight: 600 } : undefined}>
                    {g.label}
                  </text>
                )}
              </g>
            )
          })}
          {refLines.map((r) => (
            <g key={r.label} pointerEvents="none">
              <line x1={pad.left} x2={pad.left + innerW} y1={y(r.value)} y2={y(r.value)} stroke="var(--text-3)" strokeWidth="1.5" strokeDasharray="6 4" />
              <text x={pad.left + innerW} y={y(r.value) - 6} textAnchor="end" style={{ fill: 'var(--text-2)' }}>{r.label}</text>
            </g>
          ))}
        </svg>
      )}
      <Tip tip={tip} width={width} />
    </div>
  )
}

/** Ring split into parts with a 2px surface gap. Centre content comes from children. */
export function Donut({ parts, size = 180, thickness = 22, active, onActive, children, format = String }) {
  const total = parts.reduce((s, p) => s + Math.max(p.value, 0), 0)
  const r = (size - thickness) / 2
  const c = 2 * Math.PI * r
  const gapLen = parts.filter((p) => p.value > 0).length > 1 ? 2.5 : 0
  let offset = 0
  return (
    <div className="chart-private" style={{ position: 'relative', width: size, height: size, flex: 'none' }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ transform: 'rotate(-90deg)' }} role="img" aria-label="Share by category">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-2)" strokeWidth={thickness} />
        {total > 0 && parts.map((p, i) => {
          if (p.value <= 0) return null
          const len = (p.value / total) * c
          const dash = Math.max(len - gapLen, 0.5)
          const el = (
            <circle
              key={p.key ?? i}
              cx={size / 2} cy={size / 2} r={r} fill="none"
              stroke={p.color}
              strokeWidth={active === i ? thickness + 5 : thickness}
              strokeDasharray={`${dash} ${c - dash}`}
              strokeDashoffset={-offset}
              opacity={active !== null && active !== undefined && active !== i ? 0.35 : 1}
              style={{ transition: 'opacity 140ms, stroke-width 140ms', cursor: onActive ? 'pointer' : 'default' }}
              onPointerEnter={() => onActive?.(i)}
              onPointerLeave={() => onActive?.(null)}
            >
              <title>{`${p.name}: ${format(p.value)}`}</title>
            </circle>
          )
          offset += len
          return el
        })}
      </svg>
      <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', textAlign: 'center', pointerEvents: 'none', padding: thickness + 8 }}>
        <div style={{ minWidth: 0, maxWidth: '100%' }}>{children}</div>
      </div>
    </div>
  )
}

/** Progress ring for a single goal or score. */
export function Ring({ value, max = 100, size = 64, thickness = 7, color = 'var(--accent)', children }) {
  const r = (size - thickness) / 2
  const c = 2 * Math.PI * r
  const frac = Math.max(0, Math.min(1, max > 0 ? value / max : 0))
  const [drawn, setDrawn] = useState(0)
  useEffect(() => { const id = requestAnimationFrame(() => setDrawn(frac)); return () => cancelAnimationFrame(id) }, [frac])
  return (
    <div style={{ position: 'relative', width: size, height: size, flex: 'none' }}>
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-3)" strokeWidth={thickness} />
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={thickness} strokeLinecap="round"
          strokeDasharray={`${drawn * c} ${c}`}
          style={{ transition: 'stroke-dasharray 900ms cubic-bezier(0.2,0.7,0.2,1)' }}
        />
      </svg>
      <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', textAlign: 'center' }}>{children}</div>
    </div>
  )
}

export function Sparkline({ values, width = 96, height = 28, color = 'var(--text-3)', endColor = 'var(--accent)' }) {
  const clean = values.filter((v) => v !== null && v !== undefined)
  if (clean.length < 2) return <svg width={width} height={height} aria-hidden="true" />
  const min = Math.min(...clean)
  const max = Math.max(...clean)
  const px = (i) => 3 + (i / (clean.length - 1)) * (width - 6)
  const py = (v) => height - 4 - ((v - min) / (max - min || 1)) * (height - 8)
  const d = clean.map((v, i) => `${i ? 'L' : 'M'}${px(i).toFixed(1)},${py(v).toFixed(1)}`).join('')
  return (
    <svg width={width} height={height} aria-hidden="true" className="chart-private" style={{ flex: 'none' }}>
      <path d={d} fill="none" stroke={color} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={px(clean.length - 1)} cy={py(clean[clean.length - 1])} r="3" fill={endColor} stroke="var(--surface)" strokeWidth="1.5" />
    </svg>
  )
}

/**
 * One bar split into the parts of a whole (income into bills and what is left; net worth
 * into investments and savings). parts: [{ name, value, color }]. Parts are separated by a
 * 2px gap, the bar draws itself in from the left, and every part has a hover readout.
 */
export function SplitBar({ parts, height = 12, format = String, ariaLabel }) {
  const ref = useRef(null)
  const { width } = useSize(ref)
  const [hover, setHover] = useState(null)
  const shown = parts.filter((p) => p.value > 0)
  const total = shown.reduce((sum, p) => sum + p.value, 0)
  if (!total) return <div className="split-track empty" style={{ height }} aria-hidden="true" />

  let before = 0
  const mids = shown.map((p) => { const mid = (before + p.value / 2) / total; before += p.value; return mid })
  const share = (v) => `${Math.round((v / total) * 100)}%`
  const tip = hover === null || !shown[hover] ? null : {
    x: mids[hover] * width,
    y: 0,
    rows: [{ name: shown[hover].name, color: shown[hover].color, value: `${format(shown[hover].value)} · ${share(shown[hover].value)}` }],
  }
  return (
    <div
      className="chart chart-private" ref={ref} role="img"
      aria-label={ariaLabel || shown.map((p) => `${p.name} ${format(p.value)}, ${share(p.value)}`).join('; ')}
    >
      <div className="split-track" style={{ height }}>
        {shown.map((p, i) => (
          <span
            key={p.name} className="split-part" style={{ flexGrow: p.value, background: p.color, opacity: hover === null || hover === i ? 1 : 0.45 }}
            onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}
          />
        ))}
      </div>
      <Tip tip={tip} width={width} />
    </div>
  )
}

/**
 * A small trend with a wash under it, for a card: no axes, the last point marked, and a
 * readout of any point on hover. points: [{ label, value }], oldest first.
 */
export function AreaSpark({ points, color = 'var(--series-1)', height = 52, format = String, ariaLabel }) {
  const ref = useRef(null)
  const { width } = useSize(ref)
  const [hover, setHover] = useState(null)
  const id = useId().replace(/:/g, '')
  const n = points.length
  const values = points.map((p) => p.value)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const inset = 5
  const x = (i) => (n <= 1 ? width / 2 : inset + (i / (n - 1)) * Math.max(width - inset * 2, 1))
  const y = (v) => (max === min ? height / 2 : 6 + (1 - (v - min) / (max - min)) * (height - 12))
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join('')

  const onMove = (e) => {
    const rect = ref.current.getBoundingClientRect()
    setHover(Math.max(0, Math.min(n - 1, Math.round(((e.clientX - rect.left - inset) / Math.max(width - inset * 2, 1)) * (n - 1)))))
  }
  const at = hover ?? n - 1
  const tip = hover === null ? null : { x: x(hover), y: y(points[hover].value), title: points[hover].label, rows: [{ name: 'Worth', color, value: format(points[hover].value) }] }

  return (
    <div className="chart chart-private" ref={ref} style={{ height }}>
      {width > 0 && n >= 2 && (
        <svg height={height} role="img" aria-label={ariaLabel} onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
          <defs>
            <linearGradient id={`wash-${id}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor={color} stopOpacity="0.3" />
              <stop offset="1" stopColor={color} stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={`${line}L${x(n - 1).toFixed(1)},${height}L${x(0).toFixed(1)},${height}Z`} fill={`url(#wash-${id})`} />
          <path className="spark-line" d={line} pathLength="1" fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          {hover !== null && <line x1={x(at)} x2={x(at)} y1="0" y2={height} stroke="var(--axis)" strokeWidth="1" />}
          <circle cx={x(at)} cy={y(points[at].value)} r="4" fill={color} stroke="var(--surface)" strokeWidth="2" />
          <rect width={width} height={height} fill="transparent" />
        </svg>
      )}
      {n < 2 && <div className="spark-none">No history yet</div>}
      <Tip tip={tip} width={width} />
    </div>
  )
}

/**
 * A year of days, GitHub style: one column per week, Monday on top.
 * days: [{ date: 'YYYY-MM-DD', total, count }] — only days with spending.
 */
export function CalendarHeatmap({ days, weeks = 53, format = String, endDate = new Date() }) {
  const ref = useRef(null)
  const { width } = useSize(ref)
  const [tip, setTip] = useState(null)
  const byDate = useMemo(() => new Map(days.map((d) => [d.date, d])), [days])

  const left = 28
  const top = 18
  const gap = 3
  const shown = Math.max(8, Math.min(weeks, Math.floor((width - left) / 13)))
  const cell = Math.max(9, Math.min(16, Math.floor((width - left) / shown) - gap))

  const end = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate())
  const endDow = (end.getDay() + 6) % 7 // Monday = 0
  const start = new Date(end)
  start.setDate(end.getDate() - endDow - (shown - 1) * 7)

  const cells = []
  const monthLabels = []
  const totals = []
  for (let w = 0; w < shown; w += 1) {
    for (let d = 0; d < 7; d += 1) {
      const date = new Date(start)
      date.setDate(start.getDate() + w * 7 + d)
      if (date > end) break
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
      const hit = byDate.get(key)
      if (hit) totals.push(hit.total)
      cells.push({ w, d, key, date, total: hit?.total || 0, count: hit?.count || 0 })
      if (date.getDate() === 1) monthLabels.push({ w: d === 0 ? w : w + 1, label: date.toLocaleString('en-GB', { month: 'short' }) })
    }
  }
  // Quantile buckets so one huge day (rent) does not flatten every other day to the palest step.
  const sorted = [...totals].sort((a, b) => a - b)
  const q = (p) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] || 0
  const cuts = [q(0.25), q(0.5), q(0.75), q(0.92)]
  const level = (v) => (v <= 0 ? 0 : 1 + cuts.filter((c) => v > c).length)
  const height = top + 7 * (cell + gap)

  return (
    <div className="chart chart-private" ref={ref}>
      {width > 0 && (
        <svg height={height} role="img" aria-label="Spending per day">
          {['Mon', 'Wed', 'Fri'].map((name, i) => (
            <text key={name} x={0} y={top + (i * 2) * (cell + gap) + cell - 2}>{name}</text>
          ))}
          {monthLabels.filter((m, i, arr) => m.w < shown && (i === 0 || m.w - arr[i - 1].w >= 3)).map((m) => (
            <text key={`${m.w}-${m.label}`} x={left + m.w * (cell + gap)} y={10}>{m.label}</text>
          ))}
          {cells.map((c) => (
            <rect
              key={c.key}
              x={left + c.w * (cell + gap)}
              y={top + c.d * (cell + gap)}
              width={cell} height={cell} rx="3"
              fill={`var(--seq-${level(c.total)})`}
              stroke={tip?.key === c.key ? 'var(--text)' : 'none'}
              strokeWidth="1.5"
              tabIndex={c.total > 0 ? 0 : -1}
              aria-label={`${c.key}: ${format(c.total)}`}
              onPointerEnter={() => setTip({
                key: c.key,
                x: left + c.w * (cell + gap) + cell / 2,
                y: top + c.d * (cell + gap),
                title: c.date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }),
                rows: [{ name: c.count ? `${c.count} expense${c.count === 1 ? '' : 's'}` : 'No spending', value: c.total ? format(c.total) : '' }],
              })}
              onPointerLeave={() => setTip(null)}
            />
          ))}
        </svg>
      )}
      <Tip tip={tip} width={width} />
      <div className="row gap-2 t-xs t-faint mt-2" style={{ justifyContent: 'flex-end' }}>
        Less
        {[0, 1, 2, 3, 4, 5].map((l) => (
          <span key={l} style={{ width: 11, height: 11, borderRadius: 3, background: `var(--seq-${l})`, display: 'inline-block' }} />
        ))}
        More
      </div>
    </div>
  )
}

/**
 * Money flow: sources on the left pour into one pool, which splits into uses on the right.
 * left / right: [{ key, name, value, color }]. Both sides are scaled to the same total.
 */
export function FlowChart({ left, right, height = 300, format = String, centerLabel = 'Income' }) {
  const ref = useRef(null)
  const { width } = useSize(ref)
  const [hover, setHover] = useState(null)

  const L = left.filter((n) => n.value > 0)
  const R = right.filter((n) => n.value > 0)
  const total = Math.max(L.reduce((s, n) => s + n.value, 0), R.reduce((s, n) => s + n.value, 0), 1)
  const narrow = width < 520
  const labelW = narrow ? 96 : 176
  const nodeW = 10
  const gap = 6
  const padY = 8
  const usable = (list) => height - padY * 2 - gap * Math.max(list.length - 1, 0)
  const unit = Math.min(usable(L), usable(R)) / total

  const layout = (list) => {
    const used = list.reduce((s, n) => s + n.value * unit, 0) + gap * Math.max(list.length - 1, 0)
    let y = padY + (height - padY * 2 - used) / 2
    return list.map((n) => {
      const h = Math.max(n.value * unit, 2)
      const node = { ...n, y, h }
      y += h + gap
      return node
    })
  }
  const ln = layout(L)
  const rn = layout(R)
  const xL = labelW
  const xR = width - labelW - nodeW
  const xM = (xL + nodeW + xR) / 2 - nodeW / 2
  const midH = total * unit
  const midY = (height - midH) / 2

  // Each side stacks into the middle pool top to bottom, without gaps.
  const ribbon = (x0, y0, h0, x1, y1, h1) => {
    const cx = (x0 + x1) / 2
    return `M${x0},${y0}C${cx},${y0} ${cx},${y1} ${x1},${y1}V${y1 + h1}C${cx},${y1 + h1} ${cx},${y0 + h0} ${x0},${y0 + h0}Z`
  }
  let accL = midY
  let accR = midY

  // Labels sit beside their node; where nodes are thinner than a line of text the labels
  // are pushed apart and joined to their node by a short leader.
  const lineH = narrow ? 29 : 17
  const place = (nodes) => {
    const out = nodes.map((n) => ({ n, y: n.y + n.h / 2 }))
    for (let i = 1; i < out.length; i += 1) out[i].y = Math.max(out[i].y, out[i - 1].y + lineH)
    const overflow = out.length ? out[out.length - 1].y - (height - 8) : 0
    if (overflow > 0) {
      out[out.length - 1].y -= overflow
      for (let i = out.length - 2; i >= 0; i -= 1) out[i].y = Math.min(out[i].y, out[i + 1].y - lineH)
    }
    return out
  }
  const cut = narrow ? 11 : 18
  const label = ({ n, y: ly }, side) => {
    const dim = hover && hover !== `${side}:${n.key}`
    const edge = side === 'l' ? xL : xR + nodeW
    const tx = side === 'l' ? xL - 14 : xR + nodeW + 14
    const cy = n.y + n.h / 2
    const stacked = narrow || n.h >= 34
    return (
      <g key={`${side}-label-${n.key}`} opacity={dim ? 0.4 : 1} style={{ transition: 'opacity 120ms' }}>
        {Math.abs(ly - cy) > 3 && (
          <path d={`M${edge + (side === 'l' ? -2 : 2)},${cy}L${tx + (side === 'l' ? 4 : -4)},${ly}`} stroke="var(--axis)" strokeWidth="1" fill="none" />
        )}
        <text x={tx} y={stacked ? ly - 3 : ly + 4} textAnchor={side === 'l' ? 'end' : 'start'}>
          <tspan style={{ fill: 'var(--text)', fontSize: 12, fontWeight: 520 }}>
            {n.name.length > cut ? `${n.name.slice(0, cut - 1)}…` : n.name}
          </tspan>
          {stacked
            ? <tspan x={tx} dy="15" className="amt">{format(n.value)}</tspan>
            : <tspan dx="6" className="amt">{format(n.value)}</tspan>}
        </text>
      </g>
    )
  }

  return (
    <div className="chart" ref={ref} style={{ height }}>
      {width > 0 && (
        <svg height={height} role="img" aria-label="Where the month's money came from and where it went">
          {ln.map((n) => {
            const h = n.value * unit
            const d = ribbon(xL + nodeW, n.y, n.h, xM, accL, h)
            accL += h
            const id = `l:${n.key}`
            return (
              <path
                key={id} d={d} fill={n.color}
                opacity={hover ? (hover === id ? 0.5 : 0.1) : 0.26}
                style={{ transition: 'opacity 120ms' }}
                onPointerEnter={() => setHover(id)} onPointerLeave={() => setHover(null)}
              >
                <title>{`${n.name}: ${format(n.value)}`}</title>
              </path>
            )
          })}
          {rn.map((n) => {
            const h = n.value * unit
            const d = ribbon(xM + nodeW, accR, h, xR, n.y, n.h)
            accR += h
            const id = `r:${n.key}`
            return (
              <path
                key={id} d={d} fill={n.color}
                opacity={hover ? (hover === id ? 0.5 : 0.1) : 0.26}
                style={{ transition: 'opacity 120ms' }}
                onPointerEnter={() => setHover(id)} onPointerLeave={() => setHover(null)}
              >
                <title>{`${n.name}: ${format(n.value)}`}</title>
              </path>
            )
          })}
          {ln.map((n) => <rect key={`ln-${n.key}`} x={xL} y={n.y} width={nodeW} height={n.h} rx="3" fill={n.color} />)}
          {rn.map((n) => <rect key={`rn-${n.key}`} x={xR} y={n.y} width={nodeW} height={n.h} rx="3" fill={n.color} />)}
          <rect x={xM} y={midY} width={nodeW} height={midH} rx="3" fill="var(--text-2)" />
          {!narrow && (
            <text x={xM + nodeW / 2} y={Math.max(midY - 8, 10)} textAnchor="middle" style={{ fill: 'var(--text-2)' }}>{centerLabel}</text>
          )}
          {place(ln).map((n) => label(n, 'l'))}
          {place(rn).map((n) => label(n, 'r'))}
        </svg>
      )}
    </div>
  )
}
