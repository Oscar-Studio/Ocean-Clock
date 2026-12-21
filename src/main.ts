import * as T from 'three'
import { soundscape } from './sound'
import { createUI } from './ui'
import { lighting } from './sky'
import { createEngine } from './engine'
import type {Frame,Weather} from './types'

const ui=createUI()
const audio=soundscape(ui.settings)
const canvas=document.querySelector<HTMLCanvasElement>('#scene')!
const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,powerPreference:'high-performance'})
if(!gl||!(gl.getExtension('EXT_color_buffer_float')||gl.getExtension('EXT_color_buffer_half_float'))){
  canvas.insertAdjacentHTML('afterend','<p style="position:fixed;inset:auto 0 8%;text-align:center">实时海岸需要支持浮点渲染的 WebGL 2。请启用硬件加速后重新载入。</p>')
  throw Error('Floating-point WebGL 2 targets unavailable')
}
const renderer=new T.WebGLRenderer({canvas,context:gl})
renderer.toneMapping=T.ACESFilmicToneMapping
renderer.shadowMap.enabled=true
renderer.shadowMap.type=T.PCFShadowMap
renderer.shadowMap.autoUpdate=false
renderer.info.autoReset=false
const initial=ui.update(new Date(),0)
const frame:Frame={t:0,dt:0,hour:initial.hour,date:new Date(),weather:{...initial.weather},
  sun:new T.Vector3(),moon:new T.Vector3(),sunColor:new T.Color(),moonColor:new T.Color(),
  ambient:new T.Color(),horizon:new T.Color(),day:1,bolt:new T.Vector3(0,0,-1500),
  beam:new T.Vector3(),beacon:0,flash:0,wet:Math.min(1,initial.weather.rain*.4)}
let quality=ui.settings.quality,engine=createEngine(renderer,ui,quality)
let resize=false,last=0,next=0,lit=false
const inspect=new URLSearchParams(location.search).has('inspect')
let count=0
function paint(time:number){
  requestAnimationFrame(paint)
  if(document.hidden || gl!.isContextLost() || time<next-.8)return
  const fps=ui.settings.fps
  next=fps?Math.max(next+1000/fps,time+200/fps):time
  const dt=last?Math.min(.08,(time-last)/1000):1/60
  last=time
  const now=new Date()
  const env=ui.update(now,dt)
  const f=frame,w=f.weather
  f.dt=dt;f.t+=dt;f.hour=env.hour;f.date=now
  for(const field of Object.keys(w) as (keyof Weather)[]){
    let delta=env.weather[field]-w[field]
    if(/direction/i.test(field))delta=((delta%360)+540)%360-180
    w[field]+=delta*(1-Math.exp(-dt*.68))
    if(/direction/i.test(field))w[field]=(w[field]+360)%360
  }
  lighting(f,canvas.clientWidth/canvas.clientHeight)
  const low=w.cloud*w.thickness
  lit=ui.settings.beacon==='on'||(ui.settings.beacon==='auto'&&(
    f.day<(lit?.88:.7)||low>(lit?.66:.76)||w.visibility<(lit?2600:2000)||w.fog>.56||w.thunder>.1))
  f.beacon=T.MathUtils.damp(f.beacon,+lit,2.2,count?dt:5)
  f.wet=T.MathUtils.damp(f.wet,Math.min(1,w.rain*.6+w.snow*.2),w.rain>.02?.18:.023,dt)
  const turn=f.t*.314+.98
  f.beam.set(Math.sin(turn),-.112,Math.cos(turn)).normalize()
  if(quality!==ui.settings.quality){
    engine.dispose()
    quality=ui.settings.quality
    engine=createEngine(renderer,ui,quality)
  }
  if(resize){engine.resize();resize=false}
  renderer.info.reset()
  audio(f,engine.render(f))
  count++
  if(inspect)Object.assign(window,{coast:{frame:f,count,quality,stats:renderer.info,ui}})
}
addEventListener('resize',()=>{resize=true})
document.addEventListener('visibilitychange',()=>{next=last=0})
canvas.addEventListener('webglcontextlost',e=>e.preventDefault())
canvas.addEventListener('webglcontextrestored',()=>location.reload())
requestAnimationFrame(paint)
