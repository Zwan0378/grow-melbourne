import { useEffect, useRef } from 'react'
import { AttributionControl, MapLibreMap, NavigationControl, type PaddingOptions } from 'maplibre-gl'

import { PitchControl } from '@/components/map/pitchControl'
import { addGreenLayers } from '@/library/map/canopyLayers'
import {
  GREY_MAP_STYLE,
  MAP_ATTRIBUTION,
  MAP_STYLE,
  MAX_ZOOM,
  MELBOURNE_BOUNDS,
  MELBOURNE_CENTRE,
  MIN_ZOOM,
  TILT_PITCH,
  TILT_ZOOM,
} from '@/library/map/mapSetup'

interface StackedMapsOptions {
  green: boolean
  padding?: () => PaddingOptions
  onMap?: (map: MapLibreMap) => void
  onGreenReady?: (map: MapLibreMap) => void
}

function createMap(container: HTMLElement, style: string, padding?: PaddingOptions): MapLibreMap {
  const map = new MapLibreMap({
    container,
    style,
    center: [MELBOURNE_CENTRE.lng, MELBOURNE_CENTRE.lat],
    zoom: 11,
    minZoom: MIN_ZOOM,
    maxZoom: MAX_ZOOM,
    maxBounds: MELBOURNE_BOUNDS,
    renderWorldCopies: false,
    attributionControl: false,
    // the map stops drawing once it settles; without this the browser may discard
    // the buffer and composite a blank canvas until something forces a redraw
    canvasContextAttributes: { preserveDrawingBuffer: true },
  })

  if (padding) map.setPadding(padding)
  map.addControl(new AttributionControl({ customAttribution: MAP_ATTRIBUTION, compact: true }))
  map.addControl(new NavigationControl({ visualizePitch: true }), 'bottom-right')
  map.addControl(new PitchControl(), 'bottom-right')

  let close = map.getZoom() >= TILT_ZOOM
  let manual = false
  map.on('pitchstart', (event) => {
    if (event.originalEvent || (event as { manual?: boolean }).manual) manual = true
  })
  map.setTransformCameraUpdate(({ zoom }) => {
    const now = zoom >= TILT_ZOOM
    if (now !== close) {
      close = now
      manual = false
    }
    if (manual) return {}
    const ramp = Math.min(Math.max(zoom - (TILT_ZOOM - 0.5), 0), 1)
    return { pitch: TILT_PITCH * ramp }
  })
  return map
}

function follow(leader: MapLibreMap, follower: MapLibreMap) {
  follower.jumpTo({
    center: leader.getCenter(),
    zoom: leader.getZoom(),
    bearing: leader.getBearing(),
    pitch: leader.getPitch(),
  })
}

export function useStackedMaps({ green, padding, onMap, onGreenReady }: StackedMapsOptions) {
  const baseContainer = useRef<HTMLDivElement>(null)
  const greenContainer = useRef<HTMLDivElement>(null)
  const baseMap = useRef<MapLibreMap | null>(null)
  const greenMap = useRef<MapLibreMap | null>(null)
  const active = useRef(green)

  useEffect(() => {
    const map = createMap(baseContainer.current!, MAP_STYLE, padding?.())
    map.on('moveend', () => {
      if (!active.current && greenMap.current) follow(map, greenMap.current)
    })
    onMap?.(map)
    baseMap.current = map

    const onResize = () => {
      if (!padding) return
      map.setPadding(padding())
      greenMap.current?.setPadding(padding())
    }
    window.addEventListener('resize', onResize)

    return () => {
      window.removeEventListener('resize', onResize)
      map.remove()
      greenMap.current?.remove()
      baseMap.current = null
      greenMap.current = null
    }
  }, [padding, onMap])

  useEffect(() => {
    active.current = green
    if (!green) {
      if (greenMap.current) follow(greenMap.current, baseMap.current!)
      return
    }
    if (!greenMap.current) {
      const map = createMap(greenContainer.current!, GREY_MAP_STYLE, padding?.())
      map.on('moveend', () => {
        if (active.current) follow(map, baseMap.current!)
      })
      map.once('style.load', () => {
        addGreenLayers(map)
        onGreenReady?.(map)
      })
      onMap?.(map)
      greenMap.current = map
    }
    follow(baseMap.current!, greenMap.current)
  }, [green, padding, onMap, onGreenReady])

  return { baseContainer, greenContainer, baseMap, greenMap }
}
