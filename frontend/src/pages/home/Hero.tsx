import { useEffect, useRef } from 'react'
import { prefersReducedMotion } from '@/library/animation'
import { makeRandom, type RGB } from '@/library/animation'

const HAZE: RGB = [132, 124, 104]
const LEAF_LIT: RGB = [96, 178, 116]
const LEAF_SHADE: RGB = [33, 92, 60]
const TRUNK: RGB = [124, 98, 68]
const STEM: RGB = [110, 158, 92]
const BLOOM: RGB = [223, 154, 84]
const RAMP_STEPS = 12
const WAKE_RADIUS = 260
const GROW_RATE = 0.3
const DECAY_RATE = 0.0009
const HOLD_FRAMES = 420
const DUST_COLOURS = ['rgba(126,116,96,0.30)', 'rgba(96,88,72,0.40)', 'rgba(146,136,116,0.22)']
const FOREST_SEED = 20260820

type TreePhase = 0 | 1 | 2 | 3

interface Tree {
  x: number
  y: number
  s: number
  energy: number
  crownR: number
  swayPh: number
  phase: TreePhase
  hold: number
  wasInside: boolean
  seed: number
}

interface Particle {
  hx: number
  hy: number
  tx: number
  ty: number
  r: number
  tree: number
  kind: 0 | 1 | 2 | 3
  ph: number
  sp: number
  bucket: number
  delay: number
  lever: number
  lit: 0 | 1
}

function makeSprite(rgb: RGB, size: number, alpha: number): HTMLCanvasElement {
  const sprite = document.createElement('canvas')
  sprite.width = size
  sprite.height = size

  const context = sprite.getContext('2d')!
  const gradient = context.createRadialGradient(
    size / 2,
    size / 2,
    0,
    size / 2,
    size / 2,
    size / 2,
  )
  const channels = `${rgb[0]},${rgb[1]},${rgb[2]}`
  gradient.addColorStop(0, `rgba(${channels},${alpha})`)
  gradient.addColorStop(0.32, `rgba(${channels},${alpha * 0.72})`)
  gradient.addColorStop(0.68, `rgba(${channels},${alpha * 0.22})`)
  gradient.addColorStop(1, `rgba(${channels},0)`)
  context.fillStyle = gradient
  context.fillRect(0, 0, size, size)

  return sprite
}

function makeRamp(rgb: RGB, size: number): HTMLCanvasElement[] {
  return Array.from({ length: RAMP_STEPS }, (_, step) => {
    const t = step / (RAMP_STEPS - 1)
    const blended: RGB = [
      Math.round(HAZE[0] + (rgb[0] - HAZE[0]) * t),
      Math.round(HAZE[1] + (rgb[1] - HAZE[1]) * t),
      Math.round(HAZE[2] + (rgb[2] - HAZE[2]) * t),
    ]
    return makeSprite(blended, size, 0.34 + t * 0.62)
  })
}

export function Hero() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const pointer = useRef({ x: -9999, y: -9999, active: false })

  useEffect(() => {
    const canvas = canvasRef.current!
    const ctx = canvas.getContext('2d', { alpha: false })!

    const reduced = prefersReducedMotion()
    let width = 0
    let height = 0
    let dpr = 1
    // the width the forest was planted for; a height-only change (a phone's address bar) keeps the trees
    let forestWidth = 0
    let trees: Tree[] = []
    let particles: Particle[] = []
    let frame = 0

    const backdrop = document.createElement('canvas')
    const backdropCtx = backdrop.getContext('2d')!

    const started = performance.now()
    const SPRITE = 26
    const leafLit = makeRamp(LEAF_LIT, SPRITE)
    const leafShade = makeRamp(LEAF_SHADE, SPRITE)
    const trunk = makeRamp(TRUNK, SPRITE)
    const stem = makeRamp(STEM, SPRITE)
    const bloom = makeRamp(BLOOM, SPRITE)
    const shadow = makeSprite([76, 66, 48], 48, 0.34)

    function buildForest() {
      const rand = makeRandom(FOREST_SEED)
      trees = []
      particles = []

      const narrow = width < 640
      const columns = narrow ? 5 : 11
      const columnStep = narrow ? 0.8 : 1.7
      const rowScatter = narrow ? 0.055 : 0.02

      const rows = 4
      for (let row = 0; row < rows; row++) {
        const depth = row / (rows - 1)
        const baseY = height * (0.54 + depth * 0.42)
        const scale = 0.5 + depth * 0.85
        const spacing = width / (columns - row * columnStep)
        const start = narrow ? -spacing * (0.4 + row * 0.23) : -spacing * 0.4

        for (let x = start; x < width + spacing; x += spacing) {
          trees.push({
            x: x + (rand() - 0.5) * spacing * 0.5,
            y: baseY + (rand() - 0.5) * height * rowScatter,
            s: scale * (0.84 + rand() * 0.38),
            energy: 0,
            crownR: 0,
            swayPh: rand() * Math.PI * 2,
            phase: 0,
            hold: 0,
            wasInside: false,
            seed: Math.floor(rand() * 1e6),
          })
        }
      }

      trees.forEach((tree, index) => {
        const rand = makeRandom(tree.seed)
        const crownR = 52 * tree.s
        const trunkH = 40 * tree.s
        tree.crownR = crownR

        const leaves = Math.round(38 + 38 * tree.s)
        for (let i = 0; i < leaves; i++) {
          const layer = i % 4
          const angle = (layer / 4) * Math.PI * 2 + rand() * 0.9
          const ring = crownR * (0.2 + layer * 0.055)
          const scatterAngle = rand() * Math.PI * 2
          const scatter = Math.sqrt(rand()) * crownR * 0.66
          const y =
            tree.y -
            trunkH -
            crownR * 0.42 +
            Math.sin(angle) * ring * 0.66 +
            Math.sin(scatterAngle) * scatter * 0.6
          const height_ = tree.y - y

          particles.push({
            hx: rand() * width,
            hy: height * (0.06 + rand() * 0.88),
            tx: tree.x + Math.cos(angle) * ring + Math.cos(scatterAngle) * scatter,
            ty: y,
            r: (2.2 + rand() * 3.6) * tree.s,
            tree: index,
            kind: 0,
            ph: rand() * Math.PI * 2,
            sp: 0.16 + rand() * 0.36,
            bucket: i % 3,
            delay:
              0.08 + Math.min(0.24, (height_ / (trunkH + crownR * 1.4)) * 0.26) + rand() * 0.06,
            lever: height_,
            lit: (Math.sin(angle) * 0.5 + 0.5) * 0.4 + (height_ / (trunkH + crownR)) * 0.6 > 0.55 ? 1 : 0,
          })
        }

        const flowers = Math.round(2 * tree.s) + 3
        for (let i = 0; i < flowers; i++) {
          const angle = rand() * Math.PI * 2
          const reach = 0.3 + Math.sqrt(rand()) * 0.7
          const rootX = tree.x + Math.cos(angle) * reach * crownR * 1.12
          const rootY = tree.y + Math.sin(angle) * reach * crownR * 0.24 + 3 * tree.s
          const length = (9 + rand() * 5) * tree.s
          const lean = (rand() - 0.5) * 4 * tree.s

          const segments = 3
          for (let s = 0; s < segments; s++) {
            const t = (s + 1) / (segments + 1)
            particles.push({
              hx: rand() * width,
              hy: height * (0.06 + rand() * 0.88),
              tx: rootX + lean * t,
              ty: rootY - length * t,
              r: (1.05 + rand() * 0.3) * tree.s,
              tree: index,
              kind: 2,
              ph: rand() * Math.PI * 2,
              sp: 0.16 + rand() * 0.36,
              bucket: s % 3,
              delay: 0.02 + t * 0.04,
              lever: length * t,
              lit: 0,
            })
          }

          const petals = 3
          for (let b = 0; b < petals; b++) {
            const angle_ = (b / petals) * Math.PI * 2 + rand() * 0.7
            const spread = (b === 0 ? 0 : 1.8 + rand() * 0.9) * tree.s
            particles.push({
              hx: rand() * width,
              hy: height * (0.06 + rand() * 0.88),
              tx: rootX + lean + Math.cos(angle_) * spread,
              ty: rootY - length + Math.sin(angle_) * spread * 0.8,
              r: (1.15 + rand() * 0.45) * tree.s,
              tree: index,
              kind: 3,
              ph: rand() * Math.PI * 2,
              sp: 0.16 + rand() * 0.36,
              bucket: b % 3,
              delay: 0.07 + rand() * 0.04,
              lever: length * 1.1,
              lit: 1,
            })
          }
        }

        const trunkParticles = Math.round(9 * tree.s) + 5
        for (let i = 0; i < trunkParticles; i++) {
          const t = i / trunkParticles
          particles.push({
            hx: rand() * width,
            hy: height * (0.06 + rand() * 0.88),
            tx: tree.x + (rand() - 0.5) * 4.5 * tree.s * (1 - t * 0.4),
            ty: tree.y - t * trunkH,
            r: (2.2 + rand() * 1.4) * tree.s * (1 - t * 0.3),
            tree: index,
            kind: 1,
            ph: rand() * Math.PI * 2,
            sp: 0.16 + rand() * 0.36,
            bucket: i % 3,
            delay: t * 0.07,
            lever: t * trunkH,
            lit: 0,
          })
        }
      })
    }

    const bucketStart = [0, 0, 0, 0]

    function sortIntoBuckets() {
      particles.sort((a, b) => a.bucket - b.bucket)
      let bucket = 0
      bucketStart[0] = 0
      for (let i = 0; i < particles.length; i++) {
        while (particles[i].bucket > bucket) {
          bucket += 1
          bucketStart[bucket] = i
        }
      }
      while (bucket < 3) {
        bucket += 1
        bucketStart[bucket] = particles.length
      }
    }

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      width = canvas.clientWidth
      height = canvas.clientHeight
      canvas.width = Math.floor(width * dpr)
      canvas.height = Math.floor(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      backdrop.width = Math.max(1, Math.floor(width))
      backdrop.height = Math.max(1, Math.floor(height))

      const styles = getComputedStyle(document.documentElement)
      const sky = backdropCtx.createLinearGradient(0, 0, 0, height)
      sky.addColorStop(0, styles.getPropertyValue('--hero-top').trim())
      sky.addColorStop(0.52, styles.getPropertyValue('--hero-mid').trim())
      sky.addColorStop(1, styles.getPropertyValue('--hero-bot').trim())
      backdropCtx.fillStyle = sky
      backdropCtx.fillRect(0, 0, width, height)

      if (width !== forestWidth) {
        forestWidth = width
        buildForest()
        sortIntoBuckets()
      }
    }

    function draw(now: number) {
      const time = (now - started) / 1000
      const { x: px, y: py, active } = pointer.current

      ctx.drawImage(backdrop, 0, 0, width, height)

      for (const tree of trees) {
        if (reduced) {
          tree.energy = 1
          continue
        }
        const dx = tree.x - px
        const dy = tree.y - py
        const inside = active && dx * dx + dy * dy < WAKE_RADIUS * WAKE_RADIUS
        if (inside && !tree.wasInside) tree.phase = 1
        tree.wasInside = inside

        if (tree.phase === 1) {
          tree.energy += (1 - tree.energy) * GROW_RATE
          if (tree.energy > 0.99) {
            tree.energy = 1
            tree.phase = 2
            tree.hold = HOLD_FRAMES
          }
        } else if (tree.phase === 2) {
          tree.hold -= 1
          if (tree.hold <= 0) tree.phase = 3
        } else if (tree.phase === 3) {
          tree.energy *= 1 - DECAY_RATE
          if (tree.energy < 0.002) {
            tree.energy = 0
            tree.phase = 0
          }
        }
      }

      const drift = reduced ? 0 : 1

      for (const tree of trees) {
        if (tree.energy < 0.06) continue
        const strength = tree.energy * tree.energy
        const w = tree.crownR * 2.7 * (0.55 + strength * 0.45)
        const h = tree.crownR * 0.72 * (0.55 + strength * 0.45)
        ctx.globalAlpha = strength * 0.55
        ctx.drawImage(shadow, tree.x - w / 2, tree.y - h * 0.42, w, h)
      }
      ctx.globalAlpha = 1

      for (let bucket = 0; bucket < 3; bucket++) {
        ctx.fillStyle = DUST_COLOURS[bucket]
        for (let i = bucketStart[bucket]; i < bucketStart[bucket + 1]; i++) {
          const particle = particles[i]
          if (trees[particle.tree].energy > particle.delay + 0.04) continue
          const x = particle.hx + Math.cos(time * particle.sp + particle.ph) * 24 * drift
          const y = particle.hy + Math.sin(time * particle.sp * 0.82 + particle.ph) * 18 * drift
          const size = particle.r < 3 ? 2 : 3
          ctx.fillRect(x, y, size, size)
        }
      }

      for (let i = 0; i < particles.length; i++) {
        const particle = particles[i]
        const tree = trees[particle.tree]
        const energy = tree.energy
        if (energy <= particle.delay + 0.04) continue

        const raw = (energy - particle.delay) / (1 - particle.delay)
        const eased = raw * raw * (3 - 2 * raw)
        const overshoot = eased + Math.sin(eased * Math.PI) * 0.07

        const fromX = particle.hx + Math.cos(time * particle.sp + particle.ph) * 24 * drift
        const fromY = particle.hy + Math.sin(time * particle.sp * 0.82 + particle.ph) * 18 * drift

        const sway = drift * eased * particle.lever * 0.035
        const toX = particle.tx + Math.sin(time * 0.62 + tree.swayPh) * sway
        const toY = particle.ty + Math.cos(time * 0.47 + tree.swayPh + particle.ph * 0.3) * sway * 0.34

        const x = fromX + (toX - fromX) * overshoot
        const y = fromY + (toY - fromY) * overshoot

        const step = (eased * eased * eased * (RAMP_STEPS - 1)) | 0
        const sprite =
          particle.kind === 1
            ? trunk[step]
            : particle.kind === 2
              ? stem[step]
              : particle.kind === 3
                ? bloom[step]
                : particle.lit
                  ? leafLit[step]
                  : leafShade[step]

        const growth = 1.3 + eased * eased * 2.9
        const size =
          particle.kind === 3
            ? particle.r * growth * 1.3
            : particle.kind === 2
              ? particle.r * growth
              : particle.r * growth * (particle.lit ? 1 : 1.28)

        ctx.drawImage(sprite, x - size / 2, y - size / 2, size, size)
      }

      frame = requestAnimationFrame(draw)
    }

    const deactivate = () => {
      pointer.current.active = false
    }

    const onPointerMove = (event: PointerEvent) => {
      // a finger is not a hover: on touch screens the tour below moves the point of interest
      if (event.pointerType === 'touch') return
      const bounds = canvas.getBoundingClientRect()
      const x = event.clientX - bounds.left
      const y = event.clientY - bounds.top
      pointer.current.x = x
      pointer.current.y = y
      pointer.current.active = x >= 0 && y >= 0 && x <= bounds.width && y <= bounds.height
    }

    const stop = () => {
      cancelAnimationFrame(frame)
      frame = 0
      deactivate()
    }

    const start = () => {
      if (!frame && !document.hidden) frame = requestAnimationFrame(draw)
    }

    const onVisibilityChange = () => {
      if (document.hidden) stop()
      else start()
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) start()
        else stop()
      },
      { threshold: 0.05 },
    )
    observer.observe(canvas)

    resize()
    window.addEventListener('resize', resize)
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    document.addEventListener('pointerleave', deactivate)
    document.addEventListener('pointercancel', deactivate)
    window.addEventListener('blur', deactivate)
    document.addEventListener('visibilitychange', onVisibilityChange)

    let tour = 0
    if (!window.matchMedia('(hover: hover)').matches && !reduced) {
      tour = window.setInterval(() => {
        const t = performance.now() / 4200
        pointer.current.x = width * (0.5 + Math.cos(t) * 0.34)
        pointer.current.y = height * (0.72 + Math.sin(t * 1.3) * 0.14)
        pointer.current.active = true
      }, 40)
    }

    frame = requestAnimationFrame(draw)

    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', resize)
      window.removeEventListener('pointermove', onPointerMove)
      document.removeEventListener('pointerleave', deactivate)
      document.removeEventListener('pointercancel', deactivate)
      window.removeEventListener('blur', deactivate)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      observer.disconnect()
      if (tour) clearInterval(tour)
    }
  }, [])

  return <canvas ref={canvasRef} className="absolute inset-0 z-10 h-full w-full" aria-hidden="true" />
}
