import { CustomBlending, OneFactor, OneMinusSrcAlphaFactor, type Color, type Data3DTexture, type IUniform } from "three";
import type { EffectClock } from "./effect-clock";
import { InstancedLayer, type Four } from "./instanced-layer";
import { shapeAllSpirits } from "./fell-shapes";

const CAPACITY = 24;
/// place — центр і мить появи; path — радіус, швидкість обертання, початковий кут, висота; look — тривалість, зріст, сімʼя, нахил кола.
export type Spirit = { place: Four; path: Four; look: Four; kind: number };

/// Прочанин у каптурі, крилатий вартовий і лицар, а для темного бога біс і жнець: справжні тіла з розвіяним подолом, кожен на власному колі навколо заклинача.
export class EffectSpirits extends InstancedLayer<"iPlace" | "iPath" | "iLook" | "iCore" | "iEdge"> {
  constructor(daylight: IUniform<number>, clock: EffectClock, noise: Data3DTexture, isCalm: boolean, capacity = CAPACITY) {
    const look = { shape: shapeAllSpirits(), side: 2 as const, uniforms: { uDaylight: daylight, uNow: clock.now, uFlow: { value: isCalm ? 0 : 1 }, uNoise: { value: noise } }, vertexShader: VERTEX };
    super(capacity, ["iPlace", "iPath", "iLook", "iCore", "iEdge"], [
      { ...look, order: 27, depthWrite: true, colorWrite: false, fragmentShader: `${READ_BODY} void main(){ if(vTime.y<.02||findSolid(findTorn())<.22) discard; gl_FragColor=vec4(0.); }` },
      { ...look, order: 28, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, fragmentShader: `${READ_BODY}${PAINT}` },
    ]);
  }

  raise({ place, path, look, kind }: Spirit, core: Color, edge: Color, slot?: number): number {
    return this.add({ iPlace: place, iPath: path, iLook: look, iCore: [core.r, core.g, core.b, kind], iEdge: [edge.r, edge.g, edge.b, 0] }, slot);
  }
}

const VERTEX = /* glsl */ `invariant gl_Position; uniform float uNow,uFlow; attribute vec4 iPlace,iPath,iLook,iCore,iEdge; attribute vec2 aBody; varying vec3 vWorld,vOut,vLocal,vCore,vEdge; varying vec2 vTime,vUv; varying float vPart;
void main(){
  float age=uNow-iPlace.w; float life=age/iLook.x; if(age<0.||life>=1.||iLook.x<=0.||abs(aBody.x-iCore.w)>.5){ gl_Position=vec4(2.,2.,2.,1.); return; }
  float rise=smoothstep(0.,min(.1,.6/iLook.x),life); float leave=smoothstep(1.-min(.14,1.2/iLook.x),1.,life); float turn=iPath.z+iPath.y*age*uFlow; float heading=sign(iPath.y); bool isWing=abs(aBody.y-2.)<.5||aBody.y>9.5; bool isBlade=abs(aBody.y-5.)<.5; float low=isWing||aBody.y>4.5?0.:1.-smoothstep(-.4,1.05,position.y); float trail=low*low*uFlow;
  /// Здалеку лезо не тонше за піксель: інакше меч розсипається на крапки.
  vec3 p=position; if(isBlade){ vec3 along=vec3(.2776,.8974,.3429); vec3 hilt=vec3(.36,1.3,.3); vec3 off=p-hilt; float up=dot(off,along); vec3 side=off-along*up; p=hilt+along*up+side*(up>.2?clamp(distance(cameraPosition,iPlace.xyz)*.1,1.,3.2):1.); }
  if(isWing){ float beat=sin(age*3.1+iLook.z*40.)*uFlow; float span=abs(p.x); p.y+=beat*span*span*.2; p.z-=(beat*.5+.5)*span*.1; }
  p.z+=(p.y-1.)*.16; float bend=turn-heading*trail*.7*iLook.y/max(iPath.x,.5); vec3 out3=vec3(cos(bend),0.,sin(bend)); vec3 ahead=vec3(-sin(bend),0.,cos(bend))*heading;
  float sway=(sin(p.y*4.2-age*3.4+iLook.z*30.)*.09+sin(p.y*9.-age*5.1+iLook.z*11.)*.035)*low*uFlow; float radius=iPath.x*mix(.25,1.,rise); float height=iPath.w+sin(age*1.3*uFlow+iLook.z*25.)*.13+sin(turn+iLook.z*9.)*iLook.w-(1.-rise)*.8+leave*.9;
  vec3 base=iPlace.xyz+out3*radius+vec3(0.,height,0.); vWorld=base+(out3*(p.x+sway)+vec3(0.,p.y+trail*.1,0.)+ahead*p.z)*iLook.y; vOut=normalize(out3*normal.x+vec3(0.,normal.y,0.)+ahead*normal.z); vLocal=position; vUv=uv; vPart=aBody.y; vCore=iCore.rgb; vEdge=iEdge.rgb; 
  /// Дух між оком і заклиначем або впритул до ока прозорішає весь: першими читаються живі.
  vec3 heart=base+vec3(0.,1.1*iLook.y,0.); vec3 toHero=iPlace.xyz+vec3(0.,1.1,0.)-cameraPosition; float whole=length(toHero); vec3 line=toHero/max(whole,.01); float ahead2=dot(heart-cameraPosition,line); float aside=length(heart-cameraPosition-line*ahead2);
  float isBlocking=(1.-smoothstep(.5,1.15,aside))*smoothstep(.2,.7,whole-ahead2); float clear3=smoothstep(1.5,3.8,distance(cameraPosition,heart))*(1.-.86*isBlocking);
  vTime=vec2(age*uFlow+iLook.z*13.,rise*(1.-leave)*max(clear3,.07)); gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.); }`;

/// Поділ розходиться на пасма й тане в дим; пера крила — два ряди з круглими кінцями.
const READ_BODY = /* glsl */ `precision highp sampler3D; uniform sampler3D uNoise; varying vec3 vWorld,vOut,vLocal,vCore,vEdge; varying vec2 vTime,vUv; varying float vPart;
float findTorn(){ vec3 p=vec3(vLocal.x*.9,vLocal.y*.42+vTime.x*.16,vLocal.z*.9)+vTime.x*vec3(.01,0.,.013); vec2 a=texture(uNoise,p).rg; return a.r*.62+a.g*.38; }
bool isPart(float part){ return abs(vPart-part)<.5; }
float findFeather(float count,float ends){ float across=abs(fract(vUv.x*count)-.5)*2.; return ends-across*across*.13-vUv.y; }
/// Перетинка між пальцями втягнута дугою й місцями прорвана.
float findMembrane(){ float across=abs(fract(vUv.x*5.)-.5)*2.; return 1.-(1.-across*across)*.34-vUv.y; }
float findSolid(float torn){
  if(isPart(10.)) return step(0.,findMembrane())*step(texture(uNoise,vLocal*1.7).g,mix(1.,.66,smoothstep(.3,.9,vUv.y)));
  if(isPart(2.)) return max(step(0.,findFeather(15.,1.)),step(0.,findFeather(21.,.52)));
  if(!isPart(0.)) return 1.;
  float strand=texture(uNoise,vec3(vLocal.x*3.4,vLocal.y*.28+vTime.x*.07,vLocal.z*3.4)).g; float hem=smoothstep(-.1,.42,vLocal.y-.06-(torn-.45)*1.9*(1.-smoothstep(.45,1.2,vLocal.y))); return hem*mix(smoothstep(.36,.6,strand),1.,smoothstep(.05,.8,vLocal.y)); }`;

const PAINT = /* glsl */ `
uniform float uDaylight;
void main(){
  float torn=findTorn(); float solid=findSolid(torn)*vTime.y; if(solid<.004) discard;
  vec3 eye=normalize(cameraPosition-vWorld); vec3 n=normalize(vOut); float under=smoothstep(-.04,-.3,dot(n,eye)); bool isInside=dot(n,eye)<0.; if(isInside) n=-n;
  if(isPart(0.)||isPart(4.)){ float weave=texture(uNoise,vLocal*vec3(1.3,.32,1.3)).r*.03+texture(uNoise,vLocal*vec3(4.,1.,4.)).g*.003; vec3 dx=dFdx(vWorld), dy=dFdy(vWorld), r1=cross(dy,n), r2=cross(n,dx); float det=dot(dx,r1); n=normalize(abs(det)*n-sign(det)*(dFdx(weave)*r1+dFdy(weave)*r2)); }
  float facing=max(dot(n,eye),0.); float key=max(dot(n,normalize(vec3(.35,.8,.45))),0.); float above=smoothstep(.45,.85,eye.y); float halo=pow(max(1.-abs(dot(normalize(vOut),eye)),0.),2.4); float rim=halo*(.55+.45*key);
  float form=.13+.09*(n.y*.5+.5)+.36*pow(key,1.6); float line=0.; float glow=0.; float cover=.1+form*.45; float chest=smoothstep(.1,1.25,vLocal.y);
  float wisp=smoothstep(.5,.72,texture(uNoise,vec3(vLocal.x*1.1,vLocal.y*.8-vTime.x*.09,vLocal.z*1.1)).r)*.16;
  if(isPart(0.)||isPart(4.)) form+=wisp*chest;
  if(isPart(1.)){ float side=abs(vLocal.x); float isFace=step(1.44,vLocal.y)*step(.04,vLocal.z); float socket=smoothstep(.024,.006,length(vec2(side-.029,(vLocal.y-1.546)*1.3)))*isFace; float brow=smoothstep(.0055,.002,abs(vLocal.y-1.5685+(side-.03)*(side-.03)*9.))*smoothstep(.008,.014,side)*smoothstep(.052,.044,side)*isFace; float lips=smoothstep(.007,.002,abs(vLocal.y-1.4875))*smoothstep(.026,.014,side)*isFace;
    form=(.12+.95*pow(key,1.3))*(1.-socket*.55)*(1.-brow*.5)*(1.-lips*.4); cover=.66+socket*.15; }
  if(isPart(6.)){ form=.9; cover=.9; glow=.7; }
  if(isPart(7.)){ float strand=abs(fract(vUv.y*6.+sin(vUv.x*9.)*.35)-.5)*2.; form=(.08+.72*pow(key,1.3))*(.55+.45*strand); cover=.5+form*.35; }
  if(isPart(2.)){ float upper=findFeather(21.,.52); bool isUpper=upper>0.; float edge=isUpper?upper:findFeather(15.,1.); float across=abs(fract(vUv.x*(isUpper?21.:15.))-.5)*2.; line=(smoothstep(.05,0.,edge)*.3+smoothstep(.1,.0,across)*.14+smoothstep(.05,.0,vUv.y)*.4)*(1.-above*.75); form=((isUpper?.2:.1)+key*.24)*(1.-smoothstep(.6,1.,across)*.45)*(1.-above*.6); cover=mix(.42,.2,above); }
  if(isPart(3.)||isPart(5.)){ float shine=pow(max(dot(reflect(-eye,n),normalize(vec3(.35,.8,.45))),0.),18.); form=(.07+key*.34+shine*.9)*(isPart(5.)?1.5:1.); rim*=1.4; cover=.55+shine*.3+(isPart(5.)?.2:0.); }
  if(isPart(8.)){ form=(.1+.8*pow(key,1.4))*(.8+.2*texture(uNoise,vLocal*vec3(3.,1.2,3.)).r); cover=.72+form*.2; }
  if(isPart(9.)){ form=.012; rim=0.; cover=.92; }
  if(isPart(10.)){ float across=abs(fract(vUv.x*5.)-.5)*2.; float rib=smoothstep(.86,1.,across); float arm=smoothstep(.02,.0,vUv.y); line=(rib*.3+smoothstep(.05,0.,findMembrane())*.22)*(1.-arm)*(1.-above*.6); form=(.05+key*.2)*(1.-above*.4)+arm*(.1+key*.6)+wisp*.5; cover=mix(.6,.42,above)+arm*.3; }
  if(isPart(4.)){ line=smoothstep(.93,1.,vUv.y)*.35; }
  /// Виворіт подолу, каптура й шолома — тінь: крізь одного духа не видно нутрощів іншого.
  if(!isPart(2.)&&!isPart(10.)){ form=mix(form,.1+.08*key,under); rim*=1.-under; line*=1.-under; cover=mix(cover,max(cover,.5),under); }
  vec3 tone=mix(vEdge,vCore,clamp(form*.9+rim*.4,0.,1.))*form+mix(vEdge,vCore,.75)*(rim*.85+line)*(.25+chest*.75)+vCore*glow; tone*=1.+.9*uDaylight; cover=clamp(cover*(1.+.55*uDaylight)+rim*.3+line*.2+glow,0.,.92)*mix(.08,1.,chest)*mix(1.,.68,above*(1.-step(4.5,vPart)));
  gl_FragColor=vec4(tone*solid,cover*solid); }`;
