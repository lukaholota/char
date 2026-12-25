import { AdditiveBlending, PlaneGeometry, type Color, type Vector3 } from "three";
import { READ_FRONT, type EffectClock } from "./effect-clock";
import { InstancedLayer } from "./instanced-layer";
import { DEPTH_PARS, type SceneDepth } from "./scene-depth";

const CAPACITY = { high: 1800, light: 800 };
/// 0 — летить і падає, 1 — кружляє навколо місця, 2 — стягується до місця, 3 — їде на хвилі (way — весь шлях, pull — за скільки секунд).
export type SparkMove = 0 | 1 | 2 | 3;
export type Spark = { at: Vector3; way: readonly [number, number, number]; bornAt: number; lasts: number; size: number; pull: number; limit: number; seed: number; move: SparkMove; glow: number };

export class EffectSparks extends InstancedLayer<"iFrom" | "iWay" | "iLook" | "iTint"> {
  constructor(clock: EffectClock, depth: SceneDepth, isLight: boolean) {
    super(CAPACITY[isLight ? "light" : "high"], ["iFrom", "iWay", "iLook", "iTint"], [{ shape: new PlaneGeometry(1, 1), order: 33, blending: AdditiveBlending, uniforms: { ...depth.uniforms, uNow: clock.now }, vertexShader: VERTEX, fragmentShader: FRAGMENT }]);
  }

  throw({ at, way, bornAt, lasts, size, pull, limit, seed, move, glow }: Spark, tint: Color) {
    this.add({ iFrom: [at.x, at.y, at.z, bornAt], iWay: [...way, lasts], iLook: [size, pull, limit, seed], iTint: [tint.r * glow, tint.g * glow, tint.b * glow, move] });
  }
}

const VERTEX = /* glsl */ `${READ_FRONT} uniform float uNow; attribute vec4 iFrom,iWay,iLook,iTint; varying vec2 vAt; varying vec3 vTint; varying float vFade; varying float vFar; varying float vSnow,vRoll;
vec3 turnAround(vec3 o, float turn){ float c=cos(turn), s=sin(turn); return vec3(o.x*c-o.z*s,o.y,o.x*s+o.z*c); }
vec3 findSpot(float age, float life){
  if(iTint.w>2.5){ float past=max(age-iLook.y,0.); vec3 moved=iWay.xyz*findFront(age/iLook.y); float path=length(moved); moved*=min(1.,iLook.z/max(path,.001)); return iFrom.xyz+moved+vec3(sin(age*9.+iLook.w*30.)*.05,sin(age*7.+iLook.w*70.)*.05-past*past*1.6,cos(age*8.+iLook.w*50.)*.05); }
  if(iTint.w>1.5){ float left=1.-life*life*(3.-2.*life); return iFrom.xyz+turnAround(iWay.xyz,(1.-left)*iLook.y)*left; }
  if(iTint.w>.5){ float turn=iLook.w*6.2831853+age*iWay.z; return iFrom.xyz+vec3(cos(turn)*iWay.x,iWay.y+sin(age*1.7+iLook.w*40.)*.12-iLook.y*age,sin(turn)*iWay.x); }
  float drag=1.9; float gone=(1.-exp(-drag*age))/drag; vec3 moved=iWay.xyz*gone; float path=length(moved); moved*=min(1.,iLook.z/max(path,.001));
  return iFrom.xyz+moved+vec3(sin(age*7.+iLook.w*30.)*.03,-iLook.y*(age-gone)/drag,cos(age*6.+iLook.w*50.)*.03);
}
void main(){
  float age=uNow-iFrom.w; float life=age/iWay.w; if(age<0.||life>=1.||iWay.w<=0.){ gl_Position=vec4(2.,2.,2.,1.); return; }
  vec3 at=findSpot(age,life); vec3 before=findSpot(max(age-.03,0.),max((age-.03)/iWay.w,0.)); vec3 track=at-before; float length3=length(track);
  vec3 eye=normalize(cameraPosition-at); vec3 up=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]); vec3 way=length3>.004?track/length3:up; vec3 side=cross(way,eye); side=length(side)>.01?normalize(side):vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]);
  float far=distance(cameraPosition,at); float size=iLook.x*(1.-life*.6); float width=max(size,far*.0011); float stretch=max(width,min(length3,iLook.x*22.)*.5+size);
  vSnow=step(2.5,iTint.w); vRoll=fract(iLook.w*17.3); vAt=position.xy*2.; vTint=iTint.rgb; vFade=pow(1.-life,1.4)*min(1.,age*26.)*min(1.,size/width)*(.8+.2*sin(age*13.+iLook.w*90.)); if(iTint.w>2.5) vFade=smoothstep(.12,.6,findFront(age/iLook.y))*(1.-smoothstep(.7,1.,life))*min(1.,size/width)*(.75+.25*sin(age*11.+iLook.w*90.)); else if(iTint.w>1.5) vFade=smoothstep(0.,.35,life)*(1.-smoothstep(.9,1.,life));
  vec3 world=at+side*position.x*width*2.+way*position.y*stretch*2.; vec4 seen=viewMatrix*vec4(world,1.); vFar=-seen.z; gl_Position=projectionMatrix*seen; }`;

const FRAGMENT = /* glsl */ `${DEPTH_PARS} varying vec2 vAt; varying vec3 vTint; varying float vFade; varying float vFar; varying float vSnow,vRoll;
/// Обрис кожної іскри свій: хвіст звужується, голова зсунута, край щерблений — однакові овали читаються як конфеті.
void main(){ vec2 at=vAt; if(vSnow<.5){ at.x*=mix(1.,2.3,smoothstep(.35,-1.,vAt.y))*mix(.8,1.35,vRoll); at.x+=sin(vAt.y*4.+vRoll*30.)*.16; at.y=vAt.y*mix(1.,1.5,fract(vRoll*7.))-.18*(fract(vRoll*13.)-.5); } float body=max(1.-dot(at,at),0.); float core=smoothstep(.5,0.,abs(at.x))*smoothstep(.7,0.,abs(at.y)); float soft=smoothstep(0.,.08,readSceneFar(gl_FragCoord.xy)-vFar+.03); gl_FragColor=vec4(vTint*mix(body*body+core*1.6,body*body*body*1.5,vSnow)*vFade*soft,1.); }`;
