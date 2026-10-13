import {
  Box3,
  BoxGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Fog,
  Group,
  HalfFloatType,
  HemisphereLight,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NeutralToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  Raycaster,
  Scene,
  Timer,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  WebGLRenderer,
} from 'three'
import type { Material, Object3D } from 'three'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'

import type { PlantMethod } from '@/data/plantGuide'
import { LEAF_LAYER, LeavesFirstPass } from '@/library/garden/leavesFirst'
import { magpie } from '@/library/garden/bird'
import { SummerFountain } from '@/library/garden/fountain'
import { PaintPass } from '@/library/garden/paintPass'
import { Seasons } from '@/library/garden/season'
import type { SeasonTargets } from '@/library/garden/season'
import { Walkthrough } from '@/library/garden/walkthrough'
import { PLANTED_SIZE } from '@/library/garden/plantedSize'
import type { HowState } from '@/library/garden/walkthrough'
import type { PlantForm } from '@/library/planted'
import type { GardenSpace } from '@/types'

type GardenSpot = 'what' | 'when' | 'how' | 'council' | 'guide'
export type GardenTarget = GardenSpot | GardenSpace
export type GardenView = 'what' | 'what-bed' | 'what-plot' | 'what-pots' | 'when' | 'how-ground' | 'how-pot' | 'council' | 'guide'

// a plant the reader has put in, drawn at its stage of growth without any animation
interface PlantedView {
  form: PlantForm
  stage: number
}

interface GardenInsets {
  top: number
  left: number
  right: number
  bottom: number
}

interface GardenEvents {
  onProgress: (share: number) => void
  onReady: () => void
  onFail: () => void
  onHover: (target: GardenTarget | null) => void
  onPick: (target: GardenTarget) => void
}

export interface Garden {
  setLabels: (labels: Map<GardenTarget, HTMLElement>) => void
  setView: (view: GardenView | null, insets: GardenInsets) => void
  setZones: (on: boolean) => void
  setHover: (target: GardenTarget | null) => void
  setSpace: (space: GardenSpace | null) => void
  setMonth: (month: number) => void
  setHow: (how: HowState | null) => void
  setPlanted: (planted: PlantedView | null) => void
  growSeedling: () => void
  dispose: () => void
}

type Triple = readonly [number, number, number]

// labels keep at least this far from the stage's left and right edges
const LABEL_MARGIN = 8
const MODEL_URL = `${import.meta.env.BASE_URL}garden/garden.glb`
const LEAF = new Color('#3e9a63')
// the wash and outline over a planting zone
const ZONE = new Color('#62d47a')
const ZONES: readonly GardenSpace[] = ['bed', 'plot', 'pots']
const SPOTS: readonly GardenSpot[] = ['what', 'when', 'how', 'council', 'guide']

// the model uses Blender axes in metres: x east to west, y north to south, z up
const at = ([x, y, z]: Triple) => new Vector3(x, z, -y)

const ANCHORS: Record<GardenTarget, Triple> = {
  what: [10.8, 3.3, 0.5],
  how: [12.9, 2.8, 1.05],
  when: [2.15, 13.96, 2.25],
  council: [19.6, 9.0, 2.95],
  guide: [6.13, 12.35, 0.85],
  bed: [3.1, 9.7, 1.3],
  plot: [15.35, 5.2, 1.2],
  pots: [10.25, 14.85, 4.3],
}

// the chosen framing sits 26.5 m back at 1440 by 900; narrower screens move back until every hotspot fits
const FRAME_DIST = 26.5
const FIT_POINTS = Object.values(ANCHORS).map(at)
const BASE = { target: at([8.3, 10.1, 1.5]), turn: 19, elev: 37.5 }
// portrait screens frame the yard by the house; the street tree and the side plot have their own close-ups
const PORTRAIT = {
  target: at([7.6, 8.8, 1.5]),
  points: [ANCHORS.what, ANCHORS.how, ANCHORS.when, ANCHORS.pots, ANCHORS.bed].map(at),
}

// a step view either fits its points beside the panel or uses a share of the overview distance
type ViewSpec = { target: Triple; elev: number } & ({ share: number } | { fit: readonly Vector3[] })
const VIEWS: Record<GardenView, ViewSpec> = {
  what: { target: [9.8, 9.6, 1.8], elev: 39, fit: [ANCHORS.bed, ANCHORS.plot, ANCHORS.pots, ANCHORS.what].map(at) },
  // a chosen space pulls the camera in over that space alone
  'what-bed': { target: [6.7, 7.0, 0.5], elev: 50, fit: [at([0.6, 0.6, 0]), at([12.9, 0.6, 0]), at([12.9, 13.7, 0]), at([0.6, 13.7, 0])] },
  'what-plot': { target: [15.3, 8.0, 0.8], share: 0.58, elev: 44 },
  'what-pots': { target: [10.25, 14.85, 3.6], share: 0.48, elev: 34 },
  when: { target: [2.4, 13.6, 1.7], share: 0.42, elev: 30 },
  'how-ground': { target: [10.8, 3.4, 0.25], share: 0.27, elev: 48 },
  'how-pot': { target: [9.75, 15.0, 3.65], share: 0.23, elev: 38 },
  council: { target: [19.4, 9.0, 1.3], share: 0.52, elev: 38 },
  guide: { target: [6.1, 12.3, 0.8], share: 0.36, elev: 40 },
}

// some steps of the walkthrough pull the camera in on the detail they explain
const HOW_VIEWS: Record<PlantMethod, Partial<Record<number, ViewSpec>>> = {
  ground: {
    2: { target: [9.9, 3.9, 0.4], share: 0.16, elev: 42 },
    3: { target: [10.8, 3.25, 0.2], share: 0.19, elev: 46 },
    7: { target: [10.8, 3.4, 0.45], share: 0.2, elev: 36 },
  },
  pot: {
    0: { target: [9.6, 15.3, 3.4], share: 0.14, elev: 52 },
    2: { target: [9.6, 15.3, 3.5], share: 0.14, elev: 40 },
  },
}

const SPOT_MESHES: Record<GardenSpot, readonly string[]> = {
  what: ['Spot', 'SpotRim', 'Spot_plug', 'PitLid_spot', 'PitLid_spotrim', 'PitLid_plug'],
  how: ['Tools'],
  when: ['CalendarBack', 'CalendarFace'],
  council: ['StreetTree_frame', 'StreetTree_leaves', 'StreetTree_mulch'],
  guide: ['Book', 'BookPages'],
}

// how far each kind of foliage looks for shadow outside its own clump
const SHADOW_LIFT: Record<string, number> = {
  leaf_tree: 0.9,
  leaf_blossom: 0.7,
  leaf_far: 1.0,
  leaf_screen: 0.9,
  leaf_ground: 0.15,
  leaf_silver: 0.3,
  leaf_jasmine: 0.25,
  leaf_street: 0.8,
}
// flat ground pieces, the low edging, the marks and the water only receive shadows
const FLAT = new Set([
  'Neighbours', 'Lawn', 'Beds', 'Patio', 'Gravel', 'Water', 'WaterBath', 'Verge', 'Footpath', 'FootpathFar', 'Road',
  'Channel', 'ChannelFar', 'Spot', 'SpotRim', 'Spot_plug', 'StreetTree_mulch', 'leaf_fallen', 'Edging', 'PondBank',
  'Backfill_top', 'Backfill_cut', 'Rootball_cut', 'Wet', 'Mulch_bed', 'Water_stream', 'Saucer_water',
])

// month board by the back door: twelve chalk cells, three across
const BOARD = { x0: 1.75, x1: 2.55, z0: 1.15, z1: 2.15 }
const RING_BUILT_AT = 8
function monthCell(index: number): Vector2 {
  const row = Math.floor(index / 3)
  const col = index % 3
  const k = 0.8 / 512
  const px = 49 + col * 138 + 69
  const py = 49 + row * 135.5 + 67.75
  return new Vector2((BOARD.x0 + BOARD.x1) / 2 + (px - 256) * k, (BOARD.z0 + BOARD.z1) / 2 - (py - 320) * k)
}

// birds cross the yard now and then; they are only atmosphere and never clickable
const FLIGHT = new CatmullRomCurve3([at([-12, 1, 9]), at([0, 4, 9.5]), at([8, 6, 10]), at([16, 8, 10.5]), at([28, 11, 11.5])])
const FLIGHT_SECONDS = 7.5
// a family of magpies: the father leads, the mother flies close beside him and the chick tucks in behind and below
const FLOCK = [new Vector3(0, 0, 0), new Vector3(-0.7, -0.15, 0.6), new Vector3(-0.45, -0.4, 0.2)]
const BIRD_SIZE = [0.58, 0.5, 0.3]

const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt)
const wrapMonth = (month: number) => ((((month - 1) % 12) + 12) % 12) + 1

export function createGarden(stage: HTMLElement, canvas: HTMLCanvasElement, sky: HTMLCanvasElement, events: GardenEvents): Garden {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const touch = window.matchMedia('(hover: none)').matches

  let renderer: WebGLRenderer
  let skyRenderer: WebGLRenderer
  try {
    renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
    // the birds draw on a clear canvas above the page, so nothing on the page can cover them
    skyRenderer = new WebGLRenderer({ canvas: sky, alpha: true, antialias: true })
  } catch {
    events.onFail()
    return { setLabels() {}, setView() {}, setZones() {}, setHover() {}, setSpace() {}, setMonth() {}, setHow() {}, setPlanted() {}, growSeedling() {}, dispose() {} }
  }
  // every frame draws at the screen's own resolution, so the strokes always look the same
  const pixelRatio = Math.min(window.devicePixelRatio, 2)
  renderer.setPixelRatio(pixelRatio)
  skyRenderer.setPixelRatio(pixelRatio)
  skyRenderer.setClearColor(0, 0)
  skyRenderer.toneMapping = NeutralToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  renderer.shadowMap.autoUpdate = false

  const scene = new Scene()
  const background = new Color()
  const fog = new Fog(0xffffff, 40, 110)
  scene.background = background
  scene.fog = fog
  const camera = new PerspectiveCamera(34, 1, 0.5, 300)

  const hemi = new HemisphereLight()
  const sun = new DirectionalLight()
  const fill = new DirectionalLight()
  const centre = BASE.target.clone()
  sun.target.position.copy(centre)
  fill.target = sun.target
  sun.castShadow = true
  sun.shadow.mapSize.setScalar(touch ? 2048 : 3072)
  Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 110 })
  sun.shadow.bias = -0.0005
  sun.shadow.normalBias = 0.04
  sun.shadow.radius = 4
  sun.shadow.intensity = 0.92
  scene.add(hemi, sun, sun.target, fill)
  const skyScene = new Scene()
  skyScene.fog = fog
  const skyHemi = new HemisphereLight()
  const skySun = new DirectionalLight()
  skySun.target.position.copy(centre)
  skyScene.add(skyHemi, skySun, skySun.target)

  const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType })
  const composer = new EffectComposer(renderer, target)
  const paint = new PaintPass(pixelRatio)
  const leaves: Mesh[] = []
  composer.addPass(new LeavesFirstPass(scene, camera, leaves))
  composer.addPass(paint)

  const seasons = new Seasons()
  const ground: MeshStandardMaterial[] = []
  const seasonTargets: SeasonTargets = { fog, background, renderer, sun, hemi, fill, centre, paint, ground }

  // camera: a fixed three-quarter view; steps move it closer and the panel shifts it aside
  const cam = { target: BASE.target.clone(), dist: 30, elev: BASE.elev, shiftX: 0, shiftY: 0 }
  const goal = { target: BASE.target.clone(), dist: 30, elev: BASE.elev, shiftX: 0, shiftY: 0 }
  let view: GardenView | null = null
  let insets: GardenInsets = { top: 0, left: 0, right: 0, bottom: 0 }
  // the open step of the planting walkthrough, which some views follow
  let how: HowState | null = null
  let walk: Walkthrough | null = null
  let fountain: SummerFountain | null = null
  const home = { target: BASE.target.clone(), dist: 30, slide: 0 }
  let width = 1
  let height = 1
  const parallax = { x: 0, y: 0, goalX: 0, goalY: 0 }
  const up = new Vector3()

  function place(lookAt: Vector3, turnDeg: number, elev: number, dist: number) {
    const turn = MathUtils.degToRad(turnDeg)
    const tilt = MathUtils.degToRad(elev)
    camera.position.set(
      lookAt.x - Math.sin(turn) * dist * Math.cos(tilt),
      lookAt.y + dist * Math.sin(tilt),
      lookAt.z + Math.cos(turn) * dist * Math.cos(tilt),
    )
    camera.lookAt(lookAt)
  }

  // camera distance that fits the points in the area the nav bar and the panel leave clear
  function fitPoints(points: readonly Vector3[], target: Vector3, elev: number, clear: GardenInsets): number {
    camera.clearViewOffset()
    camera.updateProjectionMatrix()
    const v = new Vector3()
    const spanX = (1 - (clear.left + clear.right) / width) * (width < 768 ? 0.84 : 0.86)
    const spanY = Math.max(0.15, 1 - (clear.top + clear.bottom) / height) * 0.8
    let dist = FRAME_DIST
    for (let i = 0; i < 6; i += 1) {
      place(target, BASE.turn, elev, dist)
      camera.updateMatrixWorld()
      let mx = 0
      let my = 0
      for (const p of points) {
        v.copy(p).project(camera)
        mx = Math.max(mx, Math.abs(v.x))
        my = Math.max(my, Math.abs(v.y))
      }
      dist *= Math.max(mx / spanX, my / spanY)
    }
    return dist
  }

  // the view with no step open, never closer than the chosen framing
  function frameHome() {
    const portrait = height > width
    const points = portrait ? PORTRAIT.points : FIT_POINTS
    home.target.copy(portrait ? PORTRAIT.target : BASE.target)
    const clear = { top: insets.top, left: 0, right: 0, bottom: view ? 0 : insets.bottom }
    home.dist = Math.max(FRAME_DIST, fitPoints(points, home.target, BASE.elev, clear))
    // slide the garden right of the step card, backing off only if the far side would leave the screen
    home.slide = 0
    for (let i = 0; i < 8 && insets.left > 0; i += 1) {
      const [low, high] = spread(points, home.target, home.dist)
      home.slide = Math.max(0, insets.left - low)
      if (high + home.slide <= width * 0.97) break
      home.dist *= 1.05
    }
  }

  // screen x of the leftmost and rightmost points, seen from the home angle
  function spread(points: readonly Vector3[], target: Vector3, dist: number): [number, number] {
    camera.clearViewOffset()
    camera.updateProjectionMatrix()
    place(target, BASE.turn, BASE.elev, dist)
    camera.updateMatrixWorld()
    const v = new Vector3()
    let low = width
    let high = 0
    for (const p of points) {
      const x = ((v.copy(p).project(camera).x + 1) / 2) * width
      low = Math.min(low, x)
      high = Math.max(high, x)
    }
    return [low, high]
  }

  function aim() {
    const focus = (how && view?.startsWith('how') ? HOW_VIEWS[how.method][how.step] : undefined) ?? (view ? VIEWS[view] : null)
    goal.target.copy(focus ? at(focus.target) : home.target)
    goal.elev = focus ? focus.elev : BASE.elev
    goal.dist = !focus ? home.dist : 'fit' in focus ? fitPoints(focus.fit, goal.target, focus.elev, insets) : home.dist * focus.share
    goal.shiftX = focus ? (insets.right - insets.left) / 2 : -home.slide
    goal.shiftY = (insets.bottom - insets.top) / 2
  }

  function snap() {
    cam.target.copy(goal.target)
    cam.dist = goal.dist
    cam.elev = goal.elev
    cam.shiftX = goal.shiftX
    cam.shiftY = goal.shiftY
  }

  // hotspots and zones
  interface Hot {
    level: number
    materials: MeshStandardMaterial[]
    proxy: Mesh | null
    anchor: Vector3
  }
  const hots = new Map<GardenTarget, Hot>()
  for (const id of [...SPOTS, ...ZONES]) {
    hots.set(id, { level: 0, materials: [], proxy: null, anchor: at(ANCHORS[id]) })
  }
  const zones = new Map<GardenSpace, { ribbon: MeshBasicMaterial; area: MeshBasicMaterial }>()
  let labels = new Map<GardenTarget, HTMLElement>()
  // each label's chip, where its anchor sits along it (the CSS --ax, as a fraction) and how far it has been slid inside
  const chips = new Map<GardenTarget, { el: HTMLElement; ax: number; shift: number }>()
  let zonesOn = false
  let hoverUI: GardenTarget | null = null
  let hover3D: GardenTarget | null = null
  let chosen: GardenSpace | null = null

  // seasons, the seedling and the planting walkthrough
  let monthNow = new Date().getMonth() + 1
  let monthGoal = monthNow
  let fogNear = fog.near
  let fogFar = fog.far
  let ring: Object3D | null = null
  let ringHome = new Vector3()
  const seedling = new Group()
  let seedGrowth = 0
  let seedGoal = 0
  let planted: PlantedView | null = null

  // birds: a flight runs from 0 to 1, and is -1 between flights
  const birds = FLOCK.map(() => magpie())
  birds.forEach((bird, i) => {
    bird.group.scale.setScalar(BIRD_SIZE[i])
    skyScene.add(bird.group)
  })
  const ahead = new Vector3()
  let flight = -1
  let flightTimer = 0
  // a breeze blows while the pointer is over the garden
  let wind = 0
  let windGoal = 0
  // the shadows get one more update once the walkthrough's parts have settled
  let walkMoved = false

  let ready = false
  let disposed = false
  let dirty = true
  let raf = 0
  const timer = new Timer()

  function invalidate() {
    dirty = true
    schedule()
  }

  function schedule() {
    if (!disposed && ready && !raf && !document.hidden) raf = requestAnimationFrame(frame)
  }

  function resize() {
    width = Math.max(1, stage.clientWidth)
    height = Math.max(1, stage.clientHeight)
    measureChips()
    renderer.setSize(width, height, false)
    skyRenderer.setSize(width, height, false)
    composer.setSize(width, height)
    camera.aspect = width / height
    frameHome()
    aim()
    if (reduced || !ready) snap()
    invalidate()
  }

  // the chips are read once per layout, since their --ax changes with the screen's orientation
  function measureChips() {
    chips.clear()
    for (const [id, el] of labels) {
      const chip = el.querySelector<HTMLElement>('.garden-chip')
      if (chip) chips.set(id, { el: chip, ax: parseFloat(getComputedStyle(chip).getPropertyValue('--ax')) / 100 || 0.5, shift: 0 })
    }
  }

  function updateLabels() {
    camera.updateMatrixWorld()
    const v = new Vector3()
    // all reads first, then all writes, so the browser lays the page out once
    const placed = []
    for (const [id, el] of labels) {
      v.copy(hots.get(id)!.anchor).project(camera)
      const x = ((v.x + 1) / 2) * width
      const chip = chips.get(id)
      let shift = 0
      if (chip) {
        // a label whose anchor sits near the edge of the stage (the street tree on a phone) slides back inside
        const chipWidth = chip.el.offsetWidth
        const left = x - chip.ax * chipWidth
        shift = Math.min(Math.max(left, LABEL_MARGIN), width - LABEL_MARGIN - chipWidth) - left
      }
      placed.push({ el, x, y: ((1 - v.y) / 2) * height, behind: v.z > 1, chip, shift })
    }
    for (const { el, x, y, behind, chip, shift } of placed) {
      el.style.transform = `translate3d(${x}px, ${y}px, 0)`
      // a point behind the camera would project mirrored
      el.style.visibility = behind ? 'hidden' : ''
      if (chip && chip.shift !== shift) {
        chip.shift = shift
        chip.el.style.setProperty('--shift', `${shift}px`)
      }
    }
  }

  // eases everything towards its goal; returns true while anything still moves
  function step(dt: number): boolean {
    let moving = false
    const k = reduced ? 1 : ease(4.5, dt)

    if (!touch && !reduced) {
      parallax.x += (parallax.goalX - parallax.x) * ease(3, dt)
      parallax.y += (parallax.goalY - parallax.y) * ease(3, dt)
      if (Math.abs(parallax.goalX - parallax.x) + Math.abs(parallax.goalY - parallax.y) > 0.002) moving = true
    }

    cam.target.lerp(goal.target, k)
    cam.dist += (goal.dist - cam.dist) * k
    cam.elev += (goal.elev - cam.elev) * k
    cam.shiftX += (goal.shiftX - cam.shiftX) * k
    cam.shiftY += (goal.shiftY - cam.shiftY) * k
    const off =
      cam.target.distanceTo(goal.target) + Math.abs(goal.dist - cam.dist) + Math.abs(goal.elev - cam.elev) * 0.1 +
      (Math.abs(goal.shiftX - cam.shiftX) + Math.abs(goal.shiftY - cam.shiftY)) * 0.01
    if (off > 0.002) moving = true
    else snap()
    place(cam.target, BASE.turn + 3 * parallax.x, cam.elev - 1.5 * parallax.y, cam.dist)
    if (Math.abs(cam.shiftX) > 0.5 || Math.abs(cam.shiftY) > 0.5) camera.setViewOffset(width, height, cam.shiftX, cam.shiftY, width, height)
    else camera.clearViewOffset()
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    seasons.setUp(up.set(0, 1, 0).transformDirection(camera.matrixWorldInverse))

    // the month moves the short way round the year
    let delta = monthGoal - monthNow
    if (delta > 6) delta -= 12
    if (delta < -6) delta += 12
    if (Math.abs(delta) > 0.002) {
      monthNow = wrapMonth(reduced ? monthGoal : monthNow + delta * ease(2.2, dt))
      applySeason()
      moving = true
    } else if (monthNow !== monthGoal) {
      monthNow = monthGoal
      applySeason()
    }
    // the haze is set for the chosen framing, so it moves back with the camera
    const back = Math.max(0, cam.dist - FRAME_DIST)
    fog.near = fogNear + back
    fog.far = fogFar + back

    for (const [id, hot] of hots) {
      const zone = ZONES.includes(id as GardenSpace)
      const pointed = hoverUI === id || hover3D === id
      // once a space is chosen, only it stays lit; the others come back under the pointer
      const wanted = zone
        ? !zonesOn ? 0 : pointed || chosen === id ? 1 : chosen ? 0 : 0.4
        : pointed
          ? 1
          : view?.startsWith(id) ? 0.6 : 0
      const next = reduced ? wanted : hot.level + (wanted - hot.level) * ease(10, dt)
      if (Math.abs(next - wanted) > 0.002) moving = true
      hot.level = Math.abs(next - wanted) > 0.002 ? next : wanted
      for (const m of hot.materials) m.emissiveIntensity = 0.42 * hot.level
      const parts = zones.get(id as GardenSpace)
      if (parts) {
        parts.ribbon.opacity = hot.level
        parts.area.opacity = 0.4 * hot.level
      }
    }

    if (seedGrowth !== seedGoal) {
      seedGrowth = reduced ? seedGoal : Math.min(seedGoal, seedGrowth + dt / 1.1)
      const t = seedGrowth
      const s = 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2)
      seedling.scale.setScalar(Math.max(0.001, s))
      // the shadow catches up once, when the seedling has grown
      if (seedGrowth === seedGoal) renderer.shadowMap.needsUpdate = true
      moving = true
    }
    if (walk?.step(dt)) {
      moving = true
      // the shadows keep up with the moving parts
      renderer.shadowMap.needsUpdate = true
    } else if (walkMoved) {
      walkMoved = false
      renderer.shadowMap.needsUpdate = true
    }

    if (wind !== windGoal || wind > 0) {
      wind += (windGoal - wind) * ease(2.2, dt)
      if (Math.abs(windGoal - wind) < 0.004) wind = windGoal
      seasons.setWind(wind, timer.getElapsed())
      if (wind > 0) moving = true
    }

    if (fountain?.step(dt, camera)) moving = true

    // an open step sends the birds away
    if (flight >= 0) {
      flight = view ? 1 : flight + dt / FLIGHT_SECONDS
      if (flight >= 1) {
        flight = -1
        for (const bird of birds) bird.group.visible = false
        skyRenderer.clear()
        planFlight(16000 + Math.random() * 12000)
      } else {
        const time = timer.getElapsed()
        birds.forEach((bird, i) => {
          const u = MathUtils.clamp(flight - i * 0.025, 0, 0.99)
          FLIGHT.getPointAt(u, bird.group.position).add(FLOCK[i])
          bird.group.position.y += Math.sin(time * 2 + i) * 0.15
          FLIGHT.getPointAt(Math.min(1, u + 0.01), ahead).add(FLOCK[i])
          bird.group.lookAt(ahead)
          // the chick beats its wings faster
          for (const wing of bird.wings) wing.rotation.z = Math.sin(time * (i === 2 ? 21 : 14) + i * 1.3) * 0.65
        })
        moving = true
      }
    }
    return moving
  }

  function planFlight(delay: number) {
    window.clearTimeout(flightTimer)
    if (reduced) return
    flightTimer = window.setTimeout(() => {
      if (view || document.hidden) return planFlight(4000)
      flight = 0
      for (const bird of birds) bird.group.visible = true
      invalidate()
    }, delay)
  }

  function frame(now: number) {
    raf = 0
    timer.update(now)
    const delta = timer.getDelta()
    const moving = step(Math.min(delta, 0.05))
    if (moving) dirty = true
    if (dirty) {
      composer.render()
      dirty = false
    }
    if (flight >= 0) {
      skyHemi.color.copy(hemi.color)
      skyHemi.groundColor.copy(hemi.groundColor)
      skyHemi.intensity = hemi.intensity
      skySun.color.copy(sun.color)
      skySun.intensity = sun.intensity
      skySun.position.copy(sun.position)
      skyRenderer.toneMappingExposure = renderer.toneMappingExposure
      skyRenderer.render(skyScene, camera)
    }
    updateLabels()
    if (moving) schedule()
  }

  // pointer: hover and click in the garden, plus a small parallax
  const raycaster = new Raycaster()
  const pointer = new Vector2()
  let downAt: [number, number] | null = null

  function pick(event: PointerEvent): GardenTarget | null {
    // nothing is clickable while the planting walkthrough plays, so a stray click cannot cut it short
    if (how) return null
    const rect = canvas.getBoundingClientRect()
    pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1)
    raycaster.setFromCamera(pointer, camera)
    const targets: Mesh[] = []
    for (const [id, hot] of hots) {
      if (!hot.proxy) continue
      if (ZONES.includes(id as GardenSpace) && !zonesOn) continue
      targets.push(hot.proxy)
    }
    const hit = raycaster.intersectObjects(targets, false)[0]
    return hit ? (hit.object.userData.target as GardenTarget) : null
  }

  function setHover3D(id: GardenTarget | null) {
    if (id === hover3D) return
    hover3D = id
    canvas.style.cursor = id ? 'pointer' : ''
    events.onHover(id)
    invalidate()
  }

  const onStageMove = (event: PointerEvent) => {
    if (touch || reduced || event.pointerType !== 'mouse') return
    const rect = stage.getBoundingClientRect()
    parallax.goalX = ((event.clientX - rect.left) / rect.width) * 2 - 1
    parallax.goalY = ((event.clientY - rect.top) / rect.height) * 2 - 1
    windGoal = 1
    schedule()
  }
  const onStageLeave = () => {
    parallax.goalX = 0
    parallax.goalY = 0
    windGoal = 0
    setHover3D(null)
    schedule()
  }
  const onCanvasMove = (event: PointerEvent) => {
    if (ready && event.pointerType === 'mouse') setHover3D(pick(event))
  }
  const onCanvasDown = (event: PointerEvent) => {
    downAt = [event.clientX, event.clientY]
  }
  const onCanvasUp = (event: PointerEvent) => {
    if (!ready || !downAt || Math.hypot(event.clientX - downAt[0], event.clientY - downAt[1]) > 8) return
    downAt = null
    const id = pick(event)
    if (id) events.onPick(id)
  }
  stage.addEventListener('pointermove', onStageMove)
  stage.addEventListener('pointerleave', onStageLeave)
  canvas.addEventListener('pointermove', onCanvasMove)
  canvas.addEventListener('pointerdown', onCanvasDown)
  canvas.addEventListener('pointerup', onCanvasUp)
  const observer = new ResizeObserver(resize)
  observer.observe(stage)
  document.addEventListener('visibilitychange', schedule)

  // load the model, wire its parts, then draw once everything has compiled
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  loader.load(
    MODEL_URL,
    async (gltf) => {
      if (disposed) return
      const root = gltf.scene
      const byName = (name: string) => root.getObjectByName(name) as Mesh | undefined

      // the sapling is built at the origin with its base at the pivot, so it grows from the ground and the walkthrough can carry it
      seedling.position.copy(at([10.8, 3.3, 0.056]))
      root.add(seedling)
      for (const name of ['Sapling', 'SaplingTrunk']) seedling.add(byName(name)!)
      // hotspot parts get their own materials so only they light up
      for (const id of SPOTS) {
        const hot = hots.get(id)!
        const clones = new Map<Material, MeshStandardMaterial>()
        const box = new Box3()
        for (const name of SPOT_MESHES[id]) {
          const mesh = byName(name)!
          const original = mesh.material as MeshStandardMaterial
          if (!clones.has(original)) {
            const copy = original.clone()
            copy.emissive = LEAF.clone()
            copy.emissiveIntensity = 0
            clones.set(original, copy)
            hot.materials.push(copy)
          }
          mesh.material = clones.get(original)!
          if (!name.startsWith('PitLid')) box.expandByObject(mesh)
        }
        const size = box.getSize(new Vector3()).addScalar(0.4)
        const geometry = id === 'what' ? new CylinderGeometry(0.85, 0.85, 0.7, 16) : new BoxGeometry(size.x, size.y, size.z)
        const proxy = new Mesh(geometry, new MeshBasicMaterial())
        box.getCenter(proxy.position)
        if (id === 'what') proxy.position.y = 0.35
        proxy.visible = false
        proxy.userData.target = id
        scene.add(proxy)
        hot.proxy = proxy
      }

      // each space gets a wash over its ground and an outline drawn over the plants, so the whole shape reads
      for (const space of ZONES) {
        const tint = (depthTest: boolean) => new MeshBasicMaterial({ color: ZONE, transparent: true, opacity: 0, depthWrite: false, depthTest, side: DoubleSide })
        const parts = { ribbon: tint(false), area: tint(true) }
        const ribbon = byName(`Zone_${space}`)!
        const area = byName(`ZoneHit_${space}`)!
        ribbon.material = parts.ribbon
        area.material = parts.area
        ribbon.renderOrder = 2
        area.renderOrder = 1
        area.userData.target = space
        zones.set(space, parts)
        hots.get(space)!.proxy = area
      }

      root.traverse((object) => {
        if (!(object instanceof Mesh)) return
        const name = object.name
        // the lawn and the beds come out of the build as Lawn.001 and Beds.001
        object.castShadow = !FLAT.has(name.replace(/\.\d+$/, '')) && !name.startsWith('PitLid') && !name.startsWith('Zone')
        // the pit is a cutaway: keep its walls lit so the soil layers read; the marks are drawn on
        object.receiveShadow = !name.startsWith('Pit_') && !name.startsWith('Mark_')
        const material = object.material as MeshStandardMaterial
        // the street tree and the sapling are hotspots, so they stay clear of snow
        const snows = !name.startsWith('StreetTree') && !name.startsWith('Sapling')
        if (material.name.startsWith('leaf_')) {
          // the loader treats these as blended; cut them out instead
          material.alphaTest = 0.5
          material.transparent = false
          material.side = DoubleSide
          material.roughness = 0.85
          seasons.foliage(object, SHADOW_LIFT[material.name] ?? 0.45, snows)
        }
        if (material.name === 'grass') {
          material.side = DoubleSide
          seasons.foliage(object, 0.1, snows)
        }
        if (material.name === 'house_roof' || material.name === 'paling' || material.name === 'rail') seasons.snow(material, 0)
        // the same drifts run on from the lawn over the beds and the gravel, and bury the steel edging between them
        if (material.name === 'mulch' || material.name === 'gravel') seasons.snow(material, 1)
        if (material.name === 'edging') seasons.snow(material, 1, true)
        // leaves get their depth from the first pass, so the shading pass can skip hidden cards early
        if (object.customDepthMaterial) {
          material.depthWrite = false
          object.layers.enable(LEAF_LAYER)
          leaves.push(object)
        }
        if (material.name === 'calendar_month') {
          material.alphaTest = 0.4
          material.transparent = false
          material.depthWrite = true
        }
        if (material.name === 'lawn' || material.name === 'verge') {
          ground.push(material)
          seasons.snow(material, 1)
        }
      })

      ring = byName('CalendarMonth')!
      ringHome = ring.position.clone()

      walk = new Walkthrough(root, seedling, leaves, reduced)
      const bath = byName('WaterBath')
      if (bath) {
        fountain = new SummerFountain(bath, reduced)
        fountain.setMonth(monthGoal)
      }
      layout()

      scene.add(root)
      placeRing()
      applySeason()
      resize()
      snap()
      // parts that show later compile now, so their first frame does not stall
      const later: Object3D[] = []
      root.traverse((object) => {
        if (!object.visible) later.push(object)
      })
      for (const part of later) part.visible = true
      for (const bird of birds) bird.group.visible = true
      try {
        await renderer.compileAsync(scene, camera)
        await skyRenderer.compileAsync(skyScene, camera)
      } catch {
        // compiling up front only avoids a stutter; the first frame compiles anything left
      }
      for (const part of later) part.visible = false
      for (const bird of birds) bird.group.visible = false
      if (disposed) return
      ready = true
      invalidate()
      planFlight(3500)
      events.onReady()
    },
    (progress) => {
      if (progress.total) events.onProgress(progress.loaded / progress.total)
    },
    () => {
      if (!disposed) events.onFail()
    },
  )

  function applySeason() {
    seasons.apply(monthNow, seasonTargets)
    fogNear = fog.near
    fogFar = fog.far
    renderer.shadowMap.needsUpdate = true
  }

  function placeRing() {
    if (!ring) return
    const offset = monthCell(Math.round(monthGoal) - 1).sub(monthCell(RING_BUILT_AT))
    ring.position.set(ringHome.x + offset.x, ringHome.y + offset.y, ringHome.z)
  }

  // lays the walkthrough out for the open step; in the ground steps the plant is full size whether or not step 1 found it
  function layout() {
    walk!.apply(how, seedGoal > 0, planted ? (planted.form === 'pot' ? 'pot' : 'spot') : null)
    if (how?.method === 'ground') {
      seedling.scale.setScalar(1)
      seedGrowth = seedGoal
    } else if (seedGoal === 0) seedling.scale.setScalar(0.001)
    if (!how) sizePlanted()
    else walk!.potPlant.scale.setScalar(1)
    walkMoved = true
    renderer.shadowMap.needsUpdate = true
    invalidate()
  }

  // the planted plant keeps its size for its form and stage; the pot plant is the same sapling, scaled in its pot
  function sizePlanted() {
    if (!planted) return
    const size = PLANTED_SIZE[planted.form][planted.stage]
    if (planted.form === 'pot') {
      seedling.scale.setScalar(seedGoal > 0 ? 1 : 0.001)
      walk!.potPlant.scale.setScalar(size[0])
    } else seedling.scale.set(size[0], size[1], size[0])
  }

  return {
    setLabels(next) {
      labels = next
      measureChips()
      if (ready) updateLabels()
    },
    setView(next, nextInsets) {
      view = next
      insets = nextInsets
      frameHome()
      aim()
      if (reduced) snap()
      invalidate()
    },
    setZones(on) {
      zonesOn = on
      invalidate()
    },
    setHover(next) {
      hoverUI = next
      invalidate()
    },
    setSpace(space) {
      chosen = space
      invalidate()
    },
    setMonth(month) {
      monthGoal = month
      fountain?.setMonth(month)
      placeRing()
      invalidate()
    },
    setHow(next) {
      if (next?.method === how?.method && next?.step === how?.step) return
      how = next
      if (walk) layout()
      aim()
      if (reduced) snap()
      invalidate()
    },
    setPlanted(next) {
      planted = next
      if (next && next.form !== 'pot') {
        // the plant is simply there, full stop: no growing in
        seedGoal = 1
        seedGrowth = 1
      }
      if (walk) layout()
    },
    growSeedling() {
      if (seedGoal === 1) return
      seedGoal = 1
      seedGrowth = how?.method === 'ground' || planted ? 1 : 0
      if (walk) layout()
    },
    dispose() {
      disposed = true
      cancelAnimationFrame(raf)
      window.clearTimeout(flightTimer)
      observer.disconnect()
      stage.removeEventListener('pointermove', onStageMove)
      stage.removeEventListener('pointerleave', onStageLeave)
      canvas.removeEventListener('pointermove', onCanvasMove)
      canvas.removeEventListener('pointerdown', onCanvasDown)
      canvas.removeEventListener('pointerup', onCanvasUp)
      document.removeEventListener('visibilitychange', schedule)
      fountain?.dispose()
      for (const root of [scene, skyScene]) {
        root.traverse((object) => {
          if (!(object instanceof Mesh)) return
          object.geometry.dispose()
          for (const material of [object.material].flat() as Material[]) {
            for (const value of Object.values(material)) if (value && typeof value === 'object' && 'isTexture' in value) value.dispose()
            material.dispose()
          }
          object.customDepthMaterial?.dispose()
        })
      }
      composer.dispose()
      paint.dispose()
      target.dispose()
      renderer.dispose()
      skyRenderer.dispose()
    },
  }
}
