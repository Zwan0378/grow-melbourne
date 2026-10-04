import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode, RefObject } from 'react'
import { Marker, type MapLibreMap, type PointLike } from 'maplibre-gl'
import { MapPin, Search, TriangleAlert } from 'lucide-react'

import { CanopyLegend } from '@/components/map/CanopyLegend'
import { MapModeToggle } from '@/components/map/MapModeToggle'
import { MapStack } from '@/components/map/MapStack'
import { useStackedMaps } from '@/components/map/useStackedMaps'
import { Panel } from '@/components/ui/Panel'
import { prefersReducedMotion } from '@/library/animation'
import { TILT_ZOOM, cameraOf, dropElement } from '@/library/map/mapSetup'
import { watchLocationTiles } from '@/library/map/locationTiles'
import { PLACE_NOTES, flyToPlace, locatePlace } from '@/library/search/placeSearch'
import type { LatLng, Spot } from '@/types'

const PIN_ZOOM = TILT_ZOOM
const BUILDING_LAYERS = ['building', 'building-3d']
const NOT_A_ROAD = /rail|path|pedestrian|pier|hatch|dash|^tunnel_/

type Refusal = 'zoom' | 'check' | 'loading' | 'failed' | 'building' | 'road'

const REFUSALS: Record<Refusal, string> = {
  zoom: 'Zoom in closer to place the pin.',
  check: 'Bring the pin into view and zoom in closer so it can be checked.',
  loading: 'One moment, the map is still loading around the pin.',
  failed: 'The map could not load the buildings or roads needed to check this pin. Zoom out and in again, or reload the page, then try again.',
  building: 'That spot is a building. Choose the footpath, nature strip or park edge beside it.',
  road: 'That spot is on the road. Choose the footpath, nature strip or park edge beside it.',
}

function roadLayers(map: MapLibreMap): string[] {
  return map
    .getStyle()
    .layers.filter((layer) => layer.type === 'line' && layer['source-layer'] === 'transportation' && !NOT_A_ROAD.test(layer.id))
    .map((layer) => layer.id)
}

interface StepLocationProps {
  point: LatLng | null
  setPoint: (point: LatLng) => void
  green: boolean
  setGreen: (green: boolean) => void
  jump: string
  setJump: (jump: string) => void
  open: boolean
  from: RefObject<MapLibreMap | null>
  suburb?: string
  duplicates: Spot[]
  actions: ReactNode
  // tells the page when the pin cannot be used, so it cannot be sent
  onRefusal: (refused: boolean) => void
}

// the same test a click gets: nothing on a building or a road
function refusalAt(map: MapLibreMap, pixel: PointLike): Refusal | null {
  const buildings = BUILDING_LAYERS.filter((id) => map.getLayer(id))
  if (map.queryRenderedFeatures(pixel, { layers: buildings }).length) return 'building'
  if (map.queryRenderedFeatures(pixel, { layers: roadLayers(map) }).length) return 'road'
  return null
}

export function StepLocation({
  point,
  setPoint,
  green,
  setGreen,
  jump,
  setJump,
  open,
  from,
  suburb,
  duplicates,
  actions,
  onRefusal,
}: StepLocationProps) {
  const pinsRef = useRef<Marker[]>([])
  const [jumpNote, setJumpNote] = useState<string | null>(null)
  const [jumping, setJumping] = useState(false)
  const jumpRef = useRef(0)
  const [refusal, setRefusal] = useState<Refusal | null>(null)
  const [seenPoint, setSeenPoint] = useState(point)
  if (seenPoint !== point) {
    setSeenPoint(point)
    if (!point) setRefusal(null)
  }
  const tileChecks = useRef(new WeakMap<MapLibreMap, ReturnType<typeof watchLocationTiles>>())
  const rejectedClick = useRef<Refusal | null>(null)
  useEffect(() => {
    rejectedClick.current = null
  }, [point])

  const refuse = useCallback(
    (kind: Refusal | null) => {
      setRefusal(kind)
      onRefusal(kind !== null)
    },
    [onRefusal],
  )

  const onMap = useCallback(
    (map: MapLibreMap) => {
      const tiles = watchLocationTiles(map)
      tileChecks.current.set(map, tiles)
      map.on('click', (event) => {
        rejectedClick.current = null
        const reject = (kind: Refusal) => {
          rejectedClick.current = kind
          refuse(kind)
        }
        if (map.getZoom() < PIN_ZOOM) return reject('zoom')
        const at = { lat: event.lngLat.lat, lng: event.lngLat.lng }
        const status = tiles.status(at)
        if (status === 'ready' && map.loaded()) {
          const refused = refusalAt(map, event.point)
          if (refused) return reject(refused)
          refuse(null)
        } else {
          // the map is still fetching what the check reads: hold the pin and let the idle check below decide
          refuse(status === 'failed' ? 'failed' : 'loading')
        }
        setPoint(at)
      })
    },
    [setPoint, refuse],
  )
  const { baseContainer, greenContainer, baseMap, greenMap } = useStackedMaps({ green, onMap })

  // a pin that came from the Explore map, or was dropped before the tiles arrived, cannot be used until this
  // map has drawn that spot close enough to run the same check. Keep checking after a mode switch.
  useEffect(() => {
    if (!open || !point) return
    const map = (green ? greenMap.current : baseMap.current)!
    const check = () => {
      if (rejectedClick.current) return refuse(rejectedClick.current)
      const pixel = map.project([point.lng, point.lat])
      const canvas = map.getCanvas()
      const onScreen = pixel.x >= 0 && pixel.y >= 0 && pixel.x <= canvas.clientWidth && pixel.y <= canvas.clientHeight
      if (map.getZoom() < PIN_ZOOM || !onScreen) return refuse('check')
      const status = tileChecks.current.get(map)?.status(point) ?? 'loading'
      if (status === 'failed') return refuse('failed')
      if (!map.loaded()) return refuse('loading')
      if (status !== 'ready') return refuse('check')
      refuse(refusalAt(map, pixel))
    }
    check()
    map.on('idle', check)
    map.on('sourcedataloading', check)
    map.on('error', check)
    map.triggerRepaint()
    return () => {
      map.off('idle', check)
      map.off('sourcedataloading', check)
      map.off('error', check)
    }
  }, [open, point, green, baseMap, greenMap, refuse])

  useEffect(() => {
    const source = from.current
    if (!open || !source) return
    const view = cameraOf(source)
    baseMap.current?.jumpTo(view)
    greenMap.current?.jumpTo(view)
  }, [open, from, baseMap, greenMap])

  useEffect(() => {
    pinsRef.current.forEach((pin) => pin.remove())
    pinsRef.current = []
    if (!point) return
    for (const map of [baseMap.current, greenMap.current]) {
      if (!map) continue
      pinsRef.current.push(
        new Marker({ element: dropElement(), anchor: 'bottom' }).setLngLat([point.lng, point.lat]).addTo(map),
      )
    }
  }, [point, green, baseMap, greenMap])

  const onJump = async (event: FormEvent) => {
    event.preventDefault()
    const search = ++jumpRef.current
    setJumpNote(null)
    setJumping(true)
    try {
      const result = await locatePlace(jump)
      if (search !== jumpRef.current) return
      const map = (green ? greenMap.current : baseMap.current)!
      if (result.kind === 'found') flyToPlace(map, result.target, 40, prefersReducedMotion() ? 0 : 900)
      else if (result.kind === 'outside') setJumpNote(PLACE_NOTES.outside(result.query))
      else if (result.kind === 'unknown') setJumpNote(PLACE_NOTES.unknown(result.query))
    } catch {
      if (search === jumpRef.current) setJumpNote(PLACE_NOTES.down)
    } finally {
      if (search === jumpRef.current) setJumping(false)
    }
  }

  return (
    <div className="grid min-h-0 gap-4 lg:h-full lg:grid-cols-[1.38fr_0.62fr]">
      <Panel className="flex min-h-[360px] flex-col">
        <div className="relative min-h-0 flex-1 overflow-hidden rounded-[var(--r-lg)]">
          <MapStack green={green} baseContainer={baseContainer} greenContainer={greenContainer} />
          <MapModeToggle
            green={green}
            labels={['Map', 'Tree canopy']}
            width={216}
            onChange={setGreen}
            className="absolute bottom-3 left-1/2 z-[500] -translate-x-1/2"
          />
          <div
            inert={!green}
            className={`absolute bottom-3 left-3 z-[500] w-[176px] rounded-2xl border border-[var(--line)] bg-[rgba(255,253,248,.94)] px-3.5 py-2.5 shadow-[var(--shadow-card)] backdrop-blur transition-opacity duration-500 max-sm:bottom-[64px] ${
              green ? 'opacity-100' : 'opacity-0'
            }`}
          >
            <CanopyLegend />
          </div>
          <div className="pointer-events-none absolute inset-x-0 top-0 z-[500] p-3">
            <form
              onSubmit={onJump}
              className="pointer-events-auto mx-auto flex max-w-[420px] items-center gap-2 rounded-full border border-[var(--line)] bg-[rgba(255,253,248,.94)] py-1 pl-4 pr-1.5 shadow-[var(--shadow-card)] backdrop-blur"
            >
              <Search size={15} strokeWidth={1.75} className="shrink-0 text-[var(--ink-3)]" />
              <label htmlFor="jump" className="sr-only">
                Jump to a suburb, street or council
              </label>
              <input
                id="jump"
                value={jump}
                onChange={(event) => {
                  setJump(event.target.value)
                  setJumpNote(null)
                }}
                placeholder="Jump to a suburb, street or postcode"
                autoComplete="off"
                className="min-w-0 flex-1 bg-transparent py-2 text-[13.5px] outline-none placeholder:text-[var(--ink-3)]"
              />
              <button
                type="submit"
                disabled={jumping}
                className="rounded-full bg-[var(--leaf)] px-5 py-2 text-[13.5px] font-medium text-[var(--on-leaf)] disabled:opacity-60"
              >
                {jumping ? 'Finding…' : 'Go'}
              </button>
            </form>
            {jumpNote && (
              <p
                role="alert"
                className="pointer-events-auto mx-auto mt-2 max-w-[420px] rounded-2xl border border-[rgba(217,45,32,.28)] bg-[rgba(255,253,248,.94)] px-4 py-2 text-[12.5px] leading-relaxed text-[var(--heat)] shadow-[var(--shadow-card)] backdrop-blur"
              >
                {jumpNote}
              </p>
            )}
          </div>
        </div>
      </Panel>

      <div className="flex flex-col gap-4 lg:h-full">
        <Panel>
          <div className="p-7">
            <h2 className="text-[20px] font-semibold tracking-[-0.02em]">Drop a pin</h2>
            <p className="mt-2 text-[13.5px] leading-relaxed text-[var(--ink-2)]">
              Click the spot on the map. Anywhere on public land counts: a nature strip, a footpath,
              a park edge, a school frontage.
            </p>

            <div
              className="mt-5 rounded-[var(--r-sm)] border p-4"
              style={
                refusal || (point && !suburb)
                  ? { borderColor: 'rgba(138,97,4,.3)', background: 'rgba(242,183,5,.1)' }
                  : { borderColor: 'var(--line)', background: 'var(--sunk)' }
              }
            >
              {refusal ? (
                <p
                  className="flex items-start gap-2 text-[13.5px] font-medium leading-snug"
                  style={{ color: 'var(--warn-ink)' }}
                >
                  <TriangleAlert size={14} strokeWidth={2} className="mt-[3px] shrink-0" />
                  {REFUSALS[refusal]}
                </p>
              ) : !point ? (
                <p className="text-[13px] leading-relaxed text-[var(--ink-3)]">
                  No point chosen yet.
                </p>
              ) : suburb ? (
                <>
                  <p className="flex items-center gap-2 text-[13.5px] font-medium text-[var(--ink)]">
                    <MapPin size={14} strokeWidth={2} style={{ color: 'var(--leaf)' }} />
                    {suburb}
                  </p>
                  <p className="mt-1.5 font-tech text-[12px] text-[var(--ink-3)]">
                    {point.lat.toFixed(5)}, {point.lng.toFixed(5)}
                  </p>
                </>
              ) : (
                <>
                  <p
                    className="flex items-center gap-2 text-[13.5px] font-medium"
                    style={{ color: 'var(--warn-ink)' }}
                  >
                    <TriangleAlert size={14} strokeWidth={2} />
                    Outside Greater Melbourne
                  </p>
                  <p className="mt-1.5 font-tech text-[12px] text-[var(--ink-3)]">
                    {point.lat.toFixed(5)}, {point.lng.toFixed(5)}
                  </p>
                  <p className="mt-2 text-[12px] leading-relaxed text-[var(--ink-3)]">
                    This site covers the Greater Melbourne area. Choose a point closer to a suburb we
                    cover.
                  </p>
                </>
              )}
            </div>

            <p className="mt-4 text-[11.5px] leading-relaxed text-[var(--ink-3)]">
              The pin is matched to the nearest street when the report is sent.
            </p>
          </div>
        </Panel>

        {duplicates.length > 0 && (
          <Panel className="!border-[rgba(138,97,4,.3)] !bg-[rgba(242,183,5,.1)]">
            <div className="p-6">
              <p
                className="flex items-center gap-2 text-[13.5px] font-medium"
                style={{ color: 'var(--warn-ink)' }}
              >
                <TriangleAlert size={15} strokeWidth={2} />
                Already reported here
              </p>
              <ul className="mt-3 space-y-2">
                {duplicates.map((spot) => (
                  <li key={spot.id} className="text-[13px] leading-snug text-[var(--ink-2)]">
                    <span className="text-[var(--ink)]">
                      {spot.reports} {spot.reports === 1 ? 'report' : 'reports'} already
                    </span>
                    <br />
                    <span className="text-[12px] text-[var(--ink-3)]">
                      {spot.street ?? `${spot.suburb} area`}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-[12px] leading-relaxed text-[var(--ink-3)]">
                Adding your report to the same place makes the case stronger. Continue if yours is a
                different problem.
              </p>
            </div>
          </Panel>
        )}

        <div className="pt-1 lg:mt-auto lg:pt-0">{actions}</div>
      </div>
    </div>
  )
}
