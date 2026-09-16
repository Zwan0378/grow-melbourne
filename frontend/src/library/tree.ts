import { Euler, Quaternion, Vector3 } from 'three'

export interface TreePoints {
  positions: Float32Array
  kinds: Float32Array
  minY: number
  height: number
}

const OAK = {
  seed: 35729,
  branch: {
    levels: 3,
    angle: [0, 54, 58, 32],
    children: [6, 4, 3],
    force: { direction: new Vector3(0, 1, 0), strength: -0.01 },
    gnarliness: [0, -0.1, -0.15, 0.09],
    length: [37.24, 11.08, 12.39, 7.16],
    radius: [1.41, 0.9, 0.69, 1.19],
    sections: [8, 6, 3, 1],
    start: [0, 0.49, 0.06, 0.12],
    taper: [0.73, 0.42, 0.69, 0.75],
    twist: [-0.23, 0.42, 0, 0],
  },
  leaves: { angle: 42, count: 18, start: 0.16, size: 2.5, sizeVariance: 0.7 },
}

class Rng {
  private w: number
  private z: number

  constructor(seed: number) {
    this.w = (123456789 + seed) & 0xffffffff
    this.z = (987654321 - seed) & 0xffffffff
  }

  random(max = 1, min = 0) {
    this.z = (36969 * (this.z & 65535) + (this.z >> 16)) & 0xffffffff
    this.w = (18000 * (this.w & 65535) + (this.w >> 16)) & 0xffffffff
    const result = (((this.z << 16) + (this.w & 65535)) >>> 0) / 4294967296
    return (max - min) * result + min
  }
}

interface Branch {
  origin: Vector3
  orientation: Euler
  length: number
  radius: number
  level: number
  sectionCount: number
}

interface Section {
  origin: Vector3
  orientation: Euler
  radius: number
}

interface Frustum {
  a: Section
  b: Section
  area: number
}

interface Leaf {
  origin: Vector3
  orientation: Euler
  size: number
  area: number
}

const UP = new Vector3(0, 1, 0)

class Grower {
  rng = new Rng(OAK.seed)
  queue: Branch[] = []
  frustums: Frustum[] = []
  leaves: Leaf[] = []

  grow() {
    this.queue.push({
      origin: new Vector3(),
      orientation: new Euler(),
      length: OAK.branch.length[0],
      radius: OAK.branch.radius[0],
      level: 0,
      sectionCount: OAK.branch.sections[0],
    })
    while (this.queue.length > 0) this.branch(this.queue.shift()!)
  }

  private branch(branch: Branch) {
    const { levels } = OAK.branch
    const orientation = branch.orientation.clone()
    const origin = branch.origin.clone()
    const sectionLength = branch.length / branch.sectionCount
    const sections: Section[] = []

    for (let i = 0; i <= branch.sectionCount; i += 1) {
      let radius = branch.radius
      if (i === branch.sectionCount && branch.level === levels) radius = 0.001
      else radius *= 1 - OAK.branch.taper[branch.level] * (i / branch.sectionCount)

      sections.push({ origin: origin.clone(), orientation: orientation.clone(), radius })
      origin.add(new Vector3(0, sectionLength, 0).applyEuler(orientation))

      const gnarliness = Math.max(1, 1 / Math.sqrt(radius)) * OAK.branch.gnarliness[branch.level]
      orientation.x += this.rng.random(gnarliness, -gnarliness)
      orientation.z += this.rng.random(gnarliness, -gnarliness)

      const section = new Quaternion().setFromEuler(orientation)
      const twist = new Quaternion().setFromAxisAngle(UP, OAK.branch.twist[branch.level])
      const force = new Quaternion().setFromUnitVectors(UP, OAK.branch.force.direction)
      section.multiply(twist)
      section.rotateTowards(force, OAK.branch.force.strength / radius)
      orientation.setFromQuaternion(section)
    }

    for (let i = 0; i < branch.sectionCount; i += 1) {
      const a = sections[i]
      const b = sections[i + 1]
      this.frustums.push({ a, b, area: Math.PI * (a.radius + b.radius) * a.origin.distanceTo(b.origin) })
    }

    const last = sections[sections.length - 1]
    if (branch.level < levels) {
      this.queue.push({
        origin: last.origin,
        orientation: last.orientation,
        length: OAK.branch.length[branch.level + 1],
        radius: last.radius,
        level: branch.level + 1,
        sectionCount: branch.sectionCount,
      })
    } else {
      this.leaf(last.origin, last.orientation)
    }

    if (branch.level === levels) this.leavesAlong(sections)
    else this.children(OAK.branch.children[branch.level], branch.level + 1, sections)
  }

  private along(sections: Section[], start: number, count: number, angle: number, index: number, radialOffset: number) {
    const sectionIndex = Math.floor(start * (sections.length - 1))
    const a = sections[sectionIndex]
    const b = sectionIndex === sections.length - 1 ? a : sections[sectionIndex + 1]
    const alpha = (start - sectionIndex / (sections.length - 1)) / (1 / (sections.length - 1))
    const origin = new Vector3().lerpVectors(a.origin, b.origin, alpha)
    const radius = (1 - alpha) * a.radius + alpha * b.radius
    const qa = new Quaternion().setFromEuler(a.orientation)
    const qb = new Quaternion().setFromEuler(b.orientation)
    const parent = new Euler().setFromQuaternion(qb.slerp(qa, alpha))
    const radial = 2 * Math.PI * (radialOffset + index / count)
    const q1 = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), angle / (180 / Math.PI))
    const q2 = new Quaternion().setFromAxisAngle(UP, radial)
    const q3 = new Quaternion().setFromEuler(parent)
    const orientation = new Euler().setFromQuaternion(q3.multiply(q2.multiply(q1)))
    return { origin, orientation, radius }
  }

  private children(count: number, level: number, sections: Section[]) {
    const radialOffset = this.rng.random()
    for (let i = 0; i < count; i += 1) {
      const start = this.rng.random(1, OAK.branch.start[level])
      const spot = this.along(sections, start, count, OAK.branch.angle[level], i, radialOffset)
      this.queue.push({
        origin: spot.origin,
        orientation: spot.orientation,
        length: OAK.branch.length[level],
        radius: OAK.branch.radius[level] * spot.radius,
        level,
        sectionCount: OAK.branch.sections[level],
      })
    }
  }

  private leavesAlong(sections: Section[]) {
    const radialOffset = this.rng.random()
    for (let i = 0; i < OAK.leaves.count; i += 1) {
      const start = this.rng.random(1, OAK.leaves.start)
      const spot = this.along(sections, start, OAK.leaves.count, OAK.leaves.angle, i, radialOffset)
      this.leaf(spot.origin, spot.orientation)
    }
  }

  private leaf(origin: Vector3, orientation: Euler) {
    const size = OAK.leaves.size * (1 + this.rng.random(OAK.leaves.sizeVariance, -OAK.leaves.sizeVariance))
    this.leaves.push({ origin, orientation, size, area: size * size * 2 })
  }
}

function picker<T extends { area: number }>(items: T[], random: () => number) {
  const cumulative = new Float64Array(items.length)
  let total = 0
  items.forEach((item, index) => {
    total += item.area
    cumulative[index] = total
  })
  return () => {
    const target = random() * total
    let low = 0
    let high = items.length - 1
    while (low < high) {
      const mid = (low + high) >> 1
      if (cumulative[mid] < target) low = mid + 1
      else high = mid
    }
    return items[low]
  }
}

function ring(section: Section, angle: number, out: Vector3) {
  return out
    .set(Math.cos(angle), 0, Math.sin(angle))
    .multiplyScalar(section.radius)
    .applyEuler(section.orientation)
    .add(section.origin)
}

export function sampleTree(barkCount: number, leafCount: number, random: () => number): TreePoints {
  const grower = new Grower()
  grower.grow()
  const total = barkCount + leafCount
  const positions = new Float32Array(total * 3)
  const kinds = new Float32Array(total)
  const pickFrustum = picker(grower.frustums, random)
  const pickLeaf = picker(grower.leaves, random)
  const a = new Vector3()
  const b = new Vector3()
  const point = new Vector3()
  let minY = Infinity
  let maxY = -Infinity

  const write = (index: number, kind: number) => {
    positions.set([point.x, point.y, point.z], index * 3)
    kinds[index] = kind
    minY = Math.min(minY, point.y)
    maxY = Math.max(maxY, point.y)
  }

  for (let i = 0; i < barkCount; i += 1) {
    const frustum = pickFrustum()
    const angle = random() * Math.PI * 2
    point.lerpVectors(ring(frustum.a, angle, a), ring(frustum.b, angle, b), random())
    write(i, 0)
  }

  for (let i = 0; i < leafCount; i += 1) {
    const leaf = pickLeaf()
    const flip = random() < 0.5 ? 0 : Math.PI / 2
    point
      .set((random() - 0.5) * leaf.size, random() * leaf.size, 0)
      .applyEuler(new Euler(0, flip, 0))
      .applyEuler(leaf.orientation)
      .add(leaf.origin)
    write(barkCount + i, 1)
  }

  return { positions, kinds, minY, height: maxY - minY }
}
