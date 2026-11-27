import { memo, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import {
  AdditiveBlending,
  BufferGeometry,
  CanvasTexture,
  Color,
  Float32BufferAttribute,
  Group,
  Line,
  LineBasicMaterial,
  LineSegments,
  PerspectiveCamera,
  Points,
  PointsMaterial,
  Raycaster,
  Scene,
  ShaderMaterial,
  Sprite,
  SpriteMaterial,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three'
import { nodes, childrenOf, get, leafCount, routeOf, sectionOf } from '../content/index.ts'
import { viewOf, type Rect, type View } from './layout.ts'
import { arc, cloud, pos3, type V3 } from './brain.ts'

interface Props {
  active: string
  compact: boolean
  w: number
  h: number
  /** The part of the stage the camera frames (the rest sits under the reading panel or the introduction). */
  rect: Rect
  /** Off screen: stop drawing. */
  paused: boolean
}

const treeEdges = nodes.filter((n) => n.parent).map((n) => [n.parent!, n.id] as const)
const FOV = 36
const TAN = Math.tan((FOV / 2) * (Math.PI / 180))
const SIZE = { root: 0.16, section: 0.13, group: 0.09, project: 0.075, entry: 0.075 } as const

const subs = new Map(
  nodes.map((n) => {
    if (n.kind === 'root' || !childrenOf(n.id).length) return [n.id, undefined] as const
    const c = leafCount(n.id)
    return [n.id, n.id === 'projects' || n.kind === 'group' ? `${c} projects` : `${c} entries`] as const
  }),
)

/** A soft round glow, drawn once. */
function glowTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')!
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  r.addColorStop(0, 'rgba(255,255,255,1)')
  r.addColorStop(0.18, 'rgba(255,255,255,0.85)')
  r.addColorStop(0.45, 'rgba(255,255,255,0.18)')
  r.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = r
  g.fillRect(0, 0, 64, 64)
  return new CanvasTexture(c)
}

/** A ring for the ripple when a signal lands. */
function ringTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')!
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  r.addColorStop(0.74, 'rgba(255,255,255,0)')
  r.addColorStop(0.86, 'rgba(255,255,255,1)')
  r.addColorStop(0.98, 'rgba(255,255,255,0)')
  g.fillStyle = r
  g.fillRect(0, 0, 64, 64)
  return new CanvasTexture(c)
}

/**
 * An axon that can carry a signal: `t` runs 0 to 1 from parent to child, and a pulse is a bright
 * head at `head` with a tail that fades behind it over `tail`.
 */
const axonShader = {
  vertexShader: `attribute float t; varying float vT;
void main() { vT = t; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform vec3 color; uniform float base; uniform float head; uniform float tail; uniform float gain; varying float vT;
void main() {
  float d = head - vT;
  float p = d >= 0.0 && d <= tail ? pow(1.0 - d / tail, 2.0) : 0.0;
  gl_FragColor = vec4(mix(color, vec3(1.0), p * 0.6), base + p * gain);
  #include <colorspace_fragment>
}`,
}

/** Signals travel at one speed, in brain units per second; the tail is a fixed length behind the head. */
const SPEED = 0.9
const TAIL = 0.16

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** Camera framing: the brain turns so the focus faces the viewer, and the camera comes in along that line. */
interface Frame {
  yaw: number
  pitch: number
  look: number
  dist: number
}

/** Where to look for a route: the whole brain at home, otherwise the branch or the neuron and its neighbours. */
function frameFor(view: View, active: string, rect: Rect, h: number, whole: boolean, yawNow: number): Frame {
  const px = Math.max(160, Math.min(rect.w, rect.h))
  const homeDist = ((rect.w < 600 ? 0.8 : 1.15) * h) / (2 * TAN * px * 0.5)
  if (active === 'root' || whole) return { yaw: yawNow, pitch: 0.32, look: 0, dist: homeDist }
  const pts = view.focus.map((id) => pos3[id])
  const c: V3 = [0, 1, 2].map((k) => pts.reduce((s, p) => s + p[k], 0) / pts.length) as V3
  // Lean toward the open neuron so it is the one the camera arrives at.
  const a = pos3[active]
  const f: V3 = [c[0] * 0.5 + a[0] * 0.5, c[1] * 0.5 + a[1] * 0.5, c[2] * 0.5 + a[2] * 0.5]
  const yaw = Math.atan2(-f[0], f[2])
  const flat = Math.hypot(f[0], f[2])
  const pitch = Math.max(-0.9, Math.min(0.9, Math.atan2(f[1], flat)))
  const r = Math.max(0.18, ...pts.map((p) => Math.hypot(p[0] - f[0], p[1] - f[1], p[2] - f[2]))) + 0.1
  const dist = Math.min(homeDist, Math.max(0.55, (r * h) / (2 * TAN * px * 0.42)))
  return { yaw, pitch, look: Math.hypot(f[0], f[1], f[2]), dist }
}

/** Reading the branch colours from the stylesheet keeps one source of truth. */
function accent(section?: string): Color {
  const v = section ? getComputedStyle(document.documentElement).getPropertyValue(`--c-${section}`).trim() : ''
  return new Color(v || '#ffffff')
}

const nodeIdOf = (t: EventTarget | null): string | null =>
  (t as Element | null)?.closest?.('a.node')?.id.slice(5) ?? null

/** The portfolio as a brain: every project and role is a neuron you can fly to. */
export default memo(function Brain({ active, compact, w, h, rect, paused }: Props) {
  const host = useRef<HTMLElement>(null)
  const tipRef = useRef<HTMLDivElement>(null)
  const labelRefs = useRef(new Map<string, HTMLAnchorElement>())
  const view = useMemo(() => viewOf(active, compact, !compact), [active, compact])
  const [hot, setHot] = useState<string | null>(null)
  const [whole, setWhole] = useState(false)
  useEffect(() => setWhole(false), [active])
  // Everything the render loop reads, refreshed every render without restarting the loop.
  const live = useRef({ active, view, rect, w, h, paused, hot, whole })
  live.current = { active, view, rect, w, h, paused, hot, whole }

  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  const pointer = useRef<Vector2 | null>(null)
  const spin = useRef({ yaw: -0.5, idleUntil: 0 })
  /** Turn the visitor has dragged in since the last frame. */
  const turn = useRef({ yaw: 0, pitch: 0 })

  useEffect(() => {
    const el = host.current
    if (!el) return
    const renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
    renderer.setPixelRatio(Math.min(2, devicePixelRatio))
    renderer.domElement.className = 'brain-canvas'
    renderer.domElement.setAttribute('aria-hidden', 'true')
    el.prepend(renderer.domElement)

    const scene = new Scene()
    const camera = new PerspectiveCamera(FOV, 1, 0.01, 30)
    const brain = new Group()
    brain.rotation.order = 'XYZ'
    scene.add(brain)
    const glow = glowTexture()

    // The cortex: a point cloud and a faint web between neighbours.
    const { points, mesh } = cloud()
    const cloudGeo = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(points, 3))
    const cloudMat = new PointsMaterial({
      size: 0.026,
      map: glow,
      color: 0x9db3d9,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      blending: AdditiveBlending,
    })
    brain.add(new Points(cloudGeo, cloudMat))
    const webGeo = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(mesh, 3))
    const webMat = new LineBasicMaterial({ color: 0x7088b4, transparent: true, opacity: 0.12, depthWrite: false, blending: AdditiveBlending })
    brain.add(new LineSegments(webGeo, webMat))

    // The atlas: one glowing neuron per node, curved axons between parent and child, a signal on each.
    const neurons = new Map<string, { sprite: Sprite; mat: SpriteMaterial; base: number }>()
    for (const n of nodes) {
      const mat = new SpriteMaterial({
        map: glow,
        color: n.kind === 'root' ? new Color('#ffffff') : accent(sectionOf(n.id)),
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      })
      const sprite = new Sprite(mat)
      sprite.position.set(...pos3[n.id])
      sprite.userData.id = n.id
      const base = SIZE[n.kind]
      sprite.scale.setScalar(base)
      brain.add(sprite)
      neurons.set(n.id, { sprite, mat, base })
    }

    const axons = treeEdges.map(([a, b]) => {
      const pts = arc(pos3[a], pos3[b])
      const geo = new BufferGeometry().setFromPoints(pts.map((p) => new Vector3(...p)))
      geo.setAttribute('t', new Float32BufferAttribute(pts.map((_, i) => i / (pts.length - 1)), 1))
      const length = pts.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1], p[2] - pts[i][2]), 0)
      const mat = new ShaderMaterial({
        ...axonShader,
        uniforms: { color: { value: accent(sectionOf(b)) }, base: { value: 0.14 }, head: { value: -1 }, tail: { value: Math.min(0.6, TAIL / length) }, gain: { value: 0 } },
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      })
      brain.add(new Line(geo, mat))
      // The head of the signal: a small bright point at the front of the tail.
      const smat = new SpriteMaterial({ map: glow, color: accent(sectionOf(b)).lerp(new Color('#fff'), 0.5), transparent: true, depthWrite: false, blending: AdditiveBlending })
      const head = new Sprite(smat)
      head.visible = false
      brain.add(head)
      return { a, b, pts, mat, u: mat.uniforms, head, smat, dur: Math.max(0.35, length / SPEED) }
    })
    const into = new Map(axons.map((x, i) => [x.b, i]))
    const out = new Map<string, number[]>()
    axons.forEach((x, i) => out.set(x.a, [...(out.get(x.a) ?? []), i]))

    // Ripples: a ring spreads from a neuron when a signal lands on it.
    const ring = ringTexture()
    const ripples = Array.from({ length: 12 }, () => {
      const mat = new SpriteMaterial({ map: ring, transparent: true, depthWrite: false, blending: AdditiveBlending, opacity: 0 })
      const sprite = new Sprite(mat)
      sprite.visible = false
      brain.add(sprite)
      return { sprite, mat, t0: -1e9, base: 0 }
    })
    /** How brightly each neuron is still lit from the last signal that reached it, 1 down to 0. */
    const flash = new Map<string, number>()

    // Signals in flight. Each axon carries at most one at a time.
    const pulses: { x: number; t0: number; gain: number; landed: boolean }[] = []
    const busy = new Set<number>()
    const send = (x: number | undefined, at: number, gain: number) => {
      if (x === undefined || busy.has(x)) return
      busy.add(x)
      pulses.push({ x, t0: at, gain, landed: false })
    }
    const sections = childrenOf('root').map((n) => n.id)
    let turnIdx = 0
    let nextWave = 0
    let lastHot: string | null = null
    let lastActive = ''

    const ray = new Raycaster()
    const sprites = [...neurons.values()].map((n) => n.sprite)
    const world = new Vector3()

    // Camera flight between frames.
    let from: Frame = { yaw: spin.current.yaw, pitch: 0.32, look: 0, dist: 3 }
    let to: Frame = from
    let cur: Frame = from
    let t0 = 0
    let key = ''
    let size = ''
    let last = performance.now()
    let raf = 0

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      const L = live.current
      if (L.paused || !L.w || !L.h) {
        last = now
        return
      }
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const still = reduced()

      const s = `${L.w}x${L.h}:${L.rect.x},${L.rect.y},${L.rect.w},${L.rect.h}`
      if (s !== size) {
        size = s
        renderer.setSize(L.w, L.h, false)
        camera.aspect = L.w / L.h
        // Shift the picture so the focus sits in the middle of the free area, not the middle of the screen.
        camera.setViewOffset(L.w, L.h, L.w / 2 - (L.rect.x + L.rect.w / 2), L.h / 2 - (L.rect.y + L.rect.h / 2), L.w, L.h)
        camera.updateProjectionMatrix()
      }

      // A new destination: plan a flight from wherever the camera is now.
      const k = `${L.active}|${L.whole}|${size}`
      const home = L.active === 'root' || L.whole
      if (k !== key) {
        key = k
        from = { ...cur }
        to = frameFor(L.view, L.active, L.rect, L.h, L.whole, cur.yaw)
        to.yaw = cur.yaw + wrap(to.yaw - cur.yaw)
        t0 = still ? -1e9 : now
      }
      // A hand on the brain turns both ends of the flight, so it never snaps back.
      const m = turn.current
      if (m.yaw || m.pitch) {
        for (const f of [from, to]) {
          f.yaw += m.yaw
          f.pitch = Math.max(-1.2, Math.min(1.2, f.pitch + m.pitch))
        }
        m.yaw = m.pitch = 0
      }
      const p = ease(Math.min(1, (now - t0) / 1500))
      // At home the brain turns slowly through a full circle, pausing while someone is turning it by hand.
      if (home && !still && !drag.current?.moved && now > spin.current.idleUntil) to.yaw += dt * 0.12
      cur = {
        yaw: from.yaw + (to.yaw - from.yaw) * p,
        pitch: from.pitch + (to.pitch - from.pitch) * p,
        look: from.look + (to.look - from.look) * p,
        dist: from.dist + (to.dist - from.dist) * p,
      }
      if (p >= 1) from = { ...to }
      spin.current.yaw = cur.yaw
      const sway = home || still ? 0 : Math.sin(now / 3200) * 0.07
      brain.rotation.set(cur.pitch, cur.yaw + sway, 0)
      camera.position.set(0, 0, cur.look + cur.dist)
      camera.lookAt(0, 0, cur.look)
      brain.updateMatrixWorld()

      // States: the open branch glows, the rest of the brain rests.
      const V = L.view
      const open = L.active !== 'root'
      const calm = home // the whole brain is in view: a slow cascade; otherwise only the open branch fires

      // Signals. At home a wave leaves the centre for one branch at a time and thins out as it spreads;
      // with a neuron open, its branch fires on a steady beat and the rest of the brain is quiet.
      if (L.active !== lastActive) {
        lastActive = L.active
        nextWave = now + 900
      }
      if (still) {
        pulses.length = 0
        busy.clear()
        for (const x of axons) x.head.visible = false
      } else {
        if (now >= nextWave) {
          const sec = calm ? sections[turnIdx++ % sections.length] : sectionOf(L.active)
          if (sec) send(into.get(sec), now, calm ? 0.55 : 0.85)
          nextWave = now + (calm ? 2600 + Math.random() * 1400 : 2400)
        }
        if (L.hot !== lastHot && L.hot && L.hot !== 'root') send(into.get(L.hot), now, 0.85)
      }
      lastHot = L.hot
      for (const x of axons) x.u.gain.value = 0
      for (let i = pulses.length - 1; i >= 0; i--) {
        const P = pulses[i]
        const x = axons[P.x]
        const head = (now - P.t0) / 1000 / x.dur
        if (head < 0) continue
        if (head - x.u.tail.value >= 1) {
          pulses.splice(i, 1)
          busy.delete(P.x)
          x.head.visible = false
          continue
        }
        x.u.head.value = head
        x.u.gain.value = P.gain
        x.head.visible = head <= 1
        if (head <= 1) {
          const k = head * (x.pts.length - 1)
          const j = Math.min(x.pts.length - 2, Math.floor(k))
          const f = k - j
          const [u, v] = [x.pts[j], x.pts[j + 1]]
          x.head.position.set(u[0] + (v[0] - u[0]) * f, u[1] + (v[1] - u[1]) * f, u[2] + (v[2] - u[2]) * f)
          x.head.scale.setScalar(calm ? 0.04 : 0.05)
          x.smat.opacity = Math.min(1, head * 8) * P.gain
        }
        if (head >= 1 && !P.landed) {
          P.landed = true
          flash.set(x.b, 1)
          const r = ripples.find((r) => !r.sprite.visible)
          if (r && neurons.get(x.b)!.mat.opacity > 0.3) {
            r.t0 = now
            r.base = Math.min(0.08, neurons.get(x.b)!.base)
            r.sprite.position.copy(neurons.get(x.b)!.sprite.position)
            r.mat.color.copy(neurons.get(x.b)!.mat.color)
            r.sprite.visible = true
          }
          // Onward: at home one or two children, picked at random; in an open branch, every child in it.
          const kids = (out.get(x.b) ?? []).filter((k) => calm || V.branch.has(axons[k].b))
          const next = calm ? kids.sort(() => Math.random() - 0.5).slice(0, get(x.b).kind === 'section' ? 2 : 1) : kids
          next.forEach((k, n) => send(k, now + 60 + n * (calm ? 220 : 110), P.gain))
        }
      }
      for (const r of ripples) {
        if (!r.sprite.visible) continue
        const k = (now - r.t0) / 900
        if (k >= 1) {
          r.sprite.visible = false
          continue
        }
        r.sprite.scale.setScalar(r.base * (0.7 + 1.3 * (1 - (1 - k) ** 3)))
        r.mat.opacity = 0.4 * (1 - k) ** 2
      }

      for (const [id, n] of neurons) {
        const lit = id === L.active || id === L.hot
        const o = lit ? 1 : V.branch.has(id) ? 0.95 : V.dim.has(id) ? 0.35 : open ? 0.16 : V.awake.has(id) ? 0.9 : 0.45
        const fl = flash.get(id) ?? 0
        if (fl) flash.set(id, fl < 0.01 ? 0 : fl * Math.exp(-dt * 4))
        n.mat.opacity = Math.min(1, o + fl * 0.5)
        n.sprite.scale.setScalar(n.base * (id === L.active && open ? 1.6 : id === L.hot ? 1.5 : 1) * (1 + fl * 0.45))
      }
      for (const x of axons) {
        const on = V.branch.has(x.a) && V.branch.has(x.b)
        const near = L.hot !== null && (x.a === L.hot || x.b === L.hot)
        x.u.base.value = near ? 0.9 : on ? (open ? 0.6 : 0.4) : open ? 0.05 : 0.12
      }
      // Hover anything that glows, not only the labelled neurons; a label under the pointer wins.
      if (pointer.current && !drag.current?.moved && !hoverLabel) {
        ray.setFromCamera(pointer.current, camera)
        const hit = ray.intersectObjects(sprites, false).find((i) => (i.object as Sprite).material.opacity > 0.3)
        const id = (hit?.object.userData.id as string | undefined) ?? null
        if (id !== L.hot) setHot(id)
      }

      renderer.render(scene, camera)

      // Labels and the tip follow their neurons on screen; the far side of the brain fades.
      const ids = new Set([...V.awake, ...(L.hot ? [L.hot] : [])])
      for (const [id, el] of labelRefs.current) {
        if (!ids.has(id)) continue
        world.set(...pos3[id]).applyMatrix4(brain.matrixWorld)
        const behind = world.z < cur.look - (home ? 0.05 : 0.6)
        world.project(camera)
        const x = (world.x + 1) * 0.5 * L.w
        const y = (1 - world.y) * 0.5 * L.h
        el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`
        el.style.opacity = behind && id !== L.active && id !== L.hot ? '0.18' : ''
        // Labels point away from the centre; on a narrow screen they point inward so none runs off the edge.
        const side = (x > L.rect.x + L.rect.w / 2) !== L.rect.w < 600 ? 'right' : 'left'
        if (el.dataset.side !== side && get(id).kind !== 'root') el.dataset.side = side
        if (id === L.hot && tipRef.current) {
          const flip = x > L.w - 330
          tipRef.current.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`
          tipRef.current.toggleAttribute('data-flip', flip)
        }
      }
    }
    let hoverLabel = false
    const onOver = (e: PointerEvent) => {
      hoverLabel = !!nodeIdOf(e.target)
    }
    el.addEventListener('pointerover', onOver)
    raf = requestAnimationFrame(frame)

    return () => {
      cancelAnimationFrame(raf)
      el.removeEventListener('pointerover', onOver)
      scene.traverse((o) => {
        const m = o as unknown as { geometry?: BufferGeometry; material?: { dispose(): void } }
        m.geometry?.dispose()
        m.material?.dispose()
      })
      glow.dispose()
      ring.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [])

  const onPointerDown = (e: RPointerEvent<HTMLElement>) => {
    if (e.button === 0 && !nodeIdOf(e.target)) drag.current = { x: e.clientX, y: e.clientY, moved: false }
  }
  const onPointerMove = (e: RPointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    pointer.current = new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.x
    const dy = e.clientY - d.y
    if (!d.moved && Math.hypot(dx, dy) < 5) return
    if (!d.moved) {
      d.moved = true
      e.currentTarget.setPointerCapture(e.pointerId)
    }
    d.x = e.clientX
    d.y = e.clientY
    // Turning by hand: the next frame plans from here, and the slow spin waits a moment.
    spin.current.idleUntil = performance.now() + 2500
    turn.current.yaw += dx * 0.006
    turn.current.pitch += dy * 0.004
  }
  const onPointerUp = () => {
    const d = drag.current
    drag.current = null
    if (d && !d.moved && hot) location.hash = routeOf(hot)
  }
  const onPointerLeave = () => {
    pointer.current = null
    if (!drag.current) setHot(null)
  }

  const tipNode = hot ? get(hot) : null
  const panelEdge = rect.x + rect.w

  return (
    <nav
      ref={host}
      className="net brain"
      data-home={active === 'root' || undefined}
      data-open={active !== 'root' || undefined}
      aria-label="Brain map of the portfolio"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => (drag.current = null)}
      onPointerLeave={onPointerLeave}
      onPointerOver={(e) => {
        const id = nodeIdOf(e.target)
        if (id) setHot(id)
      }}
      onFocus={(e) => {
        const id = nodeIdOf(e.target)
        if (id && (e.target as Element).matches(':focus-visible')) setHot(id)
      }}
      onBlur={() => setHot(null)}
      onDragStart={(e) => e.preventDefault()}
    >
      {nodes.map((n) => {
        const awake = view.awake.has(n.id)
        const state = n.id === active ? 'active' : view.path.includes(n.id) ? 'path' : awake ? 'awake' : 'dormant'
        return (
          <a
            key={n.id}
            id={`node-${n.id}`}
            ref={(el) => {
              if (el) labelRefs.current.set(n.id, el)
              else labelRefs.current.delete(n.id)
            }}
            href={routeOf(n.id)}
            className="node"
            data-kind={n.kind}
            data-section={sectionOf(n.id)}
            data-side="right"
            data-state={state}
            data-dim={view.dim.has(n.id) || undefined}
            data-shown={awake || n.id === hot || undefined}
            inert={!awake}
            aria-current={n.id === active ? 'page' : undefined}
          >
            <span className="core" aria-hidden="true" />
            <span className="label">
              <span className="name">{n.title}</span>
              {subs.get(n.id) && <span className="sub">{subs.get(n.id)}</span>}
            </span>
          </a>
        )
      })}

      {tipNode && (
        <div ref={tipRef} className="tip" data-section={sectionOf(tipNode.id)} aria-hidden="true">
          <strong>{tipNode.title}</strong>
          <span className="tip-meta">{subs.get(tipNode.id) ?? tipNode.eyebrow}</span>
          {tipNode.lead && <span className="tip-lead">{tipNode.lead}</span>}
          <span className="tip-go">Click to fly in</span>
        </div>
      )}

      <div
        className="legend"
        data-top={active !== 'root' || undefined}
        style={{ right: w - panelEdge + 16, top: active === 'root' ? rect.y + rect.h : 68 }}
        aria-hidden="true"
      >
        <span className="lg-branch">Branch</span>
        <span className="lg-node">Project or role</span>
        {active !== 'root' && <span className="lg-keys">← → hop between neighbours</span>}
      </div>

      {active !== 'root' && (
        <button
          type="button"
          className="see-all"
          style={{ right: w - panelEdge + 16 }}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => setWhole((v) => !v)}
        >
          {whole ? 'Back to this neuron' : 'See the whole brain'}
        </button>
      )}
    </nav>
  )
})
