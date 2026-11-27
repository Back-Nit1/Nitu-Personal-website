import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { get, routeOf } from '../content/index.ts'
import { Network } from '../network/Network.tsx'
import { hops } from '../network/brain.ts'
import { Header, Footer } from '../components/Chrome.tsx'
import { Panel } from '../components/Panel.tsx'
import { Guide } from '../components/Guide.tsx'
import { useMedia, useRoute, useSize } from './hooks.ts'

// The 3D brain loads on its own, after the page; without WebGL the flat network stands in.
const Brain = lazy(() => import('../network/Brain.tsx'))
const webgl = (() => {
  try {
    return !!document.createElement('canvas').getContext('webgl2')
  } catch {
    return false
  }
})()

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
  // A reading sheet wide enough for screenshots; the text inside keeps its own measure.
  const panelW = Math.round(Math.min(1040, Math.max(560, w * 0.56)))
  // Full reading: the sheet takes the whole screen. The choice holds while the visitor keeps reading.
  const [expanded, setExpanded] = useState(false)
  const full = expanded && wide
  // The guide starts open on wide screens and steps aside when something is opened.
  const [guide, setGuide] = useState(() => matchMedia('(min-width: 900px)').matches)
  useEffect(() => {
    if (open) setGuide(false)
  }, [open])
  const guideW = wide && guide && !open ? 400 : 0
  const rect = open
    ? { x: 0, y: 0, w: wide ? w - panelW - 12 : w, h }
    : { x: guideW, y: 64, w: w - guideW, h: h - 96 }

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

  // Escape closes the reading view, back to where the visitor was on the home page. Back climbs.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !open || e.defaultPrevented) return
      location.hash = '#/'
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [open, parent])

  // Arrow keys hop between neighbouring neurons while one is open.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!open || view !== 'node' || e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey) return
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
      if ((e.target as Element).closest?.('input, textarea, select, [contenteditable]')) return
      const to = hops(id)[e.key === 'ArrowLeft' ? 'prev' : 'next']
      if (to) location.hash = routeOf(to)
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [open, view, id])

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

  useEffect(() => {
    const name = view === 'index' ? 'Index' : view === 'missing' ? 'Not found' : id === 'root' ? null : get(id).title
    document.title = (name ? `${name} · ` : '') + 'Nityanth Maramreddy | AI engineer, Rutgers CS & Neuroscience'
  }, [view, id])

  const announce =
    view === 'index' ? 'Index' : view === 'missing' ? 'Page not found' : id === 'root' ? 'Home' : get(id).title

  return (
    <div
      className="app"
      data-open={open || undefined}
      data-full={(open && full) || undefined}
      style={{ '--panel-w': `${full ? w - 12 : panelW}px` } as React.CSSProperties}
    >
      <a
        className="skip"
        href="#/"
        onClick={(e) => {
          e.preventDefault()
          if (open) titleRef.current?.focus()
          else {
            setGuide(true)
            requestAnimationFrame(() => document.getElementById('guide-body')?.focus())
          }
        }}
      >
        Skip to content
      </a>
      <Header />
      <main className="atlas">
        <div className="stage" ref={stageRef}>
          {webgl ? (
            <Suspense fallback={null}>
              <Brain active={id} compact={!wide} w={w} h={h} rect={rect} paused={false} />
            </Suspense>
          ) : (
            <Network active={id} compact={!wide} portrait={portrait} w={w} h={h} rect={rect} />
          )}
        </div>
        <div id="reading">
          <Panel route={route} titleRef={titleRef} onBack={onBack} full={wide ? full : undefined} onFull={setExpanded} />
        </div>
        {open && wide && !full && (
          <div id="sections">
            <Footer route={route} />
          </div>
        )}
        {!open && <Guide open={guide} onToggle={setGuide} />}
      </main>
      <p className="sr-only" aria-live="polite">{announce}</p>
    </div>
  )
}
