import { contactLinks, routeOf, sectionOf } from '../content/index.ts'
import type { Route } from '../app/hooks.ts'

const resume = contactLinks.find((l) => l.label === 'Résumé')

/** Primary portfolio destinations, always one click away on every route and viewport. */
const sections = [
  ['experience', 'Experience'],
  ['projects', 'Projects'],
  ['research', 'Research'],
  ['story', 'Story'],
  ['connect', 'Contact'],
] as const

export function Header({ route, onSearch }: { route: Route; onSearch: () => void }) {
  const activeSec = route.view === 'node' && route.id !== 'root' ? sectionOf(route.id) : undefined

  return (
    <header className="head">
      <div className="head-top">
        <a className="head-brand" href="#/" aria-current={route.view === 'node' && route.id === 'root' ? 'page' : undefined}>
          <span className="head-name">Nityanth Maramreddy</span>
          <span className="head-role">Software Engineer · Rutgers CS &amp; Neuroscience ’28</span>
        </a>
        <div className="head-actions">
          <button
            type="button"
            className="head-search"
            onClick={onSearch}
            aria-label="Search projects, roles, and skills"
          >
            <span aria-hidden="true">⌕</span>
            <span className="head-search-label">Search</span>
            <kbd aria-hidden="true">/</kbd>
          </button>
          {resume && (
            <a className="btn" href={resume.url} target="_blank" rel="noreferrer">
              Résumé
            </a>
          )}
        </div>
      </div>

      <nav className="head-nav" aria-label="Primary sections">
        {sections.map(([id, label]) => {
          const current = activeSec === id
          return (
            <a
              key={id}
              href={routeOf(id)}
              data-section={id}
              data-current={current || undefined}
              aria-current={current ? 'page' : undefined}
            >
              {label}
            </a>
          )
        })}
        <a
          href="#/index"
          data-current={route.view === 'index' || undefined}
          aria-current={route.view === 'index' ? 'page' : undefined}
        >
          Index
        </a>
      </nav>
    </header>
  )
}
