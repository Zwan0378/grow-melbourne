// Map button that tilts the view for 3D buildings, or lays it flat and faces north again.
import type { IControl, MapLibreMap } from 'maplibre-gl'

import { TILT_PITCH } from '@/library/map/mapSetup'

export class PitchControl implements IControl {
  private map!: MapLibreMap
  private container!: HTMLDivElement
  private button!: HTMLButtonElement

  onAdd(map: MapLibreMap) {
    this.map = map
    this.container = document.createElement('div')
    this.container.className = 'maplibregl-ctrl maplibregl-ctrl-group'
    this.button = document.createElement('button')
    this.button.type = 'button'
    this.button.className = 'gm-pitch'
    this.button.addEventListener('click', () => {
      const flat = map.getPitch() === 0
      // Marked as the user's choice, so the automatic tilt leaves it alone.
      map.easeTo({ pitch: flat ? TILT_PITCH : 0, bearing: flat ? map.getBearing() : 0, duration: 600 }, { manual: true })
    })
    this.container.appendChild(this.button)
    map.on('move', this.update)
    this.update()
    return this.container
  }

  onRemove() {
    this.map.off('move', this.update)
    this.container.remove()
  }

  private update = () => {
    const flat = this.map.getPitch() === 0
    this.button.textContent = flat ? '3D' : '2D'
    this.button.title = flat ? 'Tilt the map' : 'Flat map'
    this.button.setAttribute('aria-label', this.button.title)
  }
}
