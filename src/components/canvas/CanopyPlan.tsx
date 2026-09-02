// The street plan behind the community goal card. Trees appear as the reader scrolls.
// 社区目标卡片背后的街道平面图。随着阅读滚动，树逐棵长出来。
import { useEffect, useRef } from 'react'
import { prefersReducedMotion } from '@/utilities/motion'
import { makeRandom, type RGB } from '@/utilities/canvas'

const FOLIAGE: RGB[] = [
  [104, 142, 92],
  [74, 116, 74],
  [128, 158, 96],
  [58, 96, 66],
  [116, 150, 84],
]

const SHADOW: RGB = [38, 52, 40]
const SPRITE_SIZE = 128
const FOCAL: readonly [number, number] = [0.29, 0.5]
const VARIANTS_PER_TONE = 4

interface Crown {
  x: number
  y: number
  r: number
  rotation: number
  sprite: number
  order: number
}

function makeCrownSprite(tone: RGB, rand: () => number): HTMLCanvasElement {
  const sprite = document.createElement('canvas')
  sprite.width = SPRITE_SIZE
  sprite.height = SPRITE_SIZE
  const ctx = sprite.getContext('2d')!
  const centre = SPRITE_SIZE / 2

  const blob = (x: number, y: number, radius: number, rgb: RGB, alpha: number, soft = 0.55) => {
    const gradient = ctx.createRadialGradient(x, y, radius * 0.12, x, y, radius)
    const channels = `${rgb[0]},${rgb[1]},${rgb[2]}`
    gradient.addColorStop(0, `rgba(${channels},${alpha})`)
    gradient.addColorStop(soft, `rgba(${channels},${alpha * 0.66})`)
    gradient.addColorStop(1, `rgba(${channels},0)`)
    ctx.fillStyle = gradient
    ctx.beginPath()
    ctx.arc(x, y, radius, 0, Math.PI * 2)
    ctx.fill()
  }

  blob(centre + SPRITE_SIZE * 0.1, centre + SPRITE_SIZE * 0.11, SPRITE_SIZE * 0.34, SHADOW, 0.14, 0.4)
  blob(centre, centre, SPRITE_SIZE * 0.46, tone, 0.07, 0.3)

  const deep: RGB = [
    Math.round(tone[0] * 0.7),
    Math.round(tone[1] * 0.73),
    Math.round(tone[2] * 0.68),
  ]

  const lobes = 11 + Math.floor(rand() * 7)
  for (let i = 0; i < lobes; i++) {
    const angle = rand() * Math.PI * 2
    const distance = Math.sqrt(rand()) * SPRITE_SIZE * 0.2
    const radius = SPRITE_SIZE * (0.13 + rand() * 0.12)
    const shaded = Math.sin(angle) > 0
    blob(
      centre + Math.cos(angle) * distance,
      centre + Math.sin(angle) * distance * 0.92,
      radius,
      shaded ? deep : tone,
      shaded ? 0.44 : 0.56,
    )
  }

  const highlights = 4 + Math.floor(rand() * 3)
  for (let i = 0; i < highlights; i++) {
    const angle = -Math.PI * 0.8 + rand() * Math.PI * 0.55
    const distance = Math.sqrt(rand()) * SPRITE_SIZE * 0.16
    blob(
      centre + Math.cos(angle) * distance,
      centre + Math.sin(angle) * distance,
      SPRITE_SIZE * (0.05 + rand() * 0.06),
      [Math.min(255, tone[0] + 34), Math.min(255, tone[1] + 30), Math.min(255, tone[2] + 22)],
      0.34,
    )
  }

  return sprite
}

interface CanopyPlanProps {
  progress: { current: number }
  seed: number
  className: string
}

export function CanopyPlan({ progress, seed, className }: CanopyPlanProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')!

    let width = 0
    let height = 0
    let frame = 0
    let painted = -1
    let crowns: Crown[] = []
    let plan: HTMLCanvasElement | null = null

    const sprites: HTMLCanvasElement[] = []
    const spriteRand = makeRandom(seed ^ 0x9e3779b9)
    for (let i = 0; i < VARIANTS_PER_TONE * FOLIAGE.length; i++) {
      sprites.push(makeCrownSprite(FOLIAGE[i % FOLIAGE.length], spriteRand))
    }

    const buildPlan = () => {
      const rand = makeRandom(seed)
      crowns = []

      const roadsX: number[] = []
      for (let x = -60; x < width + 140; x += 132 + rand() * 96) roadsX.push(x)
      const roadsY: number[] = []
      for (let y = -50; y < height + 140; y += 118 + rand() * 82) roadsY.push(y)
      const mainRoad = roadsY[Math.max(1, Math.floor(roadsY.length / 2))] ?? height / 2

      plan = document.createElement('canvas')
      plan.width = Math.max(1, Math.floor(width))
      plan.height = Math.max(1, Math.floor(height))
      const pen = plan.getContext('2d')!

      const parkIx = Math.max(0, Math.floor(roadsX.length * 0.66) - 1)
      const parkIy = Math.max(0, Math.floor(roadsY.length * 0.24) - 1)
      const parkX = roadsX[parkIx] + 16
      const parkY = roadsY[parkIy] + 14
      const parkW = Math.max(120, (roadsX[parkIx + 1] ?? parkX + 170) - parkX - 30)
      const parkH = Math.max(96, (roadsY[parkIy + 1] ?? parkY + 140) - parkY - 26)

      const inPark = (x: number, y: number) =>
        x > parkX - 6 && x < parkX + parkW + 6 && y > parkY - 6 && y < parkY + parkH + 6

      pen.fillStyle = 'rgba(62,154,99,0.05)'
      pen.beginPath()
      pen.roundRect(parkX, parkY, parkW, parkH, 12)
      pen.fill()

      for (let i = 0; i < roadsX.length - 1; i++) {
        for (let j = 0; j < roadsY.length - 1; j++) {
          const x0 = roadsX[i] + 16
          const y0 = roadsY[j] + 14
          const x1 = roadsX[i + 1] - 16
          const y1 = roadsY[j + 1] - 14
          if (x1 - x0 < 40 || y1 - y0 < 36) continue
          if (inPark(x0, y0)) continue

          const columns = 2 + Math.floor(rand() * 2)
          const rows = 2 + Math.floor(rand() * 2)
          const cellW = (x1 - x0) / columns
          const cellH = (y1 - y0) / rows
          for (let c = 0; c < columns; c++) {
            for (let r = 0; r < rows; r++) {
              if (rand() < 0.16) continue
              const w = cellW * (0.5 + rand() * 0.28)
              const h = cellH * (0.42 + rand() * 0.26)
              const x = x0 + c * cellW + (cellW - w) * rand()
              const y = y0 + r * cellH + (cellH - h) * rand() * 0.6
              pen.fillStyle = 'rgba(38,52,40,0.055)'
              pen.beginPath()
              pen.roundRect(x, y, w, h, 2)
              pen.fill()
              pen.strokeStyle = 'rgba(38,52,40,0.075)'
              pen.lineWidth = 1
              pen.stroke()
            }
          }
        }
      }

      const road = (from: [number, number], to: [number, number], band: number) => {
        pen.lineCap = 'round'
        pen.strokeStyle = 'rgba(255,253,248,0.9)'
        pen.lineWidth = band
        pen.beginPath()
        pen.moveTo(from[0], from[1])
        pen.lineTo(to[0], to[1])
        pen.stroke()
        pen.strokeStyle = 'rgba(38,52,40,0.085)'
        pen.lineWidth = 1
        for (const side of [-band / 2, band / 2]) {
          pen.beginPath()
          if (from[0] === to[0]) {
            pen.moveTo(from[0] + side, from[1])
            pen.lineTo(to[0] + side, to[1])
          } else {
            pen.moveTo(from[0], from[1] + side)
            pen.lineTo(to[0], to[1] + side)
          }
          pen.stroke()
        }
      }

      for (const x of roadsX) road([x, -20], [x, height + 20], 15 + rand() * 5)
      for (const y of roadsY) road([-20, y], [width + 20, y], 15 + rand() * 5)
      road([-20, mainRoad], [width + 20, mainRoad], 26)

      pen.setLineDash([1, 9])
      pen.strokeStyle = 'rgba(38,52,40,0.3)'
      pen.lineWidth = 1.4
      pen.beginPath()
      pen.moveTo(-20, mainRoad)
      pen.lineTo(width + 20, mainRoad)
      pen.stroke()
      pen.setLineDash([])

      const creekY = roadsY[Math.max(0, roadsY.length - 2)] ?? height * 0.8
      pen.strokeStyle = 'rgba(96,138,158,0.22)'
      pen.lineWidth = 7
      pen.lineCap = 'round'
      pen.beginPath()
      pen.moveTo(-20, creekY + 40)
      pen.bezierCurveTo(width * 0.3, creekY - 6, width * 0.55, creekY + 78, width + 20, creekY + 22)
      pen.stroke()

      pen.strokeStyle = 'rgba(42,112,71,0.22)'
      pen.setLineDash([6, 6])
      pen.lineWidth = 1.1
      pen.beginPath()
      pen.roundRect(parkX, parkY, parkW, parkH, 12)
      pen.stroke()
      pen.setLineDash([])

      pen.strokeStyle = 'rgba(38,52,40,0.22)'
      pen.lineWidth = 1.2
      pen.beginPath()
      pen.moveTo(22, height - 24)
      pen.lineTo(102, height - 24)
      pen.moveTo(22, height - 28)
      pen.lineTo(22, height - 20)
      pen.moveTo(62, height - 27)
      pen.lineTo(62, height - 21)
      pen.moveTo(102, height - 28)
      pen.lineTo(102, height - 20)
      pen.stroke()
      pen.fillStyle = 'rgba(38,52,40,0.32)'
      pen.font = '9px "JetBrains Mono", monospace'
      pen.fillText('0', 20, height - 32)
      pen.fillText('100 m', 84, height - 32)

      const push = (x: number, y: number, r: number) => {
        if (x < -40 || x > width + 40 || y < -40 || y > height + 40) return
        crowns.push({
          x,
          y,
          r,
          rotation: rand() * Math.PI * 2,
          sprite: Math.floor(rand() * sprites.length),
          order: x + (rand() - 0.5) * 210,
        })
      }

      for (const y of roadsY) {
        for (let x = -24; x < width + 24; x += 27 + rand() * 16) {
          const verge = 13 + rand() * 4
          if (rand() > 0.14) push(x, y - verge, 8 + rand() * 5)
          if (rand() > 0.22) push(x + 9, y + verge, 8 + rand() * 5)
        }
      }
      for (const x of roadsX) {
        for (let y = -24; y < height + 24; y += 32 + rand() * 18) {
          if (rand() > 0.4) push(x - (13 + rand() * 4), y, 7 + rand() * 5)
        }
      }

      for (let i = 0; i < roadsX.length - 1; i++) {
        for (let j = 0; j < roadsY.length - 1; j++) {
          const count = Math.floor(rand() * 5)
          for (let k = 0; k < count; k++) {
            const x = roadsX[i] + 24 + rand() * Math.max(12, roadsX[i + 1] - roadsX[i] - 48)
            const y = roadsY[j] + 22 + rand() * Math.max(12, roadsY[j + 1] - roadsY[j] - 44)
            if (inPark(x, y)) continue
            push(x, y, 10 + rand() * 9)
          }
        }
      }

      const parkTrees = Math.round((parkW * parkH) / 620)
      for (let i = 0; i < parkTrees; i++) {
        push(
          parkX + 8 + rand() * (parkW - 16),
          parkY + 8 + rand() * (parkH - 16),
          14 + rand() * 13,
        )
      }

      for (let i = 0; i < 7; i++) {
        push(rand() * width, rand() * height, 20 + rand() * 12)
      }

      {
        const fx = width * FOCAL[0]
        const fy = height * FOCAL[1]
        const reach = Math.hypot(Math.max(fx, width - fx), Math.max(fy, height - fy))
        for (const crown of crowns) {
          crown.order = Math.hypot(crown.x - fx, crown.y - fy) / reach + (rand() - 0.5) * 0.1
        }
      }

      crowns.sort((a, b) => a.order - b.order)
      crowns.forEach((crown, index) => {
        crown.order = index / Math.max(1, crowns.length - 1)
      })
    }

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      width = canvas.clientWidth
      height = canvas.clientHeight
      canvas.width = Math.floor(width * dpr)
      canvas.height = Math.floor(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      painted = -1
      buildPlan()
    }

    const draw = () => {
      const coverage = Math.max(0, Math.min(1, progress.current))
      // Skip the repaint when scroll progress has not moved. Together with the
      // observer below this stops the canvas redrawing while nobody is looking.
      // 滚动进度没变就跳过重绘。配合下面的 observer，没人看的时候画布完全不重画。
      if (coverage === painted) {
        frame = requestAnimationFrame(draw)
        return
      }
      painted = coverage
      ctx.clearRect(0, 0, width, height)
      if (plan) ctx.drawImage(plan, 0, 0, width, height)

      const fade = 0.1
      for (const crown of crowns) {
        const raw = (coverage - crown.order + fade) / fade
        if (raw <= 0) continue
        const grown = Math.min(1, raw)
        const eased = grown * grown * (3 - 2 * grown)
        const size = crown.r * 3.4 * (0.3 + eased * 0.7)

        ctx.save()
        ctx.globalAlpha = Math.min(1, eased * 1.3)
        ctx.translate(crown.x, crown.y)
        ctx.rotate(crown.rotation)
        ctx.drawImage(sprites[crown.sprite], -size / 2, -size / 2, size, size)
        ctx.restore()
      }
      ctx.globalAlpha = 1

      if (coverage > 0.008 && coverage < 0.992) {
        const fx = width * FOCAL[0]
        const fy = height * FOCAL[1]
        const reach = Math.hypot(Math.max(fx, width - fx), Math.max(fy, height - fy))
        ctx.strokeStyle = 'rgba(42,112,71,0.28)'
        ctx.lineWidth = 1.2
        ctx.beginPath()
        ctx.arc(fx, fy, coverage * reach, 0, Math.PI * 2)
        ctx.stroke()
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
    // 卡片离开视野或标签页隐藏时暂停循环。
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
