import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { get, routeOf } from '../content/index.ts'
import { Network } from '../network/Network.tsx'
import { hops } from '../network/brain.ts'
import { Header } from '../components/Chrome.tsx'
import { Panel } from '../components/Panel.tsx'
import { Guide } from '../components/Guide.tsx'
import { QuickSearch } from '../components/QuickSearch.tsx'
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
  const wide = useMedia('(min-width: 900px)')
  const portrait = useMedia('(max-width: 719px)')

  const stageRef = useRef<HTMLDivElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const { w, h } = useSize(stageRef)

  const { id, view, depth } = route
  const open = view !== 'node' || id !== 'root'
  const headH = portrait ? 96 : 60

  const panelW = Math.round(Math.min(960, Math.max(540, w * 0.56)))
  const [expanded, setExpanded] = useState(false)
  const full = expanded && wide

  // Quick search modal state (⌘K / Ctrl+K / `/`)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const openSearch = useCallback((initial = '') => {
    setSearchQuery(initial)
    setSearchOpen(true)
  }, [])

  // The guide starts open on wide screens, steps aside while reading, and restores on return to home unless user hid it.
  const [guide, setGuide] = useState(() => matchMedia('(min-width: 900px)').matches)
  const userHidGuide = useRef(false)
  const handleGuideToggle = useCallback((next: boolean) => {
    userHidGuide.current = !next
    setGuide(next)
  }, [])
  useEffect(() => {
    if (open) setGuide(false)
    else if (wide && !userHidGuide.current) setGuide(true)
  }, [open, wide])

  const guideW = wide && guide && !open ? 372 : 0
  const rect = open
    ? { x: 0, y: headH, w: wide && !full ? Math.max(240, w - panelW) : w, h: Math.max(200, h - headH) }
    : { x: guideW, y: headH, w: Math.max(240, w - guideW), h: Math.max(200, h - headH - 28) }

  const occluded = searchOpen || (open && (full || !wide))
  const parent = view === 'node' ? get(id).parent : 'root'

  const onBack = useCallback(() => {
    if (depth > 0) history.back()
    else location.hash = routeOf(parent ?? 'root')
  }, [depth, parent])

  // `#/resume` is a guessable address: hand over the PDF.
  useEffect(() => {
    if (/^#\/r[eé]sum[eé]\/?$/i.test(decodeURIComponent(location.hash))) location.replace('/resume.pdf')
  }, [route])

  // Global keyboard shortcuts: Cmd/Ctrl+K or `/` opens QuickSearch; Escape closes reading panel.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as Element | null
      const inField = !!target?.closest?.('input, textarea, select, [contenteditable]')

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        openSearch('')
        return
      }
      if (!inField && !e.metaKey && !e.ctrlKey && !e.altKey && e.key === '/') {
        e.preventDefault()
        openSearch('')
        return
      }
      if (e.key === 'Escape' && !searchOpen && open && !e.defaultPrevented) {
        location.hash = '#/'
      }
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [open, searchOpen, openSearch])

  // Arrow keys hop between neighbouring neurons while one is open.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!open || searchOpen || view !== 'node' || e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey) return
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
      if ((e.target as Element).closest?.('input, textarea, select, [contenteditable]')) return
      const to = hops(id)[e.key === 'ArrowLeft' ? 'prev' : 'next']
      if (to) location.hash = routeOf(to)
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [open, searchOpen, view, id])

  useEffect(() => {
    document.documentElement.toggleAttribute('data-open', open)
  }, [open])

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
    const name =
      view === 'index'
        ? 'Index'
        : view === 'missing'
          ? 'Not found'
          : id === 'root'
            ? null
            : id === 'connect'
              ? 'Contact'
              : get(id).title
    document.title = (name ? `${name} · ` : '') + 'Nityanth Maramreddy | Software engineer, Rutgers CS & Neuroscience'
  }, [view, id])

  const announce =
    view === 'index' ? 'Index' : view === 'missing' ? 'Page not found' : id === 'root' ? 'Home' : get(id).title

  return (
    <div
      className="app"
      data-open={open || undefined}
      data-full={(open && full) || undefined}
      style={
        {
          '--panel-w': `${full ? w : panelW}px`,
          '--head-h': `${headH}px`,
        } as React.CSSProperties
      }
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

      <Header route={route} onSearch={() => openSearch('')} />

      <main className="atlas">
        <div className="stage" ref={stageRef}>
          {webgl ? (
            <Suspense fallback={null}>
              <Brain active={id} compact={!wide} w={w} h={h} rect={rect} paused={occluded} occluded={occluded} />
            </Suspense>
          ) : (
            <Network active={id} compact={!wide} portrait={portrait} w={w} h={h} rect={rect} />
          )}
        </div>

        <div id="reading">
          <Panel
            route={route}
            titleRef={titleRef}
            onBack={onBack}
            full={wide ? full : undefined}
            onFull={setExpanded}
            onSkillSearch={(skill) => openSearch(skill)}
          />
        </div>

        {!open && <Guide open={guide} onToggle={handleGuideToggle} onSearch={() => openSearch('')} />}
      </main>

      <QuickSearch open={searchOpen} initialQuery={searchQuery} onClose={() => setSearchOpen(false)} />
      <p className="sr-only" aria-live="polite">
        {announce}
      </p>
    </div>
  )
}
