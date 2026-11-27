import { memo, useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react'
import { childrenOf, contactLinks, get, isLive, leafCount, linksOf, pathTo, routeOf, sectionOf, suggest, type AtlasNode, type Link } from '../content/index.ts'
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
}

const kindLabel: Record<AtlasNode['kind'], string> = {
  root: 'Whole network',
  section: 'Branch',
  group: 'Project group',
  project: 'Project',
  entry: 'Entry',
}

function NodeLinks({ items }: { items: AtlasNode[] }) {
  return (
    <ul className="rows">
      {items.map((n) => (
        <li key={n.id}>
          <a href={routeOf(n.id)} data-section={sectionOf(n.id)}>
            <span className="row-title">{n.title}</span>
            {n.lead && <span className="row-lead">{n.lead}</span>}
            <span className="row-meta">{childrenOf(n.id).length ? `${leafCount(n.id)} projects` : n.eyebrow}</span>
          </a>
        </li>
      ))}
    </ul>
  )
}

/** Live things first and filled; source and write ups follow. */
export function LinkButtons({ links }: { links: Link[] }) {
  return (
    <p className="actions">
      {links.map((l) => (
        <a key={l.url} className={isLive(l) ? 'live' : undefined} href={l.url} target={l.url.startsWith('mailto') ? undefined : '_blank'} rel="noreferrer">
          {l.label} <span aria-hidden="true">↗</span>
        </a>
      ))}
    </p>
  )
}

function Reading({ node }: { node: AtlasNode }) {
  const kids = childrenOf(node.id)
  return (
    <>
      {node.lead && <p className="lead">{node.lead}</p>}

      {node.links && <LinkButtons links={linksOf(node)} />}

      {node.visual && <Scene id={node.visual} />}
      {node.flow && <Flow steps={node.flow} />}

      {node.body?.map((p) => <p key={p}>{p}</p>)}

      {node.screens?.map((s) => (
        <figure className="figure shot" key={s.src}>
          <a href={`${import.meta.env.BASE_URL}${s.src}`} target="_blank" rel="noreferrer" title="Open full size">
            <img src={`${import.meta.env.BASE_URL}${s.src}`} alt={s.alt} loading="lazy" decoding="async" />
          </a>
          <figcaption>{s.caption}</figcaption>
        </figure>
      ))}

      {node.id === 'connect' &&
        (contactLinks.length ? (
          <LinkButtons links={contactLinks} />
        ) : (
          <p className="scope">Contact links aren’t up yet.</p>
        ))}

      {kids.length > 0 && (
        <section aria-label={`In ${node.title}`}>
          <h3>In this branch</h3>
          <NodeLinks items={kids} />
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
        {asked ? <>Nothing is filed under <code>{asked}</code>.</> : 'This link may be old or mistyped.'} Every entry is still
        reachable from the whole network or the index.
      </p>
      {near.length > 0 && (
        <section aria-label="Did you mean">
          <h3>Did you mean</h3>
          <NodeLinks items={near} />
        </section>
      )}
      <p className="actions"><a href="#/">Home</a><a href="#/index">Index</a></p>
    </>
  )
}

/** Every entry as a plain nested list: the atlas without the graph. */
function Outline({ id }: { id: string }) {
  const kids = childrenOf(id)
  if (!kids.length) return null
  return (
    <ul className="outline">
      {kids.map((n) => (
        <li key={n.id}>
          <a href={routeOf(n.id)}>{n.title}</a>
          {!childrenOf(n.id).length && n.lead && <span>: {n.lead}</span>}
          <Outline id={n.id} />
        </li>
      ))}
    </ul>
  )
}

/** Step to the neighbouring neuron on either side: siblings, in reading order. */
function Hop({ id }: { id: string }) {
  const { prev, next } = hops(id)
  if (!prev || !next) return null
  return (
    <nav className="hop" aria-label="Neighbouring entries">
      <a href={routeOf(prev)} aria-label={`Previous: ${get(prev).title}`}><span aria-hidden="true">‹</span> {get(prev).title}</a>
      <a href={routeOf(next)} aria-label={`Next: ${get(next).title}`}>{get(next).title} <span aria-hidden="true">›</span></a>
    </nav>
  )
}

export const Panel = memo(function Panel({ route, titleRef, onBack, full, onFull }: Props) {
  const node = get(route.id)
  const open = route.view !== 'node' || route.id !== 'root'
  // Each destination starts at the top, even when the sheet stays open between them.
  const sheet = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    sheet.current?.scrollTo(0, 0)
  }, [route.view, route.id])
  if (!open) return null

  const [status, title, body]: [string, string, ReactNode] =
    route.view === 'index'
      ? ['Every branch, group, project and role', 'Index', <><p className="lead">The same places as the network, as a plain list.</p><Outline id="root" /></>]
      : route.view === 'missing'
        ? ['Off the map', 'There’s nothing at this address', <Missing />]
        : [node.eyebrow ?? kindLabel[node.kind], node.title, <Reading node={node} />]

  const trail = route.view === 'node' ? pathTo(node.id).slice(0, -1) : []

  return (
    <aside ref={sheet} className="panel" aria-label="Reading view" data-section={route.view === 'node' ? sectionOf(node.id) : undefined}>
      <div className="panel-bar">
        <button type="button" onClick={onBack}><span aria-hidden="true">←</span> Back</button>
        {route.view === 'node' && <Hop id={node.id} />}
        <span>
          {full !== undefined && (
            <button type="button" aria-pressed={full} onClick={() => onFull(!full)}>
              {full ? 'Show network' : 'Full width'}
            </button>
          )}
          <a href="#/" aria-label="Close and return home">Close</a>
        </span>
      </div>
      {/* Keyed so each destination arrives fresh and starts at the top. */}
      <article key={route.view + route.id} className="reading">
        {trail.length > 0 && (
          <nav className="trail" aria-label="You are in">
            {trail.map((n) => <a key={n.id} href={routeOf(n.id)}>{n.title}</a>)}
          </nav>
        )}
        <h2 ref={titleRef} tabIndex={-1}>{title}</h2>
        <p className="status">{status}</p>
        {body}
      </article>
    </aside>
  )
})
