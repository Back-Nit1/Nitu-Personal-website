import { useState } from 'react'
import { childrenOf, contactLinks, leafCount, routeOf } from '../content/index.ts'
import { useMedia } from '../app/hooks.ts'

const pointerSteps = [
  ['Drag', 'Rotate the 3D brain'],
  ['Hover', 'Preview any glowing neuron'],
  ['Click', 'Fly in and read details'],
  ['← →', 'Hop between neighbours'],
  ['/', 'Search projects & skills'],
] as const

const touchSteps = [
  ['Drag', 'Rotate the 3D brain'],
  ['Tap', 'Open a branch or neuron'],
  ['‹ ›', 'Hop between neighbours'],
  ['Close', 'Return to the whole brain'],
] as const

const HIGHLIGHTS = [
  { id: 'binder', label: 'Binder', sub: 'Current SWE Intern', sec: 'experience' },
  { id: 'nomos', label: 'Nomos', sub: 'RL · YC Hackathon', sec: 'projects' },
  { id: 'seqra', label: 'Seqra', sub: 'ML for Biology', sec: 'projects' },
  { id: 'palura', label: 'PALURA', sub: 'Shipped · 20+ Schools', sec: 'projects' },
  { id: 'cpslab', label: 'CPS Lab', sub: 'Rutgers Research', sec: 'research' },
] as const

const countLabel = (id: string) => {
  const n = leafCount(id)
  if (n === 0) return '4 links'
  return id === 'projects' || childrenOf(id).some((k) => childrenOf(k.id).length) ? `${n} projects` : `${n}`
}

/** The left-hand recruiter overview and interactive map of every branch. */
export function Guide({
  open,
  onToggle,
  onSearch,
}: {
  open: boolean
  onToggle: (open: boolean) => void
  onSearch: () => void
}) {
  const isTouch = useMedia('(hover: none), (max-width: 899px)')
  const steps = isTouch ? touchSteps : pointerSteps
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [copied, setCopied] = useState(false)

  const closeOnMobile = () => {
    if (matchMedia('(max-width: 899px)').matches) onToggle(false)
  }

  const toggleSection = (id: string) => {
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  const copyEmail = async () => {
    try {
      await navigator.clipboard.writeText('nityanth.maramreddy@gmail.com')
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      location.href = 'mailto:nityanth.maramreddy@gmail.com'
    }
  }

  return (
    <aside className="guide" data-open={open || undefined} aria-label="Portfolio overview and map">
      <button
        type="button"
        className="guide-tab"
        aria-expanded={open}
        aria-controls="guide-body"
        onClick={() => onToggle(!open)}
      >
        {open ? 'Hide overview' : 'Overview & map'}
      </button>

      <div id="guide-body" className="guide-body" hidden={!open} tabIndex={-1}>
        <div className="guide-identity">
          <h1 className="guide-title">Nityanth “Nitu” Maramreddy</h1>
          <p className="guide-sub">B.S. Computer Science &amp; B.A. Neuroscience · Rutgers ’28 · 3.91 GPA</p>
        </div>

        <p className="guide-who">
          Software engineer building LLM agents, multiagent RL environments, and ML for biology. Currently a software engineer
          intern at{' '}
          <a href={routeOf('binder')} onClick={closeOnMobile}>Binder</a> and undergraduate researcher at the{' '}
          <a href={routeOf('cpslab')} onClick={closeOnMobile}>Rutgers CPS Lab</a>.
        </p>

        <div className="guide-links">
          {contactLinks.map((l) => (
            <a
              key={l.label}
              href={l.url}
              {...(l.url.startsWith('mailto') ? {} : { target: '_blank', rel: 'noreferrer' })}
            >
              {l.label}
            </a>
          ))}
          <button type="button" className="guide-copy" onClick={copyEmail}>
            {copied ? 'Copied email ✓' : 'Copy email'}
          </button>
        </div>

        <h2>Start here · Highlights</h2>
        <div className="guide-highlights">
          {HIGHLIGHTS.map((h) => (
            <a
              key={h.id}
              href={routeOf(h.id)}
              className="highlight-pill"
              data-section={h.sec}
              onClick={closeOnMobile}
            >
              <span className="highlight-dot" aria-hidden="true" />
              <span className="highlight-name">{h.label}</span>
              <span className="highlight-sub">{h.sub}</span>
            </a>
          ))}
        </div>

        <h2>Explore all branches</h2>
        <ul className="guide-map">
          {childrenOf('root').map((s) => {
            const kids = childrenOf(s.id)
            const isOpen = !!expanded[s.id]
            return (
              <li key={s.id} data-section={s.id}>
                <div className="guide-map-row">
                  <span className="guide-map-dot" aria-hidden="true" />
                  <a className="guide-map-link" href={routeOf(s.id)} onClick={closeOnMobile}>
                    {s.id === 'connect' ? 'Contact' : s.title}
                  </a>
                  <span className="guide-map-count">{countLabel(s.id)}</span>
                  {kids.length > 0 ? (
                    <button
                      type="button"
                      className="guide-map-toggle"
                      aria-expanded={isOpen}
                      aria-label={isOpen ? `Collapse ${s.title}` : `Expand ${s.title}`}
                      onClick={() => toggleSection(s.id)}
                    >
                      {isOpen ? '−' : '+'}
                    </button>
                  ) : (
                    <span className="guide-map-arrow" aria-hidden="true">→</span>
                  )}
                </div>
                {kids.length > 0 && isOpen && (
                  <ul className="guide-map-sub">
                    {kids.map((k) => (
                      <li key={k.id}>
                        <a href={routeOf(k.id)} onClick={closeOnMobile}>{k.title}</a>
                        {childrenOf(k.id).length > 0 && <span>{leafCount(k.id)}</span>}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            )
          })}
        </ul>

        <h2>Controls</h2>
        <ul className="guide-steps">
          {steps.map(([k, v]) => (
            <li key={k}>
              <kbd>{k}</kbd> {v}
            </li>
          ))}
        </ul>

        <div className="guide-foot">
          <button
            type="button"
            className="guide-foot-btn"
            onClick={() => {
              closeOnMobile()
              onSearch()
            }}
          >
            Search by skill or project
          </button>
          <a href="#/index" onClick={closeOnMobile}>
            Full plain-text index
          </a>
        </div>
      </div>
    </aside>
  )
}
