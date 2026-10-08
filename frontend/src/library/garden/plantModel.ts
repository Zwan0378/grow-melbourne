import { BufferAttribute, BufferGeometry, CanvasTexture, DoubleSide, Mesh, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, Vector3 } from 'three'
import type { WebGLProgramParametersWithUniforms } from 'three'

import { lookOf } from '@/data/plantLooks'
import type { Leaf, Look, Shape } from '@/data/plantLooks'
import { BARK_COLOURS, paintBark, paintBlade, paintFlower, paintLeaves, random } from '@/library/garden/plantPaint'
import type { Seasons } from '@/library/garden/season'
import type { PlantForm } from '@/library/planted'

// a plant built from scratch for the My plants page, in the shape, leaf and flower of its species
export interface PlantModel {
  wood: Mesh
  leaves: Mesh
  flowers: Mesh | null
  dispose: () => void
}

// how much of its grown size a plant has at each stage: just planted, settling in, first year, established
const STAGE_SHARE = [0.2, 0.38, 0.62, 0.9]
// a plant in a pot stays small
const POT_HEIGHT = 0.9
const POT_SPREAD = 0.7

const UP = new Vector3(0, 1, 0)
const GOLDEN = Math.PI * (3 - Math.sqrt(5))
const BARK_REPEAT = 0.25

export function hashSeed(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}

type Rand = () => number

interface Branch {
  points: Vector3[]
  radii: number[]
  length: number
  depth: number
}

// a leaf cluster card: where it sits, which way it points and faces, and how far it sways
interface Card {
  at: Vector3
  along: Vector3
  face: Vector3
  sway: number
}

// a blade of grass or a strap leaf: a ribbon along a curve
interface Strip {
  points: Vector3[]
  width: number
  sway: number
}

interface Flower {
  at: Vector3
  along: Vector3
  face: Vector3
}

interface Built {
  branches: Branch[]
  cards: Card[]
  strips: Strip[]
  flowers: Flower[]
  centre: Vector3
  cardSize: number
  lying: boolean
}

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
function leavesAlong(branch: Branch, t0: number, spacing: number, hang: number, cards: Card[], rand: Rand) {
  const n = Math.max(1, Math.round(((1 - t0) * branch.length) / spacing))
  const at = new Vector3()
  const tangent = new Vector3()
  for (let k = 0; k < n; k++) {
    const t = t0 + ((k + 0.5) / n) * (1 - t0)
    alongBranch(branch, t, at, tangent)
    const side = perpendicular(tangent, rand)
    for (const s of [1, -1]) {
      const along = side.clone().multiplyScalar(s * 0.7).addScaledVector(tangent, 0.35).addScaledVector(UP, hang)
      along.add(perpendicular(along, rand).multiplyScalar(0.25)).normalize()
      const face = new Vector3().crossVectors(tangent, side).multiplyScalar(s)
      cards.push({ at: at.clone().addScaledVector(side, s * radiusAt(branch, t)), along, face, sway: t * (0.4 + 0.3 * branch.depth) })
    }
  }
}

// flowers sit at the tips of some of the outermost leaf clusters, facing out of the plant
function flowersOnCards(cards: Card[], cardSize: number, centre: Vector3, share: number, rand: Rand, flowers: Flower[]) {
  let reach = 0
  for (const card of cards) reach = Math.max(reach, card.at.distanceTo(centre))
  for (const card of cards) {
    const outer = card.at.distanceTo(centre) / reach
    if (rand() < share * outer * outer) {
      const face = card.at.clone().sub(centre).normalize().addScaledVector(UP, 0.5).normalize()
      flowers.push({ at: card.at.clone().addScaledVector(card.along, cardSize * 1.1).addScaledVector(face, 0.02), along: UP.clone().addScaledVector(face, 0.3).normalize(), face })
    }
  }
}

// the stems of a bush arch out from the base, in a pot from the top of a short trunk
function bush(height: number, spread: number, cardSize: number, potted: boolean, rand: Rand, built: Built) {
  const spacing = cardSize * 0.4
  const origin = new Vector3()
  const base = potted ? grow(origin, UP, height * 0.2, 0.006 + height * 0.012, 2, 0.05, new Vector3(0, 0.3, 0), 0.8, 0, rand) : null
  if (base) built.branches.push(base)
  const start = base ? base.points[base.points.length - 1] : origin
  const count = potted ? 5 + Math.round(rand() * 2) : 5 + Math.round(spread * 3)
  const reach = Math.hypot(spread / 2, height - (base ? height * 0.2 : 0)) * 0.95
  for (let i = 0; i < count; i++) {
    const azimuth = i * GOLDEN + rand() * 0.6
    const lean = potted ? 0.45 + 0.3 * rand() : 0.5 + 0.45 * rand()
    const dir = new Vector3(Math.cos(azimuth) * Math.sin(lean), Math.cos(lean), Math.sin(azimuth) * Math.sin(lean))
    const from = base ? start : new Vector3((rand() - 0.5) * 0.03, 0, (rand() - 0.5) * 0.03)
    const stem = grow(from, dir, reach * (0.8 + 0.25 * rand()), base ? base.radii[1] * 0.6 : 0.004 + height * 0.01, 6, 0.15, new Vector3(0, 0.3, 0), 0.2, base ? 1 : 0, rand)
    built.branches.push(stem)
    leavesAlong(stem, 0.25, spacing, 0.4, built.cards, rand)
    for (let j = 0; j < 3; j++) {
      const side = shoot(stem, 0.35 + 0.4 * rand(), 0.75, 0.5, 0.5, 4, 0.2, new Vector3(0, 0.25, 0), 0.3, rand)
      built.branches.push(side)
      leavesAlong(side, 0.15, spacing, 0.4, built.cards, rand)
    }
  }
  built.centre.set(0, height * 0.5, 0)
}

// a large shrub or small tree: two or three trunks, each with a crown of branches and twigs
function tallShrub(height: number, spread: number, cardSize: number, rand: Rand, built: Built) {
  const spacing = cardSize * 0.4
  const trunks = height > 1.5 ? 2 + Math.round(rand()) : 1
  for (let k = 0; k < trunks; k++) {
    const lean = trunks === 1 ? 0 : 0.12 + 0.1 * rand()
    const azimuth = k * GOLDEN * 2 + rand()
    const dir = new Vector3(Math.cos(azimuth) * Math.sin(lean), Math.cos(lean), Math.sin(azimuth) * Math.sin(lean))
    const trunk = grow(new Vector3((rand() - 0.5) * 0.04, 0, (rand() - 0.5) * 0.04), dir, height * 0.97, 0.008 + height * 0.012, 10, 0.08, new Vector3(0, 0.4, 0), 0.2, 0, rand)
    built.branches.push(trunk)
    const count = 5 + Math.round(height * 3)
    for (let i = 0; i < count; i++) {
      const t = 0.3 + ((i + rand() * 0.6) / count) * 0.62
      const angle = (1.15 - (t - 0.3) * 0.6) * (0.85 + 0.3 * rand())
      const branch = shoot(trunk, t, angle, (spread / height) * (0.7 / trunks + 0.2) * (1 - (t - 0.3) * 0.75), 0.5, 5, 0.12, new Vector3(0, 0.05, 0), 0.3, rand)
      built.branches.push(branch)
      leavesAlong(branch, 0.25, spacing, -0.3, built.cards, rand)
      for (let j = 0; j < 3; j++) {
        const twig = shoot(branch, 0.35 + 0.45 * rand(), 0.75, 0.45, 0.5, 3, 0.18, new Vector3(0, 0.04, 0), 0.3, rand)
        built.branches.push(twig)
        leavesAlong(twig, 0.15, spacing, -0.3, built.cards, rand)
      }
    }
    leavesAlong(trunk, 0.88, spacing, -0.25, built.cards, rand)
  }
  built.centre.set(0, height * 0.62, 0)
}

// a soft mound of leaves on a few short stems, the flowers over its top
function clump(height: number, spread: number, rand: Rand, built: Built) {
  const r = spread / 2
  for (let i = 0; i < 5 + Math.round(spread * 6); i++) {
    const azimuth = i * GOLDEN + rand() * 0.5
    const lean = 0.3 + 0.6 * rand()
    const dir = new Vector3(Math.cos(azimuth) * Math.sin(lean), Math.cos(lean), Math.sin(azimuth) * Math.sin(lean))
    built.branches.push(grow(new Vector3(), dir, Math.hypot(r, height) * 0.8, 0.003 + height * 0.006, 4, 0.2, new Vector3(0, 0.1, 0), 0.4, 0, rand))
  }
  const count = Math.min(700, Math.round(60 + 900 * spread * height))
  for (let i = 0; i < count; i++) {
    const a = rand() * Math.PI * 2
    const d = Math.sqrt(rand()) * r
    const crown = height * Math.sqrt(Math.max(0, 1 - (d / r) ** 2))
    const at = new Vector3(Math.cos(a) * d, crown * (0.35 + 0.65 * rand()), Math.sin(a) * d)
    const out = at.clone().setY(at.y - height * 0.2).normalize()
    const along = UP.clone().addScaledVector(out, 0.7).add(perpendicular(UP, rand).multiplyScalar(0.3)).normalize()
    built.cards.push({ at, along, face: out, sway: 0.3 + 0.5 * (at.y / height) })
  }
  built.centre.set(0, height * 0.3, 0)
}

// runners creep out from the middle and hug the ground, with a small tuft at the centre
function mat(height: number, spread: number, cardSize: number, rand: Rand, built: Built) {
  const spacing = cardSize * 0.4
  const count = 8 + Math.round(spread * 8)
  const origin = new Vector3()
  for (let i = 0; i < count; i++) {
    const azimuth = i * GOLDEN + rand() * 0.5
    const dir = new Vector3(Math.cos(azimuth), 0.7, Math.sin(azimuth))
    const runner = grow(origin, dir, (spread / 2) * (0.85 + 0.25 * rand()), 0.003 + spread * 0.003, 7, 0.2, new Vector3(0, -0.45, 0), 0.3, 0, rand, 0.012)
    built.branches.push(runner)
    leavesAlong(runner, 0.08, spacing, 0.45, built.cards, rand)
    for (let j = 0; j < 2; j++) {
      const side = shoot(runner, 0.3 + 0.45 * rand(), 0.9, 0.4, 0.6, 4, 0.2, new Vector3(0, -0.3, 0), 0.3, rand, 0.01)
      built.branches.push(side)
      leavesAlong(side, 0.1, spacing, 0.45, built.cards, rand)
    }
  }
  for (let i = 0; i < 3; i++) {
    const tuft = grow(origin, new Vector3(rand() - 0.5, 1, rand() - 0.5), height * 0.9, 0.003, 3, 0.15, new Vector3(0, 0.3, 0), 0.4, 1, rand)
    built.branches.push(tuft)
    leavesAlong(tuft, 0.2, spacing, 0.5, built.cards, rand)
  }
  built.centre.set(0, -spread * 0.4, 0)
  built.lying = true
}

// a climber twines up a stake that stands clear above it, its side shoots hanging off the vine
function climber(height: number, spread: number, cardSize: number, rand: Rand, built: Built) {
  const spacing = cardSize * 0.4
  const stakeHeight = Math.min(1.5, Math.max(0.6, height * 1.25))
  built.branches.push(grow(new Vector3(0.012, 0, 0), UP, stakeHeight, 0.014, 2, 0, new Vector3(), 1, 0, rand))
  for (let k = 0; k < 2; k++) {
    const points: Vector3[] = []
    const turns = height * 3.5
    const steps = Math.max(6, Math.round(turns * 8))
    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      const a = k * Math.PI + t * turns * Math.PI * 2
      points.push(new Vector3(Math.cos(a) * 0.028, t * Math.min(height, stakeHeight), Math.sin(a) * 0.028))
    }
    const vine: Branch = { points, radii: points.map((_, i) => 0.005 * (1 - 0.6 * (i / steps))), length: Math.hypot(height, turns * 0.18), depth: 0 }
    built.branches.push(vine)
    leavesAlong(vine, 0.1, spacing * 2.5, 0.1, built.cards, rand)
    for (let j = 0; j < 2 + Math.round(spread * 2); j++) {
      const side = shoot(vine, 0.3 + 0.65 * rand(), 1.1, (spread / 2) * 0.5, 0.6, 5, 0.25, new Vector3(0, -0.35, 0), 0.3, rand, 0.02)
      built.branches.push(side)
      leavesAlong(side, 0.1, spacing, 0.1, built.cards, rand)
    }
  }
  built.centre.set(0, height * 0.5, 0)
}

// blades fan out and arch over from a crown at the base; the flowers stand above them on thin stems
function tussock(height: number, spread: number, kind: 'grass' | 'strap', flower: Look['flower'], stage: number, rand: Rand, built: Built) {
  const r = spread / 2
  const count = kind === 'grass' ? Math.min(1600, Math.round(240 + 4500 * r * r)) : Math.min(900, Math.round(140 + 2800 * r * r))
  const width = kind === 'grass' ? (0.007 + 0.006 * rand()) * Math.sqrt(height / 0.5) : 0.035 + 0.025 * Math.sqrt(height)
  for (let i = 0; i < count; i++) {
    const azimuth = rand() * Math.PI * 2
    const base = new Vector3(Math.cos(azimuth) * rand() * r * 0.15, 0, Math.sin(azimuth) * rand() * r * 0.15)
    const tilt = kind === 'grass' ? 0.15 + 0.75 * rand() : 0.3 + 0.75 * rand()
    const heading = new Vector3(Math.cos(azimuth) * Math.sin(tilt), Math.cos(tilt), Math.sin(azimuth) * Math.sin(tilt))
    const length = height * (1.1 + 0.4 * rand()) * (0.6 + 0.4 * rand())
    const droop = kind === 'grass' ? 0.5 + 0.5 * rand() : 0.65 + 0.4 * rand()
    const points = [base.clone()]
    const step = length / 6
    for (let k = 1; k <= 6; k++) {
      heading.y -= droop * 0.22 * (k / 6)
      heading.normalize()
      points.push(points[k - 1].clone().addScaledVector(heading, step))
    }
    built.strips.push({ points, width: width * (0.8 + 0.4 * rand()), sway: 0.6 + 0.4 * rand() })
  }
  if (flower) {
    const stems = Math.round((2 + stage * 3) * (0.6 + 0.8 * rand()))
    for (let i = 0; i < stems; i++) {
      const azimuth = rand() * Math.PI * 2
      const lean = 0.05 + 0.2 * rand()
      const dir = new Vector3(Math.cos(azimuth) * Math.sin(lean), Math.cos(lean), Math.sin(azimuth) * Math.sin(lean))
      const stem = grow(new Vector3(), dir, height * (1.05 + 0.3 * rand()), 0.0025, 4, 0.06, new Vector3(0, 0.1, 0), 0.6, 1, rand)
      built.branches.push(stem)
      const top = stem.points[stem.points.length - 1]
      const tangent = top.clone().sub(stem.points[stem.points.length - 2]).normalize()
      const face = perpendicular(tangent, rand)
      if (flower[0] === 'star') {
        const at = new Vector3()
        for (let k = 0; k < 3; k++) {
          alongBranch(stem, 0.72 + k * 0.12, at)
          built.flowers.push({ at: at.clone(), along: tangent.clone(), face: perpendicular(tangent, rand) })
        }
      } else built.flowers.push({ at: top.clone(), along: tangent, face })
    }
  }
  built.centre.set(0, 0, 0)
}

// the size of a leaf cluster card for a plant of this size, kept to the size real leaves have
const LEAF_SCALE: Record<Leaf, number> = { needle: 0.8, round: 0.8, lance: 1.1, cut: 0.9, succulent: 1, grass: 1, strap: 1 }

function frame(look: Look, form: PlantForm, stage: number, rand: Rand): Built {
  const share = STAGE_SHARE[Math.min(3, Math.max(0, stage))]
  let height = Math.max(0.1, look.height * share)
  let spread = Math.max(0.12, look.spread * share)
  if (form === 'pot') {
    height = Math.min(height, POT_HEIGHT)
    spread = Math.min(spread, POT_SPREAD)
  }
  const cardSize = Math.min(0.16, Math.max(0.06, 0.12 * Math.max(height, spread * 0.6))) * LEAF_SCALE[look.leaf]
  const built: Built = { branches: [], cards: [], strips: [], flowers: [], centre: new Vector3(), cardSize, lying: false }
  const shape: Shape = form === 'pot' && (look.shape === 'tall' || look.shape === 'climber') ? 'shrub' : look.shape
  if (shape === 'tussock' || shape === 'strap') tussock(height, spread, shape === 'tussock' ? 'grass' : 'strap', look.flower, stage, rand, built)
  else if (shape === 'clump') clump(height, spread, rand, built)
  else if (shape === 'mat') mat(height, spread, cardSize, rand, built)
  else if (shape === 'climber') climber(height, spread, cardSize, rand, built)
  else if (shape === 'tall') tallShrub(height, spread, cardSize, rand, built)
  else bush(height, spread, cardSize, form === 'pot', rand, built)
  if (look.flower && shape !== 'tussock' && shape !== 'strap') flowersOnCards(built.cards, cardSize, built.centre, shape === 'clump' ? 0.3 : shape === 'climber' ? 0.4 : 0.26, rand, built.flowers)
  return built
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

// the shading normal of a leaf: out of the whole crown, so the leaves shade as one soft volume
function crownNormal(at: Vector3, centre: Vector3, lying: boolean, out: Vector3) {
  out.subVectors(at, centre).normalize()
  if (lying) out.multiplyScalar(0.5).add(UP).normalize()
  else out.addScaledVector(UP, 0.6).normalize()
}

interface Foliage {
  positions: number[]
  normals: number[]
  uvs: number[]
  uv1: number[]
  colours: number[]
  index: number[]
}

function foliageGeometry(f: Foliage): BufferGeometry {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(f.positions), 3))
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(f.normals), 3))
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(f.uvs), 2))
  geometry.setAttribute('uv1', new BufferAttribute(new Float32Array(f.uv1), 2))
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(f.colours), 4))
  geometry.setIndex(f.index)
  return geometry
}

// each cluster is a card bent a little along its length; leaves deep in the crown sit in its shade, and each leans its own way in colour
function leafCards(cards: Card[], size: number, centre: Vector3, lying: boolean, rand: Rand, f: Foliage) {
  let reach = 0
  for (const card of cards) reach = Math.max(reach, card.at.distanceTo(centre))
  const across = new Vector3()
  const out = new Vector3()
  const shade = new Vector3()
  const point = new Vector3()
  for (const card of cards) {
    const w = size * (0.8 + 0.4 * rand())
    const h = w * 1.25
    out.copy(card.face).addScaledVector(card.along, -card.face.dot(card.along)).normalize()
    across.crossVectors(card.along, out)
    crownNormal(card.at, centre, lying, shade)
    const depth = 0.76 + 0.24 * Math.min(1, card.at.distanceTo(centre) / reach)
    const warm = 0.9 + 0.2 * rand()
    const tint = [depth * warm, depth * (0.96 + 0.08 * rand()), depth * (2 - warm) * (0.9 + 0.2 * rand()), rand()]
    const speed = 0.7 + 0.6 * rand()
    const bend = [0, 0.05, 0.02]
    const first = f.positions.length / 3
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 2; col++) {
        point.copy(card.at).addScaledVector(card.along, (row / 2) * h).addScaledVector(across, (col - 0.5) * w).addScaledVector(out, bend[row] * h)
        f.positions.push(point.x, point.y, point.z)
        f.normals.push(shade.x, shade.y, shade.z)
        f.uvs.push(col, row / 2)
        f.uv1.push(card.sway * (0.5 + 0.5 * (row / 2)), speed)
        f.colours.push(...tint)
      }
    }
    f.index.push(first, first + 1, first + 2, first + 1, first + 3, first + 2, first + 2, first + 3, first + 4, first + 3, first + 5, first + 4)
  }
}

// a blade is a ribbon along its curve, narrowing to the tip; it faces outwards from the crown
function bladeStrips(strips: Strip[], centre: Vector3, rand: Rand, f: Foliage) {
  const tangent = new Vector3()
  const out = new Vector3()
  const across = new Vector3()
  const shade = new Vector3()
  for (const strip of strips) {
    const n = strip.points.length
    const tint = [0.85 + 0.3 * rand(), 0.9 + 0.2 * rand(), 0.85 + 0.3 * rand(), rand()]
    const speed = 0.8 + 0.5 * rand()
    const first = f.positions.length / 3
    for (let i = 0; i < n; i++) {
      const p = strip.points[i]
      tangent.subVectors(strip.points[Math.min(n - 1, i + 1)], strip.points[Math.max(0, i - 1)]).normalize()
      out.set(p.x, 0, p.z).normalize()
      if (out.lengthSq() < 0.5) out.set(1, 0, 0)
      across.crossVectors(tangent, out).normalize()
      crownNormal(p, centre, false, shade)
      const half = (strip.width / 2) * (1 - 0.5 * (i / (n - 1)))
      for (const s of [-1, 1]) {
        f.positions.push(p.x + across.x * half * s, p.y + across.y * half * s, p.z + across.z * half * s)
        f.normals.push(shade.x, shade.y, shade.z)
        f.uvs.push((s + 1) / 2, i / (n - 1))
        f.uv1.push(strip.sway * (i / (n - 1)), speed)
        f.colours.push(...tint)
      }
    }
    for (let i = 0; i < n - 1; i++) {
      const a = first + i * 2
      f.index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
  }
}

// flowers are plain upright cards that face out of the plant
function flowerGeometry(flowers: Flower[], w: number, h: number, rand: Rand): BufferGeometry {
  // a flower is drawn to the size of its plant: larger than life on a big one, so it reads from where the camera stands, and small on a seedling
  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  const index: number[] = []
  const across = new Vector3()
  const out = new Vector3()
  const point = new Vector3()
  flowers.forEach((flower, i) => {
    const scale = 0.85 + 0.3 * rand()
    out.copy(flower.face).addScaledVector(flower.along, -flower.face.dot(flower.along)).normalize()
    across.crossVectors(flower.along, out)
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 2; col++) {
        point.copy(flower.at).addScaledVector(flower.along, (row - 0.5) * h * scale).addScaledVector(across, (col - 0.5) * w * scale)
        positions.push(point.x, point.y, point.z)
        normals.push(out.x, out.y, out.z)
        uvs.push(col, row)
      }
    }
    const a = i * 4
    index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
  })
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3))
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2))
  geometry.setIndex(index)
  return geometry
}

// the size of a flower card for each kind of flower, in metres
const FLOWER_SIZE = { daisy: [0.035, 0.035], star: [0.035, 0.035], pea: [0.03, 0.03], bell: [0.03, 0.03], ball: [0.035, 0.035], spike: [0.05, 0.1], plume: [0.06, 0.12] } as const

function texture(canvas: HTMLCanvasElement, anisotropy: number, repeat = false): CanvasTexture {
  const made = new CanvasTexture(canvas)
  made.colorSpace = SRGBColorSpace
  if (repeat) {
    made.wrapS = RepeatWrapping
    made.wrapT = RepeatWrapping
  }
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

// the plant of a species at a stage of its growth, dressed for the seasons; the seed keeps each plant its own shape from one visit to the next
export function buildPlant(id: string, form: PlantForm, stage: number, seed: number, anisotropy: number, seasons: Seasons): PlantModel {
  const look = lookOf(id)
  const rand = random(seed + stage * 7919)
  const built = frame(look, form, stage, rand)
  const blades = look.shape === 'tussock' || look.shape === 'strap'
  const woody = look.shape === 'shrub' || look.shape === 'tall' || look.shape === 'climber'
  const bark = new MeshStandardMaterial({
    map: texture(paintBark(look.shape === 'tall' ? BARK_COLOURS.pale : woody ? BARK_COLOURS.wood : BARK_COLOURS.stem, 11), anisotropy, true),
    roughness: 0.92,
    name: 'bark_mine',
  })
  const leaf = new MeshStandardMaterial({
    map: texture(blades ? paintBlade(look.leaf === 'grass' ? 'grass' : 'strap', look.colour, 23) : paintLeaves(look.leaf === 'grass' || look.leaf === 'strap' ? 'lance' : look.leaf, look.colour, 23), anisotropy),
    alphaTest: 0.5,
    side: DoubleSide,
    roughness: 0.85,
    vertexColors: true,
    // a grass dries off in summer like the lawn; every other plant keeps its colour
    name: look.shape === 'tussock' ? 'grass' : 'leaf_mine',
  })
  const foliage: Foliage = { positions: [], normals: [], uvs: [], uv1: [], colours: [], index: [] }
  if (blades) bladeStrips(built.strips, built.centre, rand, foliage)
  else leafCards(built.cards, built.cardSize, built.centre, built.lying, rand, foliage)
  const wood = new Mesh(woodGeometry(built.branches), bark)
  const leaves = new Mesh(foliageGeometry(foliage), leaf)
  wood.name = 'Trunk'
  leaves.name = 'Leaves'
  let flowers: Mesh | null = null
  if (look.flower && built.flowers.length) {
    const [shape, colour] = look.flower
    const grown = Math.max(0.3, Math.pow((Math.max(look.height, look.spread) * STAGE_SHARE[Math.min(3, Math.max(0, stage))]) / 0.5, 0.8))
    const [w, h] = FLOWER_SIZE[shape].map((v) => v * grown) as [number, number]
    const bloom = new MeshStandardMaterial({ map: texture(paintFlower(shape, colour, 31), anisotropy), alphaTest: 0.5, side: DoubleSide, roughness: 0.8 })
    lift(bloom, 0.3, 'flower-lift')
    flowers = new Mesh(flowerGeometry(built.flowers, w, h, rand), bloom)
    flowers.name = 'Flowers'
  }
  for (const mesh of [wood, leaves, flowers]) {
    if (!mesh) continue
    mesh.castShadow = true
    mesh.receiveShadow = true
  }
  seasons.foliage(leaves, 0.45, false)
  lift(leaf, 0.22, 'leaf-lift', true)
  lift(bark, 0.12, 'bark-lift')
  return {
    wood,
    leaves,
    flowers,
    dispose() {
      for (const mesh of [wood, leaves, flowers]) {
        if (!mesh) continue
        mesh.geometry.dispose()
        const material = mesh.material as MeshStandardMaterial
        material.map?.dispose()
        material.dispose()
        mesh.customDepthMaterial?.dispose()
      }
    },
  }
}
