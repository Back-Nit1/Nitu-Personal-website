import { useCallback, useEffect, useRef, useState } from 'react'
import { get, routeOf } from '../content/index.ts'
import { Network } from '../network/Network.tsx'
import { Header, Footer } from '../components/Chrome.tsx'
import { Panel } from '../components/Panel.tsx'
import { Landing } from '../components/Landing.tsx'
import { useMedia, useRoute, useSize } from './hooks.ts'

export function App() {
  const route = useRoute()
  // Wide: the reading panel sits beside the graph. Otherwise it covers the screen as a sheet.
  const wide = useMedia('(min-width: 900px)')
  const portrait = useMedia('(max-width: 719px)')

  const stageRef = useRef<HTMLDivElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const { w, h } = useSize(stageRef)

  const { id, view, depth } = route
  const open = view !== 'node' || id !== 'root'
  const panelW = Math.round(Math.min(560, Math.max(400, w * 0.38)))
  // At home the network shares the first screen with the introduction, so it frames itself beside it.
  const copyW = Math.min(620, w * 0.46)
  const rect = open
    ? { x: 0, y: 0, w: wide ? w - panelW - 12 : w, h }
    : wide
      ? { x: copyW, y: 64, w: w - copyW, h: h - 96 }
      : { x: 0, y: 56, w, h: Math.max(240, h * 0.42) }

  const parent = view === 'node' ? get(id).parent : 'root'

  // Back retraces the visitor's own steps; with none behind them, it climbs one level.
  const onBack = useCallback(() => {
    if (depth > 0) history.back()
    else location.hash = routeOf(parent ?? 'root')
  }, [depth, parent])

  // `#/resume` is a guessable address: hand over the PDF.
  useEffect(() => {
    if (/^#\/r[eé]sum[eé]\/?$/i.test(decodeURIComponent(location.hash))) location.replace('/resume.pdf')
  }, [route])

  // Escape climbs one level and never traps.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !open || e.defaultPrevented) return
      location.hash = routeOf(parent ?? 'root')
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [open, parent])

  // The home page keeps its place underneath while something is open: lock its scroll, don't reset it.
  useEffect(() => {
    document.documentElement.toggleAttribute('data-open', open)
  }, [open])

  // Focus follows the visitor: into the reading view on arrival, back to what they clicked on return.
  const trigger = useRef<Element | null>(null)
  const wasOpen = useRef(open)
  useEffect(() => {
    if (open) {
      if (!wasOpen.current) trigger.current = document.activeElement
      titleRef.current?.focus({ preventScroll: true })
    } else if (wasOpen.current && trigger.current instanceof HTMLElement && trigger.current.isConnected) {
      trigger.current.focus({ preventScroll: true })
    }
    wasOpen.current = open
  }, [view, id, open])

  // Once the introduction scrolls away, the network behind it rests.
  const [asleep, setAsleep] = useState(false)
  useEffect(() => {
    const hero = document.querySelector('.hero')
    if (!hero) return
    const io = new IntersectionObserver(([e]) => setAsleep(!e.isIntersecting), { threshold: 0.04 })
    io.observe(hero)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    const name = view === 'index' ? 'Index' : view === 'missing' ? 'Not found' : id === 'root' ? null : get(id).title
    document.title = (name ? `${name} · ` : '') + 'Nityanth Maramreddy | AI engineer, Rutgers CS & Neuroscience'
  }, [view, id])

  const announce =
    view === 'index' ? 'Index' : view === 'missing' ? 'Page not found' : id === 'root' ? 'Home' : get(id).title

  return (
    <div className="app" data-open={open || undefined} style={{ '--panel-w': `${panelW}px` } as React.CSSProperties}>
      <a
        className="skip"
        href="#/"
        onClick={(e) => {
          e.preventDefault()
          ;(open ? titleRef.current : document.getElementById('proof'))?.focus()
        }}
      >
        Skip to content
      </a>
      <Header />
      <div className="atlas" data-asleep={(asleep && !open) || undefined}>
        <div className="stage" ref={stageRef}>
          <Network active={id} compact={!wide} portrait={portrait} w={w} h={h} rect={rect} />
        </div>
        <div id="reading">
          <Panel route={route} titleRef={titleRef} onBack={onBack} />
        </div>
        {open && wide && (
          <div id="sections">
            <Footer route={route} />
          </div>
        )}
      </div>
      <main className="main" inert={open}>
        <Landing />
      </main>
      <p className="sr-only" aria-live="polite">{announce}</p>
    </div>
  )
}
