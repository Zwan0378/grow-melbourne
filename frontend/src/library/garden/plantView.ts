import {
  Box3,
  CircleGeometry,
  Color,
  DirectionalLight,
  Fog,
  Group,
  HalfFloatType,
  HemisphereLight,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  Scene,
  Timer,
  Vector3,
  WebGLRenderTarget,
  WebGLRenderer,
} from 'three'
import type { Material, Object3D } from 'three'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'

import { LEAF_LAYER, LeavesFirstPass } from '@/library/garden/leavesFirst'
import { PaintPass } from '@/library/garden/paintPass'
import { buildPlant } from '@/library/garden/plantModel'
import type { PlantModel } from '@/library/garden/plantModel'
import { buildGrass, buildHedge, buildSky, lawnMaterial } from '@/library/garden/plantSetting'
import { Seasons } from '@/library/garden/season'
import type { SeasonTargets } from '@/library/garden/season'
import { styleTutorial } from '@/library/garden/tutorialArt'
import type { PlantForm } from '@/library/planted'

// one planted plant on its own on a lawn, in its mulch ring or in the big pot, under a low sun; with no plant, the ring waits empty
export interface PlantView {
  show: (plant: { id: string; form: PlantForm } | null, stage: number, seed: number) => void
  dispose: () => void
}

const MODEL_URL = `${import.meta.env.BASE_URL}garden/garden.glb`
type Triple = readonly [number, number, number]
// the model uses Blender axes in metres: x east to west, y north to south, z up
const at = ([x, y, z]: Triple) => new Vector3(x, z, -y)
// the mulch ring was built around the planting spot; the pot was built at the origin
const SPOT: Triple = [10.8, 3.3, 0.056]
const POT_MIX = 0.41
const RING_PARTS = ['Mulch_back', 'Mulch_bed', 'Mulch_front', 'Mulchbed_front']
const POT_PARTS = ['BigPot', 'PotMix']
const GROW_S = 1.1
const BREEZE = 0.35
// the sun stays low behind the plant, so the light comes through its leaves and its shadow falls towards the viewer
const SUN_ELEVATION = 30
const SUN_AZIMUTH = 128
const CAMERA_TURN = -32
const CAMERA_TILT = 16

export function createPlantView(stage: HTMLElement, canvas: HTMLCanvasElement, onFail: () => void): PlantView {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  let renderer: WebGLRenderer
  try {
    renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
  } catch {
    onFail()
    return { show() {}, dispose() {} }
  }
  const pixelRatio = Math.min(window.devicePixelRatio, 2)
  renderer.setPixelRatio(pixelRatio)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFSoftShadowMap
  const anisotropy = renderer.capabilities.getMaxAnisotropy()

  const scene = new Scene()
  const background = new Color()
  const fog = new Fog(0xffffff, 40, 110)
  scene.background = background
  scene.fog = fog
  const camera = new PerspectiveCamera(30, 1, 0.1, 60)
  const centre = new Vector3(0, 0.6, 0)

  const hemi = new HemisphereLight()
  const sun = new DirectionalLight()
  const fill = new DirectionalLight()
  sun.target.position.copy(centre)
  fill.target = sun.target
  sun.castShadow = true
  sun.shadow.mapSize.setScalar(2048)
  Object.assign(sun.shadow.camera, { left: -2.5, right: 2.5, top: 2.5, bottom: -2.5, near: 20, far: 70 })
  sun.shadow.bias = -0.0005
  sun.shadow.normalBias = 0.03
  sun.shadow.radius = 4
  scene.add(hemi, sun, sun.target, fill)
  const sky = buildSky()
  scene.add(sky.mesh, buildHedge(anisotropy))

  // the close view is drawn with multisampling, so the leaf edges stay clean before the paint pass
  const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 })
  const composer = new EffectComposer(renderer, target)
  const paint = new PaintPass(pixelRatio)
  const leaves: Mesh[] = []
  composer.addPass(new LeavesFirstPass(scene, camera, leaves))
  composer.addPass(paint)

  const seasons = new Seasons()
  const lawn = lawnMaterial(anisotropy)
  const targets: SeasonTargets = { fog, background, renderer, sun, hemi, fill, centre, paint, ground: [lawn] }

  // the month sets the colours of the light and the plants; then the sun is brought low and the haze close, for this one view
  function season() {
    seasons.apply(new Date().getMonth() + 1, targets)
    const e = MathUtils.degToRad(SUN_ELEVATION)
    const a = MathUtils.degToRad(SUN_AZIMUTH)
    const towardSun = new Vector3(Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a))
    sun.position.copy(towardSun).multiplyScalar(45).add(centre)
    const t = MathUtils.degToRad(CAMERA_TURN)
    fill.position.set(-Math.sin(t), 0.4, Math.cos(t)).multiplyScalar(30).add(centre)
    fill.intensity *= 1.4
    sky.set(background, towardSun)
  }
  season()

  // the lawn under everything, with the mulch ring or the pot on it; the plant is built here and stands at the origin, on the ground or on the pot's mix
  const ring = new Group()
  const pot = new Group()
  const plant = new Group()
  const floor = new Mesh(new CircleGeometry(30, 64), lawn)
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  scene.add(floor, ring, pot, plant)
  let model: PlantModel | null = null
  // the grass keeps clear of the ring; a little more of it grows up to the pot
  const grass = buildGrass(seasons, anisotropy, 0.6, 3.5, 7000)
  const nearGrass = buildGrass(seasons, anisotropy, 0.28, 0.6, 400)
  for (const tufts of [grass, nearGrass]) {
    ;(tufts.material as MeshStandardMaterial).depthWrite = false
    tufts.layers.enable(LEAF_LAYER)
  }
  scene.add(grass)
  pot.add(nearGrass)

  let form: PlantForm | null = null
  let plantId: string | null = null
  let shown = false
  // nothing is drawn until the model's pieces are in and the camera has been placed, so no half-built frame shows
  let loaded = false
  let stageAt = 0
  let seedAt = 0
  let growth = 1
  let width = 1
  let height = 1
  let raf = 0
  let disposed = false
  const timer = new Timer()
  const up = new Vector3()

  function resize() {
    width = Math.max(1, stage.clientWidth)
    height = Math.max(1, stage.clientHeight)
    renderer.setSize(width, height, false)
    composer.setSize(width, height)
    camera.aspect = width / height
    // on a wide screen the panel covers the right of the view, so the plant sits in the middle of what is left
    camera.setViewOffset(width, height, width >= 1024 ? 80 : 0, 0, width, height)
    camera.updateProjectionMatrix()
    frame()
  }

  // a three-quarter view that fits the plant, and its pot, whatever size it has grown to; the ring around it may be cut off, unless it is all there is
  function frame() {
    if (!shown || !loaded) return
    plant.scale.setScalar(1)
    const box = new Box3().setFromObject(plant)
    if (form === 'pot') for (const part of pot.children) if (part !== nearGrass) box.expandByObject(part)
    if (!model) for (const part of ring.children) box.expandByObject(part)
    if (box.isEmpty()) return
    const extent = box.getSize(new Vector3())
    const lookAt = box.getCenter(new Vector3())
    const tilt = MathUtils.degToRad(CAMERA_TILT)
    const turn = MathUtils.degToRad(CAMERA_TURN)
    const seenHeight = extent.y * Math.cos(tilt) + extent.z * Math.sin(tilt)
    const seenWidth = Math.hypot(extent.x, extent.z)
    // the plant takes about half the height of the view, with sky above it; a small plant is seen from no closer than a couple of metres
    const vertical = seenHeight / 2 / Math.tan(MathUtils.degToRad(camera.fov / 2)) / 0.5
    const horizontal = seenWidth / 2 / Math.tan(Math.atan(Math.tan(MathUtils.degToRad(camera.fov / 2)) * camera.aspect)) / 0.6
    const dist = Math.max(2.4, vertical, horizontal) + seenWidth / 4
    lookAt.y += extent.y * 0.1
    // the haze starts beyond the plant, however far back the camera has to stand for it
    fog.near = dist + 6
    fog.far = dist + 40
    camera.position.set(lookAt.x - Math.sin(turn) * dist * Math.cos(tilt), lookAt.y + dist * Math.sin(tilt), lookAt.z + Math.cos(turn) * dist * Math.cos(tilt))
    camera.lookAt(lookAt)
    camera.updateMatrixWorld()
    seasons.setUp(up.set(0, 1, 0).transformDirection(camera.matrixWorldInverse))
  }

  // the plant is rebuilt for its form and stage, or taken away
  function build() {
    model?.dispose()
    model = null
    plant.clear()
    leaves.splice(0, leaves.length, grass, nearGrass)
    if (!form || !plantId) return
    model = buildPlant(plantId, form, stageAt, seedAt, anisotropy, seasons)
    ;(model.leaves.material as MeshStandardMaterial).depthWrite = false
    model.leaves.layers.enable(LEAF_LAYER)
    leaves.push(model.leaves)
    plant.add(model.wood, model.leaves)
    if (model.flowers) plant.add(model.flowers)
  }

  function layout() {
    if (!shown) return
    ring.visible = form !== 'pot'
    pot.visible = form === 'pot'
    plant.position.y = form === 'pot' ? POT_MIX : 0
    frame()
  }

  function draw(now: number) {
    raf = 0
    timer.update(now)
    const dt = Math.min(0.05, timer.getDelta())
    if (growth < 1) {
      growth = reduced ? 1 : Math.min(1, growth + dt / GROW_S)
      const t = growth
      plant.scale.setScalar(1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2))
    } else plant.scale.setScalar(1)
    if (!reduced) seasons.setWind(BREEZE, timer.getElapsed())
    composer.render()
    if (!disposed && !document.hidden && shown && loaded) raf = requestAnimationFrame(draw)
  }

  function schedule() {
    if (!raf && !disposed && !document.hidden && shown && loaded) raf = requestAnimationFrame(draw)
  }

  const observer = new ResizeObserver(resize)
  observer.observe(stage)
  document.addEventListener('visibilitychange', schedule)

  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  loader.load(
    MODEL_URL,
    (gltf) => {
      if (disposed) return
      const root = gltf.scene
      const byName = (name: string) => root.getObjectByName(name) as Mesh | undefined
      // the pot and the ring take their finish while they are still in the model, where the styling finds them by name
      styleTutorial(root)
      const take = (into: Group, names: string[], offset: Vector3) => {
        for (const name of names) {
          const mesh = byName(name)!
          mesh.position.add(offset)
          into.add(mesh)
        }
      }
      take(ring, RING_PARTS, at(SPOT).negate())
      take(pot, POT_PARTS, new Vector3())
      for (const part of [ring, pot])
        part.traverse((object) => {
          if (!(object instanceof Mesh) || object === nearGrass) return
          object.castShadow = true
          object.receiveShadow = true
        })
      loaded = true
      season()
      layout()
      resize()
      schedule()
    },
    undefined,
    () => !disposed && onFail(),
  )

  return {
    show(next, nextStage, nextSeed) {
      const nextForm = next?.form ?? null
      const nextId = next?.id ?? null
      const changed = !shown || nextForm !== form || nextId !== plantId || nextStage !== stageAt || nextSeed !== seedAt
      shown = true
      form = nextForm
      plantId = nextId
      stageAt = nextStage
      seedAt = nextSeed
      if (changed) {
        growth = 0
        build()
      }
      layout()
      schedule()
    },
    dispose() {
      disposed = true
      cancelAnimationFrame(raf)
      observer.disconnect()
      document.removeEventListener('visibilitychange', schedule)
      model?.dispose()
      plant.clear()
      scene.traverse((object: Object3D) => {
        if (!(object instanceof Mesh)) return
        object.geometry.dispose()
        for (const material of [object.material].flat() as Material[]) {
          for (const value of Object.values(material)) if (value && typeof value === 'object' && 'isTexture' in value) value.dispose()
          material.dispose()
        }
        object.customDepthMaterial?.dispose()
      })
      composer.dispose()
      paint.dispose()
      target.dispose()
      renderer.dispose()
    },
  }
}
