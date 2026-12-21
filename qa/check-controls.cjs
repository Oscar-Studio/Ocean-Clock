const { chromium }=require('playwright')
const assert=require('node:assert/strict')
const url=new URL(process.argv[2]||'http://127.0.0.1:5231')
url.searchParams.set('inspect','')
;(async()=>{
  const br=await chromium.launch({headless:true,channel:'chromium'})
  try{
    const page=await br.newPage({viewport:{width:1024,height:650}})
    const failures=[]
    page.on('pageerror',e=>failures.push(e.message))
    page.on('console',m=>{if(m.type()==='error')failures.push(m.text())})
    // Meter the signal before the default output, without changing the output volume.
    await page.addInitScript(()=>{
      const route=AudioNode.prototype.connect
      AudioNode.prototype.connect=function(dest,...args){
        if(dest===this.context.destination&&!window.probe){
          window.probe=this.context.createAnalyser()
          route.call(this,window.probe)
        }
        return route.call(this,dest,...args)
      }
    })
    await page.goto(url.href)
    const click=id=>page.locator(id).click()
    const choose=(k,v)=>click('[data-key="'+k+'"] [data-value="'+v+'"]')
    await page.waitForFunction(()=>window.coast?.count>12)
    await page.mouse.move(18,20)
    await click('#prefs-button')
    await click('[data-tab="environment"]')
    assert.equal(await page.evaluate(()=>!!window.probe),false)
    await click('#sound')
    const volume=()=>page.evaluate(()=>{
      const a=new Float32Array(probe.fftSize)
      probe.getFloatTimeDomainData(a)
      return Math.max(...a.map(Math.abs))
    })
    await page.waitForTimeout(900)
    const sound=await volume()
    assert.ok(sound>.0001)
    await click('#sound')
    await page.waitForTimeout(1600)
    assert.ok(await volume()<.0001)
    console.log('Audio off / on / off OK. Signal peak',sound)
    await choose('lightning','off')
    await choose('weather','storm')
    await choose('beacon','off')
    await page.waitForFunction(()=>coast.frame.weather.rain>13 && coast.frame.beacon<.02)
    assert.equal(await page.evaluate(()=>coast.frame.flash),0)
    await choose('beacon','on')
    await page.waitForFunction(()=>coast.frame.beacon>.97)
    await choose('lightning','reduced')
    await page.waitForFunction(()=>coast.frame.flash>.01)
    const flash=await page.evaluate(()=>coast.frame.flash)
    assert.ok(flash<.22)
    await choose('lightning','off')
    await page.waitForFunction(()=>coast.frame.flash===0)
    console.log('Weather transition, manual beacon, reduced + disabled lightning OK')
    await click('#sync')
    await choose('speed',3600)
    const start=await page.evaluate(()=>coast.frame.hour)
    await page.waitForTimeout(700)
    const end=await page.evaluate(()=>coast.frame.hour)
    assert.ok((end-start+24)%24>.6)
    await click('[data-tab="rendering"]')
    for(const limit of [30,60,120,0]) {
      await choose('fps',limit)
      assert.equal(await page.evaluate(()=>coast.ui.settings.fps),limit)
    }
    if(await page.evaluate(()=>document.fullscreenEnabled)){
      await click('#fullscreen')
      await page.waitForFunction(()=>document.fullscreenElement!==null)
      await click('#fullscreen')
      await page.waitForFunction(()=>!document.fullscreenElement)
      console.log('Fullscreen enter / exit OK')
    }
    await click('#reset')
    await page.keyboard.press('Escape')
    await page.waitForFunction(()=>document.body.classList.contains('idle'))
    assert.ok(await page.evaluate(()=>coast.ui.settings.sync))
    console.log('Scene time speed, caps, reset, auto-hide OK')
    assert.deepEqual(failures,[])
  }finally{await br.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
