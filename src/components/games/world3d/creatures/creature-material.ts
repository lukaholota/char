import { DoubleSide, MeshDepthMaterial, MeshDistanceMaterial, MeshStandardMaterial, RGBADepthPacking, type IUniform, type WebGLProgramParametersWithUniforms } from "three";
import { HERO_FRAGMENT_PARS, HERO_PUT_FOG, HERO_PUT_LIGHT, HERO_READ_LIGHT, HERO_VERTEX_PARS, patchHeroMaterial } from "../hero/hero-shading";
import type { SharedUniforms } from "../world-material";

/// Тексели після кісток: основний, світлий, темний і теплий барвники, око, гола шкіра, ріг, настрій, спалах удару.
export const HERD_FACTS = 9;
/// Номери збігаються з scripts/world3d/creatures/pieces.py.
const MATTERS = { coat: 0, leather: 1, horn: 2, tooth: 3, gum: 4, eye: 5, membrane: 6, jelly: 7, scale: 8, keel: 9, skin: 10, shank: 11 } as const;
/// Затінок запечено в позі спокою: пахва, яку відкрив крок, без цієї межі світила б чорною плямою.
const COAT_SHADE_FLOOR = ".38";
/// Світло пробують за 35 см уздовж нормалі. Під черевом, що припало до землі, проба пірнала б у ґрунт і чорнила пахви.
const READ_LIGHT = HERO_READ_LIGHT.replaceAll("vWorldNormal*.35", "vec3(vWorldNormal.x,max(vWorldNormal.y,0.),vWorldNormal.z)*.35");
type HerdUniforms = Record<string, IUniform>;

const READ_ROW = /* glsl */ `
uniform highp sampler2D uRows; uniform float uStep; uniform float uBones; attribute float row; attribute vec4 bones; attribute vec4 weights;
vec4 bone0, bone1, bone2;
vec4 readRow(float at){ return texelFetch(uRows,ivec2(int(at+.5),int(row+.5)),0); }
void findBones(){ bone0=vec4(0.); bone1=vec4(0.); bone2=vec4(0.); float whole=dot(weights,vec4(1.));
  for(int k=0;k<4;k++){ float share=weights[k]/whole; if(share<=0.) continue; float at=bones[k]*3.; bone0+=readRow(at)*share; bone1+=readRow(at+1.)*share; bone2+=readRow(at+2.)*share; } }
vec3 turnBy(vec3 v){ return vec3(dot(bone0.xyz,v),dot(bone1.xyz,v),dot(bone2.xyz,v)); }
vec3 placeBy(vec3 p){ return turnBy(p)+vec3(bone0.w,bone1.w,bone2.w); }`;

const VERTEX_PARS = /* glsl */ `${HERO_VERTEX_PARS}${READ_ROW}
attribute vec4 dye; attribute vec4 facts; varying vec3 vPaint; varying vec3 vShadow; varying vec4 vRest; varying vec3 vRestNormal; flat varying vec3 vFlash;
vec3 mixDyes(){ vec3 main=readRow(uBones*3.).rgb, pale=readRow(uBones*3.+1.).rgb, dark=readRow(uBones*3.+2.).rgb, warm=readRow(uBones*3.+3.).rgb;
  vec3 paint=mix(main,warm,dye.z); paint=mix(paint,dark,dye.y); paint=mix(paint,pale,dye.x); return paint*(facts.z>7.5&&facts.z<9.5?1.02:.55+.9*dye.w); }`;

const PLACE = /* glsl */ `findBones(); vec3 restSpot=position*uStep; vec3 objectNormal=normalize(turnBy(normal));`;
const PUT_WORLD = /* glsl */ ` vFlash=readRow(uBones*3.+8.).rgb; transformed.y=max(transformed.y,readRow(uBones*3.+7.).z); vWorld=transformed; vWorldNormal=objectNormal; vRest=vec4(restSpot,facts.y/255.); vRestNormal=normal;`;

const FRAGMENT_PARS = /* glsl */ `${HERO_FRAGMENT_PARS}
uniform float uWet; varying vec3 vPaint; varying vec3 vShadow; varying vec4 vRest; varying vec3 vRestNormal; flat varying vec3 vFlash;
float hash3(vec3 p){ p=fract(p*.3183+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float noise3(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(hash3(i),hash3(i+vec3(1,0,0)),f.x),mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x),mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1,1,1)),f.x),f.y),f.z); }`;

/// Шум, розтягнутий уздовж росту: сусідні проби вздовж волосини зливаються в штрих.
const HIDE_PARS = /* glsl */ `varying vec3 vComb; float streak(vec3 p,vec3 way,float rate){ float sum=0.; for(int k=-2;k<=2;k++) sum+=noise3((p+way*float(k)*.95/rate)*rate); return clamp((sum*.2-.5)*2.3+.5,0.,1.); }
flat varying float vMatter; flat varying vec4 vEye; flat varying vec4 vEyeWay; flat varying vec4 vLeather; varying float vStation; flat varying float vMesh; flat varying float vRot;
vec3 bumpBy(vec3 n,vec2 rise){ vec3 dpx=dFdx(vWorld), dpy=dFdy(vWorld); vec3 r1=cross(dpy,n), r2=cross(n,dpx); float det=dot(dpx,r1); return normalize(abs(det)*n-sign(det)*(rise.x*r1+rise.y*r2)); }
float steepOf(float from,float to,float x){ float t=clamp((x-from)/(to-from),0.,1.); return 6.*t*(1.-t)/(to-from); }
/// Луски — обʼємні комірки: відстань до центру, до краю й випадковий номер луски.
vec3 cellWay, edgeWay;
vec3 findCells(vec3 p){ vec3 i=floor(p), f=fract(p); float a=9., b=9., id=0.; vec3 first, second; for(int z=-1;z<=1;z++) for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec3 g=vec3(x,y,z), c=i+g; float h=hash3(c+.37); vec3 o=vec3(h,fract(h*57.31),fract(h*113.7))*.56+.22; vec3 off=f-g-o; float d=length(off); if(d<a){ b=a; a=d; second=first; first=off/d; id=fract(h*31.7); } else if(d<b){ b=d; second=off/d; } } cellWay=first; edgeWay=second-first; return vec3(a,b-a,id); }
/// Великі пластини шукаються лише серед восьми найближчих центрів: утричі дешевше, а зрідка зрізаний край на них не видно.
vec3 findSlabs(vec3 p){ vec3 i=floor(p-.5), f=p-i; float a=9., b=9., id=0.; vec3 first, second; for(int z=0;z<=1;z++) for(int y=0;y<=1;y++) for(int x=0;x<=1;x++){ vec3 g=vec3(x,y,z), c=i+g; float h=hash3(c+.37); vec3 o=vec3(h,fract(h*57.31),fract(h*113.7))*.56+.22; vec3 off=f-g-o; float d=length(off); if(d<a){ b=a; a=d; second=first; first=off/d; id=fract(h*31.7); } else if(d<b){ b=d; second=off/d; } } cellWay=first; edgeWay=second-first; return vec3(a,b-a,id); }
/// Те, що зависло в драглях: бульки й каламуть на трьох глибинах уздовж погляду.
vec2 seeInside(vec3 p,vec3 way){ float cloud=0., bubbles=0.; for(int k=1;k<=4;k++){ vec3 q=p-way*float(k)*.035; cloud+=noise3(q*7.)*.25; vec3 cell=findCells(q*13.); float big=.03+.24*pow(clamp((cell.z-.5)*2.,0.,1.),2.5); bubbles=max(bubbles,(smoothstep(big+.035,big,cell.x)-.7*smoothstep(big*.95,big*.35,cell.x))*step(.5,cell.z)*(.85-float(k)*.17)); } return vec2(cloud,bubbles); }`;

/// Шкіра, ріг, зуби, ясна й очі: колір приходить із вершин, дрібний рельєф рахується від точки спокою і не пливе.
/// На краю тонкого трикутника згладжування бере змінну поза його межами: без обмеження барвник дає там кольорову іскру.
const READ_HIDE = /* glsl */ `${READ_LIGHT}
  vec3 at=vRest.xyz; int matter=int(vMatter+.5); float bare=vRest.w; float cavity=clamp(vShadow.x,matter==0?${COAT_SHADE_FLOOR}:0.,1.); vec3 dyed=clamp(vPaint,0.,1.3); float rough=.86, relief=0., gleam=0., thin=0.; vec2 rise=vec2(0.); vec3 atX=dFdx(at), atY=dFdy(at); vec3 paint=dyed; vec3 seen=normalize(cameraPosition-vWorld);
  float near=smoothstep(14.,3.,length(cameraPosition-vWorld)); float grain=noise3(at*130.), cloud=noise3(at*19.);
  if(matter==${MATTERS.coat}){ vec3 way=normalize(vComb); float tuft=streak(at,way,150.); float hair=near>.02?mix(.5,streak(at,way,620.),near):.5; vec3 fur=paint*(.72+.24*tuft+.34*hair); float skin=smoothstep(.35,.8,bare);
    paint=mix(fur,vLeather.rgb*(.72+.4*cloud+.25*grain),skin); rough=mix(.92,vLeather.a,skin); relief=mix(tuft*.0009+hair*.0004,grain*.0006,skin); }
  else if(matter==${MATTERS.leather}){ paint=dyed*(.75+.35*cloud+.2*grain); rough=vLeather.a; relief=grain*.0007; }
  else if(matter==${MATTERS.horn}){ float rings=noise3(vec3(at.x*40.,at.y*40.,at.z*160.)); paint=dyed*(.7+.5*rings); rough=.42; relief=rings*.0005; }
  else if(matter==${MATTERS.tooth}){ paint=mix(vec3(.42,.27,.12),vec3(.80,.74,.60),smoothstep(.4,.95,cavity))*(.9+.15*grain); rough=.24; }
  else if(matter==${MATTERS.gum}){ paint=dyed*(.75+.4*cloud); rough=.28; relief=grain*.0004; }
  else if(matter==${MATTERS.eye}){ vec3 way=normalize(vRestNormal); float turn=acos(clamp(dot(way,vEyeWay.xyz),-1.,1.)); vec3 flatWay=normalize(way-vEyeWay.xyz*dot(way,vEyeWay.xyz)+1e-5); vec3 sideWay=normalize(cross(vec3(0.,1.,0.),vEyeWay.xyz));
    float squeeze=mix(1.,1.+2.6*abs(dot(flatWay,sideWay)),vEyeWay.w); float fibre=noise3(flatWay*9.+turn*3.); float iris=smoothstep(.86,.80,turn); float pupil=smoothstep(.30,.26,turn*squeeze); float limb=smoothstep(.55,.84,turn);
    float bead=step(vEyeWay.w,-.5); iris=max(iris,bead); pupil*=1.-bead; limb*=1.-bead; fibre=mix(fibre,.4,bead);
    vec3 glowing=vEye.rgb*(.55+.9*fibre)*mix(1.25,.35,limb); paint=mix(vec3(.05,.03,.022),glowing,iris); paint=mix(paint,vec3(.004),pupil); rough=.07; gleam=iris*(1.-pupil)*vEye.a; }
  else if(matter==${MATTERS.membrane}){ vec3 bent=at*vec3(9.,3.,9.)+vec3(noise3(at*11.),0.,noise3(at*11.+7.))*.9; float vein=near>.01?smoothstep(.09,.0,findCells(bent).y)*.55+smoothstep(.10,.0,findCells(bent*3.1).y)*.3:.1; paint=dyed*(.8+.3*cloud)*(1.-vein*.45); rough=.55; thin=1.-vein*.6; relief=vein*.0008+grain*.0003; }
  else if(matter==${MATTERS.scale}){ float plate=smoothstep(.45,.75,bare), size=length(fwidth(at))*vMesh, crisp=smoothstep(.75,.28,size), broad=smoothstep(1.9,.8,size)*(1.-plate);
    // Великі черепичні пластини: дрібна луска здалеку зливається, а ці тримають рельєф.
    vec3 stretch=vec3(1.,1.15,.52)*vMesh*.6; vec3 slab=broad>.01?findSlabs(at*stretch):vec3(.4,.3,.5), slabWay=cellWay, slabEdge=edgeWay; float rim=smoothstep(.0,.22,slab.y), lap=clamp(.5-slabWay.z*slab.x,0.,1.); float shingle=mix(1.,(.84+.32*slab.z)*mix(.6,1.,rim)*(.68+.62*lap),broad);
    vec3 cell=crisp>.01?findCells(at*vMesh):vec3(.4,.3,.5); float edge=smoothstep(.0,.16,cell.y); vec3 hide=dyed*(.66+.5*cell.z)*mix(.45,1.,edge)*(1.22-.55*cell.x); float row=fract(vStation), soft=min(fwidth(vStation),.4), seam=mix(smoothstep(.0,.10+soft,row)*smoothstep(1.,.93-soft,row),1.,smoothstep(.12,.3,soft)); vec3 belly=dyed*(.86+.2*cloud)*mix(.45,1.,seam);
    paint=mix(mix(dyed*.82,hide,crisp)*shingle,belly,plate); rough=mix(mix(.62,vLeather.a,.6)+cell.z*.12*crisp+(slab.z-.5)*.2*broad,.5,plate); relief=row*.003*seam*plate; vec3 steep=vec3(0.);
    if(crisp>.01) steep+=(edgeWay*steepOf(.0,.16,cell.y)*(1.-cell.x)-cellWay*edge)*.0036*vMesh*crisp;
    if(broad>.01) steep+=(slabEdge*steepOf(.0,.22,slab.y)*.0045+(slabWay*vec3(0.,0.,-1.))*.0055)*stretch*broad;
    steep*=1.-plate; rise=vec2(dot(steep,atX),dot(steep,atY)); }
  else if(matter==${MATTERS.keel}){ vec2 lattice=vec2(atan(at.x,at.y-vStation/240.)*4.93,at.z*vMesh); vec2 q=vec2(lattice.x+lattice.y,lattice.x-lattice.y), f=fract(q)-.5; float gap=.5-max(abs(f.x),abs(f.y)), blur=fwidth(q.x+q.y)*.5; float id=mix(.5,hash3(vec3(floor(q),3.)),smoothstep(.5,.2,blur)); float edge=smoothstep(-blur,.13+blur,gap), tip=clamp((f.y-f.x)+.5,0.,1.), keel=smoothstep(.16+blur,.0,abs(f.x+f.y));
    float sum=f.x+f.y, soften=smoothstep(.5,.12,blur)*.0021; vec2 steep=(abs(f.x)>abs(f.y)?vec2(-sign(f.x),0.):vec2(0.,-sign(f.y)))*steepOf(-blur,.13+blur,gap)*.6-sign(sum)*steepOf(0.,.16+blur,abs(sum))*.4+vec2(-.5,.5)*step(abs(f.y-f.x),.5); rise=vec2(dot(steep,dFdx(q)),dot(steep,dFdy(q)))*soften;
    float head=smoothstep(.93,.97,at.z+noise3(at*60.)*.03); if(head>.0){ vec3 cell=findCells(at*105.); id=mix(id,cell.z,head); edge=mix(edge,smoothstep(.0,.16,cell.y),head); keel*=1.-head; tip=mix(tip,.6,head); vec3 plateSteep=(edgeWay*steepOf(.0,.16,cell.y)*.7-cellWay*.5)*.0021*105.; rise=mix(rise,vec2(dot(plateSteep,atX),dot(plateSteep,atY)),head); }
    float row=fract(at.z*34.), soft=min(fwidth(at.z)*34.,.4), seam=smoothstep(.0,.12+soft,row)*smoothstep(1.,.95-soft,row), plate=smoothstep(.35,.65,bare); vec3 hide=dyed*(.74+.34*id)*mix(.38,1.,edge)*(.86+.28*keel*tip); vec3 belly=dyed*(.9+.16*cloud)*mix(.5,1.,seam);
    paint=mix(dyed*.86,mix(hide,belly,plate),near); rough=mix(mix(.58,vLeather.a,.7)-.10*keel,.42,plate); rise*=1.-plate; relief=row*.002*seam*plate; }
  else if(matter==${MATTERS.skin}){ float size=length(fwidth(at)), sharp=near*smoothstep(.45,.12,size*130.), folded=smoothstep(.45,.12,size*50.); vec3 pore=sharp>.01?findCells(at*130.):vec3(.4,.3,.5), poreEdge=edgeWay; float crease=streak(at,normalize(vec3(1.,.12,.2)),50.), fine=smoothstep(.0,.34,pore.y), patchy=smoothstep(.35,.7,noise3(at*5.+cloud*.6)); vec3 spot=findCells(at*24.+(cloud-.5)*.5); float freckle=smoothstep(.10+.22*spot.z,.02,spot.x)*patchy*step(.35,spot.z);
    // Рубець — тонкий диск у просторі: шкіра перетинає його рваною лінією.
    vec3 scarAt=at*3.1+(noise3(at*16.)-.5)*.10, cut=findCells(scarAt); vec3 cutWay=normalize(vec3(fract(cut.z*7.3)-.5,fract(cut.z*3.7)+.25,fract(cut.z*5.1)-.5)); float across=abs(dot(cellWay,cutWay))*cut.x/3.1, long_=smoothstep(.34,.20,cut.x)*step(.58,cut.z); float live=step(.5,bare); long_*=live; float blur=size*1.2, scar=smoothstep(.0062+blur,.0024,across)*long_, brim=smoothstep(.016+blur,.006,across)*long_;
    float mid=smoothstep(.5,.15,size*46.), knob=mix(.5,noise3(at*46.),mid), greasy=noise3(at*7.+3.)*.6+cloud*.4;
    paint=dyed*(.82+.26*cloud+.10*mix(.5,grain,sharp))*mix(1.,.90+.10*fine,sharp)*(1.-.34*freckle); paint*=.84+.32*knob; paint=mix(paint,paint*vec3(1.05,.70,.62),brim*.75); paint=mix(paint,paint*1.35+vec3(.05,.035,.03),scar*.8); paint=mix(paint*mix(vec3(1.),vec3(1.06,.74,.62),live),paint,smoothstep(.15,.75,cavity)); rough=mix(.80,.46,smoothstep(.3,.7,greasy))+(.5-knob)*.22-.10*pore.z*sharp; rough=mix(.86,mix(rough,.40,scar),live); relief=crease*.0013*folded+knob*.0016*mid+(brim*.5-scar)*.0018; if(sharp>.01){ vec3 steep=poreEdge*steepOf(.0,.34,pore.y)*.00042*130.*sharp; rise=vec2(dot(steep,atX),dot(steep,atY)); } }
  else if(matter==${MATTERS.jelly}){ float rim=pow(1.-clamp(dot(seen,normalize(vWorldNormal)),0.,1.),2.2); vec2 inside=seeInside(at,seen); paint=mix(dyed*(.35+.75*inside.x),dyed*1.5+.05,rim)+dyed*inside.y*.6; rough=.09; thin=.9; relief=cloud*.0016; gleam=(.10+rim*.25)*(1.+vEye.a); }
  if(vRot>0.&&matter==${MATTERS.skin}){ float bruise=smoothstep(.56,.68,noise3(at*4.5)*.75+noise3(at*13.)*.25), gash=smoothstep(.04,.015,abs(noise3(at*vec3(4.,13.,4.)+4.)-.5))*smoothstep(.62,.70,noise3(at*3.+9.));
    paint=mix(paint,paint*vec3(.70,.54,.70),bruise*vRot); paint=mix(paint,vec3(.09,.012,.022),gash*vRot); rough=mix(rough,.3,gash*vRot); }
  float wetness=uWet*smoothstep(.62,.95,open); diffuseColor.rgb=paint*(1.-wetness*.35*float(matter<3));`;
const HIDE_ROUGH = "float roughnessFactor=clamp(rough*(1.-wetness*.4),.05,1.);";
const HIDE_NORMAL = "{ rise+=vec2(dFdx(relief),dFdy(relief)); vec3 bumped=bumpBy(normalize(vWorldNormal),rise*near); normal=normalize(normal+(viewMatrix*vec4(bumped-normalize(vWorldNormal),0.)).xyz); }";

const addFlash = (shader: WebGLProgramParametersWithUniforms) => {
  shader.fragmentShader = shader.fragmentShader.replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vFlash;");
};

export function createHideMaterial(shared: SharedUniforms, own: HerdUniforms) {
  return patchHeroMaterial(new MeshStandardMaterial(), "creature-hide", shared, own, (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX_PARS} varying vec3 vComb; flat varying float vMatter; flat varying vec4 vEye; flat varying vec4 vEyeWay; flat varying vec4 vLeather; varying float vStation; flat varying float vMesh; flat varying float vRot;`)
      .replace("#include <beginnormal_vertex>", PLACE)
      .replace("#include <begin_vertex>", `vec3 transformed=placeBy(restSpot); ${PUT_WORLD} vMatter=facts.z; vRot=readRow(uBones*3.).a; vEye=readRow(uBones*3.+4.); vEyeWay=vec4(normalize(dye.xyz*2.-1.),dye.w*2.-1.);
  vec3 combSide=normalize(cross(normal,abs(normal.x)<.9?vec3(1.,0.,0.):vec3(0.,1.,0.))); float combTurn=facts.w*6.2831853/255.; vComb=combSide*cos(combTurn)+cross(normal,combSide)*sin(combTurn); vLeather=readRow(uBones*3.+5.); vShadow=vec3(facts.x/255.);
  vec4 horn=readRow(uBones*3.+6.); vStation=(facts.w+dye.w)/255.*48.; vMesh=horn.a;
  vPaint=mixDyes(); if(facts.z>1.5&&facts.z<2.5) vPaint=mix(horn.rgb,vLeather.rgb,dye.x)*(.55+.9*dye.w); if(facts.z>3.5&&facts.z<4.5) vPaint=vec3(.42,.10,.10); if(facts.z>.5&&facts.z<1.5) vPaint=vLeather.rgb;
  // Пташина лапа — луска барви голої шкіри.
  if(facts.z>10.5){ vPaint=vLeather.rgb*(1.-.55*dye.y); vMatter=${MATTERS.scale}.; }`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAGMENT_PARS}${HIDE_PARS}`)
      .replace("#include <map_fragment>", READ_HIDE)
      .replace("#include <roughnessmap_fragment>", HIDE_ROUGH)
      .replace("#include <normal_fragment_maps>", HIDE_NORMAL)
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>\n${HERO_PUT_LIGHT} float shine=smoothstep(.05,.7,cavity); reflectedLight.directSpecular*=shine; reflectedLight.directDiffuse*=mix(.6,1.,smoothstep(.1,.8,cavity)); reflectedLight.indirectDiffuse+=paint*gleam;
#if NUM_DIR_LIGHTS > 0
  // Сонце позаду просвічує крізь перетинку й драглі.
  reflectedLight.directDiffuse+=directionalLights[0].color*paint*thin*max(0.,.25-dot(normal,directionalLights[0].direction))*.16*open;
#endif`)
      .replace("#include <fog_fragment>", HERO_PUT_FOG);
    addFlash(shader);
  });
}

const COAT_PARS = /* glsl */ `uniform sampler2D uStrands; varying vec4 vLook; vec3 hairWay; float hairShade;`;
/// Відблиск тягнеться впоперек волосин, а розсіяне світло йде від тіла під ними — так маса шерсті читається цілою.
const COAT_LIGHT = /* glsl */ `
#undef RE_Direct
#define RE_Direct RE_Direct_Coat
void RE_Direct_Coat(const in IncidentLight light, const in vec3 p, const in vec3 n, const in vec3 v, const in vec3 cn, const in PhysicalMaterial material, inout ReflectedLight reflectedLight){
  float facing=dot(n,light.direction); float soft=clamp((facing+.32)/1.32,0.,1.); vec3 half_=normalize(light.direction+v); float along=dot(hairWay,half_); float across=sqrt(max(0.,1.-along*along));
  float glint=pow(across,46.)*.55+pow(across,12.)*.16; float back=pow(clamp(dot(-light.direction,v),0.,1.),5.)*(1.-abs(facing))*.6;
  reflectedLight.directDiffuse+=light.color*material.diffuseColor*RECIPROCAL_PI*soft*hairShade; reflectedLight.directSpecular+=light.color*(mix(vec3(.05),material.diffuseColor,.75)*glint*.34*smoothstep(-.1,.4,facing)+material.diffuseColor*back*.8)*hairShade; }`;
const READ_COAT = /* glsl */ `${READ_LIGHT}
  vec4 tuft=texture(uStrands,vec2((vLook.z+.02+vLook.x*.96)*.25,clamp(vLook.y,.004,.996))); float cover=clamp((tuft.a-.36)/max(fwidth(tuft.a),.02)+.5,0.,1.)*smoothstep(.0,.14,vLook.y); diffuseColor.a=cover; if(cover<.02) discard;
  float strand=tuft.b*.6+vLook.w*.4; vec3 paint=clamp(vPaint,0.,1.3)*(.80+.40*tuft.r)*mix(.90,1.12,strand); paint=mix(paint,paint*paint*1.2+paint*.12,smoothstep(.62,1.,vLook.y)*step(.45,vLook.w)*.6);
  float deep=mix(.66,1.,smoothstep(0.,.55,vLook.y))*mix(.70,1.,tuft.g); float cavity=clamp(vShadow.x,${COAT_SHADE_FLOOR},1.)*deep; hairShade=mix(.35,1.,cavity); float wetness=uWet*smoothstep(.62,.95,open); diffuseColor.rgb=paint*(1.-wetness*.4);
  mat3 hairFrame=findFrame(vWorld,normalize(vWorldNormal),vLook.xy); hairWay=normalize((viewMatrix*vec4(hairFrame[1],0.)).xyz);`;

export function createCoatMaterial(shared: SharedUniforms, own: HerdUniforms) {
  const material = new MeshStandardMaterial({ side: DoubleSide, alphaToCoverage: true, roughness: 0.7 });
  return patchHeroMaterial(material, "creature-coat", shared, own, (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX_PARS} attribute vec4 look; varying vec4 vLook; uniform float uTime; uniform vec2 uWind;`)
      .replace("#include <beginnormal_vertex>", PLACE)
      .replace("#include <begin_vertex>", `vec3 transformed=placeBy(restSpot); vLook=vec4(look.x/255.,look.y/255.,look.z,look.w/255.); vec4 mood=readRow(uBones*3.+7.); float tall=facts.w/255.*.25*mood.w, bend=vLook.y*vLook.y;
  transformed+=objectNormal*bend*tall*(mood.x*.55)+vec3(uWind.x,0.,uWind.y)*bend*tall*(.10+.12*sin(uTime*2.3+vLook.w*2.+transformed.x*3.+transformed.z*2.2)); ${PUT_WORLD} vShadow=vec3(facts.x/255.); vPaint=mixDyes();`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAGMENT_PARS}${COAT_PARS}`)
      .replace("#include <lights_physical_pars_fragment>", `#include <lights_physical_pars_fragment>\n${COAT_LIGHT}`)
      .replace("#include <map_fragment>", READ_COAT)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=mix(.78,.5,wetness);")
      .replace("#include <normal_fragment_begin>", "vec3 normal=normalize((viewMatrix*vec4(vWorldNormal,0.)).xyz); vec3 nonPerturbedNormal=normal; float faceDirection=1.;")
      .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\nmaterial.specularColor=vec3(.018); material.specularColorBlended=vec3(.018);")
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>\n${HERO_PUT_LIGHT}`)
      .replace("#include <fog_fragment>", HERO_PUT_FOG);
    addFlash(shader);
  });
}

export function createHerdShadows(own: HerdUniforms) {
  const patch = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, own);
    shader.vertexShader = shader.vertexShader.replace("#include <common>", `#include <common>\n${READ_ROW}`).replace("#include <begin_vertex>", "findBones(); vec3 transformed=placeBy(position*uStep);");
  };
  const [depth, distance] = [new MeshDepthMaterial({ depthPacking: RGBADepthPacking }), new MeshDistanceMaterial()];
  for (const [material, key] of [[depth, "depth"], [distance, "distance"]] as const) {
    material.onBeforeCompile = patch;
    material.customProgramCacheKey = () => `herd-shadow-${key}`;
  }
  return { depth, distance };
}
