import { memo, useEffect, useRef, type CSSProperties } from 'react'
import { childrenOf, contactLinks, get, linksOf, nodes, routeOf, sectionOf } from '../content/index.ts'
import { facts, featured, hero, proof, roles, statement, statementTitle } from '../content/home.ts'
import { LinkButtons } from './Panel.tsx'

const BASE = import.meta.env.BASE_URL
const resume = contactLinks.find((l) => l.label === 'Résumé')
const email = contactLinks.find((l) => l.label === 'Email')
const others = contactLinks.filter((l) => l !== resume && l !== email)
const current = roles.filter((r) => r.now)
const external = (url: string) => (url.startsWith('mailto') || url.startsWith('/') ? {} : { target: '_blank', rel: 'noreferrer' })

/** Counts up once when it comes into view (Magic UI's number ticker, without a motion library). */
function Ticker({ value }: { value: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const el = ref.current
    const n = Number(value)
    if (!el || !Number.isFinite(n) || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    el.textContent = '0'
    let raf = 0
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return
        io.disconnect()
        const t0 = performance.now()
        const tick = (t: number) => {
          const p = Math.min(1, (t - t0) / 1600)
          el.textContent = String(Math.round(n * (1 - 2 ** (-10 * p))))
          if (p < 1) raf = requestAnimationFrame(tick)
        }
        raf = requestAnimationFrame(tick)
      },
      { threshold: 0.6 },
    )
    io.observe(el)
    return () => {
      io.disconnect()
      cancelAnimationFrame(raf)
      el.textContent = value
    }
  }, [value])
  return (
    <strong>
      <span ref={ref} aria-hidden="true">{value}</span>
      <span className="sr-only">{value}</span>
    </strong>
  )
}

function Hero() {
  return (
    <section className="hero" aria-labelledby="hero-name">
      <div className="hero-copy">
        <p className="hero-hint">Tap a glowing neuron in the brain above to fly in, or scroll for the short version.</p>
        <h1 id="hero-name" className="hero-name">{hero.name}</h1>
        <p className="hero-role">{hero.role}</p>
        <p className="hero-line">{hero.line}</p>
        <ul className="hero-now" aria-label="Current positions">
          {current.map((r) => (
            <li key={r.org}>
              <a href={routeOf(r.id!)}>
                <i aria-hidden="true" />
                {r.role}, {r.org}
              </a>
            </li>
          ))}
        </ul>
        <div className="hero-cta">
          {resume && <a className="btn solid" href={resume.url} target="_blank" rel="noreferrer">Open résumé</a>}
          {email && <a className="btn" href={email.url}>Email</a>}
          {others.map((l) => (
            <a key={l.label} className="btn" href={l.url} {...external(l.url)}>{l.label}</a>
          ))}
        </div>
      </div>
    </section>
  )
}

function About() {
  return (
    <section id="proof" className="band about" aria-labelledby="about-title" tabIndex={-1}>
      <h2 id="about-title" className="l-title reveal">{statementTitle}</h2>
      <div className="about-grid">
        <dl className="facts-side">
          {facts.map(([k, v]) => (
            <div key={k} className="reveal">
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        <p className="statement">
          {statement.split(' ').map((w, i, all) => (
            <span key={i} style={{ '--p': i / all.length } as CSSProperties}>{w} </span>
          ))}
        </p>
      </div>
      <ul className="stats" aria-label="Outcomes">
        {proof.map((p, i) => (
          <li key={p.id} className="reveal" style={{ '--i': i } as CSSProperties}>
            <a href={routeOf(p.id)} data-section={sectionOf(p.id)}>
              <Ticker value={p.value} />
              <span>{p.label}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Experience() {
  return (
    <section id="experience" className="band" aria-labelledby="exp-title">
      <h2 id="exp-title" className="l-title reveal">Experience</h2>
      <p className="l-sub reveal">
        Newest first. Each row opens the full story.
      </p>
      <ol className="timeline">
        {roles.map((r) => {
          const inner = (
            <>
              <span className="t-when">{r.now && <i aria-label="Current" />}{r.when}</span>
              <span className="t-org">{r.org}</span>
              <span className="t-role">{r.role}, {r.where}</span>
              <span className="t-line">{r.line}</span>
            </>
          )
          return (
            <li key={r.org} className="reveal">
              {r.id ? <a href={routeOf(r.id)} data-section="experience">{inner}</a> : <div>{inner}</div>}
            </li>
          )
        })}
      </ol>
    </section>
  )
}

function Card({ id }: { id: string }) {
  const n = get(id)
  const shot = n.screens?.[0]
  const links = linksOf(n)
  return (
    <li className="card reveal" data-section="projects">
      <div className="card-media">
        {shot ? (
          <img src={BASE + shot.src} alt={shot.alt} loading="lazy" decoding="async" />
        ) : (
          <span className="card-figure">{n.outcome}</span>
        )}
      </div>
      <div className="card-body">
        <h3>
          {/* The title's link covers the whole card; the link buttons sit above it. */}
          <a href={routeOf(id)}>{n.title}</a>
        </h3>
        <p className="card-status">{n.eyebrow}</p>
        <p className="card-lead">{n.lead}</p>
        {n.outcome && shot && <p className="card-outcome">{n.outcome}</p>}
        {n.recognition && <p className="card-award">{n.recognition}</p>}
        {links.length > 0 && <LinkButtons links={links} />}
      </div>
    </li>
  )
}

// The workbench (assessments, ideas) stays in the atlas but off the home page.
const rest = nodes.filter((n) => n.kind === 'project' && n.parent !== 'workbench' && !featured.includes(n.id))
const projectCount = nodes.filter((n) => n.kind === 'project').length

function Work() {
  return (
    <section id="work" className="band" aria-labelledby="work-title">
      <h2 id="work-title" className="l-title reveal">Selected work</h2>
      <p className="l-sub reveal">Each project says what it actually is: shipped, deployed, prototype, or simulation.</p>
      <ul className="cards">
        {featured.map((id) => <Card key={id} id={id} />)}
      </ul>
      <h3 className="l-minor reveal">More projects</h3>
      <ul className="ledger">
        {rest.map((n) => {
          const shot = n.screens?.[0]
          return (
            <li key={n.id} className="reveal">
              <a href={routeOf(n.id)}>
                <span className="m-title">{n.title}</span>
                <span className="m-lead">{n.lead}</span>
                <span className="m-status">{n.eyebrow}</span>
              </a>
              {shot && <img className="m-peek" src={BASE + shot.src} alt="" loading="lazy" decoding="async" />}
            </li>
          )
        })}
      </ul>
      <p className="more-ways reveal">
        <a href="#/index">All {projectCount} projects as a list</a>
        <a href="#/" onClick={(e) => { e.preventDefault(); scrollTo({ top: 0, behavior: 'smooth' }) }}>Back to the network</a>
      </p>
    </section>
  )
}

function Research() {
  return (
    <section id="research" className="band" aria-labelledby="res-title">
      <h2 id="res-title" className="l-title reveal">Research</h2>
      <p className="l-sub reveal">{get('research').lead}</p>
      <ul className="research">
        {childrenOf('research').map((n) => (
          <li key={n.id} className="reveal" data-section="research">
            <a href={routeOf(n.id)}>
              <span className="r-title">{n.title}</span>
              <span className="r-lead">{n.lead}</span>
              <span className="r-meta">{n.eyebrow}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Contact() {
  const connect = get('connect')
  return (
    <footer id="contact" className="band contact" aria-labelledby="contact-title">
      <h2 id="contact-title" className="l-title reveal">Contact</h2>
      <p className="l-sub reveal">{connect.body?.[0]}</p>
      {email && <a className="contact-mail reveal" href={email.url}>{email.url.replace('mailto:', '')}</a>}
      <div className="hero-cta reveal">
        {resume && <a className="btn solid" href={resume.url} target="_blank" rel="noreferrer">Open résumé</a>}
        {others.map((l) => (
          <a key={l.label} className="btn" href={l.url} {...external(l.url)}>{l.label}</a>
        ))}
      </div>
      <div className="fine">
        <p>{connect.body?.[1]}</p>
        <p className="fine-links">
          <a href={routeOf('story')}>My story</a>
          <a href={routeOf('offduty')}>Off duty</a>
          <a href="#/index">Index</a>
        </p>
      </div>
    </footer>
  )
}

/** The scrolling page above the atlas: the fast path through everything. */
export const Landing = memo(function Landing() {
  return (
    <div className="landing">
      <Hero />
      <About />
      <Experience />
      <Work />
      <Research />
      <Contact />
    </div>
  )
})
