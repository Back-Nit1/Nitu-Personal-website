import { memo, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import {
  childrenOf,
  contactLinks,
  get,
  isLive,
  leafCount,
  linksOf,
  nodes,
  pathTo,
  relatedOf,
  routeOf,
  sectionOf,
  suggest,
  type AtlasNode,
  type Link,
} from '../content/index.ts'
import type { Route } from '../app/hooks.ts'
import { Flow, Scene } from './Visuals.tsx'
import { hops } from '../network/brain.ts'

interface Props {
  route: Route
  titleRef: RefObject<HTMLHeadingElement | null>
  onBack: () => void
  /** Wide screens only: whether the sheet fills the screen, and the switch for it. */
  full?: boolean
  onFull: (full: boolean) => void
  /** Opens QuickSearch pre-filtered to a skill/tag. */
  onSkillSearch: (skill: string) => void
}

const kindLabel: Record<AtlasNode['kind'], string> = {
  root: 'Whole network',
  section: 'Branch',
  group: 'Project group',
  project: 'Project',
  entry: 'Entry',
}

const allProjects = nodes.filter((n) => n.kind === 'project')
const featuredProjects = allProjects.filter((n) => n.featured)

function NodeLinks({ items, onSkillSearch }: { items: AtlasNode[]; onSkillSearch?: (s: string) => void }) {
  return (
    <ul className="rows">
      {items.map((n) => {
        const pills = [...(n.stack ?? []), ...(n.tags ?? [])].slice(0, 4)
        return (
          <li key={n.id}>
            <a href={routeOf(n.id)} data-section={sectionOf(n.id)}>
              <span className="row-head">
                <span className="row-title">{n.title}</span>
                {n.outcome && <span className="row-outcome">{n.outcome}</span>}
              </span>
              <span className="row-meta">
                {childrenOf(n.id).length ? `${leafCount(n.id)} projects` : n.eyebrow}
              </span>
              {n.lead && <span className="row-lead">{n.lead}</span>}
              {pills.length > 0 && (
                <span className="row-pills">
                  {pills.map((p) => (
                    <span
                      key={p}
                      className="mini-pill"
                      onClick={
                        onSkillSearch
                          ? (e) => {
                              e.preventDefault()
                              onSkillSearch(p)
                            }
                          : undefined
                      }
                    >
                      {p}
                    </span>
                  ))}
                </span>
              )}
            </a>
          </li>
        )
      })}
    </ul>
  )
}

/** Live things first and filled; source and write ups follow. */
export function LinkButtons({ links }: { links: Link[] }) {
  return (
    <p className="actions">
      {links.map((l) => (
        <a
          key={l.url}
          className={isLive(l) ? 'live' : undefined}
          href={l.url}
          target={l.url.startsWith('mailto') ? undefined : '_blank'}
          rel="noreferrer"
        >
          {l.label} <span aria-hidden="true">↗</span>
        </a>
      ))}
    </p>
  )
}

function ProjectsDirectory({ onSkillSearch }: { onSkillSearch: (skill: string) => void }) {
  const [filter, setFilter] = useState('')
  const q = filter.trim().toLowerCase()
  const matched = useMemo(() => {
    if (!q) return []
    return allProjects.filter((n) => {
      const hay = [
        n.title,
        n.eyebrow,
        n.lead,
        n.outcome,
        n.recognition,
        ...(n.stack ?? []),
        ...(n.tags ?? []),
        ...(n.body ?? []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      return hay.includes(q)
    })
  }, [q])

  return (
    <>
      <div className="inline-filter">
        <input
          type="search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter 20 projects by name or tech (Python, JAX, PyTorch, TypeScript, RL)..."
          aria-label="Filter projects by name or technology"
        />
        {filter && (
          <button type="button" className="inline-filter-clear" onClick={() => setFilter('')}>
            Clear
          </button>
        )}
      </div>

      {q ? (
        <section aria-label="Matching projects">
          <h3>
            {matched.length} {matched.length === 1 ? 'project' : 'projects'} matching “{filter}”
          </h3>
          {matched.length > 0 ? (
            <NodeLinks items={matched} onSkillSearch={onSkillSearch} />
          ) : (
            <p className="scope">No projects matched. Try Python, JAX, PyTorch, Unity, TypeScript, or Agents.</p>
          )}
        </section>
      ) : (
        <section aria-label="Flagship projects">
          <h3>Flagship projects · Start here</h3>
          <NodeLinks items={featuredProjects} onSkillSearch={onSkillSearch} />
        </section>
      )}
    </>
  )
}

function ContactBlock() {
  const [copied, setCopied] = useState(false)
  const email = 'nityanth.maramreddy@gmail.com'

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(email)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      location.href = `mailto:${email}`
    }
  }

  return (
    <div className="contact-box">
      <div className="contact-email-row">
        <div>
          <span className="contact-label">Direct email</span>
          <a className="contact-address" href={`mailto:${email}`}>
            {email}
          </a>
        </div>
        <button type="button" className="copy-btn" onClick={handleCopy}>
          {copied ? 'Copied ✓' : 'Copy email'}
        </button>
      </div>
      {contactLinks.length > 0 ? (
        <LinkButtons links={contactLinks} />
      ) : (
        <p className="scope">Contact links aren’t up yet.</p>
      )}
    </div>
  )
}

function Reading({ node, onSkillSearch }: { node: AtlasNode; onSkillSearch: (skill: string) => void }) {
  const kids = childrenOf(node.id)
  const related = relatedOf(node.id)
    .map((id) => get(id))
    .filter((n) => n.kind !== 'root')
  const pills = [...(node.stack ?? []), ...(node.tags ?? [])]
  const hasSummary = !!(node.outcome || node.recognition || node.contribution)

  return (
    <>
      {node.lead && <p className="lead">{node.lead}</p>}

      {hasSummary && (
        <div className="recruiter-card" data-section={sectionOf(node.id)}>
          {node.outcome && (
            <div className="rc-block">
              <span className="rc-label">Outcome &amp; scale</span>
              <strong className="rc-value">{node.outcome}</strong>
              {node.context && <span className="rc-context">{node.context}</span>}
            </div>
          )}
          {node.recognition && (
            <div className="rc-block">
              <span className="rc-label">Recognition</span>
              <strong className="rc-value">{node.recognition}</strong>
            </div>
          )}
          {node.contribution && (
            <div className="rc-block">
              <span className="rc-label">Role &amp; contribution</span>
              <span className="rc-text">{node.contribution}</span>
            </div>
          )}
        </div>
      )}

      {pills.length > 0 && (
        <div className="stack-row" role="group" aria-label="Technologies and topics">
          {pills.map((p) => (
            <button
              key={p}
              type="button"
              className="skill-pill"
              title={`Find all entries related to ${p}`}
              onClick={() => onSkillSearch(p)}
            >
              {p}
            </button>
          ))}
        </div>
      )}

      {node.links && <LinkButtons links={linksOf(node)} />}

      {node.id === 'connect' && <ContactBlock />}

      {node.visual && <Scene id={node.visual} />}
      {node.flow && <Flow steps={node.flow} />}

      {node.body?.map((p) => (
        <p key={p}>{p}</p>
      ))}

      {node.details && node.details.length > 0 && (
        <section className="details-section" aria-label="Technical details and evidence">
          <h3>Technical details &amp; evidence</h3>
          <ul className="details-list">
            {node.details.map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
        </section>
      )}

      {node.screens?.map((s) => (
        <figure className="figure shot" key={s.src}>
          <a
            href={`${import.meta.env.BASE_URL}${s.src}`}
            target="_blank"
            rel="noreferrer"
            title="Open full size"
            aria-label={`Open full-size image: ${s.alt}`}
          >
            <img src={`${import.meta.env.BASE_URL}${s.src}`} alt={s.alt} loading="lazy" decoding="async" />
          </a>
          <figcaption>{s.caption}</figcaption>
        </figure>
      ))}

      {node.id === 'projects' && <ProjectsDirectory onSkillSearch={onSkillSearch} />}

      {kids.length > 0 && (
        <section aria-label={`In ${node.title}`}>
          <h3>{node.id === 'projects' ? 'Browse by group' : 'In this branch'}</h3>
          <NodeLinks items={kids} onSkillSearch={onSkillSearch} />
        </section>
      )}

      {related.length > 0 && (
        <section aria-label="Connected entries">
          <h3>Connected neurons</h3>
          <div className="related-grid">
            {related.map((r) => (
              <a key={r.id} href={routeOf(r.id)} className="related-card" data-section={sectionOf(r.id)}>
                <span className="related-title">{r.title}</span>
                <span className="related-meta">{r.outcome ?? r.eyebrow}</span>
              </a>
            ))}
          </div>
        </section>
      )}
    </>
  )
}

/** A dead address: say what was asked for and offer the nearest real places. */
function Missing() {
  const asked = location.hash.replace(/^#\/?/, '')
  const near = suggest(asked)
  return (
    <>
      <p className="lead">
        {asked ? (
          <>
            Nothing is filed under <code>{asked}</code>.
          </>
        ) : (
          'This link may be old or mistyped.'
        )}{' '}
        Every entry is still reachable from the whole network or the index.
      </p>
      {near.length > 0 && (
        <section aria-label="Did you mean">
          <h3>Did you mean</h3>
          <NodeLinks items={near} />
        </section>
      )}
      <p className="actions">
        <a href="#/">Home</a>
        <a href="#/index">Index</a>
      </p>
    </>
  )
}

/** Every entry as a scannable, filterable plain nested list. */
function IndexView({ onSkillSearch }: { onSkillSearch: (skill: string) => void }) {
  const [filter, setFilter] = useState('')
  const q = filter.trim().toLowerCase()

  const matches = (n: AtlasNode): boolean => {
    if (!q) return true
    const hay = [
      n.title,
      n.eyebrow,
      n.lead,
      n.outcome,
      n.recognition,
      ...(n.stack ?? []),
      ...(n.tags ?? []),
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
    if (hay.includes(q)) return true
    return childrenOf(n.id).some(matches)
  }

  function Outline({ id }: { id: string }) {
    const kids = childrenOf(id).filter(matches)
    if (!kids.length) return null
    return (
      <ul className="outline">
        {kids.map((n) => {
          const pills = [...(n.stack ?? []), ...(n.tags ?? [])].slice(0, 4)
          const isLeaf = !childrenOf(n.id).length
          return (
            <li key={n.id} data-section={sectionOf(n.id)}>
              <div className="outline-row">
                <a href={routeOf(n.id)}>{n.title}</a>
                {n.outcome && <span className="outline-outcome">{n.outcome}</span>}
                {isLeaf && n.eyebrow && <span className="outline-meta">{n.eyebrow}</span>}
              </div>
              {isLeaf && n.lead && <p className="outline-lead">{n.lead}</p>}
              {isLeaf && pills.length > 0 && (
                <div className="outline-pills">
                  {pills.map((p) => (
                    <button key={p} type="button" className="mini-pill" onClick={() => onSkillSearch(p)}>
                      {p}
                    </button>
                  ))}
                </div>
              )}
              <Outline id={n.id} />
            </li>
          )
        })}
      </ul>
    )
  }

  return (
    <>
      <p className="lead">
        Every role, project, research lab, and contact link in one scannable list — complete with outcomes and tech stacks.
      </p>
      <div className="inline-filter">
        <input
          type="search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter entire portfolio by keyword or skill (PyTorch, JAX, React, RL)..."
          aria-label="Filter portfolio index"
        />
        {filter && (
          <button type="button" className="inline-filter-clear" onClick={() => setFilter('')}>
            Clear
          </button>
        )}
      </div>
      <Outline id="root" />
    </>
  )
}

/** Step to the neighbouring neuron on either side: siblings, in reading order. */
function Hop({ id }: { id: string }) {
  const { prev, next } = hops(id)
  if (!prev || !next) return null
  // When a group has only 2 siblings, prev and next are identical; show a single clean hop link.
  if (prev === next) {
    return (
      <nav className="hop" aria-label="Sibling entry">
        <a href={routeOf(next)} aria-label={`Next: ${get(next).title}`}>
          {get(next).title} <span aria-hidden="true">›</span>
        </a>
      </nav>
    )
  }
  return (
    <nav className="hop" aria-label="Neighbouring entries">
      <a href={routeOf(prev)} aria-label={`Previous: ${get(prev).title}`}>
        <span aria-hidden="true">‹</span> {get(prev).title}
      </a>
      <a href={routeOf(next)} aria-label={`Next: ${get(next).title}`}>
        {get(next).title} <span aria-hidden="true">›</span>
      </a>
    </nav>
  )
}

export const Panel = memo(function Panel({ route, titleRef, onBack, full, onFull, onSkillSearch }: Props) {
  const node = get(route.id)
  const open = route.view !== 'node' || route.id !== 'root'
  const sheet = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    sheet.current?.scrollTo(0, 0)
  }, [route.view, route.id])
  if (!open) return null

  const [status, title, body]: [string, string, ReactNode] =
    route.view === 'index'
      ? [
          'Complete portfolio overview · 20 projects, 6 roles, 5 research entries',
          'Index',
          <IndexView onSkillSearch={onSkillSearch} />,
        ]
      : route.view === 'missing'
        ? ['Off the map', 'There’s nothing at this address', <Missing />]
        : [
            node.eyebrow ?? kindLabel[node.kind],
            node.id === 'connect' ? 'Contact' : node.title,
            <Reading node={node} onSkillSearch={onSkillSearch} />,
          ]

  const trail = route.view === 'node' ? pathTo(node.id).slice(0, -1) : []

  return (
    <aside
      ref={sheet}
      className="panel"
      aria-label="Reading view"
      data-section={route.view === 'node' ? sectionOf(node.id) : undefined}
    >
      <div className="panel-bar">
        <button type="button" onClick={onBack}>
          <span aria-hidden="true">←</span> Back
        </button>
        {route.view === 'node' && <Hop id={node.id} />}
        <span className="panel-bar-right">
          {full !== undefined && (
            <button type="button" aria-pressed={full} onClick={() => onFull(!full)}>
              {full ? 'Show brain' : 'Full width'}
            </button>
          )}
          <a href="#/" aria-label="Close and return to whole brain">
            Close
          </a>
        </span>
      </div>

      <article key={route.view + route.id} className="reading">
        {trail.length > 0 && (
          <nav className="trail" aria-label="Breadcrumb">
            {trail.map((n) => (
              <a key={n.id} href={routeOf(n.id)}>
                {n.kind === 'root' ? 'Home' : n.title}
              </a>
            ))}
            <span aria-current="page">{node.id === 'connect' ? 'Contact' : node.title}</span>
          </nav>
        )}
        <h2 ref={titleRef} tabIndex={-1}>
          {title}
        </h2>
        <p className="status">{status}</p>
        {body}
      </article>
    </aside>
  )
})
