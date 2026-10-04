import { useEffect, useImperativeHandle, useRef, type Ref } from 'react'

import { prefersReducedMotion } from '@/library/animation'

export interface GrowthMark {
  at: number
  label: string
  meta: string
}

export interface GrowthTreeHandle {
  paint: (progress: number) => void
}

// 90% of the drawn size, like the CSS (postcss.config.js)
const HEIGHT = 396
const INSET = 36
const BARK_POINTS = 9000
const LEAF_POINTS = 26000
const GROWN = 0.85
const PULSE_SECONDS = 1.1
const SEEDS = 14
const GROWING_SPIN = 0.04
const GROWN_SPIN = (Math.PI * 2) / 30

function markTop(at: number) {
  return HEIGHT - INSET - at * (HEIGHT - INSET * 2)
}

interface Frame {
  progress: number
  time: number
  pointer: { x: number; y: number }
  repel: number
  pulse: number
}

interface Scene {
  render: (frame: Frame) => void
  resize: (width: number, height: number) => void
  crown: () => { x: number; y: number }
  dispose: () => void
}

const vertex = /* glsl */ `
  attribute float seed;
  attribute float height;
  attribute float kind;
  attribute vec3 scatter;
  uniform float uProgress;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform vec2 uPointer;
  uniform float uRepel;
  uniform float uAspect;
  uniform float uPulse;
  varying float vKind;
  varying float vAlpha;
  varying float vSeed;
  varying float vGlow;
  varying float vDepth;

  void main() {
    float grown = height * ${GROWN};
    float reveal = smoothstep(grown - 0.06, grown + 0.12, uProgress);
    vec3 sway = vec3(
      sin(uTime * 0.9 + seed * 12.0) * 0.35,
      cos(uTime * 0.7 + seed * 9.0) * 0.25,
      sin(uTime * 1.1 + seed * 7.0) * 0.35
    ) * kind * height;
    vec3 drift = vec3(
      sin(uTime * 0.35 + seed * 20.0),
      cos(uTime * 0.28 + seed * 15.0) * 0.6,
      sin(uTime * 0.31 + seed * 11.0)
    ) * (1.0 - reveal) * 4.0;
    vec3 pos = mix(position + scatter + drift, position, reveal) + sway;
    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    vec4 clip = projectionMatrix * mv;
    vec2 away = (clip.xy / clip.w - uPointer) * vec2(uAspect, 1.0);
    float near = exp(-dot(away, away) * 28.0) * uRepel * reveal;
    mv.xy += normalize(away + 0.0001) * near * 7.0;
    gl_Position = projectionMatrix * mv;

    float scan = 1.0 - smoothstep(0.0, 0.05, abs(grown - uProgress));
    float wave = uPulse * (1.0 - smoothstep(0.0, 0.22, abs(height - (1.0 - uPulse))));
    float depth = clamp((-mv.z - 90.0) / 140.0, 0.0, 1.0);
    float size = kind > 0.5 ? 1.2 + seed * 1.1 : 0.8 + seed * 0.55;
    size *= 1.0 + scan * 1.6 + near * 1.2 + wave * 0.8;
    gl_PointSize = size * uPixelRatio * (230.0 / -mv.z) * (0.6 + 0.4 * reveal) * (1.0 + depth * 0.9);
    vKind = kind;
    vSeed = seed;
    vGlow = max(scan * 0.85, max(near, wave * 0.7));
    vDepth = depth;
    vAlpha = (0.14 + 0.86 * reveal) * (1.0 - depth * 0.55);
  }
`

const fragment = /* glsl */ `
  uniform vec3 uBark;
  uniform vec3 uLeafA;
  uniform vec3 uLeafB;
  uniform vec3 uGlow;
  varying float vKind;
  varying float vAlpha;
  varying float vSeed;
  varying float vGlow;
  varying float vDepth;

  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    if (d > 0.5) discard;
    float edge = mix(0.2, 0.42, vDepth);
    float soft = smoothstep(0.5, edge, d);
    vec3 colour = vKind > 0.5 ? mix(uLeafA, uLeafB, vSeed) : uBark;
    colour = mix(colour, uGlow, vGlow);
    gl_FragColor = vec4(colour, soft * vAlpha);
  }
`

async function build(canvas: HTMLCanvasElement, width: number, wanted: () => boolean): Promise<Scene | null> {
  const [T, { sampleTree }] = await Promise.all([import('three'), import('@/library/tree')])
  if (!wanted()) return null

  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true })
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(34, width / HEIGHT, 1, 1000)

  const tree = sampleTree(BARK_POINTS, LEAF_POINTS, Math.random)
  const total = BARK_POINTS + LEAF_POINTS
  const scatter = new Float32Array(total * 3)
  const seeds = new Float32Array(total)
  const heights = new Float32Array(total)
  for (let i = 0; i < total; i += 1) {
    const spread = 18 + Math.random() * 40
    const theta = Math.random() * Math.PI * 2
    const phi = Math.acos(2 * Math.random() - 1)
    scatter.set(
      [Math.sin(phi) * Math.cos(theta) * spread, Math.cos(phi) * spread * 0.6 + 12, Math.sin(phi) * Math.sin(theta) * spread],
      i * 3,
    )
    seeds[i] = Math.random()
    heights[i] = (tree.positions[i * 3 + 1] - tree.minY) / tree.height
  }
  camera.position.set(0, tree.height * 0.55, tree.height * 2.15)
  camera.lookAt(0, tree.height * 0.52, 0)

  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.BufferAttribute(tree.positions, 3))
  geometry.setAttribute('scatter', new T.BufferAttribute(scatter, 3))
  geometry.setAttribute('seed', new T.BufferAttribute(seeds, 1))
  geometry.setAttribute('height', new T.BufferAttribute(heights, 1))
  geometry.setAttribute('kind', new T.BufferAttribute(tree.kinds, 1))

  const material = new T.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    transparent: true,
    depthWrite: false,
    uniforms: {
      uProgress: { value: 0 },
      uTime: { value: 0 },
      uPixelRatio: { value: 1 },
      uPointer: { value: new T.Vector2() },
      uRepel: { value: 0 },
      uAspect: { value: width / HEIGHT },
      uPulse: { value: 0 },
      uBark: { value: new T.Color(0x5a4a3a) },
      uLeafA: { value: new T.Color(0x2a7047) },
      uLeafB: { value: new T.Color(0x7cc48a) },
      uGlow: { value: new T.Color(0xb8f0c8) },
    },
  })
  const group = new T.Group()
  group.add(new T.Points(geometry, material))

  const ringMaterial = new T.LineBasicMaterial({ color: 0x2a7047, transparent: true, opacity: 0.16 })
  const ringGeometries = [0.22, 0.36, 0.5].map((scale) => {
    const radius = tree.height * scale
    const ringGeometry = new T.RingGeometry(radius, radius, 96).setIndex(null)
    const ring = new T.LineLoop(ringGeometry, ringMaterial)
    ring.rotation.x = -Math.PI / 2
    ring.position.y = tree.minY + 0.5
    group.add(ring)
    return ringGeometry
  })
  const scanMaterial = new T.LineBasicMaterial({ color: 0x3e9a63, transparent: true, opacity: 0.35 })
  const scanGeometry = new T.RingGeometry(tree.height * 0.5, tree.height * 0.5, 96).setIndex(null)
  const scan = new T.LineLoop(scanGeometry, scanMaterial)
  scan.rotation.x = -Math.PI / 2
  group.add(scan)
  scene.add(group)

  let spin = 0
  let lastTime = 0
  let viewWidth = width

  return {
    render: ({ progress, time, pointer, repel, pulse }) => {
      material.uniforms.uProgress.value = progress
      material.uniforms.uTime.value = time
      material.uniforms.uPointer.value.set(pointer.x, pointer.y)
      material.uniforms.uRepel.value = repel
      material.uniforms.uPulse.value = pulse
      spin += (time - lastTime) * (progress >= GROWN ? GROWN_SPIN : GROWING_SPIN)
      lastTime = time
      group.rotation.y = progress * Math.PI * 1.2 + spin + pointer.x * 0.35
      group.rotation.x = -pointer.y * 0.1
      scan.position.y = tree.minY + Math.min(1, progress / GROWN) * tree.height
      scanMaterial.opacity = progress > 0.005 && progress < GROWN + 0.01 ? 0.35 : 0
      renderer.render(scene, camera)
    },
    crown: () => {
      const point = new T.Vector3(0, tree.minY + tree.height * 0.72, 0).project(camera)
      return { x: ((point.x + 1) / 2) * viewWidth, y: ((1 - point.y) / 2) * HEIGHT }
    },
    resize: (nextWidth, nextHeight) => {
      viewWidth = nextWidth
      const ratio = Math.min(window.devicePixelRatio, 2)
      renderer.setPixelRatio(ratio)
      material.uniforms.uPixelRatio.value = ratio
      renderer.setSize(nextWidth, nextHeight, false)
      camera.aspect = nextWidth / nextHeight
      camera.updateProjectionMatrix()
      material.uniforms.uAspect.value = nextWidth / nextHeight
    },
    dispose: () => {
      geometry.dispose()
      material.dispose()
      ringGeometries.forEach((ringGeometry) => ringGeometry.dispose())
      scanGeometry.dispose()
      ringMaterial.dispose()
      scanMaterial.dispose()
      renderer.dispose()
    },
  }
}

function flySeeds(wrapper: HTMLElement, from: { x: number; y: number }, chip: HTMLElement) {
  const bounds = wrapper.getBoundingClientRect()
  const target = chip.getBoundingClientRect()
  const to = { x: target.left - bounds.left + 12, y: target.top - bounds.top + target.height / 2 }
  for (let i = 0; i < SEEDS; i += 1) {
    const seed = document.createElement('span')
    seed.className = 'pointer-events-none absolute left-0 top-0 h-2 w-2 rounded-full bg-[#effff4]'
    seed.style.boxShadow = '0 0 0 2px var(--leaf-bright), 0 0 12px 2px var(--leaf-bright)'
    wrapper.append(seed)
    const start = { x: from.x + (Math.random() - 0.5) * 90, y: from.y + (Math.random() - 0.5) * 70 }
    const lift = 40 + Math.random() * 70
    const mid = { x: (start.x + to.x) / 2 + (Math.random() - 0.5) * 40, y: Math.min(start.y, to.y) - lift }
    seed
      .animate(
        [
          { transform: `translate(${start.x}px, ${start.y}px) scale(0.4)`, opacity: 0 },
          { transform: `translate(${start.x}px, ${start.y}px) scale(1)`, opacity: 1, offset: 0.12 },
          { transform: `translate(${mid.x}px, ${mid.y}px) scale(1)`, opacity: 1, offset: 0.5 },
          { transform: `translate(${to.x}px, ${to.y}px) scale(0.7)`, opacity: 1, offset: 0.85 },
          { transform: `translate(${to.x}px, ${to.y}px) scale(0.2)`, opacity: 0 },
        ],
        { duration: 900 + Math.random() * 300, delay: Math.random() * 260, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'both' },
      )
      .finished.then(() => seed.remove())
  }
}

export function GrowthTree({ marks, ref }: { marks: GrowthMark[]; ref: Ref<GrowthTreeHandle> }) {
  const wrapperRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const chipRefs = useRef<(HTMLDivElement | null)[]>([])
  const sceneRef = useRef<Scene | null>(null)
  const frame = useRef<Frame>({ progress: 0, time: 0, pointer: { x: 0, y: 0 }, repel: 0, pulse: 0 })
  const pulseAt = useRef(-Infinity)

  useImperativeHandle(ref, () => ({
    paint: (progress) => {
      const previous = frame.current.progress
      frame.current.progress = progress
      chipRefs.current.forEach((chip, index) => {
        chip!.dataset.on = progress >= marks[index].at ? 'true' : 'false'
      })
      const scene = sceneRef.current
      if (!scene || prefersReducedMotion()) return
      marks.forEach((mark, index) => {
        if (previous < mark.at && progress >= mark.at) {
          pulseAt.current = performance.now()
          flySeeds(wrapperRef.current!, scene.crown(), chipRefs.current[index]!)
        }
      })
    },
  }))

  useEffect(() => {
    if (!window.matchMedia('(min-width: 1024px)').matches) return
    const wrapper = wrapperRef.current!
    let alive = true
    let visible = false
    let handle = 0
    const target = { x: 0, y: 0, repel: 0 }
    const start = performance.now()
    let ratio = window.devicePixelRatio

    const loop = () => {
      const now = performance.now()
      const current = frame.current
      const scene = sceneRef.current!
      if (ratio !== window.devicePixelRatio) {
        ratio = window.devicePixelRatio
        scene.resize(wrapper.clientWidth, HEIGHT)
      }
      current.time = (now - start) / 1000
      current.pointer.x += (target.x - current.pointer.x) * 0.08
      current.pointer.y += (target.y - current.pointer.y) * 0.08
      current.repel += (target.repel - current.repel) * 0.1
      current.pulse = Math.max(0, 1 - (now - pulseAt.current) / (PULSE_SECONDS * 1000))
      scene.render(current)
      handle = visible ? requestAnimationFrame(loop) : 0
    }
    const wake = () => {
      if (sceneRef.current && visible && !handle) handle = requestAnimationFrame(loop)
    }

    const observer = new IntersectionObserver((entries) => {
      visible = entries[entries.length - 1].isIntersecting
      wake()
    })
    observer.observe(wrapper)
    const resizer = new ResizeObserver(() => {
      sceneRef.current?.resize(wrapper.clientWidth, HEIGHT)
      wake()
    })
    resizer.observe(wrapper)

    const move = (event: PointerEvent) => {
      const bounds = wrapper.getBoundingClientRect()
      target.x = ((event.clientX - bounds.left) / bounds.width) * 2 - 1
      target.y = 1 - ((event.clientY - bounds.top) / bounds.height) * 2
      target.repel = 1
    }
    const leave = () => {
      target.x = 0
      target.y = 0
      target.repel = 0
    }
    wrapper.addEventListener('pointermove', move)
    wrapper.addEventListener('pointerleave', leave)

    build(canvasRef.current!, wrapper.clientWidth, () => alive).then((built) => {
      if (!built) return
      if (!alive) {
        built.dispose()
        return
      }
      built.resize(wrapper.clientWidth, HEIGHT)
      built.render(frame.current)
      sceneRef.current = built
      wake()
    })

    return () => {
      alive = false
      observer.disconnect()
      resizer.disconnect()
      wrapper.removeEventListener('pointermove', move)
      wrapper.removeEventListener('pointerleave', leave)
      cancelAnimationFrame(handle)
      sceneRef.current?.dispose()
      sceneRef.current = null
    }
  }, [])

  return (
    <div ref={wrapperRef} className="relative w-full" style={{ height: HEIGHT }}>
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
      {marks.map((mark, index) => (
        <div
          key={mark.label}
          ref={(chip) => {
            chipRefs.current[index] = chip
          }}
          data-on="false"
          className="group pointer-events-none absolute right-0 flex items-center gap-3 transition-opacity duration-500 data-[on=false]:opacity-45"
          style={{ top: markTop(mark.at) - 20 }}
        >
          <span className="h-px w-6 bg-[var(--line)] transition-colors duration-500 group-data-[on=true]:bg-[var(--leaf)]" />
          <span className="rounded-full border border-[var(--line)] bg-[var(--card)] px-3.5 py-1.5 transition-colors duration-500 group-data-[on=true]:border-[var(--leaf-line)] group-data-[on=true]:bg-[var(--leaf-soft)]">
            <span className="block text-[13px] font-semibold leading-tight text-[var(--ink)]">{mark.label}</span>
            <span className="font-tech block text-[11px] leading-tight text-[var(--ink-3)]">{mark.meta}</span>
          </span>
        </div>
      ))}
    </div>
  )
}
