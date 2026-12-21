import * as T from 'three'

export type Bindings = Record<string, T.IUniform>
export const target = (width:number,height:number, opts:T.RenderTargetOptions={}) =>
  new T.WebGLRenderTarget(width,height,{type:T.HalfFloatType,depthBuffer:false,...opts})

// Oversized triangle: the entire pass runs without a quad's internal diagonal.
export function pass(fragmentShader:string, uniforms:Bindings, defines:Record<string, number | string> = {}, writeDepth=false) {
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0, 3,-1,0, -1,3,0],3))
  const material = new T.ShaderMaterial({
    uniforms, defines, fragmentShader, depthTest:writeDepth,depthWrite:writeDepth, toneMapped:true,
    vertexShader:`varying vec2 vUv;
      void main(){vUv = position.xy*.5+.5; gl_Position=vec4(position,1.);}`
  })
  const mesh = new T.Mesh(geometry,material)
  mesh.frustumCulled=false
  const camera=new T.Camera()
  return {
    run(renderer:T.WebGLRenderer,out:T.WebGLRenderTarget|null){
      renderer.setRenderTarget(out)
      renderer.render(mesh,camera)
    },
    dispose(){ geometry.dispose(); material.dispose() }
  }
}

export const common = /* glsl */`
uniform float uTime, uDt, uWind, uRain, uFog, uDay, uBeacon, uFlash, uCloud, uWave;
uniform vec2 uWindDir, uTan, uDrift;
uniform vec3 uBeam, uSun, uMoon, uBolt, uAmbient, uSunlight, uMoonlight, uHorizon, uEye;
const vec3 lamp=vec3(-32.,31.,-112.);
const vec3 amber=vec3(1.,.65,.30);
const vec3 electric=vec3(.65,.76,1.);
vec3 viewRay(vec2 uv){
  return normalize(vec3((uv-vec2(.5,.49))*2.*uTan,-1.));
}
vec2 projectRay(vec3 rd){return vec2(.5,.49)+.5*rd.xy/(uTan*max(.0001,-rd.z));}
float hash12(vec2 p){
  vec3 p3=fract(vec3(p.xyx)*.1031);
  p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);
}
float noise2(vec2 p){
  vec2 f=fract(p);p=floor(p);f=f*f*(3.-2.*f);
  return mix(mix(hash12(p),hash12(p+vec2(1,0)),f.x),
             mix(hash12(p+vec2(0,1)),hash12(p+vec2(1)),f.x),f.y);
}
uniform sampler2D uCloudMap;
float cloudLight(vec2 p){
  return textureLod(uCloudMap,.5+(p+vec2(0.,700.))/3200.,0.).r;
}
`
