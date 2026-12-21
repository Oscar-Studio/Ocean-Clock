import * as T from 'three'
import {type Bindings,target} from './gpu'
import {createSky} from './sky'
import {createIsland} from './island'
import {createSpectrum} from './ocean/spectrum'
import {createShore} from './ocean/shore'
import {createWater} from './ocean/water'
import {createSquall} from './squall'
import {createPost} from './post'
import type {Frame, ClockUI} from './types'

const v=(value:unknown=0)=>({value})
const depthTarget=()=>target(1,1,{depthBuffer:true,depthTexture:new T.DepthTexture(1,1,T.UnsignedIntType)})
const rad=Math.PI/180
const drift=new T.Vector2()
export function createEngine(renderer:T.WebGLRenderer,ui:ClockUI,q:number){
  const camera=new T.PerspectiveCamera(39,1,.4,22000)
  const reflectionCamera=camera.clone()
  const sky=createSky(q), island=createIsland(q)
  const land=new T.Scene(),waterScene=new T.Scene()
  const fog=land.fog=new T.FogExp2(0x789aca,.001)
  const key=new T.DirectionalLight(), fill=new T.DirectionalLight(),ambient=new T.HemisphereLight()
  key.target.position.set(-32,5,-101)
  key.castShadow=true
  const shadowSize=512<<q
  key.shadow.mapSize.set(shadowSize,shadowSize)
  Object.assign(key.shadow.camera,{left:-54,right:54,top:54,bottom:-54,near:10,far:240})
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.bias=-.00025
  key.shadow.normalBias=.07
  key.shadow.radius=1.3
  fill.position.set(4,5,6)
  const lantern=new T.PointLight(0xffbc77,0,9,2)
  lantern.position.set(-32,31,-112)
  const sweep=new T.SpotLight(0xffd995,0,420,.18,.85,1.5)
  sweep.position.copy(lantern.position)
  const flash=new T.DirectionalLight(0xb5d7ff,0)
  land.add(island.group,key,key.target,ambient,fill,lantern,sweep,sweep.target,flash)

  const mirror=target(1,1,{depthBuffer:true})
  const solid=depthTarget(),image=depthTarget()
  const font=new T.CanvasTexture(ui.reflection.canvas)
  font.colorSpace=T.SRGBColorSpace
  const u:Bindings={
    uTime:v(),uDt:v(),uWind:v(),uRain:v(),uCloud:v(),uDay:v(),uFog:v(),uBeacon:v(),uFlash:v(),
    uBeam:v(),uSun:v(),uMoon:v(),uBolt:v(),uAmbient:v(),uSunlight:v(),uMoonlight:v(),uHorizon:v(),uWave:v(),
    uWindDir:v(new T.Vector2()),uDrift:v(drift),uTan:v(new T.Vector2()),uEye:v(camera.position),uSky:v(null),
    uCloudMap:v(sky.getShadow()),uMirror:v(mirror.texture),uSolid:v(solid.texture),uSolidDepth:v(solid.depthTexture),uFont:v(font),
    uShadow:v(null),uLightView:v(key.shadow.matrix),uShadowSize:v(shadowSize),uClockRect:v(new T.Vector4()),
    uDisplacement:v(null),uSlope:v(null),uSea:v(new T.Vector4()),uSwell:v(new T.Vector4()),
    uImage:v(image.texture),uDepth:v(image.depthTexture),uSize:v(new T.Vector2())
  }
  const spectrum=createSpectrum(q,u)
  const shore=createShore(renderer,island.group,q,u,spectrum.defines)
  const defs={...spectrum.defines,SHORE:[128,256,448,768][q]}
  const squall=createSquall(q,waterScene,shore.shorePoints,u,defs)
  const sea=createWater(q,u,defs)
  waterScene.add(sea.mesh)
  const post=createPost(q,u)
  let width=1,height=1,lastVersion=-1,tick=0
  function resize(){
    const {clientWidth:w,clientHeight:h}=renderer.domElement
    const aspect=w/Math.max(1,h)
    const ratio=Math.min(window.devicePixelRatio,[1,1.35,1.75,2.5][q])*[.62,.85,1,1.13][q]
    width=Math.max(1,Math.round(w*ratio));height=Math.max(1,Math.round(h*ratio))
    renderer.setSize(width,height,false)
    u.uSize.value.set(width,height)
    camera.aspect=aspect
    const tan=.354*Math.max(1,Math.min(1.6,1.08/aspect))
    camera.fov=2*Math.atan(tan)/rad
    camera.position.set(-32+2*112*tan*aspect*T.MathUtils.clamp(.226+.1*(1.67-aspect),.19,.31),8.1,0)
    camera.updateProjectionMatrix()
    camera.projectionMatrix.elements[9]=.02
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    reflectionCamera.copy(camera)
    reflectionCamera.position.y=-camera.position.y
    u.uTan.value.set(tan*aspect,tan)
    solid.setSize(width,height)
    image.setSize(width,height)
    const scale=[.31,.5,.77,1][q]
    mirror.setSize(Math.ceil(width*scale),Math.ceil(height*scale))
    tick=0
  }
  resize()
  const lastShadow=new T.Vector3()
  const clip=new T.Plane(new T.Vector3(0,1,0),.08)
  function render(f:Frame){
    const strike=squall.update(f,ui.settings.lightning)
    const w=f.weather,t=f.t
    const gust=.5+.26*Math.sin(.91*t+.37*Math.cos(.29*t))+.24*Math.cos(.73*t)
    const speed=w.wind+(w.gust-w.wind)*gust**3
    u.uWind.value=speed
    u.uTime.value=t;u.uDt.value=f.dt
    u.uWindDir.value.set(-Math.sin(rad*w.direction),Math.cos(rad*w.direction))
    drift.addScaledVector(u.uWindDir.value,f.dt*(.16+speed*.015))
    u.uRain.value=w.rain;u.uCloud.value=w.cloud;u.uDay.value=f.day
    u.uFog.value=Math.min(1,.82*w.fog+w.humidity*.07+280/Math.max(400,w.visibility))
    u.uFlash.value=f.flash;u.uBeacon.value=f.beacon
    u.uBeam.value=f.beam;u.uSun.value=f.sun;u.uMoon.value=f.moon;u.uBolt.value=f.bolt
    u.uAmbient.value=f.ambient;u.uSunlight.value=f.sunColor;u.uMoonlight.value=f.moonColor;u.uHorizon.value=f.horizon
    // Limit implausible short-period, high-wave combinations entered
    // manually. Linear spectra otherwise fold the mesh over itself.
    const swell=Math.min(w.wave*.93,w.swell,.195*w.swellPeriod**2)
    u.uWave.value=w.wave
    u.uSea.value.set(Math.min(.16*w.period**2,Math.sqrt(Math.max(0,w.wave*w.wave-swell*swell))),w.period,
      -Math.sin(rad*w.waveDirection),Math.cos(rad*w.waveDirection))
    u.uSwell.value.set(swell,w.swellPeriod,-Math.sin(rad*w.swellDirection),Math.cos(rad*w.swellDirection))
    if(lastVersion!==ui.reflection.version){
      font.needsUpdate=true
      lastVersion=ui.reflection.version
    }
    u.uClockRect.value.fromArray(ui.reflection.rect)
    const daylight=f.day>.38
    key.color.copy(daylight?f.sunColor:f.moonColor)
    key.position.copy(key.target.position).addScaledVector(daylight?f.sun:f.moon,120)
    ambient.color.copy(f.ambient)
    ambient.groundColor.copy(f.ambient).multiplyScalar(.24)
    fill.color.copy(f.ambient).multiplyScalar(.32)
    lantern.intensity=38*f.beacon
    sweep.intensity=265*f.beacon
    sweep.target.position.copy(sweep.position).addScaledVector(f.beam,100)
    flash.intensity=f.flash*6
    flash.position.copy(f.bolt).setY(600)
    fog.color.copy(f.horizon).multiplyScalar(.76+f.flash)
    fog.density=.00108+.004*u.uFog.value
    island.update(f)
    renderer.autoClear=true
    u.uSky.value=sky.render(renderer,camera,f,width,height)
    spectrum.step(renderer)
    shore.step(f.dt)
    // Only the solar/lunar key has a shadow map. Avoid re-rasterising
    // a static coast while the celestial light moves less than one texel.
    renderer.shadowMap.needsUpdate=lastShadow.distanceToSquared(key.position)>(90/shadowSize)**2
    if(renderer.shadowMap.needsUpdate)lastShadow.copy(key.position)
    renderer.setRenderTarget(solid)
    renderer.render(land,camera)
    u.uShadow.value=key.shadow.map!.texture
    if(tick++%[4,2,1,1][q]===0 || f.flash>.002){
      renderer.clippingPlanes=[clip]
      renderer.setRenderTarget(mirror)
      renderer.render(land,reflectionCamera)
      renderer.clippingPlanes=[]
    }
    post.solid.run(renderer,image)
    renderer.autoClear=false
    renderer.render(waterScene,camera)
    post.render(renderer,width,height)
    renderer.autoClear=true
    return strike
  }
  function dispose(){
    for(const o of [sky,island,squall,sea,spectrum,shore,post,mirror,solid,image,font,key.shadow])o.dispose()
    land.clear();waterScene.clear()
  }
  return {resize,render,dispose}
}
