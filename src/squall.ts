import * as T from 'three'
import { type Bindings, common } from './gpu'
import { bands } from './ocean/spectrum'
import { coast } from './ocean/shore'
import type { Frame, Settings } from './types'

const particle=common+bands+coast+/* glsl */`
attribute vec4 seed;
attribute vec2 emitter;
varying float vAlpha;
varying vec3 vTint;
varying vec2 vLocal;
uniform float uSnow;
uniform vec2 uSize;
void main(){
  vec2 r=seed.xy;
  float life=fract(seed.z+uTime*(.58+.34*seed.w));
  float scale=0.;
  vec3 point=vec3(0.);
  vec2 axis=vec2(0,1);
  vec2 size=vec2(0.);
  float light=0.;
  #if SPRAY == 1
    // Impact intensity comes from the local residual wave and its velocity.
    vec2 loc=shoreUV(emitter);
    vec4 state=textureLod(uFlow,loc,0.);
    float level=state.r+state.b;
    float impact=clamp((level*.57+state.g*.23+.23)*state.a,0.,1.25);
    float strength=impact*(.73+.37*uWave);
    if(strength<.04){gl_Position=vec4(2.,2.,2.,1.);return;}
    float angle=r.x*6.283;
    float speed=(.75+3.25*r.y)*(.43+strength*.7);
    float time=life*(.52+.25*strength);
    vec2 offset=(vec2(cos(angle),sin(angle))*speed+uWindDir*uWind*.101*time)*time;
    float height=level-.12+time*((2.5+4.25*seed.w)*sqrt(strength)-4.905*time);
    point=vec3(emitter.x+offset.x,height,emitter.y+offset.y);
    float mist=smoothstep(.48,.98,seed.z);
    size=vec2(.013+.037*r.y+mist*(.20+.36*life))*(1.+strength*.18);
    scale=(1.-smoothstep(.38,1.,life))*smoothstep(.0,.2,impact)*(.59-.46*mist);
    light=.26;
  #else
    float snow=step(seed.w,uSnow/max(.001,uSnow+.42*uRain));
    float dist=mix(2.6,149.,r.y*r.y);
    float speed=mix(9.+6.*seed.w,1.35+seed.w,snow);
    float age=fract(uTime*speed/65.+seed.z);
    vec2 drift=uWindDir*uWind*mix(.39,.14,snow);
    vec2 landing=vec2(uEye.x+(r.x-.5)*2.66*uTan.x*dist,uEye.z-dist);
    landing.x+=sin(uTime+seed.w*150.)*snow*.35;
    vec2 uv=shoreUV(landing);
    float roof=mix(-8.,bed(uv),edgeFade(uv));
    float floorY=max(incident(landing)+textureLod(uFlow,uv,0.).r*edgeFade(uv),roof);
    float until=(.963-age)*65./speed;
    vec2 p=landing-drift*until;
    float y=until*speed+floorY;
    axis=normalize(vec2(drift.x,-speed));
    float streak=mix(.075+.20*seed.w,.013,snow);
    float width=max(.0033+.006*seed.w,dist*uTan.y/uSize.y*2.25);
    size=vec2(width*(1.+snow),streak);
    scale=(.047+.173*seed.w)*min(1.,29./dist)*smoothstep(1.7,6.,dist);
    if(age>.963){
      float a=(age-.963)/.037;
      p=landing+vec2(sin(seed.y*72.),cos(seed.y*72.))*.063*a;
      y=floorY+.013+.48*(a-a*a);
      size=vec2(width*1.7,.018);
      axis=vec2(0,1);
      scale=(1.-a)*.62;
    }
    point=vec3(p.x,y,p.y);
    light=.21+.36*snow;
  #endif
  vec4 view=viewMatrix*vec4(point,1.);
  vLocal=position.xy;
  vec2 corner=position.xy*size;
  view.xy+=mat2(axis.y,-axis.x,axis.x,axis.y)*corner;
  gl_Position=projectionMatrix*view;
  vAlpha=scale;
  vTint=(uAmbient+uSunlight*.62+uMoonlight)*light+uFlash*electric*.81+vec3(.016,.025,.044);
}
`

function flakes(count:number, spray:boolean,shore:number[],u:Bindings,defs:Record<string,number>){
  const geom=new T.InstancedBufferGeometry()
  geom.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0, 1,-1,0, 1,1,0, -1,1,0],3))
  geom.setIndex([0,1,2,2,3,0])
  const seed=new Float32Array(count*4)
  const emit=new Float32Array(count*2)
  for(let i=0;i<count;i++){
    for(let j=0;j<4;j++)seed[4*i+j]=Math.random()
    const origin=2*Math.floor(Math.random()*shore.length/2)
    emit[i*2]=shore[origin]
    emit[i*2+1]=shore[origin+1]
  }
  geom.setAttribute('seed',new T.InstancedBufferAttribute(seed,4))
  geom.setAttribute('emitter',new T.InstancedBufferAttribute(emit,2))
  geom.instanceCount=count
  const mat=new T.ShaderMaterial({
    uniforms:u,defines:{...defs,SPRAY:+spray},vertexShader:particle,transparent:true,depthWrite:false,
    fragmentShader:`
      varying float vAlpha;
      varying vec3 vTint;
      varying vec2 vLocal;
      void main(){
        float mask=max(0.,1.-dot(vLocal,vLocal));
        gl_FragColor=vec4(vTint,vAlpha*mask*mask);
      }
    `
  })
  const mesh=new T.Mesh(geom,mat)
  mesh.frustumCulled=false
  mesh.renderOrder=spray?1:2
  return {mesh,scale(factor:number){geom.instanceCount=Math.floor(count*Math.min(1,factor));mesh.visible=geom.instanceCount>0},
    dispose(){geom.dispose();mat.dispose()}}
}

// World-space lightning ribbons, with decreasing current downstream from
// each fork. Store progress separately so the leader can grow before return.
function discharge(){
  const data=new T.BufferGeometry()
  const mat=new T.ShaderMaterial({
    uniforms:{power:{value:0},progress:{value:0}},
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,
    vertexShader:`
      attribute vec3 channel;
      varying vec3 v;
      void main(){v=channel;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}
    `,
    fragmentShader:`
      varying vec3 v;
      uniform float progress,power;
      void main(){
        float f=abs(v.x);
        float glow=exp(-f*f*14.)*.46+exp(-f*f*820.)*7.;
        gl_FragColor=vec4(vec3(.69,.77,1.)*glow*power*v.y*(1.-smoothstep(progress,progress+.04,v.z)),1.);
      }
    `
  })
  const mesh=new T.Mesh(data,mat)
  mesh.frustumCulled=false
  mesh.visible=false
  // Allocate once. A draw range discards unused slots on smaller strikes.
  const positions=new T.BufferAttribute(new Float32Array(8000*18),3).setUsage(T.DynamicDrawUsage)
  const channel=new T.BufferAttribute(new Float32Array(8000*18),3).setUsage(T.DynamicDrawUsage)
  data.setAttribute('position',positions)
  data.setAttribute('channel',channel)
  const rand=()=>Math.random()-.5
  let cursor=0
  function split(a:T.Vector3,b:T.Vector3,weight:number,from:number,to:number,depth:number,forks:number){
    if(cursor>=positions.count-6)return
    if(depth>0){
      const m=a.clone().lerp(b,.5)
      const s=a.distanceTo(b)*.51
      m.add(new T.Vector3(rand()*s,rand()*s*.58,rand()*s))
      const half=(from+to)*.5
      split(a,m,weight,from,half,depth-1,forks)
      split(m,b,weight,half,to,depth-1,forks)
      if(depth>=3&&depth<=6&&forks>0&&Math.random()<.34){
        const end=m.clone().lerp(b,.86).add(new T.Vector3(rand()*s*2.4,-s*.45,rand()*s))
        split(m,end,weight*.38,half,to,depth-1,forks-1)
      }
      return
    }
    const axis=new T.Vector3(a.y-b.y,b.x-a.x,0).normalize().multiplyScalar((.45+.55*weight)*(-a.z)*.007)
    for(const [p,k] of [[a,-1],[b,-1],[b,1],[a,-1],[b,1],[a,1]] as const){
      positions.setXYZ(cursor,p.x+axis.x*k,p.y+axis.y*k,p.z)
      channel.setXYZ(cursor++,k,weight,p===a?from:to)
    }
  }
  let age=20,wait=0,energy=1,returns=1,first=true
  function update(f:Frame,mode:Settings['lightning'],tan:T.Vector2){
    const rate=f.weather.thunder
    age+=f.dt
    wait-=rate*f.dt/60
    if(mode==='off'||rate<.001){mesh.visible=false;age=20;f.flash=0;wait=.24;return false}
    let started=false
    if(wait<=0){
      started=true
      wait=.49+Math.random()*1.01
      age=0
      const z=1300+Math.random()*2650
      const kind=first?0:Math.random()
      const x=(first?-.166:rand()*1.67)*tan.x*z
      f.bolt.set(x,kind<.5?0:(.5+rand()*.41)*z*tan.y,-z)
      const origin=new T.Vector3(x+rand()*z*tan.x*.48,z*tan.y*(kind>.78?.69:1.17),-z*(1+rand()*.38))
      if(kind>=.5)origin.x+=z*tan.x*(x>0?-.76:.76)
      cursor=0
      split(origin,f.bolt,1,0,1,8,2)
      positions.needsUpdate=channel.needsUpdate=true
      data.setDrawRange(0,cursor)
      energy=(mode==='reduced'?.19:1)*(.53+Math.random()*.47)*(kind>.78?.57:1)
      returns=1+Math.floor(Math.random()*3)
      first=false
    }
    const t=age-.063
    let pulse=t<0?.082:Math.exp(-t*15)
    for(let i=1;i<=returns;i++){
      const d=t-i*.137
      if(d>=0)pulse+=.66*Math.exp(-d*26)
    }
    f.flash=age>.95?0:pulse*energy
    mat.uniforms.progress.value=Math.min(1,age/.063)
    mat.uniforms.power.value=f.flash*3.25
    mesh.visible=f.flash>.004
    return started
  }
  return {mesh,update,dispose(){data.dispose();mat.dispose()}}
}

export function createSquall(q:number,scene:T.Scene,shore:number[],u:Bindings,defs:Record<string,number>){
  const uniforms={...u,uSnow:{value:0}}
  const rain=flakes([12000,39000,80000,170000][q],false,shore,uniforms,defs)
  const spray=flakes([3200,8500,18700,38000][q],true,shore,uniforms,defs)
  const bolt=discharge()
  scene.add(bolt.mesh,spray.mesh,rain.mesh)
  return {
    update(f:Frame,mode:Settings['lightning']){
      const w=f.weather
      uniforms.uSnow.value=w.snow
      rain.scale(Math.pow(Math.min(1,(w.rain+w.snow*3)/24),.61))
      spray.scale(Math.min(1,.29+.17*w.wave))
      return bolt.update(f,mode,u.uTan.value)
    },
    dispose(){rain.dispose();spray.dispose();bolt.dispose()}
  }
}
