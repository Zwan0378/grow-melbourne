import {
  Box3,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  DataTexture,
  DoubleSide,
  Float32BufferAttribute,
  LinearFilter,
  LinearMipmapLinearFilter,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  RGBAFormat,
  SRGBColorSpace,
  Vector3,
} from 'three'
import type { Object3D } from 'three'

import { surfaceRoots } from '@/library/garden/rootSurface'

type Point = readonly [number, number]

const random = (x: number, y: number) => {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return n - Math.floor(n)
}

// The cut keeps a soil backing; its branching roots have their own volume.
function soilTexture() {
  const size = 256
  const pixels = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4
      const grain = (random(x, y) - 0.5) * 13 + (random(Math.floor(x / 5), Math.floor(y / 5)) - 0.5) * 9
      pixels[i] = 82 + grain
      pixels[i + 1] = 56 + grain * 0.72
      pixels[i + 2] = 33 + grain * 0.45
      pixels[i + 3] = 255
    }
  }
  const texture = new DataTexture(pixels, size, size, RGBAFormat)
  texture.colorSpace = SRGBColorSpace
  texture.flipY = false
  texture.minFilter = LinearMipmapLinearFilter
  texture.magFilter = LinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

// Main roots retain their substance before tapering into the smaller forks.
function cutRoots(cut: Mesh, crown: Vector3) {
  const normal = new Vector3().fromBufferAttribute(cut.geometry.getAttribute('normal'), 0).transformDirection(cut.matrixWorld)
  const across = new Vector3().crossVectors(new Vector3(0, 1, 0), normal).normalize()
  const inverse = cut.matrixWorld.clone().invert()
  const positions: number[] = []
  const colours: number[] = []
  const indices: number[] = []
  const bark = new Color('#846037')
  const wood = new Color('#b68a52')
  const young = new Color('#d4b783')
  const paths: CatmullRomCurve3[] = []
  const profile: readonly Point[] = [[0, 0.025], [0.03, 0.085], [0.08, 0.16], [0.13, 0.19], [0.18, 0.165], [0.2, 0.11]]
  const widthAt = (depth: number) => {
    for (let i = 1; i < profile.length; i++) {
      const [end, width] = profile[i]
      if (depth > end) continue
      const [start, previous] = profile[i - 1]
      const t = Math.max(0, (depth - start) / (end - start))
      return previous + (width - previous) * t * t * (3 - 2 * t)
    }
    return profile[profile.length - 1][1]
  }
  // Roots and soil share the same rounded surface, so their contact stays continuous.
  const point = (x: number, depth: number, relief: number) => {
    const d = Math.max(0, Math.min(0.2, depth))
    const bulge = 0.036 * Math.sin(Math.PI * d / 0.2) * Math.max(0, 1 - (x / widthAt(d)) ** 2)
    return crown.clone().addScaledVector(across, x).add(new Vector3(0, -depth, 0)).addScaledVector(normal, relief + d * 0.6 + bulge)
  }
  const tube = (points: Vector3[], radius: number) => {
    const path = new CatmullRomCurve3(points, false, 'centripetal')
    const segments = Math.max(16, Math.ceil(path.getLength() / 0.006))
    const sides = 8
    const frames = path.computeFrenetFrames(segments, false)
    const start = positions.length / 3
    for (let i = 0; i <= segments; i++) {
      const t = i / segments
      const p = path.getPointAt(t)
      const taper = t < 0.72 ? 1 - t * 0.66 : 0.525 * ((1 - t) / 0.28) ** 0.8
      const r = Math.max(0.00025, radius * taper)
      // Colour follows depth from the trunk, so every fork shares its parent's tint.
      const depth = crown.y - p.y
      const base = bark.clone().lerp(wood, MathUtils.smoothstep(depth, 0.015, 0.095)).lerp(young, MathUtils.smoothstep(depth, 0.075, 0.2) * 0.65)
      for (let j = 0; j < sides; j++) {
        const angle = j / sides * Math.PI * 2
        const radial = frames.normals[i].clone().multiplyScalar(Math.cos(angle)).addScaledVector(frames.binormals[i], Math.sin(angle))
        const v = p.clone().addScaledVector(radial, r).applyMatrix4(inverse)
        positions.push(v.x, v.y, v.z)
        const shade = (1 - Math.max(0, radial.dot(normal))) * MathUtils.smoothstep(depth, 0.012, 0.05)
        const tint = base.clone().multiplyScalar(1 - shade * 0.4)
        colours.push(tint.r, tint.g, tint.b)
        if (i === segments) continue
        const a = start + i * sides + j
        const b = start + i * sides + (j + 1) % sides
        indices.push(a, b, a + sides, b, b + sides, a + sides)
      }
    }
    return path
  }
  // The neck overlaps the unchanged trunk only slightly above ground level.
  tube([point(0, -0.009, 0.001), point(-0.001, 0.008, 0.004), point(-0.004, 0.032, 0.005)], 0.009)
  const main: readonly (readonly Point[])[] = [
    [[-0.002, 0.014], [-0.025, 0.048], [-0.08, 0.082], [-0.133, 0.122], [-0.183, 0.163]],
    [[-0.004, 0.026], [-0.028, 0.079], [-0.045, 0.124], [-0.074, 0.165], [-0.084, 0.197]],
    [[0, 0.021], [0.007, 0.064], [-0.007, 0.121], [0.01, 0.169], [0.001, 0.199]],
    [[0.002, 0.018], [0.025, 0.05], [0.075, 0.083], [0.126, 0.128], [0.174, 0.175]],
    [[0.003, 0.032], [0.024, 0.087], [0.045, 0.13], [0.064, 0.167], [0.052, 0.198]],
  ]
  main.forEach((points, index) => {
    paths.push(tube(points.map(([x, y], i) => point(x, y, 0.005 + Math.sin(i * 1.8 + index) * 0.002)), index === 2 ? 0.0085 : 0.0075))
  })
  const forks: readonly { parent: number; at: number; points: readonly Point[]; radius: number }[] = [
    { parent: 0, at: 0.34, points: [[-0.082, 0.094], [-0.12, 0.099], [-0.174, 0.121]], radius: 0.0031 },
    { parent: 0, at: 0.64, points: [[-0.126, 0.153], [-0.135, 0.181], [-0.153, 0.194]], radius: 0.0028 },
    { parent: 1, at: 0.38, points: [[-0.057, 0.101], [-0.081, 0.137], [-0.114, 0.171]], radius: 0.0032 },
    { parent: 1, at: 0.71, points: [[-0.045, 0.167], [-0.048, 0.192]], radius: 0.0025 },
    { parent: 2, at: 0.36, points: [[-0.026, 0.104], [-0.031, 0.145], [-0.046, 0.18]], radius: 0.003 },
    { parent: 2, at: 0.71, points: [[0.029, 0.165], [0.035, 0.195]], radius: 0.0023 },
    { parent: 3, at: 0.29, points: [[0.063, 0.053], [0.1, 0.08], [0.157, 0.103]], radius: 0.0032 },
    { parent: 3, at: 0.58, points: [[0.105, 0.153], [0.138, 0.17], [0.144, 0.196]], radius: 0.003 },
    { parent: 4, at: 0.39, points: [[0.058, 0.115], [0.075, 0.146], [0.103, 0.187]], radius: 0.0028 },
    { parent: 4, at: 0.75, points: [[0.08, 0.172], [0.086, 0.197]], radius: 0.0021 },
  ]
  forks.forEach(({ parent, at, points, radius }, index) => {
    const start = paths[parent].getPointAt(at)
    const branch = tube([start, ...points.map(([x, y], i) => point(x, y, 0.005 + Math.sin(index + i) * 0.002))], radius * 1.3)
    if (index % 2) return
    const p = branch.getPointAt(0.62)
    const tip = branch.getPointAt(0.9)
    const side = index < 4 ? -1 : 1
    tube([p, p.clone().lerp(tip, 0.7).addScaledVector(across, side * 0.008), tip.clone().addScaledVector(across, side * 0.016).add(new Vector3(0, -0.004, 0))], radius * 0.52)
  })
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colours, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  const material = new MeshStandardMaterial({ name: 'root_section_relief', vertexColors: true, roughness: 0.96, emissive: bark, emissiveIntensity: 0.2 })
  const roots = new Mesh(geometry, material)
  roots.name = 'Root_section_branches'
  cut.add(roots)

  const soilPositions: number[] = []
  const uv: number[] = []
  const soilIndices: number[] = []
  const rows = 24
  const columns = 24
  for (let i = 0; i <= rows; i++) {
    const d = i / rows * 0.2
    for (let j = 0; j <= columns; j++) {
      const u = j / columns
      const x = (u * 2 - 1) * widthAt(d) * (1 + Math.sin(i * 1.7 + u * 4) * 0.018)
      const p = point(x, d, (random(i, j) - 0.5) * 0.0015).applyMatrix4(inverse)
      soilPositions.push(p.x, p.y, p.z)
      uv.push(u, i / rows)
      if (i === rows || j === columns) continue
      const a = i * (columns + 1) + j
      const b = a + columns + 1
      soilIndices.push(a, b, a + 1, a + 1, b, b + 1)
    }
  }
  const soilGeometry = new BufferGeometry()
  soilGeometry.setAttribute('position', new Float32BufferAttribute(soilPositions, 3))
  soilGeometry.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  soilGeometry.setIndex(soilIndices)
  soilGeometry.computeVertexNormals()
  soilGeometry.computeBoundingSphere()
  const soilMaterial = new MeshStandardMaterial({ name: 'root_section_soil', map: (cut.material as MeshBasicMaterial).map, roughness: 1, side: DoubleSide })
  const soil = new Mesh(soilGeometry, soilMaterial)
  soil.name = 'Root_section_soil'
  cut.add(soil)
}

function findMesh(object: Object3D, materialName: string) {
  let found: Mesh | undefined
  object.traverse((part) => {
    if (part instanceof Mesh && !Array.isArray(part.material) && part.material.name === materialName) found = part
  })
  return found
}

// The half ball keeps the same surface roots on the back of the cut plane.
function halfRoots(full: Mesh, half: Mesh, cut: Mesh) {
  const position = full.geometry.getAttribute('position')
  const colour = full.geometry.getAttribute('color')
  const indices = full.geometry.getIndex()!
  const cutPositions = cut.geometry.getAttribute('position')
  const cutNormals = cut.geometry.getAttribute('normal')
  const cutPoint = new Vector3().fromBufferAttribute(cutPositions, 0).applyMatrix4(cut.matrixWorld)
  const normal = new Vector3().fromBufferAttribute(cutNormals, 0).transformDirection(cut.matrixWorld)
  const fullBox = new Box3().setFromObject(full.parent!)
  cut.geometry.computeBoundingBox()
  const cutBox = cut.geometry.boundingBox!.clone().applyMatrix4(cut.matrixWorld)
  const shift = cutBox.getCenter(new Vector3()).sub(fullBox.getCenter(new Vector3()))
  const inverse = half.matrixWorld.clone().invert()
  const halfBox = new Box3().setFromObject(half.parent!)
  const back = halfBox.getCenter(new Vector3()).sub(cutPoint).dot(normal) < 0 ? -1 : 1
  halfBox.applyMatrix4(inverse)
  const vertices: number[] = []
  const colours: number[] = []
  for (let i = 0; i < indices.count; i += 3) {
    const ids = [indices.getX(i), indices.getX(i + 1), indices.getX(i + 2)]
    const points = ids.map((id) => new Vector3().fromBufferAttribute(position, id).applyMatrix4(full.matrixWorld).add(shift))
    if (points.some((p) => p.clone().sub(cutPoint).dot(normal) * back < 0.0004)) continue
    points.forEach((p, j) => {
      p.applyMatrix4(inverse).clamp(halfBox.min, halfBox.max)
      vertices.push(p.x, p.y, p.z)
      const c = new Vector3().fromBufferAttribute(colour, ids[j])
      colours.push(c.x, c.y, c.z)
    })
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colours, 3))
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  return geometry
}

export function decorateRoots(root: Object3D) {
  const cut = root.getObjectByName('Rootball_cut')
  const ball = root.getObjectByName('Rootball')
  const half = root.getObjectByName('Rootball_half')
  const plant = root.getObjectByName('SaplingTrunk')?.parent
  if (!(cut instanceof Mesh) || !cut.geometry.getAttribute('uv') || !plant) return
  root.updateMatrixWorld(true)
  cut.material = new MeshBasicMaterial({ name: 'rootball_illustration', map: soilTexture(), side: DoubleSide })
  cutRoots(cut, plant.getWorldPosition(new Vector3()))
  if (!ball || !half) return
  const soil = findMesh(ball, 'soil_dark')
  const fullRoots = findMesh(ball, 'roots')
  const backRoots = findMesh(half, 'roots_half')
  if (!soil || !fullRoots || !backRoots) return
  const old = fullRoots.geometry
  fullRoots.geometry = surfaceRoots(soil, fullRoots)
  const oldHalf = backRoots.geometry
  backRoots.geometry = halfRoots(fullRoots, backRoots, cut)
  fullRoots.material = new MeshStandardMaterial({ name: 'botanical_roots', vertexColors: true, roughness: 1 })
  backRoots.material = fullRoots.material
  old.dispose()
  oldHalf.dispose()
}
