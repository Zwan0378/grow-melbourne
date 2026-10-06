import { CatmullRomCurve3, Color, Euler, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Quaternion, Vector3 } from 'three'
import type { Material, Object3D } from 'three'

import type { PlantMethod } from '@/data/plantGuide'
import { cutLawnForPit } from '@/library/garden/pitCutaway'
import { decorateRoots } from '@/library/garden/rootArt'
import { styleTutorial } from '@/library/garden/tutorialArt'

export interface HowState {
  method: PlantMethod
  step: number
}

type Triple = readonly [number, number, number]

// the model uses Blender axes in metres: x east to west, y north to south, z up
const at = ([x, y, z]: Triple) => new Vector3(x, z, -y)
const UP = new Vector3(0, 1, 0)
const ONE = new Vector3(1, 1, 1)

// the planting spot, and ground level there once the hole is filled
const S: Triple = [10.8, 3.3, 0]
const TOP = 0.056
const HOLE_BOTTOM = -0.148
// the nursery pot stands here, then lies here once the plant is out, and the ball rests beside it; all behind the cut
const POT_STAND: Triple = [S[0] - 0.9, S[1] + 0.6, 0]
const POT_LYING: Triple = [S[0] - 1.35, S[1] + 0.75, 0.125]
const BALL_OUT: Triple = [S[0] - 0.95, S[1] + 0.65, 0.2]
// the root ball is 20 cm tall and sits on the floor of its pot
const IN_POT = 0.212
const CAN_HOME: Triple = [12.65, 2.35, 0]

// the balcony pot waits by the door, then moves out from the wall; the nursery pot and the can start beside it
const DECK = 3.16
const BIG_POT_HOME: Triple = [9.6, 15.3, DECK]
const BIG_POT_OUT: Triple = [9.6, 14.55, DECK]
const BIG_POT_MIX = 0.41
const NURSERY_STAND: Triple = [9.15, 15.3, DECK]
const NURSERY_LYING: Triple = [9.0, 15.3, DECK + 0.125]
const CAN_POT_HOME: Triple = [8.5, 14.95, DECK]

// the can pours from this offset beside whatever it waters, tipped 50 degrees and turned to face it; the stream is built for this pose
const POUR = at([0.85, -0.25, 0.35])
const POUR_TURN = new Quaternion().setFromAxisAngle(UP, Math.atan2(0.25, -0.85)).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -Math.PI * (50 / 180)))
const LYING = new Quaternion().setFromEuler(new Euler(Math.PI / 2, -0.5, 0, 'YXZ'))
const STILL = new Quaternion()
// how high a carried thing rises before it travels, so it clears pots, rims and the hole
const LIFT = 0.3
// a move takes this long plus this much per metre, so short moves stay quick and long carries do not rush
const MOVE_BASE_S = 1.2
const MOVE_PER_M = 0.9
const MOVE_MAX_S = 3.2
const FADE_S = 0.65

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (2 - 2 * t) ** 3 / 2)

// scale is only set for parts that grow in; the plant's scale belongs to its growth
interface Pose {
  position: Vector3
  quaternion: Quaternion
  scale?: Vector3
}

// a part that moves between poses: from where its move began to its goal, along an arc when it is carried; home is where it was built
interface Mover {
  object: Object3D
  home: Vector3
  goal: Pose
  from: Pose | null
  curve: CatmullRomCurve3 | null
  t: number
  duration: number
  wait: number
}

// a material fading in once the parts around it have arrived
interface Fade {
  material: Material
  to: number
  transparent: boolean
  t: number
}

const pose = (position: Vector3, quaternion = STILL, scale?: Vector3): Pose => ({ position: position.clone(), quaternion: quaternion.clone(), scale: scale?.clone() })
const samePose = (a: Pose, b: Pose) => a.position.distanceTo(b.position) < 1e-4 && a.quaternion.angleTo(b.quaternion) < 1e-3 && (!b.scale || (!!a.scale && a.scale.distanceTo(b.scale) < 1e-4))

// the planting steps acted out in the garden: parts show and hide, and the moving parts ease to where each step puts them
export class Walkthrough {
  readonly plant: Group
  readonly potPlant = new Group()
  private readonly bigPot = new Group()
  private readonly parts = new Map<string, Object3D>()
  private readonly movers: Mover[] = []
  private fades: Fade[] = []
  private readonly ball: Mesh
  private readonly potBall: Mesh
  private readonly nursery: Mover
  private readonly nurseryPot: Mover
  private readonly can: Mover
  private readonly canPot: Mover
  private readonly water: Object3D
  private readonly waterPot: Object3D
  private readonly plantMover: Mover
  private readonly potPlantMover: Mover
  private readonly bigPotMover: Mover
  private readonly backfillTop: Mover
  private readonly backfillCut: Mover
  private readonly mulch: Mover
  private readonly stakes: Mover
  private readonly reduced: boolean
  private last: HowState | null = null
  private settled = true
  private whenSettled: (() => void) | null = null

  constructor(root: Object3D, plant: Group, leaves: Mesh[], reduced: boolean) {
    this.plant = plant
    this.reduced = reduced
    const take = (name: string) => {
      const object = root.getObjectByName(name)! as Mesh
      this.parts.set(name, object)
      return object
    }
    // the exporter bakes each mesh's offset and scale into its node, so anything that moves hangs from a pivot of its own
    const pivot = (object: Object3D) => {
      const group = new Group()
      root.add(group)
      group.add(object)
      return group
    }
    // a pivot at a point in the yard, for parts built in place that grow or drop in
    const pivotAt = (point: Triple, ...objects: Object3D[]) => {
      const group = new Group()
      group.position.copy(at(point))
      root.add(group)
      for (const object of objects) group.attach(object)
      return group
    }
    for (const name of PARTS) take(name)
    // the cutaway is a diagram: its faces take no light, and the sides sit back from the section
    for (const name of PIT) {
      const mesh = take(name)
      const old = mesh.material as MeshStandardMaterial
      mesh.material = new MeshBasicMaterial({ map: old.map, color: name === 'Pit_back' || name === 'Pit_floor' ? old.color : new Color('#8d7d6c') })
    }
    // the marks read as drawn on, so they take no light
    for (const name of ['Mark_width', 'Mark_pipe']) take(name).material = new MeshBasicMaterial({ vertexColors: true })
    take('Mark_clear').material = new MeshBasicMaterial({ color: '#ff4a3a', transparent: true, opacity: 0.3, depthWrite: false })
    // water is drawn flat and bright, like the marks
    for (const name of ['Water_stream', 'Saucer_water']) take(name).material = new MeshBasicMaterial({ color: '#5fb0f5', transparent: true, opacity: 0.85 })

    cutLawnForPit(root, at(S))
    styleTutorial(root, plant)
    decorateRoots(root)

    // the plant carries its root ball; a second plant goes in the balcony pot
    this.ball = take('Rootball')
    plant.add(this.ball)
    this.potBall = this.ball.clone()
    this.potPlant.add(this.potBall)
    for (const child of [...plant.children]) {
      if (child === this.ball) continue
      const copy = (child as Mesh).clone()
      // the leaves draw their depth first, like every other card
      if (child.customDepthMaterial) {
        copy.customDepthMaterial = child.customDepthMaterial
        leaves.push(copy)
      }
      this.potPlant.add(copy)
    }
    root.add(this.potPlant)
    this.plantMover = this.mover(plant)
    this.potPlantMover = this.mover(this.potPlant)

    const nursery = take('NurseryPot')
    this.nurseryPot = this.mover(pivot(nursery.clone()))
    this.nursery = this.mover(pivot(nursery))
    const can = take('Can')
    this.canPot = this.mover(pivot(can.clone()))
    this.can = this.mover(pivot(can))
    const water = take('Water_stream')
    this.waterPot = pivot(water.clone())
    this.water = pivot(water)

    // the backfill rises from the hole floor, the mulch spreads from the trunk and the stakes drop in
    this.backfillTop = this.mover(pivotAt(S, take('Backfill_top')))
    this.backfillCut = this.mover(pivotAt([S[0], S[1], HOLE_BOTTOM], take('Backfill_cut')))
    this.mulch = this.mover(pivotAt(S, take('Mulch_back'), take('Mulch_bed'), take('Mulch_front'), take('Mulchbed_front')))
    this.stakes = this.mover(pivotAt(S, take('Stakes')))

    for (const name of ['BigPot', 'PotMix', 'Saucer_water']) this.bigPot.add(this.parts.get(name)!)
    root.add(this.bigPot)
    this.bigPotMover = this.mover(this.bigPot)
  }

  private mover(object: Object3D): Mover {
    const mover = { object, home: object.position.clone(), goal: pose(object.position, object.quaternion), from: null, curve: null, t: 0, duration: 0, wait: 0 }
    this.movers.push(mover)
    return mover
  }

  private show(name: string, on: boolean) {
    this.parts.get(name)!.visible = on
  }

  // shows a part by fading it in, so what a step leaves behind does not pop
  private reveal(target: string | Object3D) {
    const object = typeof target === 'string' ? this.parts.get(target)! : target
    object.visible = true
    object.traverse((child) => {
      if (!(child instanceof Mesh)) return
      const material = child.material as Material
      if (this.fades.some((fade) => fade.material === material)) return
      this.fades.push({ material, to: material.opacity, transparent: material.transparent, t: 0 })
      material.transparent = true
      material.opacity = 0
    })
  }

  // starts a move from where the part is now, after a wait; a part already at its goal, or already on its way there, is left alone
  private move(mover: Mover, goal: Pose, curve: CatmullRomCurve3 | null, wait: number) {
    const o = mover.object
    const now = pose(o.position, o.quaternion, goal.scale ? o.scale : undefined)
    if (samePose(now, goal)) {
      mover.goal = goal
      mover.from = null
      mover.curve = null
      return
    }
    if (mover.from && samePose(mover.goal, goal)) return
    mover.goal = goal
    mover.from = now
    mover.curve = curve
    const length = curve ? curve.getLength() : o.position.distanceTo(goal.position)
    mover.duration = Math.min(MOVE_MAX_S, MOVE_BASE_S + MOVE_PER_M * length)
    mover.t = 0
    mover.wait = wait
  }

  // moves straight to a pose
  private place(mover: Mover, position: Triple | Vector3, quaternion = STILL, wait = 0) {
    this.move(mover, pose(position instanceof Vector3 ? position : at(position), quaternion), null, wait)
  }

  // carries a thing to a place along an arc: up out of what it leaves, over, and down into where it lands
  private carry(mover: Mover, position: Triple | Vector3, quaternion = STILL, wait = 0) {
    const target = position instanceof Vector3 ? position : at(position)
    const from = mover.object.position
    if (Math.hypot(target.x - from.x, target.z - from.z) < 0.01) return this.place(mover, target, quaternion, wait)
    const lift = Math.max(from.y, target.y) + LIFT
    const curve = new CatmullRomCurve3([from.clone(), new Vector3(from.x, lift, from.z), new Vector3(target.x, lift, target.z), target.clone()], false, 'centripetal')
    this.move(mover, pose(target, quaternion), curve, wait)
  }

  // a part built in place rests at home; it enters from an offset and scale when the reader has just reached its step
  private enter(mover: Mover, start: Pose, entering: boolean) {
    if (entering) {
      mover.object.position.copy(mover.home).add(start.position)
      if (start.scale) mover.object.scale.copy(start.scale)
      mover.from = null
    }
    this.move(mover, pose(mover.home, STILL, ONE), null, 0)
  }

  // the can at its pouring pose over a point, with the water falling from its rose; turn swings the pair round the point
  private pour(can: Mover, water: Object3D, point: Vector3, turn: number, wait = 0) {
    const swing = new Quaternion().setFromAxisAngle(UP, turn)
    this.carry(can, POUR.clone().applyQuaternion(swing).add(point), swing.clone().multiply(POUR_TURN), wait)
    water.position.copy(point)
    water.quaternion.copy(swing)
  }

  // lays every part out for a step; grown says whether step 1 has already put the plant at the spot
  // rest says what stands in the garden while no step is open: the planted sapling at the spot or in the balcony pot
  apply(how: HowState | null, grown: boolean, rest: 'spot' | 'pot' | null) {
    const g = how?.method === 'ground' ? how.step : -1
    const p = how?.method === 'pot' ? how.step : -1
    // parts enter with a motion only when the reader has just moved forward to their step; a walkthrough that has just
    // opened or changed method lays out at once, so the plant is already in its pot when the camera arrives
    const forward = how !== null && this.last?.method === how.method && this.last.step === how.step - 1
    const fresh = how === null || this.last?.method !== how.method
    this.whenSettled = null

    // the ground: the cut opens at step 2 and closes again for the finished planting at step 8
    const open = g >= 1 && g < 7
    for (const name of LIDS) this.show(name, !open)
    for (const name of PIT) this.show(name, open)
    this.show('Spot_plug', g < 1)
    this.show('PitLid_plug', g < 1)
    this.show('Mark_clear', g === 0)
    this.show('Mark_pipe', g === 0)
    this.show('Mark_width', g === 1)
    this.show('Wet', g === 4 && !forward)
    this.nursery.object.visible = g >= 0 && g <= 2
    this.place(this.nursery, g === 2 ? POT_LYING : POT_STAND, g === 2 ? LYING : STILL, g === 2 && forward ? 0.5 : 0)

    // the plant: in its pot, out on the lawn, then in the hole; the ball is sawn in half once it has settled there
    const planted = g < 0 || g >= 3
    this.plant.visible = g >= 0 || (rest === null ? grown : rest === 'spot')
    this.carry(this.plantMover, planted ? [S[0], S[1], TOP] : g === 2 ? BALL_OUT : [POT_STAND[0], POT_STAND[1], IN_POT])
    const sawn = planted && open && !(g === 3 && forward)
    this.ball.visible = g >= 0 && !sawn
    this.show('Rootball_half', sawn)
    this.show('Rootball_cut', sawn)
    if (g === 3 && forward)
      this.whenSettled = () => {
        this.ball.visible = false
        this.show('Rootball_half', true)
        this.show('Rootball_cut', true)
      }

    // the hole fills, then the can arrives and the water runs
    const filled = g >= 4
    this.show('Pit_hole', open && !(filled && !(g === 4 && forward)))
    this.show('Backfill_top', filled)
    this.show('Backfill_cut', filled && open)
    this.show('Backfill_front', g >= 7)
    this.enter(this.backfillTop, pose(new Vector3(0, -0.2, 0), STILL, new Vector3(0.85, 1, 0.85)), g === 4 && forward)
    this.enter(this.backfillCut, pose(new Vector3(), STILL, new Vector3(1, 0.01, 1)), g === 4 && forward)
    const spot = at(S)
    if (g === 4) this.pour(this.can, this.water, spot, 0, forward ? 0.85 : 0)
    else this.carry(this.can, CAN_HOME)
    this.water.visible = g === 4 && !forward
    if (g === 4 && forward)
      this.whenSettled = () => {
        this.show('Pit_hole', false)
        this.reveal('Wet')
        this.reveal(this.water)
      }

    // mulch spreads from the trunk, stakes drop in; the front half of the ring only shows once the cut closes
    this.show('Mulch_back', g >= 5)
    this.show('Mulch_bed', g >= 5)
    this.show('Mulch_front', g >= 7)
    this.show('Mulchbed_front', g >= 7)
    this.enter(this.mulch, pose(new Vector3(), STILL, new Vector3(0.1, 1, 0.1)), g === 5 && forward)
    this.show('Stakes', g >= 6)
    this.enter(this.stakes, pose(new Vector3(0, 0.6, 0)), g === 6 && forward)

    // the balcony: the big pot waits with its mix in until the walkthrough empties it
    const potAt = at(p >= 4 ? BIG_POT_OUT : BIG_POT_HOME)
    this.place(this.bigPotMover, potAt)
    this.show('PotMix', p !== 0)
    this.show('Saucer_water', p === 3 && !forward)
    this.nurseryPot.object.visible = p >= 0 && p <= 2
    this.place(this.nurseryPot, p === 2 ? NURSERY_LYING : NURSERY_STAND, p === 2 ? LYING : STILL, p === 2 && forward ? 0.5 : 0)
    this.potPlant.visible = p >= 0 || (how === null && rest === 'pot')
    const inPot = potAt.clone().add(new Vector3(0, BIG_POT_MIX, 0))
    if (p >= 0 && p <= 1) this.carry(this.potPlantMover, [NURSERY_STAND[0], NURSERY_STAND[1], DECK + IN_POT])
    else if (p === 2) this.carry(this.potPlantMover, inPot)
    else this.place(this.potPlantMover, inPot)
    // the can comes in from the open side of the balcony, away from the glass wall and the chair
    if (p === 3) this.pour(this.canPot, this.waterPot, potAt.clone().add(new Vector3(0, 0.34, 0)), Math.PI * (-140 / 180))
    else this.carry(this.canPot, CAN_POT_HOME)
    this.waterPot.visible = p === 3 && !forward
    this.canPot.object.visible = p >= 0
    if (p === 3 && forward)
      this.whenSettled = () => {
        this.reveal('Saucer_water')
        this.reveal(this.waterPot)
      }

    this.last = how
    this.settled = false
    if (this.reduced || fresh) this.snap()
  }

  private snap() {
    for (const m of this.movers) {
      m.object.position.copy(m.goal.position)
      m.object.quaternion.copy(m.goal.quaternion)
      if (m.goal.scale) m.object.scale.copy(m.goal.scale)
      m.from = null
      m.curve = null
    }
    this.whenSettled?.()
    this.whenSettled = null
    this.finishFades(true)
    this.settled = true
  }

  // ends the fades that have finished, or all of them; a material that drew opaque goes back to doing so
  private finishFades(all: boolean) {
    this.fades = this.fades.filter((fade) => {
      if (!all && fade.t < 1) return true
      fade.material.opacity = fade.to
      fade.material.transparent = fade.transparent
      return false
    })
  }

  // moves the parts along their moves, easing in and out; returns true while anything still moves or fades
  step(dt: number): boolean {
    if (this.settled) return false
    let moving = false
    for (const m of this.movers) {
      if (!m.from) continue
      moving = true
      if (m.wait > 0) {
        m.wait -= dt
        continue
      }
      m.t = Math.min(1, m.t + dt / m.duration)
      const s = easeInOut(m.t)
      const o = m.object
      if (m.curve) m.curve.getPointAt(s, o.position)
      else o.position.lerpVectors(m.from.position, m.goal.position, s)
      o.quaternion.slerpQuaternions(m.from.quaternion, m.goal.quaternion, s)
      if (m.goal.scale && m.from.scale) o.scale.lerpVectors(m.from.scale, m.goal.scale, s)
      if (m.t === 1) {
        m.from = null
        m.curve = null
      }
    }
    if (!moving && this.whenSettled) {
      // what appears once everything has arrived still needs a frame drawn
      this.whenSettled()
      this.whenSettled = null
      moving = true
    }
    for (const fade of this.fades) {
      fade.t = Math.min(1, fade.t + dt / FADE_S)
      fade.material.opacity = fade.to * fade.t
      moving = true
    }
    this.finishFades(false)
    this.settled = !moving
    return moving
  }
}

const LIDS = ['PitLid_lawn', 'PitLid_spot', 'PitLid_spotrim']
const PIT = ['Pit_back', 'Pit_right', 'Pit_left', 'Pit_front', 'Pit_floor']
const PARTS = [
  ...LIDS, ...PIT, 'Pit_hole', 'Spot_plug', 'PitLid_plug', 'Rootball_half', 'Rootball_cut', 'Backfill_cut', 'Backfill_top', 'Backfill_front',
  'Wet', 'Mulch_back', 'Mulch_bed', 'Mulch_front', 'Mulchbed_front', 'Stakes', 'BigPot', 'PotMix',
]
