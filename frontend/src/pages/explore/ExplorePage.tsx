import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { Marker, type MapLibreMap } from 'maplibre-gl'
import { ArrowUpRight, ChevronRight, ChevronUp, MapPin, TriangleAlert, X } from 'lucide-react'

import { NavBar } from '@/components/layout/NavBar'
import { MapModeToggle } from '@/components/map/MapModeToggle'
import { MapStack } from '@/components/map/MapStack'
import { useStackedMaps } from '@/components/map/useStackedMaps'
import {
  MELBOURNE_CENTRE,
  TILT_PITCH,
  dropElement,
  flyTo,
  pickElement,
  scoreColour,
  spotElement,
} from '@/library/map/mapSetup'
import { prefersReducedMotion } from '@/library/animation'
import { fetchSpots, supportSpot, unsupportSpot } from '@/library/api'
import { highlightBlocks, setBlocks, setFocus } from '@/library/map/canopyLayers'
import { RADIUS_M, fetchCanopyBlocks, neighbourhoodCanopy } from '@/library/map/canopyScore'
import { addressAt, geocode } from '@/library/search/addressSearch'
import { PLACE_NOTES, flyToPlace, locatePlace } from '@/library/search/placeSearch'
import { lookupSuburb, suburbAt } from '@/library/search/suburbSearch'
import { downloadPetition } from '@/library/petitionPdf'
import { CanopyPanel, type CanopyState } from '@/pages/explore/CanopyPanel'
import { PlaceSearch } from '@/pages/explore/PlaceSearch'
import { SpotPanel } from '@/pages/explore/SpotPanel'
import { ReportPage } from '@/pages/report/ReportPage'
import type { CanopyBlocks, GeocodeResult, LandUseCover, LatLng, Spot } from '@/types'

// 90% of the drawn size, like the CSS (postcss.config.js)
const NAV_BOTTOM = 83
const PANEL_EDGE = 364
const SHEET_BAR = 61

type Sort = 'near' | 'score' | 'reports' | 'recent'

const NEAR_M = 500
const PICK_ZOOM = 15

interface Row {
  spot: Spot
  away: number | null
}

function metresBetween(a: LatLng, b: LatLng) {
  return Math.hypot((a.lng - b.lng) * 88_000, (a.lat - b.lat) * 111_000)
}

function awayLabel(metres: number) {
  return `${Math.max(10, Math.round(metres / 10) * 10)} m away`
}

function pinFace(spot: Spot) {
  return `${spot.reports}:${spot.score}:${spot.suburb}`
}

interface Latest {
  green: boolean
  query: string
  picked: LatLng | null
  search: (place: GeocodeResult | string) => void
  focus: (point: LatLng) => void
}

type Focus = { lat: number; lng: number; radiusM: number } | null

function clearGreen(
  map: MapLibreMap | null,
  address: RefObject<Marker | null>,
  focus: RefObject<Focus>,
) {
  address.current?.remove()
  address.current = null
  focus.current = null
  if (map?.getSource('canopy')) {
    setFocus(map, null)
    highlightBlocks(map, [])
  }
}

// redraws only when the point moved, so a ring already shown keeps its animation
function ringAt(map: MapLibreMap | null, focus: RefObject<Focus>, point: LatLng) {
  const next = { lat: point.lat, lng: point.lng, radiusM: RADIUS_M }
  const same = focus.current?.lat === next.lat && focus.current?.lng === next.lng
  focus.current = next
  if (map?.getSource('canopy') && !same) setFocus(map, next)
}

const SORTS: { id: Sort; label: string }[] = [
  { id: 'score', label: 'Priority' },
  { id: 'reports', label: 'Most reports' },
  { id: 'recent', label: 'Newest' },
]

const NEAR_SORT: { id: Sort; label: string } = { id: 'near', label: 'Nearest' }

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

function flyToSpot(map: MapLibreMap, spot: Spot) {
  flyTo(map, {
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
  const shownRef = useRef(new Map<string, string>())
  const spotsRef = useRef(new Map<string, Spot>())
  const addressMarkerRef = useRef<Marker | null>(null)
  const closeRef = useRef<HTMLAnchorElement>(null)
  const blocksRef = useRef<Promise<CanopyBlocks> | null>(null)
  const searchRef = useRef(0)
  const pickRef = useRef(0)
  const pickMarkers = useRef<Marker[]>([])
  const focusRef = useRef<Focus>(null)
  const [picked, setPicked] = useState<LatLng | null>(null)
  const [selected, setSelected] = useState<Spot | null>(null)
  const [canopyState, setCanopyState] = useState<CanopyState>({ kind: 'idle' })
  const [highlighted, setHighlighted] = useState<string | null>(null)
  const [download, setDownload] = useState<'idle' | 'busy' | 'failed'>('idle')
  const [spots, setSpots] = useState<Spot[]>([])
  const [failed, setFailed] = useState(false)
  const [query, setQuery] = useState('')
  const [placeNote, setPlaceNote] = useState<string | null>(null)
  const [locating, setLocating] = useState(false)
  const placeRef = useRef(0)
  const latest = useRef<Latest>({ green, query: '', picked: null, search: () => {}, focus: () => {} })

  const onGreenReady = useCallback((map: MapLibreMap) => {
    blocksRef.current?.then((blocks) => setBlocks(map, blocks)).catch(() => {})
    if (focusRef.current) setFocus(map, focusRef.current)
  }, [])

  const pick = useCallback(async (point: LatLng) => {
    const id = ++pickRef.current
    placeRef.current += 1
    setLocating(false)
    setPicked(point)
    setSelected(null)
    setPlaceNote(null)
    // the ring only needs the coordinates, so draw it before the address lookup
    if (latest.current.green) {
      searchRef.current += 1
      latest.current.focus(point)
      setHighlighted(null)
      setCanopyState({ kind: 'loading' })
    }
    const found = await addressAt(point).catch(() => null)
    if (id !== pickRef.current) return
    const label = found ?? suburbAt(point.lat, point.lng)?.name ?? ''
    if (label) setQuery(label)
    if (latest.current.green) {
      latest.current.search({ lat: point.lat, lng: point.lng, displayName: label })
    }
  }, [])

  const onMap = useCallback(
    (map: MapLibreMap) => {
      map.on('click', (event) => {
        const target = event.originalEvent.target as HTMLElement | null
        if (target?.closest('.maplibregl-marker, .maplibregl-ctrl')) return
        const point = { lat: event.lngLat.lat, lng: event.lngLat.lng }
        flyTo(map, {
          center: [point.lng, point.lat],
          zoom: Math.max(map.getZoom(), PICK_ZOOM),
          duration: duration(),
          essential: true,
        })
        void pick(point)
      })
    },
    [pick],
  )

  const { baseContainer, greenContainer, baseMap, greenMap } = useStackedMaps({
    green,
    padding: viewPadding,
    onMap,
    onGreenReady,
  })

  const [sort, setSort] = useState<Sort>('score')
  const [panelOpen, setPanelOpen] = useState(false)
  const [supported, setSupported] = useState<Set<string>>(new Set())
  const [supportFailed, setSupportFailed] = useState(false)
  const [wasGreen, setWasGreen] = useState(green)
  if (wasGreen !== green) {
    setWasGreen(green)
    setCanopyState({ kind: 'idle' })
    setHighlighted(null)
    if (green) setSelected(null)
  }
  const [wasPicked, setWasPicked] = useState(picked)
  if (wasPicked !== picked) {
    setWasPicked(picked)
    setSort(picked ? 'near' : 'score')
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

  useEffect(() => {
    if (reportOpen) closeRef.current?.focus()
  }, [reportOpen])

  const rows = useMemo<Row[]>(() => {
    const needle = query.trim().toLowerCase()
    const matched: Row[] = picked
      ? spots
          .map((spot) => ({ spot, away: metresBetween(spot, picked) }))
          .filter((row) => row.away! <= NEAR_M)
      : spots
          .filter((spot) => {
            if (!needle) return true
            return (
              spot.suburb.toLowerCase().includes(needle) ||
              (spot.street ?? '').toLowerCase().includes(needle) ||
              spot.council.toLowerCase().includes(needle)
            )
          })
          .map((spot) => ({ spot, away: null }))

    return matched.sort((a, b) => {
      if (sort === 'near') return (a.away ?? 0) - (b.away ?? 0)
      if (sort === 'reports') return b.spot.reports - a.spot.reports
      if (sort === 'recent') return b.spot.lastReportedAt.localeCompare(a.spot.lastReportedAt)
      return b.spot.score - a.spot.score
    })
  }, [spots, query, sort, picked])

  const pins = useMemo(() => (picked ? spots : rows.map((row) => row.spot)), [picked, spots, rows])

  const select = useCallback((spot: Spot) => {
    setSelected(spot)
    setDownload('idle')
    if (!wide()) setPanelOpen(true)
  }, [])

  useEffect(() => {
    const map = baseMap.current!
    const keep = new Set(pins.map((spot) => spot.id))
    markersRef.current.forEach((marker, id) => {
      if (keep.has(id)) return
      marker.remove()
      markersRef.current.delete(id)
      shownRef.current.delete(id)
    })
    spotsRef.current = new Map(pins.map((spot) => [spot.id, spot]))

    let added = 0
    pins.forEach((spot) => {
      const drawn = markersRef.current.get(spot.id)
      if (drawn && shownRef.current.get(spot.id) === pinFace(spot)) return
      drawn?.remove()

      const element = spotElement(spot, added++)
      element.addEventListener('click', () => {
        const latest = spotsRef.current.get(spot.id)!
        select(latest)
        flyToSpot(map, latest)
      })
      const marker = new Marker({ element, anchor: 'center' })
        .setLngLat([spot.lng, spot.lat])
        .addTo(map)
      markersRef.current.set(spot.id, marker)
      shownRef.current.set(spot.id, pinFace(spot))
    })
  }, [pins, select, baseMap])

  useEffect(() => {
    markersRef.current.forEach((marker, id) => {
      marker
        .getElement()
        .querySelector('.gm-pin-dot')!
        .classList.toggle('is-active', id === selected?.id)
    })
  }, [selected, pins])

  useEffect(() => {
    pickMarkers.current.forEach((marker) => marker.remove())
    pickMarkers.current = []
    if (!picked) return
    for (const map of [baseMap.current, greenMap.current]) {
      if (!map) continue
      pickMarkers.current.push(
        new Marker({ element: pickElement(), anchor: 'bottom' }).setLngLat([picked.lng, picked.lat]).addTo(map),
      )
    }
  }, [picked, green, baseMap, greenMap])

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

  const clearMarks = () => clearGreen(greenMap.current, addressMarkerRef, focusRef)

  const focusOn = (point: LatLng) => {
    clearMarks()
    ringAt(greenMap.current, focusRef, point)
  }

  useEffect(() => {
    if (green) return
    searchRef.current += 1
    clearGreen(greenMap.current, addressMarkerRef, focusRef)
  }, [green, greenMap])

  const onSearch = async (place: GeocodeResult | string) => {
    const from = latest.current.picked
    const fromPick = typeof place !== 'string' && !!from && from.lat === place.lat && from.lng === place.lng
    if (!fromPick) {
      pickRef.current += 1
      setPicked(null)
    }
    const search = ++searchRef.current
    const stale = () => search !== searchRef.current
    setCanopyState({ kind: 'loading' })
    setHighlighted(null)
    addressMarkerRef.current?.remove()
    addressMarkerRef.current = null
    if (greenMap.current?.getSource('canopy')) highlightBlocks(greenMap.current, [])

    let point: GeocodeResult | null
    if (typeof place === 'string') {
      // a typed place could be anywhere, so whatever ring is up is already wrong
      clearMarks()
      const text = place.trim()
      if (!text) return setCanopyState({ kind: 'idle' })
      const named = lookupSuburb(text)
      if (named.kind === 'found') {
        const { name, postcode, lat, lng } = named.suburb
        point = { lat, lng, displayName: `${name} ${postcode}` }
      } else {
        try {
          point = await geocode(text)
        } catch {
          if (!stale()) setCanopyState({ kind: 'down' })
          return
        }
        if (stale()) return
        if (!point) return setCanopyState({ kind: 'noAddress', query: text })
      }
    } else {
      point = place
    }

    const map = greenMap.current!
    if (!fromPick) {
      addressMarkerRef.current = new Marker({ element: dropElement(), anchor: 'bottom' })
        .setLngLat([point.lng, point.lat])
        .addTo(map)
    }
    ringAt(map, focusRef, point)

    try {
      const blocks = await loadBlocks()
      if (stale()) return
      const score = neighbourhoodCanopy(blocks, point)
      setCanopyState(
        score
          ? { kind: 'covered', address: point.displayName, score }
          : { kind: 'outside', address: point.displayName },
      )
      if (!fromPick) {
        flyTo(map, {
          center: [point.lng, point.lat],
          zoom: Math.max(map.getZoom(), PICK_ZOOM),
          duration: duration(),
          essential: true,
        })
      }
    } catch {
      if (!stale()) setCanopyState({ kind: 'down' })
    }
  }

  useEffect(() => {
    latest.current = { green, query, picked, search: onSearch, focus: focusOn }
  })

  useEffect(() => {
    if (!green) return
    const { picked: point, query: text, search } = latest.current
    if (point) search({ lat: point.lat, lng: point.lng, displayName: text.trim() })
    else if (text.trim()) search(text.trim())
  }, [green])

  const onClear = () => {
    const map = greenMap.current!
    searchRef.current += 1
    pickRef.current += 1
    clearMarks()
    setQuery('')
    setPicked(null)
    setHighlighted(null)
    setCanopyState({ kind: 'idle' })
    map.flyTo({
      center: [MELBOURNE_CENTRE.lng, MELBOURNE_CENTRE.lat],
      zoom: 11,
      pitch: 0,
      bearing: 0,
      duration: duration(),
      essential: true,
    })
  }

  const onLocate = async (text: string) => {
    pickRef.current += 1
    setPicked(null)
    const search = ++placeRef.current
    setPlaceNote(null)
    setLocating(true)
    try {
      const result = await locatePlace(text)
      if (search !== placeRef.current) return
      if (result.kind === 'found') {
        flyToPlace(baseMap.current!, result.target, viewPadding(), duration())
      } else if (result.kind === 'outside') setPlaceNote(PLACE_NOTES.outside(result.query))
      else if (result.kind === 'unknown') setPlaceNote(PLACE_NOTES.unknown(result.query))
    } catch {
      if (search === placeRef.current) setPlaceNote(PLACE_NOTES.down)
    } finally {
      if (search === placeRef.current) setLocating(false)
    }
  }

  // typing abandons a lookup still in flight, but keeps a result that is already shown
  const changeQuery = (text: string) => {
    pickRef.current += 1
    placeRef.current += 1
    searchRef.current += 1
    setQuery(text)
    setPlaceNote(null)
    setLocating(false)
    setCanopyState((state) => (state.kind === 'loading' ? { kind: 'idle' } : state))
  }

  const clearPlace = () => {
    placeRef.current += 1
    pickRef.current += 1
    setQuery('')
    setPicked(null)
    setPlaceNote(null)
    setLocating(false)
    baseMap.current!.flyTo({
      center: [MELBOURNE_CENTRE.lng, MELBOURNE_CENTRE.lat],
      zoom: 11,
      pitch: 0,
      bearing: 0,
      padding: viewPadding(),
      duration: duration(),
      essential: true,
    })
  }

  const onLandUse = (cover: LandUseCover) => {
    const map = greenMap.current!
    const ids = highlighted === cover.cat ? [] : cover.ids
    setHighlighted(ids.length ? cover.cat : null)
    if (map.getSource('canopy')) highlightBlocks(map, ids)
  }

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
            <ReportPage
              open={reportOpen}
              canopy={green}
              query={query}
              from={baseMap}
              point={picked}
              setPoint={pick}
              spots={spots}
              onSubmitted={loadSpots}
            />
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
            {green ? '' : selected ? `${selected.reports}` : rows.length}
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
            query={query}
            highlighted={highlighted}
            onQuery={changeQuery}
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
                {picked
                  ? `Reports within ${NEAR_M} m of the point you chose. Every other report stays on the map.`
                  : 'Each dot groups the reports residents have sent about one location. The number is how many.'}
              </p>

              <div className="mt-4">
                <PlaceSearch
                  value={query}
                  spots={spots}
                  busy={locating}
                  note={placeNote}
                  onChange={changeQuery}
                  onSubmit={onLocate}
                  onSpot={(spot) => {
                    select(spot)
                    flyToSpot(baseMap.current!, spot)
                  }}
                  onClear={clearPlace}
                />
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {(picked ? [NEAR_SORT, ...SORTS] : SORTS).map((option) => (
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
              ) : rows.length === 0 ? (
                <div className="fade-up mx-1 rounded-[20px] border border-[rgba(138,97,4,.3)] bg-[rgba(242,183,5,.12)] px-5 py-6 text-center">
                  <span
                    aria-hidden="true"
                    className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-[rgba(242,183,5,.25)]"
                    style={{ color: 'var(--warn-ink)' }}
                  >
                    <TriangleAlert size={20} strokeWidth={2} />
                  </span>
                  <p
                    className="mt-3 text-[17px] font-semibold leading-snug tracking-[-0.02em]"
                    style={{ color: 'var(--warn-ink)' }}
                  >
                    {picked
                      ? `Nothing reported within ${NEAR_M} m`
                      : query.trim()
                        ? `Nothing reported in ${query.split(',')[0].trim()} yet`
                        : 'Nothing reported yet'}
                  </p>
                  <p className="mx-auto mt-2 max-w-[30ch] text-[13px] leading-relaxed text-[var(--ink-2)]">
                    {picked || query.trim()
                      ? 'No resident has reported a location here. Yours would be the first.'
                      : 'The map fills in as residents report the places that need trees.'}
                  </p>
                  <div className="mt-5 flex flex-col gap-2">
                    <a
                      href={`${base}/report`}
                      className="flex h-[42px] items-center justify-center gap-2 rounded-full bg-[var(--leaf)] px-5 text-[14px] font-medium text-[var(--on-leaf)] transition-transform hover:scale-[1.03]"
                    >
                      <MapPin size={15} strokeWidth={2} />
                      Report a location here
                    </a>
                    {(picked || query.trim()) && (
                      <button
                        type="button"
                        onClick={clearPlace}
                        className="flex h-[42px] items-center justify-center rounded-full border border-[rgba(138,97,4,.3)] px-5 text-[14px] text-[var(--ink-2)] transition-colors hover:border-[var(--leaf-line)] hover:text-[var(--leaf)]"
                      >
                        Show all locations
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <ul className="space-y-1.5">
                  {rows.map(({ spot, away }) => (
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
                          style={{ background: scoreColour(spot.score), color: 'var(--ink)' }}
                        >
                          {spot.score}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13.5px] font-medium">
                            {spot.street ?? `${spot.suburb} area`}
                          </span>
                          <span className="mt-0.5 block truncate text-[12px] text-[var(--ink-3)]">
                            {away === null ? spot.suburb : awayLabel(away)} · {spot.reports} reports ·{' '}
                            {spot.supports} supporting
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
              {picked ? `${rows.length} within ${NEAR_M} m of your point` : `${rows.length} reported locations`}
            </p>
          </>
        )}
      </aside>
    </div>
  )
}
