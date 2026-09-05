// Fireworks beside the "ahead of target" message. Each burst opens as the reader scrolls.
import { useEffect, useRef } from 'react'
import { makeRandom, prefersReducedMotion, type RGB } from '@/library/animationHelpers'

// One per burst, in grid order: top row then bottom row.
const COLOURS: RGB[] = [
  [62, 154, 99],
  [242, 183, 5],
  [124, 77, 190],
  [47, 111, 214],
  [217, 45, 32],
  [240, 140, 40],
]
const BURSTS = 6
const RAYS = 70
const BURST_SPAN = 0.32
const LAUNCH_SHARE = 0.22

interface Ray {
  angle: number
  speed: number
  width: number
  tip: boolean
}

interface Burst {
  x: number
  y: number
  at: number
  radius: number
  colour: RGB
  rays: Ray[]
}

interface FireworksProps {
  progress: { current: number }
  seed: number
  className: string
}

export function Fireworks({ progress, seed, className }: FireworksProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current!
    const ctx = canvas.getContext('2d')!

    let width = 0
    let height = 0
    let frame = 0
    let painted = -1
    let bursts: Burst[] = []

    const build = () => {
      const rand = makeRandom(seed)
      bursts = []
      for (let i = 0; i < BURSTS; i++) {
        const rays: Ray[] = []
        for (let k = 0; k < RAYS; k++) {
          rays.push({
            angle: (k / RAYS) * Math.PI * 2 + (rand() - 0.5) * 0.06,
            speed: 0.55 + rand() * 0.45,
            width: 0.8 + rand() * 1.2,
            tip: rand() < 0.5,
          })
        }
        // Three across, two down, with a little jitter so they do not pile up.
        bursts.push({
          x: width * (((i % 3) + 0.5) / 3 + (rand() - 0.5) * 0.12),
          y: height * (((Math.floor(i / 3) + 0.5) / 2) * 0.7 + 0.08 + (rand() - 0.5) * 0.1),
          at: (i / BURSTS) * (1 - BURST_SPAN) + rand() * 0.03,
          radius: Math.min(width, height) * (0.26 + rand() * 0.1),
          colour: COLOURS[i],
          rays,
        })
      }
    }

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      width = canvas.clientWidth
      height = canvas.clientHeight
      canvas.width = Math.floor(width * dpr)
      canvas.height = Math.floor(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      painted = -1
      build()
    }

    const draw = () => {
      const p = Math.max(0, Math.min(1, progress.current))
      if (p === painted) {
        frame = requestAnimationFrame(draw)
        return
      }
      painted = p
      ctx.clearRect(0, 0, width, height)

      for (const burst of bursts) {
        const age = Math.min(1, (p - burst.at) / BURST_SPAN)
        if (age <= 0) continue
        const [r, g, b] = burst.colour
        const tone = (a: number) => `rgba(${r},${g},${b},${a})`

        // The shell rises on a fading tail, then opens.
        const launch = Math.min(1, age / LAUNCH_SHARE)
        if (launch < 1) {
          const y = height * 1.05 + (burst.y - height * 1.05) * (1 - (1 - launch) ** 2)
          const tail = ctx.createLinearGradient(burst.x, y + 40, burst.x, y)
          tail.addColorStop(0, tone(0))
          tail.addColorStop(1, tone(0.9))
          ctx.strokeStyle = tail
          ctx.lineWidth = 2
          ctx.beginPath()
          ctx.moveTo(burst.x, y + 40)
          ctx.lineTo(burst.x, y)
          ctx.stroke()
          ctx.fillStyle = tone(1)
          ctx.beginPath()
          ctx.arc(burst.x, y, 2.5, 0, Math.PI * 2)
          ctx.fill()
          continue
        }

        // Opened bursts stay on the card, so the end of the scroll is a full sky.
        const open = 1 - (1 - (age - LAUNCH_SHARE) / (1 - LAUNCH_SHARE)) ** 3
        const glowRadius = burst.radius * 0.55 * open + 8
        const glow = ctx.createRadialGradient(burst.x, burst.y, 0, burst.x, burst.y, glowRadius)
        glow.addColorStop(0, tone(0.35 * (1 - open * 0.6)))
        glow.addColorStop(1, tone(0))
        ctx.fillStyle = glow
        ctx.beginPath()
        ctx.arc(burst.x, burst.y, glowRadius, 0, Math.PI * 2)
        ctx.fill()

        ctx.lineCap = 'round'
        for (const ray of burst.rays) {
          const reach = burst.radius * ray.speed * open
          const drop = burst.radius * 0.22 * open * open * ray.speed
          const cos = Math.cos(ray.angle)
          const sin = Math.sin(ray.angle)
          const x1 = burst.x + cos * reach * 0.25
          const y1 = burst.y + sin * reach * 0.25
          const x2 = burst.x + cos * reach
          const y2 = burst.y + sin * reach + drop
          const fade = ctx.createLinearGradient(x1, y1, x2, y2)
          fade.addColorStop(0, tone(0))
          fade.addColorStop(0.6, tone(0.55))
          fade.addColorStop(1, tone(0.95))
          ctx.strokeStyle = fade
          ctx.lineWidth = ray.width
          ctx.beginPath()
          ctx.moveTo(x1, y1)
          ctx.quadraticCurveTo(burst.x + cos * reach * 0.7, burst.y + sin * reach * 0.7 + drop * 0.3, x2, y2)
          ctx.stroke()
          if (ray.tip) {
            ctx.fillStyle = tone(1)
            ctx.beginPath()
            ctx.arc(x2, y2, ray.width * 1.4, 0, Math.PI * 2)
            ctx.fill()
          }
        }
      }

      frame = requestAnimationFrame(draw)
    }

    const stop = () => {
      cancelAnimationFrame(frame)
      frame = 0
    }

    const start = () => {
      if (!frame && !document.hidden) frame = requestAnimationFrame(draw)
    }

    const onVisibilityChange = () => {
      if (document.hidden) stop()
      else start()
    }

    // Pause the loop while the card is off screen or the tab is hidden.
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) start()
        else stop()
      },
      { threshold: 0.05 },
    )
    observer.observe(canvas)

    resize()
    if (prefersReducedMotion()) progress.current = 1
    window.addEventListener('resize', resize)
    document.addEventListener('visibilitychange', onVisibilityChange)
    frame = requestAnimationFrame(draw)

    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', resize)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      observer.disconnect()
    }
  }, [progress, seed])

  return <canvas ref={canvasRef} className={className} aria-hidden="true" />
}
