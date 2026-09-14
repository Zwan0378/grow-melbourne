// Builds the street tree request PDF for one reported location.
import { jsPDF } from 'jspdf'
import { MapLibreMap } from 'maplibre-gl'

import { MAP_STYLE } from '@/library/map/mapSetup'
import type { Spot } from '@/types'

const MARGIN = 52
const WIDTH = 595
const BODY = WIDTH - MARGIN * 2
const PAGE_BOTTOM = 760

const MAP_WIDTH = 220
const MAP_HEIGHT = 150
const MAP_ZOOM = 15.5
// A snapshot that has not finished by then gives up, so the button never stays stuck.
const SNAPSHOT_TIMEOUT_MS = 15000

function when(value: string) {
  return new Date(value).toLocaleDateString('en-AU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

// Draws the marker over a copy of the rendered map.
function withMarker(source: HTMLCanvasElement): string {
  const canvas = document.createElement('canvas')
  canvas.width = source.width
  canvas.height = source.height
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(source, 0, 0)

  const x = canvas.width / 2
  const y = canvas.height / 2
  ctx.fillStyle = '#d92d20'
  ctx.strokeStyle = '#fffdf8'
  ctx.lineWidth = 4
  ctx.beginPath()
  ctx.arc(x, y, 14, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  return canvas.toDataURL('image/png')
}

// Renders a small map centred on the point, with a marker drawn over it. Rejects when the
// map fails to load or takes too long; the map is removed either way.
async function mapSnapshot(lat: number, lng: number): Promise<string> {
  const holder = document.createElement('div')
  holder.style.cssText = `position:fixed;left:-9999px;top:0;width:${MAP_WIDTH * 2}px;height:${MAP_HEIGHT * 2}px`
  document.body.appendChild(holder)

  const map = new MapLibreMap({
    container: holder,
    style: MAP_STYLE,
    center: [lng, lat],
    zoom: MAP_ZOOM,
    interactive: false,
    attributionControl: false,
    canvasContextAttributes: { preserveDrawingBuffer: true },
  })

  try {
    return await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('map snapshot timed out')), SNAPSHOT_TIMEOUT_MS)
      map.once('idle', () => {
        clearTimeout(timer)
        resolve(withMarker(map.getCanvas()))
      })
      // A missing tile still ends in idle; only a style that never loads never gets there.
      map.on('error', ({ error }) => {
        if (map.isStyleLoaded()) return
        clearTimeout(timer)
        reject(error)
      })
    })
  } finally {
    map.remove()
    holder.remove()
  }
}

export async function downloadPetition(spot: Spot) {
  const image = await mapSnapshot(spot.lat, spot.lng)
  const doc = new jsPDF({ unit: 'pt', format: 'a4' })
  const place = spot.street ?? `${spot.lat.toFixed(5)}, ${spot.lng.toFixed(5)}`
  const coords = `${spot.lat.toFixed(5)}, ${spot.lng.toFixed(5)}`
  const mapsUrl = `https://www.google.com/maps?q=${spot.lat.toFixed(5)},${spot.lng.toFixed(5)}`
  let y = MARGIN

  const line = (text: string, size: number, weight: 'normal' | 'bold', gap: number, tone = 30) => {
    doc.setFont('helvetica', weight)
    doc.setFontSize(size)
    doc.setTextColor(tone)
    const rows = doc.splitTextToSize(text, BODY) as string[]
    rows.forEach((row) => {
      if (y > PAGE_BOTTOM) {
        doc.addPage()
        y = MARGIN
      }
      doc.text(row, MARGIN, y)
      y += size + 4
    })
    y += gap
  }

  const heading = (text: string) => {
    if (y > PAGE_BOTTOM - 60) {
      doc.addPage()
      y = MARGIN
    }
    doc.setDrawColor(210)
    doc.line(MARGIN, y, WIDTH - MARGIN, y)
    y += 20
    line(text, 12, 'bold', 6)
  }

  // Label on the left, value on the right, wrapped inside the given width.
  const pair = (term: string, value: string, width = BODY, x = MARGIN, labelWidth = 118) => {
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(10.5)
    doc.setTextColor(60)
    doc.text(term, x, y)
    doc.setFont('helvetica', 'normal')
    doc.setTextColor(30)
    const wrapped = doc.splitTextToSize(value, width - labelWidth) as string[]
    wrapped.forEach((row, index) => doc.text(row, x + labelWidth, y + index * 14))
    y += wrapped.length * 14 + 6
  }

  // 1. Header
  line('Street tree request', 22, 'bold', 2)
  line(`${place}, ${spot.suburb}`, 13, 'normal', 2, 90)
  line(`City of ${spot.council} · prepared ${when(new Date().toISOString())}`, 10, 'normal', 12, 130)

  // 2. Location: text on the left, map on the right
  heading('Location')
  const mapTop = y - 8
  doc.addImage(image, 'PNG', WIDTH - MARGIN - MAP_WIDTH, mapTop, MAP_WIDTH, MAP_HEIGHT)
  doc.setDrawColor(200)
  doc.rect(WIDTH - MARGIN - MAP_WIDTH, mapTop, MAP_WIDTH, MAP_HEIGHT)
  const textWidth = BODY - MAP_WIDTH - 20
  pair('Street', place, textWidth, MARGIN, 80)
  pair('Suburb', `${spot.suburb}, City of ${spot.council}`, textWidth, MARGIN, 80)
  pair('Coordinates', coords, textWidth, MARGIN, 80)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10.5)
  doc.setTextColor(42, 112, 71)
  doc.textWithLink('Open in Google Maps', MARGIN + 80, y, { url: mapsUrl })
  y = Math.max(y + 20, mapTop + MAP_HEIGHT + 16)
  line('Map: OpenStreetMap contributors, OpenMapTiles, OpenFreeMap.', 8, 'normal', 8, 130)

  // 3. The request
  heading('The request')
  line(
    `Residents of ${spot.suburb} are asking the City of ${spot.council} to plant street trees at ${place}. ` +
      `${spot.reports} separate ${spot.reports === 1 ? 'report has' : 'reports have'} been made about this location ` +
      `between ${when(spot.firstReportedAt)} and ${when(spot.lastReportedAt)}, and ${spot.supports} further ` +
      `${spot.supports === 1 ? 'resident' : 'residents'} marked the same problem.`,
    11,
    'normal',
    10,
    60,
  )

  // 4. What residents reported
  heading('What residents reported')
  Object.entries(spot.reasons).forEach(([reason, count]) => {
    line(`${count} × ${reason}`, 11, 'normal', 0, 60)
  })
  y += 10

  // 5. What the published data shows
  heading('What the published data shows')
  const gap = Math.round((spot.context.councilTarget - spot.context.canopy) * 10) / 10
  pair('Tree canopy', `${spot.context.canopy}% of ${spot.suburb} is under tree cover`)
  pair('Council target', `${spot.context.councilTarget}% by ${spot.context.targetYear}, a gap of ${gap} points`)
  pair(
    'Heat',
    `${spot.context.uhiVsMedian > 0 ? '+' : '−'}${Math.abs(spot.context.uhiVsMedian).toFixed(1)} °C against the median Melbourne suburb`,
  )
  pair('Trees over 15 m', `${spot.context.tall15mPlus}% of the suburb, the trees that shade a street`)
  if (spot.context.populationDensity !== null) {
    pair('People per km²', `${spot.context.populationDensity.toLocaleString()}`)
  }
  if (spot.context.seifaIrsdDecile !== null) {
    pair('Disadvantage', `SEIFA IRSD decile ${spot.context.seifaIrsdDecile} (1 = most disadvantaged)`)
  }
  // Footer on every page: site name and disclaimer
  const pages = doc.getNumberOfPages()
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page)
    doc.setDrawColor(210)
    doc.line(MARGIN, 800, WIDTH - MARGIN, 800)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(9)
    doc.setTextColor(60)
    doc.text('Grow Melbourne · grow-melbourne.com', MARGIN, 814)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.5)
    doc.setTextColor(130)
    const disclaimer = doc.splitTextToSize(
      'Prepared from public data and anonymous resident reports. Grow Melbourne is a student project, not affiliated with any council, and does not verify individual reports. The resident submits this document; Grow Melbourne sends nothing on anyone\'s behalf.',
      BODY,
    ) as string[]
    disclaimer.forEach((row, index) => doc.text(row, MARGIN, 825 + index * 9))
  }

  doc.save(`grow-melbourne-${spot.suburbKey}-${spot.id}.pdf`)
}
