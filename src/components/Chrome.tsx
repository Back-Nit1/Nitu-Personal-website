import type { MouseEvent } from 'react'
import { contactLinks, pathTo, routeOf } from '../content/index.ts'
import type { Route } from '../app/hooks.ts'

const resume = contactLinks.find((l) => l.label === 'Résumé')

/** In-page targets. Hashes are routes here, so these scroll instead of linking. */
const sections = [
  ['experience', 'Experience'],
  ['work', 'Work'],
  ['research', 'Research'],
  ['contact', 'Contact'],
] as const

function jump(e: MouseEvent, id: string) {
  e.preventDefault()
  const go = () => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' })
  // From inside the atlas, return home first, then scroll once the page is back.
  if (location.hash && location.hash !== '#/') {
    location.hash = '#/'
    requestAnimationFrame(() => requestAnimationFrame(go))
  } else go()
}

export function Header() {
  return (
    <header className="head">
      <a className="identity" href="#/" aria-label="Nityanth Maramreddy, home">
        <span className="mono-mark" aria-hidden="true">nm<i>.</i></span>
        <span className="head-name">Nityanth Maramreddy</span>
      </a>
      <nav className="head-nav" aria-label="Sections">
        {sections.map(([id, label]) => (
          <a key={id} href="#/" onClick={(e) => jump(e, id)}>{label}</a>
        ))}
        {resume && <a className="btn solid small" href={resume.url} target="_blank" rel="noreferrer">Résumé</a>}
      </nav>
    </header>
  )
}

export function Footer({ route }: { route: Route }) {
  const trail = route.view === 'node' ? pathTo(route.id) : pathTo('root')
  const extra = route.view === 'index' ? 'Index' : route.view === 'missing' ? 'Off the map' : null
  return (
    <footer className="foot">
      <nav className="crumbs" aria-label="Breadcrumb">
        <ol>
          {trail.map((n, i) => {
            const here = i === trail.length - 1 && !extra
            const label = n.kind === 'root' ? 'Home' : n.title
            return (
              <li key={n.id}>
                {here ? <span aria-current="page">{label}</span> : <a href={routeOf(n.id)}>{label}</a>}
              </li>
            )
          })}
          {extra && <li><span aria-current="page">{extra}</span></li>}
        </ol>
      </nav>
      <a className="index-link" href="#/index">Index</a>
    </footer>
  )
}
