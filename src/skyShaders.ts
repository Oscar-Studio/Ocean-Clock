export const screen = /* glsl */ `
out vec2 coord;
void main(){
  coord = uv;
  gl_Position = vec4(position.xy,0.,1.);
}`

const common = /* glsl */ `
precision highp sampler3D;
in vec2 coord;
out vec4 outColor;
uniform sampler3D noiseTex;
uniform vec3 axisX, axisY, axisZ, sunDir, moonDir, skyIrr, horizon, strike;
uniform vec2 weatherFlow, wind, invView;
uniform float cloud, low, middle, high, thick, fog, rain, day, flash, moonPhase, growth;

const vec2 region = vec2(.46, .54);
float sq(float x) {return x*x;}
float sat(float x){return clamp(x,0.,1.);}
float n(vec3 p) { return textureLod(noiseTex,p,0.).r; }
float cell(vec3 p) {return textureLod(noiseTex,p,0.).g; }
vec3 ray(vec2 uv) {
  vec2 ndc = 2.*uv-1.;
  return normalize(axisZ + axisX*ndc.x + axisY*ndc.y);
}
float cover() {return smoothstep(.36,1., cloud*.72 + low*.28);}
float sunset() {return smoothstep(-.096,-.003,sunDir.y)*(1.-smoothstep(.015,.21,sunDir.y));}
float nightLight() {return (.5-.5*cos(moonPhase))*(1.-day);}
float transmission() {return (1.-.985*cover())*(1.-.92*fog);}
float flashField(vec3 d) {
  vec3 dir = normalize(strike + vec3(.0001,.125,0.));
  float off = max(1.-dot(dir,d),0.);
  return flash*(.08 + 2.3*exp(-off*39.) + 2.9*exp(-off*126.));
}
// Differential scattering by haze droplets. Normalized to unit average.
float mie(float cosine, float g){
  float d = max(.0001,1.+g*g-2.*g*cosine);
  return (1.-g*g)/(d*sqrt(d));
}
`

export const clouds = common + /* glsl */ `
uniform sampler2D history;
uniform vec2 drift;
uniform mat4 previous;
uniform float jitter, historyMix;
float hash21(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(.1031,.103,.0973));
  q += dot(q, q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}

float base, depth, threshold;
vec3 origin;
vec3 worldToCloud(vec3 p) {
  p.xz -= weatherFlow;
  p.y -= base;
  return p;
}
// Distances in km. Weather cells carry a lower deck of rounded cumulus,
// stretched vertically as the column moistens into thunderheads.
float density(vec3 p, bool detail) {
  float h = p.y/depth;
  if (h <= 0. || h >= 1.) return 0.;
  vec3 q = p*vec3(.118,.128,.118)+origin;
  q.xz += vec2(-.022,.014)*h;
  q.xz += ((p.xz+weatherFlow)*.118+origin.xz)*.86*rain;
  float map = n(vec3(q.xz*.293, .12+growth*.24));
  h += (.18+.57*thick*thick)*(map-.52);
  float dome = smoothstep(.18,1.,h);
  float profile = .37*(1.-smoothstep(-.04,.18,h))+.41*dome;
  float shape = n(q) + .66*(map-.5) - profile - threshold;
  if (shape < -.105) return 0.;
  if (detail) {
    vec3 r = q.zxy*3.87 + vec3(.215,-growth,0.);
    shape += .34*(cell(r)-.5);
    #if QUALITY >= 1
      shape += .141*(cell(q*12.35 - vec3(.0,growth*2.8,.24))-.5);
    #endif
    #if QUALITY >= 2
      shape += .065*(cell(q*31.21)-.5);
    #endif
  }
  float fade = smoothstep(0.,.096,p.y/depth)*(1.-smoothstep(.8,1.,h));
  return max(0.,shape)*fade*(64.+34.*thick);
}
// Geometrically spaced samples toward the light. The second, broad lobe
// approximates higher order scattering in the interior of a cloud.
float visibility(vec3 p, vec3 light, float rho, float seed) {
  float optical = 0.;
  float stepLen = 0.17;
  #if SHADOW > 3
    stepLen = 0.085;
  #endif
  p += light*(.014+seed*.035);
  for(int i=0; i<SHADOW; ++i) {
    p += light*stepLen;
    optical += density(p,false)*stepLen*1.42;
    stepLen *= 1.83;
    if (p.y>depth || optical>14.) break;
  }
  return optical+.083*rho;
}
// Thinner, faster altocumulus deck, kilometres above the cumulus.
// Vertical shear and a distinct wind speed keep the two layers independent.
vec4 midDeck(vec3 d, vec3 beam, vec3 sky, vec3 air, float mu, float seed) {
  vec4 col = vec4(0.,0.,0.,1.);
  #if MIDSTEPS > 0
  if (d.y<.071 || middle<.005) return col;
  float ds = (.42+.35*middle)/(d.y*float(MIDSTEPS));
  float t = 3.86/d.y+seed*ds;
  vec3 p = d*t;
  p.xz -= weatherFlow*1.56;
  float amount = .72 - .36*middle;
  float aerial = smoothstep(.071,.205,d.y)*exp(-t*(.016+fog*.063));
  for (int i=0;i<MIDSTEPS;++i) {
    float h = (float(i)+seed)/float(MIDSTEPS);
    vec3 q = p.zyx*vec3(.044,.212,.133) + vec3(growth,.27,-.15*h);
    float cloudlet = n(q)+.28*(cell(q*3.4)-.5)-.31*sq(2.*h-1.);
    float rho = max(.0,cloudlet-amount)*10.;
    if (rho>.0001){
      vec3 light = sky*1.32+beam*((.58+.32*mu)*exp(-rho*.61)+.17);
      float through = exp(-ds*rho);
      col.rgb += mix(air,light,aerial)*(1.-through)*col.a;
      col.a *= through;
    }
    p += d*ds;
  }
  #endif
  return col;
}

void configure(float e, float cv, float rainMix) {
  base = mix(1.08,.51,rainMix);
  depth = .64 + 2.12*thick;
  float coverage = cloud*.64+low*.36;
  threshold = .84-.50*coverage+.063*cv+.055*rain;
  threshold += (1.-smoothstep(.06,.26,coverage))*.094;
  threshold += .069*(1.-smoothstep(-.22,-.02,e))*(1.-cv);
  origin = vec3(.176,.28-growth,.423);
}
vec4 integrate(vec3 d, float seed) {
  vec4 col = vec4(0.,0.,0.,1.);
  if(d.y < .003 || cloud < .001) return col;
  float e = sunDir.y;
  float cv = cover();
  float rainMix = sat(cv*thick+rain*.16);
  configure(e,cv,rainMix);
  // Limit integration beyond the marine haze; far clouds merge into air.
  float start = base/d.y;
  float stop = min(38.,(base+depth)/d.y);
  if(start>=stop) return col;
  float ds = (stop-start)/float(STEPS);
  vec3 p = worldToCloud(d*(start+ds*seed));
  vec3 sun = normalize(vec3(sunDir.x,max(sunDir.y,.055),sunDir.z));
  vec3 light = normalize(mix(moonDir,sun,smoothstep(-.14,-.04,e)));
  float mu = dot(d,light);
  float scatter = .44 + .23*mie(mu,.5) + .022*mie(mu,.83);
  float golden = sunset();
  float warm = pow(1.-smoothstep(.055,.36,e),1.7);
  float on = smoothstep(-.126,-.008,e);
  float lit = (.94-.49*cv)*(1.-.51*fog);
  vec3 beam = mix(vec3(1.25,1.23,1.19),vec3(1.62,.322,.042),warm);
  beam *= on*(1.-.58*(1.-smoothstep(-.11,-.02,e)));
  beam += vec3(.036,.058,.088)*nightLight();
  beam *= lit;
  float facing = pow(max(0.,mu),5.);
  beam *= 1.-warm*(1.-facing)*vec3(.42,.56,.27);
  vec3 sky = skyIrr*mix(.092,.044,rainMix);
  sky += (1.-day)*cv*vec3(.008,.015,.023);
  sky *= 1.-.52*golden;
  sky += vec3(.008,.0,.047)*golden*(1.-cv);
  vec3 lightning = vec3(.41,.53,1.)*flashField(d);
  vec3 air = mix(horizon,skyIrr*vec3(.12,.22,.38),smoothstep(.03,.28,d.y)*.86*(1.-cv));
  air += vec3(.75,.168,.011)*golden*transmission()*exp(-12.*max(0.,1.-dot(d,sunDir)));
  float extinction = (.018 + .061*fog);
  float endFade = smoothstep(.013,.076,d.y);
  for(int i=0;i<STEPS;i++){
    float rho = density(p,true);
    if(rho>.002){
      float h = p.y/depth;
      float od = visibility(p,light,rho,seed);
      od += rain*max(0.,n(p*.37)-.5)*13.;
      float direct = exp(-od*1.07);
      float multi = exp(-od*.245);
      vec3 incident = sky*(.62+.96*h+.51*multi);
      incident += beam*(scatter*direct+.115*multi)*(1.-.68*rainMix);
      incident *= mix(vec3(1.),vec3(.72,.88,1.04),cv);
      incident *= 1.+rain*(n(p*.31)-.5)*1.32;
      incident += (1.-day)*cv*vec3(.023,.036,.055)*multi;
      incident += lightning*(.018+multi*.28+.030*n(p*1.4));
      float dist = length(p.xz+weatherFlow);
      float clear = exp(-dist*extinction)*endFade;
      incident = mix(air,incident,clear);
      float visible = exp(-rho*ds);
      col.rgb += incident*((1.-visible)*col.a);
      col.a *= visible;
      if(col.a<.006) break;
    }
    p += d*ds;
  }
  if(col.a>.012){
    vec4 mid = midDeck(d,beam,sky,air,mu,seed);
    col.rgb += mid.rgb*col.a;
    col.a *= mid.a;
  }
  // In-scattering in the column below the cloud base, attenuated by sampled
  // cloud shadows at the light-facing side of the layer.
  #if SHAFTS > 0
  if(e>.01 && e<.54 && d.y>.019) {
    float shaft = 0.;
    float lengthKm = min(start,12.);
    for(int i=0;i<SHAFTS;++i) {
      vec3 rayPos = d*((float(i)+seed)*lengthKm/float(SHAFTS));
      vec3 q = worldToCloud(rayPos + sun*((base+.21*depth-rayPos.y)/sun.y));
      shaft += exp(-.89*density(q,false));
    }
    col.rgb += beam*(shaft/float(SHAFTS)-.62)*.0036*mie(mu,.62)*lengthKm
      * smoothstep(.01,.13,e)*(1.-smoothstep(.32,.54,e))*endFade;
  }
  #endif
  return mix(vec4(0.,0.,0.,1.),col,smoothstep(.005,.096,cloud)*smoothstep(.019,.072,d.y));
}
#ifdef SHADOW_MAP
// Integrated light transmission at the sea surface. Coordinates span
// x=[-1600,1600], z=[-2300,900] metres, shared by land and ocean.
void main(){
  float cv = cover();
  configure(sunDir.y, cv, sat(cv*thick+rain*.16));
  vec3 source = normalize(mix(moonDir,sunDir,smoothstep(-.088,.052,sunDir.y)));
  float elevation = max(.042,source.y);
  vec3 point = vec3(coord.x-.5,0.,coord.y-.5)*3.2 - vec3(0.,0.,.7);
  float ds = depth/(float(SHADOW_MAP)*elevation);
  vec3 p = worldToCloud(point+source*(base/elevation+.5*ds));
  float optical = 0.;
  for (int i=0; i<SHADOW_MAP; ++i) {
    optical += density(p, QUALITY>0)*ds;
    if(optical>9.) break;
    p += source*ds;
  }
  vec2 uv = abs(coord-.5);
  float detail = (1.-smoothstep(.41,.499,max(uv.x,uv.y))) * smoothstep(.043,.20,elevation);
  float blocked = mix(cloud,1.-exp(-.52*optical),detail)*smoothstep(.002,.14,cloud);
  outColor = vec4(1.-.56*blocked,0.,0.,1.);
}
#else
void main() {
  vec3 d = ray(vec2(coord.x,region.x+region.y*coord.y));
  float seed = fract(dot(gl_FragCoord.xy,vec2(.754878,.56984))+.35*hash21(gl_FragCoord.xy)+jitter);
  vec4 radiance = integrate(d,seed);
  #if QUALITY < 2
    // Two stratified sets on first exposure and during discontinuous flashes,
    // when the reprojected image cannot be used for antialiasing.
    if(historyMix<.02) radiance = .5*(radiance+integrate(d,fract(seed+.5)));
  #endif
  if(historyMix>.001 && d.y>.003 && cloud>.001){
    vec4 old = previous*vec4(d*(base+.24*depth)/d.y-vec3(drift.x,0.,drift.y),0.);
    vec2 uv = .5+.5*old.xy/old.w;
    uv.y = (uv.y-region.x)/region.y;
    if(all(greaterThan(uv,vec2(0.)))&&all(lessThan(uv,vec2(1.)))){
      radiance = mix(radiance, texture(history,uv), historyMix);
    }
  }
  outColor = radiance;
}
#endif`

export const atmosphere = common + /* glsl */ `
uniform sampler2D layer;
vec3 random3(vec2 p) {
  vec3 q = fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xxy+q.yzz)*q.zyx);
}
vec3 stars(vec2 uv, float scale, float size, float limit,float px) {
  vec2 loc = uv*scale;
  vec3 r = random3(floor(loc));
  vec2 dp = (fract(loc)-mix(vec2(.16),vec2(.84),r.xy))/scale;
  float t = dot(dp,dp)/sq(px*size);
  float lum = smoothstep(limit,1.,r.z);
  vec3 tint = mix(vec3(.58,.74,1.),vec3(1.,.87,.69),r.x);
  return tint*lum*(exp(-t)+.08*exp(-.096*t));
}
vec3 universe(vec3 d, float px) {
  // A sidereal rotation of star coordinates projected on a sphere.
  float az = atan(d.x,-d.z);
  vec2 uv = vec2(az,asin(d.y));
  uv += vec2(moonDir.x,.12*moonDir.y)*.5;
  vec3 star = stars(uv,69.,.65,.884,px)*.67;
  star += stars(uv,149.,.49,.83,px)*.21;
  star += stars(uv,28.,.94,.911,px)*1.31;
  // Stellar dust, mottled bright patches and absorption lanes in the disk.
  vec2 local = mat2(.882,.471,-.471,.882)*uv;
  float puff = n(vec3(uv*1.83,.2));
  float belt = exp(-sq((local.x+.21+.09*puff)*6.7));
  float dust = .21 + .77*n(vec3(uv*4.,.46))+.3*n(vec3(uv*18.,.5));
  star += (vec3(.022,.033,.053)*dust*max(.0,puff-.28)+stars(uv,327.,.35,.5,px)*.052)
          *belt*(1.-nightLight()*.88);
  return star * smoothstep(.02,.162,d.y);
}
vec3 moon(vec3 d, float px, vec3 star) {
  vec3 side = normalize(cross(moonDir,vec3(0.,1.,0.)));
  vec3 up = cross(side,moonDir);
  vec2 p = vec2(dot(d,side),dot(d,up))/.0119;
  float r = length(p);
  float alpha = 1.-smoothstep(1.-px*54.,1.+px*54.,r);
  vec3 normal = vec3(p,sqrt(max(0.,1.-r*r)));
  vec3 l = vec3(sin(moonPhase)*.957,sin(moonPhase)*.29,-cos(moonPhase));
  float shade = max(dot(normal,l),0.);
  float maria = smoothstep(.25,.64,n(vec3(p*.385,.43)));
  float albedo = .16+.57*maria+.23*n(vec3(p*1.28,.083))+.1*cell(vec3(p*3.4,.36));
  vec3 disk = vec3(.93,.942,.96)*(albedo*pow(shade,.54)*2.36+.004)*alpha;
  vec3 halo = vec3(.065,.108,.19)*(exp(-.26*r)+exp(-1.2*r)*2.3)*nightLight();
  return halo + disk + star*(1.-alpha);
}
// Distant cumulus bank. Beyond the marched volume, the air column is much
// longer than a cloud is thick; approximate the last ranks as two thin shells.
vec3 bank(vec3 d, vec3 sky, float golden, float mu) {
  float h=max(0.,d.y);
  if(h>.123 || cloud<.01) return sky;
  float amount = min(1.,cloud*2.1);
  vec2 travel = weatherFlow/44.;
  float az = atan(d.x,-d.z);
  float warm = golden*transmission();
  for(int i=0;i<2;++i) {
    float f = float(i);
    float center = .015+.023*f;
    vec3 q=vec3(az-travel.x, h*3.1, .34+growth*.13+travel.y+.583*az);
    q.xy *= 1.72-.73*f;
    q += vec3(.284,.67,.76)*f;
    float depth = n(q) + .32*(cell(q*3.7)-.5) + .17*(n(q*8.)-.5);
    float profile = sq((h-center)/(center*1.13));
    float density = smoothstep(.375,.71,depth-.31*profile);
    density *= smoothstep(.0,center*.81,h);
    float shade = smoothstep(.06,.86,h/center-depth);
    vec3 color = horizon*mix(vec3(.24,.39,.54),vec3(1.24,1.18,1.2),shade);
    color += vec3(.72,.19,.026)*pow(max(.0,mu),16.)*warm;
    sky = mix(sky,color,amount*density*(.47+.165*f)*(1.-fog*.73));
  }
  return sky;
}
vec3 clearSky(vec3 d) {
  float mu = dot(d,sunDir);
  float e = sunDir.y;
  float h = max(d.y,.0);
  float golden = sunset();
  float blueHour = smoothstep(-.18,-.08,e)*(1.-smoothstep(-.075,.025,e));
  float cloudBlock = cover();
  float daylight = smoothstep(-.095,.13,e);
  float edge = sat(.38+.62*mu);
  // Optical column through the troposphere, softened towards the tangent.
  float airMass = inversesqrt(h*h+.0019);
  vec3 opticalDepth = vec3(.012,.064,.22)*airMass;
  vec3 rayleigh = (1.-exp(-opticalDepth))*(.88+.24*mu*mu);
  vec3 sunTint = mix(vec3(1.,.429,.146),vec3(1.,.96,.9),smoothstep(.0,.29,e));
  vec3 haze = sunTint*(.016+.036*fog)*mie(mu,.73)*(1.-exp(-airMass*.187));
  vec3 dayColor = (rayleigh + haze)*mix(1.,.33,cloudBlock*thick);
  vec3 night = vec3(.0017,.0048,.0158) + vec3(.003,.006,.011)*nightLight();
  night += vec3(.012,.028,.102)*blueHour*edge;
  vec3 radiance = mix(night,dayColor,daylight);
  vec3 dusk = mix(vec3(.023,.042,.154),vec3(.97,.177,.037),exp(-h*13.8));
  dusk += vec3(2.38,1.028,.127)*exp(-h*15.)*pow(max(0.,mu),13.);
  radiance = mix(radiance,dusk, golden*(.78+.22*edge)*(1.-cloudBlock));
  radiance = mix(radiance,horizon*.79,sat(cloudBlock*.89+fog*.31));
  float sunDistance = length(d-sunDir);
  float screenDistance = length(d.xy/d.z - sunDir.xy/sunDir.z);
  float px = length(axisY)*2.*invView.y;
  vec3 discTint = mix(vec3(1.,.26,.029),vec3(1.,.976,.866),smoothstep(.018,.168,e));
  float t = transmission();
  vec3 solar = discTint*t*(14.*(1.-smoothstep(.0106-px,.0106+px,screenDistance))+
     .215*exp(-sunDistance*6.)/(.028+sunDistance*4.)+.076*exp(-.38*sunDistance*sunDistance/.002));
  solar *= smoothstep(-.05,-.004,e);
  if(e<-.025){
    float view = 1.-smoothstep(-.168,-.025,e);
    radiance += moon(d,px,universe(d,px))*view*t;
  }
  // A higher, sheared layer of ice fibres above the cumulus.
  vec2 cirrus = d.xz * (5./(h+.114)) - weatherFlow*1.74;
  vec3 q = vec3(cirrus.x*.012+cirrus.y*.006,cirrus.y*.029+cirrus.x*.013,.41+growth*.106);
  q.x += .09*n(q.yzx*.48);
  float ice = .95*n(q)+.32*n(q*2.74)+.17*cell(q*7.8);
  ice = smoothstep(1.015-.49*high,1.43-.49*high,ice)*smoothstep(.0,.19,high)*.36*smoothstep(.04,.22,h);
  vec3 iceColor = skyIrr*.86 + vec3(.66,.007,.04)*golden;
  radiance = mix(radiance,iceColor,ice*(1.-cloudBlock));
  float edgeFade = 1.-exp(-h*(14.-fog*6.));
  return bank(d,mix(horizon,radiance,edgeFade),golden,mu)+solar;
}
// Rain shafts beyond the visible particle curtain. Perspective shear follows
// the wind component perpendicular to this ray, down from the cloud base.
vec3 shower(vec3 sky, vec3 d) {
  if(rain<.001 || d.y>.31) return sky;
  float az = atan(d.x,-d.z);
  vec2 crosswind = vec2(cos(az),sin(az));
  vec2 flow = weatherFlow;
  float amount = 0.;
  for(int i=0; i<2; ++i){
    float rank = float(i);
    float shear = .47*dot(wind,crosswind);
    vec3 q = vec3(az+shear*d.y, d.y*.63, rank*.23);
    q.xz -= flow*(.23-.114*rank);
    float veil = n(q*.65)+.29*(n(q*vec3(4.,1.,1.))-.5)+.16*(cell(q*vec3(9.,1.4,1.))- .5);
    amount += smoothstep(.25,.74,veil);
  }
  float reach = (1.-smoothstep(.018,.21,d.y))*(.75+.25*smoothstep(.0,.053,d.y));
  vec3 mist = horizon*mix(vec3(1.17,1.19,1.25),vec3(.091,.147,.23),amount*.5);
  return mix(sky,mist,reach*rain*.71);
}
void main(){
  vec3 d = ray(coord);
  vec3 result = horizon;
  if(d.y>-.012){
    vec2 uv = vec2(coord.x,(coord.y-region.x)/region.y);
    vec2 shift = (.5 + .43*flash) / vec2(textureSize(layer,0));
    vec4 c = .24 * texture(layer,uv);
    c += .19*(texture(layer,uv+shift)+texture(layer,uv-shift));
    shift.x = -shift.x;
    c += .19*(texture(layer,uv+shift)+texture(layer,uv-shift));
    result = shower(clearSky(d)*c.a+c.rgb,d);
    result += vec3(.38,.55,.97)*flashField(d)*(.038+.13*c.a);
  }
  outColor = vec4(max(result,vec3(.0001)),1.);
}`
