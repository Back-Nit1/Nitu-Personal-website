import { memo, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type WheelEvent as RWheelEvent } from 'react'
import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  Float32BufferAttribute,
  FrontSide,
  Group,
  Line,
  Mesh,
  NearestFilter,
  NormalBlending,
  PerspectiveCamera,
  Points,
  Raycaster,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  TubeGeometry,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderer,
} from 'three'
import { nodes, childrenOf, get, leafCount, relatedOf, routeOf, sectionOf } from '../content/index.ts'
import { viewOf, type Rect, type View } from './layout.ts'
import { arc, buildBrainMesh, buildConnectomeTracts, buildCortexPoints, pos3, type V3 } from './brain.ts'

interface Props {
  active: string
  compact: boolean
  w: number
  h: number
  /** The part of the stage the camera frames (the rest sits under the reading panel or the guide). */
  rect: Rect
  /** Off screen or fully covered by a sheet: pause heavy work and remove from a11y tree. */
  paused: boolean
  /** True when the brain canvas is completely covered by a full-screen panel. */
  occluded?: boolean
}

const treeEdges = nodes.filter((n) => n.parent).map((n) => [n.parent!, n.id] as const)
const FOV = 35
const TAN = Math.tan((FOV / 2) * (Math.PI / 180))
const SIZE = { root: 0.14, section: 0.125, group: 0.09, project: 0.075, entry: 0.075 } as const

const subs = new Map(
  nodes.map((n) => {
    if (n.kind === 'root' || !childrenOf(n.id).length) return [n.id, undefined] as const
    const c = leafCount(n.id)
    return [n.id, n.id === 'projects' || n.kind === 'group' ? `${c} projects` : `${c} entries`] as const
  }),
)

/** Crisp 16x16 retro pixel-art energy orb for neuron cores and moving action-potential sparks. */
function glowTexture() {
  const s = 16
  const c = document.createElement('canvas')
  c.width = c.height = s
  const g = c.getContext('2d')!
  const mid = (s - 1) / 2
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const dx = Math.abs(x - mid)
      const dy = Math.abs(y - mid)
      // Retro pixel diamond + circular falloff stepped into crisp alpha bands
      const d = Math.hypot(dx, dy) * 0.72 + (dx + dy) * 0.28
      const norm = d / (s * 0.5)
      let a = 0
      if (norm < 0.22) a = 1.0
      else if (norm < 0.42) a = 0.78
      else if (norm < 0.64) a = 0.34
      else if (norm < 0.84) a = 0.12
      if (a > 0) {
        g.fillStyle = `rgba(255,255,255,${a})`
        g.fillRect(x, y, 1, 1)
      }
    }
  }
  const tex = new CanvasTexture(c)
  tex.magFilter = NearestFilter
  tex.minFilter = NearestFilter
  tex.generateMipmaps = false
  return tex
}

/** Crisp 24x24 pixel-art expanding ring for synaptic arrival ripples. */
function ringTexture() {
  const s = 24
  const c = document.createElement('canvas')
  c.width = c.height = s
  const g = c.getContext('2d')!
  const mid = (s - 1) / 2
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const r = Math.hypot(x - mid, y - mid)
      if (r >= 9.2 && r <= 10.8) {
        g.fillStyle = 'rgba(255,255,255,0.95)'
        g.fillRect(x, y, 1, 1)
      }
    }
  }
  const tex = new CanvasTexture(c)
  tex.magFilter = NearestFilter
  tex.minFilter = NearestFilter
  tex.generateMipmaps = false
  return tex
}

// --- Custom Shaders ---

const MAX_HOTSPOTS = 8

/**
 * Sculpted anatomical 3D cortex shader:
 * - Shades deep sulci vs plump gyral crowns with soft multi-directional studio lighting
 * - Renders crisp scientific Fresnel glass rim along silhouettes and cortical folds
 * - Dynamically illuminates nearby cortical gyri in branch colors when neurons fire (fMRI-like glow)
 */
const cortexShader = {
  vertexShader: `
    attribute float aGyrus;
    varying vec3 vNormal;
    varying vec3 vViewDir;
    varying vec3 vLocalPos;
    varying float vGyrus;
    void main() {
      vGyrus = aGyrus;
      vLocalPos = position;
      vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
      vNormal = normalize(normalMatrix * normal);
      vViewDir = normalize(-mvPos.xyz);
      gl_Position = projectionMatrix * mvPos;
    }
  `,
  fragmentShader: `
    uniform float uTime;
    uniform float uCalm;
    uniform float uBackPass;
    uniform vec4 uHotspots[${MAX_HOTSPOTS}];
    uniform vec3 uHotColors[${MAX_HOTSPOTS}];
    varying vec3 vNormal;
    varying vec3 vViewDir;
    varying vec3 vLocalPos;
    varying float vGyrus;

    // Classic 4x4 Bayer ordered dithering matrix for crisp retro hi-bit pixel shading
    float bayer4(vec2 p) {
      vec2 m = mod(floor(p), 4.0);
      int idx = int(m.y) * 4 + int(m.x);
      if (idx == 0) return 0.0 / 16.0;
      if (idx == 1) return 8.0 / 16.0;
      if (idx == 2) return 2.0 / 16.0;
      if (idx == 3) return 10.0 / 16.0;
      if (idx == 4) return 12.0 / 16.0;
      if (idx == 5) return 4.0 / 16.0;
      if (idx == 6) return 14.0 / 16.0;
      if (idx == 7) return 6.0 / 16.0;
      if (idx == 8) return 3.0 / 16.0;
      if (idx == 9) return 11.0 / 16.0;
      if (idx == 10) return 1.0 / 16.0;
      if (idx == 11) return 9.0 / 16.0;
      if (idx == 12) return 15.0 / 16.0;
      if (idx == 13) return 7.0 / 16.0;
      if (idx == 14) return 13.0 / 16.0;
      return 5.0 / 16.0;
    }

    vec3 quantizeDither(vec3 c, float levels, float d) {
      return floor(c * levels + d) / levels;
    }

    void main() {
      vec3 N = normalize(vNormal);
      vec3 V = normalize(vViewDir);
      if (!gl_FrontFacing) N = -N;

      float dither = bayer4(gl_FragCoord.xy);
      float ndotv = clamp(dot(N, V), 0.0, 1.0);
      float fresnel = pow(1.0 - ndotv, 2.5);
      float rimSharp = pow(1.0 - ndotv, 4.2);

      if (uBackPass > 0.5) {
        vec3 backCol = mix(vec3(0.02, 0.035, 0.08), vec3(0.08, 0.14, 0.28), fresnel);
        float alpha = (0.16 + 0.18 * fresnel) * mix(0.65, 1.0, uCalm);
        if (alpha < dither * 0.28) discard;
        gl_FragColor = vec4(quantizeDither(backCol, 6.0, dither), alpha);
        #include <colorspace_fragment>
        return;
      }

      // Studio three-point lighting in view space for crisp 3D cortical folds
      vec3 L1 = normalize(vec3(0.55, 0.72, 0.65));
      vec3 L2 = normalize(vec3(-0.7, 0.25, 0.45));
      vec3 L3 = normalize(vec3(0.1, -0.65, 0.55));

      float diff1 = max(dot(N, L1), 0.0);
      float diff2 = max(dot(N, L2), 0.0);
      float diff3 = max(dot(N, L3), 0.0);

      vec3 H1 = normalize(L1 + V);
      float spec = pow(max(dot(N, H1), 0.0), 26.0) * smoothstep(0.36, 0.95, vGyrus);

      // Soften inner medial wall so translucent hemispheres show a clean longitudinal cleft
      float medialSoft = mix(0.22, 1.0, smoothstep(0.05, 0.25, abs(vLocalPos.x)));
      float sulcusAO = mix(0.1, 1.0, smoothstep(0.14, 0.86, vGyrus));

      // Slightly richer retro indie-game indigo/cyan palette
      vec3 sulcusColor = vec3(0.015, 0.025, 0.068);
      vec3 gyrusColor  = vec3(0.12, 0.20, 0.38);
      vec3 rimColor    = vec3(0.42, 0.78, 1.0);
      vec3 crownHighlight = vec3(0.72, 0.9, 1.0);

      vec3 col = mix(sulcusColor, gyrusColor, smoothstep(0.16, 0.88, vGyrus));
      col *= (0.34 + 0.68 * diff1 + 0.25 * diff2 + 0.14 * diff3) * sulcusAO;

      float crest = smoothstep(0.56, 0.96, vGyrus);
      col += crownHighlight * (spec * 0.42 + crest * diff1 * 0.18) * medialSoft;
      col += rimColor * (fresnel * 0.52 + rimSharp * 0.42) * (0.42 + 0.58 * sulcusAO) * medialSoft;

      // Real-time cortical neural-activity illumination from nearby firing neurons/pulses
      vec3 neuralGlow = vec3(0.0);
      for (int i = 0; i < ${MAX_HOTSPOTS}; i++) {
        float inten = uHotspots[i].w;
        if (inten > 0.005) {
          float d = distance(vLocalPos, uHotspots[i].xyz);
          float falloff = exp(-d * d * 9.5) * inten;
          neuralGlow += uHotColors[i] * falloff * (0.48 + 0.78 * vGyrus);
        }
      }
      col += neuralGlow * 0.95;

      // Ordered Bayer dithering + quantized retro color bands
      col = quantizeDither(clamp(col, 0.0, 1.0), 7.0, dither);

      float baseAlpha = mix(0.56, 0.32, ndotv) * mix(0.55, 1.0, medialSoft);
      float ridgeAlpha = smoothstep(0.46, 0.94, vGyrus) * 0.2 * medialSoft;
      float rawAlpha = clamp((baseAlpha + ridgeAlpha + fresnel * 0.38 * medialSoft + length(neuralGlow) * 0.28) * mix(0.78, 1.0, uCalm), 0.08, 0.94);
      // Stepped pixel translucency via Bayer dithering
      float alpha = floor(rawAlpha * 6.0 + dither) / 6.0;

      gl_FragColor = vec4(col, alpha);
      #include <colorspace_fragment>
    }
  `,
}

/**
 * Gyral crown micro-synapses: crisp square 1px-2px pixel glints twinkling along cortical folds.
 */
const synapsePointsShader = {
  vertexShader: `
    attribute float aSize;
    attribute float aPhase;
    uniform float uTime;
    uniform float uPixelRatio;
    uniform float uCalm;
    varying float vAlpha;
    void main() {
      vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
      float twinkle = 0.45 + 0.55 * step(0.15, sin(uTime * 1.4 + aPhase));
      vAlpha = twinkle * mix(0.35, 0.78, uCalm);
      gl_PointSize = aSize > 1.15 ? 2.0 : 1.0;
      gl_Position = projectionMatrix * mvPos;
    }
  `,
  fragmentShader: `
    varying float vAlpha;
    void main() {
      vec3 col = vec3(0.74, 0.9, 1.0);
      gl_FragColor = vec4(col, vAlpha);
      #include <colorspace_fragment>
    }
  `,
}

/**
 * Batched white-matter connectome tracts: renders all 34 internal fiber tracts + silky continuous
 * ambient firing waves in a single draw call.
 */
const tractShader = {
  vertexShader: `
    attribute float aT;
    attribute float aSeed;
    varying float vT;
    varying float vSeed;
    void main() {
      vT = aT;
      vSeed = aSeed;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform float uTime;
    uniform float uCalm;
    varying float vT;
    varying float vSeed;
    void main() {
      // Smooth repeating cycle per tract with gentle organic period variation
      float period = 4.6 + fract(vSeed * 13.37) * 4.4;
      float phase = fract((uTime + vSeed * 29.1) / period);
      // Map phase across [-0.25, 1.25] so the pulse glides cleanly in and out with zero pop
      float head = phase * 1.55 - 0.22;
      float lead = smoothstep(head + 0.06, head - 0.01, vT);
      float trail = smoothstep(head - 0.32, head, vT);
      float pulse = lead * pow(trail, 2.4);
      float endFade = smoothstep(0.0, 0.1, vT) * smoothstep(1.0, 0.9, vT);

      vec3 baseCol = vec3(0.28, 0.46, 0.74);
      vec3 pulseCol = vec3(0.72, 0.9, 1.0);
      vec3 col = mix(baseCol, pulseCol, pulse);
      float alpha = (0.045 + pulse * 0.48 * endFade) * mix(0.28, 1.0, uCalm);
      gl_FragColor = vec4(col, alpha);
      #include <colorspace_fragment>
    }
  `,
}

/**
 * Volumetric 3D Tube Axon Shader:
 * - Physical radial wave expansion where the action potential travels
 * - Smooth Gaussian-like depolarization front & exponential repolarization tail (zero hard edge pop)
 * - Supports 2 concurrent overlapping pulses per axon for silky-smooth cascades
 */
const axonTubeShader = {
  vertexShader: `
    uniform float uHead0;
    uniform float uGain0;
    uniform float uHead1;
    uniform float uGain1;
    uniform float uTail;
    varying float vT;
    varying float vRim;

    float pulseAt(float t, float head, float tail) {
      float lead = smoothstep(head + 0.045, head - 0.012, t);
      float trail = smoothstep(head - tail, head, t);
      return lead * pow(trail, 2.2);
    }

    void main() {
      vT = uv.x;
      float p0 = uGain0 * pulseAt(vT, uHead0, uTail);
      float p1 = uGain1 * pulseAt(vT, uHead1, uTail);
      float p = clamp(p0 + p1, 0.0, 1.25);

      // Gentle radial wave swelling as the electrical impulse passes along the axon
      vec3 displaced = position + normal * (p * 0.0055);
      vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
      vec3 N = normalize(normalMatrix * normal);
      vec3 V = normalize(-mvPos.xyz);
      vRim = pow(max(dot(N, V), 0.0), 0.7);
      gl_Position = projectionMatrix * mvPos;
    }
  `,
  fragmentShader: `
    uniform vec3 uColor;
    uniform float uBase;
    uniform float uHead0;
    uniform float uGain0;
    uniform float uHead1;
    uniform float uGain1;
    uniform float uTail;
    varying float vT;
    varying float vRim;

    float pulseAt(float t, float head, float tail) {
      float lead = smoothstep(head + 0.045, head - 0.012, t);
      float trail = smoothstep(head - tail, head, t);
      return lead * pow(trail, 2.2);
    }

    void main() {
      float p0 = uGain0 * pulseAt(vT, uHead0, uTail);
      float p1 = uGain1 * pulseAt(vT, uHead1, uTail);
      float p = clamp(p0 + p1, 0.0, 1.25);
      float endFade = smoothstep(0.0, 0.05, vT) * smoothstep(1.0, 0.95, vT);
      float glow = p * endFade;

      vec3 col = mix(uColor, vec3(1.0), clamp(glow * 0.72, 0.0, 1.0));
      float alpha = clamp((uBase + glow * 1.1) * (0.45 + 0.55 * vRim), 0.0, 1.0);
      gl_FragColor = vec4(col, alpha);
      #include <colorspace_fragment>
    }
  `,
}

/** Related cross-link arc shader (smooth gentle dashed/flowing bridge between related neurons). */
const crossArcShader = {
  vertexShader: `
    attribute float aT;
    varying float vT;
    void main() {
      vT = aT;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform vec3 uColor;
    uniform float uTime;
    uniform float uOpacity;
    varying float vT;
    void main() {
      float head = fract(uTime * 0.42) * 1.4 - 0.2;
      float lead = smoothstep(head + 0.08, head - 0.02, vT);
      float trail = smoothstep(head - 0.35, head, vT);
      float p = lead * pow(trail, 2.0);
      float endFade = smoothstep(0.0, 0.08, vT) * smoothstep(1.0, 0.92, vT);
      vec3 col = mix(uColor, vec3(1.0), p * 0.65);
      float a = uOpacity * (0.28 + p * 0.72) * endFade;
      gl_FragColor = vec4(col, a);
      #include <colorspace_fragment>
    }
  `,
}

/** Action-potential travel speed in brain units/sec, plus smooth trailing decay length. */
const SPEED = 0.78
const TAIL = 0.24

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v)
const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1)
  return t * t * (3 - 2 * t)
}
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches

interface Frame {
  yaw: number
  pitch: number
  look: number
  dist: number
}

function frameFor(view: View, active: string, rect: Rect, h: number, whole: boolean, yawNow: number): Frame {
  const px = Math.max(180, Math.min(rect.w, rect.h))
  const homeDist = ((rect.w < 600 ? 0.94 : 1.18) * h) / (2 * TAN * px * 0.49)
  if (active === 'root' || whole) return { yaw: yawNow, pitch: 0.22, look: 0, dist: homeDist }
  const pts = view.focus.map((id) => pos3[id])
  const c: V3 = [0, 1, 2].map((k) => pts.reduce((s, p) => s + p[k], 0) / pts.length) as V3
  const a = pos3[active]
  const f: V3 = [c[0] * 0.48 + a[0] * 0.52, c[1] * 0.48 + a[1] * 0.52, c[2] * 0.48 + a[2] * 0.52]
  const yaw = Math.atan2(-f[0], f[2])
  const flat = Math.hypot(f[0], f[2])
  const pitch = clamp(Math.atan2(f[1], flat), -0.82, 0.82)
  const r = Math.max(0.2, ...pts.map((p) => Math.hypot(p[0] - f[0], p[1] - f[1], p[2] - f[2]))) + 0.14
  const dist = Math.min(homeDist, Math.max(0.7, (r * h) / (2 * TAN * px * 0.42)))
  return { yaw, pitch, look: Math.hypot(f[0], f[1], f[2]) * 0.85, dist }
}

function accent(section?: string): Color {
  const v = section ? getComputedStyle(document.documentElement).getPropertyValue(`--c-${section}`).trim() : ''
  return new Color(v || '#ffffff')
}

const nodeIdOf = (t: EventTarget | null): string | null =>
  (t as Element | null)?.closest?.('a.node')?.id.slice(5) ?? null

interface ActivePulse {
  x: number
  t0: number
  gain: number
  landed: boolean
}

/** The portfolio as an interactive 3D anatomical brain: every project and role is a neuron you can fly to. */
export default memo(function Brain({ active, compact, w, h, rect, paused, occluded = false }: Props) {
  const host = useRef<HTMLElement>(null)
  const tipRef = useRef<HTMLDivElement>(null)
  const labelRefs = useRef(new Map<string, HTMLAnchorElement>())
  const view = useMemo(() => viewOf(active, compact, !compact), [active, compact])
  const [hot, setHot] = useState<string | null>(null)
  const [whole, setWhole] = useState(false)
  const [zoomMul, setZoomMul] = useState(1)
  useEffect(() => {
    setWhole(false)
    setZoomMul(1)
  }, [active])

  const live = useRef({ active, view, rect, w, h, paused, hot, whole, zoomMul })
  live.current = { active, view, rect, w, h, paused, hot, whole, zoomMul }

  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  const vel = useRef({ yaw: 0, pitch: 0 })
  const pointer = useRef<Vector2 | null>(null)
  const spin = useRef({ yaw: -0.62, idleUntil: 0 })
  const turn = useRef({ yaw: 0, pitch: 0 })

  // Only render DOM <a> nodes for awake + currently hovered nodes so no dormant empty links clutter a11y.
  const visibleNodes = useMemo(() => {
    const shown = new Set(view.awake)
    if (hot) shown.add(hot)
    return nodes.filter((n) => shown.has(n.id))
  }, [view.awake, hot])

  useEffect(() => {
    const el = host.current
    if (!el) return
    const PIXEL_SCALE = 3
    const renderer = new WebGLRenderer({ antialias: false, alpha: true, powerPreference: 'high-performance' })
    const pr = 1
    renderer.setPixelRatio(pr)
    renderer.domElement.className = 'brain-canvas'
    renderer.domElement.setAttribute('aria-hidden', 'true')
    el.prepend(renderer.domElement)

    const scene = new Scene()
    const camera = new PerspectiveCamera(FOV, 1, 0.02, 30)
    const brain = new Group()
    brain.rotation.order = 'XYZ'
    scene.add(brain)

    const glow = glowTexture()
    const ring = ringTexture()

    // 1. Sculpted 3D Anatomical Brain Surface (Hemispheres + Cerebellum + Brainstem)
    const meshData = buildBrainMesh()
    const cortexGeo = new BufferGeometry()
    cortexGeo.setAttribute('position', new BufferAttribute(meshData.positions, 3))
    cortexGeo.setAttribute('normal', new BufferAttribute(meshData.normals, 3))
    cortexGeo.setAttribute('aGyrus', new BufferAttribute(meshData.gyrus, 1))
    cortexGeo.setIndex(new BufferAttribute(meshData.indices, 1))

    const hotspotUniform = Array.from({ length: MAX_HOTSPOTS }, () => new Vector4(0, 0, 0, 0))
    const hotColorUniform = Array.from({ length: MAX_HOTSPOTS }, () => new Color(0x6fd0f2))

    const sharedCortexUniforms = {
      uTime: { value: 0 },
      uCalm: { value: 1 },
      uHotspots: { value: hotspotUniform },
      uHotColors: { value: hotColorUniform },
    }

    const backCortexMat = new ShaderMaterial({
      vertexShader: cortexShader.vertexShader,
      fragmentShader: cortexShader.fragmentShader,
      uniforms: { ...sharedCortexUniforms, uBackPass: { value: 1 } },
      transparent: true,
      depthWrite: false,
      side: BackSide,
      blending: NormalBlending,
    })
    const backCortex = new Mesh(cortexGeo, backCortexMat)
    backCortex.renderOrder = 0
    brain.add(backCortex)

    const frontCortexMat = new ShaderMaterial({
      vertexShader: cortexShader.vertexShader,
      fragmentShader: cortexShader.fragmentShader,
      uniforms: { ...sharedCortexUniforms, uBackPass: { value: 0 } },
      transparent: true,
      depthWrite: false,
      side: FrontSide,
      blending: NormalBlending,
    })
    const frontCortex = new Mesh(cortexGeo, frontCortexMat)
    frontCortex.renderOrder = 3
    brain.add(frontCortex)

    // 2. Internal White-Matter Connectome Tracts (1 batched merged-tube draw call with silky ambient firing)
    const tracts = buildConnectomeTracts(34)
    const tractMat = new ShaderMaterial({
      ...tractShader,
      uniforms: { uTime: { value: 0 }, uCalm: { value: 1 } },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    })
    const tTubePos: number[] = []
    const tTubeT: number[] = []
    const tTubeSeed: number[] = []
    const tTubeIdx: number[] = []
    let tVertOffset = 0
    tracts.forEach((pts, ti) => {
      const curve = new CatmullRomCurve3(pts.map((p) => new Vector3(...p)))
      const tube = new TubeGeometry(curve, 22, 0.0032, 4, false)
      const pAttr = tube.getAttribute('position')
      const uvAttr = tube.getAttribute('uv')
      const seed = (ti + 1) * 0.6180339887
      for (let i = 0; i < pAttr.count; i++) {
        tTubePos.push(pAttr.getX(i), pAttr.getY(i), pAttr.getZ(i))
        tTubeT.push(uvAttr.getX(i))
        tTubeSeed.push(seed)
      }
      const idx = tube.getIndex()!
      for (let i = 0; i < idx.count; i++) {
        tTubeIdx.push(idx.getX(i) + tVertOffset)
      }
      tVertOffset += pAttr.count
      tube.dispose()
    })
    const mergedTractGeo = new BufferGeometry()
    mergedTractGeo.setAttribute('position', new Float32BufferAttribute(tTubePos, 3))
    mergedTractGeo.setAttribute('aT', new Float32BufferAttribute(tTubeT, 1))
    mergedTractGeo.setAttribute('aSeed', new Float32BufferAttribute(tTubeSeed, 1))
    mergedTractGeo.setIndex(tTubeIdx)
    const connectomeMesh = new Mesh(mergedTractGeo, tractMat)
    connectomeMesh.renderOrder = 1
    brain.add(connectomeMesh)

    // 3. Gyral Crown Micro-Synapses (delicate luminous cortical points strictly on gyri)
    const cp = buildCortexPoints(meshData, 2400)
    const cpGeo = new BufferGeometry()
    cpGeo.setAttribute('position', new BufferAttribute(cp.positions, 3))
    cpGeo.setAttribute('aSize', new BufferAttribute(cp.sizes, 1))
    cpGeo.setAttribute('aPhase', new BufferAttribute(cp.phases, 1))
    const cpMat = new ShaderMaterial({
      ...synapsePointsShader,
      uniforms: { uTime: { value: 0 }, uPixelRatio: { value: pr }, uCalm: { value: 1 } },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    })
    const cortexPoints = new Points(cpGeo, cpMat)
    cortexPoints.renderOrder = 4
    brain.add(cortexPoints)

    // 4. Portfolio Neurons (3D glowing soma core + smooth halo aura)
    const somaGeo = new SphereGeometry(0.015, 14, 10)
    const neurons = new Map<
      string,
      {
        sprite: Sprite
        mat: SpriteMaterial
        soma: Mesh
        somaMat: ShaderMaterial
        base: number
        color: Color
        charge: number
        chargeTarget: number
      }
    >()

    for (const n of nodes) {
      const col = n.kind === 'root' ? new Color('#e8f2ff') : accent(sectionOf(n.id))
      const mat = new SpriteMaterial({
        map: glow,
        color: col.clone(),
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      })
      const sprite = new Sprite(mat)
      sprite.position.set(...pos3[n.id])
      sprite.userData.id = n.id
      sprite.renderOrder = 5
      const base = SIZE[n.kind]
      sprite.scale.setScalar(base)
      brain.add(sprite)

      // Crisp 3D sphere nucleus inside each halo for clean high-craft definition
      const somaMat = new ShaderMaterial({
        vertexShader: `
          varying vec3 vN;
          varying vec3 vV;
          void main() {
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vN = normalize(normalMatrix * normal);
            vV = normalize(-mv.xyz);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: `
          uniform vec3 uColor;
          uniform float uOpacity;
          varying vec3 vN;
          varying vec3 vV;
          void main() {
            float core = pow(max(dot(normalize(vN), normalize(vV)), 0.0), 1.4);
            vec3 c = mix(uColor, vec3(1.0), core * 0.78);
            gl_FragColor = vec4(c, uOpacity);
            #include <colorspace_fragment>
          }
        `,
        uniforms: { uColor: { value: col.clone() }, uOpacity: { value: 0.9 } },
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      })
      const soma = new Mesh(somaGeo, somaMat)
      soma.position.set(...pos3[n.id])
      soma.scale.setScalar(n.kind === 'root' ? 1.35 : n.kind === 'section' ? 1.15 : n.kind === 'group' ? 0.85 : 0.7)
      soma.renderOrder = 6
      brain.add(soma)

      neurons.set(n.id, { sprite, mat, soma, somaMat, base, color: col, charge: 0, chargeTarget: 0 })
    }

    // 5. Portfolio Tree Axons (3D smooth TubeGeometry + silky traveling action-potential waves)
    const axons = treeEdges.map(([a, b]) => {
      const pts = arc(pos3[a], pos3[b], 0.25, 32)
      const curve = new CatmullRomCurve3(pts.map((p) => new Vector3(...p)))
      const length = curve.getLength()
      const isTrunk = a === 'root'
      const geo = new TubeGeometry(curve, 32, isTrunk ? 0.0062 : 0.0046, 6, false)
      const col = accent(sectionOf(b))
      const mat = new ShaderMaterial({
        ...axonTubeShader,
        uniforms: {
          uColor: { value: col.clone() },
          uBase: { value: 0.16 },
          uHead0: { value: -2 },
          uGain0: { value: 0 },
          uHead1: { value: -2 },
          uGain1: { value: 0 },
          uTail: { value: Math.min(0.62, TAIL / Math.max(0.25, length)) },
        },
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      })
      const mesh = new Mesh(geo, mat)
      mesh.renderOrder = 2
      brain.add(mesh)

      const smat = new SpriteMaterial({
        map: glow,
        color: col.clone().lerp(new Color('#ffffff'), 0.65),
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      })
      const head = new Sprite(smat)
      head.visible = false
      head.renderOrder = 6
      brain.add(head)

      return { a, b, curve, pts, mat, u: mat.uniforms, head, smat, col, dur: Math.max(0.48, length / SPEED) }
    })
    const into = new Map(axons.map((x, i) => [x.b, i]))
    const out = new Map<string, number[]>()
    axons.forEach((x, i) => out.set(x.a, [...(out.get(x.a) ?? []), i]))

    // 6. Dynamic Related Cross-Connection Arcs (up to 6 smooth arcs when a node is active/hovered)
    const crossPool = Array.from({ length: 6 }, () => {
      const geo = new BufferGeometry()
      const positions = new Float32Array(33 * 3)
      const ts = new Float32Array(33)
      for (let i = 0; i <= 32; i++) ts[i] = i / 32
      geo.setAttribute('position', new BufferAttribute(positions, 3))
      geo.setAttribute('aT', new BufferAttribute(ts, 1))
      const mat = new ShaderMaterial({
        ...crossArcShader,
        uniforms: { uColor: { value: new Color('#ffffff') }, uTime: { value: 0 }, uOpacity: { value: 0 } },
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      })
      const line = new Line(geo, mat)
      line.visible = false
      line.renderOrder = 2
      brain.add(line)
      return { line, geo, mat }
    })
    let lastCrossKey = ''

    // 7. Delicate Synaptic Arrival Ripples
    const ripples = Array.from({ length: 16 }, () => {
      const mat = new SpriteMaterial({ map: ring, transparent: true, depthWrite: false, blending: AdditiveBlending, opacity: 0 })
      const sprite = new Sprite(mat)
      sprite.visible = false
      sprite.renderOrder = 6
      brain.add(sprite)
      return { sprite, mat, t0: -1e9, base: 0 }
    })

    // Signals in flight (allow up to 2 staggered pulses per axon for buttery continuous cascades)
    const pulses: ActivePulse[] = []
    const send = (x: number | undefined, at: number, gain: number) => {
      if (x === undefined) return
      const activeOnAxon = pulses.filter((p) => p.x === x).length
      if (activeOnAxon >= 2) return
      pulses.push({ x, t0: at, gain, landed: false })
    }

    const sections = childrenOf('root').map((n) => n.id)
    let turnIdx = 0
    let nextWave = performance.now() + 350
    let lastHot: string | null = null
    let lastActive = ''

    const ray = new Raycaster()
    const sprites = [...neurons.values()].map((n) => n.sprite)
    const world = new Vector3()
    const tmpPos = new Vector3()

    let to: Frame = { yaw: spin.current.yaw, pitch: 0.22, look: 0, dist: 3.1 }
    let cur: Frame = { ...to }
    let calmSmooth = 1
    let key = ''
    let size = ''
    let last = performance.now()
    let raf = 0

    let alive = true
    const frame = (now: number) => {
      if (!alive) return
      const L = live.current
      if (L.paused || !L.w || !L.h) {
        last = now
        raf = requestAnimationFrame(frame)
        return
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000))
      last = now
      const tSec = now * 0.001
      const still = reduced()

      const s = `${L.w}x${L.h}:${L.rect.x},${L.rect.y},${L.rect.w},${L.rect.h}`
      if (s !== size) {
        size = s
        const pw = Math.max(120, Math.round(L.w / PIXEL_SCALE))
        const ph = Math.max(120, Math.round(L.h / PIXEL_SCALE))
        renderer.setSize(pw, ph, false)
        camera.aspect = pw / ph
        const offX = ((L.w / 2 - (L.rect.x + L.rect.w / 2)) / L.w) * pw
        const offY = ((L.h / 2 - (L.rect.y + L.rect.h / 2)) / L.h) * ph
        camera.setViewOffset(pw, ph, offX, offY, pw, ph)
        camera.updateProjectionMatrix()
      }

      const k = `${L.active}|${L.whole}|${size}`
      const home = L.active === 'root' || L.whole
      if (k !== key) {
        key = k
        to = frameFor(L.view, L.active, L.rect, L.h, L.whole, cur.yaw)
        to.yaw = cur.yaw + wrap(to.yaw - cur.yaw)
        if (still) cur = { ...to }
      }

      // Pointer drag + smooth inertial glide
      const m = turn.current
      if (m.yaw || m.pitch) {
        to.yaw += m.yaw
        to.pitch = clamp(to.pitch + m.pitch, -1.15, 1.15)
        cur.yaw += m.yaw
        cur.pitch = clamp(cur.pitch + m.pitch, -1.15, 1.15)
        m.yaw = m.pitch = 0
      } else if (!drag.current?.moved && (Math.abs(vel.current.yaw) > 0.0001 || Math.abs(vel.current.pitch) > 0.0001)) {
        const decay = Math.exp(-dt * 6.5)
        to.yaw += vel.current.yaw
        to.pitch = clamp(to.pitch + vel.current.pitch, -1.15, 1.15)
        cur.yaw += vel.current.yaw
        cur.pitch = clamp(cur.pitch + vel.current.pitch, -1.15, 1.15)
        vel.current.yaw *= decay
        vel.current.pitch *= decay
      }

      // Gentle serene rotation when viewing the whole brain
      if (home && !still && !drag.current?.moved && now > spin.current.idleUntil) {
        to.yaw += dt * 0.11
      }

      // Critically damped exponential smoothing for butter-smooth camera flights
      const smooth = still ? 1 : 1 - Math.exp(-dt * 4.4)
      const targetDist = to.dist * L.zoomMul
      cur.yaw += wrap(to.yaw - cur.yaw) * smooth
      cur.pitch += (to.pitch - cur.pitch) * smooth
      cur.look += (to.look - cur.look) * smooth
      cur.dist += (targetDist - cur.dist) * smooth
      spin.current.yaw = cur.yaw

      const sway = home || still ? 0 : Math.sin(tSec * 0.42) * 0.045
      brain.rotation.set(cur.pitch, cur.yaw + sway, 0)
      camera.position.set(0, 0, cur.look + cur.dist)
      camera.lookAt(0, 0, cur.look)
      brain.updateMatrixWorld()

      const V = L.view
      const open = L.active !== 'root'
      calmSmooth += ((home ? 1 : 0) - calmSmooth) * (1 - Math.exp(-dt * 3.5))

      sharedCortexUniforms.uTime.value = tSec
      sharedCortexUniforms.uCalm.value = calmSmooth
      tractMat.uniforms.uTime.value = tSec
      tractMat.uniforms.uCalm.value = calmSmooth
      cpMat.uniforms.uTime.value = tSec
      cpMat.uniforms.uCalm.value = calmSmooth

      // Trigger smooth neural cascades
      if (L.active !== lastActive) {
        lastActive = L.active
        nextWave = now + 260
        // Immediately fire a graceful arrival wave along the path to the opened neuron
        if (!still && L.active !== 'root') {
          const path = V.path
          for (let i = 1; i < path.length; i++) {
            send(into.get(path[i]), now + (i - 1) * 210, 1.0)
          }
        }
      }

      if (still) {
        pulses.length = 0
        for (const x of axons) x.head.visible = false
      } else {
        if (now >= nextWave) {
          if (home) {
            // Fire two harmonious opposing lobes gently at home so the whole brain feels alive
            const secA = sections[turnIdx++ % sections.length]
            send(into.get(secA), now, 0.8)
            if (Math.random() < 0.45) {
              const secB = sections[(turnIdx + 2) % sections.length]
              send(into.get(secB), now + 380, 0.65)
            }
            nextWave = now + 1350 + Math.random() * 650
          } else {
            const sec = sectionOf(L.active)
            if (sec) send(into.get(sec), now, 0.95)
            nextWave = now + 1750
          }
        }
        if (L.hot !== lastHot && L.hot && L.hot !== 'root') {
          // Hovering a neuron sends a crisp synaptic pulse straight to it
          send(into.get(L.hot), now, 1.0)
          const nr = neurons.get(L.hot)
          if (nr) nr.chargeTarget = Math.max(nr.chargeTarget, 0.85)
        }
      }
      lastHot = L.hot

      // Reset axon pulse slots before populating from active pulses
      for (const x of axons) {
        x.u.uGain0.value = 0
        x.u.uGain1.value = 0
        x.head.visible = false
      }

      // Track live hotspots for real-time cortical gyri illumination (up to 8)
      let hotCount = 0
      const pushHotspot = (px: number, py: number, pz: number, inten: number, col: Color) => {
        if (hotCount >= MAX_HOTSPOTS) return
        hotspotUniform[hotCount].x = px
        hotspotUniform[hotCount].y = py
        hotspotUniform[hotCount].z = pz
        hotspotUniform[hotCount].w = inten
        hotColorUniform[hotCount].copy(col)
        hotCount++
      }

      for (let i = pulses.length - 1; i >= 0; i--) {
        const P = pulses[i]
        const x = axons[P.x]
        const head = (now - P.t0) / 1000 / x.dur
        if (head < 0) continue
        if (head - x.u.uTail.value >= 1.08) {
          pulses.splice(i, 1)
          continue
        }

        // Assign to slot 0 or slot 1 on this axon
        if (x.u.uGain0.value === 0) {
          x.u.uHead0.value = head
          x.u.uGain0.value = P.gain
        } else {
          x.u.uHead1.value = head
          x.u.uGain1.value = P.gain
        }

        // Smoothly glide the bright luminous action-potential head along the CatmullRom spline
        if (head <= 1.0) {
          x.curve.getPoint(clamp(head, 0, 1), tmpPos)
          const headFade = smoothstep(0.0, 0.1, head) * smoothstep(1.0, 0.88, head)
          if (!x.head.visible || headFade > x.smat.opacity) {
            x.head.visible = true
            x.head.position.copy(tmpPos)
            x.head.scale.setScalar((home ? 0.055 : 0.068) * (0.75 + 0.35 * headFade))
            x.smat.opacity = headFade * P.gain * 0.95
          }
          pushHotspot(tmpPos.x, tmpPos.y, tmpPos.z, headFade * P.gain * 0.65, x.col)
        }

        if (head >= 1 && !P.landed) {
          P.landed = true
          const dest = neurons.get(x.b)
          if (dest) {
            // Smooth biological depolarization excitation (no jarring instant pop)
            dest.chargeTarget = Math.min(1.0, Math.max(dest.chargeTarget, 0.95))
            const r = ripples.find((rp) => !rp.sprite.visible)
            if (r && dest.mat.opacity > 0.25) {
              r.t0 = now
              r.base = Math.min(0.075, dest.base * 0.85)
              r.sprite.position.copy(dest.sprite.position)
              r.mat.color.copy(dest.color)
              r.sprite.visible = true
            }
          }
          const kids = (out.get(x.b) ?? []).filter((idx) => home || V.branch.has(axons[idx].b))
          const next = home
            ? [...kids].sort(() => Math.random() - 0.5).slice(0, get(x.b).kind === 'section' ? 2 : 1)
            : kids
          next.forEach((kIdx, n) => send(kIdx, now + 55 + n * (home ? 190 : 95), P.gain * 0.92))
        }
      }

      // Smooth expanding/fading synaptic arrival rings
      for (const r of ripples) {
        if (!r.sprite.visible) continue
        const k = (now - r.t0) / 950
        if (k >= 1) {
          r.sprite.visible = false
          continue
        }
        const easeOut = 1 - (1 - k) ** 3
        const fade = smoothstep(0.0, 0.14, k) * (1 - k) ** 2
        r.sprite.scale.setScalar(r.base * (0.65 + 1.45 * easeOut))
        r.mat.opacity = 0.42 * fade
      }

      // Update neuron smooth membrane potential, halo glow, soma core, and cortical hotspots
      for (const [id, n] of neurons) {
        // Smooth fast rise toward chargeTarget, silky exponential repolarization decay
        if (n.chargeTarget > 0) {
          n.charge += (n.chargeTarget - n.charge) * (1 - Math.exp(-dt * 18))
          n.chargeTarget *= Math.exp(-dt * 3.4)
          if (n.chargeTarget < 0.01) n.chargeTarget = 0
        } else if (n.charge > 0.002) {
          n.charge *= Math.exp(-dt * 3.2)
        } else {
          n.charge = 0
        }

        const isActive = id === L.active && open
        const isHot = id === L.hot
        const baseO = isActive || isHot
          ? 1.0
          : V.branch.has(id)
            ? 0.92
            : V.dim.has(id)
              ? 0.34
              : open
                ? 0.14
                : V.awake.has(id)
                  ? 0.88
                  : 0.32

        const fl = n.charge
        n.mat.opacity = Math.min(1, baseO + fl * 0.45)
        n.somaMat.uniforms.uOpacity.value = Math.min(1, baseO * 0.95 + fl * 0.5)

        const breathe = still ? 1 : 1 + Math.sin(tSec * 2.1 + pos3[id][0] * 6) * (isActive ? 0.06 : 0.025)
        const scaleMul = (isActive ? 1.55 : isHot ? 1.4 : 1.0) * (1 + fl * 0.42) * breathe
        n.sprite.scale.setScalar(n.base * scaleMul)
        const somaBase = id === 'root' ? 1.35 : get(id).kind === 'section' ? 1.15 : get(id).kind === 'group' ? 0.85 : 0.7
        n.soma.scale.setScalar(somaBase * (isActive ? 1.3 : isHot ? 1.2 : 1.0) * (1 + fl * 0.28))

        // Add active/excited neurons as cortical glow hotspots
        if (isActive || isHot || fl > 0.35) {
          const p = pos3[id]
          pushHotspot(p[0], p[1], p[2], isActive ? 0.85 : isHot ? 0.75 : fl * 0.65, n.color)
        }
      }

      // Clear remaining unused hotspot slots
      for (let i = hotCount; i < MAX_HOTSPOTS; i++) {
        hotspotUniform[i].w = 0
      }

      // Update axon base brightness
      for (const x of axons) {
        const on = V.branch.has(x.a) && V.branch.has(x.b)
        const near = L.hot !== null && (x.a === L.hot || x.b === L.hot)
        const targetBase = near ? 0.72 : on ? (open ? 0.48 : 0.32) : open ? 0.04 : 0.09
        x.u.uBase.value += (targetBase - x.u.uBase.value) * (1 - Math.exp(-dt * 8))
      }

      // Update related cross-connection arcs for the active or hovered node
      const focusNode = L.hot && L.hot !== 'root' ? L.hot : open ? L.active : null
      const crossKey = focusNode ?? ''
      if (crossKey !== lastCrossKey) {
        lastCrossKey = crossKey
        const rels = focusNode ? relatedOf(focusNode).slice(0, crossPool.length) : []
        crossPool.forEach((slot, idx) => {
          const targetId = rels[idx]
          if (!focusNode || !targetId) {
            slot.line.visible = false
            return
          }
          const pts = arc(pos3[focusNode], pos3[targetId], 0.38, 32)
          const arr = slot.geo.getAttribute('position') as BufferAttribute
          for (let j = 0; j < pts.length; j++) {
            arr.setXYZ(j, pts[j][0], pts[j][1], pts[j][2])
          }
          arr.needsUpdate = true
          slot.mat.uniforms.uColor.value.copy(accent(sectionOf(targetId)))
          slot.line.visible = true
        })
      }
      for (const slot of crossPool) {
        if (!slot.line.visible) continue
        slot.mat.uniforms.uTime.value = tSec
        slot.mat.uniforms.uOpacity.value = still ? 0.45 : 0.7
      }

      // Hover detection on 3D neurons
      if (pointer.current && !drag.current?.moved && !hoverLabel) {
        ray.setFromCamera(pointer.current, camera)
        const hit = ray.intersectObjects(sprites, false).find((i) => (i.object as Sprite).material.opacity > 0.25)
        const id = (hit?.object.userData.id as string | undefined) ?? null
        if (id !== L.hot) setHot(id)
      }

      renderer.render(scene, camera)

      // Project visible labels, clamp inside free stage rect, and run 2D de-overlap relaxation
      const projected: {
        id: string
        el: HTMLAnchorElement
        x: number
        y: number
        z: number
        w: number
        h: number
        behind: boolean
        priority: number
      }[] = []

      const minX = L.rect.x + 34
      const maxX = Math.max(minX + 40, L.rect.x + L.rect.w - 34)
      const minY = L.rect.y + 38
      const maxY = Math.max(minY + 40, L.rect.y + L.rect.h - 40)

      for (const [id, el] of labelRefs.current) {
        world.set(...pos3[id]).applyMatrix4(brain.matrixWorld)
        const wz = world.z
        const behind = wz < cur.look - (home ? 0.08 : 0.55)
        world.project(camera)
        const rawX = (world.x + 1) * 0.5 * L.w
        const rawY = (1 - world.y) * 0.5 * L.h
        const x = clamp(rawX, minX, maxX)
        const y = clamp(rawY, minY, maxY)
        const kind = get(id).kind
        const isBranch = kind === 'section' || kind === 'group'
        const priority =
          id === L.active ? 5 : id === L.hot ? 4 : !behind && kind === 'section' ? 3 : !behind ? 2 : 1
        projected.push({
          id,
          el,
          x,
          y,
          z: wz,
          w: isBranch ? 168 : 126,
          h: isBranch ? 46 : 28,
          behind,
          priority,
        })
      }

      // Sort high-priority labels first so less important / far-side labels yield space cleanly
      projected.sort((a, b) => b.priority - a.priority || b.z - a.z)

      // 6 fast bounding-box relaxation passes to eliminate label collisions cleanly
      for (let pass = 0; pass < 6; pass++) {
        for (let i = 0; i < projected.length; i++) {
          for (let j = i + 1; j < projected.length; j++) {
            const A = projected[i]
            const B = projected[j]
            if (A.id === 'root' || B.id === 'root') continue
            const sepX = (A.w + B.w) * 0.45
            const sepY = (A.h + B.h) * 0.54
            const dx = B.x - A.x
            const dy = B.y - A.y
            if (Math.abs(dx) < sepX && Math.abs(dy) < sepY) {
              const overlapY = sepY - Math.abs(dy)
              const dirY = dy >= 0 ? 1 : -1
              const moveA = A.priority > B.priority ? 0.12 : 0.48
              const moveB = 1 - moveA
              A.y = clamp(A.y - dirY * overlapY * moveA * 0.65, minY, maxY)
              B.y = clamp(B.y + dirY * overlapY * moveB * 0.65, minY, maxY)
              // Gentle horizontal nudge when labels are nearly co-located
              if (Math.abs(dx) < 36) {
                const dirX = dx >= 0 ? 1 : -1
                B.x = clamp(B.x + dirX * 14, minX, maxX)
              }
            }
          }
        }
      }

      for (const item of projected) {
        const { id, el, x, y, behind } = item
        el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`
        const dimBehind = behind && id !== L.active && id !== L.hot
        el.style.opacity = dimBehind ? '0.32' : ''
        el.style.pointerEvents = dimBehind ? 'none' : ''
        el.style.zIndex = id === L.active || id === L.hot ? '4' : behind ? '1' : '3'
        // Smart side placement so labels never clip off left/right boundaries of rect
        const distLeft = x - L.rect.x
        const distRight = L.rect.x + L.rect.w - x
        const side = distRight < 155 ? 'left' : distLeft < 155 ? 'right' : x >= L.rect.x + L.rect.w / 2 ? 'right' : 'left'
        if (el.dataset.side !== side && get(id).kind !== 'root') el.dataset.side = side

        if (id === L.hot && tipRef.current) {
          const tipW = 296
          const tipH = 165
          const preferRight = x + 24 + tipW <= L.rect.x + L.rect.w - 12
          const tx = preferRight
            ? clamp(x + 20, L.rect.x + 12, L.rect.x + L.rect.w - tipW - 12)
            : clamp(x - tipW - 20, L.rect.x + 12, L.rect.x + L.rect.w - tipW - 12)
          const ty = clamp(y - 24, L.rect.y + 12, Math.max(L.rect.y + 12, L.rect.y + L.rect.h - tipH - 12))
          tipRef.current.style.transform = `translate(${tx.toFixed(1)}px,${ty.toFixed(1)}px)`
        }
      }
      if (alive) raf = requestAnimationFrame(frame)
    }

    let hoverLabel = false
    const onOver = (e: PointerEvent) => {
      hoverLabel = !!nodeIdOf(e.target)
    }
    el.addEventListener('pointerover', onOver)
    raf = requestAnimationFrame(frame)

    return () => {
      alive = false
      cancelAnimationFrame(raf)
      el.removeEventListener('pointerover', onOver)
      scene.traverse((o) => {
        const m = o as unknown as { geometry?: BufferGeometry; material?: { dispose(): void } }
        m.geometry?.dispose()
        m.material?.dispose()
      })
      somaGeo.dispose()
      glow.dispose()
      ring.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [])

  const onPointerDown = (e: RPointerEvent<HTMLElement>) => {
    if (e.button === 0 && !nodeIdOf(e.target)) {
      drag.current = { x: e.clientX, y: e.clientY, moved: false }
      vel.current.yaw = 0
      vel.current.pitch = 0
    }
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
    spin.current.idleUntil = performance.now() + 2800
    const dyaw = dx * 0.0055
    const dpitch = dy * 0.004
    turn.current.yaw += dyaw
    turn.current.pitch += dpitch
    vel.current.yaw = dyaw * 0.72
    vel.current.pitch = dpitch * 0.72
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
  const onWheel = (e: RWheelEvent<HTMLElement>) => {
    if (occluded) return
    setZoomMul((z) => clamp(z + Math.sign(e.deltaY) * 0.08, 0.7, 1.45))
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
      aria-hidden={occluded ? 'true' : undefined}
      inert={occluded || undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => (drag.current = null)}
      onPointerLeave={onPointerLeave}
      onWheel={onWheel}
      onPointerOver={(e) => {
        const id = nodeIdOf(e.target)
        if (id) setHot(id)
      }}
      onPointerOut={(e) => {
        if (nodeIdOf(e.target) && !nodeIdOf(e.relatedTarget)) {
          setHot(null)
        }
      }}
      onFocus={(e) => {
        const id = nodeIdOf(e.target)
        if (id && (e.target as Element).matches(':focus-visible')) setHot(id)
      }}
      onBlur={() => setHot(null)}
      onDragStart={(e) => e.preventDefault()}
    >
      {visibleNodes.map((n) => {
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
            data-shown="true"
            aria-label={n.kind === 'root' ? 'Home — whole brain' : undefined}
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
        <div ref={tipRef} className="tip" data-section={sectionOf(tipNode.id)} role="tooltip">
          <strong>{tipNode.title}</strong>
          <span className="tip-meta">{subs.get(tipNode.id) ?? tipNode.eyebrow}</span>
          {tipNode.outcome && <span className="tip-outcome">{tipNode.outcome}</span>}
          {tipNode.lead && <span className="tip-lead">{tipNode.lead}</span>}
          <span className="tip-go">Click to explore →</span>
        </div>
      )}

      <div
        className="brain-controls"
        style={{ right: Math.max(16, w - panelEdge + 16), top: rect.y + 12 }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        {active !== 'root' && (
          <button
            type="button"
            className="brain-ctrl-btn"
            onClick={() => setWhole((v) => !v)}
          >
            {whole ? 'Focus neuron' : 'Whole brain'}
          </button>
        )}
        <div className="brain-zoom-group" role="group" aria-label="Brain zoom controls">
          <button
            type="button"
            className="brain-ctrl-btn brain-ctrl-icon"
            aria-label="Zoom in"
            onClick={() => setZoomMul((z) => clamp(z - 0.14, 0.7, 1.45))}
          >
            +
          </button>
          <button
            type="button"
            className="brain-ctrl-btn brain-ctrl-icon"
            aria-label="Zoom out"
            onClick={() => setZoomMul((z) => clamp(z + 0.14, 0.7, 1.45))}
          >
            −
          </button>
        </div>
      </div>

      <div
        className="legend"
        style={{ right: Math.max(16, w - panelEdge + 16), bottom: 16 }}
        aria-hidden="true"
      >
        <span className="lg-branch">Branch</span>
        <span className="lg-node">Project or role</span>
        {active !== 'root' ? (
          <span className="lg-keys">← → hop · Drag to rotate</span>
        ) : (
          <span className="lg-keys">Drag to rotate · Scroll to zoom</span>
        )}
      </div>
    </nav>
  )
})
