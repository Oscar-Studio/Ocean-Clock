import * as T from 'three'
import type { Frame } from './types'
import volumeUrl from './perlin-worley.bin?url'
import { atmosphere, clouds, screen } from './skyShaders'

const clamp = T.MathUtils.clamp
const ramp = T.MathUtils.smoothstep
const pi = Math.PI
const tint = new T.Color()
const moonEpoch = Date.UTC(2000, 0, 6, 18, 14)
const phase = (date: Date) => 2 * pi * (((date.getTime() - moonEpoch) / 86400000 / 29.53059) % 1)

function arc(result: T.Vector3, angle: number, side: number, altitude: number) {
  result.set(-Math.cos(angle) * side, Math.sin(angle) * altitude, -1).normalize()
}

/** Coordinated radiance in linear working space. The paths are deliberately framed
 * for this camera, with variable local sunrise and sunset and a lower night arc. */
export function lighting(f: Frame, aspect: number) {
  const w = f.weather
  const span = clamp((w.sunset - w.sunrise + 24) % 24 || 12, 0.1, 23.9)
  const elapsed = (24 + f.hour - w.sunrise) % 24
  const angle = pi * (elapsed < span ? elapsed / span : 1 + (elapsed - span) / (24 - span))
  const side = aspect * 0.315 * clamp(1.08 / aspect, 1, 1.6)
  arc(f.sun, angle, side, 1.02)
  arc(f.moon, angle - pi, side * 0.78, 0.212)
  const e = f.sun.y
  const day = f.day = ramp(e, -0.118, 0.16)
  const disk = ramp(e, -0.024, 0.09)
  const noon = ramp(e, 0.002, 0.41)
  const golden = ramp(e, -0.096, -0.003) * (1 - ramp(e, 0.015, 0.21))
  const moon = (1 - day) * (0.5 - Math.cos(phase(f.date)) * 0.5)
  const haze = clamp(w.fog + w.humidity * w.humidity * 0.095, 0, 1)
  const overcast = ramp(w.cloud * 0.72 + w.low * 0.28, 0.36, 1)
  const storm = clamp(overcast * w.thickness + 0.16 * ramp(w.rain, 1, 20), 0, 1)
  const direct = (1 - 0.985 * overcast) * (1 - 0.92 * haze)
  f.sunColor.setRGB(3.8, 1.0 + 2.44 * Math.sqrt(noon), 0.30 + 2.81 * noon)
    .multiplyScalar(disk * direct * (0.62 + 0.38 * noon))
  f.moonColor.setRGB(0.16, 0.235, 0.365).multiplyScalar(direct * moon)
  f.ambient.setRGB(0.098 + 0.031 * moon, 0.159 + 0.045 * moon, 0.266 + 0.066 * moon)
    .lerp(tint.setRGB(0.8 + 0.43 * noon, 0.95 + 0.65 * noon, 1.38 + 0.74 * noon), day)
    .lerp(tint.setRGB(1.64, 1.74, 1.89), overcast * day)
    .multiplyScalar(1 - storm * (0.22 + day * .44))
  f.ambient.r += 0.38 * golden * direct
  f.horizon.setRGB(0.011 + 0.006 * moon, 0.027 + 0.01 * moon, 0.063 + 0.018 * moon)
    .lerp(tint.setRGB(0.50 + 0.01 * noon, 0.365 + 0.37 * noon, 0.44 + 0.59 * noon), day)
    .lerp(tint.setRGB(0.65, 0.75, 0.87), overcast * day)
    .multiplyScalar(1 - storm * (0.12 + day * .61))
  f.horizon.r += golden * direct * 0.49
  f.horizon.g += golden * direct * 0.022
  f.horizon.b *= 1 - golden * direct * 0.74
}

// Share CPU volume data across quality changes. GPU resources belong to each sky.
const advection = new WeakMap<Frame, T.Vector2>()
const noise = fetch(volumeUrl).then(async response => {
  const bytes = await response.arrayBuffer()
  if (!response.ok || bytes.byteLength !== 128**3 * 2) throw Error('Invalid cloud density volume')
  return new Uint8Array(bytes)
}).catch(error => {
  console.error('云层噪声数据读取失败，当前仅渲染大气。', error)
  return null
})
const vector = () => ({value: new T.Vector3()})
const colour = () => ({value: new T.Color()})
const scalar = () => ({value: 0})
export function createSky(quality: number) {
  const scale = [0.49, 0.64, 0.79, 1][quality]
  const interval = 1 / [14, 22, 30, 48][quality]
  const mapInterval = [0.3, 0.17, 0.11, 0.08][quality]
  const uni = {
    axisX: vector(), axisY: vector(), axisZ: vector(), sunDir: vector(), moonDir: vector(),
    moonPhase: scalar(), day: scalar(), horizon: colour(), skyIrr: colour(),
    cloud: scalar(), low: scalar(), middle: scalar(), high: scalar(), thick: scalar(),
    fog: scalar(), rain: scalar(), flash: scalar(), strike: vector(),
    weatherFlow: {value: new T.Vector2()}, wind: {value:new T.Vector2()}, growth: scalar(), jitter: scalar(),
    invView: {value: new T.Vector2()}, previous: {value: new T.Matrix4()},
    historyMix: scalar(), drift: {value: new T.Vector2()},
    noiseTex: {value: new T.Data3DTexture(new Uint8Array([128,128]),1,1,1)},
    history: {value: null as T.Texture|null}, layer: {value: null as T.Texture|null}
  }
  const tex = uni.noiseTex.value
  tex.format = T.RGFormat
  tex.wrapS = tex.wrapT = tex.wrapR = T.RepeatWrapping
  tex.minFilter = tex.magFilter = T.LinearFilter
  tex.needsUpdate = true
  let loaded = false, disposed = false
  noise.then(bytes => {
    if (disposed || !bytes) return
    tex.dispose()
    tex.image = {data: bytes, width:128, height:128, depth:128}
    tex.needsUpdate = true
    loaded = true
  })
  const defines = {
    STEPS: [20, 38, 56, 92][quality], SHADOW: [2, 3, 5, 7][quality],
    SHAFTS: [0, 4, 7, 12][quality], MIDSTEPS: [0, 7, 13, 20][quality], QUALITY: quality
  }
  const material = (fragmentShader: string) => new T.ShaderMaterial({
    uniforms:uni, defines, vertexShader:screen, fragmentShader, glslVersion:T.GLSL3,
    depthTest:false, depthWrite:false, toneMapped:false
  })
  const march = material(clouds)
  const combine = material(atmosphere)
  const project = material(clouds)
  project.defines = {...defines, SHADOW_MAP: [6, 11, 18, 30][quality]}
  const span = [64, 128, 256, 384][quality]
  const shadow = new T.WebGLRenderTarget(span,span,{
    format:T.RedFormat, depthBuffer:false, minFilter:T.LinearFilter, magFilter:T.LinearFilter
  })
  const ortho = new T.OrthographicCamera(-1,1,1,-1,0,1)
  const quad = new T.Mesh(new T.PlaneGeometry(2,2), march)
  const scene = new T.Scene()
  scene.add(quad)
  const target = () => new T.WebGLRenderTarget(1,1, {
    type:T.HalfFloatType, depthBuffer:false, minFilter:T.LinearFilter, magFilter:T.LinearFilter
  })
  let a = target(), b = target()
  const result = target()
  // Prefilter only the composited sky. Do not blur cloud history or the
  // direct camera view when the ocean samples a wider reflection cone.
  result.texture.generateMipmaps = true
  result.texture.minFilter = T.LinearMipmapLinearFilter
  const prevSun = new T.Vector3()
  const flow = uni.weatherFlow.value
  let lastFlash = 0, lastTime = -10, frame = 0, lastCloud = -1, lastLoaded = false
  let shadowTime = -1
  const proj = new T.Matrix4()
  function render(renderer: T.WebGLRenderer, camera:T.PerspectiveCamera, f: Frame, width:number, height:number) {
    const w = f.weather
    const u = uni
    const resized = result.width !== width || result.height !== height
    const elapsed = Math.max(f.t - lastTime, 0)
    const delta = prevSun.distanceTo(f.sun)
    const reset = resized || !frame || delta > 0.025 || Math.abs(lastFlash - f.flash) > .025
      || Math.abs(lastCloud - w.cloud) > 0.025 || loaded !== lastLoaded
    camera.updateMatrixWorld()
    proj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    // The ocean and particles reuse this HDR result between cloud updates.
    if (!reset && elapsed < interval && f.flash <= .01 && lastFlash <= .01
      && delta <= .002 && u.previous.value.equals(proj)) return result.texture
    const pm = camera.projectionMatrix.elements
    u.axisX.value.setFromMatrixColumn(camera.matrixWorld,0).multiplyScalar(1 / pm[0])
    u.axisY.value.setFromMatrixColumn(camera.matrixWorld,1).multiplyScalar(1 / pm[5])
    u.axisZ.value.setFromMatrixColumn(camera.matrixWorld,2).negate()
      .addScaledVector(u.axisX.value, pm[8]).addScaledVector(u.axisY.value, pm[9])
    u.invView.value.set(1/width, 1/height)
    u.sunDir.value.copy(f.sun)
    u.moonDir.value.copy(f.moon)
    u.moonPhase.value = phase(f.date)
    u.skyIrr.value.copy(f.ambient).multiplyScalar(.53+.47*f.day)
    u.horizon.value.copy(f.horizon)
    u.day.value = f.day
    u.cloud.value = loaded ? w.cloud : 0
    u.low.value = w.low
    u.middle.value = w.mid
    u.high.value = w.high
    u.thick.value = w.thickness
    u.fog.value = clamp(w.fog + w.humidity * w.humidity * 0.095, 0, 1)
    u.rain.value = ramp(w.rain + w.snow * 2,0,18)
    u.flash.value = f.flash
    u.strike.value.copy(f.bolt).normalize()
    const old = renderer.getRenderTarget()
    if (!frame) {
      // Retain integrated wind displacement when quality recreates GPU resources.
      const previous = advection.get(f)
      if (previous) flow.copy(previous)
      advection.set(f, flow)
    }
    const angle = w.direction * pi / 180
    const dist = w.wind * (frame ? Math.min(elapsed, 0.25) : 0) * 0.001
    u.wind.value.set(-Math.sin(angle), Math.cos(angle))
    u.drift.value.copy(u.wind.value).multiplyScalar(dist)
    flow.add(u.drift.value)
    u.growth.value = f.t * 0.00036
    u.jitter.value = (frame++ * 0.61803399) % 1
    u.historyMix.value = reset ? 0 : Math.min(.922, Math.exp(-elapsed * (1.65 + 1.5 * u.rain.value) - delta * 90))
    a.setSize(Math.ceil(width*scale),Math.ceil(height*scale*.54))
    u.history.value = b.texture
    quad.material = march
    renderer.setRenderTarget(a)
    renderer.render(scene,ortho)
    u.layer.value = a.texture
    if (reset || f.t-shadowTime >= mapInterval || delta > .003) {
      quad.material = project
      renderer.setRenderTarget(shadow)
      renderer.render(scene,ortho)
      shadowTime = f.t
    }
    u.previous.value.copy(proj)
    prevSun.copy(f.sun)
    lastCloud = w.cloud
    lastLoaded = loaded
    lastFlash = f.flash
    lastTime = f.t
    const tmp = a
    a = b
    b = tmp
    result.setSize(width,height)
    quad.material = combine
    renderer.setRenderTarget(result)
    renderer.render(scene,ortho)
    renderer.setRenderTarget(old)
    return result.texture
  }
  const dispose = () => {
    disposed = true
    a.dispose(); b.dispose(); result.dispose(); shadow.dispose()
    tex.dispose()
    quad.geometry.dispose()
    march.dispose(); combine.dispose(); project.dispose()
  }
  return { render, dispose, getShadow: () => shadow.texture }
}
