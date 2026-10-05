import {
  Box3,
  CatmullRomCurve3,
  CircleGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Frustum,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  RingGeometry,
  Sphere,
  SphereGeometry,
  TubeGeometry,
  Vector3,
} from 'three'
import type { Camera } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

import { seasonOf } from '@/data/plantGuide'

// A small summer fountain sits inside the existing stone basin.
export class SummerFountain {
  private group = new Group()
  private paths: CatmullRomCurve3[] = []
  private jets: Mesh
  private drops: InstancedMesh
  private rings: Mesh<RingGeometry, MeshBasicMaterial>[] = []
  private surface: MeshBasicMaterial
  private water: MeshStandardMaterial
  private sparkle: MeshStandardMaterial
  private bounds: Sphere
  private radius: number
  private frustum = new Frustum()
  private matrix = new Matrix4()
  private particle = new Object3D()
  private tangent = new Vector3()
  private up = new Vector3(0, 1, 0)
  private level = 0
  private wanted = 0
  private time = 0
  private reduced: boolean

  constructor(bath: Mesh, reduced: boolean) {
    this.reduced = reduced
    bath.updateWorldMatrix(true, false)
    const box = new Box3().setFromObject(bath)
    const centre = box.getCenter(new Vector3())
    this.radius = Math.min(box.max.x - box.min.x, box.max.z - box.min.z) * 0.472
    // The summer water line stays below the stone rim and above the sloping bowl.
    centre.y = box.max.y + 0.041
    this.group.name = 'Summer_fountain'
    this.group.position.copy(centre)
    bath.parent!.attach(this.group)
    this.bounds = new Sphere(centre.clone().add(new Vector3(0, 0.14, 0)), this.radius + 0.17)

    this.surface = new MeshBasicMaterial({ color: '#719d9d', transparent: true, opacity: 0, depthWrite: false, side: DoubleSide })
    const pool = new Mesh(new CircleGeometry(this.radius, 48), this.surface)
    pool.rotation.x = -Math.PI / 2
    pool.name = 'Fountain_pool'
    this.group.add(pool)

    this.water = new MeshStandardMaterial({ color: '#bbdfdf', emissive: '#6eaaaa', emissiveIntensity: 0.12, roughness: 0.2, transparent: true, opacity: 0, depthWrite: false })
    const tubes: TubeGeometry[] = []
    for (let i = 0; i < 6; i++) {
      const angle = i / 6 * Math.PI * 2 + 0.2
      const reach = this.radius * (0.58 + (i % 3) * 0.06)
      const height = this.radius * (0.85 + (i % 2) * 0.12)
      const points = Array.from({ length: 25 }, (_, j) => {
        const t = j / 24
        const distance = 0.006 + reach * t
        return new Vector3(Math.cos(angle) * distance, 0.004 + 4 * height * t * (1 - t), Math.sin(angle) * distance)
      })
      const path = new CatmullRomCurve3(points)
      this.paths.push(path)
      tubes.push(new TubeGeometry(path, 32, 0.005, 5, false))
    }
    this.jets = new Mesh(mergeGeometries(tubes), this.water)
    this.jets.name = 'Fountain_jets'
    this.group.add(this.jets)
    for (const tube of tubes) tube.dispose()

    this.sparkle = new MeshStandardMaterial({ color: '#e2f1eb', roughness: 0.12, transparent: true, opacity: 0, depthWrite: false })
    this.drops = new InstancedMesh(new SphereGeometry(0.009, 6, 4), this.sparkle, 24)
    this.drops.name = 'Fountain_drops'
    this.drops.instanceMatrix.setUsage(DynamicDrawUsage)
    this.drops.boundingSphere = new Sphere(new Vector3(0, 0.14, 0), this.radius + 0.17)
    this.group.add(this.drops)

    for (let i = 0; i < 3; i++) {
      const material = new MeshBasicMaterial({ color: '#d8ece2', transparent: true, opacity: 0, depthWrite: false, side: DoubleSide })
      const ring = new Mesh(new RingGeometry(0.96, 1, 48), material)
      ring.rotation.x = -Math.PI / 2
      ring.position.y = 0.002 + i * 0.0005
      ring.name = 'Fountain_ripple'
      this.rings.push(ring)
      this.group.add(ring)
    }
    this.pose()
    this.group.visible = false
  }

  setMonth(month: number) {
    this.wanted = seasonOf(month) === 'summer' ? 1 : 0
  }

  step(dt: number, camera: Camera): boolean {
    const previous = this.level
    this.level = this.reduced ? this.wanted : this.level + Math.sign(this.wanted - this.level) * Math.min(Math.abs(this.wanted - this.level), dt / 0.65)
    this.group.visible = this.level > 0
    if (!this.group.visible) return !this.reduced && previous > 0
    this.surface.opacity = this.level * 0.54
    this.water.opacity = this.level * 0.62
    this.sparkle.opacity = this.level * 0.85
    if (this.reduced) {
      if (previous !== this.level) this.pose()
      return false
    }
    this.frustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    if (!this.frustum.intersectsSphere(this.bounds)) return false
    this.time += dt
    this.pose()
    return true
  }

  private pose() {
    const pulse = 0.97 + 0.03 * Math.sin(this.time * 2.3)
    this.jets.scale.y = pulse
    for (let i = 0; i < this.drops.count; i++) {
      const path = this.paths[i % this.paths.length]
      const t = (this.time * 0.9 + Math.floor(i / 6) / 4 + (i % 6) * 0.07) % 1
      path.getPoint(t, this.particle.position)
      this.particle.position.y *= pulse
      path.getTangent(t, this.tangent)
      this.tangent.y *= pulse
      this.particle.quaternion.setFromUnitVectors(this.up, this.tangent.normalize())
      const size = 0.55 + Math.sin(Math.PI * t) * 0.45
      this.particle.scale.set(size, size * 1.7, size)
      this.particle.updateMatrix()
      this.drops.setMatrixAt(i, this.particle.matrix)
    }
    this.drops.instanceMatrix.needsUpdate = true
    this.rings.forEach((ring, i) => {
      const t = (this.time * 0.62 + i / 3) % 1
      ring.scale.setScalar(this.radius * (0.2 + 0.73 * t))
      ring.material.opacity = this.level * Math.sin(Math.PI * t) * 0.33
    })
  }

  // Garden disposal handles the shared geometry and materials.
  dispose() {
    this.drops.dispose()
  }
}
