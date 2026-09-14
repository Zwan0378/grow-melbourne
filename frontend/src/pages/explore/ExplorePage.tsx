// Explore page. Loads every location once, then filters and sorts in memory.
// The Grey-to-Green mode (Epic 4) is the second map of the stack, with its own panel.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Marker, type MapLibreMap } from 'maplibre-gl'
import { ArrowUpRight, ChevronRight, ChevronUp, Search, X } from 'lucide-react'

import { NavBar } from '@/components/layout/NavBar'
import { MapModeToggle } from '@/components/map/MapModeToggle'
import { MapStack } from '@/components/map/MapStack'
import { useStackedMaps } from '@/components/map/useStackedMaps'
import { MELBOURNE_CENTRE, TILT_PITCH, dropElement, scoreColour, scoreInk, spotElement } from '@/library/map/mapSetup'
import { prefersReducedMotion } from '@/library/animation'
import { fetchSpots, supportSpot, unsupportSpot } from '@/library/api'
import { highlightBlocks, setBlocks, setFocus } from '@/library/map/canopyLayers'
import { RADIUS_M, fetchCanopyBlocks, neighbourhoodCanopy } from '@/library/map/canopyScore'
import { geocode } from '@/library/search/addressSearch'
import { downloadPetition } from '@/library/petitionPdf'
import { CanopyPanel, type CanopyState } from '@/pages/explore/CanopyPanel'
import { SpotPanel } from '@/pages/explore/SpotPanel'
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

function wide() {
  return window.matchMedia('(min-width: 1024px)').matches
}

function viewPadding() {
  const desktop = wide()
  return {
    top: NAV_BOTTOM,
    left: desktop ? PANEL_EDGE : 0,
    right: 0,
    bottom: desktop ? 0 : SHEET_BAR,
  }
}

function duration() {
  return prefersReducedMotion() ? 0 : 900
}

function switchMode(green: boolean) {
  window.location.hash = green ? '#/explore/green' : '#/explore'
}

// Lands tilted, so the buildings around the spot stand up. On a phone the sheet opens
// to 76vh, so the spot is centred in the strip that stays visible above it.
function flyToSpot(map: MapLibreMap, spot: Spot) {
  map.flyTo({
    center: [spot.lng, spot.lat],
    zoom: Math.max(map.getZoom(), 16),
    pitch: TILT_PITCH,
    padding: wide() ? viewPadding() : { top: NAV_BOTTOM, left: 0, right: 0, bottom: window.innerHeight * 0.76 },
    duration: duration(),
    essential: true,
  })
}

export function ExplorePage({ green, reportOpen }: { green: boolean; reportOpen: boolean }) {
  const markersRef = useRef(new Map<string, Marker>())
  const spotsRef = useRef(new Map<string, Spot>())
  const addressMarkerRef = useRef<Marker | null>(null)
  const closeRef = useRef<HTMLAnchorElement>(null)
  // The mesh block file is fetched once, on the first search; a failed fetch is forgotten.
  const blocksRef = useRef<Promise<CanopyBlocks> | null>(null)
  // Counts searches, so a result arriving after a newer search or a mode change is dropped.
  const searchRef = useRef(0)
  const [download, setDownload] = useState<'idle' | 'busy' | 'failed'>('idle')
  const onGreenReady = useCallback((map: MapLibreMap) => {
    blocksRef.current?.then((blocks) => setBlocks(map, blocks)).catch(() => {})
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
  const [canopyState, setCanopyState] = useState<CanopyState>({ kind: 'idle' })
  const [searchKey, setSearchKey] = useState(0)
  const [highlighted, setHighlighted] = useState<string | null>(null)
  // Each mode starts clean: the green panel resets, and no pin stays selected under it.
  const [wasGreen, setWasGreen] = useState(green)
  if (wasGreen !== green) {
    setWasGreen(green)
    setCanopyState({ kind: 'idle' })
    setHighlighted(null)
    if (green) setSelected(null)
  }

  const loadSpots = useCallback(() => {
    fetchSpots()
      .then((list) => {
        setSpots(list)
        setFailed(false)
      })
      .catch(() => setFailed(true))
  }, [])

  useEffect(loadSpots, [loadSpots])

  // Focus moves into the report card when it opens, so keyboard users land inside it.
  useEffect(() => {
    if (reportOpen) closeRef.current?.focus()
  }, [reportOpen])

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
    setDownload('idle')
    if (!wide()) setPanelOpen(true)
  }, [])

  // Markers are kept by id: only spots that enter or leave the list are added or removed,
  // so typing in the search box or supporting a spot never replays the drop animation.
  // A click reads the latest copy of the spot, which may carry a newer support count.
  useEffect(() => {
    const map = baseMap.current!
    const keep = new Set(visible.map((spot) => spot.id))
    markersRef.current.forEach((marker, id) => {
      if (keep.has(id)) return
      marker.remove()
      markersRef.current.delete(id)
    })
    spotsRef.current = new Map(visible.map((spot) => [spot.id, spot]))

    let added = 0
    visible.forEach((spot) => {
      if (markersRef.current.has(spot.id)) return
      const element = spotElement(spot, added++)
      element.addEventListener('click', () => {
        const latest = spotsRef.current.get(spot.id)!
        select(latest)
        flyToSpot(map, latest)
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

  const loadBlocks = () => {
    if (!blocksRef.current) {
      const map = greenMap.current
      blocksRef.current = fetchCanopyBlocks().then((blocks) => {
        if (map && greenMap.current === map && map.getSource('canopy')) setBlocks(map, blocks)
        return blocks
      })
      blocksRef.current.catch(() => {
        blocksRef.current = null
      })
    }
    return blocksRef.current
  }

  // Takes the search marks off the green map.
  const clearMarks = () => {
    const map = greenMap.current
    addressMarkerRef.current?.remove()
    addressMarkerRef.current = null
    if (map?.getSource('canopy')) {
      setFocus(map, null)
      highlightBlocks(map, [])
    }
  }

  // Leaving the green mode drops any search still running and takes its marks off the map.
  useEffect(() => {
    const map = greenMap.current
    if (green || !map) return
    searchRef.current += 1
    addressMarkerRef.current?.remove()
    addressMarkerRef.current = null
    if (map.getSource('canopy')) {
      setFocus(map, null)
      highlightBlocks(map, [])
    }
  }, [green, greenMap])

  // A picked suggestion already has its point; typed text is resolved to the best match first.
  // Every await checks that no newer search (or a mode change) has taken over meanwhile.
  const onSearch = async (place: GeocodeResult | string) => {
    const search = ++searchRef.current
    const stale = () => search !== searchRef.current
    setCanopyState({ kind: 'loading' })
    clearMarks()
    setHighlighted(null)

    let point: GeocodeResult | null
    if (typeof place === 'string') {
      const text = place.trim()
      if (!text) return setCanopyState({ kind: 'idle' })
      try {
        point = await geocode(text)
      } catch {
        if (!stale()) setCanopyState({ kind: 'down' })
        return
      }
      if (stale()) return
      if (!point) return setCanopyState({ kind: 'noAddress', query: text })
    } else {
      point = place
    }

    const map = greenMap.current!
    addressMarkerRef.current = new Marker({ element: dropElement(), anchor: 'bottom' })
      .setLngLat([point.lng, point.lat])
      .addTo(map)
    if (map.getSource('canopy')) setFocus(map, { lat: point.lat, lng: point.lng, radiusM: RADIUS_M })

    try {
      const blocks = await loadBlocks()
      if (stale()) return
      const score = neighbourhoodCanopy(blocks, point)
      setCanopyState(
        score
          ? { kind: 'covered', address: point.displayName, score }
          : { kind: 'outside', address: point.displayName },
      )
      map.flyTo({ center: [point.lng, point.lat], zoom: 15, duration: duration(), essential: true })
    } catch {
      if (!stale()) setCanopyState({ kind: 'down' })
    }
  }

  // Back to the city view with nothing searched.
  const onClear = () => {
    const map = greenMap.current!
    searchRef.current += 1
    clearMarks()
    setHighlighted(null)
    setCanopyState({ kind: 'idle' })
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
    const map = greenMap.current!
    const ids = highlighted === cover.cat ? [] : cover.ids
    setHighlighted(ids.length ? cover.cat : null)
    if (map.getSource('canopy')) highlightBlocks(map, ids)
  }

  // One PDF at a time; the button reads "Preparing…" until it is saved or fails.
  const onDownload = async () => {
    setDownload('busy')
    try {
      await downloadPetition(selected!)
      setDownload('idle')
    } catch {
      setDownload('failed')
    }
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
        inert={reportOpen}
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

        <div
          role="dialog"
          aria-label="Report a location"
          className="report-card-body text-[var(--ink)]"
          inert={!reportOpen}
        >
          <a
            ref={closeRef}
            href={base}
            aria-label="Close report"
            className="absolute right-5 top-5 z-10 grid h-12 w-12 place-items-center rounded-full bg-[var(--heat)] text-white shadow-[var(--shadow-card)] transition-transform hover:scale-105"
          >
            <X size={22} strokeWidth={2.25} />
          </a>
          <div className="h-full overflow-auto">
            <ReportPage open={reportOpen} canopy={green} spots={spots} onSubmitted={loadSpots} />
          </div>
        </div>
      </div>

      <aside
        id="explore-panel"
        inert={reportOpen}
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
          <CanopyPanel
            state={canopyState}
            searchKey={searchKey}
            highlighted={highlighted}
            onSearch={onSearch}
            onClear={onClear}
            onLandUse={onLandUse}
          />
        ) : selected ? (
          <SpotPanel
            spot={selected}
            supported={supported.has(selected.id)}
            supportFailed={supportFailed}
            onBack={() => setSelected(null)}
            onSupport={onSupport}
            onUnsupport={onUnsupport}
            onDownload={onDownload}
            download={download}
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
