import { Color, Mesh, MeshBasicMaterial, MeshStandardMaterial, Vector3 } from 'three'
import type { Group, Object3D } from 'three'

interface Pigment {
  dark: string
  light: string
  roughness: number
  grain: number
  fill: number
  detail?: number
  fleck?: number
  bump?: number
  hatch?: number
  ink?: number
}

const PIGMENTS = {
  clay: { dark: '#93472c', light: '#e2a177', roughness: 0.94, grain: 0.28, fill: 0.24, detail: 65, bump: 0.0011, ink: 0.12 },
  enamel: { dark: '#28566b', light: '#77b7ca', roughness: 0.34, grain: 0.025, fill: 0.22, bump: 0.00006, ink: 0.11 },
  nursery: { dark: '#202e2b', light: '#64706a', roughness: 0.83, grain: 0.055, fill: 0.18, bump: 0.00013, ink: 0.08 },
  soil: { dark: '#382519', light: '#b38b5d', roughness: 1, grain: 0.24, fill: 0.18, detail: 58, fleck: 0.18, bump: 0.0007 },
  backfill: { dark: '#624329', light: '#c39a65', roughness: 1, grain: 0.2, fill: 0.18, detail: 64, fleck: 0.12, bump: 0.0005 },
  cut: { dark: '#624329', light: '#c39a65', roughness: 1, grain: 0.16, fill: 0.3, detail: 64, fleck: 0.1, hatch: 0.045 },
  mulch: { dark: '#51331e', light: '#cb9655', roughness: 1, grain: 0.065, fill: 0.18, bump: 0.0002 },
  bark: { dark: '#55381f', light: '#b98b52', roughness: 0.96, grain: 0.07, fill: 0.2, bump: 0.00016, ink: 0.08 },
  stake: { dark: '#84613a', light: '#d4bb87', roughness: 0.96, grain: 0.045, fill: 0.15, bump: 0.00012 },
  section: { dark: '#47301f', light: '#ce9e6b', roughness: 1, grain: 0.035, fill: 0, hatch: 0.035 },
} satisfies Record<string, Pigment>

type Finish = keyof typeof PIGMENTS | 'leaf'

const PARTS: Record<string, Finish> = {
  BigPot: 'clay',
  Can: 'enamel',
  NurseryPot: 'nursery',
  Rootball: 'soil',
  Rootball_half: 'soil',
  PotMix: 'soil',
  Pit_hole: 'soil',
  Pit_back: 'section',
  Pit_left: 'section',
  Pit_right: 'section',
  Pit_front: 'section',
  Pit_floor: 'soil',
  Backfill_top: 'backfill',
  Backfill_front: 'backfill',
  Backfill_cut: 'cut',
  Mulch_back: 'mulch',
  Mulch_front: 'mulch',
  Mulch_bed: 'soil',
  Mulchbed_front: 'soil',
  Stakes: 'stake',
}

const GRAIN = /* glsl */ `
  varying vec3 vArtPosition;
  uniform vec3 uArtDark;
  uniform vec3 uArtLight;
  uniform float uArtGrain;
  uniform float uArtHatch;
  uniform float uArtDetail;
  uniform float uArtFleck;
  float artHash(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }
  float artNoise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(artHash(i), artHash(i + vec3(1, 0, 0)), f.x), mix(artHash(i + vec3(0, 1, 0)), artHash(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(artHash(i + vec3(0, 0, 1)), artHash(i + vec3(1, 0, 1)), f.x), mix(artHash(i + vec3(0, 1, 1)), artHash(i + vec3(1, 1, 1)), f.x), f.y),
      f.z
    );
  }
`

// Grain stays on the object and fades before it becomes smaller than a pixel.
const SURFACE = /* glsl */ `
  float artFootprint = max(max(fwidth(vArtPosition.x), fwidth(vArtPosition.y)), fwidth(vArtPosition.z));
  float artFilter = 1.0 - smoothstep(0.25, 0.9, artFootprint * uArtDetail);
  float artFine = mix(0.5, artNoise(vArtPosition * uArtDetail), artFilter);
  float artBroad = artNoise(vArtPosition * 17.0);
  float artTexture = (artFine - 0.5) * 0.55 + (artBroad - 0.5) * 0.45;
  float artLuma = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  float artTone = clamp(pow(max(artLuma, 0.0), 0.4545), 0.0, 1.0);
  diffuseColor.rgb = mix(uArtDark, uArtLight, artTone);
  diffuseColor.rgb *= 1.0 + artTexture * uArtGrain * 2.0;
  float artFleckWidth = clamp(fwidth(artFine) * 0.5, 0.01, 0.035);
  float artFleck = smoothstep(0.84 - artFleckWidth, 0.92 + artFleckWidth, artFine) * artFilter;
  diffuseColor.rgb = mix(diffuseColor.rgb, uArtLight, artFleck * uArtFleck);
`

// Keep the soil layers, grass line and fine roots painted into the original section.
const SECTION = /* glsl */ `
  float artFootprint = max(max(fwidth(vArtPosition.x), fwidth(vArtPosition.y)), fwidth(vArtPosition.z));
  float artFine = mix(0.5, artNoise(vArtPosition * 115.0), 1.0 - smoothstep(0.25, 0.9, artFootprint * 115.0));
  diffuseColor.rgb = pow(max(diffuseColor.rgb, vec3(0.0)), vec3(0.92)) * vec3(1.14, 1.01, 0.89);
  diffuseColor.rgb *= 1.0 + (artFine - 0.5) * uArtGrain;
`

const HATCH = /* glsl */ `
  float artLine = dot(vArtPosition, vec3(0.82, 1.0, 0.57)) * 84.0;
  float artWidth = max(fwidth(artLine), 0.015);
  float artHatch = 1.0 - smoothstep(0.035, 0.035 + artWidth, abs(fract(artLine) - 0.5));
  artHatch *= 1.0 - smoothstep(0.2, 0.65, artWidth);
  diffuseColor.rgb *= 1.0 - artHatch * uArtHatch;
`

// A tiny bump changes the reflected light without changing the model or its silhouette.
const BUMP = /* glsl */ `
  vec3 artDx = dFdx(-vViewPosition);
  vec3 artDy = dFdy(-vViewPosition);
  vec3 artRx = cross(artDy, normal);
  vec3 artRy = cross(normal, artDx);
  float artDet = dot(artDx, artRx);
  float artHeight = artTexture * uArtBump;
  vec3 artGradient = sign(artDet) * (dFdx(artHeight) * artRx + dFdy(artHeight) * artRy);
  normal = normalize(max(abs(artDet), 0.00000001) * normal - artGradient);
`

// A little pigment remains readable in shade, like a painted botanical plate.
const SHADE = /* glsl */ `
  outgoingLight += diffuseColor.rgb * uArtFill;
  float artFacing = abs(dot(normal, normalize(vViewPosition)));
  outgoingLight *= 1.0 - uArtInk * (1.0 - smoothstep(0.05, 0.32, artFacing));
`

function finish(mesh: Mesh, kind: Finish) {
  const source = mesh.material
  if (!(source instanceof MeshStandardMaterial || source instanceof MeshBasicMaterial)) return
  if (['roots', 'roots_half', 'rootball_cut'].includes(source.name)) return
  const material = source.clone()
  const before = source.onBeforeCompile
  const key = source.customProgramCacheKey()
  const lit = material instanceof MeshStandardMaterial
  const pigment: Pigment | null = kind === 'leaf' ? null : PIGMENTS[kind]
  if (pigment) {
    if (kind === 'section') material.color.set('#ffffff')
    if (lit) {
      material.roughness = pigment.roughness
      material.metalness = 0
    }
  }
  const scale = mesh.getWorldScale(new Vector3())
  const surface = kind === 'leaf' ? 'leaf' : kind === 'section' ? 'section' : 'pigment'
  const bump = lit && !!pigment?.bump
  material.customProgramCacheKey = () => `${key}:tutorial-art:${surface}:${lit}:${bump}:${!!pigment?.hatch}:1`
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer)
    if (!pigment) {
      // Seasonal colour, wind, alpha and the depth pass keep their existing uniforms.
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <alphamap_fragment>',
        `diffuseColor.rgb = max(vec3(0.0), diffuseColor.rgb * 1.15 - vec3(0.012));\n#include <alphamap_fragment>`,
      ).replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * 0.24;\n#include <opaque_fragment>')
      return
    }
    Object.assign(shader.uniforms, {
      uArtScale: { value: scale },
      uArtDark: { value: new Color(pigment.dark) },
      uArtLight: { value: new Color(pigment.light) },
      uArtGrain: { value: pigment.grain },
      uArtHatch: { value: pigment.hatch ?? 0 },
      uArtDetail: { value: pigment.detail ?? 115 },
      uArtFleck: { value: pigment.fleck ?? 0 },
      uArtFill: { value: pigment.fill },
      uArtBump: { value: pigment.bump ?? 0 },
      uArtInk: { value: pigment.ink ?? 0 },
    })
    shader.vertexShader = `varying vec3 vArtPosition;\nuniform vec3 uArtScale;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvArtPosition = position * uArtScale;',
    )
    shader.fragmentShader = `${GRAIN}\nuniform float uArtFill;\nuniform float uArtBump;\nuniform float uArtInk;\n${shader.fragmentShader}`.replace(
      '#include <alphamap_fragment>',
      `${kind === 'section' ? SECTION : SURFACE}\n${pigment.hatch ? HATCH : ''}\n#include <alphamap_fragment>`,
    )
    if (lit) {
      if (bump) shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${BUMP}`)
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `${SHADE}\n#include <opaque_fragment>`)
    }
  }
  mesh.material = material
}

export function styleTutorial(root: Object3D, plant?: Group) {
  root.updateMatrixWorld(true)
  for (const [name, kind] of Object.entries(PARTS)) {
    root.getObjectByName(name)?.traverse((object) => {
      if (object instanceof Mesh) finish(object, kind)
    })
  }
  plant?.traverse((object) => {
    if (object instanceof Mesh) finish(object, object.name === 'Sapling' ? 'leaf' : 'bark')
  })
}
