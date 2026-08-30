import { jsPDF } from 'jspdf'

import type { SpotDetail } from '@/types'

const MARGIN = 52
const WIDTH = 595
const BODY = WIDTH - MARGIN * 2

const SOURCES = [
  'Tree canopy, tall trees and heat: Victorian Department of Transport and Planning, Metropolitan Melbourne Urban Heat Islands and Urban Vegetation 2018, mesh blocks intersected with ABS Suburbs and Localities 2021. CC BY 4.0.',
  'Canopy target: the council’s published urban forest target where one exists, otherwise the regional target in Living Melbourne, Our Metropolitan Urban Forest, 2019, Table 2.',
  'Resident reports: submitted through growmelbourne.app. No personal information is collected, so the counts are reports received, not verified individuals.',
]

function when(value: string) {
  return new Date(value).toLocaleDateString('en-AU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

export function downloadPetition(spot: SpotDetail) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' })
  const place = spot.street ?? `${spot.lat.toFixed(5)}, ${spot.lng.toFixed(5)}`
  let y = MARGIN

  const line = (text: string, size: number, weight: 'normal' | 'bold', gap: number, tone = 30) => {
    doc.setFont('helvetica', weight)
    doc.setFontSize(size)
    doc.setTextColor(tone)
    const rows = doc.splitTextToSize(text, BODY) as string[]
    rows.forEach((row) => {
      if (y > 780) {
        doc.addPage()
        y = MARGIN
      }
      doc.text(row, MARGIN, y)
      y += size + 4
    })
    y += gap
  }

  const rule = () => {
    doc.setDrawColor(210)
    doc.line(MARGIN, y, WIDTH - MARGIN, y)
    y += 18
  }

  line('Community greening request', 22, 'bold', 4)
  line(`${place}, ${spot.suburb}`, 13, 'normal', 2, 90)
  line(`City of ${spot.council} · prepared ${when(new Date().toISOString())}`, 10, 'normal', 14, 130)
  rule()

  line('The request', 12, 'bold', 6)
  line(
    `Residents of ${spot.suburb} are asking the City of ${spot.council} to plant street trees at ${place}. ` +
      `${spot.reports} separate ${spot.reports === 1 ? 'report has' : 'reports have'} been made about this location ` +
      `between ${when(spot.firstReportedAt)} and ${when(spot.lastReportedAt)}, and ${spot.supports} further residents ` +
      'marked the same problem. The published data below supports the case.',
    11,
    'normal',
    14,
    60,
  )

  line('What residents reported', 12, 'bold', 6)
  Object.entries(spot.reasons).forEach(([reason, count]) => {
    line(`${count} × ${reason}`, 11, 'normal', 0, 60)
  })
  y += 8
  spot.descriptions.forEach((entry) => {
    line(`“${entry.text}” — ${when(entry.at)}`, 10.5, 'normal', 4, 90)
  })
  y += 6
  rule()

  line('What the published data shows', 12, 'bold', 8)
  const gap = Math.round((spot.context.councilTarget - spot.context.canopy) * 10) / 10
  const rows: [string, string][] = [
    ['Tree canopy', `${spot.context.canopy}% of ${spot.suburb} is under tree cover`],
    [
      'Council target',
      `${spot.context.councilTarget}% by ${spot.context.targetYear}, a gap of ${gap} points`,
    ],
    [
      'Heat',
      `${spot.context.uhiVsMedian > 0 ? '+' : '−'}${Math.abs(spot.context.uhiVsMedian).toFixed(1)} °C against the median Melbourne suburb`,
    ],
    ['Trees over 15 m', `${spot.context.tall15mPlus}% of the suburb, the trees that shade a street`],
  ]
  if (spot.context.populationDensity !== null) {
    rows.push(['People per km²', `${spot.context.populationDensity}`])
  }
  if (spot.context.seifaIrsdDecile !== null) {
    rows.push(['Disadvantage', `SEIFA IRSD decile ${spot.context.seifaIrsdDecile}`])
  }

  rows.forEach(([term, value]) => {
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(10.5)
    doc.setTextColor(60)
    doc.text(term, MARGIN, y)
    doc.setFont('helvetica', 'normal')
    doc.setTextColor(30)
    const wrapped = doc.splitTextToSize(value, BODY - 130) as string[]
    wrapped.forEach((row, index) => {
      doc.text(row, MARGIN + 130, y + index * 14)
    })
    y += Math.max(1, wrapped.length) * 14 + 6
  })

  y += 8
  rule()

  line('How this location was prioritised', 12, 'bold', 6)
  line(
    `Priority score ${spot.score} out of 100. It combines the canopy gap (30%), heat (25%), people living nearby (15%), ` +
      'socio-economic disadvantage (20%) and the number of resident reports (10%). Each input is ranked against every ' +
      'Melbourne suburb before weighting.',
    10.5,
    'normal',
    10,
    60,
  )
  Object.entries(spot.scoreParts).forEach(([key, value]) => {
    const label = key.replace(/([A-Z])/g, ' $1').toLowerCase()
    line(`${label}: ${value === null ? 'not yet available' : `${value} of 100`}`, 10, 'normal', 0, 90)
  })

  y += 14
  rule()
  line('Sources', 11, 'bold', 6)
  SOURCES.forEach((source) => line(source, 9, 'normal', 4, 110))

  doc.save(`grow-melbourne-${spot.suburbKey}-${spot.id}.pdf`)
}
