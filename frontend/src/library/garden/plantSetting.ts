import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  RepeatWrapping,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
} from 'three'

import type { Seasons } from '@/library/garden/season'

// the setting around one planted plant: a painted sky, a lawn with grass about the plant, and a hazy line of shrubs beyond
type Rand = () => number

function random(seed: number): Rand {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function canvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const made = document.createElement('canvas')
  made.width = width
  made.height = height
  return [made, made.getContext('2d')!]
}

function texture(image: HTMLCanvasElement, repeat: number, anisotropy: number): CanvasTexture {
  const made = new CanvasTexture(image)
  made.colorSpace = SRGBColorSpace
  made.wrapS = RepeatWrapping
  made.wrapT = RepeatWrapping
  made.repeat.setScalar(repeat)
  made.anisotropy = anisotropy
  return made
}

// a stroke drawn again one tile over in each direction, so the tile joins its neighbours
function tiled(size: number, draw: (dx: number, dy: number) => void) {
  for (const dy of [-size, 0, size]) for (const dx of [-size, 0, size]) draw(dx, dy)
}

// lawn as a painter lays it in: a green ground with short strokes of lighter and darker grass and the odd worn patch
function paintLawn(): HTMLCanvasElement {
  const size = 512
  const [image, ctx] = canvas(size, size)
  const rand = random(3)
  ctx.fillStyle = '#6d9a3f'
  ctx.fillRect(0, 0, size, size)
  const patches = ['#78a444', '#62923a', '#7ea048', '#689440']
  for (let i = 0; i < 40; i++) {
    const x = rand() * size
    const y = rand() * size
    const r = 30 + rand() * 90
    const fill = ctx.createRadialGradient(x, y, 0, x, y, r)
    fill.addColorStop(0, patches[i % patches.length])
    fill.addColorStop(1, 'rgba(0, 0, 0, 0)')
    ctx.globalAlpha = 0.22
    tiled(size, (dx, dy) => {
      ctx.fillStyle = fill
      ctx.save()
      ctx.translate(dx, dy)
      ctx.fillRect(x - r, y - r, r * 2, r * 2)
      ctx.restore()
    })
  }
  ctx.lineCap = 'round'
  const strokes = ['#86b449', '#527d30', '#96ba52', '#5c8a34', '#a8a456']
  for (let i = 0; i < 3200; i++) {
    const x = rand() * size
    const y = rand() * size
    const length = 4 + rand() * 10
    const angle = -Math.PI / 2 + (rand() - 0.5) * 1.2
    ctx.strokeStyle = strokes[Math.floor(rand() * strokes.length)]
    ctx.globalAlpha = 0.2 + rand() * 0.3
    ctx.lineWidth = 1 + rand() * 1.5
    tiled(size, (dx, dy) => {
      ctx.beginPath()
      ctx.moveTo(x + dx, y + dy)
      ctx.lineTo(x + dx + Math.cos(angle) * length, y + dy + Math.sin(angle) * length)
      ctx.stroke()
    })
  }
  ctx.globalAlpha = 1
  return image
}

// a tuft of grass blades, painted up from the base
function paintBlades(): HTMLCanvasElement {
  const w = 128
  const h = 256
  const [image, ctx] = canvas(w, h)
  const rand = random(9)
  ctx.lineCap = 'round'
  for (let i = 0; i < 5; i++) {
    const lean = (i / 4 - 0.5) * 0.8
    const length = h * (0.55 + rand() * 0.42)
    const fill = ctx.createLinearGradient(0, h, 0, h - length)
    fill.addColorStop(0, '#48742a')
    fill.addColorStop(0.6, '#669a39')
    fill.addColorStop(1, '#8cb84c')
    ctx.strokeStyle = fill
    ctx.lineWidth = 5 + rand() * 5
    ctx.beginPath()
    ctx.moveTo(w / 2 + (rand() - 0.5) * 10, h)
    ctx.quadraticCurveTo(w / 2 + lean * w * 0.25, h - length * 0.55, w / 2 + lean * w * 0.5, h - length)
    ctx.stroke()
  }
  const d = ctx.getImageData(0, 0, w, h)
  for (let i = 0; i < d.data.length; i += 4) {
    if (d.data[i + 3] < 8) {
      d.data[i] = 0x6d
      d.data[i + 1] = 0x9a
      d.data[i + 2] = 0x3f
    }
  }
  ctx.putImageData(d, 0, 0)
  return image
}

// a run of garden shrubs seen through the haze: soft mounds of foliage from the ground up
function paintHedge(): HTMLCanvasElement {
  const w = 1024
  const h = 384
  const [image, ctx] = canvas(w, h)
  const rand = random(17)
  const crowns = ['#4a6b44', '#56784c', '#41603d', '#5f8252', '#4d7046']
  for (let t = 0; t < 7; t++) {
    const x = w * (0.08 + t * 0.14) + (rand() - 0.5) * 50
    const top = h * (0.15 + rand() * 0.3)
    const width = w * (0.12 + rand() * 0.08)
    for (let i = 0; i < 40; i++) {
      const cx = x + (rand() - 0.5) * width
      const cy = top + rand() * (h - top) * (0.5 + 0.5 * Math.abs(cx - x) / width) + h * 0.1
      const r = width * (0.14 + rand() * 0.18)
      const colour = new Color(crowns[Math.floor(rand() * crowns.length)])
      const soft = ctx.createRadialGradient(cx, cy, 0, cx, cy, r)
      soft.addColorStop(0, `#${colour.getHexString()}`)
      soft.addColorStop(0.55, `#${colour.getHexString()}`)
      soft.addColorStop(1, `rgba(${Math.round(colour.r * 255)}, ${Math.round(colour.g * 255)}, ${Math.round(colour.b * 255)}, 0)`)
      ctx.fillStyle = soft
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2)
    }
  }
  return image
}

export function lawnMaterial(anisotropy: number): MeshStandardMaterial {
  return new MeshStandardMaterial({ map: texture(paintLawn(), 24, anisotropy), roughness: 1 })
}

// tufts of grass scattered between two distances from the plant, thickest near it, each a pair of crossed cards that sway with the leaves
export function buildGrass(seasons: Seasons, anisotropy: number, inner: number, outer: number, count: number): Mesh {
  const rand = random(29 + count)
  const positions = new Float32Array(count * 2 * 4 * 3)
  const normals = new Float32Array(count * 2 * 4 * 3)
  const uvs = new Float32Array(count * 2 * 4 * 2)
  const uv1 = new Float32Array(count * 2 * 4 * 2)
  const colours = new Float32Array(count * 2 * 4 * 4)
  const index = new Uint32Array(count * 2 * 6)
  let v = 0
  let f = 0
  for (let i = 0; i < count; i++) {
    const r = inner + (outer - inner) * Math.pow(rand(), 1.4)
    const a = rand() * Math.PI * 2
    const x = Math.cos(a) * r
    const z = Math.sin(a) * r
    const h = 0.035 + rand() * 0.055
    const w = h * 0.55
    const turn = rand() * Math.PI
    const tag = rand()
    const speed = 0.8 + 0.5 * rand()
    const tone = 0.72 + 0.28 * rand()
    for (let card = 0; card < 2; card++) {
      const angle = turn + card * Math.PI * 0.5
      const dx = Math.cos(angle) * w * 0.5
      const dz = Math.sin(angle) * w * 0.5
      const base = v
      for (let k = 0; k < 4; k++) {
        const side = k % 2 === 0 ? -1 : 1
        const up = k < 2 ? 0 : 1
        positions.set([x + dx * side, up * h, z + dz * side], v * 3)
        normals.set([0, 1, 0], v * 3)
        uvs.set([(side + 1) / 2, up], v * 2)
        uv1.set([up * 0.6, speed], v * 2)
        colours.set([tone, tone, tone * 0.95, tag], v * 4)
        v++
      }
      index.set([base, base + 1, base + 2, base + 1, base + 3, base + 2], f)
      f += 6
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new BufferAttribute(normals, 3))
  geometry.setAttribute('uv', new BufferAttribute(uvs, 2))
  geometry.setAttribute('uv1', new BufferAttribute(uv1, 2))
  geometry.setAttribute('color', new BufferAttribute(colours, 4))
  geometry.setIndex(new BufferAttribute(index, 1))
  const material = new MeshStandardMaterial({ map: texture(paintBlades(), 1, anisotropy), alphaTest: 0.5, side: DoubleSide, roughness: 1, vertexColors: true, name: 'grass' })
  const grass = new Mesh(geometry, material)
  grass.name = 'Grass'
  grass.castShadow = true
  grass.receiveShadow = true
  seasons.foliage(grass, 0.3, false)
  return grass
}

// a ring of painted shrubs some way off, which the haze softens into the garden's edge
export function buildHedge(anisotropy: number): Group {
  const group = new Group()
  const rand = random(41)
  const material = new MeshBasicMaterial({ map: texture(paintHedge(), 1, anisotropy), transparent: true, depthWrite: false, side: DoubleSide })
  const geometry = new PlaneGeometry(10, 3.75)
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2 + rand() * 0.2
    const r = 22 + rand() * 7
    const card = new Mesh(geometry, material)
    card.position.set(Math.cos(a) * r, 1.4, Math.sin(a) * r)
    card.lookAt(0, 1.4, 0)
    card.scale.setScalar(0.85 + rand() * 0.4)
    group.add(card)
  }
  return group
}

const SKY_VERTEX = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`
// haze at the horizon rising to a deeper sky, with the glow of the sun low in it
const SKY_FRAGMENT = /* glsl */ `
  uniform vec3 uHorizon;
  uniform vec3 uZenith;
  uniform vec3 uSun;
  uniform vec3 uGlow;
  varying vec3 vDir;
  void main() {
    float up = clamp(vDir.y, 0.0, 1.0);
    vec3 sky = mix(uHorizon, uZenith, pow(up, 0.55));
    float toSun = max(dot(normalize(vDir), uSun), 0.0);
    sky += uGlow * (0.35 * pow(toSun, 6.0) + 0.6 * pow(toSun, 60.0)) * (1.0 - up * 0.6);
    gl_FragColor = vec4(sky, 1.0);
    #include <colorspace_fragment>
  }
`

export interface Sky {
  mesh: Mesh
  set: (horizon: Color, sun: Vector3) => void
}

export function buildSky(): Sky {
  const uniforms = {
    uHorizon: { value: new Color() },
    uZenith: { value: new Color() },
    uSun: { value: new Vector3(0, 1, 0) },
    uGlow: { value: new Color(1.0, 0.82, 0.55) },
  }
  const material = new ShaderMaterial({ uniforms, vertexShader: SKY_VERTEX, fragmentShader: SKY_FRAGMENT, side: BackSide, depthWrite: false, fog: false })
  const mesh = new Mesh(new SphereGeometry(55, 32, 16), material)
  return {
    mesh,
    set(horizon, sun) {
      uniforms.uHorizon.value.copy(horizon)
      uniforms.uZenith.value.copy(horizon).multiply(new Color(0.62, 0.74, 0.9))
      uniforms.uSun.value.copy(sun).normalize()
    },
  }
}
