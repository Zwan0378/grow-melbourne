import {
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  MeshBasicMaterial,
  Raycaster,
  Vector3,
} from 'three'

const smooth = (a: number, b: number, value: number) => {
  const t = Math.max(0, Math.min(1, (value - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

// A few woody roots emerge at the shoulder, with finer roots growing from them.
export function surfaceRoots(soil: Mesh, oldRoots: Mesh): BufferGeometry {
  soil.geometry.computeBoundingBox()
  oldRoots.geometry.computeBoundingBox()
  const bounds = soil.geometry.boundingBox!.clone().union(oldRoots.geometry.boundingBox!)
  const centre = bounds.getCenter(new Vector3())
  const probeMaterial = new MeshBasicMaterial({ side: DoubleSide })
  const probe = new Mesh(soil.geometry, probeMaterial)
  probe.updateMatrixWorld(true)
  const ray = new Raycaster()
  const positions: number[] = []
  const colours: number[] = []
  const indices: number[] = []
  const buried = new Color('#705031')
  const wood = new Color('#a57b48')
  const tip = new Color('#d4b783')
  const direction = new Vector3()
  const origin = new Vector3()
  const rings = 7

  const point = (angle: number, depth: number, radius: number) => {
    direction.set(Math.sin(depth) * Math.cos(angle), Math.cos(depth), Math.sin(depth) * Math.sin(angle))
    origin.copy(centre).addScaledVector(direction, 3)
    ray.set(origin, direction.clone().negate())
    const hit = ray.intersectObject(probe, false)[0]
    if (!hit) return centre.clone()
    const exposed = smooth(0.6, 1.25, depth)
    return hit.point.addScaledVector(direction, -radius * 0.88 * (1 - exposed) + exposed * 0.003)
  }

  const tube = (path: CatmullRomCurve3, radius: number, pale: number, crown: boolean) => {
    const segments = Math.max(16, path.points.length * 2)
    const frames = path.computeFrenetFrames(segments, false)
    const start = positions.length / 3
    for (let i = 0; i <= segments; i++) {
      const t = i / segments
      const p = path.getPointAt(t)
      const thickness = radius * (1 - t) ** 1.12 * (1 + Math.sin(t * 19 + pale) * 0.065) + 0.00045
      const base = wood.clone().lerp(tip, Math.min(1, pale + t * 0.65))
      if (crown) base.lerp(buried, 1 - smooth(0.12, 0.42, t))
      for (let j = 0; j < rings; j++) {
        const angle = j / rings * Math.PI * 2
        const v = p.clone().addScaledVector(frames.normals[i], Math.cos(angle) * thickness).addScaledVector(frames.binormals[i], Math.sin(angle) * thickness)
        v.clamp(bounds.min, bounds.max)
        positions.push(v.x, v.y, v.z)
        const pigment = base.clone().multiplyScalar(0.9 + Math.cos(angle) * 0.1)
        colours.push(pigment.r, pigment.g, pigment.b)
        if (i === segments) continue
        const a = start + i * rings + j
        const b = start + i * rings + (j + 1) % rings
        indices.push(a, b, a + rings, b, b + rings, a + rings)
      }
    }
  }

  const routes = [
    { angle: 0.19, turn: -0.34, depth: 2.3, radius: 0.043 },
    { angle: 1.37, turn: 0.23, depth: 2.08, radius: 0.037 },
    { angle: 2.86, turn: -0.19, depth: 2.43, radius: 0.048 },
    { angle: 4.18, turn: 0.28, depth: 2.19, radius: 0.041 },
    { angle: 5.45, turn: -0.27, depth: 2.37, radius: 0.045 },
  ]
  routes.forEach((route, root) => {
    const startDepth = 0.32 + (root % 3) * 0.06
    const angleAt = (t: number) => route.angle + route.turn * t + Math.sin(t * Math.PI * 1.7 + root) * 0.12
    const depthAt = (t: number) => startDepth + (route.depth - startDepth) * t
    const path = new CatmullRomCurve3(Array.from({ length: 21 }, (_, i) => {
      const t = i / 20
      return point(angleAt(t), depthAt(t), route.radius * (1 - t) ** 1.12)
    }), false, 'centripetal')
    tube(path, route.radius, 0, true)

    for (let fork = 0; fork < 2; fork++) {
      const split = 0.35 + fork * 0.29 + (root % 2) * 0.045
      const side = (root + fork) % 2 ? -1 : 1
      const radius = route.radius * (1 - split) ** 1.12 * 0.55
      const angle = angleAt(split)
      const depth = depthAt(split)
      const reach = 0.37 + ((root + fork) % 3) * 0.07
      const branch = new CatmullRomCurve3(Array.from({ length: 11 }, (_, i) => {
        if (i === 0) return path.getPoint(split)
        const t = i / 10
        return point(angle + side * (Math.sin(t * 1.4) * 0.34 + t * 0.07), depth + t * reach, radius * (1 - t))
      }), false, 'centripetal')
      tube(branch, radius, 0.22, false)
      if ((root + fork) % 2) continue
      const fine = new CatmullRomCurve3(Array.from({ length: 7 }, (_, i) => {
        if (i === 0) return branch.getPoint(0.53)
        const t = i / 6
        const at = 0.53 + t * 0.4
        return point(angle + side * (Math.sin(at * 1.4) * 0.34 + at * 0.07 - t * 0.16), depth + reach * 0.53 + t * 0.27, radius * 0.28 * (1 - t))
      }), false, 'centripetal')
      tube(fine, radius * 0.28, 0.4, false)
    }
  })

  probeMaterial.dispose()
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colours, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}
