// Grey-to-Green (Epic 4) scoring, done in the browser: the mesh block canopy file is a
// static asset, and the 200 m score around an address is worked out from it here.
import type { CanopyBlocks, LandUseCover, LatLng, NeighbourhoodCanopy } from '@/types'

const DATA_URL = `${import.meta.env.BASE_URL}canopy/canopyBlocks.geojson`

export const RADIUS_M = 200
// Points laid this far apart across the circle; a block counts by how many fall inside it.
const SAMPLE_STEP_M = 33
const LAT_M = 111320

type Block = CanopyBlocks['features'][number]

export async function fetchCanopyBlocks(): Promise<CanopyBlocks> {
  const response = await fetch(DATA_URL)
  if (!response.ok) throw new Error(`canopy data returned ${response.status}`)
  return response.json()
}

function gradeFromRate(rate: number): number {
  if (rate < 0.05) return 1
  if (rate < 0.15) return 2
  if (rate < 0.3) return 3
  if (rate < 0.5) return 4
  return 5
}

function polygonsOf(block: Block): number[][][][] {
  const { geometry } = block
  return geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
}

// West, south, east, north of every block, computed once per file and kept with it.
const BOUNDS = new WeakMap<CanopyBlocks, Float64Array>()

function boundsOf(blocks: CanopyBlocks): Float64Array {
  const known = BOUNDS.get(blocks)
  if (known) return known
  const bounds = new Float64Array(blocks.features.length * 4)
  blocks.features.forEach((block, index) => {
    let west = Infinity
    let south = Infinity
    let east = -Infinity
    let north = -Infinity
    for (const polygon of polygonsOf(block)) {
      for (const [lng, lat] of polygon[0]) {
        if (lng < west) west = lng
        if (lng > east) east = lng
        if (lat < south) south = lat
        if (lat > north) north = lat
      }
    }
    bounds.set([west, south, east, north], index * 4)
  })
  BOUNDS.set(blocks, bounds)
  return bounds
}

// Ray cast from the point along the x axis.
function inRing(ring: number[][], x: number, y: number): boolean {
  let inside = false
  for (let i = 1; i < ring.length; i++) {
    const [ax, ay] = ring[i - 1]
    const [bx, by] = ring[i]
    if (ay > y !== by > y && x < ax + ((y - ay) / (by - ay)) * (bx - ax)) inside = !inside
  }
  return inside
}

function inBlock(block: Block, x: number, y: number): boolean {
  return polygonsOf(block).some(
    (polygon) => inRing(polygon[0], x, y) && !polygon.slice(1).some((hole) => inRing(hole, x, y)),
  )
}

// A grid of points covering the circle, in degrees, with the box around them.
function samplesAround(point: LatLng): { samples: number[][]; box: number[] } {
  const dLat = SAMPLE_STEP_M / LAT_M
  const dLng = SAMPLE_STEP_M / (LAT_M * Math.cos((point.lat * Math.PI) / 180))
  const steps = Math.floor(RADIUS_M / SAMPLE_STEP_M)
  const samples: number[][] = []
  for (let row = -steps; row <= steps; row++) {
    for (let col = -steps; col <= steps; col++) {
      if (Math.hypot(row, col) * SAMPLE_STEP_M > RADIUS_M) continue
      samples.push([point.lng + col * dLng, point.lat + row * dLat])
    }
  }
  const box = [point.lng - steps * dLng, point.lat - steps * dLat, point.lng + steps * dLng, point.lat + steps * dLat]
  return { samples, box }
}

// Canopy over the ground within the radius: each sample point takes the canopy of the block
// it falls in, so a block counts by how much of the circle it covers. Graded on the
// project's thresholds, and split by land use the same way. Null when no block covers the circle.
export function neighbourhoodCanopy(blocks: CanopyBlocks, point: LatLng): NeighbourhoodCanopy | null {
  const { samples, box } = samplesAround(point)
  const [west, south, east, north] = box
  const bounds = boundsOf(blocks)

  const byUse = new Map<string, { count: number; weighted: number; ids: string[] }>()
  let covered = 0
  let weighted = 0
  let counted = 0
  blocks.features.forEach((block, index) => {
    const at = index * 4
    if (bounds[at] > east || bounds[at + 2] < west || bounds[at + 1] > north || bounds[at + 3] < south) return
    const count = samples.filter(([lng, lat]) => inBlock(block, lng, lat)).length
    if (!count) return
    const { cat, canopy, mb } = block.properties
    covered += count
    weighted += canopy * count
    counted += 1
    const use = byUse.get(cat) ?? { count: 0, weighted: 0, ids: [] }
    use.count += count
    use.weighted += canopy * count
    use.ids.push(mb)
    byUse.set(cat, use)
  })
  if (!covered) return null

  const landUse: LandUseCover[] = [...byUse]
    .sort((a, b) => b[1].count - a[1].count)
    .map(([cat, use]) => ({ cat, canopy: Math.round((use.weighted / use.count) * 10) / 10, ids: use.ids }))

  const canopy = weighted / covered
  return {
    canopy: Math.round(canopy * 10) / 10,
    grade: gradeFromRate(canopy / 100),
    blocks: counted,
    landUse,
  }
}
