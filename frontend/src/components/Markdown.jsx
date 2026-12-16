import { Fragment, memo } from 'react'

// A small, safe markdown renderer for the assistant's answers: headings, paragraphs, lists
// (one level of nesting), tables, quotes, rules, code, bold, italic and links. Everything is
// rendered as React text nodes, so no HTML from the model ever reaches the page, and only
// http(s) links become clickable.

const INLINE_SOURCE = /(\*\*[^*\n]+?\*\*|`[^`\n]+`|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|\*[^*\s][^*\n]*?\*|https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])/g

function inline(text, keyBase) {
  const out = []
  let last = 0
  let k = 0
  let m
  // A pattern of its own per call: bold and italic call back into this function, and a shared
  // pattern would lose its place.
  const pattern = new RegExp(INLINE_SOURCE.source, 'g')
  while ((m = pattern.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index))
    const t = m[0]
    const key = `${keyBase}-${k}`
    if (t.startsWith('**')) out.push(<strong key={key}>{inline(t.slice(2, -2), key)}</strong>)
    else if (t.startsWith('`')) out.push(<code key={key}>{t.slice(1, -1)}</code>)
    else if (t.startsWith('[')) {
      const cut = t.lastIndexOf('](')
      out.push(<a key={key} href={t.slice(cut + 2, -1)} target="_blank" rel="noopener noreferrer">{t.slice(1, cut)}</a>)
    } else if (t.startsWith('http')) out.push(<a key={key} href={t} target="_blank" rel="noopener noreferrer">{t.replace(/^https?:\/\/(www\.)?/, '')}</a>)
    else out.push(<em key={key}>{inline(t.slice(1, -1), key)}</em>)
    k += 1
    last = m.index + t.length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

const isRow = (l) => /^\s*\|.*\|\s*$/.test(l || '')
const isDivider = (l) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l || '')
const bullet = (l) => (l || '').match(/^(\s*)[-*•]\s+(.*)$/)
const numbered = (l) => (l || '').match(/^(\s*)\d+[.)]\s+(.*)$/)
const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())
// A cell that is only a figure (maybe with a currency, sign or percent) lines up on the right.
const numeric = (c) => /^[-+−–]?\s*[\d\s.,']+\s*(%|[A-Za-z]{0,4}|kr)?$/.test(c) && /\d/.test(c)

function Markdown({ text }) {
  const lines = String(text || '').replace(/\r/g, '').split('\n')
  const blocks = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) { i += 1; continue }

    if (/^\s*```/.test(line)) {
      const body = []
      i += 1
      while (i < lines.length && !/^\s*```/.test(lines[i])) { body.push(lines[i]); i += 1 }
      i += 1
      blocks.push(<pre key={`c${i}`}><code>{body.join('\n')}</code></pre>)
      continue
    }

    const heading = line.match(/^(#{1,4})\s+(.*)$/)
    if (heading) {
      const Tag = heading[1].length <= 2 ? 'h3' : 'h4'
      blocks.push(<Tag key={`h${i}`}>{inline(heading[2].replace(/\s+#+\s*$/, ''), `h${i}`)}</Tag>)
      i += 1
      continue
    }

    if (/^\s*([-*_])\s*\1\s*\1[\s\-*_]*$/.test(line)) { blocks.push(<hr key={`r${i}`} />); i += 1; continue }

    if (isRow(line) && isDivider(lines[i + 1])) {
      const head = cells(line)
      const rows = []
      i += 2
      while (i < lines.length && isRow(lines[i])) { rows.push(cells(lines[i])); i += 1 }
      const right = head.map((_, j) => rows.length > 0 && rows.every((r) => !r[j] || numeric(r[j])))
      blocks.push(
        <div className="table-wrap" key={`t${i}`}>
          <table className="table">
            <thead><tr>{head.map((h, j) => <th key={j} className={right[j] ? 'num' : undefined}>{inline(h, `th${j}`)}</th>)}</tr></thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri}>{head.map((_, j) => <td key={j} className={right[j] ? 'num' : undefined}>{inline(r[j] || '', `td${ri}-${j}`)}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>,
      )
      continue
    }

    if (/^\s*>\s?/.test(line)) {
      const quote = []
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) { quote.push(lines[i].replace(/^\s*>\s?/, '')); i += 1 }
      blocks.push(<blockquote key={`q${i}`}>{quote.map((l, j) => <Fragment key={j}>{j > 0 && <br />}{inline(l, `q${i}-${j}`)}</Fragment>)}</blockquote>)
      continue
    }

    if (bullet(line) || numbered(line)) {
      const ordered = Boolean(numbered(line))
      const match = ordered ? numbered : bullet
      const baseIndent = match(line)[1].length
      const items = []   // [{ text, children: [text] }]
      while (i < lines.length) {
        const own = match(lines[i])
        const any = bullet(lines[i]) || numbered(lines[i])
        if (own && own[1].length <= baseIndent + 1) {
          items.push({ text: own[2], children: [] })
        } else if (any && items.length && any[1].length > baseIndent + 1) {
          items[items.length - 1].children.push(any[2])
        } else if (lines[i].trim() && /^\s{2,}\S/.test(lines[i]) && items.length && !any) {
          items[items.length - 1].text += ` ${lines[i].trim()}`   // a wrapped line of the same item
        } else if (!lines[i].trim() && (match(lines[i + 1]) || (bullet(lines[i + 1]) || numbered(lines[i + 1]))?.[1].length > baseIndent + 1)) {
          // a blank line between items of one list
        } else {
          break
        }
        i += 1
      }
      const List = ordered ? 'ol' : 'ul'
      blocks.push(
        <List key={`l${i}`}>
          {items.map((it, j) => (
            <li key={j}>
              {inline(it.text, `li${i}-${j}`)}
              {it.children.length > 0 && <ul>{it.children.map((c, n) => <li key={n}>{inline(c, `li${i}-${j}-${n}`)}</li>)}</ul>}
            </li>
          ))}
        </List>,
      )
      continue
    }

    const para = []
    while (
      i < lines.length && lines[i].trim() && !/^(#{1,4})\s/.test(lines[i]) && !bullet(lines[i]) && !numbered(lines[i])
      && !/^\s*```/.test(lines[i]) && !/^\s*>\s?/.test(lines[i]) && !(isRow(lines[i]) && isDivider(lines[i + 1]))
    ) {
      para.push(lines[i])
      i += 1
    }
    if (para.length === 0) { para.push(lines[i]); i += 1 }   // never stand still on a line no rule claimed
    blocks.push(<p key={`p${i}`}>{para.map((l, j) => <Fragment key={j}>{j > 0 && <br />}{inline(l, `p${i}-${j}`)}</Fragment>)}</p>)
  }
  return <div className="md">{blocks}</div>
}

export default memo(Markdown)
