import type { Frame, Settings } from './types'

function shoreline(){
  const context=new AudioContext()
  const volume=context.createGain()
  volume.gain.value=0
  const limit=context.createDynamicsCompressor()
  limit.threshold.value=-18
  limit.ratio.value=6
  volume.connect(limit).connect(context.destination)
  // Independent offsets in stereo noise avoid phase-locked swell and rain.
  const noise=context.createBuffer(2,context.sampleRate*13,context.sampleRate)
  for(let i=0;i<2;i++){
    const samples=noise.getChannelData(i)
    for(let j=0;j<samples.length;j++)samples[j]=2*Math.random()-1
  }
  function source(pan:number,low:number,high:number,loop=true){
    const src=context.createBufferSource()
    src.buffer=noise
    src.loop=loop
    const hp=context.createBiquadFilter(),lp=context.createBiquadFilter()
    hp.type='highpass'
    hp.frequency.value=low
    lp.frequency.value=high
    lp.Q.value=.3
    const stereo=context.createStereoPanner()
    stereo.pan.value=pan
    const level=context.createGain()
    level.gain.value=0
    src.connect(hp).connect(lp).connect(level).connect(stereo).connect(volume)
    if(loop)src.start(0,Math.random()*12)
    return {src,amp:level.gain,cut:lp.frequency}
  }
  const surf=source(-.48,68,620), ocean=source(.29,38,230), wind=source(.07,104,720)
  const rain=source(0,710,6900)
  function thunder(f:Frame){
    const distance=f.bolt.length()
    const start=context.currentTime+distance/343
    const pan=f.bolt.x/distance
    for(let i=0;i<5;i++){
      const when=start+i*(.19+Math.random()*.4)
      const end=when+2.5+Math.random()*3
      const rumble=source(pan+(Math.random()-.5)*.26,28,95+350000/distance,false)
      rumble.src.start(when,Math.random()*4)
      rumble.amp.setValueAtTime(0,when)
      rumble.amp.linearRampToValueAtTime(1400/distance/(i+1)**.55,when+.035+i*.1)
      rumble.amp.exponentialRampToValueAtTime(.0001,end)
      rumble.cut.exponentialRampToValueAtTime(55,end)
      rumble.src.stop(end)
    }
  }
  let next=0
  function update(f:Frame,enabled:boolean,strike:boolean){
    if(enabled&&strike)thunder(f)
    const t=context.currentTime
    if(t<next)return
    next=t+.075
    const w=f.weather
    const swell=(.5+.5*Math.sin(t*6.28/w.period+.9*Math.sin(.67*t)))**2
    const wave=Math.sqrt(w.wave)
    const strength=(w.wind+(w.gust-w.wind)*(.5+.5*Math.sin(t*.72))**3)/22
    volume.gain.setTargetAtTime(enabled?.47:0,t,.15)
    surf.amp.setTargetAtTime(.042+wave*(.07+.18*swell),t,.22)
    surf.cut.setTargetAtTime(380+2700*swell,t,.47)
    ocean.amp.setTargetAtTime(.19+.15*wave+.095*Math.cos(t*.52),t,.41)
    wind.amp.setTargetAtTime(.015+.12*strength,t,.28)
    wind.cut.setTargetAtTime(220+strength*870,t,.35)
    rain.amp.setTargetAtTime(.115*Math.sqrt(w.rain/18),t,.27)
  }
  return {context,update}
}

export function soundscape(settings:Settings){
  let scene:ReturnType<typeof shoreline>|undefined
  const unlock=()=>{
    if(settings.sound && typeof AudioContext!=='undefined'){
      scene??=shoreline()
      if(scene.context.state==='suspended')void scene.context.resume()
    }
  }
  document.addEventListener('change',unlock)
  document.addEventListener('pointerdown',unlock)
  document.addEventListener('keydown',unlock)
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)void scene?.context.suspend()
    else unlock()
  })
  return (f:Frame,strike:boolean)=>scene?.update(f,settings.sound,strike)
}
