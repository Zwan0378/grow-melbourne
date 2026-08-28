import * as L from 'leaflet'

import type { MapItem } from '@/types'

export const TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'
export const TILE_ATTRIBUTION = '&copy; OpenStreetMap contributors'

export const MELBOURNE_BOUNDS = L.latLngBounds([-38.6, 144.15], [-37.45, 145.65])
export const MIN_ZOOM = 10

export const TILE_OPTIONS: L.TileLayerOptions = {
  attribution: TILE_ATTRIBUTION,
  minZoom: MIN_ZOOM,
  maxZoom: 19,
  keepBuffer: 1,
  updateWhenIdle: true,
}

const CALENDAR_SVG =
  '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/></svg>'

const PIN_SVG =
  '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/></svg>'

const DROP_SVG =
  '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/></svg>'

export function markerIcon(item: MapItem, tone: string, active: boolean, index: number): L.DivIcon {
  const glyph = item.kind === 'event' ? CALENDAR_SVG : PIN_SVG
  const html = `
        <span class="gm-pin" style="--tone:${tone};animation-delay:${index * 55}ms">
          <span class="gm-pin-pulse"></span>
          <span class="gm-pin-body${active ? ' is-active' : ''}">
            ${glyph}
          </span>
        </span>`

  return L.divIcon({ html, className: 'gm-pin-wrap', iconSize: [34, 34], iconAnchor: [17, 17] })
}

export function dropIcon(): L.DivIcon {
  return L.divIcon({
    className: 'gm-drop-wrap',
    html: `<span class="gm-drop">${DROP_SVG}</span>`,
    iconSize: [40, 40],
    iconAnchor: [20, 20],
  })
}
