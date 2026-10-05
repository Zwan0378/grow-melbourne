import { BufferGeometry, Float32BufferAttribute, Mesh, Vector2, Vector3 } from 'three'
import type { BufferAttribute, InterleavedBufferAttribute, Object3D } from 'three'

interface Vertex {
  point: Vector2
  values: number[][]
}

// The sloped pit wall crosses the lawn at a radius of 32 cm.
const RADIUS = 0.3205
const SIDES = 96

export function cutLawnForPit(root: Object3D, centre: Vector3) {
  const lawn = root.getObjectByName('Lawn')
  if (!(lawn instanceof Mesh)) return
  root.updateMatrixWorld(true)
  const source = lawn.geometry
  const position = source.getAttribute('position')
  const index = source.getIndex()
  const attributes = Object.entries(source.attributes) as [string, BufferAttribute | InterleavedBufferAttribute][]
  const output = attributes.map(() => [] as number[])
  const covered = attributes.map(() => [] as number[])
  const vertex = (id: number): Vertex => {
    const world = new Vector3().fromBufferAttribute(position, id).applyMatrix4(lawn.matrixWorld)
    return {
      point: new Vector2(world.x, world.z),
      values: attributes.map(([, attribute]) => Array.from({ length: attribute.itemSize }, (_, component) => attribute.getComponent(id, component))),
    }
  }
  const blend = (a: Vertex, b: Vertex, t: number): Vertex => ({
    point: a.point.clone().lerp(b.point, t),
    values: a.values.map((value, i) => value.map((v, j) => v + (b.values[i][j] - v) * t)),
  })
  const append = (polygon: Vertex[], target = output) => {
    for (let i = 1; i < polygon.length - 1; i++) {
      for (const v of [polygon[0], polygon[i], polygon[i + 1]]) {
        v.values.forEach((values, attribute) => target[attribute].push(...values))
      }
    }
  }
  const rim = Array.from({ length: SIDES }, (_, i) => {
    const angle = i / SIDES * Math.PI * 2
    return new Vector2(centre.x + Math.cos(angle) * RADIUS, centre.z + Math.sin(angle) * RADIUS)
  })
  const count = index?.count ?? position.count
  for (let i = 0; i < count; i += 3) {
    let remaining = [0, 1, 2].map((j) => vertex(index ? index.getX(i + j) : i + j))
    if (remaining.every((v) => v.point.x < centre.x - RADIUS) || remaining.every((v) => v.point.x > centre.x + RADIUS)
      || remaining.every((v) => v.point.y < centre.z - RADIUS) || remaining.every((v) => v.point.y > centre.z + RADIUS)) {
      append(remaining)
      continue
    }
    // Keep the outside pieces and pass only the inside polygon to the next edge.
    for (let edge = 0; edge < SIDES && remaining.length >= 3; edge++) {
      const a = rim[edge]
      const b = rim[(edge + 1) % SIDES]
      const normal = new Vector2(a.y - b.y, b.x - a.x)
      const distance = (v: Vertex) => (v.point.x - a.x) * normal.x + (v.point.y - a.y) * normal.y
      const inside: Vertex[] = []
      const outside: Vertex[] = []
      for (let j = 0; j < remaining.length; j++) {
        const from = remaining[j]
        const to = remaining[(j + 1) % remaining.length]
        const d0 = distance(from)
        const d1 = distance(to)
        if ((d0 >= 0) !== (d1 >= 0)) {
          const intersection = blend(from, to, d0 / (d0 - d1))
          inside.push(intersection)
          outside.push(intersection)
        }
        if (d1 >= 0) inside.push(to)
        else outside.push(to)
      }
      append(outside)
      remaining = inside
    }
    append(remaining, covered)
  }
  const geometry = (values: number[][]) => {
    const result = new BufferGeometry()
    attributes.forEach(([name, attribute], i) => result.setAttribute(name, new Float32BufferAttribute(values[i], attribute.itemSize)))
    result.computeBoundingBox()
    result.computeBoundingSphere()
    return result
  }
  lawn.geometry = geometry(output)
  // The existing lid restores the original lawn while the cutaway is closed.
  const lid = root.getObjectByName('PitLid_lawn')!
  const cap = new Mesh(geometry(covered), lawn.material)
  cap.name = 'Pit_lawn_cap'
  cap.castShadow = lawn.castShadow
  cap.receiveShadow = lawn.receiveShadow
  cap.matrix.copy(lid.matrixWorld).invert().multiply(lawn.matrixWorld)
  cap.matrixAutoUpdate = false
  lid.add(cap)
  source.dispose()
}
