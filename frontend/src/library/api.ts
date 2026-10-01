import type { PlantRequest, PlantSuggestion, ReportDraft, Spot } from '@/types'

const BASE = import.meta.env.VITE_API_BASE ?? ''
const CLIENT_KEY = 'gm-client'

function clientId(): string {
  let id = localStorage.getItem(CLIENT_KEY)
  if (!id) {
    id = crypto.randomUUID()
    localStorage.setItem(CLIENT_KEY, id)
  }
  return id
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${BASE}${path}`, init)
  if (!response.ok) throw new Error(`${path} returned ${response.status}`)
  return response.json()
}

export function fetchSpots(): Promise<Spot[]> {
  return request('/api/spots')
}

export function submitReport(draft: ReportDraft): Promise<{ reference: string }> {
  return request('/api/reports', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(draft),
  })
}

export function supportSpot(id: string): Promise<{ supports: number }> {
  return request(`/api/spots/${id}/support`, { method: 'POST', headers: { 'X-Client-Id': clientId() } })
}

export function unsupportSpot(id: string): Promise<{ supports: number }> {
  return request(`/api/spots/${id}/support`, { method: 'DELETE', headers: { 'X-Client-Id': clientId() } })
}

export function findPlants(plantRequest: PlantRequest): Promise<PlantSuggestion[]> {
  return request('/api/plants', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(plantRequest),
  })
}
