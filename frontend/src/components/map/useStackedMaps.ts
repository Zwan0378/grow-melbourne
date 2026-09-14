// Two maps in one frame: the colour base map, and a grey map carrying the canopy heat
// map that is made on first use and faded in over it. Switching never reloads tiles.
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

// Callbacks must be stable (module functions or useCallback), or the maps are rebuilt.
interface StackedMapsOptions {
  green: boolean
  padding?: () => PaddingOptions
  onMap?: (map: MapLibreMap) => void
  onGreenReady?: (map: MapLibreMap) => void
}

// The colour map can tilt and rotate for 3D buildings; the grey heat map stays flat and north-up.
const FLAT = new WeakSet<MapLibreMap>()

function createMap(container: HTMLElement, style: string, flat: boolean, padding?: PaddingOptions): MapLibreMap {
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
    dragRotate: !flat,
    pitchWithRotate: !flat,
    ...(flat && { maxPitch: 0 }),
  })

  if (padding) map.setPadding(padding)
  map.addControl(new AttributionControl({ customAttribution: MAP_ATTRIBUTION, compact: true }))
  map.addControl(new NavigationControl({ showCompass: !flat, visualizePitch: true }), 'bottom-right')
  map.on('movestart', () => container.classList.add('is-moving'))
  map.on('moveend', () => container.classList.remove('is-moving'))

  if (flat) {
    FLAT.add(map)
    map.touchZoomRotate.disableRotation()
    map.keyboard.disableRotation()
    return map
  }

  map.addControl(new PitchControl(), 'bottom-right')

  // The tilt follows the zoom: flat until half a level under TILT_ZOOM, fully tilted half a
  // level over it. It is set inside each camera update, so it runs as part of zooming in,
  // wheel still moving or not, and never as a separate animation. A pitch the user set by
  // hand (dragging, the 2D/3D button or the compass) is kept until the zoom crosses TILT_ZOOM.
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

// The hidden map copies the visible one's camera, so a switch shows the same place.
// Tilt and heading pass only between two maps that can both tilt.
function follow(leader: MapLibreMap, follower: MapLibreMap) {
  const tilting = !FLAT.has(leader) && !FLAT.has(follower)
  follower.jumpTo({
    center: leader.getCenter(),
    zoom: leader.getZoom(),
    ...(tilting && { bearing: leader.getBearing(), pitch: leader.getPitch() }),
  })
}

export function useStackedMaps({ green, padding, onMap, onGreenReady }: StackedMapsOptions) {
  const baseContainer = useRef<HTMLDivElement>(null)
  const greenContainer = useRef<HTMLDivElement>(null)
  const baseMap = useRef<MapLibreMap | null>(null)
  const greenMap = useRef<MapLibreMap | null>(null)
  const active = useRef(green)

  useEffect(() => {
    const map = createMap(baseContainer.current!, MAP_STYLE, false, padding?.())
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
      const map = createMap(greenContainer.current!, GREY_MAP_STYLE, true, padding?.())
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
