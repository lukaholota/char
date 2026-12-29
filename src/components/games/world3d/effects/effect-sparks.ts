import { CustomBlending, DoubleSide, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, type Color, type Vector3 } from "three";
import type { Chip } from "@/rules/world3d/spells/effect-steps";
import { READ_FRONT, type EffectClock } from "./effect-clock";
import { InstancedLayer } from "./instanced-layer";
import { DEPTH_PARS, GLOW_PARS, type SceneDepth } from "./scene-depth";

const CAPACITY = { high: 1800, light: 800 };
/// 0 — летить і падає, 1 — кружляє навколо місця, 2 — стягується до місця, 3 — їде на хвилі, 4 — летить разом зі снарядом (way — весь шлях, pull — за скільки секунд).
export type SparkMove = 0 | 1 | 2 | 3 | 4;
export type Spark = { at: Vector3; way: readonly [number, number, number]; bornAt: number; lasts: number; size: number; pull: number; limit: number; seed: number; move: SparkMove; glow: number; chip?: Chip };
/// Порядок збігається з номерами у drawChip.
const CHIPS: readonly Chip[] = ["card", "leaf", "petal", "feather", "blade", "coin", "grain", "shard"];

export class EffectSparks extends InstancedLayer<"iFrom" | "iWay" | "iLook" | "iTint"> {
  constructor(uDaylight: { value: number }, clock: EffectClock, depth: SceneDepth, isLight: boolean) {
    super(CAPACITY[isLight ? "light" : "high"], ["iFrom", "iWay", "iLook", "iTint"], [{ shape: new PlaneGeometry(1, 1), order: 33, side: DoubleSide, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, uniforms: { ...depth.uniforms, uNow: clock.now, uDaylight }, vertexShader: VERTEX, fragmentShader: FRAGMENT }]);
  }

  throw({ at, way, bornAt, lasts, size, pull, limit, seed, move, glow, chip }: Spark, tint: Color) {
    this.add({ iFrom: [at.x, at.y, at.z, bornAt], iWay: [...way, lasts], iLook: [size, pull, limit, seed], iTint: [tint.r * glow, tint.g * glow, tint.b * glow, move + (chip ? CHIPS.indexOf(chip) + 1 : 0) * 10] });
  }
}

const VERTEX = /* glsl */ `${READ_FRONT} uniform float uNow; attribute vec4 iFrom,iWay,iLook,iTint; varying float vChip; float move; varying vec2 vAt; varying vec3 vTint; varying float vFade; varying float vFar; varying float vSnow,vRoll;
vec3 turnAround(vec3 o, float turn){ float c=cos(turn), s=sin(turn); return vec3(o.x*c-o.z*s,o.y,o.x*s+o.z*c); }
vec3 findSpot(float age, float life){
  if(move>3.5){ float u=clamp(age/iLook.y,0.,1.); return iFrom.xyz+iWay.xyz*u*u*(1.8-.8*u); }
  if(move>2.5){ float past=max(age-iLook.y,0.); vec3 moved=iWay.xyz*findFront(age/iLook.y); float path=length(moved); moved*=min(1.,iLook.z/max(path,.001)); return iFrom.xyz+moved+vec3(sin(age*9.+iLook.w*30.)*.05,sin(age*7.+iLook.w*70.)*.05-past*past*1.6,cos(age*8.+iLook.w*50.)*.05); }
  if(move>1.5){ float left=1.-life*life*(3.-2.*life); return iFrom.xyz+turnAround(iWay.xyz,(1.-left)*iLook.y)*left; }
  if(move>.5){ float turn=iLook.w*6.2831853+age*iWay.z; return iFrom.xyz+vec3(cos(turn)*iWay.x,iWay.y+sin(age*1.7+iLook.w*40.)*.12-iLook.y*age,sin(turn)*iWay.x); }
  float drag=1.9; float gone=(1.-exp(-drag*age))/drag; vec3 moved=iWay.xyz*gone; float path=length(moved); moved*=min(1.,iLook.z/max(path,.001));
  return iFrom.xyz+moved+vec3(sin(age*7.+iLook.w*30.)*.03,-iLook.y*(age-gone)/drag,cos(age*6.+iLook.w*50.)*.03);
}
void main(){
  vChip=floor(iTint.w*.1+.01); move=iTint.w-vChip*10.; float age=uNow-iFrom.w; float life=age/iWay.w; if(age<0.||life>=1.||iWay.w<=0.){ gl_Position=vec4(2.,2.,2.,1.); return; }
  vec3 at=findSpot(age,life); vec3 before=findSpot(max(age-.03,0.),max((age-.03)/iWay.w,0.)); vec3 track=at-before; float length3=length(track);
  vec3 eye=normalize(cameraPosition-at); vec3 up=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]); vec3 way=length3>.004?track/length3:up; vec3 side=cross(way,eye); side=length(side)>.01?normalize(side):vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]);
  float far=distance(cameraPosition,at); float size=iLook.x*(1.-life*.6); float width=max(size,far*.0011); float stretch=max(width,min(length3,iLook.x*22.)*.5+size);
  vSnow=step(2.5,move); vRoll=fract(iLook.w*17.3); vAt=position.xy*2.; vTint=iTint.rgb; vFade=pow(1.-life,1.4)*min(1.,age*26.)*min(1.,size/width)*(.8+.2*sin(age*13.+iLook.w*90.)); if(move>2.5) vFade=smoothstep(.12,.6,findFront(age/iLook.y))*(1.-smoothstep(.7,1.,life))*min(1.,size/width)*(.75+.25*sin(age*11.+iLook.w*90.)); else if(move>1.5) vFade=smoothstep(0.,.35,life)*(1.-smoothstep(.9,1.,life));
  if(vChip>.5){
    if(vChip>1.5&&vChip<4.5) at+=vec3(sin(age*2.1+iLook.w*40.),0.,cos(age*1.7+iLook.w*60.))*.14*min(age,1.);
    float spin=iLook.w*40.+(1.-exp(-1.6*age))*(9.+iLook.w*7.); float roll=iLook.w*97.+age*2.2; vec3 across=vec3(cos(roll),0.,sin(roll)); vec3 along=cross(across,vec3(0.,1.,0.))*cos(spin)+vec3(0.,sin(spin),0.); float big=max(iLook.x,far*.0034);
    if((vChip>4.5&&vChip<5.5||vChip>7.5||move>3.5)&&length3>.004){ along=way; across=side; if(vChip<5.5&&move>.5&&move<1.5){ float tilt=(vRoll-.5)*2.7; along=way*cos(tilt)+vec3(0.,sin(tilt),0.); across=normalize(cross(along,eye)+vec3(.001,0.,0.)); } }
    vFade=min(1.,age*18.)*(1.-smoothstep(.72,1.,life)); vec4 seen=viewMatrix*vec4(at+(across*position.x+along*position.y*1.4)*big*2.,1.); vFar=-seen.z; gl_Position=projectionMatrix*seen; return; }
  vec3 world=at+side*position.x*width*2.+way*position.y*stretch*2.; vec4 seen=viewMatrix*vec4(world,1.); vFar=-seen.z; gl_Position=projectionMatrix*seen; }`;

const FRAGMENT = /* glsl */ `${DEPTH_PARS} uniform float uDaylight; ${GLOW_PARS}varying vec2 vAt; varying vec3 vTint; varying float vFade; varying float vFar; varying float vSnow,vRoll; varying float vChip;
/// Лице — світле поле з ромбом масті, сорочка — суцільна барва з тонкою рамкою.
vec4 paintCard(){
  vec2 at=vec2(vAt.x,vAt.y*1.4); vec2 left=vec2(1.,1.4)-abs(at); float crisp=max(fwidth(at.x)+fwidth(at.y),.02); float edge=min(left.x,left.y); vec2 corner=max(.22-left,0.); float shape=smoothstep(0.,crisp,min(edge,.22-length(corner)));
  float pip=1.-smoothstep(-crisp,crisp,abs(at.x)/.42+abs(at.y)/.62-1.); float frame=smoothstep(crisp,0.,abs(edge-.16)-.035);
  vec3 face=mix(vec3(.82,.78,.7),vTint,max(pip,frame*.55)); vec3 back=mix(vTint*.55,vec3(.82,.78,.7),max(frame,pip*.5));
  return vec4(gl_FrontFacing?face:back,1.)*shape;
}
/// Легкі шматки малює одна функція: обрис від тіла листка до зерна, далі жилка, стрижень чи обід.
vec4 drawChip(float chip){
  if(chip<1.5) return paintCard();
  vec2 at=vAt; float side=abs(at.x), up=at.y, crisp=max(fwidth(at.x)+fwidth(at.y),.03); vec3 tint=vTint*(gl_FrontFacing?1.:.72)*(.82+.36*vRoll); float left=0.;
  if(chip<2.5){ left=.6*pow(max(1.-up*up,0.),.8)*(1.-.3*up)-side; tint*=1.-.35*smoothstep(.06,.02,side)-.16*smoothstep(.7,.95,abs(sin((up+side*.8)*11.))); }
  else if(chip<3.5){ left=.78*sqrt(max(1.-up*up,0.))*smoothstep(-1.15,.7,up)-side-.16*smoothstep(.62,1.,up)*(1.-side*2.); tint=mix(tint,tint*.7+.3,smoothstep(-.2,1.,up)); }
  else if(chip<4.5){ float barb=.42*pow(max(1.-up*up*up*up,0.),.7)*smoothstep(-.95,-.45,up)-side-.12*step(.97,sin(up*13.+at.x*6.+vRoll*9.)); left=max(barb,.035-side); tint*=1.+.3*smoothstep(.06,.02,side)-.18*abs(sin((up-side)*26.)); }
  else if(chip<5.5){ float edge=min(.19*min((1.-up)/.7,1.),up+.42)-side; float guard=min(.44-side,.07-abs(up+.44)); float grip=min(.085-side,min(-.44-up,up+.9)); float knob=.13-length(vec2(at.x,(up+.88)*1.4)); left=max(max(edge,guard),max(grip,knob)); bool isSteel=up>-.36; tint*=isSteel?mix(.7,1.,step(0.,at.x))+.3*smoothstep(.04,.012,abs(at.x-.03))*smoothstep(.75,.2,up):.8; if(!isSteel&&guard<0.) tint*=vec3(.78,.6,.46); }
  else if(chip<6.5){ float far=length(at); left=.78-far; tint*=1.+.45*smoothstep(.09,.03,abs(far-.62))-.3*smoothstep(.34,.28,far); }
  else if(chip<7.5){ float turn=atan(at.y,at.x); left=.62+.16*sin(turn*3.+vRoll*20.)-length(at); }
  else { float ridge=at.x+up*.07; left=.3*min((up+1.)/.55,(1.-up)/1.45)-side; tint*=mix(.5,1.05,step(0.,ridge)); tint+=.5*smoothstep(.05,.01,abs(ridge)); return vec4(tint,.9)*smoothstep(0.,crisp,left); }
  return vec4(tint,1.)*smoothstep(0.,crisp,left);
}
/// Обрис кожної іскри свій: хвіст звужується, голова зсунута, край щерблений — однакові овали читаються як конфеті.
void main(){ float near=smoothstep(0.,.08,readSceneFar(gl_FragCoord.xy)-vFar+.03); if(vChip>.5){ gl_FragColor=drawChip(floor(vChip+.5))*vFade*near; return; } vec2 at=vAt; if(vSnow<.5){ at.x*=mix(1.,2.3,smoothstep(.35,-1.,vAt.y))*mix(.8,1.35,vRoll); at.x+=sin(vAt.y*4.+vRoll*30.)*.16; at.y=vAt.y*mix(1.,1.5,fract(vRoll*7.))-.18*(fract(vRoll*13.)-.5); } float body=max(1.-dot(at,at),0.); float core=smoothstep(.5,0.,abs(at.x))*smoothstep(.7,0.,abs(at.y)); gl_FragColor=vec4(vTint*mix(body*body+core*1.6,body*body*body*1.5,vSnow)*vFade*near,0.); gl_FragColor.rgb=liftGlow(gl_FragColor.rgb); }`;
