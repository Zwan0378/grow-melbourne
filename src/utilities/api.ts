// The only place the app talks to the backend. Falls back to bundled demo data when VITE_API_BASE is not set.
// 前后端唯一的通信点。未设置 VITE_API_BASE 时回退到内置的演示数据。
import { DEMO_SPOTS } from '@/data/demoSpots'
import { SUBURBS } from '@/data/suburbs'
import { suburbKey } from '@/utilities/suburbSearch'
import type { ReportDraft, Spot } from '@/types'

const BASE = import.meta.env.VITE_API_BASE ?? ''

export const LIVE_API = BASE.length > 0

const SUBURB_BY_KEY = new Map(SUBURBS.map((suburb) => [suburbKey(suburb.name), suburb]))

// Resolve a spot's environmental and socio-economic context from the real
// suburb figures in SUBURBS, keyed by suburbKey. Falls back to whatever the
// spot already carries when the suburb is not found.
function withRealContext<T extends Spot>(spot: T): T {
  const suburb = SUBURB_BY_KEY.get(spot.suburbKey)
  if (!suburb) return spot
  return {
    ...spot,
    context: {
      ...spot.context,
      canopy: suburb.canopy,
      councilTarget: suburb.goal,
      targetYear: suburb.council.goalYear,
      uhiVsMedian: suburb.heat,
      tall15mPlus: suburb.tall,
      populationDensity: suburb.populationDensity,
      seifaIrsdDecile: suburb.seifaIrsdDecile,
    },
  }
}

async function get<T>(path: string): Promise<T> {
  const response = await fetch(`${BASE}${path}`)
  if (!response.ok) throw new Error(`${path} returned ${response.status}`)
  return response.json() as Promise<T>
}

async function send<T>(method: 'POST' | 'DELETE', path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  const payload = await response.json()
  if (!response.ok) throw new Error(payload?.message ?? `${path} returned ${response.status}`)
  return payload as T
}

export async function fetchSpots(): Promise<Spot[]> {
  if (!LIVE_API) return DEMO_SPOTS.map(withRealContext)
  return get<Spot[]>('/api/spots')
}

export async function submitReport(draft: ReportDraft): Promise<{ reference: string }> {
  if (!LIVE_API) {
    const digits = String(Math.abs(Math.round(draft.lat * 1e4)) % 1e4).padStart(4, '0')
    return { reference: `GM-${digits}` }
  }
  return send<{ reference: string }>('POST', '/api/reports', draft)
}

export async function supportSpot(id: string): Promise<{ supports: number }> {
  if (!LIVE_API) {
    const spot = DEMO_SPOTS.find((entry) => entry.id === id)
    return { supports: (spot?.supports ?? 0) + 1 }
  }
  return send<{ supports: number }>('POST', `/api/spots/${id}/support`)
}

export async function unsupportSpot(id: string): Promise<{ supports: number }> {
  if (!LIVE_API) {
    const spot = DEMO_SPOTS.find((entry) => entry.id === id)
    return { supports: spot?.supports ?? 0 }
  }
  return send<{ supports: number }>('DELETE', `/api/spots/${id}/support`)
}
