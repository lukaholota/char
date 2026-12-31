import { CustomBlending, CylinderGeometry, OneFactor, OneMinusSrcAlphaFactor, type Color, type Data3DTexture, type Vector3 } from "three";
import type { FlameMatter } from "@/rules/world3d/spells/effect-steps";
import { COMMON_PARS, type SharedUniforms } from "../world-material";
import type { EffectClock } from "./effect-clock";
import { InstancedLayer } from "./instanced-layer";
import { COLOR_PARS, DEPTH_PARS, GLOW_PARS, type SceneDepth } from "./scene-depth";

const CAPACITY = 96;
export type FlameColors = { core: Color; body: Color; dark: Color };
/// travel > 0 — струмінь, що за цей час долітає від from до to; 0 — язик, що стоїть на from і тягнеться до to.
export type Flame = { from: Vector3; to: Vector3; bornAt: number; travel: number; lasts: number; width: number; seed: number; burns: FlameMatter };

/// Вогонь довкола тіла одним обʼємом: корені горять на висоті tall від from, язики сягають ще на reach вище; fullness 0–1 — наскільки суцільний.
export type BodyFire = { from: Vector3; bornAt: number; lasts: number; girth: number; tall: number; reach: number; fullness: number; seed: number; isCalm: boolean };

/// Полумʼя, крізь яке промінь іде крок за кроком: має товщу з будь-якого боку, а чорне ще й затуляє те, що за ним.
export class EffectFlames extends InstancedLayer<"iFrom" | "iTo" | "iLook" | "iCore" | "iBody"> {
  constructor(clock: EffectClock, shared: SharedUniforms, depth: SceneDepth, noise: Data3DTexture) {
    super(CAPACITY, ["iFrom", "iTo", "iLook", "iCore", "iBody"], [{
      shape: new CylinderGeometry(1, 1, 1, 10, 1).toNonIndexed(), order: 30, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
      uniforms: { ...shared, ...depth.uniforms, uNoise: { value: noise }, uNow: clock.now }, vertexShader: VERTEX, fragmentShader: `${depth.hasColor ? "#define SHOWN\n" : ""}${FRAGMENT}`,
    }]);
  }

  light({ from, to, bornAt, travel, lasts, width, seed, burns }: Flame, { core, body, dark }: FlameColors): number {
    const heart = burns === "black" ? dark : core;
    return this.add({
      iFrom: [from.x, from.y, from.z, bornAt], iTo: [to.x, to.y, to.z, travel], iLook: [width, lasts, seed, burns === "black" ? 1 : 0],
      iCore: [heart.r, heart.g, heart.b, 1], iBody: [body.r, body.g, body.b, 1],
    });
  }

  wrap({ from, bornAt, lasts, girth, tall, reach, fullness, seed, isCalm }: BodyFire, { core, body }: FlameColors): number {
    return this.add({
      iFrom: [from.x, from.y, from.z, bornAt], iTo: [from.x, from.y + tall + reach + Math.min(reach * PEAK_SHARE, PEAK_METERS), from.z, 0], iLook: [girth, lasts, seed, isCalm ? 3 : 2],
      iCore: [core.r, core.g, core.b, tall], iBody: [body.r, body.g, body.b, fullness],
    });
  }

  hold(index: number, from: Vector3, to: Vector3) {
    this.move(index, "iFrom", from.x, from.y, from.z);
    this.move(index, "iTo", to.x, to.y, to.z);
  }
}

/// Кілька язиків на тілі вищі за решту: стільки місця над звичайним полумʼям лишає їм обʼєм, і стільки ж віднімає шейдер.
const PEAK_SHARE = 1.2;
const PEAK_METERS = 0.35;
const FIND_LICK = `float findLick(float room){ return max(room/${1 + PEAK_SHARE},room-${PEAK_METERS}); }`;

const VERTEX = /* glsl */ `${FIND_LICK} uniform float uNow; attribute vec4 iFrom,iTo,iLook,iCore,iBody; varying vec3 vWorld; flat varying vec3 vFrom,vAxis,vSide,vCore,vBody; flat varying vec4 vShape,vTime; flat varying vec2 vFire;
void main(){
  float age=uNow-iFrom.w; vec3 way=iTo.xyz-iFrom.xyz; float len=length(way); if(age<0.||age>=iTo.w+iLook.y||iLook.x<=0.||len<.001){ gl_Position=vec4(2.,2.,2.,1.); return; }
  vAxis=way/len; vSide=normalize(cross(vAxis,abs(vAxis.y)>.9?vec3(1.,0.,0.):vec3(0.,1.,0.))); vec3 front=cross(vAxis,vSide);
  float isStream=step(.0001,iTo.w), around=iLook.w>1.5?iLook.x+findLick(len-iCore.w)*.48:iLook.x*mix(1.7,3.1,isStream), lid=iLook.w>1.5?.08:around; vFire=vec2(iCore.w,iBody.w); vFrom=iFrom.xyz; vCore=iCore.rgb; vBody=iBody.rgb; vShape=vec4(len,iLook.x,around,iLook.w); vTime=vec4(age,iTo.w,iLook.y,iLook.z);
  /// Десятикутник описаний довкола кола, тож ніде не зрізає полумʼя.
  vWorld=iFrom.xyz+vAxis*((position.y+.5)*(len+lid*2.)-lid)+(front*position.x+vSide*position.z)*around*1.06; gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);
}`;

const FRAGMENT = /* glsl */ `precision highp sampler3D; ${COMMON_PARS}${DEPTH_PARS}${COLOR_PARS} uniform float uDaylight; ${GLOW_PARS} uniform sampler3D uNoise; varying vec3 vWorld; flat varying vec3 vFrom,vAxis,vSide,vCore,vBody; flat varying vec4 vShape,vTime; flat varying vec2 vFire;
const int STEPS=30;
/// Крок міряється відстанню до полумʼя: рівні кроки проскакують тонкий жевривий край, і він береться зубцями.
const float NEAR=.06;
/// Струмінь: від пальця вузький, далі ширшає; голова рве повітря гострим клином, а хвіст відривається від руки й догоряє.
float shapeStream(float s, float age, out float jag){
  float len=vShape.x, head=min(age/vTime.y,1.)*len, spent=clamp((age-vTime.y)/vTime.z,0.,1.), tail=len*smoothstep(.3,1.,spent);
  if(s<tail-.02||s>head+vShape.y) return 0.;
  float nose=smoothstep(head+vShape.y,head-min(.55,len*.3),s), heel=smoothstep(tail-.02,tail+mix(.05,.6,smoothstep(.3,.5,spent)),s);
  jag=.5+.55*smoothstep(0.,.9,s)+.75*smoothstep(.35,1.,spent)+.35*(1.-nose); return vShape.y*mix(.3,1.,smoothstep(0.,.55,s))*nose*heel;
}
/// Язик: пузатий унизу, гострий угорі; під кінець відривається від місця й тане.
float shapeTongue(float s, float age, out float jag){
  float life=clamp(age/vTime.z,0.,1.), rise=smoothstep(0.,.35,life), lift=smoothstep(.55,1.,life), at=(s/vShape.x-lift*.35)/max(rise*(1.-lift*.35),.05);
  jag=.45+.8*lift; if(at<=-.08||at>=1.) return 0.; return vShape.y*pow(smoothstep(-.08,.2,at),.7)*pow(1.-max(at,0.),.75)*(1.-lift*.5);
}
${FIND_LICK}
/// Вогонь на тілі: язики зростаються внизу, вище рідшають і рвуться; що далі від тіла, то вище відносить полумʼя.
vec4 burnBody(vec3 p, vec3 d, float reach, float dust, float age){
  float tall=vFire.x, high=findLick(vShape.x-tall), girth=vShape.y, flow=age*(vShape.w>2.5?.35:1.), seed=vTime.w*9., swell=smoothstep(0.,.45,age)*(1.-smoothstep(vTime.z-.55,vTime.z,age));
  vec2 lean=(texture(uNoise,vec3(seed,flow*.3,.5)).rg-.5)*4.; float stride=max(reach/float(STEPS),.02), at=stride*dust, clear=1.; vec3 light=vec3(0.), deep=vBody*vBody*.6;
  for(int i=0;i<STEPS;i++){
    if(at>reach||clear<.04) break; vec3 q=p+d*at; at+=stride; float up=max(q.x-tall,0.)/high; q.yz-=lean*(up*up*.12+q.x*q.x*.03); float far=length(q.yz)-girth; if(far<-.2-girth*.6*min(up,1.)||far>high*.48) continue;
    /// Кожен язик має свій зріст, хилиться у свій бік і рветься вгорі; боки дихають хвилями, що біжать угору.
    float climb=q.x-max(far,0.)*1.3; vec2 bend=texture(uNoise,vec3(q.yz*1.1,climb*.3-flow*.45+seed)).rg-.5; float peak=smoothstep(-.06,.12,bend.r), above=up/mix(.4,(vShape.x-tall)/high,peak); if(above>1.) continue;
    float away=far+girth*.55*above*above-(bend.g+.03)*(.25+.6*high)*smoothstep(0.,.35,q.x), off=max(away,0.); vec2 side=q.yz+bend*(.08+.3*above)+seed;
    vec2 lick=texture(uNoise,vec3(side*1.35,climb*.46-flow*.8)).rg; float low=1.-smoothstep(-.06,.04+min(tall*.4,.3)*lick.r,q.x);
    float body=lick.r*.74+lick.g*.26-.66-above*mix(.62,.46,peak)+peak*.1*smoothstep(0.,.3,up)-off/high*mix(1.5,.75,peak)-.5*(1.-swell)+.16*(vFire.y-.7)-.35*low; if(body<=-.3) continue;
    float torn=texture(uNoise,vec3(side*2.6,climb*1.2-flow*1.9)).g; body+=torn*.36; if(body<=0.) continue;
    float heart=smoothstep(.14,.46,body)*(1.-above*.75); vec3 glow=mix(mix(deep,vBody*1.4,smoothstep(.02,.24,body)),vCore*2.2,heart); float dense=1.-exp(-stride*smoothstep(0.,.14,body)*(5.+15.*heart));
    light+=clear*liftGlow(glow)*(.45+.9*torn)*dense; clear*=1.-dense*.8;
  }
  return vec4(light,1.-clear);
}
void main(){
  vec3 ray=normalize(vWorld-cameraPosition), front=cross(vAxis,vSide); float isStream=step(.0001,vTime.y), age=vTime.x, around=vShape.z;
  float fromEye=distance(vWorld,cameraPosition), ends=findSceneWay(ray);
  vec3 start=vWorld-vFrom; vec3 p=vec3(dot(start,vAxis),dot(start,vSide),dot(start,front)), d=vec3(dot(ray,vAxis),dot(ray,vSide),dot(ray,front));
  float a=max(dot(d.yz,d.yz),1e-5), b=dot(p.yz,d.yz), c=dot(p.yz,p.yz)-around*around*1.13; float across=(-b+sqrt(max(b*b-a*c,0.)))/a;
  float lid=vShape.w>1.5?.08:around, cap=abs(d.x)<1e-4?1e3:((d.x>0.?vShape.x+lid:-lid)-p.x)/d.x; float reach=min(min(across,cap),ends-fromEye); if(reach<=0.) discard;
  float dust=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); if(vShape.w>1.5){ vec4 fire=burnBody(p,d,reach,dust,age); if(fire.a<.004) discard; gl_FragColor=vec4(liftShade(fire.rgb),fire.a); return; }
  float pace=reach/18., fine=vShape.y*NEAR*(.7+dust*.6); float at=fine*dust; vec3 light=vec3(0.); float clear=1.;
  float grain=1./max(vShape.y,.02); vec3 rim=liftGlow(vBody*mix(2.2,1.5,vShape.w));
  for(int i=0;i<STEPS;i++){
    if(at>reach) break; vec3 q=p+d*at; float s=q.x, jag; float wide=isStream>.5?shapeStream(s,age,jag):shapeTongue(s,age,jag); if(wide<=.0005){ at+=pace; continue; }
    float flow=isStream>.5?s*1.1-age*6.:s*.9/vShape.x*.5-age*1.5; vec2 sway=texture(uNoise,vec3(flow*.45,vTime.w,vTime.w*3.7)).rg-.5; sway.y=texture(uNoise,vec3(vTime.w*5.1,flow*.45,.3)).r-.5;
    vec2 off=q.yz-sway*vShape.y*(isStream>.5?2.6*smoothstep(0.,.7,s)*smoothstep(0.,.5,vShape.x-s+.12):3.2*clamp(s/vShape.x,0.,1.)); float r=length(off)/wide; if(r>1.6){ at+=max((r-1.5)*wide*.8,fine); continue; }
    /// Зерно міряється товщиною полумʼя, тож тонкий струмінь рветься так само, як товстий.
    vec2 n=texture(uNoise,vec3(off*grain*.085+vTime.w*7.,(flow-r*.3)*(isStream>.5?.4:1.))+vec3(0.,0.,vTime.w)).rg; float body=1.-r-(n.r*.75+n.g*.85-.62)*jag*1.7; float go=max(abs(body)*wide*.5,fine); at+=go; if(body<=0.) continue;
    /// Чорне полумʼя — темрява з тонким жевривом по краю: ширша облямівка зробила б його кольоровим.
    float isBlack=vShape.w, edge=smoothstep(0.,mix(.1,.05,isBlack),body)*(1.-smoothstep(mix(.1,.05,isBlack),mix(.42,.12,isBlack),body)), heart=smoothstep(mix(.12,.03,isBlack),mix(.5,.13,isBlack),body);
    vec3 glow; float cover; if(isBlack>.5){ glow=rim*edge*smoothstep(.3,.8,n.g)*.9+vCore*heart; cover=clamp(edge*.6+heart*1.3,0.,1.); }
    else { glow=mix(rim*.8,liftGlow(vCore*3.),heart)*(.5+n.g*.8); cover=clamp(smoothstep(0.,.35,body)*.55,0.,1.); }
    float dense=1.-exp(-go/vShape.y*mix(5.,14.,isBlack*heart)); light+=clear*glow*dense*max(cover,edge); clear*=1.-dense*cover; if(clear<.02) break;
  }
  float cover=1.-clear; if(max(cover,max(light.r,max(light.g,light.b)))<.004) discard; gl_FragColor=vec4(liftShade(light),cover);
}`;
