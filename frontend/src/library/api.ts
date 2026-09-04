// The only place the app talks to the backend.
import type { ReportDraft, Spot } from '@/types'

const BASE = import.meta.env.VITE_API_BASE ?? ''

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
  return get<Spot[]>('/api/spots')
}

export async function submitReport(draft: ReportDraft): Promise<{ reference: string }> {
  return send<{ reference: string }>('POST', '/api/reports', draft)
}

export async function supportSpot(id: string): Promise<{ supports: number }> {
  return send<{ supports: number }>('POST', `/api/spots/${id}/support`)
}

export async function unsupportSpot(id: string): Promise<{ supports: number }> {
  return send<{ supports: number }>('DELETE', `/api/spots/${id}/support`)
}
