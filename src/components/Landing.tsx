import { memo, type CSSProperties } from 'react'
import { childrenOf, contactLinks, get, nodes, routeOf, sectionOf } from '../content/index.ts'
import { featured, hero, proof, roles, statement, tools } from '../content/home.ts'

const BASE = import.meta.env.BASE_URL
const resume = contactLinks.find((l) => l.label === 'Résumé')
const others = contactLinks.filter((l) => l.label !== 'Résumé')

/** Mono label above a section title, Scale style. */
const Eyebrow = ({ n, children }: { n: string; children: string }) => (
  <p className="l-eyebrow"><span>{n}</span>{children}</p>
)

function Hero() {
  return (
    <section className="hero" aria-labelledby="hero-name">
      <div className="hero-copy">
        <p className="hero-kicker">{hero.kicker}</p>
        <h1 id="hero-name" className="hero-name">{hero.name}</h1>
        <p className="hero-line">{hero.line}</p>
        <p className="hero-now"><i aria-hidden="true" />{hero.now}</p>
        <div className="hero-cta">
          {resume && <a className="btn solid" href={resume.url} target="_blank" rel="noreferrer">Résumé</a>}
          {others.map((l) => (
            <a key={l.label} className="btn" href={l.url} target={l.url.startsWith('mailto') ? undefined : '_blank'} rel="noreferrer">
              {l.label}
            </a>
          ))}
        </div>
      </div>
      <p className="hero-hint" aria-hidden="true">Every neuron is a project. Drag the network, or click one.</p>
      <a className="hero-scroll" href="#/" onClick={(e) => { e.preventDefault(); document.getElementById('proof')?.scrollIntoView({ behavior: 'smooth' }) }}>
        Scroll <span aria-hidden="true">↓</span>
      </a>
    </section>
  )
}

function Proof() {
  return (
    <section id="proof" className="band proof" aria-label="Highlights" tabIndex={-1}>
      <p className="statement">
        {statement.split(' ').map((w, i, all) => (
          <span key={i} style={{ '--p': i / all.length } as CSSProperties}>{w} </span>
        ))}
      </p>
      <ul className="stats">
        {proof.map((p) => (
          <li key={p.id} className="reveal">
            <a href={routeOf(p.id)}>
              <strong>{p.value}</strong>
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
      <Eyebrow n="01">Experience</Eyebrow>
      <h2 id="exp-title" className="l-title reveal">Where I’ve shipped.</h2>
      <ol className="timeline">
        {roles.map((r) => {
          const inner = (
            <>
              <span className="t-when">{r.now && <i aria-label="current" />}{r.when}</span>
              <span className="t-org">{r.org}</span>
              <span className="t-role">{r.role} · {r.where}</span>
              <span className="t-line">{r.line}</span>
              {r.id && <span className="t-go" aria-hidden="true">→</span>}
            </>
          )
          return (
            <li key={r.org} className="reveal">
              {r.id ? <a href={routeOf(r.id)}>{inner}</a> : <div>{inner}</div>}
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
  return (
    <li className="card reveal" data-section="projects">
      <a href={routeOf(id)}>
        <div className="card-media">
          {shot ? (
            <div className="stack3d">
              <img src={BASE + shot.src} alt={shot.alt} loading="lazy" decoding="async" />
            </div>
          ) : (
            <div className="stack3d blank"><span>{n.title}</span></div>
          )}
        </div>
        <div className="card-body">
          <p className="card-status">{n.eyebrow}</p>
          <h3>{n.title}</h3>
          <p className="card-lead">{n.lead}</p>
          {n.outcome && <p className="card-outcome">{n.outcome}</p>}
          {n.recognition && <p className="card-award">{n.recognition}</p>}
          {n.stack && <p className="card-stack">{n.stack.slice(0, 4).join(' · ')}</p>}
        </div>
      </a>
    </li>
  )
}

// The workbench (assessments, ideas) stays in the atlas but off the home page.
const rest = nodes.filter((n) => n.kind === 'project' && n.parent !== 'workbench' && !featured.includes(n.id))

function Work() {
  return (
    <section id="work" className="band" aria-labelledby="work-title">
      <Eyebrow n="02">Selected work</Eyebrow>
      <h2 id="work-title" className="l-title reveal">Things I’ve built, and what they did.</h2>
      <p className="l-sub reveal">Every card says what the thing actually is: shipped, deployed, prototype, or simulation.</p>
      <ul className="cards">
        {featured.map((id) => <Card key={id} id={id} />)}
      </ul>
      <h3 className="l-minor">More projects</h3>
      <ul className="more-list">
        {rest.map((n) => (
          <li key={n.id} className="reveal">
            <a href={routeOf(n.id)}>
              <span className="m-title">{n.title}</span>
              <span className="m-lead">{n.lead}</span>
              <span className="m-status">{n.eyebrow}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Research() {
  const items = childrenOf('research')
  return (
    <section id="research" className="band" aria-labelledby="res-title">
      <Eyebrow n="03">Research</Eyebrow>
      <h2 id="res-title" className="l-title reveal">{get('research').lead}</h2>
      <ul className="research">
        {items.map((n) => (
          <li key={n.id} className="reveal" data-section={sectionOf(n.id)}>
            <a href={routeOf(n.id)}>
              <span className="r-eyebrow">{n.eyebrow}</span>
              <span className="r-title">{n.title}</span>
              <span className="r-lead">{n.lead}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Tools() {
  const row = tools.map((t) => <li key={t}>{t}</li>)
  return (
    <div className="marquee" aria-label="Tools I use">
      <ul>{row}</ul>
      <ul aria-hidden="true">{row}</ul>
    </div>
  )
}

function Explore() {
  return (
    <section className="band explore" aria-labelledby="explore-title">
      <Eyebrow n="04">The atlas</Eyebrow>
      <h2 id="explore-title" className="l-title reveal">Prefer to wander? It’s all one network.</h2>
      <p className="l-sub reveal">
        Projects, experience, research, and the things I do off duty are wired together by what they share.
      </p>
      <div className="hero-cta reveal">
        <a className="btn solid" href="#/" onClick={(e) => { e.preventDefault(); scrollTo({ top: 0, behavior: 'smooth' }) }}>Explore the network</a>
        <a className="btn" href="#/index">Everything as a list</a>
        <a className="btn" href={routeOf('story')}>My story</a>
        <a className="btn" href={routeOf('offduty')}>Off duty</a>
      </div>
    </section>
  )
}

function Contact() {
  const email = contactLinks.find((l) => l.label === 'Email')
  return (
    <footer id="contact" className="band contact" aria-labelledby="contact-title">
      <Eyebrow n="05">Contact</Eyebrow>
      <h2 id="contact-title" className="contact-title reveal">
        Building something that has to work? <em>Let’s talk.</em>
      </h2>
      {email && <a className="contact-mail" href={email.url}>{email.url.replace('mailto:', '')}</a>}
      <div className="hero-cta">
        {contactLinks.filter((l) => l !== email).map((l) => (
          <a key={l.label} className="btn" href={l.url} target="_blank" rel="noreferrer">{l.label} ↗</a>
        ))}
      </div>
      <p className="wordmark" aria-hidden="true">Nitu Maramreddy</p>
      <p className="fine">New Jersey & New York City · Rutgers New Brunswick</p>
    </footer>
  )
}

/** The scrolling page above the atlas: the fast path through everything. */
export const Landing = memo(function Landing() {
  return (
    <div className="landing">
      <Hero />
      <Proof />
      <Experience />
      <Tools />
      <Work />
      <Research />
      <Explore />
      <Contact />
    </div>
  )
})
