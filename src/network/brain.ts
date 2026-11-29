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
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v)
const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1)
  return t * t * (3 - 2 * t)
}
const len = (v: V3) => Math.hypot(v[0], v[1], v[2])
const norm = (v: V3): V3 => {
  const l = len(v) || 1
  return [v[0] / l, v[1] / l, v[2] / l]
}

/**
 * Implicit brain envelope: below 1 is inside.
 * Used both for placing portfolio neurons cleanly on the cortex and for invariant checks.
 */
export function shape([x, y, z]: V3): number {
  const yy = y < 0 ? y / 0.48 : y / 0.66
  const fold = 0.04 * Math.sin(10 * x + 3 * z) * Math.sin(9 * y - 4 * x) * Math.sin(9 * z + 2 * y)
  const hemi = (s: number) => sq((x - s * 0.31) / 0.4) + sq(yy) + sq(z / 0.96) + fold
  const cerebellum = sq(x / 0.48) + sq((y + 0.4) / 0.23) + sq((z + 0.6) / 0.29)
  const stem = sq(x / 0.13) + sq((y + 0.6) / 0.36) + sq((z + 0.18) / 0.14)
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

/**
 * Domain-warped 3D ridged gyral folding field.
 * Returns [0, 1] where 0 is a deep sulcal crevice and 1 is the smooth crown of a gyrus.
 */
function gyrusField(x: number, y: number, z: number): number {
  const wx = x + 0.13 * Math.sin(4.1 * y + 2.6 * z) + 0.075 * Math.cos(6.2 * z - 3.4 * x)
  const wy = y + 0.13 * Math.sin(4.4 * z + 2.4 * x) + 0.075 * Math.cos(5.7 * x - 3.5 * y)
  const wz = z + 0.13 * Math.sin(4.0 * x + 2.8 * y) + 0.075 * Math.cos(6.1 * y - 3.2 * z)

  // Three angled wave bands whose zero-crossings carve winding sulci
  const w1 = Math.sin(10.8 * wx + 4.9 * wy + 3.1 * wz)
  const w2 = Math.sin(-5.4 * wx + 10.1 * wy - 5.9 * wz + 1.25)
  const w3 = Math.sin(4.2 * wx - 5.5 * wy + 10.6 * wz + 2.5)

  // Smooth ridged fold: sharp valleys (sulci), plump rounded crowns (gyri)
  const r1 = 1 - Math.sqrt(w1 * w1 + 0.05)
  const r2 = 1 - Math.sqrt(w2 * w2 + 0.05)
  const r3 = 1 - Math.sqrt(w3 * w3 + 0.05)

  // Soft-max style ridge combination creates continuous meandering cortical folds
  const a = r1 * 0.62 + r2 * 0.38
  const b = r2 * 0.56 + r3 * 0.44
  const c = r3 * 0.58 + r1 * 0.42
  const primary = Math.max(a, b, c) * 0.72 + ((a + b + c) / 3) * 0.28

  // Subtle secondary tertiary ripples
  const fine = 0.5 + 0.5 * Math.sin(18.5 * wx - 13.5 * wz) * Math.cos(16.5 * wy + 10.5 * wx)
  return clamp(primary * 0.88 + fine * 0.12, 0, 1)
}

export interface MeshData {
  positions: Float32Array
  normals: Float32Array
  gyrus: Float32Array
  indices: Uint32Array
}

/** Compute smooth area-weighted vertex normals for an indexed triangle mesh. */
function computeNormals(positions: Float32Array, indices: Uint32Array): Float32Array {
  const normals = new Float32Array(positions.length)
  for (let i = 0; i < indices.length; i += 3) {
    const i0 = indices[i] * 3
    const i1 = indices[i + 1] * 3
    const i2 = indices[i + 2] * 3
    const ax = positions[i1] - positions[i0]
    const ay = positions[i1 + 1] - positions[i0 + 1]
    const az = positions[i1 + 2] - positions[i0 + 2]
    const bx = positions[i2] - positions[i0]
    const by = positions[i2 + 1] - positions[i0 + 1]
    const bz = positions[i2 + 2] - positions[i0 + 2]
    const nx = ay * bz - az * by
    const ny = az * bx - ax * bz
    const nz = ax * by - ay * bx
    normals[i0] += nx
    normals[i0 + 1] += ny
    normals[i0 + 2] += nz
    normals[i1] += nx
    normals[i1 + 1] += ny
    normals[i1 + 2] += nz
    normals[i2] += nx
    normals[i2 + 1] += ny
    normals[i2 + 2] += nz
  }
  for (let i = 0; i < normals.length; i += 3) {
    const l = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1
    normals[i] /= l
    normals[i + 1] /= l
    normals[i + 2] /= l
  }
  return normals
}

/**
 * Sculpt one cerebral hemisphere (side = -1 left, +1 right) with frontal/parietal/temporal/occipital
 * contours, longitudinal fissure, Sylvian & central sulci, and domain-warped 3D gyri.
 */
function sculptHemisphere(side: -1 | 1, segU = 64, segV = 42): MeshData {
  const cols = segU + 1
  const rows = segV + 1
  const count = cols * rows
  const positions = new Float32Array(count * 3)
  const gyrus = new Float32Array(count)

  let ptr = 0
  let gPtr = 0
  for (let iv = 0; iv <= segV; iv++) {
    // Keep poles slightly inset from 0/PI to avoid degenerate zero-area triangles
    const v = 0.004 + (iv / segV) * (Math.PI - 0.008)
    const sinV = Math.sin(v)
    const cosV = Math.cos(v)
    for (let iu = 0; iu <= segU; iu++) {
      const u = (iu / segU) * Math.PI * 2
      const ux = sinV * Math.cos(u)
      const uy = cosV
      const uz = sinV * Math.sin(u)

      // Separate medial (toward x=0) vs lateral faces cleanly
      const lat = ux * side // > 0 on outer lateral side, < 0 on inner medial wall

      // Base elongated cerebral proportions: frontal (+z) to occipital (-z)
      let xLat = lat >= 0 ? lat * 0.57 : lat * 0.145
      let y = uy >= 0 ? uy * 0.62 : uy * 0.36
      let z = uz * 0.93

      // Frontal pole tapers slightly laterally and rounds gracefully
      const frontal = smoothstep(0.1, 0.95, uz)
      xLat *= 1 - 0.19 * frontal * frontal
      if (uy < 0) y *= 1 - 0.14 * frontal // flatter orbital frontal underside

      // Occipital pole tapers posteriorly and lifts over the cerebellar tentorium
      const occipital = smoothstep(-0.15, -0.95, uz)
      xLat *= 1 - 0.25 * occipital * occipital
      if (uy < 0) {
        y += 0.15 * occipital * Math.abs(uy)
      }

      // Parietal superior arch: fuller crown slightly behind midline
      const parietal = Math.exp(-sq((uz + 0.14) / 0.55)) * smoothstep(0.0, 0.75, uy)
      y += 0.065 * parietal
      if (lat > 0) xLat += 0.045 * parietal * lat

      // Distinct Temporal Lobe protrusion laterally and inferiorly
      const tempMask =
        Math.exp(-sq((uz - 0.05) / 0.42)) *
        Math.exp(-sq((uy + 0.34) / 0.36)) *
        smoothstep(0.15, 0.75, lat)
      xLat += 0.125 * tempMask
      y -= 0.115 * tempMask
      z += 0.06 * tempMask

      // Offset hemisphere away from midline, leaving a crisp longitudinal fissure
      const x = side * (0.145 + xLat)

      // Major anatomical sulci carved cleanly into the cortical surface:
      // 1. Sylvian fissure (lateral sulcus) separating temporal from frontal/parietal lobes
      const sylvianY = -0.05 - 0.24 * z
      const sylvianDist = Math.abs(y - sylvianY)
      const sylvianMask =
        smoothstep(0.28, 0.58, Math.abs(x)) *
        smoothstep(-0.35, -0.05, z) *
        smoothstep(0.62, 0.28, z)
      const sylvianGroove = Math.exp(-sq(sylvianDist / 0.055)) * sylvianMask

      // 2. Central sulcus (Rolando) angling forward & down across the upper hemisphere
      const centralZ = -0.02 + 0.32 * (0.58 - y)
      const centralDist = Math.abs(z - centralZ)
      const centralMask = smoothstep(0.08, 0.34, y) * smoothstep(0.08, 0.32, Math.abs(x))
      const centralGroove = Math.exp(-sq(centralDist / 0.042)) * centralMask * 0.7

      // 3. Parieto-occipital subtle notch
      const poZ = -0.52 + 0.2 * (0.5 - y)
      const poGroove =
        Math.exp(-sq((z - poZ) / 0.045)) * smoothstep(0.1, 0.45, y) * smoothstep(0.08, 0.3, Math.abs(x)) * 0.45

      // 3D cortical gyri & sulci
      const rawG = gyrusField(x * 1.05, y * 1.05, z * 1.05)
      const majorSulcus = clamp(sylvianGroove + centralGroove + poGroove, 0, 1)
      const g = clamp(rawG * (1 - 0.85 * majorSulcus), 0, 1)

      // Dampen cortical displacement on the flat medial wall so hemispheres never intersect
      const medialGuard = smoothstep(0.04, 0.2, Math.abs(x))
      const disp = (g - 0.45) * 0.068 * medialGuard - majorSulcus * 0.05 * medialGuard

      // Displace outward along surface radial direction from hemisphere core
      const rx = x - side * 0.24
      const ry = y - 0.04
      const rz = z
      const rl = Math.hypot(rx, ry, rz) || 1
      let fx = x + (rx / rl) * disp
      const fy = y + (ry / rl) * disp
      const fz = z + (rz / rl) * disp

      // Strictly preserve the longitudinal fissure cleft
      if (side > 0) fx = Math.max(0.022, fx)
      else fx = Math.min(-0.022, fx)

      positions[ptr++] = fx
      positions[ptr++] = fy
      positions[ptr++] = fz
      gyrus[gPtr++] = g
    }
  }

  const indices: number[] = []
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * cols + iu
      const b = a + 1
      const c = a + cols
      const d = c + 1
      indices.push(a, c, b, b, c, d)
    }
  }
  const idx = new Uint32Array(indices)
  return { positions, normals: computeNormals(positions, idx), gyrus, indices: idx }
}

/**
 * Sculpt the paired cerebellum tucked beneath the occipital lobes with signature horizontal folia.
 */
function sculptCerebellum(segU = 44, segV = 28): MeshData {
  const cols = segU + 1
  const rows = segV + 1
  const count = cols * rows
  const positions = new Float32Array(count * 3)
  const gyrus = new Float32Array(count)

  let ptr = 0
  let gPtr = 0
  for (let iv = 0; iv <= segV; iv++) {
    const v = 0.008 + (iv / segV) * (Math.PI - 0.016)
    const sinV = Math.sin(v)
    const cosV = Math.cos(v)
    for (let iu = 0; iu <= segU; iu++) {
      const u = (iu / segU) * Math.PI * 2
      const ux = sinV * Math.cos(u)
      const uy = cosV
      const uz = sinV * Math.sin(u)

      // Paired bi-lobed cerebellar contour nestled cleanly beneath the occipital lobes
      const lobe = 1 - 0.22 * Math.exp(-sq(ux / 0.28))
      let x = ux * 0.42
      let y = -0.32 + uy * 0.2 * lobe
      let z = -0.49 + uz * 0.25 * lobe

      // Fine horizontal cerebellar folia striations
      const foliaWave = Math.sin(54 * y + 10 * z + 2.5 * Math.sin(7 * x))
      const folia = clamp(0.5 + 0.5 * (1 - Math.sqrt(foliaWave * foliaWave + 0.06)) * 1.4 - 0.2, 0, 1)
      const disp = (folia - 0.5) * 0.014

      x += ux * disp
      y += uy * disp
      z += uz * disp

      positions[ptr++] = x
      positions[ptr++] = y
      positions[ptr++] = z
      gyrus[gPtr++] = folia
    }
  }

  const indices: number[] = []
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * cols + iu
      const b = a + 1
      const c = a + cols
      const d = c + 1
      indices.push(a, c, b, b, c, d)
    }
  }
  const idx = new Uint32Array(indices)
  return { positions, normals: computeNormals(positions, idx), gyrus, indices: idx }
}

/**
 * Sculpt the brainstem (midbrain → pons bulge → tapering medulla oblongata).
 */
function sculptBrainstem(segU = 32, segV = 28): MeshData {
  const cols = segU + 1
  const rows = segV + 1
  const count = cols * rows
  const positions = new Float32Array(count * 3)
  const gyrus = new Float32Array(count)

  let ptr = 0
  let gPtr = 0
  for (let iv = 0; iv <= segV; iv++) {
    const t = iv / segV // 0 top (midbrain) -> 1 bottom (medulla)
    const y = -0.18 - t * 0.64
    // Gentle posterior curve down the brainstem
    const cz = -0.14 - t * 0.14 + 0.04 * Math.sin(t * Math.PI)
    // Pons anterior swelling around t = 0.28
    const pons = Math.exp(-sq((t - 0.28) / 0.19))
    const rx = (0.125 - t * 0.055) + 0.045 * pons
    const rz = (0.11 - t * 0.045) + 0.055 * pons
    // Taper closed gently at the bottom end
    const cap = smoothstep(1.0, 0.92, t)

    for (let iu = 0; iu <= segU; iu++) {
      const u = (iu / segU) * Math.PI * 2
      const cu = Math.cos(u)
      const su = Math.sin(u)
      const anteriorBoost = su > 0 ? 1 + 0.28 * pons * su : 1
      const x = cu * rx * cap
      const z = cz + su * rz * anteriorBoost * cap
      // Subtle vertical axonal fiber sheen along the brainstem
      const fiber = 0.42 + 0.22 * Math.sin(14 * u + t * 2.5) * Math.sin(t * Math.PI)

      positions[ptr++] = x
      positions[ptr++] = y
      positions[ptr++] = z
      gyrus[gPtr++] = clamp(fiber, 0, 1)
    }
  }

  const indices: number[] = []
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * cols + iu
      const b = a + 1
      const c = a + cols
      const d = c + 1
      indices.push(a, c, b, b, c, d)
    }
  }
  const idx = new Uint32Array(indices)
  return { positions, normals: computeNormals(positions, idx), gyrus, indices: idx }
}

/** Merge multiple MeshData blocks into one GPU-friendly draw buffer. */
function mergeMeshes(list: MeshData[]): MeshData {
  let totalVerts = 0
  let totalIdx = 0
  for (const m of list) {
    totalVerts += m.gyrus.length
    totalIdx += m.indices.length
  }
  const positions = new Float32Array(totalVerts * 3)
  const normals = new Float32Array(totalVerts * 3)
  const gyrus = new Float32Array(totalVerts)
  const indices = new Uint32Array(totalIdx)

  let vOff = 0
  let iOff = 0
  for (const m of list) {
    positions.set(m.positions, vOff * 3)
    normals.set(m.normals, vOff * 3)
    gyrus.set(m.gyrus, vOff)
    for (let i = 0; i < m.indices.length; i++) {
      indices[iOff + i] = m.indices[i] + vOff
    }
    vOff += m.gyrus.length
    iOff += m.indices.length
  }
  return { positions, normals, gyrus, indices }
}

/** Complete anatomical 3D brain surface: left/right hemispheres, cerebellum, and brainstem. */
export function buildBrainMesh(): MeshData {
  return mergeMeshes([
    sculptHemisphere(-1),
    sculptHemisphere(1),
    sculptCerebellum(),
    sculptBrainstem(),
  ])
}

/**
 * Sample crisp micro-synaptic points strictly along the gyral crowns of the sculpted cortex,
 * reinforcing 3D anatomical folds without random point-cloud clutter.
 */
export function buildCortexPoints(mesh: MeshData, count = 2400): {
  positions: Float32Array
  sizes: Float32Array
  phases: Float32Array
} {
  const rnd = mulberry32(42)
  const nVerts = mesh.gyrus.length
  const positions = new Float32Array(count * 3)
  const sizes = new Float32Array(count)
  const phases = new Float32Array(count)

  let placed = 0
  let tries = 0
  while (placed < count && tries < count * 20) {
    tries++
    const idx = Math.floor(rnd() * nVerts)
    const g = mesh.gyrus[idx]
    // Strongly bias points onto gyral crowns so sulci stay dark, crisp, and legible
    if (g < 0.42 && rnd() > 0.08) continue
    const bx = mesh.positions[idx * 3]
    const by = mesh.positions[idx * 3 + 1]
    const bz = mesh.positions[idx * 3 + 2]
    const nx = mesh.normals[idx * 3]
    const ny = mesh.normals[idx * 3 + 1]
    const nz = mesh.normals[idx * 3 + 2]
    // Lift infinitesimally off the cortex surface for clean depth separation
    const lift = 0.004 + rnd() * 0.012
    positions[placed * 3] = bx + nx * lift
    positions[placed * 3 + 1] = by + ny * lift
    positions[placed * 3 + 2] = bz + nz * lift
    sizes[placed] = (0.55 + 0.9 * Math.pow(rnd(), 2.2)) * (0.65 + 0.55 * g)
    phases[placed] = rnd() * Math.PI * 2
    placed++
  }

  return { positions, sizes, phases }
}

/**
 * Internal white-matter connectome tracts: corpus callosum bridges, longitudinal association
 * bundles, and corticospinal pathways for serene ambient neural firing.
 */
export function buildConnectomeTracts(count = 34): V3[][] {
  const rnd = mulberry32(109)
  const tracts: V3[][] = []

  // 1. Corpus callosum (inter-hemispheric arches)
  for (let i = 0; i < 12; i++) {
    const z = -0.62 + (i / 11) * 1.28 + (rnd() - 0.5) * 0.08
    const y = 0.14 + 0.24 * Math.cos(z * 1.2) + (rnd() - 0.5) * 0.1
    const span = 0.34 + 0.2 * (1 - Math.abs(z) * 0.6)
    const a: V3 = [-span, y - 0.06, z]
    const b: V3 = [span, y - 0.06, z + (rnd() - 0.5) * 0.12]
    const mid: V3 = [0, y + 0.14, (a[2] + b[2]) * 0.5]
    tracts.push(quadCurve(a, mid, b, 24))
  }

  // 2. Intra-hemispheric longitudinal & arcuate association fibers (both hemispheres)
  for (const side of [-1, 1] as const) {
    for (let i = 0; i < 8; i++) {
      const z0 = 0.25 + rnd() * 0.45
      const z1 = -0.25 - rnd() * 0.48
      const y0 = -0.05 + rnd() * 0.42
      const y1 = -0.08 + rnd() * 0.44
      const x0 = side * (0.22 + rnd() * 0.24)
      const x1 = side * (0.22 + rnd() * 0.24)
      const mid: V3 = [side * (0.28 + rnd() * 0.14), Math.max(y0, y1) + 0.12, (z0 + z1) * 0.48]
      tracts.push(quadCurve([x0, y0, z0], mid, [x1, y1, z1], 24))
    }
  }

  // 3. Projection / corticospinal fibers sweeping down toward the brainstem
  for (let i = 0; i < Math.max(6, count - tracts.length); i++) {
    const side = i % 2 === 0 ? -1 : 1
    const a: V3 = [side * (0.18 + rnd() * 0.26), 0.32 + rnd() * 0.18, -0.22 + rnd() * 0.48]
    const b: V3 = [side * 0.04, -0.56 - rnd() * 0.14, -0.2 - rnd() * 0.05]
    const mid: V3 = [side * 0.13, -0.08, -0.1]
    tracts.push(quadCurve(a, mid, b, 22))
  }

  return tracts
}

function quadCurve(a: V3, c: V3, b: V3, steps = 28): V3[] {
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

/** Where each branch lives: anatomically balanced lobes spread cleanly across both hemispheres. */
const LOBES: Record<string, V3> = {
  experience: [-0.62, 0.36, 0.68],   // Left prefrontal / frontal
  story: [0.62, 0.32, 0.7],          // Right prefrontal / frontal
  research: [-0.52, 0.78, -0.26],    // Left superior parietal
  projects: [0.7, 0.56, -0.14],      // Right parietal-temporal
  offduty: [-0.76, -0.22, -0.34],    // Left posterior temporal / cerebellar
  connect: [0.46, -0.12, -0.84],     // Right occipital
}

/** How deep each kind sits: branches just inside the cortex, leaves resting on the cortical crown. */
const DEPTH = { root: 0, section: 0.62, group: 0.82, project: 0.97, entry: 0.97 } as const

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
      const n = kids.length
      const ring = n > 7 ? (i % 2 ? 0.22 : 0.39) : k.kind === 'group' ? 0.52 : 0.32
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

/** Legacy helper kept for compatibility. */
export function cloud(count = 6000, links = 1400): { points: Float32Array; mesh: Float32Array } {
  const rnd = mulberry32(7)
  const pts: V3[] = []
  while (pts.length < count) {
    const p: V3 = [(rnd() * 2 - 1) * 0.75, (rnd() * 2 - 1) * 1.05 - 0.15, (rnd() * 2 - 1) * 1.05]
    const f = shape(p)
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
export function arc(a: V3, b: V3, pull = 0.26, steps = 32): V3[] {
  const c: V3 = [((a[0] + b[0]) / 2) * (1 - pull), ((a[1] + b[1]) / 2) * (1 - pull), ((a[2] + b[2]) / 2) * (1 - pull)]
  return quadCurve(a, c, b, steps)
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
