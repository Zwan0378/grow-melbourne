// Step one: pick a point on the map. Refuses a point on a building or a road, and warns
// if it is outside Melbourne or close to an existing report.
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Marker, type MapLibreMap } from 'maplibre-gl'
import { MapPin, Search, TriangleAlert } from 'lucide-react'

import { CanopyLegend } from '@/components/map/CanopyLegend'
import { MapModeToggle } from '@/components/map/MapModeToggle'
import { MapStack } from '@/components/map/MapStack'
import { useStackedMaps } from '@/components/map/useStackedMaps'
import { Panel } from '@/components/ui/Panel'
import { SUBURBS } from '@/data/suburbs'
import { TILT_ZOOM, dropElement } from '@/library/map/mapSetup'
import type { LatLng, Spot } from '@/types'

// Building footprints are drawn from this zoom, so that is where a click can be checked.
const PIN_ZOOM = TILT_ZOOM
const BUILDING_LAYERS = ['building', 'building-3d']
// Road layers: every drawn road line, at its drawn width; rail, paths and tunnels do not count.
const NOT_A_ROAD = /rail|path|pedestrian|pier|hatch|dash|^tunnel_/

type Refusal = 'zoom' | 'building' | 'road'

const REFUSALS: Record<Refusal, string> = {
  zoom: 'Zoom in closer to place the pin.',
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
  suburb?: string
  duplicates: Spot[]
  actions: ReactNode
}

export function StepLocation({ point, setPoint, green, setGreen, suburb, duplicates, actions }: StepLocationProps) {
  const pinsRef = useRef<Marker[]>([])
  const [jump, setJump] = useState('')
  const [refusal, setRefusal] = useState<Refusal | null>(null)
  // The form clears the point when the card closes; the refusal goes with it.
  const [seenPoint, setSeenPoint] = useState(point)
  if (seenPoint !== point) {
    setSeenPoint(point)
    if (!point) setRefusal(null)
  }

  // A tree cannot go on a roof or on the road: a click on either is refused.
  const onMap = useCallback(
    (map: MapLibreMap) => {
      map.on('click', (event) => {
        if (map.getZoom() < PIN_ZOOM) return setRefusal('zoom')
        const buildings = BUILDING_LAYERS.filter((id) => map.getLayer(id))
        if (map.queryRenderedFeatures(event.point, { layers: buildings }).length) return setRefusal('building')
        if (map.queryRenderedFeatures(event.point, { layers: roadLayers(map) }).length) return setRefusal('road')
        setRefusal(null)
        setPoint({ lat: event.lngLat.lat, lng: event.lngLat.lng })
      })
    },
    [setPoint],
  )
  const { baseContainer, greenContainer, baseMap, greenMap } = useStackedMaps({ green, onMap })

  // The pin sits on both maps. Runs on a mode change too, so a newly made green map gets it.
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

  const flyToSuburb = () => {
    const needle = jump.trim().toLowerCase()
    if (!needle) return
    const match =
      SUBURBS.find((s) => s.name.toLowerCase() === needle) ??
      SUBURBS.find((s) => s.postcode === needle) ??
      SUBURBS.find((s) => s.name.toLowerCase().startsWith(needle)) ??
      SUBURBS.find((s) => s.name.toLowerCase().includes(needle))
    if (match) {
      const map = (green ? greenMap.current : baseMap.current)!
      map.flyTo({ center: [match.lng, match.lat], zoom: 14, duration: 900 })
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
            width={240}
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
              onSubmit={(event) => {
                event.preventDefault()
                flyToSuburb()
              }}
              className="pointer-events-auto mx-auto flex max-w-[420px] items-center gap-2 rounded-full border border-[var(--line)] bg-[rgba(255,253,248,.94)] py-1 pl-4 pr-1.5 shadow-[var(--shadow-card)] backdrop-blur"
            >
              <Search size={15} strokeWidth={1.75} className="shrink-0 text-[var(--ink-3)]" />
              <label htmlFor="jump" className="sr-only">
                Jump to a suburb
              </label>
              <input
                id="jump"
                value={jump}
                onChange={(event) => setJump(event.target.value)}
                placeholder="Jump to a suburb or postcode"
                className="min-w-0 flex-1 bg-transparent py-2 text-[13.5px] outline-none placeholder:text-[var(--ink-3)]"
              />
              <button
                type="submit"
                className="rounded-full bg-[var(--leaf)] px-5 py-2 text-[13.5px] font-medium text-[var(--on-leaf)]"
              >
                Go
              </button>
            </form>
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
