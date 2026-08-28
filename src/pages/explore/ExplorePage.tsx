import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as L from 'leaflet'
import { CalendarDays, Check, ChevronRight, ChevronUp, MapPin, Search, X } from 'lucide-react'

import { NavBar } from '@/components/layout/NavBar'
import { MAP_ITEMS, PRIORITY_COLOUR, PRIORITY_FILTERS } from '@/data/mapItems'
import { MELBOURNE_CENTRE } from '@/data/mapSuburbs'
import { markerIcon, MELBOURNE_BOUNDS, MIN_ZOOM, TILE_OPTIONS, TILE_URL } from '@/utilities/leaflet'
import { prefersReducedMotion } from '@/utilities/motion'
import { MarkerPopup } from '@/pages/explore/MarkerPopup'
import { EventRegistrationDialog } from '@/pages/explore/EventRegistrationDialog'
import type { MapItem, Priority } from '@/types'

const NAV_BOTTOM = 92
const PANEL_RIGHT = 384
const CARD_LIFT = 146
const CARD_MAX = 440
const PANEL_BAR = 68

function offsetCentre(map: L.Map, point: L.LatLng, zoom: number, x: number, y: number) {
  const size = map.getSize()
  return map.unproject(
    map.project(point, zoom).subtract(L.point(x - size.x / 2, y - size.y / 2)),
    zoom,
  )
}

function mapCentreX(map: L.Map) {
  return (PANEL_RIGHT + map.getSize().x) / 2
}

function cardCentre(map: L.Map, item: MapItem, zoom: number) {
  const size = map.getSize()
  const targetY = Math.max((NAV_BOTTOM + size.y - 12) / 2 + CARD_LIFT, NAV_BOTTOM + CARD_MAX + 26)

  return offsetCentre(map, L.latLng(item.lat, item.lng), zoom, mapCentreX(map), targetY)
}

function openingView(map: L.Map, zoom: number) {
  const size = map.getSize()
  const wide = window.matchMedia('(min-width: 1024px)').matches
  const centre = L.latLng(MELBOURNE_CENTRE.lat, MELBOURNE_CENTRE.lng)

  return offsetCentre(
    map,
    centre,
    zoom,
    wide ? mapCentreX(map) : size.x / 2,
    wide ? (NAV_BOTTOM + size.y) / 2 : (NAV_BOTTOM + size.y - PANEL_BAR) / 2,
  )
}

export function ExplorePage() {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const markerLayerRef = useRef<L.LayerGroup | null>(null)

  const [showEvents, setShowEvents] = useState(true)
  const [showRequests, setShowRequests] = useState(true)
  const [priority, setPriority] = useState<'All' | Priority>('All')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<MapItem | null>(null)
  const [anchor, setAnchor] = useState<{ x: number; y: number } | null>(null)
  const [registering, setRegistering] = useState<MapItem | null>(null)
  const [supported, setSupported] = useState<string[]>([])
  const [panelOpen, setPanelOpen] = useState(false)

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return MAP_ITEMS.filter((item) => {
      if (item.kind === 'event' && !showEvents) return false
      if (item.kind === 'request' && !showRequests) return false
      if (priority !== 'All' && item.priority !== priority) return false
      if (!needle) return true
      return (
        item.title.toLowerCase().includes(needle) ||
        item.street.toLowerCase().includes(needle) ||
        item.suburb.toLowerCase().includes(needle)
      )
    })
  }, [showEvents, showRequests, priority, query])

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return

    const map = L.map(containerRef.current, {
      center: [MELBOURNE_CENTRE.lat, MELBOURNE_CENTRE.lng],
      zoom: 11,
      minZoom: MIN_ZOOM,
      maxBounds: MELBOURNE_BOUNDS,
      maxBoundsViscosity: 1,
      zoomControl: false,
      attributionControl: true,
    })

    map.setView(openingView(map, map.getZoom()), map.getZoom(), { animate: false })

    L.tileLayer(TILE_URL, TILE_OPTIONS).addTo(map)
    L.control.zoom({ position: 'bottomright' }).addTo(map)
    markerLayerRef.current = L.layerGroup().addTo(map)
    mapRef.current = map

    setTimeout(() => map.invalidateSize(), 60)
    return () => {
      map.remove()
      mapRef.current = null
    }
  }, [])

  const positionPopup = useCallback(() => {
    const map = mapRef.current
    if (!map || !selected) {
      setAnchor(null)
      return
    }
    const point = map.latLngToContainerPoint([selected.lat, selected.lng])
    setAnchor({ x: point.x, y: point.y })
  }, [selected])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    positionPopup()
    map.on('move zoom resize', positionPopup)
    return () => {
      map.off('move zoom resize', positionPopup)
    }
  }, [positionPopup])

  const select = useCallback((item: MapItem) => {
    const map = mapRef.current
    if (!map) return
    setSelected(item)

    const wide = window.matchMedia('(min-width: 1024px)').matches
    if (!wide) setPanelOpen(false)

    const zoom = Math.max(map.getZoom(), 14)
    const reduced = prefersReducedMotion()
    map.flyTo(wide ? cardCentre(map, item, zoom) : [item.lat, item.lng], zoom, {
      duration: reduced ? 0 : 0.9,
      animate: !reduced,
    })
  }, [])

  useEffect(() => {
    const layer = markerLayerRef.current
    if (!layer) return

    layer.clearLayers()
    visible.forEach((item, index) => {
      const tone = item.kind === 'event' ? 'var(--leaf)' : PRIORITY_COLOUR[item.priority]
      const marker = L.marker([item.lat, item.lng], {
        icon: markerIcon(item, tone, selected?.id === item.id, index),
        keyboard: true,
        title: item.title,
      })
      marker.on('click', () => select(item))
      marker.addTo(layer)
    })
  }, [visible, selected, select])

  const togglePanel = () => {
    const next = !panelOpen
    setPanelOpen(next)
    if (next) setSelected(null)
  }

  const counts = {
    events: visible.filter((item) => item.kind === 'event').length,
    requests: visible.filter((item) => item.kind === 'request').length,
  }

  return (
    <div className="relative h-[100dvh] overflow-hidden bg-[var(--paper)] text-[var(--ink)]">
      <NavBar active="Explore" />
      <div ref={containerRef} className="absolute inset-0 z-0" />

      <aside
        id="explore-panel"
        className={`panel-in absolute z-[500] flex flex-col overflow-hidden rounded-[var(--r-lg)] border border-[var(--line)] shadow-[var(--shadow-pop)] backdrop-blur-xl transition-[max-height] duration-500 ${
          panelOpen ? 'max-lg:max-h-[62vh]' : 'max-lg:max-h-[56px]'
        } max-lg:inset-x-3 max-lg:bottom-3 lg:bottom-6 lg:left-6 lg:top-[101px] lg:w-[344px]`}
        style={{ background: 'rgba(255,253,248,0.93)' }}
      >
        <button
          type="button"
          onClick={togglePanel}
          aria-expanded={panelOpen}
          aria-controls="explore-panel"
          className="flex h-[56px] shrink-0 items-center justify-between gap-3 px-5 text-left lg:hidden"
        >
          <span className="text-[15.5px] font-semibold tracking-[-0.02em]">
            Where trees are needed
          </span>
          <span className="flex items-center gap-2 text-[12.5px] text-[var(--ink-3)]">
            {visible.length}
            <ChevronUp
              size={17}
              strokeWidth={2}
              className={`transition-transform duration-500 ${panelOpen ? 'rotate-180' : ''}`}
            />
          </span>
        </button>

        <div className="shrink-0 border-b border-[var(--line)] px-5 pb-4 pt-5 max-lg:pt-0">
          <h1 className="text-[19px] font-semibold tracking-[-0.02em] max-lg:hidden">
            Where trees are needed
          </h1>

          <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--ink-3)] max-lg:mt-0">
            Planting events you can join, and locations residents have reported.
          </p>

          <div className="mt-4 flex items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--field)] py-1 pl-4 pr-1.5 transition-colors focus-within:border-[var(--leaf-line)]">
            <Search size={15} strokeWidth={1.75} className="shrink-0 text-[var(--ink-3)]" />
            <label htmlFor="q" className="sr-only">
              Search a street, park or school
            </label>
            <input
              id="q"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Street, park or school"
              className="min-w-0 flex-1 bg-transparent py-2 text-[14px] outline-none placeholder:text-[var(--ink-3)]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="grid h-7 w-7 place-items-center rounded-full text-[var(--ink-3)] hover:bg-[var(--sunk)]"
              >
                <X size={13} strokeWidth={2} />
              </button>
            )}
          </div>
        </div>

        <div className="shrink-0 space-y-4 border-b border-[var(--line)] px-5 py-4">
          <div>
            <p className="label">Show on map</p>
            <div className="mt-2.5 space-y-2">
              <LayerToggle
                on={showEvents}
                onChange={setShowEvents}
                tone="var(--leaf)"
                label="Planting events"
                count={counts.events}
              />
              <LayerToggle
                on={showRequests}
                onChange={setShowRequests}
                tone="var(--canopy)"
                label="Resident requests"
                count={counts.requests}
              />
            </div>
          </div>

          <div>
            <p className="label">Planting priority</p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {PRIORITY_FILTERS.map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setPriority(option)}
                  aria-pressed={priority === option}
                  className={`rounded-full px-4 py-1.5 text-[13px] transition-colors ${
                    priority === option
                      ? 'bg-[var(--leaf)] text-[var(--on-leaf)]'
                      : 'border border-[var(--line)] text-[var(--ink-2)] hover:border-[var(--leaf-line)] hover:text-[var(--leaf)]'
                  }`}
                >
                  {option}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-auto px-3 py-3">
          {visible.length === 0 ? (
            <p className="px-2 py-8 text-center text-[13.5px] leading-relaxed text-[var(--ink-3)]">
              Nothing matches those filters. Try clearing the search or widening the priority.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {visible.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => select(item)}
                    className={`group flex w-full items-start gap-3 rounded-[16px] px-3 py-3 text-left transition-colors ${
                      selected?.id === item.id ? 'bg-[var(--leaf-soft)]' : 'hover:bg-[var(--sunk)]'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="mt-[3px] grid h-6 w-6 shrink-0 place-items-center rounded-full text-[var(--on-leaf)]"
                      style={{
                        background:
                          item.kind === 'event' ? 'var(--leaf)' : PRIORITY_COLOUR[item.priority],
                      }}
                    >
                      {item.kind === 'event' ? (
                        <CalendarDays size={12} strokeWidth={2} />
                      ) : (
                        <MapPin size={12} strokeWidth={2} />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-medium">{item.title}</span>
                      <span className="mt-0.5 block truncate text-[12px] text-[var(--ink-3)]">
                        {item.suburb} ·{' '}
                        {item.kind === 'event'
                          ? item.date
                          : `${item.support} residents supporting`}
                      </span>
                    </span>
                    <ChevronRight
                      size={14}
                      strokeWidth={2}
                      className="mt-1 shrink-0 text-[var(--ink-3)] transition-transform group-hover:translate-x-0.5"
                    />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <p className="shrink-0 border-t border-[var(--line)] px-5 py-3 text-[12.5px] text-[var(--ink-3)]">
          {visible.length} of {MAP_ITEMS.length} locations shown
        </p>
      </aside>

      {selected && anchor && (
        <MarkerPopup
          key={selected.id}
          marker={selected}
          x={anchor.x}
          y={anchor.y}
          supported={supported.includes(selected.id)}
          onSupport={() =>
            setSupported((ids) => (ids.includes(selected.id) ? ids : [...ids, selected.id]))
          }
          onRegister={() => setRegistering(selected)}
          onClose={() => setSelected(null)}
        />
      )}

      {registering && registering.kind === 'event' && (
        <EventRegistrationDialog event={registering} onClose={() => setRegistering(null)} />
      )}
    </div>
  )
}

interface LayerToggleProps {
  on: boolean
  onChange: (on: boolean) => void
  label: string
  tone: string
  count: number
}

function LayerToggle({ on, onChange, label, tone, count }: LayerToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className="flex w-full items-center gap-3 rounded-[7px] px-1 py-1.5 text-left transition-colors hover:bg-[var(--sunk)]"
    >
      <span
        aria-hidden="true"
        className="grid h-[18px] w-[18px] shrink-0 place-items-center rounded-[6px] border transition-colors"
        style={{
          background: on ? tone : 'transparent',
          borderColor: on ? tone : 'var(--line)',
          color: 'var(--on-leaf)',
        }}
      >
        {on && <Check size={12} strokeWidth={3} />}
      </span>
      <span className="flex-1 text-[13.5px] text-[var(--ink)]">{label}</span>
      <span className="font-tech text-[12px] text-[var(--ink-3)]">{count}</span>
    </button>
  )
}
