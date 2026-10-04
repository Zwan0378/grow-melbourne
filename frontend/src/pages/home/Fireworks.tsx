import { useEffect, useRef } from 'react'

import { makeRandom, prefersReducedMotion, type RGB } from '@/library/animation'

// 90% of the drawn size, like the CSS (postcss.config.js)
const HEIGHT = 396

interface Burst {
  colour: RGB
  x: number
  y: number
  z: number
  radius: number
}

// firing order jumps around, so neighbours do not open back to back
const BURSTS: Burst[] = [
  { colour: [62, 154, 99], x: -17, y: 6, z: -2, radius: 9.5 },
  { colour: [124, 77, 190], x: 0, y: -10, z: 4, radius: 8.5 },
  { colour: [47, 111, 214], x: 17, y: 8, z: -5, radius: 10.5 },
  { colour: [240, 140, 40], x: -16, y: -11, z: 2, radius: 7.5 },
  { colour: [217, 45, 32], x: 0, y: 12, z: -8, radius: 9 },
  { colour: [242, 183, 5], x: 17, y: -10, z: 0, radius: 8 },
]
const RAYS = 64
const DOTS = 16
const SPAN = 0.32
const GATHER = 0.35
const GOLDEN = Math.PI * (3 - Math.sqrt(5))
const SWAY = 0.3
// narrower canvases scale the bursts down so none is cut at the edge
const FIT = 1.3

interface Frame {
  progress: number
  time: number
  pointer: { x: number; y: number }
  repel: number
}

interface Scene {
  render: (frame: Frame) => void
  resize: (width: number, height: number) => void
  dispose: () => void
}

// dust gathers into a ball, then bursts into rays of dots
const vertex = /* glsl */ `
  attribute vec3 scatter;
  attribute vec3 ray;
  attribute vec3 colour;
  attribute float at;
  attribute float reach;
  attribute float tip;
  attribute float seed;
  uniform float uProgress;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform vec2 uPointer;
  uniform float uRepel;
  uniform float uAspect;
  varying vec3 vColour;
  varying float vAlpha;
  varying float vGlow;
  varying float vDepth;

  void main() {
    float t = clamp((uProgress - at) / ${SPAN.toFixed(2)}, 0.0, 1.0);
    float gather = smoothstep(seed * 0.4, 1.0, t / ${GATHER.toFixed(2)});
    float open = clamp((t - ${GATHER.toFixed(2)}) / ${(1 - GATHER).toFixed(2)}, 0.0, 1.0);
    float eased = 1.0 - pow(1.0 - open, 3.0);
    float burst = step(0.0001, open);

    vec3 drift = vec3(
      sin(uTime * 0.35 + seed * 20.0),
      cos(uTime * 0.28 + seed * 15.0) * 0.6,
      sin(uTime * 0.31 + seed * 11.0)
    ) * 4.0 * (1.0 - gather);
    vec3 shimmer = vec3(
      sin(uTime * 0.9 + seed * 12.0),
      cos(uTime * 0.7 + seed * 9.0),
      sin(uTime * 1.1 + seed * 7.0)
    ) * 0.15 * eased;
    vec3 gathered = mix(position + scatter + drift, position, gather);
    vec3 opened = position + ray * eased + shimmer - vec3(0.0, length(ray) * 0.2 * eased * eased, 0.0);
    vec3 pos = mix(gathered, opened, burst);

    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    vec4 clip = projectionMatrix * mv;
    vec2 away = (clip.xy / clip.w - uPointer) * vec2(uAspect, 1.0);
    float near = exp(-dot(away, away) * 28.0) * uRepel * gather;
    mv.xy += normalize(away + 0.0001) * near * 7.0;
    gl_Position = projectionMatrix * mv;

    float flash = burst * (1.0 - smoothstep(0.0, 0.3, open));
    float depth = clamp((-mv.z - 74.0) / 40.0, 0.0, 1.0);
    float size = tip > 0.5 ? 2.2 : mix(0.45, 1.15, reach) + seed * 0.25;
    size *= 1.0 + flash * 0.6 + near * 1.2;
    gl_PointSize = size * uPixelRatio * (230.0 / -mv.z) * (0.6 + 0.4 * gather) * (1.0 + depth * 0.9);

    float twinkle = tip > 0.5 ? 0.75 + 0.25 * sin(uTime * 3.0 + seed * 40.0) : 1.0;
    vColour = colour;
    vGlow = near * 0.8;
    vDepth = depth;
    vAlpha = mix(0.14 + 0.5 * gather, 0.15 + 0.85 * reach * reach, burst) * twinkle * (1.0 - depth * 0.45);
  }
`

const fragment = /* glsl */ `
  uniform vec3 uGlow;
  varying vec3 vColour;
  varying float vAlpha;
  varying float vGlow;
  varying float vDepth;

  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    if (d > 0.5) discard;
    float edge = mix(0.2, 0.42, vDepth);
    float soft = smoothstep(0.5, edge, d);
    gl_FragColor = vec4(mix(vColour, uGlow, vGlow), soft * vAlpha);
  }
`

async function build(canvas: HTMLCanvasElement, width: number, seed: number, wanted: () => boolean): Promise<Scene | null> {
  const T = await import('three')
  if (!wanted()) return null

  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true })
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(34, width / HEIGHT, 1, 1000)
  camera.position.set(0, 1, 84)
  camera.lookAt(0, 1, 0)

  const rand = makeRandom(seed)
  const total = BURSTS.length * RAYS * DOTS
  const centres = new Float32Array(total * 3)
  const rays = new Float32Array(total * 3)
  const scatter = new Float32Array(total * 3)
  const colours = new Float32Array(total * 3)
  const ats = new Float32Array(total)
  const reaches = new Float32Array(total)
  const tips = new Float32Array(total)
  const seeds = new Float32Array(total)

  let i = 0
  BURSTS.forEach(({ colour: [r, g, b], x, y, z, radius }, index) => {
    const at = (index / BURSTS.length) * (1 - SPAN)
    for (let k = 0; k < RAYS; k += 1) {
      // rays spread evenly over a sphere
      const up = 1 - (2 * (k + 0.5)) / RAYS
      const ring = Math.sqrt(1 - up * up)
      const theta = k * GOLDEN + rand() * 0.2
      const length = radius * (0.75 + rand() * 0.25)
      for (let d = 0; d < DOTS; d += 1) {
        const reach = 0.2 + (0.8 * d) / (DOTS - 1)
        const jitter = 0.15 * reach
        const spread = 16 + rand() * 28
        const spin = rand() * Math.PI * 2
        const tilt = Math.acos(2 * rand() - 1)
        centres.set([x, y, z], i * 3)
        rays.set(
          [
            Math.cos(theta) * ring * length * reach + (rand() - 0.5) * jitter,
            up * length * reach + (rand() - 0.5) * jitter,
            Math.sin(theta) * ring * length * reach + (rand() - 0.5) * jitter,
          ],
          i * 3,
        )
        scatter.set(
          [Math.sin(tilt) * Math.cos(spin) * spread, Math.cos(tilt) * spread * 0.7, Math.sin(tilt) * Math.sin(spin) * spread],
          i * 3,
        )
        colours.set([r / 255, g / 255, b / 255], i * 3)
        ats[i] = at
        reaches[i] = reach
        tips[i] = d === DOTS - 1 ? 1 : 0
        seeds[i] = rand()
        i += 1
      }
    }
  })

  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.BufferAttribute(centres, 3))
  geometry.setAttribute('ray', new T.BufferAttribute(rays, 3))
  geometry.setAttribute('scatter', new T.BufferAttribute(scatter, 3))
  geometry.setAttribute('colour', new T.BufferAttribute(colours, 3))
  geometry.setAttribute('at', new T.BufferAttribute(ats, 1))
  geometry.setAttribute('reach', new T.BufferAttribute(reaches, 1))
  geometry.setAttribute('tip', new T.BufferAttribute(tips, 1))
  geometry.setAttribute('seed', new T.BufferAttribute(seeds, 1))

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
      uGlow: { value: new T.Vector3(1, 0.97, 0.88) },
    },
  })
  const points = new T.Points(geometry, material)
  // positions are only burst centres, so culling would drop visible rays
  points.frustumCulled = false
  const group = new T.Group()
  group.add(points)
  scene.add(group)

  return {
    render: ({ progress, time, pointer, repel }) => {
      material.uniforms.uProgress.value = progress
      material.uniforms.uTime.value = time
      material.uniforms.uPointer.value.set(pointer.x, pointer.y)
      material.uniforms.uRepel.value = repel
      group.rotation.y = Math.sin(time * 0.18) * SWAY + pointer.x * 0.35
      group.rotation.x = -pointer.y * 0.1
      renderer.render(scene, camera)
    },
    resize: (nextWidth, nextHeight) => {
      const ratio = Math.min(window.devicePixelRatio, 2)
      renderer.setPixelRatio(ratio)
      material.uniforms.uPixelRatio.value = ratio
      renderer.setSize(nextWidth, nextHeight, false)
      camera.aspect = nextWidth / nextHeight
      camera.updateProjectionMatrix()
      group.scale.setScalar(Math.min(1, camera.aspect / FIT))
      material.uniforms.uAspect.value = nextWidth / nextHeight
    },
    dispose: () => {
      geometry.dispose()
      material.dispose()
      renderer.dispose()
    },
  }
}

export function Fireworks({ progress, seed }: { progress: { current: number }; seed: number }) {
  const wrapperRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    if (!window.matchMedia('(min-width: 1024px)').matches) return
    const wrapper = wrapperRef.current!
    const still = prefersReducedMotion()
    let scene: Scene | null = null
    let alive = true
    let visible = false
    let handle = 0
    const frame: Frame = { progress: 0, time: 0, pointer: { x: 0, y: 0 }, repel: 0 }
    const target = { x: 0, y: 0, repel: 0 }
    const start = performance.now()
    let ratio = window.devicePixelRatio

    const loop = () => {
      if (ratio !== window.devicePixelRatio) {
        ratio = window.devicePixelRatio
        scene!.resize(wrapper.clientWidth, HEIGHT)
      }
      frame.progress = progress.current
      frame.time = still ? 0 : (performance.now() - start) / 1000
      frame.pointer.x += (target.x - frame.pointer.x) * 0.08
      frame.pointer.y += (target.y - frame.pointer.y) * 0.08
      frame.repel += (target.repel - frame.repel) * 0.1
      scene!.render(frame)
      handle = visible ? requestAnimationFrame(loop) : 0
    }
    const wake = () => {
      if (scene && visible && !handle) handle = requestAnimationFrame(loop)
    }

    const observer = new IntersectionObserver((entries) => {
      visible = entries[entries.length - 1].isIntersecting
      wake()
    })
    observer.observe(wrapper)
    const resizer = new ResizeObserver(() => {
      scene?.resize(wrapper.clientWidth, HEIGHT)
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

    build(canvasRef.current!, wrapper.clientWidth, seed, () => alive).then((built) => {
      if (!built) return
      if (!alive) {
        built.dispose()
        return
      }
      built.resize(wrapper.clientWidth, HEIGHT)
      scene = built
      wake()
    })

    return () => {
      alive = false
      observer.disconnect()
      resizer.disconnect()
      wrapper.removeEventListener('pointermove', move)
      wrapper.removeEventListener('pointerleave', leave)
      cancelAnimationFrame(handle)
      scene?.dispose()
    }
  }, [progress, seed])

  return (
    <div ref={wrapperRef} className="relative w-full" style={{ height: HEIGHT }}>
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" aria-hidden="true" />
    </div>
  )
}
