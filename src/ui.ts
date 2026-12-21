import type { ClockUI, Settings, Weather } from './types'
import { customize, forecast, ideal, locate, lookup, storm, type Place, type Report } from './weather'
import { draw, names, ratio } from './digits'
import { advanced, markup } from './panel'
import './ui.css'

interface Options extends Settings {
  font: number; scale: number; opacity: number; color: string
  date: boolean; seconds: boolean; h12: boolean
  sync: boolean; speed: number; hour: number; link: boolean
  overrides: Partial<Weather>
  location?: Place
}
const defaults: Options = {
  quality: 1, fps: 60, weather: 'ideal', beacon: 'auto', lightning: 'full', sound: false,
  font: 0, scale: 100, color: '#fffdfa', opacity: 95, date: false, seconds: false, h12: false,
  sync: true, hour: 17.5, speed: 0, link: false, overrides: {},
}
const key = 'northlight.v1'
const cacheKey = key + '.forecast'
const refreshInterval = 20 * 60 * 1000

function read<T>(key: string): T | undefined {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') ?? undefined }
  catch { return undefined }
}
const pad = (value: number) => String(value).padStart(2, '0')
const day = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' })

export function createUI(): ClockUI {
  const settings: Options = { ...defaults, ...read<Options>(key) }
  if (!names[settings.font]) settings.font = 0
  document.body.insertAdjacentHTML('beforeend', markup)
  const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
  const prefs = el<HTMLDialogElement>('prefs')
  const clock = el<HTMLTimeElement>('clock')
  const digits = el<HTMLCanvasElement>('numerals')
  const previews = [...prefs.querySelectorAll<HTMLCanvasElement>('.font-grid canvas')]
  const reflection: ClockUI['reflection'] = { canvas: document.createElement('canvas'), rect: [0, 0, 0, 0], version: 0 }
  // The WebGL texture has immutable storage. Vary its UV rectangle, never the bitmap dimensions.
  reflection.canvas.width = 768
  reflection.canvas.height = 320
  const opened = el('prefs-button')
  const forecastStatus = el('forecast')
  const results = el('matches')
  const search = prefs.querySelector<HTMLInputElement>('input[type=search]')!
  const source = el('credit')
  const fullscreen = el<HTMLButtonElement>('fullscreen')
  const persist = (k: string, value: unknown) => {
    try { localStorage.setItem(k, JSON.stringify(value)) }
    catch { el('persistence').textContent = '浏览器未允许本地存储，本页关闭后设置会丢失。' }
  }

  let report = read<Report>(cacheKey)
  let weather = ideal
  let nextFetch = 0, serial = 0, searchSerial = 0
  let text = '', lastSecond = -1, baseTime = Date.now(), tint = '', lastMinute = -1
  const position = () => {
    const landscape = innerWidth / innerHeight
    const desktop = Math.max(0, Math.min(1, (landscape - .65) / .75))
    const cx = .68 + .024 * desktop
    const shape = ratio(settings.font, text)
    const width = Math.min(innerWidth * (.49 - .074 * desktop), innerHeight * .94, innerHeight * .33 * shape) * settings.scale / 100
    const height = width / shape
    const bottom = .51 * innerHeight + .032 * height
    const top = bottom - height
    const left = cx * innerWidth - width / 2
    Object.assign(clock.style, {
      top: top + 'px', left: left + 'px', width: width + 'px', height: height + 'px',
      color: settings.color, fontSize: Math.max(11, Math.min(32, width * .047)) + 'px',
    })
    draw(digits, Math.min(4096, width * Math.max(1.5, devicePixelRatio)), settings.font, text, settings.color, settings.opacity / 100)
    // Let a little of the low sea mist show through the bottom edge.
    const ctx = digits.getContext('2d')!
    ctx.resetTransform()
    const haze = ctx.createLinearGradient(0, 0, 0, digits.height)
    haze.addColorStop(0, '#ffffff00')
    haze.addColorStop(1, tint || '#bfdbf333')
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-atop'
    ctx.fillStyle = haze
    ctx.fillRect(0, 0, digits.width, digits.height)
    const fade = ctx.createLinearGradient(0, 0, 0, digits.height)
    fade.addColorStop(0, '#fff')
    fade.addColorStop(.86, '#fffffffa')
    fade.addColorStop(1, '#ffffffb5')
    ctx.globalCompositeOperation = 'destination-in'
    ctx.fillStyle = fade
    ctx.fillRect(0, 0, digits.width, digits.height)
    const mirrored = reflection.canvas.getContext('2d')!
    mirrored.clearRect(0, 0, 768, 320)
    mirrored.drawImage(digits, 0, 0, 768, 320)
    reflection.rect = [left / innerWidth, top / innerHeight, width / innerWidth, height / innerHeight]
    reflection.version++
    previews.forEach((canvas, index) => draw(canvas, 280, index, text, 'white'))
  }
  function localHour(now: Date) {
    return now.getHours() + now.getMinutes() / 60 + (now.getSeconds() + now.getMilliseconds() / 1000) / 3600
  }

  function update(now: Date) {
    // Both clocks are derived from wall time. Returning from a background tab never accumulates drift.
    const elapsed = Math.round(settings.hour * 3600000) + (now.getTime() - baseTime) * settings.speed
    const hour = settings.sync ? localHour(now) : ((elapsed / 3600000) % 24 + 24) % 24
    const manual = !settings.sync && settings.link
    const second = Math.floor((manual || !settings.sync && settings.speed ? elapsed : now.getTime()) / 1000)
    if (lastSecond !== second) {
      const start = new Date(baseTime)
      const stamp = manual ? new Date(start.getFullYear(), start.getMonth(), start.getDate(), 0, 0, 0, elapsed) : now
      const hh = stamp.getHours(), mm = stamp.getMinutes()
      const str = pad(settings.h12 ? hh % 12 || 12 : hh) + ':' + pad(mm)
        + (settings.seconds ? ':' + pad(stamp.getSeconds()) : '')
      const warm = Math.round(10 * (1 - weather.cloud) * Math.exp(-1.2 * Math.min(
        (hour - weather.sunrise) ** 2, (hour - weather.sunset) ** 2
      )))
      const cast = `rgba(${154 + 10 * warm},${199 - 2 * warm},${245 - 14 * warm},.2)`
      if (text !== str || tint !== cast) {
        tint = cast
        text = str
        position()
      }
      const date = [settings.date && day.format(stamp), settings.h12 && (hh < 12 ? '上午' : '下午')].filter(Boolean).join('　')
      el('calendar').textContent = date
      el('calendar').style.opacity = String(settings.opacity / 100)
      clock.setAttribute('aria-label', date + ' ' + text)
      clock.dateTime = text
      lastSecond = second
    }
    if (!settings.sync && prefs.open && settings.speed && Math.floor(hour * 60) !== lastMinute) {
      lastMinute = Math.floor(hour * 60)
      setRange('hour', hour)
    }
    if (settings.weather === 'live' && settings.location && Date.now() >= nextFetch) void refresh()
    return { hour, weather }
  }

  function setRange(key: string, value: number) {
    const input = el<HTMLInputElement>(key)
    input.value = String(value)
    const unit = input.dataset.unit!
    const output = input.nextElementSibling as HTMLOutputElement
    output.value = key === 'hour' ? pad(Math.floor(value)) + ':' + pad(Math.floor(value * 60 + 1e-7) % 60)
      : (unit === '%' && +input.max === 1 ? Math.round(value * 100) : +value.toFixed(1)) + (/^[°%]$/.test(unit) ? '' : ' ') + unit
    input.style.setProperty('--fill', 100 * (+input.value - +input.min) / (+input.max - +input.min) + '%')
    input.setAttribute('aria-valuetext', output.value)
  }

  function redraw(save = true, refreshFace = true) {
    const live = settings.weather === 'live'
    weather = customize(live && report ? report.weather : settings.weather === 'storm' ? storm : ideal, settings.overrides)
    el('manual').hidden = settings.sync
    el('place').hidden = !live
    source.hidden = !live || !report
    el('place-name').textContent = settings.location?.name ?? '选择位置'
    for (const group of prefs.querySelectorAll<HTMLElement>('[data-key]')) {
      const selected = settings[group.dataset.key as keyof Options]
      for (const button of group.querySelectorAll('button')) {
        button.setAttribute('aria-pressed', String(button.dataset.value === String(selected)))
      }
    }
    for (const toggle of prefs.querySelectorAll<HTMLInputElement>('[type=checkbox]')) {
      toggle.checked = Boolean(settings[toggle.id as keyof Options])
    }
    el<HTMLInputElement>('color').value = settings.color
    for (const id of ['scale', 'opacity', 'hour'] as const) setRange(id, settings[id])
    for (const [id] of advanced) {
      setRange(id, weather[id])
      el(id).parentElement!.classList.toggle('custom', settings.overrides[id] !== undefined)
    }
    el('clear-weather').hidden = Object.keys(settings.overrides).length === 0
    if (save) persist(key, settings)
    if (refreshFace) text = ''
    lastMinute = -1
    lastSecond = -1
    update(new Date())
  }

  function describe(cached: boolean) {
    if (!report) return '暂用理想天气。'
    const { place, weather: w, time, sea } = report
    return (cached ? '缓存 · ' : '') + place.name + ' · ' + new Date(time).toLocaleString('zh-CN', {
      month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
    }) + ' 更新 · 风速 ' + w.wind.toFixed(1) + ' m/s · ' + (sea ? '' : '估算') + '浪高 ' + w.wave.toFixed(1) + ' m'
  }
  async function refresh() {
    const place = settings.location
    if (!place || settings.weather !== 'live') return
    const token = ++serial
    nextFetch = Date.now() + refreshInterval
    forecastStatus.textContent = '正在更新天气…'
    try {
      const current = await forecast(place)
      if (token !== serial) return
      report = current
      persist(cacheKey, report)
      forecastStatus.textContent = describe(false)
      redraw(false)
    } catch {
      if (token !== serial) return
      forecastStatus.textContent = '天气更新失败。' + describe(true)
    }
  }
  function choose(place: Place) {
    settings.location = place
    results.replaceChildren()
    search.value = ''
    nextFetch = 0
    redraw(true, false)
  }
  function handleSearch(request: Promise<Place[]>, fail: string) {
    const token = ++searchSerial
    results.textContent = '正在查找…'
    request.then(list => {
      if (token !== searchSerial) return
      results.replaceChildren()
      if (list.length === 1) return choose(list[0])
      if (!list.length) results.textContent = '未找到位置。请检查城市名或输入纬度、经度。'
      for (const item of list) {
        const btn = document.createElement('button')
        btn.textContent = item.name
        btn.onclick = () => choose(item)
        results.append(btn)
      }
    }).catch(() => {
      if (token === searchSerial) results.textContent = fail
    })
  }
  el('locate').onclick = () => handleSearch(locate().then(p => [p]), '定位不可用，请输入城市或坐标。')
  el('lookup').onsubmit = event => {
    event.preventDefault()
    handleSearch(lookup(search.value.trim()), '地名查询失败。可输入纬度、经度。')
  }
  window.addEventListener('online', () => { if (!report || Date.now() - report.time >= refreshInterval) void refresh() })

  function setMode() {
    searchSerial++
    serial++
    results.replaceChildren()
    nextFetch = 0
    if (settings.weather !== 'live') return
    if (report && settings.location?.latitude === report.place.latitude && settings.location.longitude === report.place.longitude) {
      nextFetch = report.time + refreshInterval
    }
    forecastStatus.textContent = settings.location ? describe(true) : '定位或查找城市后，每 20 分钟自动刷新。'
  }
  function change(key: string, value: string | number | boolean) {
    if (key === 'speed' || key === 'hour' || key === 'sync') {
      if (!settings.sync && key !== 'hour') settings.hour = update(new Date()).hour
      baseTime = Date.now()
    }
    if (key in settings) {
      Object.assign(settings, { [key]: value })
      if (key === 'weather') {
        settings.overrides = {}
        setMode()
      }
    } else {
      settings.overrides = { ...settings.overrides, [key]: value }
    }
    redraw(true, ['font', 'color', 'opacity', 'scale'].includes(key))
  }
  prefs.addEventListener('input', event => {
    const input = event.target as HTMLInputElement
    if (input.type === 'checkbox') change(input.id, input.checked)
    if (input.type === 'range') change(input.id, +input.value)
    if (input.type === 'color') change(input.id, input.value)
  })
  for (const button of prefs.querySelectorAll<HTMLElement>('[data-value]')) {
    button.onclick = () => {
      const k = button.parentElement!.dataset.key as keyof Settings
      const v = button.dataset.value!
      change(k, typeof settings[k] === 'string' ? v : JSON.parse(v))
    }
  }
  for (const button of prefs.querySelectorAll<HTMLElement>('[data-tab]')) {
    button.onclick = () => {
      for (const tab of button.parentElement!.children) tab.setAttribute('aria-pressed', String(tab === button))
      for (const section of prefs.querySelectorAll('section')) section.hidden = section.id !== button.dataset.tab
      prefs.querySelector('.scroll')!.scrollTop = 0
    }
  }
  el('clear-weather').onclick = () => { settings.overrides = {}; redraw() }
  el('reset').onclick = () => {
    Object.assign(settings, defaults, { location: undefined })
    report = undefined
    try { localStorage.removeItem(cacheKey) } catch { /* Storage may be disabled. */ }
    search.value = ''
    setMode()
    redraw()
    el('persistence').textContent = '已恢复默认设置'
    setTimeout(() => { el('persistence').textContent = '' }, 1800)
  }

  fullscreen.hidden = !document.fullscreenEnabled
  fullscreen.onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch { el('persistence').textContent = '浏览器阻止了全屏请求。' }
  }
  document.addEventListener('fullscreenchange', () => {
    fullscreen.textContent = document.fullscreenElement ? '退出全屏' : '进入全屏'
  })

  let timer = 0
  const reveal = () => {
    document.body.classList.remove('idle')
    clearTimeout(timer)
    timer = window.setTimeout(() => { if (!prefs.open) document.body.classList.add('idle') }, 3000)
  }
  opened.onclick = () => { reveal(); prefs.showModal() }
  prefs.addEventListener('close', () => { opened.blur(); reveal() })
  prefs.onclick = event => {
    if (event.target !== prefs) return
    const rect = prefs.getBoundingClientRect()
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) prefs.close()
  }
  el('close-prefs').onclick = () => prefs.close()
  addEventListener('keydown', event => {
    if (event.key.toLowerCase() === 's' && !event.metaKey && !event.ctrlKey && !event.altKey &&
        event.target !== search && !event.repeat) {
      if (prefs.open) prefs.close()
      else { reveal(); prefs.showModal() }
    }
  })
  addEventListener('pointermove', reveal, { passive: true })
  addEventListener('pointerdown', reveal, { passive: true })
  addEventListener('resize', position)
  document.addEventListener('visibilitychange', () => { if (!document.hidden) update(new Date()) })
  document.body.classList.add('idle')
  setMode()
  redraw(false)
  return { settings, reflection, update }
}
