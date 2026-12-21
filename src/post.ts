import * as T from 'three'
import {common,pass,target,type Bindings} from './gpu'

const depth=/* glsl */`
varying vec2 vUv;
uniform vec2 uSize;
float eyeDepth(float d){return .4*22000./(.4+(1.-d)*21999.6);}
`

// Transfer island depth together with colour. Reconstruct positions for
// short-range horizon occlusion, leaving the sky entirely unoccluded.
const opaque = common+depth+/* glsl */`
uniform sampler2D uSky,uSolid,uSolidDepth;
vec3 at(vec2 st){
  float z=eyeDepth(texture2D(uSolidDepth,st).r);
  vec3 dir=viewRay(st);
  return dir*z/-dir.z;
}
void main(){
  vec3 sky=texture2D(uSky,vUv).rgb;
  float d=texture2D(uSolidDepth,vUv).r;
  vec4 solid=texture2D(uSolid,vUv);
  float ao=0.;
  #if AO_SAMPLES > 0
  if(d<1.){
    vec3 p=at(vUv);
    vec3 normal=normalize(cross(dFdx(p),dFdy(p)));
    float angle=hash12(gl_FragCoord.xy)*6.283;
    for(int i=0;i<AO_SAMPLES;i++){
      angle+=2.39996;
      float radius=(.35+1.8*float(i)/float(AO_SAMPLES))/-p.z;
      vec3 dv=at(vUv+vec2(cos(angle),sin(angle))*radius/(uTan*2.))-p;
      float r=length(dv);
      ao+=max(0.,dot(normal,dv)/max(.02,r)-.09)*(1.-smoothstep(.5,3.8,r));
    }
    ao=clamp(ao*1.55/float(AO_SAMPLES),0.,.46);
    solid.rgb*=mix(.85,1.,cloudLight(p.xz+uEye.xz));
  }
  #endif
  gl_FragDepth=d;
  gl_FragColor=vec4(sky*(1.-solid.a)+solid.rgb*(1.-ao),1.);
}
`

// Sample the medium along the view ray around the closest approach to the
// moving light axis. Stop at the first solid surface, including the ocean.
const volume=common+depth+/* glsl */`
uniform sampler2D uImage, uDepth;
void main(){
  vec3 scene=texture2D(uImage,vUv).rgb;
  vec3 rd=viewRay(vUv);
  float farDepth=eyeDepth(texture2D(uDepth,vUv).r)/-rd.z;
  if(uBeacon>.0001){
    vec3 toLamp=lamp-uEye;
    float axis=dot(rd,uBeam);
    float denom=max(.001,1.-axis*axis);
    float center=(dot(rd,toLamp)-axis*dot(uBeam,toLamp))/denom;
    vec3 delta=rd*center-toLamp;
    float along=dot(delta,uBeam);
    float radius=max(1.4,.093*along);
    float width=min(340.,radius*1.65/sqrt(denom));
    float start=max(.1,center-width), end=min(min(670.,farDepth),center+width);
    float illum=0.;
    if(end>start&&along>-12.){
      float stepLen=(end-start)/float(BEAM_SAMPLES);
      for(int i=0;i<BEAM_SAMPLES;i++){
        vec3 p=rd*(start+stepLen*(float(i)+.5))-toLamp;
        float s=dot(p,uBeam);
        vec3 across=p-uBeam*s;
        float radial=length(across)/(.75+max(s,0.)*.081);
        float profile=exp(-radial*radial*2.7)*smoothstep(1.2,3.6,s);
        float vapour=.74+.39*noise2(p.xz*.072+uDrift*2.+p.y*.16);
        illum+=profile*vapour*exp(-length(p)*(.005+.004*uFog))/(1.+.045*max(0.,s))*stepLen;
      }
    }
    float haze=.065+.15*uFog+.002*uRain;
    float forward=pow(max(0.,-axis),5.);
    vec2 gap=(vUv-projectRay(toLamp))*uTan*2.;
    float d=dot(gap,gap);
    float flare=(.12+.88*pow(max(0.,dot(uBeam,-normalize(toLamp))),180.));
    float glow=(.000068/(d+.000021)+.14*exp(-d*324.))*flare;
    scene+=amber*uBeacon*(illum*haze*(.75+forward*1.8)+glow);
  }
  gl_FragColor=vec4(max(scene,vec3(0.)),1.);
}
`

const finish=common+depth+/* glsl */`
uniform sampler2D uHDR;
vec3 sampleHDR(vec2 uv){return textureLod(uHDR,uv,0.).rgb;}
float luma(vec3 c){return dot(c,vec3(.25,.59,.16));}
void main(){
  vec2 inv=1./uSize;
  vec3 mid=sampleHDR(vUv);
  vec3 nw=sampleHDR(vUv+vec2(-.65,.65)*inv);
  vec3 ne=sampleHDR(vUv+vec2(.65,.65)*inv);
  vec3 sw=sampleHDR(vUv-vec2(.65,.65)*inv);
  vec3 se=sampleHDR(vUv+vec2(.65,-.65)*inv);
  vec2 dir=vec2(-luma(nw+ne-sw-se),luma(nw+sw-ne-se));
  float contrast=length(dir)/(.06+luma(mid));
  dir=clamp(dir/(min(abs(dir.x),abs(dir.y))+.025),vec2(-3.),vec2(3.))*inv;
  vec3 a=(sampleHDR(vUv-dir*.24)+sampleHDR(vUv+dir*.24))*.5;
  vec3 color=mix(mid,a,smoothstep(.16,.78,contrast)*.58);
  #if QUALITY > 0
  vec3 glow=vec3(0.);
  for(int i=2;i<6;i++){
    vec2 shift=inv*exp2(float(i)-1.);
    vec3 layer=textureLod(uHDR,vUv+shift,float(i)).rgb+textureLod(uHDR,vUv-shift,float(i)).rgb;
    layer+=textureLod(uHDR,vUv+shift*vec2(1.,-1.),float(i)).rgb+textureLod(uHDR,vUv-shift*vec2(1.,-1.),float(i)).rgb;
    glow+=max(vec3(0.),.25*layer-(.065+.85*uDay));
  }
  color+=glow*.035;
  #endif
  color*=1.-.18*dot(vUv-.5,vUv-.5);
  gl_FragColor=vec4(color,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb+=(hash12(gl_FragCoord.xy)-.5)/255.;
}
`

export function createPost(q:number,u:Bindings){
  const hdr=target(1,1,{generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter})
  const solid=pass(opaque,u,{AO_SAMPLES:[0,6,12,22][q]},true)
  const volumetric=pass(volume,u,{BEAM_SAMPLES:[5,10,18,32][q]})
  const grade=pass(finish,{...u,uHDR:{value:hdr.texture}},{QUALITY:q})
  return {solid, render(renderer:T.WebGLRenderer,width:number,height:number){
    hdr.setSize(width,height)
    volumetric.run(renderer,hdr)
    grade.run(renderer,null)
  },dispose(){for(const o of [hdr,solid,grade,volumetric])o.dispose()}}
}
