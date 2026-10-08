import {
  Color,
  DataTexture,
  DoubleSide,
  LinearFilter,
  MathUtils,
  MeshDepthMaterial,
  RepeatWrapping,
  RGBADepthPacking,
  RGBAFormat,
  ShaderChunk,
  UnsignedByteType,
  Vector2,
  Vector3,
} from 'three'
import type {
  DirectionalLight,
  Fog,
  HemisphereLight,
  Material,
  Mesh,
  MeshStandardMaterial,
  WebGLProgramParametersWithUniforms,
  WebGLRenderer,
} from 'three'
import type { PaintPass } from '@/library/garden/paintPass'

type Triple = readonly [number, number, number]

interface Anchor {
  sun: string
  sunPower: number
  elev: number
  azim: number
  sky: string
  ground: string
  hemi: number
  fill: string
  fillPower: number
  haze: string
  fogNear: number
  fogFar: number
  exposure: number
  saturation: number
  lightTint: Triple
  shadeTint: Triple
  liftTint: Triple
  foliage: Triple
}

// light for the middle month of each Melbourne season (January, April, July, October); months in between blend
const ANCHORS: readonly Anchor[] = [
  {
    sun: '#ffe0a8', sunPower: 4.5, elev: 60, azim: 52,
    sky: '#d3dfe6', ground: '#7d7a45', hemi: 1.25,
    fill: '#f2e3c2', fillPower: 0.75,
    haze: '#c6c9a8', fogNear: 44, fogFar: 116, exposure: 1.03,
    saturation: 1.08, lightTint: [1.09, 1.02, 0.83], shadeTint: [0.97, 0.98, 1.02], liftTint: [0.02, 0.018, 0.02],
    foliage: [1.0, 0.98, 0.9],
  },
  {
    sun: '#ffc27e', sunPower: 3.7, elev: 33, azim: 30,
    sky: '#d6cfbd', ground: '#6e6232', hemi: 1.1,
    fill: '#e9cfa2', fillPower: 0.7,
    haze: '#c2b595', fogNear: 36, fogFar: 104, exposure: 1.0,
    saturation: 1.05, lightTint: [1.1, 0.99, 0.8], shadeTint: [0.96, 0.96, 1.02], liftTint: [0.024, 0.016, 0.01],
    foliage: [1.02, 0.98, 0.88],
  },
  {
    sun: '#e8edf4', sunPower: 3.1, elev: 26, azim: 28,
    sky: '#c5cdd8', ground: '#5d6852', hemi: 1.2,
    fill: '#d5dce6', fillPower: 0.65,
    haze: '#aab5be', fogNear: 37, fogFar: 106, exposure: 0.99,
    saturation: 0.9, lightTint: [1.0, 1.0, 1.03], shadeTint: [0.9, 0.96, 1.1], liftTint: [0.01, 0.02, 0.045],
    foliage: [0.92, 0.96, 0.96],
  },
  {
    sun: '#ffd6a1', sunPower: 4.0, elev: 44, azim: 35,
    sky: '#cfd7d6', ground: '#66733f', hemi: 1.2,
    fill: '#eadfc6', fillPower: 0.7,
    haze: '#b4c3b3', fogNear: 40, fogFar: 110, exposure: 1.0,
    saturation: 1.04, lightTint: [1.07, 1.01, 0.86], shadeTint: [0.95, 0.98, 1.05], liftTint: [0.014, 0.02, 0.04],
    foliage: [1.02, 1.04, 0.96],
  },
]

type Curve = readonly number[]

// plant changes month by month, January first
const CURVES: Record<string, Curve> = {
  // deciduous trees keep about 15% of their leaves through winter; shrubs thin to about 45%
  leaves: [1, 1, 1, 0.95, 0.7, 0.3, 0.15, 0.2, 0.5, 0.9, 1, 1],
  shrubs: [1, 1, 1, 1, 0.9, 0.6, 0.45, 0.5, 0.8, 1, 1, 1],
  autumn: [0, 0, 0.2, 0.7, 1, 0.9, 0.6, 0.3, 0, 0, 0, 0],
  // every plant goes gold through autumn, then the colour drains before the snow
  golden: [0, 0, 0.25, 0.7, 1, 0.7, 0.35, 0.1, 0, 0, 0, 0],
  // winter drains the trees to a sickly grey-yellow
  pale: [0, 0, 0, 0, 0.15, 0.75, 1, 0.85, 0.35, 0, 0, 0],
  snow: [0, 0, 0, 0, 0, 0.5, 1, 0.55, 0, 0, 0, 0],
  fresh: [0, 0, 0, 0, 0, 0, 0, 0.3, 0.9, 1, 0.5, 0],
  // blossom tree: flowers open on bare wood in late winter
  blossomOn: [1, 1, 1, 0.95, 0.6, 0.1, 0, 0.5, 1, 1, 1, 1],
  blossom: [0, 0, 0, 0, 0, 0, 0, 0.9, 1, 0.85, 0.15, 0],
  // the leaves on the ground are gone before winter
  fallen: [0, 0, 0.05, 0.45, 0.9, 0.15, 0, 0, 0, 0, 0, 0],
  // flowering shrubs: wattle and grevillea carry colour through winter, most others flower in spring
  leaf_yellow: [0.1, 0.05, 0.05, 0.1, 0.2, 0.5, 0.9, 1, 0.9, 0.55, 0.2, 0.1],
  leaf_red: [0.2, 0.15, 0.2, 0.35, 0.55, 0.75, 0.85, 0.9, 0.95, 0.85, 0.5, 0.3],
  leaf_purple: [0.6, 0.45, 0.25, 0.1, 0.05, 0.05, 0.1, 0.25, 0.7, 0.9, 0.9, 0.8],
  leaf_silver: [0.5, 0.4, 0.35, 0.3, 0.3, 0.3, 0.35, 0.5, 0.9, 1, 0.9, 0.7],
  leaf_jasmine: [0.3, 0.1, 0, 0, 0, 0, 0, 0.05, 0.4, 0.8, 1, 0.8],
  // the plain green shrubs flower white and the ground cover yellow, in spring only
  leaf_shrub: [0, 0, 0, 0, 0, 0, 0, 0.2, 0.7, 1, 0.8, 0.3],
  leaf_ground: [0.1, 0, 0, 0, 0, 0, 0, 0.1, 0.6, 1, 0.9, 0.4],
  // lawn and grasses dry off in summer and are lush in winter
  dry: [0.65, 0.7, 0.45, 0.3, 0.2, 0.15, 0.15, 0.1, 0, 0, 0.15, 0.4],
  lush: [0, 0, 0, 0.2, 0.5, 0.8, 1, 0.8, 0.4, 0.1, 0, 0],
}

type Kind = 'DECIDUOUS' | 'BLOSSOM' | 'FALLEN' | 'GRASS' | 'FLOWERING' | 'EVERGREEN' | 'KEPT'

const KIND: Record<string, Kind> = {
  // the reader's own plant keeps every leaf through the year
  leaf_mine: 'KEPT',
  leaf_tree: 'DECIDUOUS',
  leaf_street: 'DECIDUOUS',
  leaf_blossom: 'BLOSSOM',
  leaf_fallen: 'FALLEN',
  grass: 'GRASS',
  leaf_yellow: 'FLOWERING',
  leaf_red: 'FLOWERING',
  leaf_purple: 'FLOWERING',
  leaf_silver: 'FLOWERING',
  leaf_jasmine: 'FLOWERING',
  leaf_shrub: 'FLOWERING',
  leaf_ground: 'FLOWERING',
}

// leaf colour that shows where flowers were, once a plant is out of flower
const LEAF_COLOUR: Record<string, string> = {
  leaf_yellow: '#5f8249',
  leaf_red: '#4f7444',
  leaf_purple: '#5d8747',
  leaf_silver: '#7e8e67',
  leaf_jasmine: '#3d6639',
  leaf_blossom: '#6a8c4f',
  leaf_shrub: '#4d7a3e',
  leaf_ground: '#5b8a44',
}

// street trees go gold, the blossom tree goes red, the garden tree a mix
const HUE_BIAS: Record<string, number> = { leaf_street: 0.35, leaf_blossom: -0.3, leaf_tree: 0.05 }

// how far winter drains each plant: the trees, the far trees and the tall hedges fully, the low plants a little
const PALE: Record<string, number> = { leaf_tree: 1, leaf_street: 1, leaf_blossom: 1, leaf_far: 1, leaf_screen: 1 }

// how far the breeze moves each kind of leaf, in metres at full strength; the neighbours' trees and hedges barely stir
const SWAY: Record<string, number> = { leaf_far: 0.0005, leaf_screen: 0.008 }

const STRAW = new Color(1.1, 1.0, 0.72)
const LUSH = new Color(0.9, 1.0, 0.93)

const VERTEX_DECL = 'uniform float uShow;\nvarying float vCardRand;\n'
const VERTEX_SHOW = /* glsl */ `
  #include <begin_vertex>
  #ifdef USE_COLOR_ALPHA
    vCardRand = color.a;
  #else
    vCardRand = 1.0;
  #endif
  // each card carries a random value; cards above the shown share fold away
  if (vCardRand > uShow) transformed = vec3(0.0);
`
// the model's second uv set says how far (x) and how fast (y) each vertex moves in the wind
const WIND_DECL = 'uniform float uWind;\nuniform float uTime;\nuniform float uSway;\n#ifndef USE_UV1\nattribute vec2 uv1;\n#endif\n'
// a breeze: a slow wave through the whole garden plus a flutter that differs card by card
const WIND_VERTEX = /* glsl */ `
  vec3 blown = (modelMatrix * vec4(transformed, 1.0)).xyz;
  float gust = 0.6 * sin(dot(blown.xz, vec2(0.33, 0.21)) + uTime * 1.3 * uv1.y) + 0.4 * sin(dot(blown.xz, vec2(-0.2, 0.47)) + uTime * 4.0 * uv1.y + vCardRand * 6.3);
  transformed.xz += vec2(0.9, 0.35) * gust * uWind * uSway * uv1.x;
`
const GROUND_DECL = 'varying vec2 vGround;\n'
const GROUND_VERTEX = /* glsl */ `
  vGround = (modelMatrix * vec4(transformed, 1.0)).xz;
`
const SNOW_DECL = 'uniform float uSnow;\nuniform vec3 uUp;\nuniform vec2 uSunGround;\nuniform sampler2D uNoise;\nvarying vec2 vGround;\n'
// snow lies on faces that look up; the lawn in drifts, roofs and rails as a thin sheet
const SNOW_FRAGMENT = /* glsl */ `
  float snowHeight(vec2 p) { return 0.65 * texture2D(uNoise, p * 0.055).r + 0.35 * texture2D(uNoise, p * 0.16 + 0.37).r; }
  vec3 snowed(vec3 base, vec3 n, float patchy, float buried) {
    // a buried piece takes snow on every face as the drifts pile against it
    float up = max(smoothstep(0.6, 0.97, dot(normalize(n), uUp)), buried * min(1.0, uSnow * 1.5));
    float h = snowHeight(vGround);
    // the drifts grow as winter deepens; pale grass tips show through their thin edges
    float low = 0.86 - 0.36 * uSnow;
    float drift = smoothstep(low, low + 0.08, h + 0.08 * (dot(base, vec3(0.3, 0.59, 0.11)) - 0.3));
    float sheet = min(1.0, uSnow * 1.4) * (0.55 + 0.45 * smoothstep(0.3, 0.7, h));
    float cover = up * mix(sheet, drift * min(1.0, uSnow * 3.0), patchy);
    // a drift is thin and blue at its edge and bright in the middle, with its sun side lit and its far side in shade
    float slope = snowHeight(vGround + uSunGround * 0.4) - h;
    float lit = clamp(0.5 - slope * 18.0, 0.0, 1.0);
    float thick = mix(1.0, smoothstep(low, low + 0.25, h), patchy);
    vec3 snow = mix(vec3(0.64, 0.71, 0.86), vec3(1.0, 1.0, 1.0), 0.5 * lit + 0.5 * thick);
    snow *= 0.95 + 0.1 * texture2D(uNoise, vGround * 0.8).g;
    // the ground just past a drift is damp, and in its shadow on the side away from the sun
    float shade = smoothstep(low - 0.12, low, h) * (1.0 - drift) * clamp(0.3 + slope * 18.0, 0.0, 1.0) * patchy * up * min(1.0, uSnow * 3.0);
    return mix(base * (1.0 - 0.4 * shade), snow, 0.94 * cover);
  }
`
const FRAGMENT_DECL =
  'uniform float uShow;\nuniform float uBloom;\nuniform float uHueBias;\nuniform vec3 uLeafColour;\nuniform float uPaleMax;\nuniform vec3 uTint;\nuniform float uFresh;\nuniform float uAutumn;\nuniform float uGolden;\nuniform float uPale;\nuniform float uDry;\nvarying float vCardRand;\n'
const FRAGMENT_SEASON = /* glsl */ `
  #if defined( USE_COLOR_ALPHA )
    vec3 tone = vColor.rgb;
  #elif defined( USE_COLOR )
    vec3 tone = vColor;
  #else
    vec3 tone = vec3(1.0);
  #endif
  vec3 texel = diffuseColor.rgb;
  float flower = 0.0;
  #if defined( FLOWERING ) || defined( BLOSSOM )
    // flowers are the texels that are not green; out of season they take the leaf colour
    flower = clamp((max(texel.r, texel.b) - texel.g) * 8.0, 0.0, 1.0);
    flower = max(flower, smoothstep(0.55, 0.75, min(texel.r, min(texel.g, texel.b))));
    texel = mix(texel, uLeafColour * (0.8 + 0.4 * vCardRand), flower * (1.0 - uBloom));
    flower *= uBloom;
  #endif
  #if defined( DECIDUOUS ) || defined( BLOSSOM )
    // each card turns at its own time, to its own mix of red, orange and gold
    float turn = clamp(uAutumn * 1.5 - (1.0 - vCardRand) * 0.5, 0.0, 1.0) * (1.0 - flower);
    float lum = dot(texel, vec3(0.3, 0.59, 0.11));
    float hue = clamp(fract(vCardRand * 7.13) + uHueBias, 0.0, 1.0);
    vec3 warm = mix(mix(vec3(0.42, 0.05, 0.03), vec3(0.8, 0.28, 0.03), smoothstep(0.15, 0.45, hue)), vec3(0.88, 0.6, 0.08), smoothstep(0.6, 0.9, hue));
    texel = mix(texel, warm * clamp(0.45 + lum * 4.5, 0.5, 1.25), turn);
    texel *= mix(vec3(1.0), vec3(1.1, 1.14, 0.72), uFresh * (1.0 - turn) * (1.0 - flower));
  #elif !defined( FALLEN )
    texel *= mix(vec3(1.0), vec3(1.04, 1.06, 0.9), uFresh);
    // autumn turns every other plant gold, each card at its own pace
    float gold = clamp(uGolden * 1.4 - (1.0 - vCardRand) * 0.4, 0.0, 1.0) * (1.0 - flower);
    texel = mix(texel, texel * vec3(1.3, 1.02, 0.42) + vec3(0.1, 0.06, 0.0), gold);
  #endif
  #ifndef FALLEN
    // winter: a sickly grey-yellow that keeps only the light and shade of the leaf
    float wan = dot(texel, vec3(0.3, 0.59, 0.11));
    vec3 sickly = mix(vec3(0.32, 0.29, 0.1), vec3(0.8, 0.72, 0.3), clamp(wan * 2.2, 0.0, 1.0));
    texel = mix(texel, sickly, uPale * uPaleMax * (1.0 - flower));
  #endif
  texel *= uTint;
  // each card catches the light a little differently, so leaves read one by one
  vec3 seasonal = texel * tone * (0.88 + 0.24 * fract(vCardRand * 3.7));
  #ifdef GRASS
    seasonal = mix(seasonal, seasonal * vec3(1.32, 1.08, 0.55), uDry);
  #endif
  #ifdef SNOWS
    // a light dusting on the topmost cards only, in clumps
    float dust = uSnow * smoothstep(0.86, 1.0, dot(normalize(vNormal), uUp)) * (0.15 + 0.3 * fract(vCardRand * 5.3)) * texture2D(uNoise, vGround * 0.2).r;
    seasonal = mix(seasonal, vec3(0.9, 0.93, 1.0), dust);
  #endif
  diffuseColor.rgb = seasonal;
`
// the frame's alpha marks the leaves, so the painting can soften them more than the rest
const FRAGMENT_MARK = /* glsl */ `
  #include <opaque_fragment>
  gl_FragColor.a = 0.5;
`

interface Light {
  sun: Color
  sky: Color
  ground: Color
  fill: Color
  haze: Color
  sunPower: number
  elev: number
  azim: number
  hemi: number
  fillPower: number
  fogNear: number
  fogFar: number
  exposure: number
  saturation: number
  lightTint: Vector3
  shadeTint: Vector3
  liftTint: Vector3
  foliage: Vector3
}

// a small tileable noise, read from a texture so the snow looks the same on every GPU: drifts in red, grain in green
function noiseTexture(): DataTexture {
  const size = 128
  let seed = 7
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
  const octave = (cells: number) => {
    const grid = Array.from({ length: cells * cells }, random)
    const at = (i: number, j: number) => grid[(j % cells) * cells + (i % cells)]
    return (x: number, y: number) => {
      const u = (x / size) * cells
      const v = (y / size) * cells
      const i = Math.floor(u)
      const j = Math.floor(v)
      const su = (u - i) * (u - i) * (3 - 2 * (u - i))
      const sv = (v - j) * (v - j) * (3 - 2 * (v - j))
      return (at(i, j) * (1 - su) + at(i + 1, j) * su) * (1 - sv) + (at(i, j + 1) * (1 - su) + at(i + 1, j + 1) * su) * sv
    }
  }
  const drifts = [octave(5), octave(11), octave(23)]
  const grain = octave(32)
  const height = new Float32Array(size * size)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) height[y * size + x] = 0.55 * drifts[0](x, y) + 0.3 * drifts[1](x, y) + 0.15 * drifts[2](x, y)
  }
  let lo = 1
  let hi = 0
  for (const h of height) {
    lo = Math.min(lo, h)
    hi = Math.max(hi, h)
  }
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const k = (y * size + x) * 4
      data[k] = Math.round(((height[y * size + x] - lo) / (hi - lo)) * 255)
      data[k + 1] = Math.round(grain(x, y) * 255)
      data[k + 3] = 255
    }
  }
  const texture = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType)
  texture.wrapS = RepeatWrapping
  texture.wrapT = RepeatWrapping
  texture.minFilter = LinearFilter
  texture.magFilter = LinearFilter
  texture.needsUpdate = true
  return texture
}

function curve(values: Curve, month: number): number {
  const i = Math.floor(month - 1)
  const t = month - 1 - i
  return values[((i % 12) + 12) % 12] * (1 - t) + values[(((i + 1) % 12) + 12) % 12] * t
}

function light(month: number): Light {
  const p = ((((month - 1) % 12) + 12) % 12) / 3
  const k = Math.floor(p)
  const t = p - k
  const a = ANCHORS[k]
  const b = ANCHORS[(k + 1) % 4]
  const colour = (from: string, to: string) => new Color(from).lerp(new Color(to), t)
  const number = (from: number, to: number) => from + (to - from) * t
  const triple = (from: Triple, to: Triple) => new Vector3(...from).lerp(new Vector3(...to), t)
  return {
    sun: colour(a.sun, b.sun),
    sky: colour(a.sky, b.sky),
    ground: colour(a.ground, b.ground),
    fill: colour(a.fill, b.fill),
    haze: colour(a.haze, b.haze),
    sunPower: number(a.sunPower, b.sunPower),
    elev: number(a.elev, b.elev),
    azim: number(a.azim, b.azim),
    hemi: number(a.hemi, b.hemi),
    fillPower: number(a.fillPower, b.fillPower),
    fogNear: number(a.fogNear, b.fogNear),
    fogFar: number(a.fogFar, b.fogFar),
    exposure: number(a.exposure, b.exposure),
    saturation: number(a.saturation, b.saturation),
    lightTint: triple(a.lightTint, b.lightTint),
    shadeTint: triple(a.shadeTint, b.shadeTint),
    liftTint: triple(a.liftTint, b.liftTint),
    foliage: triple(a.foliage, b.foliage),
  }
}

interface Own {
  uShow: { value: number }
  uBloom: { value: number }
  uHueBias: { value: number }
  uLeafColour: { value: Color }
  uPaleMax: { value: number }
  uSway: { value: number }
}

export interface SeasonTargets {
  fog: Fog
  background: Color
  renderer: WebGLRenderer
  sun: DirectionalLight
  hemi: HemisphereLight
  fill: DirectionalLight
  centre: Vector3
  paint: PaintPass
  ground: MeshStandardMaterial[]
}

// month-driven light and plants for one garden
export class Seasons {
  private shared = {
    uTint: { value: new Vector3(1, 1, 1) },
    uFresh: { value: 0 },
    uAutumn: { value: 0 },
    uGolden: { value: 0 },
    uPale: { value: 0 },
    uDry: { value: 0 },
    uSnow: { value: 0 },
    uUp: { value: new Vector3(0, 1, 0) },
    uSunGround: { value: new Vector2(0, 1) },
    uNoise: { value: noiseTexture() },
    uWind: { value: 0 },
    uTime: { value: 0 },
  }
  private materials = new Map<Material, { own: Own; kind: Kind; name: string }>()

  // leaves shade as one soft volume (same normal on both faces, shadows looked up just outside the clump)
  foliage(mesh: Mesh, shadowLift: number, snows = true) {
    const material = mesh.material as MeshStandardMaterial
    let entry = this.materials.get(material)
    if (!entry) {
      const kind = KIND[material.name] ?? 'EVERGREEN'
      const own: Own = {
        uShow: { value: 1 },
        uBloom: { value: 1 },
        uHueBias: { value: HUE_BIAS[material.name] ?? 0 },
        uLeafColour: { value: new Color(LEAF_COLOUR[material.name] ?? '#5d8747') },
        uPaleMax: { value: PALE[material.name] ?? 0.3 },
        uSway: { value: SWAY[material.name] ?? 0.03 },
      }
      entry = { own, kind, name: material.name }
      this.materials.set(material, entry)
      const onDispose = () => {
        this.materials.delete(material)
        material.removeEventListener('dispose', onDispose)
      }
      material.addEventListener('dispose', onDispose)
      material.defines = { ...material.defines, [kind]: '', ...(snows ? { SNOWS: '' } : {}) }
      material.customProgramCacheKey = () => `foliage:${kind}:${shadowLift.toFixed(2)}:${snows}`
      material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
        Object.assign(shader.uniforms, this.shared, own)
        const normals = ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', '')
        const shadows = ShaderChunk.shadowmap_vertex.replace(
          'directionalLightShadows[ i ].shadowNormalBias',
          `( directionalLightShadows[ i ].shadowNormalBias + ${shadowLift.toFixed(2)} )`,
        )
        shader.vertexShader =
          VERTEX_DECL +
          WIND_DECL +
          GROUND_DECL +
          shader.vertexShader.replace('#include <shadowmap_vertex>', shadows).replace('#include <begin_vertex>', VERTEX_SHOW + WIND_VERTEX + GROUND_VERTEX)
        shader.fragmentShader =
          FRAGMENT_DECL +
          SNOW_DECL +
          shader.fragmentShader
            .replace('#include <normal_fragment_begin>', normals)
            .replace('#include <color_fragment>', FRAGMENT_SEASON)
            .replace('#include <opaque_fragment>', FRAGMENT_MARK)
      }
    }
    // shadows and the depth-first pass follow the same cards, so bare trees cast bare shadows
    const own = entry.own
    const depth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, map: material.map, alphaTest: 0.5, side: DoubleSide })
    depth.vertexColors = true
    depth.customProgramCacheKey = () => 'foliage-depth'
    depth.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
      shader.uniforms.uShow = own.uShow
      shader.uniforms.uWind = this.shared.uWind
      shader.uniforms.uSway = own.uSway
      shader.uniforms.uTime = this.shared.uTime
      shader.vertexShader = VERTEX_DECL + WIND_DECL + shader.vertexShader.replace('#include <begin_vertex>', VERTEX_SHOW + WIND_VERTEX)
    }
    mesh.customDepthMaterial = depth
  }

  // lawn, verge, roofs and fence tops take snow in winter; the lawn in drifts, the rest as a thin sheet; a buried piece takes the drifts on all sides
  snow(material: MeshStandardMaterial, patchy: number, buried = false) {
    material.customProgramCacheKey = () => `snow:${patchy}:${buried}`
    material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
      Object.assign(shader.uniforms, this.shared)
      shader.vertexShader = GROUND_DECL + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n${GROUND_VERTEX}`)
      shader.fragmentShader =
        SNOW_DECL +
        SNOW_FRAGMENT +
        shader.fragmentShader.replace(
          '#include <color_fragment>',
          `#include <color_fragment>\n  diffuseColor.rgb = snowed(diffuseColor.rgb, vNormal, ${patchy.toFixed(2)}, ${buried ? '1.0' : '0.0'});`,
        )
    }
  }

  // the camera's view of straight up, for the snow
  setUp(up: Vector3) {
    this.shared.uUp.value.copy(up)
  }

  // how hard the breeze blows, from 0 to 1, and the time it is read at
  setWind(wind: number, time: number) {
    this.shared.uWind.value = wind
    this.shared.uTime.value = time % 10000
  }

  // set lights, haze, grade and plants for a month from 1 to 13 (13 wraps to January)
  apply(month: number, to: SeasonTargets) {
    const l = light(month)
    const e = MathUtils.degToRad(l.elev)
    const a = MathUtils.degToRad(l.azim)
    to.sun.color.copy(l.sun)
    to.sun.intensity = l.sunPower
    to.sun.position.set(Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)).multiplyScalar(45).add(to.centre)
    to.hemi.color.copy(l.sky)
    to.hemi.groundColor.copy(l.ground)
    to.hemi.intensity = l.hemi
    to.fill.color.copy(l.fill)
    to.fill.intensity = l.fillPower
    to.fill.position.set(-Math.sin(a), 0.36, -Math.cos(a)).multiplyScalar(30).add(to.centre)
    to.background.copy(l.haze)
    to.fog.color.copy(l.haze)
    to.fog.near = l.fogNear
    to.fog.far = l.fogFar
    to.renderer.toneMappingExposure = l.exposure
    to.paint.setGrade(l.saturation, l.lightTint, l.shadeTint, l.liftTint)

    this.shared.uTint.value.copy(l.foliage)
    this.shared.uFresh.value = curve(CURVES.fresh, month)
    this.shared.uAutumn.value = curve(CURVES.autumn, month)
    this.shared.uGolden.value = curve(CURVES.golden, month)
    this.shared.uPale.value = curve(CURVES.pale, month)
    this.shared.uDry.value = curve(CURVES.dry, month)
    this.shared.uSnow.value = curve(CURVES.snow, month)
    this.shared.uSunGround.value.set(Math.sin(a), Math.cos(a))
    for (const { own, kind, name } of this.materials.values()) {
      own.uShow.value =
        kind === 'DECIDUOUS'
          ? curve(CURVES.leaves, month)
          : kind === 'BLOSSOM'
            ? curve(CURVES.blossomOn, month)
            : kind === 'FALLEN'
              ? curve(CURVES.fallen, month)
              : kind === 'GRASS' || kind === 'KEPT'
                ? 1
                : curve(CURVES.shrubs, month)
      own.uBloom.value = kind === 'BLOSSOM' ? curve(CURVES.blossom, month) : CURVES[name] ? curve(CURVES[name], month) : 1
    }
    const dry = curve(CURVES.dry, month)
    const lush = curve(CURVES.lush, month)
    const golden = curve(CURVES.golden, month)
    for (const m of to.ground) m.color.setRGB(1, 1, 1).lerp(STRAW, dry).lerp(LUSH, lush).lerp(STRAW, 0.35 * golden)
  }
}
