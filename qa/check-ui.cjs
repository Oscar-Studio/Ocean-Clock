// NODE_PATH="$(npm root -g)" node qa/check-ui.cjs http://127.0.0.1:5173 [--live] [--capture]
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const path = require('node:path')
const url = new URL(process.argv[2] || 'http://127.0.0.1:5173')
url.searchParams.set('inspect', '')
const capture = process.argv.includes('--capture')

async function check(browser) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 }, geolocation: { latitude: 57.6, longitude: -7.1 },
    permissions: ['geolocation'], reducedMotion: 'reduce',
  })
  const page = await context.newPage()
  const failures = []
  page.on('pageerror', error => failures.push(error.message))
  page.on('console', msg => { if (/GL_INVALID|GL_ERROR|Shader Error|INVALID_(VALUE|OPERATION)/.test(msg.text())) failures.push(msg.text()) })
  const ready = () => page.waitForFunction(() => window.coast?.count >= 6)
  const click = selector => page.locator(selector).click()
  const select = (option, value) => click(`[data-key="${option}"] [data-value="${value}"]`)
  const tab = name => click(`[data-tab="${name}"]`)
  const save = async name => {
    if (capture) await page.screenshot({ path: path.join(__dirname, name + '.jpg'), quality: 90 })
  }
  const query = () => page.evaluate(() => window.coast.ui.settings)
  const time = () => page.locator('#clock').getAttribute('datetime')

  // Set a repeatable local time without freezing animation or intercepting the weather API.
  await page.clock.setFixedTime(new Date(2026, 8, 22, 17, 38, 29))
  await page.goto(url.href)
  await ready()
  assert.equal(await time(), '17:38')
  assert.equal((await query()).quality, 1)

  for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport)
    const mobile = viewport.width < 500
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('s')
      await select('font', i)
      if (capture && i === 0 && !mobile) {
        await page.setViewportSize({ width: 1680, height: 945 })
        await page.waitForTimeout(500)
        await save('clock-settings')
        await page.setViewportSize(viewport)
        // Wait for the resize handler to restore the clock after the wide capture.
        await page.waitForFunction(() => document.querySelector('#clock').getBoundingClientRect().right < innerWidth)
      }
      await page.keyboard.press('Escape')
      assert.equal((await query()).font, i)
      const box = await page.locator('#clock').boundingBox()
      assert(box.x > viewport.width * .35 && box.y > 0)
      assert(box.x + box.width < viewport.width)
      assert(Math.abs((box.y + box.height) / viewport.height - .51) < .025)
      if (capture && !mobile) {
        await page.waitForFunction(() => document.body.classList.contains('idle'))
        await save('clock-font-' + (i + 1))
      }
    }
    console.log(`Six faces OK at ${viewport.width} × ${viewport.height}`)
  }

  await page.keyboard.press('s')
  await select('h12', true)
  for (const id of ['seconds', 'date']) await click('#' + id)
  assert.equal(await time(), '05:38:29')
  assert.match(await page.locator('#calendar').textContent(), /9月22日.*下午/)
  await tab('environment')
  await click('#sync')
  await click('#link')
  await page.locator('#hour').fill('6.5')
  assert.equal(await time(), '06:30:00')
  await click('#link')
  assert.equal(await time(), '05:38:29')
  await select('weather', 'storm')
  await click('summary')
  await page.locator('#wave').fill('3.5')
  assert.equal((await query()).overrides.wave, 3.5)
  await click('#clear-weather')
  assert.deepEqual((await query()).overrides, {})
  await tab('rendering')
  await select('fps', 30)
  await page.reload()
  await ready()
  assert.equal((await query()).fps, 30)
  assert.equal((await query()).weather, 'storm')
  console.log('Date / 12h / seconds / manual scene / overrides / persistence OK')

  await page.keyboard.press('s')
  if (process.argv.includes('--live')) {
    await tab('environment')
    await select('weather', 'live')
    await click('#locate')
    const status = page.locator('#forecast')
    await page.waitForFunction(() => document.querySelector('#forecast').textContent.includes('m/s'))
    assert.match(await status.textContent(), /当前位置.* · 浪高/)
    console.log(await status.textContent())
    await page.fill('#lookup input', '上海')
    await click('#lookup button')
    await page.locator('#matches button').first().waitFor()
    assert.match(await page.locator('#matches').textContent(), /上海/)
    await page.fill('#lookup input', '34.34, 108.94')
    await click('#lookup button')
    await page.waitForFunction(() => document.querySelector('#forecast').textContent.includes('估算浪高'))
    console.log(await status.textContent())
    await context.setOffline(true)
    await page.fill('#lookup input', '35.1, 109.2')
    await click('#lookup button')
    await page.waitForFunction(() => document.querySelector('#forecast').textContent.includes('更新失败'))
    assert.match(await status.textContent(), /缓存.*34.34/)
    await context.setOffline(false)
    console.log('Offline fallback to last successful report OK')
  }
  await tab('rendering')
  await click('#reset')
  assert.equal((await query()).quality, 1)
  assert.equal(await time(), '17:38')
  assert.deepEqual(failures, [])
  console.log('Reset OK. No shader, WebGL or page errors.')
}

;(async () => {
  const browser = await chromium.launch({
    headless: true, channel: 'chromium',
    args: process.platform === 'darwin' ? ['--enable-gpu', '--use-angle=metal'] : ['--enable-gpu'],
  })
  try { await check(browser) }
  finally { await browser.close() }
})().catch(error => { console.error(error); process.exitCode = 1 })
