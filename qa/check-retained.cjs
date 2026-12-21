// Run in an isolated browser to distinguish live heap from transient allocations.
const {chromium}=require('playwright')
const fs=require('node:fs')
const path=require('node:path')
const url=new URL(process.argv[2]||'http://127.0.0.1:5231')
url.searchParams.set('inspect','')
;(async()=>{
  const browser=await chromium.launch({headless:true,channel:'chromium',
    args:['--js-flags=--expose-gc','--enable-precise-memory-info']})
  try{
    const page=await browser.newPage({viewport:{width:1280,height:720}})
    await page.addInitScript(()=>localStorage.setItem('northlight.v1',JSON.stringify({
      weather:'storm',sync:false,hour:1,quality:1,fps:30,seconds:true
    })))
    await page.goto(url.href)
    await page.waitForFunction(()=>window.coast?.count>75)
    const samples=[]
    for(let i=0;i<=6;i++){
      if(i)await page.waitForTimeout(10000)
      const sample=await page.evaluate(()=>{
        window.gc()
        return {seconds:Math.round(coast.frame.t),liveBytes:performance.memory.usedJSHeapSize,
          ...coast.stats.memory,programs:coast.stats.programs.length}
      })
      samples.push(sample)
      console.log(sample)
    }
    fs.writeFileSync(path.join(__dirname,'retained.json'),JSON.stringify(samples,null,2)+'\n')
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
