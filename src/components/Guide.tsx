import { childrenOf, contactLinks, leafCount, routeOf } from '../content/index.ts'

const pointer = [
  ['Drag', 'to turn the brain'],
  ['Hover', 'a glowing neuron to preview it'],
  ['Click', 'to fly in and read it'],
  ['← →', 'to hop to its neighbours'],
  ['Esc', 'to fly back out'],
] as const
const touch = [
  ['Drag', 'to turn the brain'],
  ['Tap', 'a glowing neuron to fly in and read it'],
  ['‹ ›', 'at the top of a page to hop to its neighbours'],
  ['Close', 'to fly back out'],
] as const
const steps = matchMedia('(hover: none)').matches ? touch : pointer

const count = (id: string) => {
  const n = leafCount(id)
  return id === 'projects' || childrenOf(id).some((k) => childrenOf(k.id).length) ? `${n} projects` : `${n}`
}

/** The tab that explains the brain and maps every part of it. */
export function Guide({ open, onToggle }: { open: boolean; onToggle: (open: boolean) => void }) {
  const close = () => {
    // On a phone the guide covers the brain; get it out of the way once a place is chosen.
    if (matchMedia('(max-width: 899px)').matches) onToggle(false)
  }
  return (
    <aside className="guide" data-open={open || undefined} aria-label="Guide">
      <button type="button" className="guide-tab" aria-expanded={open} aria-controls="guide-body" onClick={() => onToggle(!open)}>
        {open ? 'Hide guide' : 'Guide'}
      </button>
      <div id="guide-body" className="guide-body" hidden={!open} tabIndex={-1}>
        <p className="guide-who">
          AI engineer studying computer science and neuroscience at Rutgers, class of 2028. Now a software engineer intern at{' '}
          <a href={routeOf('binder')} onClick={close}>Binder</a> and an undergraduate researcher at the{' '}
          <a href={routeOf('cpslab')} onClick={close}>Rutgers Cyber Physical Systems Lab</a>.
        </p>
        <p className="guide-links">
          {contactLinks.map((l) => (
            <a
              key={l.label}
              className={l.label === 'Résumé' ? 'btn solid small' : 'btn small'}
              href={l.url}
              {...(l.url.startsWith('mailto') ? {} : { target: '_blank', rel: 'noreferrer' })}
            >
              {l.label}
            </a>
          ))}
        </p>

        <h2>How to read the brain</h2>
        <ul className="guide-steps">
          {steps.map(([k, v]) => (
            <li key={k}><kbd>{k}</kbd> {v}</li>
          ))}
        </ul>

        <h2>Map</h2>
        <ul className="guide-map">
          {childrenOf('root').map((s) => (
            <li key={s.id} data-section={s.id}>
              <details>
                <summary>
                  <a href={routeOf(s.id)} onClick={close}>{s.title}</a>
                  <span>{count(s.id)}</span>
                </summary>
                <ul>
                  {childrenOf(s.id).map((k) => (
                    <li key={k.id}>
                      <a href={routeOf(k.id)} onClick={close}>{k.title}</a>
                      {childrenOf(k.id).length > 0 && <span>{leafCount(k.id)}</span>}
                    </li>
                  ))}
                </ul>
              </details>
            </li>
          ))}
        </ul>
        <p className="guide-foot"><a href="#/index" onClick={close}>Everything as a plain list</a></p>
      </div>
    </aside>
  )
}
