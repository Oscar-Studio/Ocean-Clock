import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const {sin,cos,PI} = Math
const V=T.Vector3
const tau=2*PI
const ivory=0xeee8d8, lead=0x343a39, iron=0x222b2c, sill=0xd1c9b9, oxide=0x972d21, garnet=0x762118, granite=0x716b60
const polar=(a:number,r:number,y:number) => new V(sin(a)*r,y,cos(a)*r)
const up = new V(0,1,0)

// Batch parts sharing the same coating into one indexed draw, retaining each
// piece's tint. All dimensions are metres above sea level.
export function lighthouse(q: number, plaster:T.MeshStandardMaterial, metal:T.MeshStandardMaterial, masonry:T.MeshStandardMaterial) {
  const group = new T.Group()
  group.name='West skerry light'
  group.position.set(-32,0,-112)
  const parts = new Map<T.Material,T.BufferGeometry[]>()
  const panes = new T.MeshStandardMaterial({vertexColors:true,roughness:.17,metalness:.33,emissive:0xff973b})
  const glazing = new T.MeshStandardMaterial({
    vertexColors:true,roughness:.07,metalness:.28,transparent:true,opacity:.31,
    depthWrite:false,emissive:0xffaa58
  })
  const optic = new T.MeshStandardMaterial({vertexColors:true,metalness:.38,roughness:.22,emissive:0xffb75a})
  const wick = new T.MeshStandardMaterial({vertexColors:true,roughness:.18,emissive:0xffe6a5})
  const radial = [36,64,88,128][q]
  const tubeRadial = [5,7,10,14][q]

  function add(g:T.BufferGeometry, material:T.Material, tint:number) {
    const colors = new Float32Array(g.getAttribute('position').count * 3)
    const color = new T.Color(tint)
    for(let i=0;i<colors.length;i+=3) color.toArray(colors,i)
    g.setAttribute('color',new T.BufferAttribute(colors,3))
    if(!parts.has(material)) parts.set(material,[])
    parts.get(material)!.push(g)
  }
  function pipe(a:T.Vector3,b:T.Vector3,r:number,tint=iron,material:T.Material=metal) {
    const d = b.clone().sub(a)
    const g = new T.CylinderGeometry(r,r,d.length(),tubeRadial)
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(up,d.normalize()))
    g.translate((a.x+b.x)*.5,(a.y+b.y)*.5,(a.z+b.z)*.5)
    add(g,material,tint)
  }
  function ring(y:number,r:number,thickness:number,tint:number,material:T.Material=metal) {
    add(new T.TorusGeometry(r,thickness,tubeRadial,radial).rotateX(PI*.5).translate(0,y,0),material,tint)
  }
  function box(a:number,r:number,y:number,sx:number,sy:number,sz:number,tint:number,material:T.Material=metal, offset=0) {
    add(new T.BoxGeometry(sx,sy,sz).translate(offset,y,r).rotateY(a),material,tint)
  }
  function drum(lo:number,hi:number,r0:number,r1:number,tint:number,material:T.Material=plaster,segments=radial) {
    const g = new T.CylinderGeometry(r1,r0,hi-lo,segments).translate(0,(hi+lo)*.5,0)
    add(g,material,tint)
  }
  function turned(profile:number[][], tint:number, material:T.Material=metal) {
    add(new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),radial),material,tint)
  }

  // Retaining courses, capstone and granite plinth.
  drum(3.65,7.4,6.25,5.48,granite,masonry)
  for(let row=0;row<5;row++) {
    const y=5.1+.46*row
    const r=6.25-.205*(y-3.65)
    for(let i=0;i<28;i++) {
      const a=(i+row*.5)*tau/28
      const tint = [0x938471,0x81776a,0x969083,0x756f68,0x9b9282][(row*31+i*7+i*row)%5]
      box(a,r-.17,y,r*.219,.434,.525,tint,masonry)
    }
  }
  drum(7.29,7.55,5.79,5.75,0xaea698,masonry)
  drum(7.55,8.4,4.47,4.32,granite,masonry)
  drum(8.4,8.61,4.39,4.14,sill,masonry)
  // The band is painted directly on the taper. A very shallow change in
  // slope between the lower and upper courses softens the shaft silhouette.
  const radius=(y:number) => 4.14 - Math.min(7,y-8.6)*.094-Math.max(0,y-15.6)*.066
  const stripe=0xb5402c
  const sections = [[8.61,12.905,ivory],[14.635,15.6,ivory],[15.6,18.3,ivory],
    [18.3,19.735,stripe],[21.265,22.85,stripe],[22.85,23.66,ivory],[24.98,26.71,ivory]]
  for(const [a,b,tint] of sections) drum(a,b,radius(a),radius(b),tint)
  ring(12.13,radius(12.13),.069,sill,plaster)
  ring(25.78,radius(25.78),.097,sill,plaster)
  turned([[2.72,26.38],[2.91,26.61],[2.93,26.84],[3.21,27.23],[3.89,27.54],[4.05,27.65]],sill,plaster)

  function railing(y:number,r:number,start:number,end:number,n:number,thickness:number) {
    for(let j=0;j<=n;j++) {
      const a=start+(end-start)*j/n
      const b=start+(end-start)*(j+1)/n
      pipe(polar(a,r,y),polar(a,r,y+1.09),thickness)
      if(j===n) break
      for(const h of [.48,1.06]) pipe(polar(a,r,y+h),polar(b,r,y+h),thickness*(h<1?.73:1.16))
    }
  }
  // Access steps with embedded footings and angled handrails.
  const entrance=.728
  for(let i=0;i<12;i++) {
    const r=5.7+.37*i, y=7.55-.18*i
    box(entrance,r,y-.9,2.46,1.8,.395,granite,masonry)
    box(entrance,r,y-.052,2.52,.104,.428,sill,masonry)
  }
  for (const side of [-1,1]) {
    const at=(i:number,h:number) => polar(entrance,5.7+.37*i,7.55-.18*i+h)
      .add(polar(entrance+PI*.5,side*1.15,0))
    for (let i=0;i<=12;i+=3) pipe(at(i,-.26),at(i,1),.049)
    for (const h of [.49,1]) pipe(at(0,h),at(12,h),.046)
  }
  railing(7.55,5.52,entrance+.24,entrance+tau-.24,26,.044)

  // Glazing and mullions sit in actual openings cut between tapered shell
  // segments, behind the face of the tower and the projecting sill.
  function windows(y:number,w:number,h:number) {
    const r=radius(y)
    const lo=y-h*.5, hi=y+h*.5
    const apertures=[.66,PI-.66,PI+.66,tau-.66]
    const gap=Math.asin(w/(2*r))
    for (let i=0;i<apertures.length;i++) {
      const a=apertures[i], next=i===3 ? apertures[0]+tau : apertures[i+1]
      const length=next-a-2*gap
      const arc = new T.CylinderGeometry(radius(hi+.015),radius(lo-.015),h+.03,Math.ceil(radial*length/tau),1,true,a+gap,length)
      add(arc.translate(0,y,0),plaster,y===20.5?stripe:ivory)
      box(a,r-.32,y,w+.17,h+.14,.13,0x111b1e)
      box(a,r-.167,y,w-.042,h-.045,.038,0x224252,panes)
      for(const side of [-1,1]) {
        box(a,r-.061,y,.154,h+.08,.453,0xc5b49a,masonry,side*w*.526)
        box(a,r-.11,y,.059,h,.059,lead,metal,side*w*.41)
        box(a,r-.107,y+side*.245,w-.12,.049,.06,lead)
      }
      box(a,r-.107,y,.044,h,.055,lead)
      box(a,r-.082,hi-.012,w+.22,.16,.4,ivory,masonry)
      box(a,r+.068,hi+.09,w+.38,.094,.201,sill,masonry)
      box(a,r+.056,lo-.01,w+.42,.145,.541,sill,masonry)
      box(a,r+.12,lo-.135,w+.26,.101,.214,0x746c5f,masonry)
    }
  }
  windows(13.77,1.08,1.73)
  windows(20.5,1.01,1.53)
  windows(24.32,.91,1.32)

  // Boarded door, masonry surround, fanlight and weather hood.
  const r=4.32, h=8.85
  box(entrance,r-.043,h,1.89,2.82,.532,0x655950,masonry)
  for (const j of [-1,1]) {
    box(entrance,r+.135,h,.21,2.8,.42,sill,masonry,j*.862)
    box(entrance,r+.196,h,.079,2.63,.132,lead,metal,j*.74)
    box(entrance,r+.245,h,.153,.336,.125,ivory,masonry,j*.873)
    box(entrance,r+.273,h+j*.98,1.25,.089,.059,lead)
  }
  for(let j=-3;j<=3;j++) box(entrance,r+.229,h,.193,2.54,.053,oxide,metal,j*.201)
  box(entrance,r+.324,h+.08,.083,.23,.063,0xdaa859,metal,.56)
  box(entrance,r+.107,10.19,1.88,.151,.51,sill,masonry)
  box(entrance,r-.049,10.47,1.65,.54,.344,0x342624)
  box(entrance,r+.133,10.47,1.41,.383,.086,0x203440,panes)
  for(let j=-1;j<=1;j++)box(entrance,r+.172,10.47,.041,.42,.045,lead,metal,j*.379)
  box(entrance,r+.131,10.77,2.12,.178,.684,sill,masonry)
  box(entrance,r+.171,10.92,2.26,.113,.747,ivory,masonry)
  box(entrance,r+.128,11.2,.349,.445,.517,iron)
  box(entrance,r+.399,11.21,.23,.282,.102,0xffe09e,panes)

  // Down conductor secured to the weather side of the wall.
  const conduit = -1.034
  for(const [lo,hi] of [[8.62,15.6],[15.6,26.55]]) {
    pipe(polar(conduit,radius(lo)+.13,lo),polar(conduit,radius(hi)+.13,hi),.034,0x594b40)
    for(let y=lo;y<hi;y+=2.58) box(conduit,radius(y)+.068,y,.154,.072,.238,iron)
  }
  // Braced gallery, iron toe board, handrail and lantern base.
  for(let i=0;i<18;i++) {
    const a=i*tau/18
    pipe(polar(a,2.74,25.88),polar(a,4.03,27.63),.088)
    box(a,2.779,26.17,.247,.79,.31,iron)
  }
  drum(27.56,27.94,4.21,4.21,iron,metal)
  drum(27.94,28.07,4.26,4.26,lead,metal)
  railing(28.07,4.12,0,tau,24,.055)
  drum(28.07,29.62,2.26,2.18,garnet,metal)
  for(const y of [28.14,29.47,29.63]) ring(y,2.25,.103,iron)
  for(let i=0;i<16;i++) box(tau*i/16,2.23,28.84,.073,1.41,.107,iron)
  box(.63,2.24,28.87,.742,1.51,.103,lead)
  drum(29.63,32.38,2.19,2.19,0x7daab5,glazing,16)
  for(let i=0;i<16;i++) {
    const a=i*tau/16
    pipe(polar(a,2.2,29.63),polar(a,2.2,32.42),i%2?.041:.078)
    if(q>0) pipe(polar(a,2.194,29.63),polar(a+tau/16,2.194,30.21),.022,lead)
  }
  for(const y of [30.21,31.9]) ring(y,2.19,.046,lead)

  // Brass pedestal, central optic, rotating brass cage and Fresnel rings.
  drum(29.69,30.17,.52,.33,0x7d673a,metal)
  drum(30.17,31.87,.78,.78,0xb7e6d1,optic)
  drum(30.48,31.61,.81,.81,0xfff3b2,wick)
  const ridges=[9,14,21,29][q]
  for(let i=0;i<ridges;i++){
    const d=i/(ridges-1)-.5
    ring(31+1.83*d,1.15-.48*d*d,.083,i%2 ? 0xd1e8c9 : 0xfad89d,optic)
  }
  ring(30.01,1.18,.084,0x98743e)
  ring(32,1.18,.084,0x98743e)
  const cage = new T.Group()
  const ribMaterial=new T.MeshStandardMaterial({color:0xa3783c,metalness:.64,roughness:.25})
  const ribs = [1,-1].map(side =>new T.CylinderGeometry(.067,.067,2.04,tubeRadial).translate(side*1.24,31,0))
  cage.add(new T.Mesh(mergeGeometries(ribs),ribMaterial))
  group.add(cage)

  // Stepped cornice, seamed copper dome, vent ball and lightning conductor.
  drum(32.32,32.59,2.38,2.55,iron,metal)
  ring(32.6,2.56,.109,lead)
  const dome=[[2.61,32.65],[2.32,32.8],[2.19,33.13],[1.92,33.47],[1.51,33.74],[.96,33.97],[.41,34.13],[0,34.15]]
  turned(dome,oxide)
  for(let i=0;i<12;i++) {
    const a=i*tau/12
    for(let j=1;j<dome.length;j++) {
      const [r0,y0]=dome[j-1], [r1,y1]=dome[j]
      pipe(polar(a,r0,y0),polar(a,r1,y1),.041,garnet)
    }
  }
  drum(34.04,34.43,.38,.32,lead,metal)
  add(new T.SphereGeometry(.346,20,12).translate(0,34.52,0),metal,0x95714a)
  drum(34.74,36.36,.085,.019,iron,metal)
  pipe(new V(-.29,35.38,0),new V(.28,35.38,0),.032)
  for(const [mat,list] of parts) {
    const mesh = new T.Mesh(mergeGeometries(list),mat)
    mesh.receiveShadow=mat!==glazing
    mesh.castShadow=mat!==glazing
    group.add(mesh)
  }
  parts.clear()

  const observer = new V(.27,-.17,.95).normalize()
  function update(beacon:number,dir:T.Vector3,wet:number) {
    cage.rotation.y=Math.atan2(dir.x,dir.z)
    const glare = Math.pow(Math.max(0,dir.dot(observer)),16)
    panes.emissiveIntensity = beacon*.88
    glazing.emissiveIntensity = beacon*(.44+glare*.53)
    optic.emissiveIntensity = beacon*(2.3+glare*3.5)
    wick.emissiveIntensity = beacon*(6+glare*32)
    masonry.roughness=.86-.48*wet
    masonry.color.setScalar(1-wet*.38)
    metal.roughness=.54-.23*wet
  }
  return {group, update}
}
