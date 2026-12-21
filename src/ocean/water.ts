import * as T from 'three'
import { type Bindings, common } from '../gpu'
import { bands } from './spectrum'
import { coast } from './shore'

const header=common+bands+coast+/* glsl */`
varying vec3 vWorld;
varying vec2 vPlane;
varying float vCrest;
`

const displace = header + /* glsl */`
void main(){
  // A logarithmic view-aligned grid concentrates vertices under the camera.
  // Overdraw near and side edges: in portrait a steep crest can enter
  // the bottom of the frustum long before the still-water intersection.
  float z=3.5*exp(8.44*uv.y);
  vec2 p=uEye.xz+vec2((uv.x-.5)*(2.25*uTan.x*z+10.),-z);
  vec3 move=vec3(0.);
  // The projected mesh is coarser along the viewing direction. Remove
  // waves it cannot tessellate here, retaining their optical slopes below.
  float spacing=z*8.44/float(GRID_ROWS);
  for(int b=0;b<BANDS;b++){
    float fade=1.-smoothstep(lengths[b]*2.5,lengths[b]*10.,z);
    float lod=clamp(log2(spacing*sizeN/lengths[b]),0.,2.);
    fade*=1.-smoothstep(.055,.18,spacing/lengths[b]);
    move+=textureLod(uDisplacement,tile(p,b),lod).xyz*fade;
  }
  vec2 ground=shoreUV(p);
  float f=edgeFade(ground);
  float proximity=(1.-smoothstep(0.,8.,textureLod(uGround,ground,0.).g*24.))*f;
  move.xz*=smoothstep(4.,13.,z)*(1.-proximity*.84);
  move.y*=smoothstep(3.5,10.,z);
  move.y*=1.+proximity*.26;
  move.y+=residual(ground)*f;
  vPlane=p;
  vWorld=vec3(p.x,0.,p.y)+move;
  vCrest=move.y;
  gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);
}
`

const water = header + /* glsl */`
#include <packing>
uniform sampler2D uSky,uMirror,uSolid,uSolidDepth,uFont,uShadow,uBubbles;
uniform mat4 uLightView;
uniform vec4 uClockRect;
uniform vec2 uSize;
uniform float uShadowSize;

float lightVis(vec3 p){
  vec3 c=(uLightView*vec4(p,1.)).xyz;
  if(any(greaterThan(abs(c-.5),vec3(.5))))return 1.;
  float value=0.;
  vec2 texel=vec2(.7/uShadowSize);
  for(int i=0;i<4;i++){
    vec2 v=c.xy+texel*vec2(float(i%2)*2.-1.,float(i/2)*2.-1.);
    value+=step(c.z-.001,unpackRGBAToDepth(texture2D(uShadow,v)))*.25;
  }
  return value;
}

// GGX distribution, with a lower bound on the lobe width for unresolved waves.
float glint(vec3 n, vec3 v, vec3 l, float rough){
  vec3 h=normalize(v+l);
  float nh=max(dot(n,h),0.);
  float a2=rough*rough;
  float d=1.+nh*nh*(a2-1.);
  float nv=max(.03,dot(n,v));
  float lh=clamp(dot(v,h),0.,1.);
  float fr=.022+.978*pow(1.-lh,5.);
  float mask=nv/(nv*(1.-rough)+rough);
  return fr*mask*a2/(12.56637*d*d*nv)*smoothstep(-.056,.055,dot(n,l));
}

vec2 drops(vec2 p){
  vec2 id=floor(p), f=fract(p);
  float r=hash12(id);
  vec2 d=f-(.22+.56*vec2(r,hash12(id+2.)));
  float life=fract(uTime*2.3+r*13.);
  float t=length(d)-life*.43;
  return d*cos(71.*t)*exp(-37.*abs(t))*(1.-life);
}

void main(){
  vec2 uv=gl_FragCoord.xy/uSize;
  vec3 eyeVec=uEye-vWorld;
  float dist=length(eyeVec);
  vec3 V=eyeVec/dist;
  float pixel=max(length(dFdx(vPlane)),length(dFdy(vPlane))*.65);
  float calm=1.-smoothstep(.1,.85,uWave);
  vec2 gradient=vec2(0.);
  float compression=0.,foamSeed=0.;
  for(int b=0;b<BANDS;b++){
    float lod=clamp(log2(max(.01,pixel*sizeN/lengths[b]))-.3,0.,2.25);
    float fade=1.-smoothstep(.045,.18,pixel/lengths[b]);
    vec4 slope=textureLod(uSlope,tile(vPlane,b),lod);
    // Wind ripples are attenuated on the leeward backs of larger swells.
    float shelter=mix(.90,1.19,smoothstep(-.18,.24,dot(gradient,uWindDir)));
    gradient+=slope.xy*fade*(b==0?1.21+.75*calm:shelter);
    compression+=(1.-slope.z)*fade;
    if(b<2)foamSeed+=slope.w*fade;
  }
  vec2 guv=shoreUV(vWorld.xz);
  vec4 flow=texture2D(uFlow,guv);
  float valid=edgeFade(guv);
  float shore=mix(24.,texture2D(uGround,guv).g*24.,valid);
  vec2 cell=vec2(1./float(SHORE),0.);
  vec2 local=vec2(residual(guv+cell)-residual(guv-cell),
                  residual(guv-cell.yx)-residual(guv+cell.yx));
  gradient+=local*(.5*float(SHORE)/144.)*valid;
  float rain=smoothstep(0.,18.,uRain);
  if(rain>0. && dist<86.)gradient+=drops(vPlane*3.7)*rain*.78*(1.-smoothstep(42.,86.,dist));
  gradient*=mix(1.18,.8,smoothstep(70.,1050.,dist));
  vec3 N=normalize(vec3(-gradient.x,1.,-gradient.y));
  float nv=clamp(dot(N,V),.01,1.);
  vec3 R=reflect(-V,N);
  float fresnel=.0204+.9796*pow(1.-nv,5.);
  float grazing=1.-smoothstep(0.,.16,nv);
  float rough=.044+.052*smoothstep(2.,24.,uWind)+rain*.024+.042*smoothstep(.1,2.6,pixel);
  vec2 skyUV=projectRay(vec3(R.x,max(.003,abs(R.y)),R.z));
  float boundary=smoothstep(.03,.32,max(abs(skyUV.x-.5)-.5,skyUV.y-1.));
  // Integrate the reflected sky over a roughness-dependent footprint.
  // Point sampling detailed clouds turns small tilts into bright flashes.
  float skyLod=max(0.,log2(uSize.y*rough*.40));
  vec3 sky=textureLod(uSky,clamp(skyUV,vec2(.002,.493),vec2(.998)),skyLod).rgb;
  sky=mix(sky,uHorizon*.85,boundary);
  sky=min(sky,2.7*uHorizon+.24);
  sky=mix(sky,uHorizon,.12+.42*grazing);
  // Sky outside the camera frustum gets progressively bluer towards zenith.
  // Account for wave masking and the loss of coherent reflections at grazing angles.
  float solidAngle=smoothstep(.16,.7,R.y);
  sky=mix(sky,uAmbient*vec3(.043,.111,.177),solidAngle*.9);
  float masking=mix(.83,.39,smoothstep(.12,.68,abs(R.y)));
  sky*=mix(1.,.55,uDay)*masking*vec3(.71,.91,1.);
  sky*=mix(.14,1.,smoothstep(-.07,.12,R.y));
  sky*=mix(.66,1.,smoothstep(-.52,.7,vCrest));
  vec2 mv=projectRay(vWorld-vec3(uEye.x,-uEye.y,uEye.z));
  vec2 warp=gradient*vec2(.086,.34)*clamp(75./dist,.26,1.3);
  vec4 reflected=texture2D(uMirror,mv-warp);
  float mirrorWeight=smoothstep(.005,.07,mv.y-.49);
  sky=mix(sky,reflected.rgb,reflected.a*mirrorWeight);
  vec2 textUv=(vec2(mv.x,1.-mv.y)+warp*vec2(-.49,.75)-uClockRect.xy)/max(uClockRect.zw,vec2(.001));
  if(all(greaterThan(textUv,vec2(0.))) && all(lessThan(textUv,vec2(1.)))){
    vec4 label=texture2D(uFont,vec2(textUv.x,1.-textUv.y));
    sky+=label.rgb*label.a*(1.-.44*calm)*(.019+.118*uDay)*(1.-smoothstep(.08,.29,.49-uv.y));
  }
  vec3 light=uSunlight+uMoonlight;
  vec3 L=uDay>.38?uSun:uMoon;
  float visibility=lightVis(vWorld)*cloudLight(vWorld.xz);
  #if FFT_SIZE >= 256
    // Occlusion by the preceding crests at low grazing angles.
    if(L.y<.32 && dist<560.){
      float occ=0.;
      for(int i=1;i<=6;i++){
        float dx=float(i*i)*.69;
        float top=incident(vPlane+dx*L.xz);
        occ=max(occ,smoothstep(.06,.45,top-vCrest-L.y*dx));
      }
      visibility*=1.-.74*occ*(1.-smoothstep(.22,.32,L.y));
    }
  #endif
  
  vec3 diffuse=uAmbient*.42+light*(.092+.15*max(0.,dot(N,L)))*visibility;
  float depth=max(.01,mix(25.,min(vWorld.y-bed(guv),.58*shore+1.2),valid));
  float coastal=exp(-.21*depth);
  // Shorter extinction length for red light, and increased backscatter
  // from aerated shallow water. The solid buffer supplies submerged colour.
  vec3 trans=exp(-depth*vec3(.68,.24,.19)/max(.64,nv));
  vec3 deep=mix(vec3(.003,.034,.052),vec3(.012,.184,.177),coastal);
  deep*=mix(.66,1.,uDay);
  vec3 body=deep*diffuse*(.66+.25*nv);
  float sss=smoothstep(.08,.95,vCrest/max(.17+.23*(1.-calm),uWave*.57)+.45*compression);
  body+=vec3(.009,.093,.083)*sss*(.37*uAmbient+light*visibility*(.17+.34*pow(max(0.,dot(-V,L)),3.)));
  vec2 refrUV=uv+gradient*.015*min(depth,1.);
  vec4 through=texture2D(uSolid,refrUV);
  float below=step(gl_FragCoord.z,texture2D(uSolidDepth,refrUV).r);
  body=mix(body,through.rgb,trans*through.a*below);
  vec3 col=mix(body,sky,clamp(fresnel*.89,0.,.96));
  col+=visibility*(uSunlight*glint(N,V,uSun,rough)+smoothstep(.005,.09,uMoon.y)*uMoonlight*glint(N,V,uMoon,rough*.92)*.43);
  float crest=smoothstep(.38,.82,compression+.009*uWind);
  vec2 drift=uDrift;
  vec2 pos=vPlane+gradient*.086;
  vec3 cells=texture2D(uBubbles,(pos-drift*.63)*.23).rgb;
  vec3 fine=texture2D(uBubbles,(pos+drift*.16)*.73).rgb;
  float turbulence=noise2(pos*.81-drift)*.48+cells.r*.34+fine.g*.18;
  float froth=clamp(flow.a*valid*.92+exp(-shore*1.25)*.23,0.,1.);
  float openSea=clamp(foamSeed*1.38+crest*.55,0.,1.)*smoothstep(1.,8.,uWind+uWave);
  float source=max(froth,openSea);
  vec2 advect=pos*vec2(1.,1.24)-drift*.51;
  vec2 warp2=vec2(noise2(advect),noise2(advect+14.));
  float veins=noise2(advect*.76+1.7*warp2);
  float webs=noise2(advect*3.26+2.1*warp2);
  float ridges=1.-abs(2.*veins-1.);
  float pattern=.24*turbulence+.38*veins+.28*webs+.15*cells.b+.08*fine.b;
  // Irregular spray filaments thin out into a reticulated bubble film.
  float holes=noise2(advect*6.4+warp2*3.45+webs);
  float film=1.-smoothstep(.16,.54,abs(holes-.46)*1.6);
  pattern-=.16*holes;
  float foam=smoothstep(.71,1.10,source*.56+pattern)*(.33+.36*webs+.23*cells.b+.22*film);
  foam+=smoothstep(.76,.98,ridges)*source*(.14+.27*film);
  foam*=mix(.48,1.08,film)*smoothstep(0.,.08,source);
  foam+=source*.085;
  vec3 foamLight=(uAmbient*.38+light*(.13+.12*max(dot(N,L),0.))*visibility)*(.77+.23*fine.r);
  foamLight*=mix(.51,1.14,smoothstep(-.27,.46,vCrest+.63*compression))*(.88+.23*holes);
  col=mix(col,foamLight,clamp(foam,0.,.95));
  if(uBeacon>.001){
    vec3 fromLamp=vWorld-lamp;
    float range=length(fromLamp);
    vec3 beamDir=fromLamp/range;
    float beam=pow(max(0.,dot(uBeam,beamDir)),105.);
    if(beam>.001 && range<270.){
      for(int i=0;i<5;i++){
        vec3 check=lamp+fromLamp*(.80+.035*float(i));
        vec2 coord=shoreUV(check.xz);
        if(edgeFade(coord)>.5 && check.y<bed(coord))beam=0.;
      }
    }
    float sheen=glint(N,V,-beamDir,.126);
    float streak=pow(max(0.,dot(normalize(R.xz),-normalize(beamDir.xz))),110.);
    col+=amber*uBeacon*(.045+beam*2.4)*(.05+sheen*2.7+streak*.38)*exp(-range*.006);
  }
  if(uFlash>.0001){
    vec3 strike=normalize(uBolt+vec3(0.,170.,0.)-vWorld);
    float path=pow(max(0.,dot(normalize(R.xz),normalize(strike.xz))),78.);
    col+=uFlash*electric*(.06+foam*.2+glint(N,V,strike,.14)*3.+path*(.16+fresnel*.69));
  }
  float aerial=1.-exp(-dist*(.00028+.0027*uFog));
  float overcast=smoothstep(.72,.99,uCloud);
  col*=mix(.74,1.,smoothstep(-.9,.95,vCrest/max(.10+.36*(1.-calm),uWave*.34)));
  col*=mix(vec3(1.),vec3(.73,.96,1.18),overcast*.72);
  vec3 mist=mix(uHorizon,texture2D(uSky,vec2(uv.x,.494)).rgb,.55);
  col=mix(col,mist,min(.47+.46*uFog+.17*rain,aerial));
  gl_FragColor=vec4(max(col,vec3(0.)),1.);
}
`

// Tileable bubble cells. Red and green retain slow and fine variations,
// blue is the film separating neighbouring bubbles.
function bubbles(){
  const n=512, data=new Uint8Array(n*n*4)
  const centers=new Float32Array(48*48*2)
  let seed=213
  for(let i=0;i<centers.length;i++) centers[i]=(seed=Math.imul(seed,16807)>>>0)/4294967296
  for(let i=0;i<n*n;i++){
    const x=i%n*48/n,y=Math.floor(i/n)*48/n
    let a=9,b=9
    for(let v=Math.floor(y)-1;v<=Math.floor(y)+1;v++)for(let u=Math.floor(x)-1;u<=Math.floor(x)+1;u++){
      const idx=((u+48)%48+(v+48)%48*48)*2
      const d=(x-u-centers[idx])**2+(y-v-centers[idx+1])**2
      if(d<a){b=a;a=d}else if(d<b)b=d
    }
    data[4*i]=Math.min(255,Math.sqrt(a)*327)
    data[4*i+1]=centers[i%centers.length]*255
    data[4*i+2]=255*Math.exp(-6*(b-a))
    data[4*i+3]=255
  }
  const tex=new T.DataTexture(data,n,n)
  tex.generateMipmaps=true
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.minFilter=T.LinearMipmapLinearFilter
  tex.magFilter=T.LinearFilter
  tex.needsUpdate=true
  return tex
}

export function createWater(q:number, u:Bindings, defs:Record<string,number>){
  const rows=[122,192,316,560][q]
  const grid=new T.PlaneGeometry(2,2,[128,256,448,768][q],rows)
  const cells=bubbles()
  const mat=new T.ShaderMaterial({
    uniforms:{...u,uBubbles:{value:cells}},defines:{...defs,GRID_ROWS:rows},
    vertexShader:displace,fragmentShader:water,side:T.DoubleSide
  })
  const mesh=new T.Mesh(grid,mat)
  mesh.frustumCulled=false
  return {mesh,dispose(){grid.dispose();mat.dispose();cells.dispose()}}
}
