// Explore page. Loads every location once, then filters and sorts in memory.
// The Grey-to-Green mode (Epic 4) shares the same map with a grey base style.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AttributionControl, MapLibreMap, Marker, NavigationControl } from 'maplibre-gl'
import { ArrowUpRight, ChevronRight, ChevronUp, Search, X } from 'lucide-react'

import { NavBar } from '@/components/layout/NavBar'
import {
  GREY_MAP_STYLE,
  MAP_ATTRIBUTION,
  MAP_STYLE,
  MAX_ZOOM,
  MELBOURNE_BOUNDS,
  MELBOURNE_CENTRE,
  MIN_ZOOM,
  dropElement,
  scoreColour,
  scoreInk,
  spotElement,
} from '@/library/map'
import { prefersReducedMotion } from '@/library/animationHelpers'
import { fetchSpots, supportSpot, unsupportSpot } from '@/library/api'
import {
  RADIUS_M,
  areaAt,
  fetchGreenLayers,
  fetchGreenStreets,
  geocode,
  neighbourhoodGreen,
  streetsWithin,
} from '@/library/greyToGreen'
import { downloadPetition } from '@/library/petitionPdf'
import { suburbAt } from '@/library/suburbSearch'
import { GreenPanel, type GreenState } from '@/pages/explore/GreenPanel'
import {
  addGreenLayers,
  highlightStreet,
  setFocus,
  setPilotAreas,
  setStreets,
} from '@/pages/explore/greenLayers'
import { SpotDetailPanel } from '@/pages/explore/SpotDetailPanel'
import { ReportPage } from '@/pages/report/ReportPage'
import { GREEN_AREAS } from '@/data/greenAreas'
import type { GreenArea, GreenLayers, GreenStreets, Spot } from '@/types'

const NAV_BOTTOM = 92
const PANEL_EDGE = 404
const SHEET_BAR = 68

const WORST_LIMIT = 5

type Sort = 'score' | 'reports' | 'recent'

const SORTS: { id: Sort; label: string }[] = [
  { id: 'score', label: 'Priority' },
  { id: 'reports', label: 'Most reports' },
  { id: 'recent', label: 'Newest' },
]

interface AreaData {
  streets: GreenStreets
  green: GreenLayers | null
}

// Everything drawn by the green layers, kept so a style reload can redraw it.
interface GreenData {
  streets: GreenStreets | null
  green: GreenLayers | null
  focus: { lat: number; lng: number; radiusM: number } | null
  highlight: number | null
}

function viewPadding() {
  const wide = window.matchMedia('(min-width: 1024px)').matches
  return {
    top: NAV_BOTTOM,
    left: wide ? PANEL_EDGE : 0,
    right: 0,
    bottom: wide ? 0 : SHEET_BAR,
  }
}

function duration() {
  return prefersReducedMotion() ? 0 : 900
}

// Named streets, least green first, one entry per name.
function worstOf(nearby: GreenStreets['features']) {
  const seen = new Set<string>()
  return [...nearby]
    .sort((a, b) => a.properties.green_rate - b.properties.green_rate)
    .filter((feature) => {
      const name = feature.properties.name
      if (!name || seen.has(name)) return false
      seen.add(name)
      return true
    })
    .slice(0, WORST_LIMIT)
}

export function ExplorePage({ green, reportOpen }: { green: boolean; reportOpen: boolean }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const markersRef = useRef(new Map<string, Marker>())
  const styleRef = useRef(green ? GREY_MAP_STYLE : MAP_STYLE)
  const addressMarkerRef = useRef<Marker | null>(null)
  const greenDataRef = useRef<GreenData>({ streets: null, green: null, focus: null, highlight: null })
  const areaCache = useRef(new Map<string, Promise<AreaData>>())

  const [spots, setSpots] = useState<Spot[]>([])
  const [failed, setFailed] = useState(false)
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<Sort>('score')
  const [selected, setSelected] = useState<Spot | null>(null)
  const [panelOpen, setPanelOpen] = useState(false)
  const [supported, setSupported] = useState<Set<string>>(new Set())
  const [supportFailed, setSupportFailed] = useState(false)
  const [greenState, setGreenState] = useState<GreenState>({ kind: 'idle' })
  const [highlighted, setHighlighted] = useState<number | null>(null)
  // Keeps the form mounted while the card shrinks. Set during render so it never remounts.
  const [closing, setClosing] = useState(false)
  const [wasOpen, setWasOpen] = useState(reportOpen)
  if (wasOpen !== reportOpen) {
    setWasOpen(reportOpen)
    setClosing(!reportOpen && !prefersReducedMotion())
  }
  // Each mode starts clean: the green panel resets, and no pin stays selected under it.
  const [wasGreen, setWasGreen] = useState(green)
  if (wasGreen !== green) {
    setWasGreen(green)
    setGreenState({ kind: 'idle' })
    setHighlighted(null)
    if (green) setSelected(null)
  }

  useEffect(() => {
    fetchSpots()
      .then(setSpots)
      .catch(() => setFailed(true))
  }, [])

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const matched = spots.filter((spot) => {
      if (!needle) return true
      return (
        spot.suburb.toLowerCase().includes(needle) ||
        (spot.street ?? '').toLowerCase().includes(needle) ||
        spot.council.toLowerCase().includes(needle)
      )
    })

    return [...matched].sort((a, b) => {
      if (sort === 'reports') return b.reports - a.reports
      if (sort === 'recent') return b.lastReportedAt.localeCompare(a.lastReportedAt)
      return b.score - a.score
    })
  }, [spots, query, sort])

  useEffect(() => {
    const map = new MapLibreMap({
      container: containerRef.current!,
      style: styleRef.current,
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
    map.setPadding(viewPadding())
    map.addControl(new AttributionControl({ customAttribution: MAP_ATTRIBUTION, compact: true }))
    map.addControl(new NavigationControl({ showCompass: false }), 'bottom-right')

    const container = map.getContainer()
    map.on('movestart', () => container.classList.add('is-moving'))
    map.on('moveend', () => container.classList.remove('is-moving'))

    const onResize = () => map.setPadding(viewPadding())
    window.addEventListener('resize', onResize)
    mapRef.current = map

    return () => {
      window.removeEventListener('resize', onResize)
      map.remove()
      mapRef.current = null
    }
  }, [])

  const select = useCallback((spot: Spot) => {
    const map = mapRef.current!
    setSelected(spot)

    if (!window.matchMedia('(min-width: 1024px)').matches) setPanelOpen(true)

    map.flyTo({
      center: [spot.lng, spot.lat],
      zoom: Math.max(map.getZoom(), 15),
      duration: duration(),
      essential: true,
    })
  }, [])

  // Two effects on purpose: this one rebuilds the markers when the list changes,
  // the next only toggles a class. Rebuilding on every click made the map stutter.
  useEffect(() => {
    const map = mapRef.current!
    markersRef.current.forEach((marker) => marker.remove())
    markersRef.current.clear()

    visible.forEach((spot, index) => {
      const element = spotElement(spot, index)
      element.addEventListener('click', () => select(spot))
      const marker = new Marker({ element, anchor: 'center' })
        .setLngLat([spot.lng, spot.lat])
        .addTo(map)
      markersRef.current.set(spot.id, marker)
    })
  }, [visible, select])

  useEffect(() => {
    markersRef.current.forEach((marker, id) => {
      marker
        .getElement()
        .querySelector('.gm-pin-body')!
        .classList.toggle('is-active', id === selected?.id)
    })
  }, [selected])

  // Swapping the style drops every source, so the green layers are rebuilt on each load.
  useEffect(() => {
    const map = mapRef.current!
    const data = greenDataRef.current
    map.getContainer().classList.toggle('is-green', green)

    const style = green ? GREY_MAP_STYLE : MAP_STYLE
    if (styleRef.current !== style) {
      styleRef.current = style
      map.setStyle(style, { diff: false })
    }

    if (!green) {
      addressMarkerRef.current?.remove()
      addressMarkerRef.current = null
      Object.assign(data, { streets: null, green: null, focus: null, highlight: null })
      return
    }

    const draw = () => {
      if (!map.getSource('g2g-streets')) {
        addGreenLayers(map)
        setPilotAreas(map, GREEN_AREAS)
      }
      setStreets(map, data.streets, data.green)
      setFocus(map, data.focus)
      highlightStreet(map, data.highlight)
    }
    if (map.isStyleLoaded()) draw()
    else map.once('style.load', draw)
  }, [green])

  const loadArea = (area: string) => {
    let entry = areaCache.current.get(area)
    if (!entry) {
      entry = Promise.all([fetchGreenStreets(area), fetchGreenLayers(area).catch(() => null)]).then(
        ([streets, layers]) => ({ streets, green: layers }),
      )
      entry.catch(() => areaCache.current.delete(area))
      areaCache.current.set(area, entry)
    }
    return entry
  }

  const showArea = async (area: string) => {
    const loaded = await loadArea(area)
    const map = mapRef.current!
    Object.assign(greenDataRef.current, { streets: loaded.streets, green: loaded.green })
    if (map.getSource('g2g-streets')) setStreets(map, loaded.streets, loaded.green)
    return loaded.streets
  }

  const onSearch = async (input: string) => {
    const text = input.trim()
    if (!text) return
    setGreenState({ kind: 'loading' })

    let point
    try {
      point = await geocode(text)
    } catch {
      setGreenState({ kind: 'down' })
      return
    }
    if (!point) {
      setGreenState({ kind: 'noAddress', query: text })
      return
    }

    const map = mapRef.current!
    addressMarkerRef.current?.remove()
    addressMarkerRef.current = new Marker({ element: dropElement(), anchor: 'bottom' })
      .setLngLat([point.lng, point.lat])
      .addTo(map)
    const focus = { lat: point.lat, lng: point.lng, radiusM: RADIUS_M }
    greenDataRef.current.focus = focus
    if (map.getSource('g2g-focus')) setFocus(map, focus)

    const outside = () => {
      setGreenState({ kind: 'outside', address: point.displayName, suburb: suburbAt(point.lat, point.lng) })
      map.flyTo({ center: [point.lng, point.lat], zoom: 15, duration: duration(), essential: true })
    }
    const area = areaAt(point)
    if (!area) {
      outside()
      return
    }
    try {
      const nearby = streetsWithin(await showArea(area.area), point)
      const score = neighbourhoodGreen(nearby, area.area)
      if (!score) {
        outside()
        return
      }
      setGreenState({ kind: 'covered', address: point.displayName, score, worst: worstOf(nearby) })
      map.flyTo({ center: [point.lng, point.lat], zoom: 16, duration: duration(), essential: true })
    } catch {
      setGreenState({ kind: 'down' })
    }
  }

  const onPilot = async (area: GreenArea) => {
    const map = mapRef.current!
    map.fitBounds(area.bbox, { duration: duration(), essential: true })
    try {
      await showArea(area.area)
      setGreenState({ kind: 'area', area })
    } catch {
      setGreenState({ kind: 'down' })
    }
  }

  const onStreet = (feature: GreenStreets['features'][number]) => {
    const map = mapRef.current!
    const id = feature.properties.osm_id
    greenDataRef.current.highlight = id
    setHighlighted(id)
    highlightStreet(map, id)
    const points = feature.geometry.coordinates
    const [lng, lat] = points[Math.floor(points.length / 2)]
    map.flyTo({ center: [lng, lat], zoom: Math.max(map.getZoom(), 17), duration: duration(), essential: true })
  }

  const togglePanel = () => setPanelOpen((open) => !open)

  const applySupports = (id: string, supports: number) => {
    setSelected((current) => (current && current.id === id ? { ...current, supports } : current))
    setSpots((current) => current.map((spot) => (spot.id === id ? { ...spot, supports } : spot)))
  }

  const onSupport = async () => {
    const id = selected!.id
    try {
      const result = await supportSpot(id)
      setSupportFailed(false)
      setSupported((current) => new Set(current).add(id))
      applySupports(id, result.supports)
    } catch {
      setSupportFailed(true)
    }
  }

  const onUnsupport = async () => {
    const id = selected!.id
    try {
      const result = await unsupportSpot(id)
      setSupportFailed(false)
      setSupported((current) => {
        const next = new Set(current)
        next.delete(id)
        return next
      })
      applySupports(id, result.supports)
    } catch {
      setSupportFailed(true)
    }
  }

  const base = green ? '#/explore/green' : '#/explore'
  const modeLink = (active: boolean) =>
    `rounded-full px-4 py-2 text-[13.5px] font-medium transition-colors ${
      active ? 'bg-[var(--leaf)] text-[var(--on-leaf)]' : 'text-[var(--ink-2)] hover:text-[var(--leaf)]'
    }`

  return (
    <div className="relative h-[100dvh] overflow-hidden bg-[var(--paper)] text-[var(--ink)]">
      <NavBar active="Explore" />
      <div ref={containerRef} className="absolute inset-0 z-0" />

      <nav
        aria-label="Map mode"
        className={`absolute bottom-6 left-1/2 z-[500] flex -translate-x-1/2 gap-1 rounded-full border border-[var(--line)] p-1 shadow-[var(--shadow-pop)] max-lg:bottom-[80px] ${
          panelOpen ? 'max-lg:hidden' : ''
        }`}
        style={{ background: 'rgba(255,253,248,0.97)' }}
      >
        <a href="#/explore" aria-current={green ? undefined : 'page'} className={modeLink(!green)}>
          Reported locations
        </a>
        <a href="#/explore/green" aria-current={green ? 'page' : undefined} className={modeLink(green)}>
          Grey-to-Green
        </a>
      </nav>

      <div
        className={`report-card absolute z-[600] overflow-hidden border border-[var(--line)] shadow-[var(--shadow-pop)] ${
          reportOpen ? 'is-open' : ''
        } ${closing ? 'is-closing' : ''}`}
        style={{ background: reportOpen || closing ? 'rgba(255,253,248,0.97)' : 'var(--leaf-deep)' }}
      >
        <a
          href={`${base}/report`}
          inert={reportOpen}
          className="report-card-tab group flex items-center justify-between gap-3 px-6 text-[var(--on-leaf)] transition-colors hover:bg-[var(--leaf)]"
        >
          <span>
            <span className="block text-[16px] font-semibold tracking-[-0.02em]">
              Report Location
            </span>
            <span className="block text-[16px] font-semibold tracking-[-0.02em]">
              what you found
            </span>
          </span>
          <ArrowUpRight
            size={20}
            strokeWidth={2.5}
            className="shrink-0 text-[var(--leaf-bright)] transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
          />
        </a>

        {(reportOpen || closing) && (
          <div
            className="report-card-body text-[var(--ink)]"
            onTransitionEnd={(event) => {
              if (event.target === event.currentTarget) setClosing(false)
            }}
          >
            <a
              href={base}
              aria-label="Close report"
              className="absolute right-5 top-5 z-10 grid h-12 w-12 place-items-center rounded-full bg-[var(--heat)] text-white shadow-[var(--shadow-card)] transition-transform hover:scale-105"
            >
              <X size={22} strokeWidth={2.25} />
            </a>
            <div className="h-full overflow-auto">
              <ReportPage />
            </div>
          </div>
        )}
      </div>

      <aside
        id="explore-panel"
        className={`panel-in absolute z-[500] flex flex-col overflow-hidden rounded-[var(--r-lg)] border border-[var(--line)] shadow-[var(--shadow-pop)] transition-[max-height] duration-500 ${
          panelOpen ? 'max-lg:max-h-[76vh]' : 'max-lg:max-h-[56px]'
        } max-lg:inset-x-3 max-lg:bottom-3 lg:bottom-6 lg:left-6 lg:top-[101px] lg:w-[380px]`}
        style={{ background: 'rgba(255,253,248,0.97)' }}
      >
        <button
          type="button"
          onClick={togglePanel}
          aria-expanded={panelOpen}
          aria-controls="explore-panel"
          className="flex h-[56px] shrink-0 items-center justify-between gap-3 px-5 text-left lg:hidden"
        >
          <span className="text-[15.5px] font-semibold tracking-[-0.02em]">
            {green ? 'Grey-to-Green' : selected ? selected.suburb : 'Where residents asked for trees'}
          </span>
          <span className="flex items-center gap-2 text-[12.5px] text-[var(--ink-3)]">
            {green ? '' : selected ? `${selected.reports}` : visible.length}
            <ChevronUp
              size={17}
              strokeWidth={2}
              className={`transition-transform duration-500 ${panelOpen ? 'rotate-180' : ''}`}
            />
          </span>
        </button>

        {green ? (
          <GreenPanel
            state={greenState}
            highlighted={highlighted}
            onSearch={onSearch}
            onPilot={onPilot}
            onStreet={onStreet}
          />
        ) : selected ? (
          <SpotDetailPanel
            spot={selected}
            supported={supported.has(selected.id)}
            supportFailed={supportFailed}
            onBack={() => setSelected(null)}
            onSupport={onSupport}
            onUnsupport={onUnsupport}
            onDownload={() => downloadPetition(selected)}
          />
        ) : (
          <>
            <div className="shrink-0 border-b border-[var(--line)] px-5 pb-4 pt-5 max-lg:pt-0">
              <h1 className="text-[19px] font-semibold tracking-[-0.02em] max-lg:hidden">
                Where residents asked for trees
              </h1>
              <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--ink-3)] max-lg:mt-0">
                Each dot groups the reports residents have sent about one location. Larger dots carry
                more reports.
              </p>

              <div className="mt-4 flex items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--field)] py-1 pl-4 pr-1.5 transition-colors focus-within:border-[var(--leaf-line)]">
                <Search size={15} strokeWidth={1.75} className="shrink-0 text-[var(--ink-3)]" />
                <label htmlFor="q" className="sr-only">
                  Search a suburb, street or council
                </label>
                <input
                  id="q"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Suburb, street or council"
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

              <div className="mt-3 flex flex-wrap gap-1.5">
                {SORTS.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setSort(option.id)}
                    aria-pressed={sort === option.id}
                    className={`rounded-full px-4 py-1.5 text-[13px] transition-colors ${
                      sort === option.id
                        ? 'bg-[var(--leaf)] text-[var(--on-leaf)]'
                        : 'border border-[var(--line)] text-[var(--ink-2)] hover:border-[var(--leaf-line)] hover:text-[var(--leaf)]'
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-auto px-3 py-3">
              {failed ? (
                <p className="px-2 py-8 text-center text-[13.5px] leading-relaxed text-[var(--ink-3)]">
                  The reports service is not answering. Try again shortly.
                </p>
              ) : visible.length === 0 ? (
                <p className="px-2 py-8 text-center text-[13.5px] leading-relaxed text-[var(--ink-3)]">
                  No reported locations match that search yet.
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {visible.map((spot) => (
                    <li key={spot.id}>
                      <button
                        type="button"
                        onClick={() => select(spot)}
                        className="group flex w-full items-start gap-3 rounded-[16px] px-3 py-3 text-left transition-colors hover:bg-[var(--sunk)]"
                      >
                        <span
                          aria-hidden="true"
                          className="mt-[3px] grid h-7 w-7 shrink-0 place-items-center rounded-full font-tech text-[12px]"
                          style={{ background: scoreColour(spot.score), color: scoreInk(spot.score) }}
                        >
                          {spot.score}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13.5px] font-medium">
                            {spot.street ?? `${spot.lat.toFixed(4)}, ${spot.lng.toFixed(4)}`}
                          </span>
                          <span className="mt-0.5 block truncate text-[12px] text-[var(--ink-3)]">
                            {spot.suburb} · {spot.reports} reports · {spot.supports} supporting
                          </span>
                        </span>
                        <ChevronRight
                          size={14}
                          strokeWidth={2}
                          className="mt-1.5 shrink-0 text-[var(--ink-3)] transition-transform group-hover:translate-x-0.5"
                        />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <p className="shrink-0 border-t border-[var(--line)] px-5 py-3 text-[12.5px] text-[var(--ink-3)]">
              {`${visible.length} reported locations`}
            </p>
          </>
        )}
      </aside>
    </div>
  )
}
