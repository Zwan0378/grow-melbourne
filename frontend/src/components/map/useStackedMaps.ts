// Two maps in one frame: the colour base map, and a grey map carrying the canopy heat
// map that is made on first use and faded in over it. Switching never reloads tiles.
import { useEffect, useRef } from 'react'
import { AttributionControl, MapLibreMap, NavigationControl, type PaddingOptions } from 'maplibre-gl'

import { addGreenLayers } from '@/library/greenLayers'
import {
  GREY_MAP_STYLE,
  MAP_ATTRIBUTION,
  MAP_STYLE,
  MAX_ZOOM,
  MELBOURNE_BOUNDS,
  MELBOURNE_CENTRE,
  MIN_ZOOM,
} from '@/library/map'

// Callbacks must be stable (module functions or useCallback), or the maps are rebuilt.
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
    dragRotate: false,
    pitchWithRotate: false,
    attributionControl: false,
  })

  map.touchZoomRotate.disableRotation()
  if (padding) map.setPadding(padding)
  map.addControl(new AttributionControl({ customAttribution: MAP_ATTRIBUTION, compact: true }))
  map.addControl(new NavigationControl({ showCompass: false }), 'bottom-right')
  map.on('movestart', () => container.classList.add('is-moving'))
  map.on('moveend', () => container.classList.remove('is-moving'))
  return map
}

// The hidden map copies the visible one's camera, so a switch shows the same place.
function follow(leader: MapLibreMap, follower: MapLibreMap) {
  follower.jumpTo({ center: leader.getCenter(), zoom: leader.getZoom() })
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
