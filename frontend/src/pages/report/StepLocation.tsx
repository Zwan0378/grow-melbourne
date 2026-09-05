// Step one: pick a point on the map. Warns if it is outside Melbourne or close
// to an existing report.
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { AttributionControl, MapLibreMap, Marker, NavigationControl } from 'maplibre-gl'
import { MapPin, Search, TriangleAlert } from 'lucide-react'

import { Panel } from '@/components/ui/Panel'
import { SUBURBS } from '@/data/suburbs'
import {
  dropElement,
  MAP_ATTRIBUTION,
  MAP_STYLE,
  MAX_ZOOM,
  MELBOURNE_BOUNDS,
  MELBOURNE_CENTRE,
  MIN_ZOOM,
} from '@/library/map'
import type { LatLng, Spot } from '@/types'

interface StepLocationProps {
  point: LatLng | null
  setPoint: (point: LatLng) => void
  suburb?: string
  duplicates: Spot[]
  actions: ReactNode
}

export function StepLocation({ point, setPoint, suburb, duplicates, actions }: StepLocationProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const pinRef = useRef<Marker | null>(null)
  const [jump, setJump] = useState('')

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return

    const map = new MapLibreMap({
      container: containerRef.current,
      style: MAP_STYLE,
      center: [MELBOURNE_CENTRE.lng, MELBOURNE_CENTRE.lat],
      zoom: 11,
      minZoom: MIN_ZOOM,
      maxZoom: MAX_ZOOM,
      maxBounds: MELBOURNE_BOUNDS,
      renderWorldCopies: false,
      dragRotate: false,
      pitchWithRotate: false,
      attributionControl: false,
    })

    map.touchZoomRotate.disableRotation()
    map.addControl(
      new AttributionControl({ customAttribution: MAP_ATTRIBUTION, compact: true }),
    )
    map.addControl(new NavigationControl({ showCompass: false }), 'bottom-right')

    const container = map.getContainer()
    map.on('movestart', () => container.classList.add('is-moving'))
    map.on('moveend', () => container.classList.remove('is-moving'))
    map.on('click', (event) => setPoint({ lat: event.lngLat.lat, lng: event.lngLat.lng }))
    mapRef.current = map

    return () => {
      map.remove()
      mapRef.current = null
    }
  }, [setPoint])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (pinRef.current) {
      pinRef.current.remove()
      pinRef.current = null
    }
    if (point) {
      pinRef.current = new Marker({ element: dropElement(), anchor: 'bottom' })
        .setLngLat([point.lng, point.lat])
        .addTo(map)
    }
  }, [point])

  const flyToSuburb = () => {
    const needle = jump.trim().toLowerCase()
    if (!needle) return
    const match =
      SUBURBS.find((s) => s.name.toLowerCase() === needle) ??
      SUBURBS.find((s) => s.postcode === needle) ??
      SUBURBS.find((s) => s.name.toLowerCase().startsWith(needle)) ??
      SUBURBS.find((s) => s.name.toLowerCase().includes(needle))
    if (match && mapRef.current) {
      mapRef.current.flyTo({ center: [match.lng, match.lat], zoom: 14, duration: 900 })
    }
  }

  return (
    <div className="grid min-h-0 gap-4 lg:h-full lg:grid-cols-[1.38fr_0.62fr]">
      <Panel className="flex min-h-[360px] flex-col">
        <div className="relative min-h-0 flex-1 overflow-hidden rounded-[var(--r-lg)]">
          <div ref={containerRef} className="absolute inset-0" />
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
                point && !suburb
                  ? { borderColor: 'rgba(138,97,4,.3)', background: 'rgba(242,183,5,.1)' }
                  : { borderColor: 'var(--line)', background: 'var(--sunk)' }
              }
            >
              {!point ? (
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
              The coloured dots are locations already on the map. The shipped version resolves the
              pin to a street address; this iteration shows coordinates.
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
