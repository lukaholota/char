import { Color, DoubleSide, MeshStandardMaterial, type WebGLProgramParametersWithUniforms } from "three";
import type { WaterStyle } from "@/rules/world3d/nodes";
import { SWIM_DEPTH_MM } from "@/rules/world3d/space";
import { WATER_PARS } from "./water-waves";
import { COMMON_PARS, type SharedUniforms } from "./world-material";

export type SurfaceStyle = Exclude<WaterStyle, "fall">;
/// speed — м/с; swell — висота великих і дрібних хвиль; murk — як швидко вода ховає дно, на метр.
type Look = { deep: number; shallow: number; speed: number; swell: [number, number]; rough: number; murk: number; weed: number };
export const LOOKS: Record<SurfaceStyle, Look> = {
  river: { deep: 0x1c2821, shallow: 0x4c4731, speed: 1.15, swell: [0.36, 0.34], rough: 0.14, murk: 1.6, weed: 0 },
  still: { deep: 0x0a262a, shallow: 0x2f5a50, speed: 0.12, swell: [0.12, 0.08], rough: 0.07, murk: 1.3, weed: 0 },
  marsh: { deep: 0x11160f, shallow: 0x33301c, speed: 0.04, swell: [0.06, 0.04], rough: 0.05, murk: 5, weed: 1 },
  lava: { deep: 0x1a0502, shallow: 0x2a0a04, speed: 0.12, swell: [0.4, 0.3], rough: 0.7, murk: 30, weed: 0 },
  acid: { deep: 0x1d3a02, shallow: 0x4a7a08, speed: 0.08, swell: [0.14, 0.12], rough: 0.5, murk: 9, weed: 0 },
};

export const MOST_SWIMMERS = 4;
const SWIM_METERS = SWIM_DEPTH_MM / 1000;

/// Світло в кінці променя. За межею обʼєму небо відкрите, а відблисків немає: обидва значення сходять до неї плавно, інакше на воді видно плями з обідком.
const READ_AROUND = /* glsl */ `
vec4 readAround(vec3 p){ vec3 at=(p-uVolumeMin)/uVolumeSize; float room=min(1.-at.y,min(min(at.x,1.-at.x),min(at.z,1.-at.z))); return mix(vec4(0.,0.,0.,1.),readLight(p),smoothstep(0.,.18,room)); }`;

/// Піна від падіння: під самим струменем густа, вже за метр рветься на клапті 0,2–0,6 м з дірками й мʼяким краєм.
const LACE_FOAM = /* glsl */ `
float laceFoam(vec2 at,float amount,float web){ if(amount<.03) return 0.; float lump=waterNoise(at*2.3)*.6+waterNoise(at*5.9+4.)*.4; return smoothstep(-.06,.3,lump-1.+amount*.92)*mix(smoothstep(.12,.72,web+amount*.3),1.,smoothstep(.9,1.05,amount)*.6); }`;

const PARS = /* glsl */ `
varying vec4 vStream; varying vec3 vWorld; varying vec2 vAt; varying float vBank; varying vec2 vWay; varying vec3 vLane; varying float vLand;
uniform vec3 uDeepTone,uShallowTone; uniform vec2 uSwell; uniform float uMurk,uWeed,uWet,uRunning;
uniform samplerCube uMirror; uniform vec3 uMirrorAt,uMirrorMin,uMirrorMax; uniform float uMirrorShare; uniform vec4 uSwimmers[${MOST_SWIMMERS}];`;

/// Перед самим оком смуги розтяглися б у дуги: там їх змінює дрібна спокійна брижа (atEye).
/// Брижі течії: посередині швидкі, біля берега й на гладких плямах (slick) їх майже немає; великі хвилі йдуть повільніше за дрібні, тож візерунок не повзе одним шматком. Біля порога смуги сходяться до струменів. ride — метри впоперек і вздовж шляху води.
const READ_LANES = /* glsl */ `
  float race=uRunning*smoothstep(1.3,2.9,speed), streak=0., atEye=0.; if(uRunning>.5){ vec4 thread=texture2D(uWater,(ride+vec2(slick*1.4,0.))*vec2(.5,.13)); lean+=(thread.xy-.5)*uSwell.x*2.6*race; streak=thread.z; atEye=smoothstep(6.,1.5,distance(cameraPosition,vWorld)); lean*=1.-.75*atEye;
    if(atEye>0.){ vec2 calm=vWorld.xz*3.1+vWay*uTime*uPace*.7; lean+=(vec2(waterNoise(calm)+waterNoise(calm*2.3+5.)*.5,waterNoise(calm.yx*1.2+9.)+waterNoise(calm.yx*2.7+3.)*.5)-.75)*.22*atEye; } }`;

const READ_WATER = /* glsl */ `
  float edge=min(vStream.z,vBank*.75+.01); if(edge<=0.) discard; float still=1.-uRunning; edge=max(.002,edge+(waterNoise(vWorld.xz*1.7)-.5)*.07*still*smoothstep(.4,.05,edge)-uRunning*.2*smoothstep(.3,.75,waterNoise(vWorld.xz*1.3)*.7+waterNoise(vWorld.xz*4.1)*.3)*smoothstep(.6,.1,vBank));
  vec4 bounced=readLight(vWorld+vec3(0.,.4,0.)); float open=bounced.a, churn=vStream.w, grain=length(fwidth(vAt)); vec2 flow=vStream.xy; float speed=length(flow);
  float cave=still*(1.-open); vec2 idle=still*vec2(.1,.04);
  vec2 ride=vec2(vLane.x,(vLane.y-uTime*uPace)*mix(.12,1.15,uRunning)); float slick=waterNoise(vWorld.xz*mix(.17,.34,uRunning)+3.), mid=mix(1.,smoothstep(.3,2.2,vBank),uRunning); vec4 broad; if(uRunning>.5){ broad=texture2D(uWater,vec2(vLane.x,vLane.y*1.15-uTime*uPace*.4)*vec2(.19,.16)+slick*.4); broad.xyz-=.5; } else broad=driftWater(vAt,flow+idle,vec2(.19,.13),2.6); vec4 fine=driftWater(vAt+7.3,flow*1.15-idle*1.4,vec2(.62,mix(.47,.62,uRunning)),1.4);
  vec2 lean=(broad.xy*uSwell.x*mix(1.,mix(1.,.3,smoothstep(.006,.05,grain))*smoothstep(-.15,.7,vBank),cave)+fine.xy*uSwell.y*mix(.4,1.,mid)*(1.-cave*smoothstep(.002,.02,grain)))*(1.+churn*1.5)*mix(mix(.35,1.,uRunning),1.,open);
  float pool=slick*.75+(uRunning>.5?.125+broad.z*.5:waterNoise(vWorld.xz*.6)*.25), ruffle=smoothstep(.44,.68,pool+churn-.3*(1.-mid)); lean*=mix(1.,mix(.14,.85,smoothstep(.45,.8,pool+churn*1.4))*mix(1.,.25,smoothstep(8.,40.,distance(cameraPosition,vWorld))),mix(1.,.1+1.05*ruffle,uRunning));${READ_LANES}`;

/// Піна тримається плетива бульбашок: густа під падінням, далі рветься на пасма й тане. Згори берег стоячої води в печері видно за темною смугою глибини; світла крайка піни рветься, а не обводить озеро рівною ниткою (above). Ставок просто неба білої крайки не має зовсім.
const READ_FOAM = /* glsl */ `
  float web=broad.w*.3+fine.w*.42+broad.z*.7+fine.z*.45+.12; float rush=smoothstep(1.7,3.1,speed)*uRunning;
  float lap=exp(-vBank/.1)*.34*cave*smoothstep(.0,.03,edge);
  float amount=max(rush*.25,lap*(.55+broad.z+.5)); float foam=smoothstep(1.02-amount,1.42-amount,web+.12*amount)*smoothstep(.0,.12,amount); float spill=churn*mix(.62,1.,churn)*mix(.4,1.,smoothstep(-.2,1.1,vBank+broad.z*1.7)); foam=max(foam,laceFoam(ride*vec2(1.,mix(1.,.55,uRunning))+broad.xy*.5,spill,fine.w)*mix(1.,mix(.6,1.,smoothstep(.6,.9,spill)),uRunning)); foam=max(foam,.5*race*smoothstep(.48,.8,streak+(fine.z-.5)*.25)*smoothstep(.05,.4,vBank));
  float brim=cave*(1.-uWeed)*smoothstep(0.,.012,edge)*max(smoothstep(.07,.02,edge),smoothstep(.13,.04,vBank))*(.75+broad.z); foam=max(foam,brim*.25*smoothstep(.45,.75,waterNoise(vWorld.xz*1.1)));
  float above=cave*(1.-uWeed)*smoothstep(.35,.62,eyeWay.y); veil=max(veil,above*.6*smoothstep(.2,.8,edge));`;

/// Де починається плавання, стояча вода з прозорої бірюзової стає темнішою й густою, у тому самому тоні.
const MARK_DEEP = /* glsl */ `
  if(still>.5&&uMurk<3.){ float sink=smoothstep(${(SWIM_METERS - 0.55).toFixed(2)},${(SWIM_METERS + 0.55).toFixed(2)},vLane.z+((waterNoise(vWorld.xz*.45+5.)-.5)*.9+(waterNoise(vWorld.xz*1.9)-.5)*.35)*smoothstep(2.1,1.5,vLane.z)); float lit=1.+broad.z*.5; veil=mix(veil*mix(1.,.6,smoothstep(.15,.6,edge)),max(veil,.97),sink);
    diffuseColor.rgb=mix(mix(diffuseColor.rgb,uShallowTone*lit,.7)*1.35,uShallowTone*.36*lit,sink); }`;

/// Кола від тих, хто пливе: xyz — де голова виходить з води, w — сила. У «менше руху» лишається одне нерухоме кільце.
const RIPPLES = /* glsl */ `
  for(int i=0;i<${MOST_SWIMMERS};i++){ vec4 who=uSwimmers[i]; if(who.w<=0.) break; vec2 off=vWorld.xz-who.xz; float d=length(off)+broad.z*.1; if(d>1.9||abs(vWorld.y-who.y)>.3) continue;
    bool flows=uPace>.5; float phase=flows?d*13.-uTime*5.5:(d-.85)*13.+1.57; float near=who.w*(flows?smoothstep(.2,.5,d)*smoothstep(1.9,.5,d):smoothstep(.24,.05,abs(d-.85)));
    off*=cos(phase)*.25*near/max(d,.01); lean+=vec2(dot(off,vec2(vWay.y,-vWay.x)),dot(off,vWay)); foam=max(foam,smoothstep(.6,1.,sin(phase))*.2*near*mix(.25,1.,smoothstep(-.1,.2,fine.z+broad.z*.5))); }`;

const READ_WEED = /* glsl */ `
  float weed=0.; if(uWeed>0.){ float drift=waterNoise(vWorld.xz*.31+7.)*.56+waterNoise(vWorld.xz*1.3)*.3+smoothstep(.35,.03,edge)*.2; vec2 raft=mat2(.8,.6,-.6,.8)*vWorld.xz; raft+=vec2(waterNoise(raft*2.1),waterNoise(raft*2.1+7.))*.3; drift+=(waterNoise(raft*4.3)-.5)*.13+(waterNoise(raft*11.)-.5)*.09; vec2 pad=vWorld.xz*34.; vec2 cell=floor(pad); vec2 off=fract(pad)-.5+(vec2(waterHash(cell),waterHash(cell+9.))-.5)*.5; float leaf=waterHash(cell+3.); float near=smoothstep(26.,7.,distance(vWorld,cameraPosition)); float cover=smoothstep(.56,.66,drift);
    weed=cover*mix(smoothstep(.1,.9,cover)*.92,smoothstep(.56,.3,length(off))*step(1.-cover*.96,leaf+.04),near); foam*=1.-weed; diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.05,.085,.02),vec3(.17,.23,.05),leaf*near+(1.-near)*(.1+.35*waterNoise(raft*1.7)))*(.45+.45*waterNoise(vWorld.xz*3.)+.5*waterNoise(vWorld.xz*13.)),weed); }`;

const TINT_WATER = /* glsl */ `
  vec3 eyeWay=normalize(cameraPosition-vWorld); float afar=cave*smoothstep(2.5,8.,distance(cameraPosition,vWorld)); float shoal=mix(.25,mix(2.6,1.9,uRunning),smoothstep(.3,.72,waterNoise(vWorld.xz*.37+11.))); float bed=edge*mix(1.,.12+.88*smoothstep(.1,1.5,vBank),afar); bed*=mix(.3,1.,smoothstep(0.,shoal,vBank)); float path=bed/mix(sqrt(1.-.566*(1.-eyeWay.y*eyeWay.y)),max(.35,eyeWay.y),uRunning); float veil=1.-exp(-path*uMurk*mix(1.,smoothstep(.05,shoal+.4,vBank+broad.z*.5),uRunning)-.8*(1.-uRunning)*smoothstep(.2,.9,bed));
  diffuseColor.rgb=mix(uShallowTone,uDeepTone,1.-exp(-path*uMurk*.6))*(1.+broad.z*.5);`;

const RAIN = /* glsl */ `
  if(uWet>0.&&open>.6&&uPace>.5){ vec2 r=vAt*3.; for(int i=0;i<2;i++){ vec2 cell=floor(r)+float(i)*9.; vec2 f=fract(r)-.5; float t=fract(uTime*.8+waterHash(cell)); float d=length(f); lean+=f/max(d,.01)*sin((d-t*.5)*40.)*smoothstep(.12,0.,abs(d-t*.5))*(1.-t)*.4/(1.+grain*grain*900.); r=r*1.37+2.3; } }`;

/// Обрій берега запечено у вершини (water-horizon): вершина бере його в напрямку відбитого променя.
const READ_LAND = /* glsl */ `
attribute vec4 landA, landB; varying float vLand;
float readLand(int way){ return way<4?landA[way]:landB[way-4]; }
float findLand(vec3 away){ float turn=mod(atan(away.z,away.x)/.78539816+8.,8.); int way=int(turn)&7; return mix(readLand(way),readLand((way+1)&7),fract(turn)); }`;

/// Під малим кутом промінь іде нижче за обрій берега й бере його колір (away). Дерева довкола світу земля не знає: їх заступає найнижчий кут.
/// Небо відбивається лише там, куди сягає відбитий промінь. Над річкою промінь піднято: брижа тягне відблиск освітленого берега вгору, а сам берег вищий за воду. Під землею стоячу воду підсвічує лише яскраве поруч: рівне сяйво повітря камінь повертає тьмяним, інакше гладь біліє молоком. Небо шукає спокійніший промінь: із повною брижею він упирався б у берег і обводив відблиски темною ниткою (toSky).
const REFLECT = /* glsl */ `
  float reach=mix(uDeep,1.,open*open); vec3 mirrored=reflect(-eyeWay,swell); mirrored.y=abs(mirrored.y); float clear=1., wide=0.; vec3 glow=vec3(0.); vec3 toSky=reflect(-eyeWay,normalize(mix(swell,vec3(0.,1.,0.),.7*open))); toSky.y=sqrt(toSky.y*toSky.y+.015*open);
  for(int i=0;i<3;i++){ float far=i==0?1.5:i==1?4.:9.; vec3 there=vWorld+vec3(0.,.3+far*.28*uRunning,0.)+toSky*far; vec4 seen=readAround(there); clear=min(clear,seen.a); wide+=seen.a/3.; glow+=seen.rgb*(i==0?.5:.8+.9*uRunning); }
  clear=mix(clear,wide,.65*open); float rise=max(.02,abs(eyeWay.y)+(broad.z*.07+fine.x*.04)*.6), soft=.035+.25*vLand, away=smoothstep(vLand-soft,vLand+soft,rise);
  clear*=mix(1.,away*mix(.2,1.,smoothstep(.05,.16,rise))/max(1.,envMapIntensity*.8),open); float buried=cave; float mirror=1.+1.2*buried; float bright=dot(glow,vec3(.33)); glow*=mirror*mix(1.,mix(.3,1.,smoothstep(.5,3.,bright)),buried);
  vec3 bankLight=uFogNear;
  #if NUM_DIR_LIGHTS > 0
    vec3 beam=directionalLights[0].color; float isMoon=smoothstep(0.,.4,1.-beam.r/max(beam.b,1e-4));
    bankLight=mix(bankLight,bankLight*max(1.,envMapIntensity*.75)+beam*.25*max(0.,dot(normalize(vec3(-mirrored.x,.4,-mirrored.z)),uSunWay)),isMoon);
  #endif
  vec3 bankTone=mix(uAmbient*uDeep*.6,mix(bankLight*vec3(.4,.39,.28),uFogNear*vec3(.25,.27,.21),away),open)*(1.-.65*buried);
  float fresnel=min(1.-.4*buried,(.02+.05*atEye)*mirror+.98*pow(1.-clamp(dot(swell,eyeWay),0.,1.),5.))*(1.-foam*.9)*(1.-weed*.85);
  float held=buried*uMirrorShare*step(max(uMirrorMin.x-vWorld.x,max(vWorld.x-uMirrorMax.x,max(uMirrorMin.z-vWorld.z,vWorld.z-uMirrorMax.z))),0.);
  if(held>0.){ vec3 way=mirrored+sign(mirrored)*1e-4; vec3 wall=max((uMirrorMin-vWorld)/way,(uMirrorMax-vWorld)/way); vec3 seen=texture(uMirror,vWorld+way*min(wall.x,min(wall.y,wall.z))-uMirrorAt).rgb; bankTone=mix(bankTone,min(seen,vec3(6.)),held); glow*=1.-held; fresnel=mix(fresnel,(.04+.96*pow(1.-clamp(dot(swell,eyeWay),0.,1.),4.))*(1.-foam*.9)*mix(1.,.2+.8*smoothstep(.1,1.3,vBank),afar),held); }
  reflectedLight.indirectDiffuse=reflectedLight.indirectDiffuse*reach+diffuseColor.rgb*bounced.rgb*uLampBounce;
  reflectedLight.indirectSpecular=(mix(bankTone,radiance,clear)+glow*uLampBounce)*fresnel; reflectedLight.directSpecular=mix(min(reflectedLight.directSpecular,vec3(mix(6.,1.1,uRunning))),reflectedLight.directSpecular/(1.+3.*reflectedLight.directSpecular)*9.*smoothstep(.04,.3,reflectedLight.directSpecular)*smoothstep(.08,.3,fine.z),cave)*(1.-foam)*(1.-smoothstep(.012,.07,grain)*.8*uRunning);
  reflectedLight.directDiffuse*=.75; reflectedLight.indirectDiffuse*=1.3;`;

/// Товща ставка тане до берега, а небо відбивається до самого краю тонкою плівкою.
const BLEND = /* glsl */ `
  float cover=max(veil*mix(1.,smoothstep(0.,.24,edge),still*(1.-cave)*(1.-uWeed)),max(foam,weed)); float solid=1.-(1.-cover)*(1.-fresnel); solid=max(solid,min(1.,dot(totalSpecular,vec3(.33))+2.*dot(totalEmissiveRadiance,vec3(.6))));
  gl_FragColor=vec4((totalDiffuse*cover+totalSpecular+totalEmissiveRadiance)/max(solid,.02),solid*smoothstep(0.,mix(.03,.05+.14*waterNoise(vWorld.xz*1.9),uRunning),edge));`;

const BURN = /* glsl */ `{ vec2 p=vAt-vec2(0.,uTime*uPace*.12); float crust=waterNoise(p*.9+waterNoise(p*2.4)*1.7); float crack=smoothstep(.2,.02,abs(crust-.5)); totalEmissiveRadiance+=mix(vec3(.5,.035,.005),vec3(3.2,.7,.05),crack)*(.25+crack)+vec3(.35,.05,.01)*smoothstep(.5,.0,edge); }`;

/// Кислота світиться сама: їдкі розводи, бульбашки, що надуваються й лопають колом, і яскрава крайка біля каменю.
const FIZZ = /* glsl */ `{ vec2 p=vAt*1.7+vec2(waterNoise(vAt*1.3),waterNoise(vAt*1.3+5.))*.9; vec2 cell=floor(p); float seed=waterHash(cell); float t=fract(uTime*uPace*(.2+seed*.3)+seed*7.); float size=.08+waterHash(cell+5.)*.2; float d=length(fract(p)-.5-(vec2(waterHash(cell+3.),waterHash(cell+9.))-.5)*(.9-size*2.)); float bubble=step(.5,seed)*(smoothstep(.06,.0,abs(d-size*(.35+t*.65)))+smoothstep(size,0.,d)*.35)*(1.-t*t*t); float swirl=smoothstep(.45,.75,waterNoise(vAt*.9+waterNoise(vAt*2.1+uTime*uPace*.12)*2.2)); totalEmissiveRadiance+=mix(vec3(.025,.085,.001),vec3(.2,.42,.004),swirl)+vec3(.45,.85,.05)*bubble+vec3(.16,.34,.012)*smoothstep(.2,0.,edge); }`;
const SELF_LIT: Partial<Record<SurfaceStyle, string>> = { lava: BURN, acid: FIZZ };

export function createSurfaceMaterial(style: SurfaceStyle, shared: SharedUniforms, own: Record<string, { value: unknown }>): MeshStandardMaterial {
  const { deep, shallow, swell, rough, murk, weed } = LOOKS[style];
  const isLava = style === "lava";
  const material = new MeshStandardMaterial({ transparent: !isLava, roughness: rough, metalness: 0, side: DoubleSide });
  material.customProgramCacheKey = () => `world-water-${SELF_LIT[style] ? style : "clear"}`;
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, shared, own, { uDeepTone: { value: new Color(deep) }, uShallowTone: { value: new Color(shallow) }, uSwell: { value: swell }, uMurk: { value: murk }, uWeed: { value: weed }, uRunning: { value: style === "river" ? 1 : 0 } });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 stream; attribute float bank; attribute vec3 lane; varying vec4 vStream; varying vec3 vWorld; varying vec2 vAt; varying float vBank; varying vec2 vWay; varying vec3 vLane;" + READ_LAND)
      .replace("#include <project_vertex>", "#include <project_vertex>\nvStream=stream; vBank=bank; vLane=lane; vAt=position.xz; vWay=normalize((modelMatrix*vec4(0.,0.,1.,0.)).xz); vWorld=(modelMatrix*vec4(transformed,1.)).xyz; vLand=findLand(vWorld-cameraPosition);");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${COMMON_PARS}${WATER_PARS}${READ_AROUND}${LACE_FOAM}${PARS}`)
      .replace("#include <map_fragment>", `${READ_WATER}${RAIN}${TINT_WATER}${READ_FOAM}${MARK_DEEP}${RIPPLES}${READ_WEED}\n diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.5,.55,.54)*(.45+.75*web),foam*.92);`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=mix(mix(roughness,.42,smoothstep(.006,.09,grain)*uRunning),.8,max(foam,weed));")
      .replace("#include <normal_fragment_maps>", "vec2 tilt=(vec2(vWay.y,-vWay.x)*lean.x+vWay*lean.y)*mix(1.,.4+.6*smoothstep(.05,.4,eyeWay.y),uRunning); vec3 swell=normalize(vec3(-tilt.x,1.,-tilt.y)); if(eyeWay.y>0.){ vec3 leaving=reflect(-eyeWay,swell); leaving.y=mix(sqrt(leaving.y*leaving.y+.004),.5*(leaving.y+sqrt(leaving.y*leaving.y+.136)),uRunning); swell=normalize(leaving+eyeWay); } normal=normalize((viewMatrix*vec4(swell,0.)).xyz);")
      .replace("#include <emissivemap_fragment>", SELF_LIT[style] ?? "")
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>\n${REFLECT}`)
      .replace("#include <opaque_fragment>", isLava ? "#include <opaque_fragment>" : BLEND)
      .replace("#include <fog_fragment>", "gl_FragColor.rgb=applyFog(gl_FragColor.rgb,vWorld,cameraPosition,open);");
  };
  return material;
}
