import * as T from 'three'
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js'

const { abs, sin, cos, max, min } = Math

// A closed, subdivided cube that can be rounded and cut by oblique joint planes.
// Vertices along an edge share an index so that erosion never opens a seam.
function block(n: number) {
  const vertices: number[] = [], faces: number[] = [], cache = new Map<number, number>()
  function vertex(x: number, y: number, z: number) {
    const key = (x << 16) + (y << 8) + z
    if (!cache.has(key)) {
      cache.set(key, vertices.length / 3)
      vertices.push(x * 2/n - 1, y * 2/n - 1, z * 2/n - 1)
    }
    return cache.get(key)!
  }
  for (const k of [0, n]) {
    for (const plane of [
      (i:number,j:number) => vertex(k,i,j),
      (i:number,j:number) => vertex(j,k,i),
      (i:number,j:number) => vertex(i,j,k),
    ]) {
      for (let j=0; j<n; j++) for (let i=0; i<n; i++) {
        const a=plane(i,j), b=plane(i+1,j), c=plane(i+1,j+1), d=plane(i,j+1)
        if (k) faces.push(a,b,c, a,c,d)
        else faces.push(a,d,c, a,c,b)
      }
    }
  }
  return {vertices, faces}
}

// Construct one continuous land mass and outlying skerries, then fracture
// them into tilted blocks with correlated joints, spalling and talus.
export function reefs(q: number) {
  let seed = 824
  const random = () => ((seed = Math.imul(1664525, seed) + 1013904223 | 0) >>> 0) / 4294967296
  const jitter = () => random() - .5
  const noise = new SimplexNoise({random})
  const points: number[] = [], indices: number[] = []
  const blocks = new Map<number, ReturnType<typeof block>>()
  const density = [.69, 1.18, 1.74, 2.22][q]
  const along = (x:number,z:number) => (x+32)*sin(.728)+(z+112)*cos(.728)
  const across = (x:number,z:number) => (x+32)*cos(.728)-(z+112)*sin(.728)

  function rock(cx:number, cz:number, height:number, rx:number, rz:number, tilt:number, angle:number, base = -2.5, slab=false) {
    const n = max(2, Math.round(density * (1 + Math.sqrt(rx*rz)) * (cz > -60 ? 2.23 : 1)))
    if (!blocks.has(n)) blocks.set(n,block(n))
    const {vertices,faces} = blocks.get(n)!
    const offset = points.length / 3
    const c=cos(angle), s=sin(angle), ry = (height-base)*.5
    const f = 7 + random()*13, pinch = .08 + .28*random()
    const edgeA = .44 + random()*.32, edgeB = .49 + random()*.30
    const slant = .34*jitter(), shear = jitter()*.82
    for (let p=0;p<vertices.length;p+=3) {
      const u=vertices[p], v=vertices[p+1], w=vertices[p+2]
      const norm = (abs(u)**f+abs(v)**f+abs(w)**f)**(1/f)
      const squash = 1 / max(norm, (v+u*.86+w*.58)*edgeA, (v-w*.33-u*.8)*edgeB)
      const x = (u*(1-v*pinch*.55) + shear*v)*rx*squash
      const z = (w*(1-v*pinch*.48))*rz*squash
      const wx = cx + x*c - z*s, wz = cz + x*s + z*c
      const y = height + (v*squash-1)*ry + x*tilt + z*slant
      const e = noise.noise3d(wx*.37,y*.49,wz*.34)
      const rift = abs(noise.noise3d(wx*.21-y*.13, y*.69, wz*.23))
      const chip = noise.noise3d(wx*1.45,y*1.9,wz*1.5)
      const seam = (y+wx*.38-wz*.07+chip*.03+e*.15)*1.32
      const recess = max(0,1-5.5*abs(seam-Math.round(seam)))
      const dr=(.36*e-.42*rift+.187*chip-.31*recess)*min(1,rx*.74)*(slab?.41:1.)
      const py=y+dr+min(slab?.15:1.65,rx*.23)*noise.noise(wx*.112,wz*.134)
      const px=wx+u*dr, pz=wz+w*dr
      const forward=along(px,pz)
      const clear=max(0,abs(across(px,pz))-1.8,forward-10.4)
      const path=7.32-.49*max(0,forward-5.72)+clear*1.2
      const outcrop=7.82-.43*max(0,-px-45.2)+.9*e+.55*chip
      const shore=cz > -42 ? .76+.2*max(0,-px-15.1)+.26*e+.18*chip : outcrop
      points.push(px,min(py,path,shore),pz)
    }
    for (const v of faces) indices.push(offset+v)
  }

  rock(-36,-113,5.7,15,14,.005,.08,-6)
  rock(-48,-104,5.1,9,10,.07,.36,-6)
  rock(-32,-109,6.56,9,9,.01,.17,-6)
  // The long ridge tilts away from the viewer to leave open water on the left.
  for (let i=0;i<105;i++) {
    const a = random()*6.283, r = .21+.81*Math.sqrt(random())
    const x = -37 + 20*r*cos(a), z = -111 + 18*r*sin(a)
    const h = 6.7 - 4.3*r**2 + 2.5*jitter() - .045*(x+35)
    const slope = -.19 + jitter()*.29
    const w = 1.6+random()*3.6
    rock(x,z,h,w,w*(.28+.71*random()),slope,.28+jitter()*.81)
  }
  // Central, right and left toes, followed by isolated reefs. Heights are
  // measured from mean sea level and every large block extends below it.
  const groups = [
    [-47,-95, 10,8,4.6,25], [-28,-96, 11,6,4.2,23], [-16,-110, 6,6,3.35,18],
    [-39,-86, 9,6,2.3,18], [-24,-89, 6,5,1.34,12], [-54,-103,6,9,2.4,16],
    [-12,-104,4,3,1.36,8], [-6,-118,3,3,1.24,5], [-60,-113,5,7,1.34,6],
    [-20.1,-38, 4.4,1.47,1.41,14], [-14.3,-36.6, 1.97,.62,.45,6],
    [-7.3,-57,2.74,.7,.65,6], [-25,-69,3.12,2.11,.95,8],
    [-41,-78,3.8,3,1.73,10], [-3,-120,1.25,1,.55,3]
  ]
  for(const [cx,cz,radius,depth,height,count] of groups) {
    for(let i=0;i<count;i++) {
      const a = random()*6.283, r = i ? .24+random()*.84 : 0
      const w = radius * (i ? .12+.28*random() : .74)
      const h = (1.13 - r*.77 + .6*jitter())*height
      rock(cx+cos(a)*r*radius, cz+r*sin(a)*depth, h,w,w*(.31+.6*random()), -.17+jitter()*.39,-.31+jitter()*.92)
    }
  }
  // Tilted coast-parallel bedding broken up by two intersecting joint sets.
  // Thin slabs interlock with the denser core. We stagger ends and vary
  // thickness rather than offsetting a repeated silhouette along the shore.
  function bedding(x:number,z:number,w:number,y:number,thickness:number,dip:number,count:number) {
    const direction=-.19+.58*jitter()
    // Tie the overhangs to a rooted ridge; do not leave tips unsupported.
    rock(x-.12*w,z-thickness*.39,y-thickness*.72,w*.985,thickness*2.31,dip*.85,direction,-3.5)
    for(let layer=0;layer<count;layer++) {
      const a=x+layer*thickness*.12+thickness*jitter()
      const c=z+layer*thickness*.42+thickness*jitter()
      let left=-w*(.87+random()*.45)
      while(left<w) {
        const width=min(w-left,w*(.23+.65*random()))
        const center=left+width*.5
        left+=width+.036
        if(width<.17) break
        const top=y-layer*thickness+dip*center+thickness*.37*jitter()
        if(top<.09) continue
        rock(a+center,c+center*direction,top,width*.542,thickness*(1.4+random()),dip+.184*jitter(),
             direction+.145*jitter(),top-thickness*(1.69+random()*.59),true)
      }
    }
  }
  bedding(-47,-89,5,3.1,.71,-.12,5)
  bedding(-34,-87,6.1,3.91,.61,-.38,7)
  bedding(-29,-93.3,4.3,5.6,.72,-.34,5)
  bedding(-21,-90,4.2,1.48,.48,-.22,4)
  bedding(-13,-105,4.8,2.24,.46,-.21,5)
  bedding(-51,-98,4.4,4.61,.85,.09,5)
  bedding(-41,-80,4.3,1.92,.41,-.18,5)
  bedding(-20,-36.2,3.46,1.44,.33,-.28,5)
  bedding(-15.2,-36.8,2.14,.65,.25,-.26,4)
  bedding(-25,-68,2.9,1.14,.36,-.19,4)
  bedding(-7.8,-56,1.65,.57,.31,-.18,3)
  for (const [x,z,w,y] of [
    [-50,-88,3.2,4.37],[-43,-84,3.6,3.63],[-39,-82,2.65,2.81],[-30,-84,2.2,2.4],
    [-27,-86,3.3,3.6],[-23,-88,2.17,2.25],[-15,-102,2.12,1.86],[-16,-35,1.31,1.31],
    [-21,-35.8,1.18,1.36],[-27,-67.2,1.41,.97],[-9,-55.6,.74,.51]
  ]) {
    for(let k=0;k<6;k++) {
      const width=w*(.19+.41*random())
      const a=jitter()*1.32
      rock(x+a*w,z+w*.55*jitter(),y*(1.-abs(a)*.74)+.42*jitter(),width,width*(.41+.65*random()),jitter()*.9,-1.1+jitter())
    }
  }

  // Short criss-cross fractures and undercut rubble on the lee face.
  for(const [x,z,w,y] of [
    [-56,-94,4.12,3.89],[-55,-93,3.87,4.15],[-58,-94,2.8,2.34],[-55,-90,2.8,3.77],
    [-52,-92,3.37,4.5],[-53,-90,2.12,3.84],[-50,-86,3,3.78],
    [-27.7,-68,1.34,1.21],[-25,-68.1,1.8,1.51],[-8.2,-56.1,1.06,.97],[-16.21,-34.95,1.27,1.12]
  ]) {
    rock(x,z,y,w,w*.82,.24+jitter()*.42,.32+jitter()*.43)
  }
  for(let i=0;i<115+77*q;i++) {
    const [cx,cz,rx,rz,top] = groups[Math.floor(random()*groups.length)]
    const a = random()*6.283, r=.75+random()*.75
    const w = min(1.25,rx*.31)*(.24+random()*.64)
    rock(cx+rx*r*cos(a),cz+rz*r*sin(a),top*.19+.58*jitter(), w,w*.7, jitter()*.5,a,-1.12)
  }

  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(points,3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const heightAt = skyline(points,indices)
  const normal = geometry.getAttribute('normal')
  const colors = new Float32Array(points.length)
  for(let p=0;p<points.length;p+=3) {
    const x=points[p], y=points[p+1], z=points[p+2]
    const nx=normal.getX(p/3), nz=normal.getZ(p/3)
    // Eight short horizon rays estimate visibility of the sky at each vertex.
    let blocked=0
    for(let j=0;j<8;j++){
      const u = cos(j*Math.PI/4), v = sin(j*Math.PI/4)
      const x1 = x+nx*.21, z1=z+nz*.21
      const rise=max((heightAt(x1+u*.46,z1+v*.46)-y)*1.42,(heightAt(x1+u*1.8,z1+v*1.8)-y)*.46)
      blocked += min(1,max(0,rise))*max(0,.6+nx*u+nz*v)
    }
    const ao = max(.22, 1-blocked*.16)
    const tint = noise.noise(x*.16,z*.14)
    colors[p]=ao*(.8+tint*.27)
    colors[p+1]=ao*(.9+tint*.22)
    colors[p+2]=ao*(1+tint*.14)
  }
  geometry.setAttribute('color',new T.BufferAttribute(colors,3))
  // Sparse windblown marram clumps adhere to the actual, eroded surface.
  const blades: number[] = [], shades: number[] = []
  for (let i=0;i<[350,1100,1900,3500][q];i++) {
    const x = -35 + 40*jitter(), z = -107+34*jitter()
    if (Math.hypot(x+32,z+112)<6 || noise.noise(x*.21,z*.21)<.01) continue
    for(let j=0;j<12;j++) {
      const u=x+1.22*jitter(), v=z+1.22*jitter(), y=heightAt(u,v)
      if(y<3.9 || abs(heightAt(u+.22,v)-y)>.27 || (abs(across(u,v))<1.6 && along(u,v)<10.1)) continue
      const h=.14+random()*.36, w=.023+random()*.053
      blades.push(u-w,y-.12,v, u+w,y-.1,v, u+.13+.23*jitter(),y+h,v+.18*jitter())
      const tone=.43+random()*.57
      shades.push(.022,.033,.009,.05,.063,.015, .29*tone,.26*tone,.085*tone)
    }
  }
  const grass = new T.BufferGeometry()
  grass.setAttribute('position',new T.Float32BufferAttribute(blades,3))
  grass.setAttribute('color',new T.Float32BufferAttribute(shades,3))
  grass.computeVertexNormals()
  return {geometry,grass}
}

// Rasterize the surface once in XZ for vertex AO and plant placement.
function skyline(positions:number[], indices:number[]) {
  const width = 640, height = 864, field = new Float32Array(width*height)
  const sx=(x:number)=>(x+78)*7, sz=(z:number)=>(z+145)*7
  for(let k=0;k<indices.length;k+=3){
    const a=3*indices[k],b=3*indices[k+1],c=3*indices[k+2]
    const x=sx(positions[a]), z=sz(positions[a+2])
    const x1=sx(positions[b]),z1=sz(positions[b+2]),x2=sx(positions[c]),z2=sz(positions[c+2])
    const dx1=x1-x,dz1=z1-z,dx2=x2-x,dz2=z2-z
    const det=dx1*dz2-dx2*dz1
    if(det>=0) continue
    for(let j=Math.ceil(min(z,z1,z2));j<=max(z,z1,z2);j++) {
      for(let i=Math.ceil(min(x,x1,x2));i<=max(x,x1,x2);i++) {
        const u=((i-x)*dz2-(j-z)*dx2)/det, v=((j-z)*dx1-(i-x)*dz1)/det
        if(u<0 || v<0 || u+v>1) continue
        const y = (1-u-v)*positions[a+1]+u*positions[b+1]+v*positions[c+1]
        const idx=i+j*width
        if(y>field[idx]) field[idx]=y
      }
    }
  }
  return (x:number,z:number) => field[Math.round(sx(x))+Math.round(sz(z))*width] ?? 0
}
