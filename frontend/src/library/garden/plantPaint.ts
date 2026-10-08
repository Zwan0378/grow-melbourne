import { Color } from 'three'

import type { FlowerColour, FlowerShape, Leaf, LeafColour } from '@/data/plantLooks'

// leaves, blades, flowers and bark painted on canvases, for the plants on the My plants page
type Rand = () => number

export function random(seed: number): Rand {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const LEAF_COLOURS: Record<LeafColour, { leaf: string; tip: string }> = {
  green: { leaf: '#4a7a3c', tip: '#86b25a' },
  dark: { leaf: '#2f5b33', tip: '#5f8f4c' },
  grey: { leaf: '#6e8a6a', tip: '#a3b894' },
  silver: { leaf: '#9fb0a4', tip: '#d5dfd0' },
  blue: { leaf: '#5a8a86', tip: '#8fb8a8' },
}

const FLOWER_COLOURS: Record<FlowerColour, { petal: string; deep: string; centre: string }> = {
  purple: { petal: '#a98be0', deep: '#6d52b0', centre: '#f0cc48' },
  blue: { petal: '#86a4e8', deep: '#5273bf', centre: '#f2d660' },
  yellow: { petal: '#edc63a', deep: '#c99a1c', centre: '#8a5a14' },
  white: { petal: '#f8f5ea', deep: '#d8d2bd', centre: '#e5c14a' },
  cream: { petal: '#efe3b4', deep: '#cdbc84', centre: '#c9a648' },
  pink: { petal: '#e58ab0', deep: '#bf5c87', centre: '#f3e08a' },
  red: { petal: '#d8503e', deep: '#a3302a', centre: '#f0c75a' },
}

export const BARK_COLOURS = {
  wood: { bark: '#6b5944', light: '#9a8468', dark: '#3e3224' },
  pale: { bark: '#8b8d7c', light: '#b8b4a2', dark: '#6a5a4c' },
  stem: { bark: '#6a7446', light: '#97a06a', dark: '#45492b' },
}

interface LeafStyle {
  aspect: number
  count: number
  fan: number
  length: number
  stem: number
  veins: boolean
  sheen: number
  lobes: number
}

// each leaf type as the painter sees it: how slim, how many to a cluster, how wide they fan, and what marks them
const LEAF_STYLE: Record<Exclude<Leaf, 'grass' | 'strap'>, LeafStyle> = {
  needle: { aspect: 9, count: 15, fan: 1.25, length: 0.38, stem: 0.55, veins: false, sheen: 0.1, lobes: 0 },
  round: { aspect: 1.15, count: 7, fan: 1.0, length: 0.34, stem: 0.5, veins: true, sheen: 0.2, lobes: 0 },
  lance: { aspect: 3.2, count: 5, fan: 0.85, length: 0.46, stem: 0.5, veins: true, sheen: 0.2, lobes: 0 },
  cut: { aspect: 1.6, count: 5, fan: 1.0, length: 0.4, stem: 0.5, veins: true, sheen: 0.15, lobes: 5 },
  succulent: { aspect: 2.4, count: 5, fan: 0.9, length: 0.4, stem: 0.45, veins: false, sheen: 0.45, lobes: 0 },
}

function canvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const made = document.createElement('canvas')
  made.width = width
  made.height = height
  return [made, made.getContext('2d')!]
}

function shade(hex: string, light: number, hue = 0): string {
  const c = new Color(hex)
  c.offsetHSL(hue, 0, light)
  return `#${c.getHexString()}`
}

// the clear pixels take a colour, so no dark fringe shows where the card is filtered
function fillClear(ctx: CanvasRenderingContext2D, w: number, h: number, hex: string) {
  const image = ctx.getImageData(0, 0, w, h)
  const d = image.data
  const c = new Color(hex)
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 8) {
      d[i] = c.r * 255
      d[i + 1] = c.g * 255
      d[i + 2] = c.b * 255
    }
  }
  ctx.putImageData(image, 0, 0)
}

// a cluster of leaves: each a gradient with mottled colour, a pale midrib and veins, and a soft shadow where leaves overlap
export function paintLeaves(leaf: Exclude<Leaf, 'grass' | 'strap'>, colour: LeafColour, seed: number): HTMLCanvasElement {
  const size = 512
  const [image, ctx] = canvas(size, size)
  const rand = random(seed)
  const style = LEAF_STYLE[leaf]
  const tone = LEAF_COLOURS[colour]
  const baseX = size / 2
  const baseY = size * 0.98
  const stemLength = size * style.stem
  ctx.lineCap = 'round'
  ctx.strokeStyle = shade(BARK_COLOURS.stem.bark, -0.08)
  ctx.lineWidth = size * 0.012
  ctx.beginPath()
  ctx.moveTo(baseX, baseY)
  ctx.lineTo(baseX, baseY - stemLength)
  ctx.stroke()
  const outlineOf = (length: number, width: number, curl: number) => {
    const outline = new Path2D()
    outline.moveTo(0, 0)
    if (style.lobes) {
      // a cut leaf: lobes along each edge, each a bump that ends in a point
      for (let k = 0; k < style.lobes; k++) {
        const t0 = k / style.lobes
        const t1 = (k + 1) / style.lobes
        outline.quadraticCurveTo(-width * 1.4 * Math.sin(Math.PI * (t0 + 0.5 / style.lobes)) + curl, -length * (t0 + 0.5 / style.lobes), -width * 0.3 * Math.sin(Math.PI * t1), -length * t1)
      }
      for (let k = style.lobes - 1; k >= 0; k--) {
        const t1 = k / style.lobes
        outline.quadraticCurveTo(width * 1.4 * Math.sin(Math.PI * (t1 + 0.5 / style.lobes)) + curl, -length * (t1 + 0.5 / style.lobes), width * 0.3 * Math.sin(Math.PI * t1), -length * t1)
      }
    } else {
      outline.quadraticCurveTo(-width * 1.1 + curl, -length * 0.42, 0, -length)
      outline.quadraticCurveTo(width * 1.1 + curl, -length * 0.42, 0, 0)
    }
    return outline
  }
  const one = (x: number, y: number, angle: number, length: number, light: number, hue: number) => {
    const width = length / style.aspect
    const curl = (rand() - 0.5) * width * 0.6
    const outline = outlineOf(length, width, curl)
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(angle)
    ctx.shadowColor = 'rgba(8, 24, 8, 0.5)'
    ctx.shadowBlur = size * 0.014
    ctx.shadowOffsetX = size * 0.004
    ctx.shadowOffsetY = size * 0.007
    const fill = ctx.createLinearGradient(0, 0, 0, -length)
    fill.addColorStop(0, shade(tone.leaf, -0.07 + light, hue))
    fill.addColorStop(0.5, shade(tone.leaf, light, hue))
    fill.addColorStop(1, shade(tone.tip, light, hue))
    ctx.fillStyle = fill
    ctx.fill(outline)
    ctx.shadowColor = 'transparent'
    ctx.clip(outline)
    for (let k = 0; k < 7; k++) {
      const px = (rand() - 0.5) * width * 1.6
      const py = -length * (0.1 + 0.8 * rand())
      const r = width * (0.3 + 0.5 * rand())
      const patch = ctx.createRadialGradient(px, py, 0, px, py, r)
      patch.addColorStop(0, rand() < 0.5 ? shade(tone.tip, 0.04 + light, hue) : shade(tone.leaf, -0.1 + light, hue))
      patch.addColorStop(1, 'rgba(0, 0, 0, 0)')
      ctx.globalAlpha = 0.45
      ctx.fillStyle = patch
      ctx.fillRect(px - r, py - r, r * 2, r * 2)
    }
    if (style.veins) {
      ctx.strokeStyle = shade(tone.tip, 0.12 + light, hue)
      ctx.globalAlpha = 0.65
      ctx.lineWidth = Math.max(1.2, width * 0.07)
      ctx.beginPath()
      ctx.moveTo(0, -length * 0.02)
      ctx.quadraticCurveTo(curl * 0.3, -length * 0.5, 0, -length * 0.94)
      ctx.stroke()
      ctx.lineWidth = Math.max(0.7, width * 0.035)
      ctx.globalAlpha = 0.4
      for (let k = 1; k <= 5; k++) {
        const y = -length * (0.12 + k * 0.15)
        ctx.beginPath()
        ctx.moveTo(0, y)
        ctx.quadraticCurveTo(-width * 0.4, y - length * 0.04, -width * 0.9, y - length * 0.1)
        ctx.moveTo(0, y)
        ctx.quadraticCurveTo(width * 0.4, y - length * 0.04, width * 0.9, y - length * 0.1)
        ctx.stroke()
      }
    }
    ctx.globalAlpha = style.sheen
    ctx.fillStyle = '#ffffff'
    ctx.beginPath()
    ctx.moveTo(width * 0.1, -length * 0.15)
    ctx.quadraticCurveTo(width * 0.7, -length * 0.45, width * 0.1, -length * 0.85)
    ctx.quadraticCurveTo(width * 0.3, -length * 0.5, width * 0.1, -length * 0.15)
    ctx.fill()
    ctx.restore()
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(angle)
    ctx.strokeStyle = shade(tone.leaf, -0.16, hue)
    ctx.lineWidth = 1.3
    ctx.stroke(outline)
    ctx.restore()
  }
  const n = style.count
  for (let i = 0; i < n; i++) {
    const along = (i / (n - 1)) * 0.9
    const side = i % 2 === 0 ? -1 : 1
    const angle = side * style.fan * (1 - along * 0.5) * (0.85 + 0.3 * rand())
    const length = size * style.length * (1 - along * 0.25) * (0.9 + 0.2 * rand())
    one(baseX, baseY - along * stemLength, angle, length, (rand() - 0.5) * 0.08, (rand() - 0.5) * 0.04)
  }
  one(baseX, baseY - stemLength, (rand() - 0.5) * 0.3, size * style.length * 0.8, 0.03, 0)
  fillClear(ctx, size, size, tone.leaf)
  return image
}

// one blade of grass or strap leaf, tapering to its tip, with a pale midrib
export function paintBlade(kind: 'grass' | 'strap', colour: LeafColour, seed: number): HTMLCanvasElement {
  const w = 64
  const h = 256
  const [image, ctx] = canvas(w, h)
  const rand = random(seed)
  const tone = LEAF_COLOURS[colour]
  const half = kind === 'grass' ? w * 0.24 : w * 0.48
  const outline = new Path2D()
  outline.moveTo(w / 2 - half, h)
  outline.quadraticCurveTo(w / 2 - half * 1.05, h * 0.45, w / 2, 2)
  outline.quadraticCurveTo(w / 2 + half * 1.05, h * 0.45, w / 2 + half, h)
  outline.closePath()
  const fill = ctx.createLinearGradient(0, h, 0, 0)
  fill.addColorStop(0, shade(tone.leaf, -0.1))
  fill.addColorStop(0.6, tone.leaf)
  fill.addColorStop(1, tone.tip)
  ctx.fillStyle = fill
  ctx.fill(outline)
  ctx.save()
  ctx.clip(outline)
  // a strap leaf carries a paler stripe down its middle; a grass blade only a fine line
  ctx.strokeStyle = shade(tone.tip, kind === 'strap' ? 0.05 : 0.12)
  ctx.globalAlpha = kind === 'strap' ? 0.5 : 0.6
  ctx.lineWidth = kind === 'strap' ? half * 0.4 : 1.2
  ctx.beginPath()
  ctx.moveTo(w / 2, h)
  ctx.lineTo(w / 2, 6)
  ctx.stroke()
  ctx.globalAlpha = 0.25
  ctx.lineWidth = 1
  ctx.strokeStyle = shade(tone.leaf, -0.12)
  for (let k = 0; k < 4; k++) {
    const x = w / 2 + (rand() - 0.5) * half * 1.4
    ctx.beginPath()
    ctx.moveTo(x, h)
    ctx.lineTo(w / 2 + (x - w / 2) * 0.2, 10)
    ctx.stroke()
  }
  ctx.restore()
  fillClear(ctx, w, h, tone.leaf)
  return image
}

// a flower or seed head of one shape in one colour, drawn facing the viewer
export function paintFlower(shape: FlowerShape, colour: FlowerColour, seed: number): HTMLCanvasElement {
  const tall = shape === 'spike' || shape === 'plume'
  const w = tall ? 96 : 128
  const h = tall ? 192 : 128
  const [image, ctx] = canvas(w, h)
  const rand = random(seed)
  const tone = FLOWER_COLOURS[colour]
  const cx = w / 2
  const cy = h / 2
  ctx.lineCap = 'round'
  const petal = (x: number, y: number, angle: number, length: number, width: number, light = 0) => {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(angle)
    const fill = ctx.createLinearGradient(0, 0, 0, -length)
    fill.addColorStop(0, shade(tone.deep, light))
    fill.addColorStop(1, shade(tone.petal, light + 0.04))
    ctx.fillStyle = fill
    ctx.beginPath()
    ctx.ellipse(0, -length / 2, width / 2, length / 2, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }
  const dot = (x: number, y: number, r: number, hex: string, alpha = 1) => {
    ctx.globalAlpha = alpha
    ctx.fillStyle = hex
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.globalAlpha = 1
  }
  if (shape === 'daisy') {
    const n = 14
    for (let i = 0; i < n; i++) petal(cx, cy, (i / n) * Math.PI * 2 + rand() * 0.1, w * 0.42, w * 0.11, (rand() - 0.5) * 0.06)
    dot(cx, cy, w * 0.13, tone.centre)
    dot(cx - w * 0.03, cy - w * 0.03, w * 0.06, shade(tone.centre, 0.12), 0.7)
  } else if (shape === 'star') {
    const n = 6
    for (let i = 0; i < n; i++) petal(cx, cy, (i / n) * Math.PI * 2 + 0.2, w * 0.44, w * 0.2, (rand() - 0.5) * 0.06)
    dot(cx, cy, w * 0.08, tone.centre)
    for (let i = 0; i < 6; i++) dot(cx + Math.cos(i) * w * 0.1, cy + Math.sin(i) * w * 0.1, w * 0.025, shade(tone.centre, -0.1))
  } else if (shape === 'pea') {
    // the standard behind, the two wings and the keel in front, as a pea flower holds them
    petal(cx, cy + h * 0.08, Math.PI, h * 0.48, w * 0.62, 0.02)
    petal(cx - w * 0.14, cy + h * 0.12, Math.PI * 0.82, h * 0.3, w * 0.26, -0.06)
    petal(cx + w * 0.14, cy + h * 0.12, Math.PI * 1.18, h * 0.3, w * 0.26, -0.06)
    petal(cx, cy + h * 0.16, Math.PI, h * 0.22, w * 0.2, -0.12)
    dot(cx, cy - h * 0.02, w * 0.05, tone.centre, 0.8)
  } else if (shape === 'bell') {
    // three bells hanging from a stem
    for (const [dx, dy, s] of [
      [-0.22, 0.02, 0.9],
      [0.2, -0.04, 1],
      [0, 0.14, 0.85],
    ]) {
      const x = cx + dx * w
      const y = cy + dy * h
      ctx.strokeStyle = shade(BARK_COLOURS.stem.bark, -0.05)
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(x, y - h * 0.3 * s)
      ctx.lineTo(x, y - h * 0.1 * s)
      ctx.stroke()
      const fill = ctx.createLinearGradient(x - w * 0.12 * s, 0, x + w * 0.12 * s, 0)
      fill.addColorStop(0, tone.deep)
      fill.addColorStop(0.45, tone.petal)
      fill.addColorStop(1, shade(tone.deep, -0.05))
      ctx.fillStyle = fill
      ctx.beginPath()
      ctx.moveTo(x - w * 0.09 * s, y - h * 0.12 * s)
      ctx.quadraticCurveTo(x - w * 0.16 * s, y + h * 0.1 * s, x - w * 0.14 * s, y + h * 0.18 * s)
      ctx.lineTo(x + w * 0.14 * s, y + h * 0.18 * s)
      ctx.quadraticCurveTo(x + w * 0.16 * s, y + h * 0.1 * s, x + w * 0.09 * s, y - h * 0.12 * s)
      ctx.closePath()
      ctx.fill()
      dot(x, y + h * 0.18 * s, w * 0.05 * s, shade(tone.centre, 0.1), 0.9)
    }
  } else if (shape === 'ball') {
    // fluffy balls, the kind a wattle or an everlasting carries
    for (const [dx, dy, r] of [
      [-0.2, 0.1, 0.19],
      [0.18, -0.12, 0.22],
      [0.05, 0.22, 0.15],
      [-0.1, -0.26, 0.13],
    ]) {
      const x = cx + dx * w
      const y = cy + dy * h
      const radius = r * w
      dot(x, y, radius, tone.deep, 0.9)
      for (let k = 0; k < 90; k++) {
        const a = rand() * Math.PI * 2
        const d = Math.sqrt(rand()) * radius
        dot(x + Math.cos(a) * d, y + Math.sin(a) * d, radius * (0.08 + rand() * 0.1), rand() < 0.7 ? tone.petal : shade(tone.petal, 0.1), 0.9)
      }
    }
  } else if (shape === 'spike') {
    ctx.strokeStyle = shade(BARK_COLOURS.stem.bark, -0.05)
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(cx, h)
    ctx.lineTo(cx, h * 0.08)
    ctx.stroke()
    for (let k = 0; k < 70; k++) {
      const t = rand()
      const y = h * (0.1 + 0.72 * t)
      const x = cx + (rand() - 0.5) * w * 0.55 * (0.5 + 0.5 * t)
      dot(x, y, w * (0.05 + 0.05 * rand()), rand() < 0.6 ? tone.petal : tone.deep, 0.95)
    }
  } else if (shape === 'plume') {
    // a grass seed head: fine strokes fanning up from the stem
    ctx.strokeStyle = shade(BARK_COLOURS.stem.bark, 0.05)
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.moveTo(cx, h)
    ctx.lineTo(cx, h * 0.3)
    ctx.stroke()
    for (let k = 0; k < 110; k++) {
      const t = rand()
      const y0 = h * (0.12 + 0.6 * t)
      const lean = (rand() - 0.5) * w * 0.7
      ctx.strokeStyle = rand() < 0.5 ? tone.petal : tone.deep
      ctx.globalAlpha = 0.5 + rand() * 0.4
      ctx.lineWidth = 1 + rand() * 1.4
      ctx.beginPath()
      ctx.moveTo(cx, y0 + h * 0.08)
      ctx.quadraticCurveTo(cx + lean * 0.6, y0 - h * 0.05, cx + lean, y0 - h * 0.12 - rand() * h * 0.08)
      ctx.stroke()
    }
    ctx.globalAlpha = 1
  }
  fillClear(ctx, w, h, tone.petal)
  return image
}

// bark painted as streaks and fissures along the grain, tiling along the branch
export function paintBark(set: { bark: string; light: string; dark: string }, seed: number): HTMLCanvasElement {
  const w = 256
  const h = 512
  const [image, ctx] = canvas(w, h)
  const rand = random(seed)
  ctx.fillStyle = set.bark
  ctx.fillRect(0, 0, w, h)
  ctx.lineCap = 'round'
  const streak = (colour: string, alpha: number, width: number, length: number) => {
    const x = rand() * w
    const y = rand() * h
    const drift = (rand() - 0.5) * 18
    ctx.strokeStyle = colour
    ctx.globalAlpha = alpha
    ctx.lineWidth = width
    for (const dy of [-h, 0, h]) {
      for (const dx of [-w, 0, w]) {
        ctx.beginPath()
        ctx.moveTo(x + dx, y + dy - length / 2)
        ctx.quadraticCurveTo(x + dx + drift, y + dy, x + dx, y + dy + length / 2)
        ctx.stroke()
      }
    }
  }
  for (let i = 0; i < 90; i++) streak(rand() < 0.5 ? set.light : set.dark, 0.12 + rand() * 0.18, 2 + rand() * 9, 80 + rand() * 320)
  for (let i = 0; i < 28; i++) streak(set.dark, 0.35 + rand() * 0.3, 0.8 + rand() * 1.4, 60 + rand() * 260)
  for (let i = 0; i < 18; i++) streak(set.light, 0.25 + rand() * 0.2, 0.8 + rand() * 1.2, 40 + rand() * 160)
  ctx.globalAlpha = 0.09
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = rand() < 0.5 ? set.light : set.dark
    ctx.fillRect(rand() * w, rand() * h, 1 + rand() * 2, 1 + rand() * 2)
  }
  ctx.globalAlpha = 1
  return image
}
