// NODE_PATH="$(npm root -g)" node qa/test-scene.cjs http://127.0.0.1:5231 --capture
// Run with --bench to log resource counts, quality cycles and an extended soak.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const path=require('node:path')
const fs=require('node:fs')
const uri=new URL(process.argv[2] || 'http://127.0.0.1:5231')
uri.searchParams.set('inspect','')
const capture=process.argv.includes('--capture')
const bench=process.argv.includes('--bench')
const issues=[]
const output=name=>path.join(__dirname,name)

async function open(browser,w,h,prefs,freeze) {
  const page=await browser.newPage({viewport:{width:w,height:h}})
  page.on('console',msg=>{ if(/Shader Error|WebGL:|INVALID_OPERATION|GL_INVALID/i.test(msg.text()))issues.push(msg.text()) })
  page.on('pageerror',err=>issues.push(err.message))
  page.on('request',req=>{if(new URL(req.url()).origin!==uri.origin)issues.push('External request '+req.url())})
  await page.addInitScript(({prefs,freeze})=>{
    localStorage.setItem('northlight.v1',JSON.stringify({sync:false,hour:12,link:true,...prefs}))
    if(freeze) {
      // Pause after a rendered frame meets the condition. No modifications
      // to the scene's shaders, animation speed, pulse or time of day.
      const raf=window.requestAnimationFrame.bind(window)
      window.requestAnimationFrame=fn=>raf(t=>{
        if(!window.shot)fn(t)
        const state=window.coast
        if(state?.count>12 && (freeze==='strike' ? state.frame.flash>.34 : state.frame.t>=freeze))window.shot=true
      })
    }
  },{prefs,freeze})
  await page.goto(uri.href)
  await page.waitForFunction(()=>window.coast?.count>=9)
  return page
}
async function scenes(browser){
  const cases=[
    ['noon',12,{},2.4],['dawn',6.12,{},2.9],['sunset',17.86,{},3.4],
    ['twilight',18.24,{},2.3],['midnight',.53,{},1.62],
    ['overcast',11.53,{overrides:{cloud:.94,thickness:.68,fog:.12}},2.2],
    ['storm',14.07,{weather:'storm'},3.45],
    ['night-storm',1.9,{weather:'storm'},2.9],
    ['lightning',1.12,{weather:'storm',overrides:{thunder:15}},'strike'],
    ['beacon',22.7,{},16.82],['mobile',17.84,{quality:1},2.1,390,844],
    ['mobile-storm',12,{weather:'storm',quality:1,overrides:{wave:8}},2.65,360,900],
    ['wide',9.58,{quality:1},2.7,1890,810],
    ...[0,1,2,3].map(quality=>['level-'+quality,12.5,{quality},2.45])
  ]
  for(const [id,hour,options,freeze,width=1440,height=810] of cases){
    const page=await open(browser,width,height,{hour,quality:2,...options},freeze)
    await page.waitForFunction(()=>window.shot,null,{polling:100,timeout:60000})
    const state=await page.evaluate(()=>({t:coast.frame.t,quality:coast.quality,flash:coast.frame.flash,lit:coast.frame.beacon}))
    console.log(id,JSON.stringify(state))
    assert.equal(state.quality,options.quality??2)
    if(id==='lightning')assert.ok(state.flash>.3)
    if(id==='midnight'||id==='storm')assert.ok(state.lit>.95)
    if(id==='noon')assert.ok(state.lit<.1)
    if(capture)await page.screenshot({path:output(id+'.jpg'),quality:94})
    await page.close()
  }
}
async function profile(browser){
  const page=await open(browser,1440,810,{fps:0})
  const results={browser:browser.version(),gpu:await page.evaluate(()=>{
    const gl=document.querySelector('#scene').getContext('webgl2')
    return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)
  }),viewport:[1440,810],samples:[],soak:[]}
  const sample=async(ms)=>{
    const result=await page.evaluate(async interval=>{
      const begin=performance.now(),count=coast.count
      await new Promise(res=>setTimeout(res,interval))
      const elapsed=performance.now()-begin
      const {memory,programs}=coast.stats
      return {quality:coast.quality,frames:coast.count-count,elapsed:Math.round(elapsed),
        fps:Math.round((coast.count-count)*10000/elapsed)/10,...memory,programs:programs.length,
        time:Math.round(coast.frame.t*100)/100,jsHeap:performance.memory?.usedJSHeapSize}
    },ms)
    console.log(result)
    return result
  }
  for(let test=0;test<3;test++)for(const q of [0,1,2,3]){
    await page.evaluate(level=>{coast.ui.settings.quality=level},q)
    await page.waitForFunction(level=>coast.quality===level,q)
    await page.waitForTimeout(1300)
    results.samples.push(await sample(test===0?4500:950))
  }
  await page.evaluate(()=>{coast.ui.settings.quality=1;coast.ui.settings.fps=30})
  await page.waitForTimeout(1400)
  const cycles=Number(process.env.SOAK_CYCLES||12)
  for(let i=0;i<cycles;i++)results.soak.push(await sample(10000))
  await page.close()
  fs.writeFileSync(output('performance.json'),JSON.stringify(results,null,2)+'\n')
  const last=results.soak.at(-1)
  for(const key of ['textures','geometries','programs'])assert.equal(last[key],results.soak[0][key])
}
;(async()=>{
  const browser=await chromium.launch({headless:true,channel:'chromium',args:['--enable-precise-memory-info']})
  try{
    if(bench)await profile(browser)
    if(!bench||capture)await scenes(browser)
    assert.deepEqual(issues,[])
  }finally{await browser.close()}
})().catch(e=>{console.error(e,issues);process.exitCode=1})
