import * as T from 'three'
import { type Bindings, common, pass, target } from '../gpu'
import { bands } from './spectrum'

export const coast=/* glsl */`
uniform sampler2D uGround,uFlow,uDisplacement,uSlope;
uniform float uRemainder;
// Predict only the fractional step for display. Never feed the prediction
// back into the solver, even when the display runs faster than the solver.
float residual(vec2 uv){
  vec2 state=textureLod(uFlow,uv,0.).rg;
  return state.x+state.y*uRemainder;
}
vec2 shoreUV(vec2 p){return (p+vec2(30.,87.))*vec2(1.,-1.)/144.+.5;}
float bed(vec2 uv){return textureLod(uGround,uv,0.).r*50.-8.;}
float edgeFade(vec2 uv){return 1.-smoothstep(.46,.495,max(abs(uv.x-.5),abs(uv.y-.5)));}
float incident(vec2 p){
  float h=textureLod(uDisplacement,tile(p,0),0.).y;
  h+=textureLod(uDisplacement,tile(p,1),0.).y;
  return h;
}
`

// Residual shallow-water wave equation around the incoming spectral solution.
// At a solid edge, impose a vanishing normal derivative on the *sum* of the
// incoming wave and the residual. Return flow is lost in the outer sponge.
const ripple = common + bands + coast + /* glsl */`
varying vec2 vUv;
uniform float uStep,uInit,uSampleInterval;
vec3 adjacent(vec2 uv,vec4 center,float surface){
  vec4 n=textureLod(uFlow,uv,0.);
  float block=smoothstep(surface-.3,surface+.28,bed(uv));
  return vec3(mix(n.r-center.r,clamp(center.b-n.b,-.6,.6),block),
              block,(n.g-center.g)*(1.-block));
}
void main(){
  vec2 uv=vUv;
  vec2 p=(uv-.5)*144.*vec2(1.,-1.)-vec2(30.,87.);
  vec2 d=vec2(1./float(SHORE),0.);
  float dx=144.*d.x;
  vec4 old=textureLod(uFlow,uv,0.);
  float incoming=incident(p);
  float level=incoming+old.x;
  float depth=level-bed(uv);
  float near=texture2D(uGround,uv).g*24.;
  vec3 edges=adjacent(uv+d,old,level)+adjacent(uv-d,old,level)
           + adjacent(uv+d.yx,old,level)+adjacent(uv-d.yx,old,level);
  float c2=9.81*clamp(.55*near+.45,.4,2.75);
  float rise=uInit>.5?0.:clamp((incoming-old.z)/uSampleInterval,-3.,3.);
  // Small velocity diffusion damps alternating grid-scale modes while
  // retaining long reflected waves. The stencil has zero flux through land.
  float acceleration=c2*edges.x/(dx*dx)+1.5*edges.z;
  float v=(old.y+uStep*acceleration)*exp(-uStep*(.54+.11*edges.y));
  float obstacle=1.-smoothstep(-.36,.01,depth);
  float atten=(1.-obstacle)*edgeFade(uv)*(1.-uInit);
  v=clamp(v,-5.,5.)*atten;
  float h=clamp(old.x+uStep*v,-1.45,1.45)*atten;
  vec2 grad=vec2(texture2D(uGround,uv+d).g-texture2D(uGround,uv-d).g,
    texture2D(uGround,uv+d.yx).g-texture2D(uGround,uv-d.yx).g)*12./dx;
  vec2 velocity=grad*(.45+abs(v)*.65+max(0.,-rise))+uWindDir*vec2(1.,-1.)*uWind*.048;
  vec2 back=uv-uStep*velocity/144.;
  vec2 blur=d*.65;
  float life=.8*texture2D(uFlow,back).a+.05*(texture2D(uFlow,back+blur).a+
    texture2D(uFlow,back-blur).a+texture2D(uFlow,back+blur.yx).a+texture2D(uFlow,back-blur.yx).a);
  float runup=exp(-near/(.78+uWave*.4));
  float agitation=clamp(.34+uWave*.12+.56*max(0.,rise+v)+.32*abs(h)+incoming*.27,0.,1.2);
  float foam=max(life*exp(-uStep*.41),min(1.,runup*agitation+min(1.,edges.y)*agitation*.44));
  gl_FragColor=vec4(h,v,incoming,foam*edgeFade(uv));
}
`

// Capture the actual island and skerries from above, then build a Euclidean
// chamfer distance field in metres. The readback happens once per LOD.
function chart(renderer:T.WebGLRenderer, group:T.Group, n:number){
  const camera=new T.OrthographicCamera(-72,72,72,-72,.5,120)
  camera.position.set(-30,64,-87)
  camera.up.set(0,0,-1)
  camera.lookAt(-30,0,-87)
  const rt=target(n,n,{type:T.UnsignedByteType,depthBuffer:true})
  const mat=new T.ShaderMaterial({
    vertexShader:`varying float h;
    void main(){
      vec4 v=vec4(position,1.);
      #ifdef USE_INSTANCING
        v=instanceMatrix*v;
      #endif
      h=(modelMatrix*v).y;
      gl_Position=projectionMatrix*modelViewMatrix*v;
    }`,
    fragmentShader:`varying float h;void main(){gl_FragColor=vec4((h+8.)/50.,0.,0.,1.);}`,
    side:T.DoubleSide
  })
  const data=new Uint8Array(n*n*4),dist=new Float32Array(n*n)
  const parent=group.parent,only=new T.Scene(),skip:T.Object3D[]=[]
  group.traverse(o=>{if(o.visible&&o.userData.skipHeight){skip.push(o);o.visible=false}})
  only.add(group)
  only.overrideMaterial=mat
  renderer.setRenderTarget(rt)
  renderer.setClearColor(0,0)
  renderer.clear()
  renderer.render(only,camera)
  renderer.readRenderTargetPixels(rt,0,0,n,n,data)
  renderer.setRenderTarget(null)
  rt.dispose()
  mat.dispose()
  skip.forEach(o=>o.visible=true)
  only.remove(group)
  parent?.add(group)
  for(let i=0;i<n*n;i++)dist[i]=data[4*i]>40?0:n
  for(const s of [1,-1]){
    for(let i=s===1?n+1:n*(n-1)-2;i>=n+1&&i<n*(n-1)-1;i+=s){
      dist[i]=Math.min(dist[i],dist[i-s]+1,dist[i-n*s]+1,dist[i-(n-1)*s]+Math.SQRT2,dist[i-(n+1)*s]+Math.SQRT2)
    }
  }
  const shorePoints:number[]=[]
  for(let i=0;i<n*n;i++){
    data[4*i+1]=Math.min(255,Math.round(dist[i]*144/n*255/24))
    if(dist[i]===1)shorePoints.push(((i%n+.5)/n-.5)*144-30,(.5-(Math.floor(i/n)+.5)/n)*144-87)
  }
  const map=new T.DataTexture(data,n,n)
  map.magFilter=map.minFilter=T.LinearFilter
  map.needsUpdate=true
  return {map, shorePoints}
}

export function createShore(renderer:T.WebGLRenderer,group:T.Group,quality:number,u:Bindings,defines:Record<string,number>){
  const n=[128,256,448,768][quality]
  const {map,shorePoints}=chart(renderer,group,Math.max(512,n*2))
  const buffers=[target(n,n),target(n,n)]
  u.uGround={value:map}
  u.uFlow={value:buffers[1].texture}
  // Variable symplectic Euler steps can pump energy into the fastest
  // modes even when every individual step respects the CFL limit.
  // c <= 5.20 m/s, so c*step/dx stays below .31 on every grid.
  const step=1/[60,60,60,90][quality]
  u.uRemainder={value:0}
  const sim={...u,uStep:{value:step},uSampleInterval:{value:step},uInit:{value:1}}
  const wave=pass(ripple,sim,{...defines,SHORE:n})
  let next=0, pending=0, elapsed=0
  return {shorePoints,
    step(dt:number){
      pending+=dt
      elapsed+=dt
      const steps=Math.floor(pending/step)
      pending-=steps*step
      u.uRemainder.value=pending
      if(!steps)return
      sim.uSampleInterval.value=elapsed
      elapsed=0
      for(let i=0;i<steps;i++){
        wave.run(renderer,buffers[next])
        sim.uInit.value=0
        u.uFlow.value=buffers[next].texture
        next=1-next
      }
    },
    dispose(){map.dispose();wave.dispose();buffers.forEach(o=>o.dispose())}
  }
}
