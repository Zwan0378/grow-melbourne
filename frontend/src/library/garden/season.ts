import { Color, MathUtils, MeshDepthMaterial, RGBADepthPacking, ShaderChunk, Vector3 } from 'three'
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
import type { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'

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
  bloom: number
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
    sky: '#d3dfe6', ground: '#7d7a45', hemi: 1.5,
    fill: '#f2e3c2', fillPower: 0.75,
    haze: '#c6c9a8', fogNear: 30, fogFar: 80, exposure: 1.03, bloom: 0.38,
    saturation: 1.08, lightTint: [1.09, 1.02, 0.83], shadeTint: [0.97, 0.98, 1.02], liftTint: [0.02, 0.018, 0.02],
    foliage: [1.0, 0.98, 0.9],
  },
  {
    sun: '#ffc27e', sunPower: 3.7, elev: 33, azim: 30,
    sky: '#d6cfbd', ground: '#6e6232', hemi: 1.3,
    fill: '#e9cfa2', fillPower: 0.7,
    haze: '#c2b595', fogNear: 22, fogFar: 68, exposure: 1.0, bloom: 0.36,
    saturation: 1.05, lightTint: [1.1, 0.99, 0.8], shadeTint: [0.96, 0.96, 1.02], liftTint: [0.024, 0.016, 0.01],
    foliage: [1.02, 0.98, 0.88],
  },
  {
    sun: '#e8edf4', sunPower: 3.1, elev: 26, azim: 28,
    sky: '#c5cdd8', ground: '#5d6852', hemi: 1.4,
    fill: '#d5dce6', fillPower: 0.65,
    haze: '#aab5be', fogNear: 23, fogFar: 70, exposure: 0.99, bloom: 0.26,
    saturation: 0.9, lightTint: [1.0, 1.0, 1.03], shadeTint: [0.9, 0.96, 1.1], liftTint: [0.01, 0.02, 0.045],
    foliage: [0.92, 0.96, 0.96],
  },
  {
    sun: '#ffd6a1', sunPower: 4.0, elev: 44, azim: 35,
    sky: '#cfd7d6', ground: '#66733f', hemi: 1.4,
    fill: '#eadfc6', fillPower: 0.7,
    haze: '#b4c3b3', fogNear: 26, fogFar: 74, exposure: 1.0, bloom: 0.32,
    saturation: 1.04, lightTint: [1.07, 1.01, 0.86], shadeTint: [0.95, 0.98, 1.05], liftTint: [0.014, 0.02, 0.04],
    foliage: [1.02, 1.04, 0.96],
  },
]

type Curve = readonly number[]

// plant changes month by month, January first
const CURVES: Record<string, Curve> = {
  // deciduous trees: share of the canopy still on, autumn colour, fresh spring green
  leaves: [1, 1, 1, 0.95, 0.65, 0.15, 0, 0.05, 0.5, 0.9, 1, 1],
  autumn: [0, 0, 0.15, 0.6, 0.95, 1, 1, 0.4, 0, 0, 0, 0],
  fresh: [0, 0, 0, 0, 0, 0, 0, 0.3, 0.9, 1, 0.5, 0],
  // blossom tree: flowers open on bare wood in late winter
  blossomOn: [1, 1, 1, 0.95, 0.6, 0.1, 0, 0.5, 1, 1, 1, 1],
  blossom: [0, 0, 0, 0, 0, 0, 0, 0.9, 1, 0.85, 0.15, 0],
  fallen: [0, 0, 0.05, 0.5, 0.8, 0.9, 0.65, 0.3, 0.05, 0, 0, 0],
  // flowering shrubs: wattle and grevillea carry colour through winter, most others flower in spring
  leaf_yellow: [0.1, 0.05, 0.05, 0.1, 0.2, 0.5, 0.9, 1, 0.85, 0.45, 0.2, 0.1],
  leaf_red: [0.2, 0.15, 0.2, 0.35, 0.55, 0.75, 0.85, 0.9, 0.9, 0.7, 0.45, 0.3],
  leaf_purple: [0.6, 0.45, 0.25, 0.1, 0.05, 0.05, 0.1, 0.25, 0.6, 1, 1, 0.85],
  leaf_silver: [0.5, 0.4, 0.35, 0.3, 0.3, 0.3, 0.35, 0.5, 0.8, 1, 0.9, 0.7],
  leaf_jasmine: [0.3, 0.1, 0, 0, 0, 0, 0, 0.05, 0.3, 0.75, 1, 0.8],
  // lawn and grasses dry off in summer and are lush in winter
  dry: [0.65, 0.7, 0.45, 0.3, 0.2, 0.15, 0.15, 0.1, 0, 0, 0.15, 0.4],
  lush: [0, 0, 0, 0.2, 0.5, 0.8, 1, 0.8, 0.4, 0.1, 0, 0],
}

type Kind = 'DECIDUOUS' | 'BLOSSOM' | 'FALLEN' | 'GRASS' | 'FLOWERING' | 'EVERGREEN'

const KIND: Record<string, Kind> = {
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
}

// leaf colour that shows where flowers were, once a plant is out of flower
const LEAF_COLOUR: Record<string, string> = {
  leaf_yellow: '#5f8249',
  leaf_red: '#4f7444',
  leaf_purple: '#5d8747',
  leaf_silver: '#7e8e67',
  leaf_jasmine: '#3d6639',
  leaf_blossom: '#6a8c4f',
}

// street trees go gold, the blossom tree goes red, the garden tree a mix
const HUE_BIAS: Record<string, number> = { leaf_street: 0.35, leaf_blossom: -0.3, leaf_tree: 0.05 }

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
const FRAGMENT_DECL =
  'uniform float uShow;\nuniform float uBloom;\nuniform float uHueBias;\nuniform vec3 uLeafColour;\nuniform vec3 uTint;\nuniform float uFresh;\nuniform float uAutumn;\nuniform float uDry;\nvarying float vCardRand;\n'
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
  #elif !defined( FALLEN ) && !defined( GRASS )
    texel *= mix(vec3(1.0), vec3(1.04, 1.06, 0.9), uFresh);
  #endif
  texel *= uTint;
  vec3 seasonal = texel * tone;
  #ifdef GRASS
    seasonal = mix(seasonal, seasonal * vec3(1.32, 1.08, 0.55), uDry);
  #endif
  diffuseColor.rgb = seasonal;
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
  bloom: number
  saturation: number
  lightTint: Vector3
  shadeTint: Vector3
  liftTint: Vector3
  foliage: Vector3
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
    bloom: number(a.bloom, b.bloom),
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
}

export interface SeasonTargets {
  fog: Fog
  background: Color
  renderer: WebGLRenderer
  sun: DirectionalLight
  hemi: HemisphereLight
  fill: DirectionalLight
  centre: Vector3
  bloom: UnrealBloomPass
  paint: PaintPass
  ground: MeshStandardMaterial[]
}

// month-driven light and plants for one garden
export class Seasons {
  private shared = {
    uTint: { value: new Vector3(1, 1, 1) },
    uFresh: { value: 0 },
    uAutumn: { value: 0 },
    uDry: { value: 0 },
  }
  private materials = new Map<Material, { own: Own; kind: Kind; name: string }>()

  // leaves shade as one soft volume (same normal on both faces, shadows looked up just outside the clump)
  foliage(mesh: Mesh, shadowLift: number) {
    const material = mesh.material as MeshStandardMaterial
    let entry = this.materials.get(material)
    if (!entry) {
      const kind = KIND[material.name] ?? 'EVERGREEN'
      const own: Own = {
        uShow: { value: 1 },
        uBloom: { value: 1 },
        uHueBias: { value: HUE_BIAS[material.name] ?? 0 },
        uLeafColour: { value: new Color(LEAF_COLOUR[material.name] ?? '#5d8747') },
      }
      entry = { own, kind, name: material.name }
      this.materials.set(material, entry)
      material.defines = { ...material.defines, [kind]: '' }
      material.customProgramCacheKey = () => `foliage:${kind}:${shadowLift.toFixed(2)}`
      material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
        Object.assign(shader.uniforms, this.shared, own)
        const normals = ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', '')
        const shadows = ShaderChunk.shadowmap_vertex.replace(
          'directionalLightShadows[ i ].shadowNormalBias',
          `( directionalLightShadows[ i ].shadowNormalBias + ${shadowLift.toFixed(2)} )`,
        )
        shader.vertexShader =
          VERTEX_DECL +
          shader.vertexShader.replace('#include <shadowmap_vertex>', shadows).replace('#include <begin_vertex>', VERTEX_SHOW)
        shader.fragmentShader =
          FRAGMENT_DECL +
          shader.fragmentShader
            .replace('#include <normal_fragment_begin>', normals)
            .replace('#include <color_fragment>', FRAGMENT_SEASON)
      }
    }
    // shadows follow the same cards, so bare trees cast bare shadows
    const own = entry.own
    const depth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, map: material.map, alphaTest: 0.5 })
    depth.vertexColors = true
    depth.customProgramCacheKey = () => 'foliage-depth'
    depth.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
      shader.uniforms.uShow = own.uShow
      shader.vertexShader = VERTEX_DECL + shader.vertexShader.replace('#include <begin_vertex>', VERTEX_SHOW)
    }
    mesh.customDepthMaterial = depth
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
    to.bloom.strength = l.bloom
    to.paint.setGrade(l.saturation, l.lightTint, l.shadeTint, l.liftTint)

    this.shared.uTint.value.copy(l.foliage)
    this.shared.uFresh.value = curve(CURVES.fresh, month)
    this.shared.uAutumn.value = curve(CURVES.autumn, month)
    this.shared.uDry.value = curve(CURVES.dry, month)
    for (const { own, kind, name } of this.materials.values()) {
      own.uShow.value =
        kind === 'DECIDUOUS'
          ? curve(CURVES.leaves, month)
          : kind === 'BLOSSOM'
            ? curve(CURVES.blossomOn, month)
            : kind === 'FALLEN'
              ? curve(CURVES.fallen, month)
              : 1
      own.uBloom.value = kind === 'BLOSSOM' ? curve(CURVES.blossom, month) : CURVES[name] ? curve(CURVES[name], month) : 1
    }
    const dry = curve(CURVES.dry, month)
    const lush = curve(CURVES.lush, month)
    for (const m of to.ground) m.color.setRGB(1, 1, 1).lerp(STRAW, dry).lerp(LUSH, lush)
  }
}
