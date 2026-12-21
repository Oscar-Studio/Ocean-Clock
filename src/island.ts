import * as T from 'three'
import type { Frame } from './types'
import { lighthouse } from './lighthouse'
import { reefs } from './reefs'

const world = /* glsl */`
varying vec3 vIslandP;
varying vec3 vIslandN;
`
const shared = /* glsl */`
uniform float wetness, interior, dusk;
uniform sampler2D stone, stoneNormal, stoneARM, lime, limeNormal;
uniform vec3 skyLight;
uniform float tideHeight;
uniform float snowCover;

float fleck(vec2 p) {
  vec3 s=fract(p.xyx*vec3(.1031,.1030,.0973));
  s+=dot(s,s.yzx+33.33);
  return fract((s.x+s.y)*s.z);
}
float stains(vec2 p) {
  vec2 i=floor(p), f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(fleck(i),fleck(i+vec2(1,0)),f.x),
             mix(fleck(i+vec2(0,1)),fleck(i+vec2(1)),f.x),f.y);
}
vec3 projections(sampler2D s,vec3 p,vec3 w) {
  return texture2D(s,p.zy).rgb*w.x+texture2D(s,p.xz).rgb*w.y+texture2D(s,p.xy).rgb*w.z;
}
vec3 relief(sampler2D s,vec3 p,vec3 w,vec3 n) {
  vec2 a=texture2D(s,p.zy).xy*2.-1.;
  vec2 b=texture2D(s,p.xz).xy*2.-1.;
  vec2 c=texture2D(s,p.xy).xy*2.-1.;
  vec3 grad=vec3(0.,a.y,a.x)*w.x + vec3(b.x,0.,b.y)*w.y + vec3(c,0.)*w.z;
  return grad-n*dot(n,grad);
}
`
const rockShader = /* glsl */`
vec3 face=normalize(cross(dFdx(vIslandP),dFdy(vIslandP)));
vec3 ng=normalize(mix(vIslandN,face,.38));
normal=mat3(viewMatrix)*ng;
vec3 weights=pow(abs(ng),vec3(4.));
weights/=dot(weights,vec3(1));
vec3 p=vIslandP*.186;
p.y+=p.x*.31-p.z*.08;
p.y*=1.6;
vec3 col=projections(stone,p,weights);
vec3 arm=projections(stoneARM,p,weights);
vec3 bump=relief(stoneNormal,p,weights,ng);
#ifdef EXTRA_GRAIN
  vec3 p2=p.zxy*3.37;
  vec3 fines=projections(stone,p2,weights.zxy);
  col*=clamp(.56+fines*2.1,vec3(.66),vec3(1.6));
  bump+=relief(stoneNormal,p2,weights.zxy,ng.zxy).yzx*.31;
#endif
float grain=dot(col,vec3(.24,.63,.13));
vec3 granite=mix(vec3(grain),col,.45)*vec3(.575,.62,.621);
granite*=clamp(.24+1.23*pow(arm.x,3.),.34,1.09);
// Mica flakes and eroded seams following the same dip as the slabs.
vec2 section=vec2(vIslandP.x-.31*vIslandP.z,vIslandP.y+.325*vIslandP.x-.073*vIslandP.z);
section.y+=.27*stains(section*.72)+.051*stains(section*5.7);
float bedding=stains(section*vec2(.65,9.1));
float rift=smoothstep(.61,.86,bedding-grain*.35)*(1.-smoothstep(.48,.83,ng.y));
granite*=clamp(1.23-.84*rift-bedding*.55,.22,1.32);
bump.y+=rift*.71;
float lichens=stains(vIslandP.xz*.24+vIslandP.y*.31)+.37*stains(vIslandP.xz*2.46);
float moss=smoothstep(.48,1.05,lichens+grain*.79)*smoothstep(.18,.78,ng.y+bump.y*.21)*smoothstep(2.3,5.25,vIslandP.y);
granite=mix(granite,vec3(.116,.105,.026)*(.32+grain*3.81+lichens*.18),moss*.93);
float tide = 1.-smoothstep(.16,tideHeight+1.05,vIslandP.y-.53*lichens-.25*arm.x);
float soaked=max(wetness*.83,tide);
granite=mix(granite,vec3(.7,.74,.76),smoothstep(.42,.91,ng.y)*snowCover*(1.-tide));
diffuseColor.rgb*=granite*mix(1.,.39,soaked);
roughnessFactor=clamp(.2+arm.y*.76-soaked*.49,.18,.92);
normal=normalize(normal+mat3(viewMatrix)*bump*.89);
// Coherent horizon glints on wet rock even when the light is behind cloud.
vec3 worldN=normalize(ng+bump*.96);
float fresnel=.035+.72*pow(1.-clamp(dot(worldN,normalize(cameraPosition-vIslandP)),0.,1.),5.);
float skyVis=smoothstep(-.43,.42,reflect(normalize(vIslandP-cameraPosition),worldN).y);
totalEmissiveRadiance+=skyLight*skyVis*fresnel*soaked*.45;
totalEmissiveRadiance+=skyLight*dusk*(.6+.4*worldN.y)*(.113+granite*2.59)*vColor;
`
const coatShader = /* glsl */`
vec3 ng=normalize(vIslandN);
vec3 weights=pow(abs(ng),vec3(4.));
weights/=dot(weights,vec3(1));
vec3 p=vIslandP*.21;
vec3 detail=projections(lime,p,weights);
float edge=atan(vIslandP.x+32.,vIslandP.z+112.);
float streak=.51*stains(vec2(edge*34.,vIslandP.y*.22))+.32*stains(vec2(edge*12.,vIslandP.y*.24))+.17*stains(vec2(edge*109.,vIslandP.y*.55));
float etch=dot(detail,vec3(.24,.63,.13));
#ifdef IRONWORK
  float rust=smoothstep(.48,.81,streak-etch*.78);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.225,.064,.019)*(.35+2.*etch),rust*.68);
  metalnessFactor*=1.-rust;
  roughnessFactor+=rust*.23;
#else
  float worn=smoothstep(.42,.84,streak-etch*.89);
  float salt=1.-smoothstep(8.3,14.5,vIslandP.y+detail.r*1.92-streak*2.1);
  float soffit=1.-.58*smoothstep(25.31,26.92,vIslandP.y);
  float wy=vIslandP.y;
  vec2 offset=vec2((acos(abs(cos(edge)))-.66)*3.24,min(abs(wy-13.77),min(abs(wy-20.5),abs(wy-24.32))));
  float reveal=length(max(abs(offset)-vec2(.53,.8),vec2(0.)));
  float occlusion=1.-.48*exp(-reveal*4.9);
  float doorLamp=length(vec2((edge-.728)*4.,wy-11.17));
  float lightfall=.063*exp(-2.12*reveal)+.57*exp(-1.96*doorLamp)+.23*exp(-2.*abs(wy-27.78));
  totalEmissiveRadiance+=vec3(1.,.42,.13)*lightfall*interior;
  diffuseColor.rgb*=occlusion;
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.36,.295,.212),worn*.54);
  diffuseColor.rgb*=clamp(.76+.99*etch-.3*salt-.15*streak,.33,1.13)*soffit*(1.-wetness*.26);
  roughnessFactor=clamp(.61+etch*.43-wetness*.42,.22,.91);
#endif
#ifdef MASONRY
  diffuseColor.rgb*=clamp(.46+etch*1.52,.56,1.11);
  diffuseColor.rgb*=1.-.29*exp(-abs(vIslandP.y-7.34)*3.55);
  totalEmissiveRadiance+=vec3(1.,.42,.13)*.11*interior*exp(-1.4*abs(vIslandP.y-7.56)-2.*abs(edge-.728));
#endif
normal=normalize(normal+mat3(viewMatrix)*relief(limeNormal,p,weights,ng)*.88);
`

export function createIsland(quality: number) {
  const group=new T.Group()
  const textures:T.Texture[]=[]
  const loader=new T.TextureLoader()
  function map(name:string, srgb=false) {
    const t=loader.load(new URL(import.meta.env.BASE_URL+'island/'+name+'.jpg',document.baseURI).href)
    t.wrapS=t.wrapT=T.RepeatWrapping
    t.anisotropy=[1,2,4,8][quality]
    if (srgb) t.colorSpace=T.SRGBColorSpace
    textures.push(t)
    return {value:t}
  }
  const res=quality<2?'1k':'2k'
  const uniforms={
    wetness:{value:0}, dusk:{value:0}, interior:{value:0}, skyLight:{value:new T.Color()}, tideHeight:{value:.2}, snowCover:{value:0},
    stone:map('rock_face_03_diff_'+res,true),
    stoneARM:map('rock_face_03_arm_'+res),
    stoneNormal:map('rock_face_03_nor_gl_'+res),
    lime:map('worn_plaster_wall_diff_1k',true),
    limeNormal:map('worn_plaster_wall_nor_gl_1k')
  }
  function surface(kind:'rock'|'plaster'|'metal'|'masonry') {
    const m = new T.MeshStandardMaterial({vertexColors:true,metalness:kind==='metal'?.43:0})
    const defs = (kind==='masonry'?'#define MASONRY\n':'')+(kind==='metal'?'#define IRONWORK\n':'')+(quality>1?'#define EXTRA_GRAIN\n':'')
    m.customProgramCacheKey=()=>kind+defs
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms,uniforms)
      shader.vertexShader = world + shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vIslandP=(modelMatrix*vec4(position,1.)).xyz;
        vIslandN=mat3(modelMatrix)*objectNormal;
      `)
      shader.fragmentShader=defs+world+shared+shader.fragmentShader.replace('#include <normal_fragment_maps>',kind==='rock'?rockShader:coatShader)
    }
    return m
  }
  const island = reefs(quality)
  const rock = new T.Mesh(island.geometry,surface('rock'))
  rock.castShadow=rock.receiveShadow=true
  const breeze={value:new T.Vector3()}
  const grassMat=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.95})
  grassMat.onBeforeCompile=(shader)=>{
    shader.uniforms.breeze=breeze
    shader.vertexShader = 'uniform vec3 breeze;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      transformed.xz+=breeze.xy*smoothstep(.085,.15,color.r)*(.092+.042*sin(breeze.z+dot(position.xz,vec2(.57,.94))));
    `)
  }
  const grass=new T.Mesh(island.grass,grassMat)
  grass.receiveShadow=true
  grass.userData.skipHeight=true
  const tower = lighthouse(quality,surface('plaster'),surface('metal'),surface('masonry'))
  group.add(rock,grass,tower.group)

  function update(f:Frame) {
    grassMat.emissive.copy(f.horizon).multiplyScalar(.078*(1-f.day))
    uniforms.wetness.value=f.wet
    uniforms.dusk.value=1-f.day
    uniforms.interior.value=f.beacon
    uniforms.skyLight.value.copy(f.horizon)
    uniforms.tideHeight.value=.3+f.weather.wave*.21
    uniforms.snowCover.value=Math.min(1,f.weather.snow*.42)
    const a=f.weather.direction*Math.PI/180, magnitude=Math.min(2,f.weather.wind*.102)
    breeze.value.set(-Math.sin(a)*magnitude,Math.cos(a)*magnitude,f.t*(1.2+magnitude*1.3))
    tower.update(f.beacon,f.beam,f.wet)
  }
  function dispose() {
    group.traverse(o=>{
      if(o instanceof T.Mesh) {
        o.geometry.dispose()
        o.material.dispose()
      }
    })
    for(const t of textures) t.dispose()
  }
  return {group,update,dispose}
}
