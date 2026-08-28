import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import * as L from 'leaflet'
import { MapPin, Search, TriangleAlert } from 'lucide-react'

import { Panel } from '@/components/ui/Panel'
import { MAP_ITEMS } from '@/data/mapItems'
import { MAP_SUBURBS, MELBOURNE_CENTRE } from '@/data/mapSuburbs'
import { dropIcon, MELBOURNE_BOUNDS, MIN_ZOOM, TILE_OPTIONS, TILE_URL } from '@/utilities/leaflet'
import type { LatLng, MapItem } from '@/types'

interface StepLocationProps {
  point: LatLng | null
  setPoint: (point: LatLng) => void
  suburb?: string
  duplicates: MapItem[]
  actions: ReactNode
}

export function StepLocation({ point, setPoint, suburb, duplicates, actions }: StepLocationProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const pinRef = useRef<L.Marker | null>(null)
  const [jump, setJump] = useState('')

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return

    const map = L.map(containerRef.current, {
      center: [MELBOURNE_CENTRE.lat, MELBOURNE_CENTRE.lng],
      zoom: 11,
      minZoom: MIN_ZOOM,
      maxBounds: MELBOURNE_BOUNDS,
      maxBoundsViscosity: 1,
      zoomControl: false,
    })

    L.tileLayer(TILE_URL, TILE_OPTIONS).addTo(map)
    L.control.zoom({ position: 'bottomright' }).addTo(map)

    MAP_ITEMS.forEach((item) => {
      L.circleMarker([item.lat, item.lng], {
        radius: 6,
        color: '#FFFDF8',
        weight: 2,
        fillColor: item.kind === 'event' ? '#2A7047' : '#C05A34',
        fillOpacity: 0.9,
      })
        .addTo(map)
        .bindTooltip(item.title, { direction: 'top', offset: [0, -8] })
    })

    map.on('click', (event) => setPoint({ lat: event.latlng.lat, lng: event.latlng.lng }))
    mapRef.current = map
    setTimeout(() => map.invalidateSize(), 60)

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
      pinRef.current = L.marker([point.lat, point.lng], { icon: dropIcon() }).addTo(map)
    }
  }, [point])

  const flyToSuburb = () => {
    const needle = jump.trim().toLowerCase()
    const match = MAP_SUBURBS.find(
      (s) => s.name.toLowerCase().includes(needle) || s.postcode.includes(needle),
    )
    if (match && mapRef.current) {
      mapRef.current.flyTo([match.lat, match.lng], 14, { duration: 0.9 })
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1.38fr_0.62fr]">
      <Panel className="overflow-hidden">
        <div className="relative overflow-hidden rounded-[var(--r-lg)]">
          <div ref={containerRef} className="h-[52vh] min-h-[380px] w-full" />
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

            <div className="mt-5 rounded-[var(--r-sm)] border border-[var(--line)] bg-[var(--sunk)] p-4">
              {point ? (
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
                <p className="text-[13px] leading-relaxed text-[var(--ink-3)]">
                  No point chosen yet.
                </p>
              )}
            </div>

            <p className="mt-4 text-[11.5px] leading-relaxed text-[var(--ink-3)]">
              The coloured dots are locations already on the map. The shipped version resolves the
              pin to a street address; this iteration shows coordinates.
            </p>
          </div>
        </Panel>

        {duplicates.length > 0 && (
          <Panel className="!border-[rgba(168,128,43,.34)] !bg-[rgba(168,128,43,.07)]">
            <div className="p-6">
              <p
                className="flex items-center gap-2 text-[13.5px] font-medium"
                style={{ color: 'var(--warn)' }}
              >
                <TriangleAlert size={15} strokeWidth={2} />
                Already reported here
              </p>
              <ul className="mt-3 space-y-2">
                {duplicates.map((item) => (
                  <li key={item.id} className="text-[13px] leading-snug text-[var(--ink-2)]">
                    <span className="text-[var(--ink)]">{item.title}</span>
                    <br />
                    <span className="text-[12px] text-[var(--ink-3)]">{item.street}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-[12px] leading-relaxed text-[var(--ink-3)]">
                Supporting the existing request carries more weight than a second one. You can still
                continue if yours is a different problem.
              </p>
            </div>
          </Panel>
        )}

        <div className="pt-1 lg:mt-auto lg:pt-0">{actions}</div>
      </div>
    </div>
  )
}
