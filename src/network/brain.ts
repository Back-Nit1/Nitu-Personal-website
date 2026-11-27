import { nodes, childrenOf } from '../content/index.ts'

/** A point in brain space: x left to right, y up, z back to front. The brain is about 2 units long. */
export type V3 = [number, number, number]

// Small deterministic PRNG so the brain is identical on every load.
function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const sq = (v: number) => v * v
const len = (v: V3) => Math.hypot(v[0], v[1], v[2])
const norm = (v: V3): V3 => {
  const l = len(v) || 1
  return [v[0] / l, v[1] / l, v[2] / l]
}

/**
 * Implicit brain: below 1 is inside. Two hemispheres with a fissure between them,
 * a flatter underside, gyri as a gentle ripple, a cerebellum and a brainstem.
 */
export function shape([x, y, z]: V3): number {
  const yy = y < 0 ? y / 0.5 : y / 0.66
  const fold = 0.05 * Math.sin(11 * x + 3 * z) * Math.sin(9 * y - 4 * x) * Math.sin(10 * z + 2 * y)
  const hemi = (s: number) => sq((x - s * 0.31) / 0.39) + sq(yy) + sq(z / 0.98) + fold
  const cerebellum = sq(x / 0.5) + sq((y + 0.42) / 0.24) + sq((z + 0.64) / 0.3)
  const stem = sq(x / 0.13) + sq((y + 0.62) / 0.36) + sq((z + 0.2) / 0.14)
  return Math.min(hemi(1), hemi(-1), cerebellum, stem)
}

/** Walk out from the centre along `dir` to where the shape reaches `level` (1 is the surface). */
function reach(dir: V3, level: number): V3 {
  let lo = 0
  let hi = 2
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2
    if (shape([dir[0] * mid, dir[1] * mid, dir[2] * mid]) < level) lo = mid
    else hi = mid
  }
  return [dir[0] * lo, dir[1] * lo, dir[2] * lo]
}

/** Where each branch lives: roughly a lobe each, spread over both hemispheres. */
const LOBES: Record<string, V3> = {
  experience: [-0.62, 0.42, 0.66],
  story: [0.6, 0.34, 0.72],
  research: [-0.46, 0.84, -0.3],
  projects: [0.72, 0.6, -0.16],
  offduty: [-0.86, -0.32, -0.12],
  connect: [0.3, -0.06, -0.96],
}

/** How deep each kind sits: branches inside, leaves on the cortex. */
const DEPTH = { root: 0, section: 0.55, group: 0.78, project: 0.97, entry: 0.97 } as const

/** Two unit vectors at right angles to `d`, to fan children around it. */
function tangents(d: V3): [V3, V3] {
  const up: V3 = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]
  const a = norm([up[1] * d[2] - up[2] * d[1], up[2] * d[0] - up[0] * d[2], up[0] * d[1] - up[1] * d[0]])
  const b: V3 = [d[1] * a[2] - d[2] * a[1], d[2] * a[0] - d[0] * a[2], d[0] * a[1] - d[1] * a[0]]
  return [a, b]
}

function place(): Record<string, V3> {
  const dir: Record<string, V3> = {}
  const pos: Record<string, V3> = { root: [0, 0.04, 0.02] }
  const fan = (id: string) => {
    const kids = childrenOf(id)
    const d = dir[id]
    const [a, b] = tangents(d)
    kids.forEach((k, i) => {
      // Up to seven on one ring; more go on an inner and outer ring, alternating.
      const n = kids.length
      const ring = n > 7 ? (i % 2 ? 0.2 : 0.36) : k.kind === 'group' ? 0.5 : 0.3
      const t = (i / n) * Math.PI * 2 + 0.4
      dir[k.id] = norm([
        d[0] + ring * (Math.cos(t) * a[0] + Math.sin(t) * b[0]),
        d[1] + ring * (Math.cos(t) * a[1] + Math.sin(t) * b[1]),
        d[2] + ring * (Math.cos(t) * a[2] + Math.sin(t) * b[2]),
      ])
      pos[k.id] = reach(dir[k.id], DEPTH[k.kind])
      fan(k.id)
    })
  }
  for (const s of childrenOf('root')) {
    dir[s.id] = norm(LOBES[s.id] ?? [0, 1, 0])
    pos[s.id] = reach(dir[s.id], DEPTH.section)
    fan(s.id)
  }
  return pos
}

/** Every atlas node's place in the brain. */
export const pos3: Record<string, V3> = place()

/** The cortex as a cloud of points, plus a faint mesh of short links between neighbours. */
export function cloud(count = 6000, links = 1400): { points: Float32Array; mesh: Float32Array } {
  const rnd = mulberry32(7)
  const pts: V3[] = []
  while (pts.length < count) {
    const p: V3 = [(rnd() * 2 - 1) * 0.75, (rnd() * 2 - 1) * 1.05 - 0.15, (rnd() * 2 - 1) * 1.05]
    const f = shape(p)
    // Mostly the surface, with a sparse interior so it reads as volume.
    if ((f > 0.82 && f < 1) || (f < 0.82 && rnd() < 0.025)) pts.push(p)
  }
  const mesh: number[] = []
  for (let i = 0; i < links; i++) {
    const a = pts[Math.floor(rnd() * count)]
    let best: V3 | null = null
    let bd = 0.15
    for (let j = 0; j < 40; j++) {
      const b = pts[Math.floor(rnd() * count)]
      const d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
      if (d > 0.03 && d < bd) {
        bd = d
        best = b
      }
    }
    if (best) mesh.push(...a, ...best)
  }
  return { points: new Float32Array(pts.flat()), mesh: new Float32Array(mesh) }
}

/** A curved connection: bowed toward the centre so it runs through the brain, not across it. */
export function arc(a: V3, b: V3, pull = 0.22, steps = 28): V3[] {
  const c: V3 = [(a[0] + b[0]) / 2 * (1 - pull), (a[1] + b[1]) / 2 * (1 - pull), (a[2] + b[2]) / 2 * (1 - pull)]
  const out: V3[] = []
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const u = 1 - t
    out.push([
      u * u * a[0] + 2 * u * t * c[0] + t * t * b[0],
      u * u * a[1] + 2 * u * t * c[1] + t * t * b[1],
      u * u * a[2] + 2 * u * t * c[2] + t * t * b[2],
    ])
  }
  return out
}

/** Neighbours to hop between: a node's siblings, in reading order. */
export function hops(id: string): { prev?: string; next?: string } {
  const node = nodes.find((n) => n.id === id)
  if (!node?.parent) return {}
  const sibs = childrenOf(node.parent).map((n) => n.id)
  if (sibs.length < 2) return {}
  const i = sibs.indexOf(id)
  return { prev: sibs[(i - 1 + sibs.length) % sibs.length], next: sibs[(i + 1) % sibs.length] }
}
