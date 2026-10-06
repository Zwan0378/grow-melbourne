import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Mesh,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  Vector3,
} from 'three'

import type { WebGLProgramParametersWithUniforms } from 'three'

import type { Seasons } from '@/library/garden/season'
import type { PlantForm } from '@/library/planted'

// a young plant built from scratch for the My plants page: a woody frame with painted leaf clusters along it
export interface PlantModel {
  wood: Mesh
  leaves: Mesh
  dispose: () => void
}

// height and spread in metres at each stage: just planted, settling in, first year, established
export const PLANT_SIZE: Record<PlantForm, readonly (readonly [number, number])[]> = {
  tree: [[0.5, 0.3], [0.75, 0.42], [1.0, 0.55], [1.3, 0.7]],
  shrub: [[0.3, 0.32], [0.42, 0.46], [0.55, 0.62], [0.7, 0.8]],
  ground: [[0.1, 0.3], [0.13, 0.5], [0.16, 0.75], [0.2, 1.0]],
  pot: [[0.35, 0.3], [0.45, 0.38], [0.55, 0.46], [0.65, 0.52]],
}

interface Look {
  // leaf length over width, how many leaves make a cluster, how wide they fan and how long they are, with the stem, as a share of the canvas
  aspect: number
  count: number
  fan: number
  length: number
  stem: number
  // the cluster's size as a share of the plant's height, or of its spread for a ground cover
  card: number
  leaf: string
  tip: string
  bark: string
  barkLight: string
  barkDark: string
}

const LOOK: Record<PlantForm, Look> = {
  tree: { aspect: 3.2, count: 5, fan: 0.85, length: 0.46, stem: 0.5, card: 0.17, leaf: '#5a8458', tip: '#a2c388', bark: '#8b8d7c', barkLight: '#b8b4a2', barkDark: '#6a5a4c' },
  shrub: { aspect: 2.0, count: 7, fan: 1.0, length: 0.4, stem: 0.5, card: 0.19, leaf: '#44733a', tip: '#7fa85a', bark: '#6b5944', barkLight: '#9a8468', barkDark: '#3e3224' },
  ground: { aspect: 1.3, count: 9, fan: 1.3, length: 0.36, stem: 0.4, card: 0.085, leaf: '#4e8a3c', tip: '#8dbd5e', bark: '#6a7446', barkLight: '#97a06a', barkDark: '#45492b' },
  pot: { aspect: 2.4, count: 7, fan: 0.95, length: 0.4, stem: 0.5, card: 0.2, leaf: '#2f6435', tip: '#6c9a56', bark: '#7a6650', barkLight: '#a8947a', barkDark: '#4a3a2c' },
}

const UP = new Vector3(0, 1, 0)
const GOLDEN = Math.PI * (3 - Math.sqrt(5))
const BARK_REPEAT = 0.25

function random(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function hashSeed(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}

interface Branch {
  points: Vector3[]
  radii: number[]
  length: number
  depth: number
}

interface Card {
  at: Vector3
  along: Vector3
  face: Vector3
  sway: number
}

type Rand = () => number

function perpendicular(dir: Vector3, rand: Rand): Vector3 {
  const any = Math.abs(dir.y) < 0.9 ? UP : new Vector3(1, 0, 0)
  const a = new Vector3().crossVectors(dir, any).normalize()
  const b = new Vector3().crossVectors(dir, a)
  const angle = rand() * Math.PI * 2
  return a.multiplyScalar(Math.cos(angle)).addScaledVector(b, Math.sin(angle))
}

// a branch wanders step by step, pulled a little towards a direction, thinning to its tip
function grow(from: Vector3, dir: Vector3, length: number, radius: number, steps: number, wander: number, pull: Vector3, taper: number, depth: number, rand: Rand, floor = -Infinity): Branch {
  const points = [from.clone()]
  const radii = [radius]
  const heading = dir.clone().normalize()
  for (let i = 1; i <= steps; i++) {
    heading.add(perpendicular(heading, rand).multiplyScalar(wander * (0.5 + rand()))).add(pull).normalize()
    const next = points[i - 1].clone().addScaledVector(heading, length / steps)
    if (next.y < floor) next.y = floor
    points.push(next)
    radii.push(radius * (1 - (1 - taper) * (i / steps)))
  }
  return { points, radii, length, depth }
}

function alongBranch(branch: Branch, t: number, out: Vector3, tangent?: Vector3) {
  const n = branch.points.length - 1
  const s = Math.min(n - 1e-6, Math.max(0, t * n))
  const i = Math.floor(s)
  out.lerpVectors(branch.points[i], branch.points[i + 1], s - i)
  tangent?.subVectors(branch.points[i + 1], branch.points[i]).normalize()
}

function radiusAt(branch: Branch, t: number) {
  const n = branch.radii.length - 1
  const s = t * n
  const i = Math.min(n - 1, Math.floor(s))
  return branch.radii[i] + (branch.radii[i + 1] - branch.radii[i]) * (s - i)
}

// a side shoot leaves its parent at t, turned away from it by an angle, at a share of its parent's length and thickness
function shoot(parent: Branch, t: number, angle: number, share: number, thin: number, steps: number, wander: number, pull: Vector3, taper: number, rand: Rand, floor?: number): Branch {
  const at = new Vector3()
  const tangent = new Vector3()
  alongBranch(parent, t, at, tangent)
  const side = perpendicular(tangent, rand)
  const dir = tangent.clone().multiplyScalar(Math.cos(angle)).addScaledVector(side, Math.sin(angle))
  return grow(at, dir, parent.length * share * (0.8 + 0.4 * rand()), Math.min(radiusAt(parent, t) * 0.75, parent.radii[0] * thin), steps, wander, pull, taper, parent.depth + 1, rand, floor)
}

// leaf clusters along a branch from t0 to its tip, one or two at each node, hanging, rising or lying as the form has them
function leavesAlong(branch: Branch, t0: number, spacing: number, hang: number, cards: Card[], rand: Rand, pairs = true) {
  const n = Math.max(1, Math.round(((1 - t0) * branch.length) / spacing))
  const at = new Vector3()
  const tangent = new Vector3()
  for (let k = 0; k < n; k++) {
    const t = t0 + ((k + 0.5) / n) * (1 - t0)
    alongBranch(branch, t, at, tangent)
    const side = perpendicular(tangent, rand)
    for (let j = 0; j < (pairs ? 2 : 1); j++) {
      const s = j === 0 ? 1 : -1
      const along = side.clone().multiplyScalar(s * 0.7).addScaledVector(tangent, 0.35).addScaledVector(UP, hang)
      along.add(perpendicular(along, rand).multiplyScalar(0.25)).normalize()
      const face = new Vector3().crossVectors(tangent, side).multiplyScalar(s)
      cards.push({ at: at.clone().addScaledVector(side, s * radiusAt(branch, t)), along, face, sway: t * (0.4 + 0.3 * branch.depth) })
    }
  }
}

// the woody frame of each form, with its leaf clusters: young trees, bushes, spreading ground covers and potted bushes
function frame(form: PlantForm, height: number, spread: number, rand: Rand): { branches: Branch[]; cards: Card[]; centre: Vector3; cardSize: number } {
  const branches: Branch[] = []
  const cards: Card[] = []
  const look = LOOK[form]
  const cardSize = look.card * (form === 'ground' ? spread : height)
  const spacing = cardSize * 0.4
  const origin = new Vector3()
  if (form === 'tree') {
    const trunk = grow(origin, UP, height * 0.97, height * 0.016, 10, 0.08, new Vector3(0, 0.5, 0), 0.2, 0, rand)
    branches.push(trunk)
    const count = 5 + Math.round(height * 4)
    for (let i = 0; i < count; i++) {
      const t = 0.3 + ((i + rand() * 0.6) / count) * 0.62
      const angle = (1.15 - (t - 0.3) * 0.6) * (0.85 + 0.3 * rand())
      const branch = shoot(trunk, t, angle, (spread / height) * 0.7 * (1 - (t - 0.3) * 0.75), 0.5, 5, 0.12, new Vector3(0, 0.05, 0), 0.3, rand)
      branches.push(branch)
      leavesAlong(branch, 0.25, spacing, -0.3, cards, rand)
      for (let j = 0; j < 3; j++) {
        const twig = shoot(branch, 0.35 + 0.45 * rand(), 0.75, 0.45, 0.5, 3, 0.18, new Vector3(0, 0.04, 0), 0.3, rand)
        branches.push(twig)
        leavesAlong(twig, 0.15, spacing, -0.3, cards, rand)
      }
    }
    leavesAlong(trunk, 0.4, spacing * 2.5, -0.25, cards, rand)
    leavesAlong(trunk, 0.88, spacing, -0.25, cards, rand)
    return { branches, cards, centre: new Vector3(0, height * 0.62, 0), cardSize }
  }
  if (form === 'ground') {
    const count = 8 + Math.round(spread * 8)
    for (let i = 0; i < count; i++) {
      const azimuth = i * GOLDEN + rand() * 0.5
      const dir = new Vector3(Math.cos(azimuth), 0.7, Math.sin(azimuth))
      const runner = grow(origin, dir, (spread / 2) * (0.85 + 0.25 * rand()), 0.003 + spread * 0.003, 7, 0.2, new Vector3(0, -0.45, 0), 0.3, 0, rand, 0.012)
      branches.push(runner)
      leavesAlong(runner, 0.08, spacing, 0.45, cards, rand)
      for (let j = 0; j < 2; j++) {
        const side = shoot(runner, 0.3 + 0.45 * rand(), 0.9, 0.4, 0.6, 4, 0.2, new Vector3(0, -0.3, 0), 0.3, rand, 0.01)
        branches.push(side)
        leavesAlong(side, 0.1, spacing, 0.45, cards, rand)
      }
    }
    for (let i = 0; i < 3; i++) {
      const tuft = grow(origin, new Vector3(rand() - 0.5, 1, rand() - 0.5), height * 0.9, 0.003, 3, 0.15, new Vector3(0, 0.3, 0), 0.4, 1, rand)
      branches.push(tuft)
      leavesAlong(tuft, 0.2, spacing, 0.5, cards, rand)
    }
    return { branches, cards, centre: new Vector3(0, -spread * 0.4, 0), cardSize }
  }
  // a bush: stems from the base that arch outwards; in a pot, from the top of a short trunk
  const potted = form === 'pot'
  const base = potted ? grow(origin, UP, height * 0.2, 0.006 + height * 0.014, 2, 0.05, new Vector3(0, 0.3, 0), 0.8, 0, rand) : null
  if (base) branches.push(base)
  const start = base ? base.points[base.points.length - 1] : origin
  const count = potted ? 5 + Math.round(rand() * 2) : 5 + Math.round(spread * 4)
  const reach = Math.hypot(spread / 2, height - (base ? height * 0.2 : 0)) * 0.95
  for (let i = 0; i < count; i++) {
    const azimuth = i * GOLDEN + rand() * 0.6
    const lean = potted ? 0.45 + 0.3 * rand() : 0.5 + 0.45 * rand()
    const dir = new Vector3(Math.cos(azimuth) * Math.sin(lean), Math.cos(lean), Math.sin(azimuth) * Math.sin(lean))
    const from = base ? start : new Vector3((rand() - 0.5) * 0.03, 0, (rand() - 0.5) * 0.03)
    const stem = grow(from, dir, reach * (0.8 + 0.25 * rand()), base ? base.radii[1] * 0.6 : 0.004 + height * 0.012, 6, 0.15, new Vector3(0, 0.3, 0), 0.2, base ? 1 : 0, rand)
    branches.push(stem)
    leavesAlong(stem, 0.25, spacing, 0.4, cards, rand)
    for (let j = 0; j < 3; j++) {
      const side = shoot(stem, 0.35 + 0.4 * rand(), 0.75, 0.5, 0.5, 4, 0.2, new Vector3(0, 0.25, 0), 0.3, rand)
      branches.push(side)
      leavesAlong(side, 0.15, spacing, 0.4, cards, rand)
    }
  }
  return { branches, cards, centre: new Vector3(0, height * 0.5, 0), cardSize }
}

// rings of bark around every branch, joined into one mesh; the branches start inside their parents, which hides the joins
function woodGeometry(branches: Branch[]): BufferGeometry {
  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  const index: number[] = []
  const tangent = new Vector3()
  const normal = new Vector3()
  const binormal = new Vector3()
  const spoke = new Vector3()
  for (const branch of branches) {
    const sides = branch.depth === 0 ? 8 : 6
    const first = positions.length / 3
    let run = 0
    const n = branch.points.length
    for (let i = 0; i < n; i++) {
      const p = branch.points[i]
      tangent.subVectors(branch.points[Math.min(n - 1, i + 1)], branch.points[Math.max(0, i - 1)]).normalize()
      if (i === 0) normal.copy(Math.abs(tangent.y) < 0.9 ? UP : new Vector3(1, 0, 0)).cross(tangent).normalize()
      else normal.addScaledVector(tangent, -normal.dot(tangent)).normalize()
      binormal.crossVectors(tangent, normal)
      if (i > 0) run += p.distanceTo(branch.points[i - 1])
      const r = i === n - 1 ? Math.max(0.0006, branch.radii[i] * 0.5) : branch.radii[i]
      for (let k = 0; k <= sides; k++) {
        const a = (k / sides) * Math.PI * 2
        spoke.copy(normal).multiplyScalar(Math.cos(a)).addScaledVector(binormal, Math.sin(a))
        positions.push(p.x + spoke.x * r, p.y + spoke.y * r, p.z + spoke.z * r)
        normals.push(spoke.x, spoke.y, spoke.z)
        uvs.push(k / sides, run / BARK_REPEAT)
      }
    }
    for (let i = 0; i < n - 1; i++) {
      for (let k = 0; k < sides; k++) {
        const a = first + i * (sides + 1) + k
        const b = a + sides + 1
        index.push(a, b, a + 1, a + 1, b, b + 1)
      }
    }
    // the tip closes on a point
    const tip = branch.points[n - 1]
    const last = positions.length / 3
    positions.push(tip.x + tangent.x * 0.004, tip.y + tangent.y * 0.004, tip.z + tangent.z * 0.004)
    normals.push(tangent.x, tangent.y, tangent.z)
    uvs.push(0.5, run / BARK_REPEAT)
    for (let k = 0; k < sides; k++) index.push(first + (n - 1) * (sides + 1) + k, last, first + (n - 1) * (sides + 1) + k + 1)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3))
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2))
  geometry.setIndex(index)
  return geometry
}

// each cluster is a card bent a little along its length; its normal points out of the whole crown, so the leaves shade as one soft volume
function leafGeometry(cards: Card[], size: number, centre: Vector3, lying: boolean, rand: Rand): BufferGeometry {
  const count = cards.length
  const positions = new Float32Array(count * 6 * 3)
  const normals = new Float32Array(count * 6 * 3)
  const uvs = new Float32Array(count * 6 * 2)
  const uv1 = new Float32Array(count * 6 * 2)
  const colours = new Float32Array(count * 6 * 4)
  const index = new Uint32Array(count * 12)
  let reach = 0
  for (const card of cards) reach = Math.max(reach, card.at.distanceTo(centre))
  const across = new Vector3()
  const out = new Vector3()
  const shade = new Vector3()
  const point = new Vector3()
  cards.forEach((card, c) => {
    const w = size * (0.8 + 0.4 * rand())
    const h = w * 1.25
    out.copy(card.face).addScaledVector(card.along, -card.face.dot(card.along)).normalize()
    across.crossVectors(card.along, out)
    shade.subVectors(card.at, centre).normalize()
    if (lying) shade.multiplyScalar(0.5).add(UP).normalize()
    else shade.addScaledVector(UP, 0.6).normalize()
    // leaves deep in the crown sit in its shade; each cluster leans a little its own way in colour
    const depth = 0.76 + 0.24 * Math.min(1, card.at.distanceTo(centre) / reach)
    const warm = 0.9 + 0.2 * rand()
    const r = depth * warm
    const g = depth * (0.96 + 0.08 * rand())
    const b = depth * (2 - warm) * (0.9 + 0.2 * rand())
    const tag = rand()
    const speed = 0.7 + 0.6 * rand()
    const bend = [0, 0.05, 0.02]
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 2; col++) {
        const v = c * 6 + row * 2 + col
        point.copy(card.at).addScaledVector(card.along, (row / 2) * h).addScaledVector(across, (col - 0.5) * w).addScaledVector(out, bend[row] * h)
        positions.set([point.x, point.y, point.z], v * 3)
        normals.set([shade.x, shade.y, shade.z], v * 3)
        uvs.set([col, row / 2], v * 2)
        uv1.set([card.sway * (0.5 + 0.5 * (row / 2)), speed], v * 2)
        colours.set([r, g, b, tag], v * 4)
      }
    }
    const o = c * 6
    index.set([o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4, o + 3, o + 5, o + 4], c * 12)
  })
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new BufferAttribute(normals, 3))
  geometry.setAttribute('uv', new BufferAttribute(uvs, 2))
  geometry.setAttribute('uv1', new BufferAttribute(uv1, 2))
  geometry.setAttribute('color', new BufferAttribute(colours, 4))
  geometry.setIndex(new BufferAttribute(index, 1))
  return geometry
}

function shade(hex: string, light: number, hue = 0): string {
  const c = new Color(hex)
  c.offsetHSL(hue, 0, light)
  return `#${c.getHexString()}`
}

// a cluster of leaves painted on a canvas: each leaf a gradient with mottled colour, a pale midrib and veins, and a soft shadow where leaves overlap
function paintLeaves(look: Look, seed: number): HTMLCanvasElement {
  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const rand = random(seed)
  const baseX = size / 2
  const baseY = size * 0.98
  const stemLength = size * look.stem
  ctx.lineCap = 'round'
  ctx.strokeStyle = shade(look.bark, -0.08)
  ctx.lineWidth = size * 0.012
  ctx.beginPath()
  ctx.moveTo(baseX, baseY)
  ctx.lineTo(baseX, baseY - stemLength)
  ctx.stroke()
  const leaf = (x: number, y: number, angle: number, length: number, light: number, hue: number) => {
    const width = length / look.aspect
    const curl = (rand() - 0.5) * width * 0.6
    const outline = new Path2D()
    outline.moveTo(0, 0)
    outline.quadraticCurveTo(-width * 1.1 + curl, -length * 0.42, 0, -length)
    outline.quadraticCurveTo(width * 1.1 + curl, -length * 0.42, 0, 0)
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(angle)
    ctx.shadowColor = 'rgba(8, 24, 8, 0.5)'
    ctx.shadowBlur = size * 0.014
    ctx.shadowOffsetX = size * 0.004
    ctx.shadowOffsetY = size * 0.007
    const fill = ctx.createLinearGradient(0, 0, 0, -length)
    fill.addColorStop(0, shade(look.leaf, -0.07 + light, hue))
    fill.addColorStop(0.5, shade(look.leaf, light, hue))
    fill.addColorStop(1, shade(look.tip, light, hue))
    ctx.fillStyle = fill
    ctx.fill(outline)
    ctx.shadowColor = 'transparent'
    ctx.clip(outline)
    // mottled patches of lighter and darker green, as a real leaf has
    for (let k = 0; k < 7; k++) {
      const px = (rand() - 0.5) * width * 1.6
      const py = -length * (0.1 + 0.8 * rand())
      const r = width * (0.3 + 0.5 * rand())
      const patch = ctx.createRadialGradient(px, py, 0, px, py, r)
      const tone = rand() < 0.5 ? shade(look.tip, 0.04 + light, hue) : shade(look.leaf, -0.1 + light, hue)
      patch.addColorStop(0, tone)
      patch.addColorStop(1, 'rgba(0, 0, 0, 0)')
      ctx.globalAlpha = 0.45
      ctx.fillStyle = patch
      ctx.fillRect(px - r, py - r, r * 2, r * 2)
    }
    // the midrib and side veins, in a paler green
    ctx.strokeStyle = shade(look.tip, 0.12 + light, hue)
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
    // a soft sheen down one side, where the leaf catches the light
    ctx.globalAlpha = 0.2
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
    ctx.strokeStyle = shade(look.leaf, -0.16, hue)
    ctx.lineWidth = 1.3
    ctx.stroke(outline)
    ctx.restore()
  }
  const n = look.count
  for (let i = 0; i < n; i++) {
    // leaves grow in pairs up the stem, the lowest first so the top ones lie over them
    const along = (i / (n - 1)) * 0.9
    const side = i % 2 === 0 ? -1 : 1
    const angle = side * look.fan * (1 - along * 0.5) * (0.85 + 0.3 * rand())
    const length = size * look.length * (1 - along * 0.25) * (0.9 + 0.2 * rand())
    leaf(baseX, baseY - along * stemLength, angle, length, (rand() - 0.5) * 0.08, (rand() - 0.5) * 0.04)
  }
  leaf(baseX, baseY - stemLength, (rand() - 0.5) * 0.3, size * look.length * 0.8, 0.03, 0)
  // the clear pixels take the leaf colour, so no dark fringe shows when the card is filtered
  const image = ctx.getImageData(0, 0, size, size)
  const d = image.data
  const leafColour = new Color(look.leaf)
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 8) {
      d[i] = leafColour.r * 255
      d[i + 1] = leafColour.g * 255
      d[i + 2] = leafColour.b * 255
    }
  }
  ctx.putImageData(image, 0, 0)
  return canvas
}

// bark painted as streaks and fissures along the grain, tiling along the branch
function paintBark(look: Look, seed: number): HTMLCanvasElement {
  const w = 256
  const h = 512
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  const rand = random(seed)
  ctx.fillStyle = look.bark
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
  for (let i = 0; i < 90; i++) streak(rand() < 0.5 ? look.barkLight : look.barkDark, 0.12 + rand() * 0.18, 2 + rand() * 9, 80 + rand() * 320)
  for (let i = 0; i < 28; i++) streak(look.barkDark, 0.35 + rand() * 0.3, 0.8 + rand() * 1.4, 60 + rand() * 260)
  for (let i = 0; i < 18; i++) streak(look.barkLight, 0.25 + rand() * 0.2, 0.8 + rand() * 1.2, 40 + rand() * 160)
  ctx.globalAlpha = 0.09
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = rand() < 0.5 ? look.barkLight : look.barkDark
    ctx.fillRect(rand() * w, rand() * h, 1 + rand() * 2, 1 + rand() * 2)
  }
  ctx.globalAlpha = 1
  return canvas
}

function texture(canvas: HTMLCanvasElement, anisotropy: number): CanvasTexture {
  const made = new CanvasTexture(canvas)
  made.colorSpace = SRGBColorSpace
  made.wrapS = RepeatWrapping
  made.wrapT = RepeatWrapping
  made.anisotropy = anisotropy
  return made
}

// the sun shining through a leaf from behind lights it from within
const THROUGH = /* glsl */ `
  #if NUM_DIR_LIGHTS > 0
    float through = pow(max(0.0, dot(-normalize(vViewPosition), directionalLights[0].direction)), 3.0);
    outgoingLight += diffuseColor.rgb * directionalLights[0].color * through * 0.12;
  #endif
`

// a little of the pigment stays readable in shade, as in the garden's painted leaves
function lift(material: MeshStandardMaterial, amount: number, key: string, through = false) {
  const before = material.onBeforeCompile
  const was = material.customProgramCacheKey()
  material.customProgramCacheKey = () => `${was}:${key}`
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer) => {
    before.call(material, shader, renderer)
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `outgoingLight += diffuseColor.rgb * ${amount.toFixed(2)};\n${through ? THROUGH : ''}\n#include <opaque_fragment>`,
    )
  }
}

// the plant at a stage of its growth, with its leaves dressed for the seasons; the seed keeps each plant its own shape from one visit to the next
export function buildPlant(form: PlantForm, stage: number, seed: number, anisotropy: number, seasons: Seasons): PlantModel {
  const [height, spread] = PLANT_SIZE[form][Math.min(3, Math.max(0, stage))]
  const look = LOOK[form]
  const rand = random(seed + stage * 7919)
  const built = frame(form, height, spread, rand)
  const bark = new MeshStandardMaterial({ map: texture(paintBark(look, 11), anisotropy), roughness: 0.92, name: 'bark_mine' })
  const leaf = new MeshStandardMaterial({
    map: texture(paintLeaves(look, 23), anisotropy),
    alphaTest: 0.5,
    side: DoubleSide,
    roughness: 0.85,
    vertexColors: true,
    name: 'leaf_mine',
  })
  const wood = new Mesh(woodGeometry(built.branches), bark)
  const leaves = new Mesh(leafGeometry(built.cards, built.cardSize, built.centre, form === 'ground', rand), leaf)
  wood.name = 'Trunk'
  leaves.name = 'Leaves'
  for (const mesh of [wood, leaves]) {
    mesh.castShadow = true
    mesh.receiveShadow = true
  }
  seasons.foliage(leaves, 0.45, false)
  lift(leaf, 0.22, 'leaf-lift', true)
  lift(bark, 0.12, 'bark-lift')
  return {
    wood,
    leaves,
    dispose() {
      for (const mesh of [wood, leaves]) {
        mesh.geometry.dispose()
        const material = mesh.material as MeshStandardMaterial
        material.map?.dispose()
        material.dispose()
        mesh.customDepthMaterial?.dispose()
      }
    },
  }
}
