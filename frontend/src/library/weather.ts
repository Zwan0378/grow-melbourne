// the last two days of rain and the next two days of heat over Melbourne, from Open-Meteo (free, no key, forecast only)
export interface WateringWeather {
  rain48: number
  hottest: number
  hotDay: 'today' | 'tomorrow'
}

export const WEATHER_SOURCE = { title: 'Open-Meteo forecast for Melbourne', href: 'https://open-meteo.com/' }

const URL =
  'https://api.open-meteo.com/v1/forecast?latitude=-37.81&longitude=144.96&daily=temperature_2m_max,precipitation_sum&past_days=2&forecast_days=2&timezone=Australia%2FMelbourne'

export async function fetchWateringWeather(): Promise<WateringWeather> {
  const response = await fetch(URL)
  if (!response.ok) throw new Error(`weather returned ${response.status}`)
  const data = (await response.json()) as { daily: { precipitation_sum: (number | null)[]; temperature_2m_max: (number | null)[] } }
  const rain = data.daily.precipitation_sum
  const max = data.daily.temperature_2m_max
  // the days come back as [two days ago, yesterday, today, tomorrow]
  const today = max[2] ?? -Infinity
  const tomorrow = max[3] ?? -Infinity
  return {
    rain48: (rain[0] ?? 0) + (rain[1] ?? 0),
    hottest: Math.max(today, tomorrow),
    hotDay: tomorrow > today ? 'tomorrow' : 'today',
  }
}
