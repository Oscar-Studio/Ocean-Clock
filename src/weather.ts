import type { Weather } from './types'

export interface Place { name: string; latitude: number; longitude: number }
export interface Report { place: Place; weather: Weather; sea: boolean; time: number }

export const ideal: Weather = {
  wind: 6, direction: 310, gust: 9, wave: 1.32, period: 6, waveDirection: 325,
  swell: .95, swellPeriod: 10, swellDirection: 336,
  cloud: .36, low: .26, mid: .17, high: .24, thickness: .48,
  rain: 0, snow: 0, humidity: .64, visibility: 44000, pressure: 1017, fog: .025,
  thunder: 0, sunrise: 6, sunset: 18,
}

export const storm: Weather = {
  wind: 22, direction: 300, gust: 33, wave: 4.8, period: 8, waveDirection: 318,
  swell: 3, swellPeriod: 11.5, swellDirection: 330,
  cloud: .98, low: .92, mid: .96, high: .9, thickness: .96,
  rain: 21, snow: 0, humidity: .97, visibility: 2200, pressure: 980, fog: .32,
  thunder: 6, sunrise: 6, sunset: 18,
}

const clamp = (n: number, min = 0, max = 1) => Math.min(max, Math.max(min, n))

// Keep the related weather fields coherent when a single slider is changed.
export function customize(base: Weather, manual: Partial<Weather>): Weather {
  const w = { ...base, ...manual }
  if (manual.cloud != null) {
    w.low = w.cloud * .85
    w.mid = w.cloud * .7
    w.high = w.cloud * .6
  }
  if (manual.wind != null) w.gust = w.wind * 1.45
  if (manual.direction != null) w.waveDirection = w.swellDirection = w.direction
  if (manual.wave != null) w.swell = w.wave * .7
  if (manual.period != null) w.swellPeriod = w.period * 1.4
  if (manual.rain != null) w.snow = 0
  if (manual.fog != null) w.visibility = 500 + 45000 * Math.exp(-9 * w.fog)
  return w
}

async function get<T>(service: string, params: Record<string, string>): Promise<T> {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), 11000)
  try {
    const res = await fetch('https://' + service + '?' + new URLSearchParams(params), {
      signal: controller.signal,
      referrerPolicy: 'no-referrer',
    })
    if (!res.ok) throw Error(String(res.status))
    return await res.json()
  } finally {
    clearTimeout(timer)
  }
}

export function locate(): Promise<Place> {
  return new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(({ coords }) => {
    // A weather grid does not need the full precision of a device location.
    resolve({ name: '当前位置', latitude: +coords.latitude.toFixed(2), longitude: +coords.longitude.toFixed(2) })
  }, reject, { timeout: 12000, maximumAge: 1200000 }))
}

export async function lookup(query: string): Promise<Place[]> {
  const coords = query.match(/^([+-]?\d+\.?\d*)[，,\s]+([+-]?\d+\.?\d*)$/)
  if (coords) {
    const latitude = +coords[1], longitude = +coords[2]
    if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return []
    return [{ name: latitude + '°, ' + longitude + '°', latitude, longitude }]
  }
  const { results } = await get<{ results?: (Place & { country: string, admin1?: string })[] }>(
    'geocoding-api.open-meteo.com/v1/search', { name: query, count: '5', language: 'zh' })
  return (results ?? []).map(({ latitude, longitude, name, country, admin1 }) => ({
    latitude, longitude, name: [name, admin1, country].filter(Boolean).join(' · '),
  }))
}

function hour(value: string | null) {
  if (!value) return NaN
  const [hours, minutes] = value.slice(11).split(':').map(Number)
  return hours + minutes / 60
}

type Current = Record<string, number | null>
type Forecast = { current: Current; daily: { sunrise: string[]; sunset: string[] } }

export async function forecast(place: Place): Promise<Report> {
  const common = {
    latitude: String(place.latitude), longitude: String(place.longitude), forecast_days: '1',
  }
  const [air, water] = await Promise.all([
    get<Forecast>('api.open-meteo.com/v1/forecast', {
      ...common, timezone: 'auto', wind_speed_unit: 'ms', daily: 'sunrise,sunset',
      current: 'weather_code,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,visibility,pressure_msl,relative_humidity_2m,wind_speed_10m,wind_direction_10m,wind_gusts_10m,rain,showers,snowfall,cape',
    }),
    get<{ current: Current }>('marine-api.open-meteo.com/v1/marine', {
      ...common, cell_selection: 'sea',
      current: 'wave_height,wave_direction,wave_period,swell_wave_height,swell_wave_direction,swell_wave_period',
    }).catch(() => null),
  ])
  const a = air.current, m = water?.current
  if (a.wind_speed_10m == null && a.cloud_cover == null) throw Error('No forecast')
  const code = a.weather_code ?? 0
  const cloud = (a.cloud_cover ?? (code > 2 ? 90 : 30)) / 100
  const low = (a.cloud_cover_low ?? cloud * 70) / 100
  const mid = (a.cloud_cover_mid ?? cloud * 60) / 100
  const high = (a.cloud_cover_high ?? cloud * 50) / 100
  const pressure = a.pressure_msl ?? 1013
  const visibility = a.visibility ?? (code === 45 || code === 48 ? 500 : 24000)
  const humidity = (a.relative_humidity_2m ?? 65) / 100
  const wind = clamp(a.wind_speed_10m ?? 4, 0, 40)
  const gust = clamp(a.wind_gusts_10m ?? wind * 1.3, wind, 55)
  const direction = a.wind_direction_10m ?? 310
  const hourly = 3600 / (a.interval || 900)
  const rain = clamp(((a.rain ?? 0) + (a.showers ?? 0)) * hourly, 0, 80)
  const snow = clamp((a.snowfall ?? 0) * hourly, 0, 15)
  const thunder = code >= 95 ? clamp(2 + (a.cape ?? 0) / 650 + rain * .12, 2, 12) : 0
  const thickness = clamp(.18 + cloud * .3 + low * .2 + mid * .14 + rain * .04
    + (1013 - pressure) * .004 + (a.cape ?? 0) / 15000, .08, 1)
  const fog = clamp(1200 / Math.max(visibility, 100) * (.4 + humidity * .5) + snow * .065)
  // Inland or unavailable sea grid. Use a bounded wind-sea approximation with a background swell.
  const wave = clamp(m?.wave_height ?? .28 + .014 * wind ** 2 + .016 * (gust - wind), .08, 8)
  const period = clamp(m?.wave_period ?? 3.5 + Math.sqrt(wave) * 2.5, 2, 18)
  const waveDirection = m?.wave_direction ?? direction
  const swell = clamp(m?.swell_wave_height ?? wave * .57, 0, wave)
  const swellPeriod = clamp(m?.swell_wave_period ?? period * 1.5, 2, 24)
  const swellDirection = m?.swell_wave_direction ?? waveDirection
  let sunrise = hour(air.daily.sunrise[0]), sunset = hour(air.daily.sunset[0])
  if (!(sunrise >= 0 && sunset > sunrise && sunset <= 24)) {
    sunrise = 6
    sunset = 18
  }
  return {
    time: Date.now(), place, sea: m?.wave_height != null,
    weather: { wind, gust, direction, wave, period, waveDirection, swell, swellDirection, swellPeriod,
      cloud, low, mid, high, thickness, rain, snow, humidity, visibility, pressure, fog, thunder, sunrise, sunset },
  }
}
