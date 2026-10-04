import type { ErrorEvent, MapLibreMap, MapSourceDataEvent, Tile, VectorTileSource } from 'maplibre-gl'

import type { LatLng } from '@/types'

const SOURCES = ['overture', 'openmaptiles']
type TileStatus = 'ready' | 'loading' | 'failed'

function covers(tile: Tile, { lat, lng }: LatLng): boolean {
  const { z, x, y } = tile.tileID.canonical
  const scale = 2 ** z
  const latitude = (lat * Math.PI) / 180
  const tx = ((lng + 180) / 360) * scale
  const ty = ((1 - Math.asinh(Math.tan(latitude)) / Math.PI) / 2) * scale
  return tx >= x && tx < x + 1 && ty >= y && ty < y + 1
}

// loaded()/isSourceLoaded() also accept failed tiles. Keep the actual tile outcomes
// and require successful, in-use coverage at the pin before an empty feature query is trusted.
export function watchLocationTiles(map: MapLibreMap) {
  const metadata = new Set<string>()
  const failedSources = new Set<string>()
  const tiles = new Map(SOURCES.map((id) => [id, new Set<Tile>()]))

  const onLoading = (event: MapSourceDataEvent) => {
    const seen = tiles.get(event.sourceId)
    if (!seen) return
    if (event.tile) seen.add(event.tile as Tile)
    else {
      metadata.delete(event.sourceId)
      failedSources.delete(event.sourceId)
      seen.clear()
    }
  }
  const onData = (event: MapSourceDataEvent) => {
    const seen = tiles.get(event.sourceId)
    if (!seen) return
    if (event.sourceDataType === 'metadata') {
      metadata.add(event.sourceId)
      failedSources.delete(event.sourceId)
    }
    if (event.tile) seen.add(event.tile as Tile)
    for (const tile of seen) if (tile.state === 'unloaded') seen.delete(tile)
  }
  const onError = (event: ErrorEvent) => {
    // MapLibre bubbles sourceId and tile from source errors; sprite/glyph errors
    // without a validation source do not invalidate otherwise complete geometry.
    const { sourceId, tile } = event as ErrorEvent & { sourceId?: string; tile?: Tile }
    if (!sourceId || !tiles.has(sourceId)) return
    if (tile) tiles.get(sourceId)!.add(tile)
    else failedSources.add(sourceId)
  }
  const dispose = () => {
    map.off('sourcedataloading', onLoading)
    map.off('sourcedata', onData)
    map.off('error', onError)
    map.off('remove', dispose)
  }
  map.on('sourcedataloading', onLoading)
  map.on('sourcedata', onData)
  map.on('error', onError)
  map.on('remove', dispose)

  return {
    status(point: LatLng): TileStatus {
      let pending = false
      for (const id of SOURCES) {
        if (failedSources.has(id)) return 'failed'
        const source = map.getSource(id) as (VectorTileSource & { roundZoom?: boolean }) | undefined
        if (!source || !metadata.has(id)) {
          pending = true
          continue
        }
        const zoom = map.getZoom() + Math.log2(512 / source.tileSize)
        const needed = Math.min(source.maxzoom, source.roundZoom ? Math.round(zoom) : Math.floor(zoom))
        let covered = false
        for (const tile of tiles.get(id)!) {
          if (!tile.uses || tile.tileID.canonical.z < needed || !covers(tile, point)) continue
          if (tile.state === 'errored') return 'failed'
          if (tile.state === 'loaded' && !tile.aborted) covered = true
        }
        if (!covered) pending = true
      }
      return pending ? 'loading' : 'ready'
    },
  }
}
