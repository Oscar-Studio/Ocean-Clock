import type { Vector3, Color } from 'three'

export interface Settings {
  quality: number // 0..3
  fps: number // 0 unlimited
  weather: 'ideal'|'storm'|'live'
  beacon: 'auto'|'on'|'off'
  lightning: 'full'|'reduced'|'off'
  sound: boolean
}

export interface Weather {
  wind: number // m/s
  direction: number // degrees, meteorological (from)
  gust: number // m/s
  wave: number // significant height m
  period: number // seconds
  waveDirection: number // from degrees
  swell: number // m
  swellPeriod: number
  swellDirection: number
  cloud: number // 0..1
  low: number // 0..1
  mid: number
  high: number
  thickness: number // 0..1
  rain: number // mm/h
  snow: number // cm/h
  humidity: number // 0..1
  visibility: number // m
  pressure: number // hPa
  fog: number // 0..1
  thunder: number // flashes per minute
  sunrise: number // local hours
  sunset: number // local hours
}

export interface Frame {
  t: number // elapsed seconds
  dt: number
  hour: number // scene 0..24
  date: Date
  weather: Weather
  flash: number // 0..1
  bolt: Vector3 // strike world position
  beacon: number // 0..1
  beam: Vector3 // world direction
  wet: number // 0..1
  // computed by sky.lighting, all colors linear HDR including intensity
  sun: Vector3 // direction towards sun
  moon: Vector3
  sunColor: Color // directional irradiance, typical day ~3
  moonColor: Color
  ambient: Color // hemisphere light irradiance, typical ~1.6
  horizon: Color // horizon fog radiance 
  day: number // 0..1
}
export interface ClockUI {
  settings: Settings
  reflection: { canvas:HTMLCanvasElement, rect:[number, number, number, number], version:number }
  update(now: Date, dt:number): { hour:number, weather: Weather }
}
