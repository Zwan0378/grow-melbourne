import {
  BackSide,
  BufferGeometry,
  Color,
  ConeGeometry,
  Float32BufferAttribute,
  Group,
  LatheGeometry,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  Vector2,
} from 'three'

// Australian magpie: black head and underside, white nape and back, white shoulders on black wings, a white tail with a black end
const BLACK = new Color('#141416')
const WHITE = new Color('#f1f0ea')
const GREY = new Color('#9aa5ab')

const top = new MeshStandardMaterial({ vertexColors: true, roughness: 0.75 })
const under = new MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: BackSide })
const eye = new MeshStandardMaterial({ color: '#7a2d12', roughness: 0.35 })

const mixed = new Color()
const lerp = (a: Color, b: Color, t: number) => mixed.copy(a).lerp(b, Math.min(1, Math.max(0, t)))
const smooth = (lo: number, hi: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo)))
  return t * t * (3 - 2 * t)
}

// gives every vertex a colour from its position
function paint(geometry: BufferGeometry, colourAt: (x: number, y: number, z: number) => Color) {
  const position = geometry.attributes.position
  const colours = new Float32Array(position.count * 3)
  for (let i = 0; i < position.count; i++) {
    const c = colourAt(position.getX(i), position.getY(i), position.getZ(i))
    colours.set([c.r, c.g, c.b], i * 3)
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colours, 3))
  return geometry
}

// a tapered feather in the xz plane, rooted at the origin and reaching out along +x, shaded from root to tip
function feather(span: number, root: number, tip: number, sweep: number, from: Color, to: Color) {
  const geometry = new BufferGeometry()
  const corners = [0, 0, root / 2, span, 0, tip / 2 - sweep, span, 0, -tip / 2 - sweep, 0, 0, -root / 2]
  geometry.setAttribute('position', new Float32BufferAttribute(corners, 3))
  geometry.setAttribute('color', new Float32BufferAttribute([from.r, from.g, from.b, to.r, to.g, to.b, to.r, to.g, to.b, from.r, from.g, from.b], 3))
  geometry.setIndex([0, 1, 2, 0, 2, 3])
  geometry.computeVertexNormals()
  return geometry
}

// a feather seen from above and from below, each side in its own colours
function twoSided(above: BufferGeometry, below: BufferGeometry) {
  const group = new Group()
  group.add(new Mesh(above, top), new Mesh(below, under))
  return group
}

// the body runs from the tail at -z to the neck at +z: white over the back, black beneath
function body() {
  const profile = [
    [0.02, -0.42], [0.08, -0.3], [0.14, -0.15], [0.185, 0], [0.19, 0.1], [0.165, 0.22], [0.11, 0.3], [0, 0.34],
  ].map(([r, y]) => new Vector2(r, y))
  const geometry = new LatheGeometry(profile, 18).rotateX(Math.PI / 2)
  return paint(geometry, (x, y, z) => {
    const t = (z + 0.42) / 0.76
    const up = y / Math.max(0.001, Math.hypot(x, y))
    // the white runs from the nape down the back to the rump; the flanks, breast and belly are black
    const back = lerp(WHITE, BLACK, smooth(0.94, 1, t)).clone()
    return lerp(BLACK, back, smooth(0.2, 0.55, up))
  })
}

function head() {
  const geometry = new SphereGeometry(0.12, 16, 12)
  return paint(geometry, (_x, y, z) => lerp(BLACK, WHITE, smooth(-0.04, -0.1, z) * smooth(0.0, 0.06, y)))
}

function eyeball(side: number) {
  const ball = new Mesh(new SphereGeometry(0.018, 8, 6), eye)
  ball.position.set(side * 0.1, 0.03, 0.075)
  return ball
}

// the bill is blue-grey with a black tip, and points straight ahead
function bill() {
  const geometry = new ConeGeometry(0.034, 0.18, 10)
  paint(geometry, (_x, y) => lerp(GREY, BLACK, smooth(0.03, 0.07, y)))
  const mesh = new Mesh(geometry.rotateX(Math.PI / 2 + 0.12), top)
  mesh.position.set(0, 0.085, 0.5)
  return mesh
}

// one wing: a white shoulder, then black flight feathers with five primaries at the tip
function wing() {
  const group = new Group()
  group.add(twoSided(feather(0.17, 0.34, 0.3, 0.02, WHITE, WHITE), feather(0.17, 0.34, 0.3, 0.02, WHITE, WHITE)))
  const outer = twoSided(feather(0.2, 0.3, 0.26, 0.03, BLACK, BLACK), feather(0.2, 0.3, 0.26, 0.03, BLACK, BLACK))
  outer.position.set(0.17, 0, -0.02)
  group.add(outer)
  for (let k = 0; k < 5; k++) {
    const span = 0.28 - k * 0.04
    const primary = twoSided(feather(span, 0.085, 0.025, 0.02, BLACK, BLACK), feather(span, 0.085, 0.025, 0.02, BLACK, BLACK))
    primary.position.set(0.35, 0.003 + 0.003 * k, 0.06 - k * 0.05)
    primary.rotation.y = k * 0.13
    group.add(primary)
  }
  return group
}

// a bird about a metre across the wings, facing +z
export function magpie() {
  const group = new Group()
  group.add(new Mesh(body(), top))
  const crown = new Mesh(head(), top)
  crown.position.set(0, 0.12, 0.36)
  crown.add(eyeball(1), eyeball(-1))
  // the tail is white with a black end
  const tail = twoSided(feather(0.32, 0.16, 0.1, 0, WHITE, WHITE).rotateY(Math.PI / 2), feather(0.32, 0.16, 0.1, 0, WHITE, WHITE).rotateY(Math.PI / 2))
  tail.position.set(0, 0.01, -0.36)
  const tailEnd = twoSided(feather(0.14, 0.1, 0.06, 0, BLACK, BLACK).rotateY(Math.PI / 2), feather(0.14, 0.1, 0.06, 0, BLACK, BLACK).rotateY(Math.PI / 2))
  tailEnd.position.set(0, 0.012, -0.67)
  const left = wing()
  left.position.set(0.1, 0.07, 0.04)
  // the right wing is the left one turned round and mirrored, so its primaries still trail and both flap together
  const right = wing()
  right.position.set(-0.1, 0.07, 0.04)
  right.rotation.y = Math.PI
  right.scale.z = -1
  group.add(crown, bill(), tail, tailEnd, left, right)
  group.visible = false
  return { group, wings: [left, right] }
}
