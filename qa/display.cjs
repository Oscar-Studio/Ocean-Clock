const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const url=new URL(process.argv[2]||'http://127.0.0.1:5231')
url.searchParams.set('inspect','')
;(async()=>{
  const browser=await chromium.launch({headless:true,channel:'chromium'})
  try{
    for(const [width,height,dpr] of [[1920,1080,2],[3840,2160,1]]){
      const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:dpr})
      const errors=[]
      page.on('pageerror',e=>errors.push(e.message))
      page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
      await page.goto(url.href)
      await page.waitForFunction(()=>window.coast?.count>30)
      const info=await page.evaluate(async()=>{
        const canvas=document.getElementById('scene')
        const start=performance.now(),first=coast.count
        await new Promise(r=>setTimeout(r,4200))
        return {hour:coast.frame.hour,width:canvas.width,height:canvas.height,
          quality:coast.quality,fps:(coast.count-first)*1000/(performance.now()-start),
          clock:document.querySelector('time').dateTime,
          system:new Date().toTimeString().slice(0,5)}
      })
      console.log(width,height,dpr,info)
      assert.deepEqual(errors,[])
      assert.equal(info.clock,info.system)
      await page.close()
    }
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
