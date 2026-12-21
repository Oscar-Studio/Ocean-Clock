import * as T from 'three'
import {type Bindings,pass,target} from '../gpu'

// Bands share one transform atlas. The signed wavenumber at index zero
// is zero (no post-transform checkerboard permutation).
export const bands = /* glsl */`
const float TAU=6.28318530718;
const vec4 lengths=vec4(356.,58.,7.4,1.31);
const vec4 cuts=vec4(12.,1.7,.24,.012);
const int N=FFT_SIZE;
const float sizeN=float(FFT_SIZE);
const float layers=float(BANDS);
const float padN=sizeN+8.;
vec2 tile(vec2 coord,int b){
  vec2 tc=(fract(coord/lengths[b])*sizeN+4.5)/padN;
  return vec2(tc.x,(tc.y+float(b))/layers);
}
`

const evolve = bands + /* glsl */`
uniform sampler2D uGauss;
uniform vec4 uSea, uSwell; // height, peak period, propagation x,z
uniform float uWind,uWave;
uniform vec2 uWaveTime; // whole 256-second intervals, remaining seconds
uniform vec2 uWindDir;

// JONSWAP in angular frequency with directional spreading. Convert
// variance density from dω dθ to dkx dkz via (dω/dk)/k.
float density(vec4 sea,vec2 dir,float omega,float gamma){
  float peak=TAU/max(1.8,sea.y);
  float r=peak/omega, a=(omega/peak-1.)/(omega<peak?.07:.09);
  float p=.3125*sea.x*sea.x*pow(r,4.)/omega * exp(-1.25*pow(r,4.))
          * (1.-.287*log(gamma))*pow(gamma,exp(-.5*a*a));
  float s=mix(2.1, gamma>4.?22.:9.,smoothstep(.25,1.,r));
  float spread=pow(max(0.,.5+.5*dot(dir,sea.zw)),s)*sqrt((s+.25)/3.141593)*.5;
  return p*spread;
}
vec2 rotateC(vec2 a,vec2 b){return vec2(a.x*b.x-a.y*b.y,a.x*b.y+a.y*b.x);}
void main(){
  ivec2 ij=ivec2(gl_FragCoord.xy);
  int band=ij.y/N;
  ivec2 q=ij%N;
  ivec2 m=(N-q)%N;
  if(all(equal(q,ivec2(0)))||any(equal(q,ivec2(N/2)))){gl_FragColor=vec4(0.);return;}
  float dk=TAU/lengths[band];
  vec2 k=vec2((q+N/2)%N-N/2)*dk;
  float mag=length(k);
  float wavelength=TAU/mag;
  if(wavelength<cuts[band] || (band>0 && wavelength>=cuts[band-1])){gl_FragColor=vec4(0.);return;}
  vec2 dir=k/mag;
  float w=sqrt(9.81*mag+.000074*mag*mag*mag);
  float jac=.5*w*dk*dk/(mag*mag);
  float small=smoothstep(1.1,4.,mag);
  float shortPower=.0056*smoothstep(0.,10.,uWind)*pow(9.81,2.)/pow(w,5.)*exp(-mag*.011);
  // A wind-only energy floor overwhelms shallow slopes in small seas.
  // Limit its short-wave end smoothly, leaving the dominant peak intact.
  float calm=1.-smoothstep(.10,.85,uWave);
  float excess=max(0.,mag-max(.82,TAU*TAU/(9.81*uSea.y*uSea.y)));
  float gain=mix(1.,1./(1.+.58*excess),calm);
  // Discard whole cycles before multiplying by the epoch count. A single
  // float elapsed time eventually cannot distinguish consecutive frames.
  float cycles=fract(w*(256./TAU));
  float phase=-w*uWaveTime.y-TAU*fract(cycles*uWaveTime.x);
  vec2 rotor=vec2(cos(phase),sin(phase));
  vec2 h=vec2(0.);
  for(int i=0;i<2;i++){
    float signK=i==0?1.:-1.;
    vec2 heading=dir*signK;
    float e=density(uSea,heading,w,3.3)+density(uSwell,heading,w,5.);
    float windTail=shortPower*(.16+.16*dot(heading,uWindDir));
    e=mix(e*(1.+.68*smoothstep(.08,.32,mag)),clamp(e*.56,windTail,windTail*3.2+.00000000001),small);
    vec2 g=texelFetch(uGauss,(i==0?q:m)+ivec2(0,N*band),0).xy;
    vec2 z=rotateC(g,rotor);
    h+=.5*sqrt(max(0.,e*jac))*z*vec2(1.,signK);
  }
  h*=gain;
  // Two real fields packed into one complex transform: H+i*Dx, Dz+i*curvature.
  float chop=mix(1.56,1.06,small);
  gl_FragColor=vec4(h*(1.-chop*dir.x),vec2(-h.y,h.x)*(chop*dir.y+mag));
}
`

// Radix-2 Stockham autosort, positive phase, unnormalised Fourier series.
const butterfly=bands+/* glsl */`
uniform sampler2D uSource;
uniform int uStage;
uniform bool uVertical;
void main(){
  ivec2 ij=ivec2(gl_FragCoord.xy);
  int b=ij.y/N;
  int j=uVertical?ij.y%N:ij.x;
  int n=(j/uStage)*(uStage/2)+j%(uStage/2);
  ivec2 a=uVertical?ivec2(ij.x,n+b*N):ivec2(n,ij.y);
  vec4 x=texelFetch(uSource,a,0);
  vec4 y=texelFetch(uSource,a+(uVertical?ivec2(0,N/2):ivec2(N/2,0)),0);
  float t=TAU*float(j%uStage)/float(uStage);
  gl_FragColor=x+cos(t)*y+sin(t)*vec4(-y.y,y.x,-y.w,y.z);
}
`

const assemble=bands+/* glsl */`
layout(location=1) out highp vec4 grad;
uniform sampler2D uSource, uHistory;
uniform float uDt,uWind,uReset;
uniform vec2 uWindDir;
vec4 sampleD(ivec2 p,int b){
  return texelFetch(uSource,(p+N)%N+ivec2(0,b*N),0);
}
void main(){
  ivec2 ij=ivec2(gl_FragCoord.xy);
  int b=ij.y/(N+8);
  ivec2 q=ivec2(ij.x,ij.y%(N+8))-4;
  vec4 d=sampleD(q,b);
  vec4 ddx=(sampleD(q+ivec2(1,0),b)-sampleD(q-ivec2(1,0),b))*(.5*sizeN/lengths[b]);
  vec4 ddz=(sampleD(q+ivec2(0,1),b)-sampleD(q-ivec2(0,1),b))*(.5*sizeN/lengths[b]);
  float det=(1.+ddx.y)*(1.+ddz.z)-ddx.z*ddz.y;
  vec3 norm=cross(ddz.yxz+vec3(0.,0.,1.),ddx.yxz+vec3(1.,0.,0.));
  vec2 slope=clamp(-norm.xz/max(.28,norm.y),vec2(-1.5),vec2(1.5));
  float limit=mix(.58,.8,smoothstep(3.,24.,uWind));
  float source=smoothstep(1.-limit,1.19-limit,1.-det)*step(0.,d.w);
  vec2 world=vec2(q)*lengths[b]/sizeN;
  float prev=textureLod(uHistory,tile(world-uDt*uWindDir*(uWind*.05+sqrt(lengths[b])*.24),b),0.).a;
  float foam=max(source,prev*(1.-uReset)*exp(-uDt*1.35));
  grad=vec4(slope,det,foam);
  gl_FragColor=d.yxzw;
}
`

export function createSpectrum(q:number, bindings:Bindings) {
  const n=[64,128,256,512][q], count=[3,3,3,4][q]
  const defines={FFT_SIZE:n,BANDS:count}
  const texels = new Float32Array(n*n*count*2)
  let state=574673
  const rand=()=> (state=Math.imul(state,16807)>>>0)/4294967296
  for(let i=0;i<texels.length;i+=2){
    const r=Math.sqrt(-2*Math.log(Math.max(.000001,rand()))), phi=rand()*2*Math.PI
    texels[i]=r*Math.cos(phi)
    texels[i+1]=r*Math.sin(phi)
  }
  const gauss=new T.DataTexture(texels,n,n*count,T.RGFormat,T.FloatType)
  gauss.needsUpdate=true
  const fft=[0,1].map(()=>target(n,n*count,{minFilter:T.NearestFilter,magFilter:T.NearestFilter}))
  const maps=[0,1].map(()=>target(n+8,(n+8)*count,{count:2,minFilter:T.LinearMipmapLinearFilter,generateMipmaps:true}))
  const u={...bindings,uWaveTime:{value:new T.Vector2()},uGauss:{value:gauss},uStage:{value:2},uVertical:{value:false},uReset:{value:1},
    uSource:{value:fft[0].texture},uHistory:{value:maps[1].textures[1]}}
  const process=[evolve,butterfly,assemble].map(glsl=>pass(glsl,u,defines))
  let index=0
  return { defines,
    step(renderer:T.WebGLRenderer){
      const time=bindings.uTime.value
      u.uWaveTime.value.set(Math.floor(time/256),time%256)
      process[0].run(renderer,fft[0])
      let ping=0
      for(const vertical of [false,true]){
        u.uVertical.value=vertical
        for(let m=2;m<=n;m*=2){
          u.uStage.value=m
          u.uSource.value=fft[ping].texture
          ping=1-ping
          process[1].run(renderer,fft[ping])
        }
      }
      u.uSource.value=fft[ping].texture
      u.uHistory.value=maps[1-index].textures[1]
      process[2].run(renderer,maps[index])
      u.uReset.value=0
      bindings.uDisplacement.value=maps[index].textures[0]
      bindings.uSlope.value=maps[index].textures[1]
      index=1-index
    },
    dispose(){gauss.dispose();for(const obj of [...fft,...maps,...process])obj.dispose()}
  }
}
