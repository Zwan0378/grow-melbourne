import { Color, Euler, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Quaternion, Vector3 } from 'three'
import type { Object3D } from 'three'

import type { PlantMethod } from '@/data/plantGuide'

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

const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt)

// scale is only set for parts that grow in; the plant's scale belongs to its growth
interface Pose {
  position: Vector3
  quaternion: Quaternion
  scale?: Vector3
}

// a part that eases through a path of poses; the last pose is where it stays, home is where it was built
interface Mover {
  object: Object3D
  home: Vector3
  path: Pose[]
}

const pose = (position: Vector3, quaternion = STILL, scale?: Vector3): Pose => ({ position: position.clone(), quaternion: quaternion.clone(), scale: scale?.clone() })

// the planting steps acted out in the garden: parts show and hide, and the moving parts ease to where each step puts them
export class Walkthrough {
  readonly plant: Group
  private readonly potPlant = new Group()
  private readonly bigPot = new Group()
  private readonly parts = new Map<string, Object3D>()
  private readonly movers: Mover[] = []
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
    const mover = { object, home: object.position.clone(), path: [pose(object.position, object.quaternion)] }
    this.movers.push(mover)
    return mover
  }

  private show(name: string, on: boolean) {
    this.parts.get(name)!.visible = on
  }

  // eases straight to a pose
  private place(mover: Mover, position: Triple | Vector3, quaternion = STILL) {
    mover.path = [pose(position instanceof Vector3 ? position : at(position), quaternion)]
  }

  // carries a thing to a place: up, across and down, so it never passes through what it is leaving or landing in
  private carry(mover: Mover, position: Triple | Vector3, quaternion = STILL) {
    const target = position instanceof Vector3 ? position : at(position)
    const from = mover.object.position
    if (Math.hypot(target.x - from.x, target.z - from.z) < 0.01) return this.place(mover, target, quaternion)
    const lift = Math.max(from.y, target.y) + LIFT
    mover.path = [pose(new Vector3(from.x, lift, from.z), mover.object.quaternion), pose(new Vector3(target.x, lift, target.z)), pose(target, quaternion)]
  }

  // a part built in place rests at home; it enters from an offset and scale when the reader has just reached its step
  private enter(mover: Mover, start: Pose, entering: boolean) {
    if (entering) {
      mover.object.position.copy(mover.home).add(start.position)
      if (start.scale) mover.object.scale.copy(start.scale)
    }
    mover.path = [pose(mover.home, STILL, ONE)]
  }

  // the can at its pouring pose over a point, with the water falling from its rose; turn swings the pair round the point
  private pour(can: Mover, water: Object3D, point: Vector3, turn: number) {
    const swing = new Quaternion().setFromAxisAngle(UP, turn)
    this.carry(can, POUR.clone().applyQuaternion(swing).add(point), swing.clone().multiply(POUR_TURN))
    water.position.copy(point)
    water.quaternion.copy(swing)
  }

  // lays every part out for a step; grown says whether step 1 has already put the plant at the spot
  apply(how: HowState | null, grown: boolean) {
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
    this.place(this.nursery, g === 2 ? POT_LYING : POT_STAND, g === 2 ? LYING : STILL)

    // the plant: in its pot, out on the lawn, then in the hole; the ball is sawn in half once it has settled there
    const planted = g < 0 || g >= 3
    this.plant.visible = g >= 0 || grown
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
    if (g === 4) this.pour(this.can, this.water, spot, 0)
    else this.carry(this.can, CAN_HOME)
    this.water.visible = g === 4 && !forward
    if (g === 4 && forward)
      this.whenSettled = () => {
        this.show('Pit_hole', false)
        this.show('Wet', true)
        this.water.visible = true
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
    this.place(this.nurseryPot, p === 2 ? NURSERY_LYING : NURSERY_STAND, p === 2 ? LYING : STILL)
    this.potPlant.visible = p >= 0
    const inPot = potAt.clone().add(new Vector3(0, BIG_POT_MIX, 0))
    if (p <= 1) this.carry(this.potPlantMover, [NURSERY_STAND[0], NURSERY_STAND[1], DECK + IN_POT])
    else if (p === 2) this.carry(this.potPlantMover, inPot)
    else this.place(this.potPlantMover, inPot)
    // the can comes in from the open side of the balcony, away from the glass wall and the chair
    if (p === 3) this.pour(this.canPot, this.waterPot, potAt.clone().add(new Vector3(0, 0.34, 0)), Math.PI * (-140 / 180))
    else this.carry(this.canPot, CAN_POT_HOME)
    this.waterPot.visible = p === 3 && !forward
    this.canPot.object.visible = p >= 0
    if (p === 3 && forward)
      this.whenSettled = () => {
        this.show('Saucer_water', true)
        this.waterPot.visible = true
      }

    this.last = how
    this.settled = false
    if (this.reduced || fresh) this.snap()
  }

  private snap() {
    for (const m of this.movers) {
      const end = m.path[m.path.length - 1]
      m.object.position.copy(end.position)
      m.object.quaternion.copy(end.quaternion)
      if (end.scale) m.object.scale.copy(end.scale)
      m.path = [end]
    }
    this.whenSettled?.()
    this.whenSettled = null
    this.settled = true
  }

  // eases the moving parts along their paths; returns true while any still moves
  step(dt: number): boolean {
    if (this.settled) return false
    const k = ease(5, dt)
    let moving = false
    for (const m of this.movers) {
      const goal = m.path[0]
      const o = m.object
      const near = o.position.distanceTo(goal.position) < (m.path.length > 1 ? 0.06 : 0.002)
      if (near && o.quaternion.angleTo(goal.quaternion) < 0.004 && (!goal.scale || o.scale.distanceTo(goal.scale) < 0.004)) {
        if (m.path.length > 1) {
          m.path.shift()
          moving = true
          continue
        }
        o.position.copy(goal.position)
        o.quaternion.copy(goal.quaternion)
        if (goal.scale) o.scale.copy(goal.scale)
        continue
      }
      o.position.lerp(goal.position, k)
      o.quaternion.slerp(goal.quaternion, k)
      if (goal.scale) o.scale.lerp(goal.scale, k)
      moving = true
    }
    if (!moving && this.whenSettled) {
      // what appears once everything has arrived still needs a frame drawn
      this.whenSettled()
      this.whenSettled = null
      moving = true
    }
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
