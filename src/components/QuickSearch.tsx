import { useEffect, useMemo, useRef, useState } from 'react'
import { nodes, routeOf, sectionOf, type AtlasNode } from '../content/index.ts'

interface Props {
  open: boolean
  initialQuery?: string
  onClose: () => void
}

const QUICK_FILTERS = [
  'Flagship',
  'Python',
  'JAX',
  'PyTorch',
  'TypeScript',
  'React',
  'RL',
  'Agents',
  'Clinical',
  'Shipped',
] as const

const searchable = nodes.filter((n) => n.kind !== 'root')

function matchesNode(n: AtlasNode, raw: string): number {
  const q = raw.trim().toLowerCase()
  if (!q) return n.featured ? 10 : n.kind === 'section' ? 5 : 1
  if (q === 'flagship') return n.featured ? 10 : 0
  const terms = q.split(/\s+/).filter(Boolean)
  const title = n.title.toLowerCase()
  const stackTags = [...(n.stack ?? []), ...(n.tags ?? [])].join(' ').toLowerCase()
  const meta = `${n.eyebrow ?? ''} ${n.outcome ?? ''} ${n.recognition ?? ''} ${n.contribution ?? ''}`.toLowerCase()
  const rest = `${n.lead ?? ''} ${(n.body ?? []).join(' ')} ${(n.details ?? []).join(' ')}`.toLowerCase()
  const all = `${title} ${stackTags} ${meta} ${rest}`

  let score = 0
  for (const term of terms) {
    if (!all.includes(term)) return 0
    if (title.includes(term)) score += 12
    else if (stackTags.includes(term)) score += 9
    else if (meta.includes(term)) score += 6
    else score += 2
  }
  if (n.featured) score += 3
  return score
}

export function QuickSearch({ open, initialQuery = '', onClose }: Props) {
  const [query, setQuery] = useState(initialQuery)
  const [idx, setIdx] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open) {
      setQuery(initialQuery)
      setIdx(0)
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }, [open, initialQuery])

  const results = useMemo(() => {
    const scored = searchable
      .map((n) => ({ n, score: matchesNode(n, query) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
    return (query.trim() ? scored : scored.filter((x) => x.n.featured || x.n.kind === 'section')).slice(0, 16)
  }, [query])

  useEffect(() => {
    setIdx(0)
  }, [query])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      } else if (e.key === 'ArrowDown') {
        e.preventDefault()
        setIdx((i) => Math.min(results.length - 1, i + 1))
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setIdx((i) => Math.max(0, i - 1))
      } else if (e.key === 'Enter' && results[idx]) {
        e.preventDefault()
        location.hash = routeOf(results[idx].n.id)
        onClose()
      }
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [open, results, idx, onClose])

  if (!open) return null

  return (
    <div
      className="search-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Search portfolio"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="search-modal">
        <div className="search-input-row">
          <span className="search-icon" aria-hidden="true">⌕</span>
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search projects, roles, skills (PyTorch, JAX, React, RL)..."
            aria-label="Search projects, roles, and skills"
          />
          {query && (
            <button type="button" className="search-clear" onClick={() => setQuery('')}>
              Clear
            </button>
          )}
          <button type="button" className="search-close" onClick={onClose} aria-label="Close search">
            Esc
          </button>
        </div>

        <div className="search-chips" role="group" aria-label="Quick skill filters">
          {QUICK_FILTERS.map((f) => {
            const active = query.trim().toLowerCase() === f.toLowerCase()
            return (
              <button
                key={f}
                type="button"
                className="chip"
                aria-pressed={active}
                onClick={() => setQuery(active ? '' : f)}
              >
                {f}
              </button>
            )
          })}
        </div>

        <div className="search-results" role="listbox" aria-label="Matching entries">
          {results.length === 0 ? (
            <p className="search-empty">No entries matched “{query}”. Try a skill like Python, JAX, PyTorch, or React.</p>
          ) : (
            results.map(({ n }, i) => {
              const pills = [...(n.stack ?? []), ...(n.tags ?? [])].slice(0, 4)
              return (
                <a
                  key={n.id}
                  href={routeOf(n.id)}
                  className="search-item"
                  data-section={sectionOf(n.id)}
                  data-active={i === idx || undefined}
                  role="option"
                  aria-selected={i === idx}
                  onMouseEnter={() => setIdx(i)}
                  onClick={onClose}
                >
                  <div className="search-item-head">
                    <span className="search-dot" aria-hidden="true" />
                    <strong>{n.title}</strong>
                    {n.outcome && <span className="search-outcome">{n.outcome}</span>}
                  </div>
                  <span className="search-item-meta">{n.eyebrow ?? n.kind}</span>
                  {n.lead && <span className="search-item-lead">{n.lead}</span>}
                  {pills.length > 0 && (
                    <span className="search-item-pills">
                      {pills.map((p) => (
                        <span key={p} className="mini-pill">{p}</span>
                      ))}
                    </span>
                  )}
                </a>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}
