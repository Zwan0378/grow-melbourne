// Explore page. Loads every location once, then filters and sorts in memory.
// The Grey-to-Green mode (Epic 4) is the second map of the stack, with its own panel.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Marker, type MapLibreMap } from 'maplibre-gl'
import { ArrowUpRight, ChevronRight, ChevronUp, Search, X } from 'lucide-react'

import { NavBar } from '@/components/layout/NavBar'
import { MapModeToggle } from '@/components/map/MapModeToggle'
import { MapStack } from '@/components/map/MapStack'
import { useStackedMaps } from '@/components/map/useStackedMaps'
import { MELBOURNE_CENTRE, TILT_PITCH, dropElement, scoreColour, scoreInk, spotElement } from '@/library/map'
import { prefersReducedMotion } from '@/library/animationHelpers'
import { fetchSpots, supportSpot, unsupportSpot } from '@/library/api'
import { highlightBlocks, setBlocks, setFocus } from '@/library/greenLayers'
import { RADIUS_M, fetchCanopyBlocks, geocode, neighbourhoodCanopy } from '@/library/greyToGreen'
import { downloadPetition } from '@/library/petitionPdf'
import { GreenPanel, type GreenState } from '@/pages/explore/GreenPanel'
import { SpotDetailPanel } from '@/pages/explore/SpotDetailPanel'
import { ReportPage } from '@/pages/report/ReportPage'
import type { CanopyBlocks, GeocodeResult, LandUseCover, Spot } from '@/types'

const NAV_BOTTOM = 92
const PANEL_EDGE = 404
const SHEET_BAR = 68

type Sort = 'score' | 'reports' | 'recent'

const SORTS: { id: Sort; label: string }[] = [
  { id: 'score', label: 'Priority' },
  { id: 'reports', label: 'Most reports' },
  { id: 'recent', label: 'Newest' },
]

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

function switchMode(green: boolean) {
  window.location.hash = green ? '#/explore/green' : '#/explore'
}

// Lands tilted, so the buildings around the spot stand up.
function flyToSpot(map: MapLibreMap, spot: Spot) {
  map.flyTo({
    center: [spot.lng, spot.lat],
    zoom: Math.max(map.getZoom(), 16),
    pitch: TILT_PITCH,
    duration: duration(),
    essential: true,
  })
}

export function ExplorePage({ green, reportOpen }: { green: boolean; reportOpen: boolean }) {
  const markersRef = useRef(new Map<string, Marker>())
  const addressMarkerRef = useRef<Marker | null>(null)
  const blocksRef = useRef<CanopyBlocks | null>(null)
  const onGreenReady = useCallback((map: MapLibreMap) => {
    if (blocksRef.current) setBlocks(map, blocksRef.current)
  }, [])
  const { baseContainer, greenContainer, baseMap, greenMap } = useStackedMaps({
    green,
    padding: viewPadding,
    onGreenReady,
  })

  const [spots, setSpots] = useState<Spot[]>([])
  const [failed, setFailed] = useState(false)
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<Sort>('score')
  const [selected, setSelected] = useState<Spot | null>(null)
  const [panelOpen, setPanelOpen] = useState(false)
  const [supported, setSupported] = useState<Set<string>>(new Set())
  const [supportFailed, setSupportFailed] = useState(false)
  const [greenState, setGreenState] = useState<GreenState>({ kind: 'idle' })
  const [searchKey, setSearchKey] = useState(0)
  const [highlighted, setHighlighted] = useState<string | null>(null)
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

  const select = useCallback((spot: Spot) => {
    setSelected(spot)
    if (!window.matchMedia('(min-width: 1024px)').matches) setPanelOpen(true)
  }, [])

  // Two effects on purpose: this one rebuilds the markers when the list changes,
  // the next only toggles a class. Rebuilding on every click made the map stutter.
  useEffect(() => {
    const map = baseMap.current!
    markersRef.current.forEach((marker) => marker.remove())
    markersRef.current.clear()

    visible.forEach((spot, index) => {
      const element = spotElement(spot, index)
      element.addEventListener('click', () => {
        select(spot)
        flyToSpot(map, spot)
      })
      const marker = new Marker({ element, anchor: 'bottom' })
        .setLngLat([spot.lng, spot.lat])
        .addTo(map)
      markersRef.current.set(spot.id, marker)
    })
  }, [visible, select, baseMap])

  useEffect(() => {
    markersRef.current.forEach((marker, id) => {
      marker
        .getElement()
        .querySelector('.gm-pin-body')!
        .classList.toggle('is-active', id === selected?.id)
    })
  }, [selected])

  // The mesh block file is only needed to score an address, so it loads on the first search.
  const loadBlocks = async () => (blocksRef.current ??= await fetchCanopyBlocks())

  // Leaving the green mode takes the search marks off its map.
  useEffect(() => {
    const map = greenMap.current
    if (green || !map) return
    addressMarkerRef.current?.remove()
    addressMarkerRef.current = null
    if (map.getSource('canopy')) {
      setFocus(map, null)
      highlightBlocks(map, [])
    }
  }, [green, greenMap])

  // A picked suggestion already has its point; typed text is resolved to the best match first.
  const onSearch = async (place: GeocodeResult | string) => {
    let point: GeocodeResult | null
    if (typeof place === 'string') {
      const text = place.trim()
      if (!text) return
      setGreenState({ kind: 'loading' })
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
    } else {
      point = place
      setGreenState({ kind: 'loading' })
    }

    const map = greenMap.current!
    addressMarkerRef.current?.remove()
    addressMarkerRef.current = new Marker({ element: dropElement(), anchor: 'bottom' })
      .setLngLat([point.lng, point.lat])
      .addTo(map)
    if (map.getSource('canopy')) {
      setFocus(map, { lat: point.lat, lng: point.lng, radiusM: RADIUS_M })
      highlightBlocks(map, [])
    }
    setHighlighted(null)

    try {
      const blocks = await loadBlocks()
      if (map.getSource('canopy')) setBlocks(map, blocks)
      const score = neighbourhoodCanopy(blocks, point)
      setGreenState(
        score
          ? { kind: 'covered', address: point.displayName, score }
          : { kind: 'outside', address: point.displayName },
      )
      map.flyTo({ center: [point.lng, point.lat], zoom: 15, duration: duration(), essential: true })
    } catch {
      setGreenState({ kind: 'down' })
    }
  }

  // Back to the city view with nothing searched.
  const onClear = () => {
    const map = greenMap.current!
    addressMarkerRef.current?.remove()
    addressMarkerRef.current = null
    setFocus(map, null)
    highlightBlocks(map, [])
    setHighlighted(null)
    setGreenState({ kind: 'idle' })
    setSearchKey((key) => key + 1)
    map.flyTo({
      center: [MELBOURNE_CENTRE.lng, MELBOURNE_CENTRE.lat],
      zoom: 11,
      pitch: 0,
      bearing: 0,
      duration: duration(),
      essential: true,
    })
  }

  // Outlines the blocks of one land use; clicking it again clears the outline.
  const onLandUse = (cover: LandUseCover) => {
    const ids = highlighted === cover.cat ? [] : cover.ids
    setHighlighted(ids.length ? cover.cat : null)
    highlightBlocks(greenMap.current!, ids)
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

  return (
    <div className="relative h-[100dvh] overflow-hidden bg-[var(--paper)] text-[var(--ink)]">
      <NavBar active="Explore" />
      <MapStack green={green} baseContainer={baseContainer} greenContainer={greenContainer} />

      <MapModeToggle
        green={green}
        labels={['Reported locations', 'Grey-to-Green']}
        onChange={switchMode}
        className={`absolute bottom-6 left-1/2 z-[500] -translate-x-1/2 max-lg:bottom-[80px] ${
          panelOpen ? 'max-lg:hidden' : ''
        }`}
      />

      {/* The form and its maps stay mounted while closed, so opening is only a CSS animation. */}
      <div
        className={`report-card absolute z-[600] overflow-hidden border border-[var(--line)] shadow-[var(--shadow-pop)] ${
          reportOpen ? 'is-open' : ''
        }`}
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

        <div className="report-card-body text-[var(--ink)]" inert={!reportOpen}>
          <a
            href={base}
            aria-label="Close report"
            className="absolute right-5 top-5 z-10 grid h-12 w-12 place-items-center rounded-full bg-[var(--heat)] text-white shadow-[var(--shadow-card)] transition-transform hover:scale-105"
          >
            <X size={22} strokeWidth={2.25} />
          </a>
          <div className="h-full overflow-auto">
            <ReportPage open={reportOpen} canopy={green} />
          </div>
        </div>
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
            searchKey={searchKey}
            highlighted={highlighted}
            onSearch={onSearch}
            onClear={onClear}
            onLandUse={onLandUse}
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
                        onClick={() => {
                          select(spot)
                          flyToSpot(baseMap.current!, spot)
                        }}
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
