import { names } from './digits'
import type { Weather } from './types'

const icons = {
  settings: '<path d="M4 6h5m4 0h7M4 18h5m4 0h7M4 12h10m4 0h2"/><circle cx="11" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="11" cy="18" r="2"/>',
  close: '<path d="M6 6l12 12M6 18 18 6"/>',
  dial: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  weather: '<path d="M5 19a4 4 0 0 1 .4-8A6.5 6.5 0 0 1 18 11a4 4 0 0 1 .5 8Z"/>',
  screen: '<rect x="2" y="4" width="20" height="13" rx="3"/><path d="M8 21h8m-4 0v-4"/>',
  locate: '<path d="M20.5 3.5 14 21l-3-8-8-3Z"/>',
  restore: '<path d="M3 4v6h6m-6 0a9 9 0 1 1 1 7"/>',
  arrow: '<path d="m9 5 7 7-7 7"/>',
}
function icon(key: keyof typeof icons) {
  return `<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icons[key]}</svg>`
}

export const advanced: [keyof Weather, string, number, number, number, string][] = [
  ['wind', '风速', 0, 40, .5, 'm/s'],
  ['direction', '风向', 0, 359, 1, '°'],
  ['wave', '浪高', .1, 8, .1, 'm'],
  ['period', '波浪周期', 2, 18, .5, 's'],
  ['cloud', '云量', 0, 1, .01, '%'],
  ['thickness', '云层厚度', 0, 1, .01, '%'],
  ['rain', '降雨强度', 0, 80, .5, 'mm/h'],
  ['fog', '雾气浓度', 0, 1, .01, '%'],
  ['thunder', '闪电频率', 0, 15, 1, '次/分'],
]

function range(key: string, label: string, min: number, max: number, step: number, unit = '%') {
  return `<label class="setting"><span>${label}</span>
    <input type="range" id="${key}" min="${min}" max="${max}" step="${step}" data-unit="${unit}">
    <output for="${key}"></output></label>`
}
function toggle(key: string, label: string) {
  return `<label class="setting">${label}<input type="checkbox" role="switch" id="${key}"></label>`
}
function segments(key: string, label: string, choices: [string | number | boolean, string][]) {
  return `<div class="option"><span>${label}</span><div class="segments" data-key="${key}" role="group" aria-label="${label}">${choices.map(([v, name]) =>
    `<button data-value="${v}">${name}</button>`).join('')}</div></div>`
}
const attribution = '<a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a>'

export const markup = `
  <time id="clock">
    <span id="calendar"></span>
    <canvas id="numerals" aria-hidden="true"></canvas>
  </time>

  <small id="credit" hidden>天气演绎 · ${attribution}</small>
  <button id="prefs-button" title="设置 (S)" aria-label="设置" aria-haspopup="dialog">${icon('settings')}</button>

  <dialog id="prefs" aria-label="设置">
    <header>
      <h1>设置</h1>
      <button id="close-prefs" aria-label="关闭设置">${icon('close')}</button>
    </header>
    <nav aria-label="设置分类" class="segments">
      <button data-tab="face" aria-pressed="true">${icon('dial')}时钟</button>
      <button data-tab="environment" aria-pressed="false">${icon('weather')}环境</button>
      <button data-tab="rendering" aria-pressed="false">${icon('screen')}显示</button>
    </nav>

    <div class="scroll">
      <section id="face">
        <div class="font-grid" role="group" aria-label="时钟字体" data-key="font">
          ${names.map((name, index) => `<button data-value="${index}"><canvas aria-hidden="true"></canvas>${name}</button>`).join('')}
        </div>
        ${range('scale', '大小', 60, 120, 1)}
        ${range('opacity', '透明度', 20, 100, 1)}
        <label class="setting">颜色<input type="color" id="color"></label>
        <hr>
        ${segments('h12', '时间格式', [[false, '24 小时'], [true, '12 小时']])}
        ${toggle('seconds','显示秒数')}
        ${toggle('date','显示日期')}
      </section>

      <section id="environment" hidden>
        ${segments('weather', '天气', [['ideal', '理想'], ['live', '实时'], ['storm', '恶劣']])}
        <div id="place" hidden>
          <div class="setting"><b id="place-name"></b>
            <button id="locate">${icon('locate')}自动定位</button></div>
          <form id="lookup">
            <input type="search" placeholder="城市或纬度, 经度" aria-label="城市或纬度、经度" maxlength="80" required>
            <button>查找</button>
          </form>
          <div id="matches"></div>
          <p id="forecast" role="status"></p>
          <p>天气与海况由 ${attribution} 和
            <a href="https://open-meteo.com/en/licence" target="_blank" rel="noreferrer">数据提供方</a>提供，按
            <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>
            转换为场景参数。地名来自 GeoNames。查询时将发送地名或坐标。</p>
        </div>
        <hr>
        ${toggle('sync', '场景跟随系统时间')}
        <div id="manual">
          ${range('hour', '场景时间', 0, 23.98334, 1 / 60, '')}
          ${segments('speed', '流逝速度', [[0, '暂停'], [1, '1×'], [60, '60×'], [600, '600×'], [3600, '3600×']])}
          ${toggle('link','时钟显示场景时间')}
        </div>
        <hr>
        ${segments('beacon', '灯塔', [['auto', '自动'], ['on', '常亮'], ['off', '关闭']])}
        ${segments('lightning', '闪电', [['full', '正常'], ['reduced', '减弱'], ['off', '关闭']])}
        ${toggle('sound','环境音')}
        <hr>
        <details>
          <summary>${icon('arrow')}高级环境参数</summary>
          ${advanced.map(args => range(...args)).join('')}
          <button class="flat" id="clear-weather">跟随天气模式</button>
        </details>
      </section>

      <section id="rendering" hidden>
        ${segments('quality', '画质', [[0, '低'], [1, '中'], [2, '高'], [3, '极致']])}
        ${segments('fps', '帧率上限', [[30, '30'], [60, '60'], [120, '120'], [0, '不限']])}
        <button class="flat" id="fullscreen">进入全屏</button>
        <hr>
        <button class="flat" id="reset">${icon('restore')}恢复默认设置</button>
        <p id="persistence" role="status"></p>
      </section>
    </div>
  </dialog>`
