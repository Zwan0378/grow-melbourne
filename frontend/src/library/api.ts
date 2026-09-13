// The only place the app talks to the backend.
import type { ReportDraft, Spot } from '@/types'

const BASE = import.meta.env.VITE_API_BASE ?? ''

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
  return request(`/api/spots/${id}/support`, { method: 'POST' })
}

export function unsupportSpot(id: string): Promise<{ supports: number }> {
  return request(`/api/spots/${id}/support`, { method: 'DELETE' })
}

