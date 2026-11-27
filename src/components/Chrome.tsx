import { contactLinks, pathTo, routeOf } from '../content/index.ts'
import type { Route } from '../app/hooks.ts'

const resume = contactLinks.find((l) => l.label === 'Résumé')

/** The branches a visitor most often wants, one click into the brain. */
const sections = [
  ['experience', 'Experience'],
  ['projects', 'Projects'],
  ['research', 'Research'],
  ['connect', 'Contact'],
] as const

export function Header() {
  return (
    <header className="head">
      {/* The page is named for screen readers and search; on screen the brain is the title. */}
      <h1 className="sr-only">Nityanth Maramreddy, AI engineer</h1>
      <nav className="head-nav" aria-label="Sections">
        {sections.map(([id, label]) => (
          <a key={id} href={routeOf(id)}>{label}</a>
        ))}
        {resume && <a className="btn" href={resume.url} target="_blank" rel="noreferrer">Résumé</a>}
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
