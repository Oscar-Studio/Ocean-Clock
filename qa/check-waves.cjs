// Reproduce the calm live-weather case without requesting a user's location.
// Capture the actual high-quality FFT atlas and the final near-water pixels.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const uri=new URL(process.argv[2] || 'http://127.0.0.1:5231')
uri.searchParams.set('inspect','')

function setup(){
  const place={latitude:0,longitude:0,name:'测试'}
  const weather={
    wind:2.3,direction:45,gust:3.4,wave:.1,period:4.4,waveDirection:45,
    swell:.07,swellPeriod:6.16,swellDirection:45,cloud:.24,low:.2,mid:.15,high:.14,
    thickness:.21,rain:0,snow:0,humidity:.64,visibility:17200,pressure:1017,
    fog:.05,thunder:0,sunrise:6,sunset:18
  }
  localStorage.setItem('northlight.v1',JSON.stringify({
    weather:'live',location:place,quality:2,sync:false,hour:12,speed:0,fps:0
  }))
  localStorage.setItem('northlight.v1.forecast',JSON.stringify({place,weather,sea:true,time:Date.now()}))
  // Supply repeatable frame times independently of GPU throughput.
  window.requestAnimationFrame=fn=>{window.paint=fn;return 1}
  const proto=WebGL2RenderingContext.prototype, draw=proto.drawArrays
  proto.drawArrays=function(...args){
    draw.apply(this,args)
    if(!window.measure)return
    const [,,width,height]=this.getParameter(this.VIEWPORT)
    // A 20 m patch away from the rocks. Record residual velocities,
    // excluding the incoming FFT wave, after the last nearshore substep.
    const span=[128,256,448,768][window.coast?.ui.settings.quality??2]
    if(width===span && height===span){
      const side=Math.floor(span/7)
      const data=new Float32Array(side*side*4)
      this.readPixels(Math.floor(330*span/448),Math.floor(70*span/448),side,side,this.RGBA,this.FLOAT,data)
      let speed=0
      for(let i=1;i<data.length;i+=4)speed+=data[i]**2
      window.speed=Math.sqrt(speed)/side
    }
    // Each 256² band has a 4-pixel wrap border on all sides.
    if(width!==264 || height!==792)return
    const data=new Float32Array(256*256*4)
    const bands=[]
    for(let b=0;b<3;b++){
      this.readBuffer(this.COLOR_ATTACHMENT0)
      this.readPixels(4,4+264*b,256,256,this.RGBA,this.FLOAT,data)
      let h=0,s=0
      for(let i=0;i<data.length;i+=4)h+=data[i+1]**2
      this.readBuffer(this.COLOR_ATTACHMENT1)
      this.readPixels(4,4+264*b,256,256,this.RGBA,this.FLOAT,data)
      for(let i=0;i<data.length;i+=4)s+=data[i]**2+data[i+1]**2
      bands.push({height:4*Math.sqrt(h)/256,slope:Math.sqrt(s)/256})
    }
    this.readBuffer(this.COLOR_ATTACHMENT0)
    window.bands=bands
  }
}

function sample(time){
  const gl=document.querySelector('#scene').getContext('webgl2')
  const frame=()=>paint(window.now=(window.now||0)+1000/30)
  if(!window.coast)frame()
  coast.frame.t=time-11/30
  for(let i=0;i<10;i++)frame()
  // Open water, away from the surf, reflected digits and lighthouse.
  const n=512*190
  let prev,first,last,diff=0,motion=0,accel=0
  for(let i=0;i<=30;i++){
    window.measure=i===0
    frame()
    const data=new Uint8Array(n*4)
    gl.readPixels(720,18,512,190,gl.RGBA,gl.UNSIGNED_BYTE,data)
    if(i===0)first=data
    for(let j=1;j<n*4;j+=4){
      if(prev)diff+=(data[j]-prev[j])**2
      if(last)accel+=(data[j]-2*prev[j]+last[j])**2
      motion+=(data[j]-first[j])**2
    }
    last=prev
    prev=data
  }
  return {time,quality:coast.quality,delta:Math.sqrt(diff/(30*n)),motion:Math.sqrt(motion/(30*n)),
    secondDifference:Math.sqrt(accel/(29*n)),bands:window.bands,error:gl.getError()}
}

// A time jump tests only spectral precision. Exercise the cumulative
// height field separately with mixed frame times at unchanged quality.
function advance(frames){
  if(!window.coast)paint(window.now=100)
  for(let i=0;i<frames;i++){
    window.seed=(Math.imul(window.seed??83,1664525)+1013904223)>>>0
    const dt=[16.67,33.33,33.33,36,50][window.seed%5]
    window.measure=i===frames-1
    paint(window.now+=dt)
  }
  return {t:coast.frame.t,quality:coast.quality,residualSpeed:window.speed}
}

;(async()=>{
  const browser=await chromium.launch({channel:'chromium',headless:true})
  try{
    const page=await browser.newPage({viewport:{width:1280,height:720}})
    const issues=[]
    page.on('console',msg=>{if(/Shader Error|WebGL:|INVALID_OPERATION|GL_INVALID/i.test(msg.text()))issues.push(msg.text())})
    page.on('pageerror',err=>issues.push(err.message))
    await page.addInitScript(setup)
    await page.goto(uri.href,{waitUntil:'networkidle'})
    for(const time of [2,255.5,330,86400,604799.5]){
      const result=await page.evaluate(sample,time)
      console.log(JSON.stringify(result))
      assert.equal(result.quality,2)
      assert.equal(result.error,0)
      const [long,,short]=result.bands
      assert.ok(long.height>.085 && long.height<.115,'Lost the 0.1 m swell')
      assert.ok(short.slope<1.45*long.slope,'Short ripples dominate the swell')
      assert.ok(result.motion>1 && result.motion>3*result.delta,'No sustained wave motion')
      assert.ok(result.secondDifference<2.6,'Unstable reflected light')
    }
    await page.setViewportSize({width:320,height:180})
    await page.reload({waitUntil:'networkidle'})
    for(let i=0;i<6;i++){
      const result=await page.evaluate(advance,300)
      console.log(JSON.stringify(result))
      assert.equal(result.quality,2)
      assert.ok(result.residualSpeed<.03,'Unstable shoreline beyond the surf zone')
    }
    for(const q of [0,1,3]){
      await page.evaluate(level=>{coast.ui.settings.quality=level},q)
      for(let i=0;i<2;i++){
        const result=await page.evaluate(advance,300)
        console.log(JSON.stringify(result))
        assert.equal(result.quality,q)
        assert.ok(result.residualSpeed<.03,'Unstable nearshore after quality change')
      }
    }
    assert.deepEqual(issues,[])
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
