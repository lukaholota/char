import { DoubleSide, RingGeometry, type Color, type Vector3, type Data3DTexture } from "three";
import { COMMON_PARS, type SharedUniforms } from "../world-material";
import type { EffectClock } from "./effect-clock";
import { InstancedLayer } from "./instanced-layer";
import { COLOR_PARS, DEPTH_PARS, GLOW_PARS, type SceneDepth } from "./scene-depth";

const CAPACITY = 3;
/// at — середина на підлозі, deep — на скільки багнюка вища за підлогу, метри.
export type Mire = { at: Vector3; bornAt: number; radius: number; deep: number; lasts: number; opens: number; seed: number; isCalm: boolean; colors: { core: Color; body: Color; edge: Color; dark: Color } };

/// Камінь тріскає на грані, грані тонуть, і лишається густа багнюка: важко дихає, лисніє й булькає.
/// shortcut: лежить рівно від підлоги під серединою, як і вир; брати висоту під кожною точкою, коли болото ставитимуть на схилі.
export class EffectMires extends InstancedLayer<"iFrom" | "iLook" | "iMatter" | "iBody" | "iEdge" | "iDark"> {
  constructor(clock: EffectClock, shared: SharedUniforms, depth: SceneDepth, noise: Data3DTexture) {
    super(CAPACITY, ["iFrom", "iLook", "iMatter", "iBody", "iEdge", "iDark"], [{
      shape: new RingGeometry(0.004, 1, 128, 56), order: 7, side: DoubleSide, depthWrite: true, uniforms: { ...shared, ...depth.uniforms, uNoise: { value: noise }, uNow: clock.now }, vertexShader: VERTEX, fragmentShader: `${depth.hasColor ? "#define SHOWN\n" : ""}${FRAGMENT}`,
    }]);
  }

  soften({ at, bornAt, radius, deep, lasts, opens, seed, isCalm, colors: { core, body, edge, dark } }: Mire) {
    this.add({
      iFrom: [at.x, at.y, at.z, bornAt], iLook: [radius, lasts, opens, seed], iMatter: [deep, isCalm ? 0 : 1, core.r, core.g],
      iBody: [body.r, body.g, body.b, core.b], iEdge: [edge.r, edge.g, edge.b, 0], iDark: [dark.r, dark.g, dark.b, 0],
    });
  }
}

const VERTEX = /* glsl */ `precision highp sampler3D; uniform float uNow; uniform sampler3D uNoise; attribute vec4 iFrom,iLook,iMatter,iBody,iEdge,iDark; varying vec3 vWorld,vOut,vCore,vBody,vEdge,vDark; varying vec4 vPlace,vTime;
float age, open, still;
float findHeight(vec2 d){
  vec2 p=d*iLook.x; float r=length(d); vec2 wide=texture(uNoise,vec3(p*.09,iLook.w+age*.012)).rg, near=texture(uNoise,vec3(p*.21+wide*.2,iLook.w*2.+age*.03)).rg; float rim=r+(wide.x-.48)*.7+(near.y-.45)*.16;
  float shore=smoothstep(.98,.74,rim)*smoothstep(0.,.12,open*1.12-rim); return iMatter.x*shore*(1.-still)*(.55+1.5*(near.x-.3)+.5*sin(r*9.-age*.9+wide.y*9.)*.25); }
void main(){
  age=uNow-iFrom.w; if(age<0.||age>=iLook.y||iLook.x<=0.){ gl_Position=vec4(2.,2.,2.,1.); return; } still=smoothstep(.86,1.,age/iLook.y); float life=age/iLook.y; if(iMatter.y<.5) age=iLook.z; open=clamp(age/iLook.z,0.,1.); open=1.-pow(1.-open,1.8);
  vec2 d=position.xy; float e=.02, here=findHeight(d); vec3 sideX=vec3(e*iLook.x,findHeight(d+vec2(e,0.))-here,0.), sideZ=vec3(0.,findHeight(d+vec2(0.,e))-here,e*iLook.x);
  vOut=normalize(cross(sideZ,sideX)); vWorld=iFrom.xyz+vec3(d.x*iLook.x,max(here,0.)+.015,d.y*iLook.x); vPlace=vec4(d*iLook.x,open,iLook.x); vTime=vec4(age,life,iLook.w,1.-still); vCore=vec3(iMatter.zw,iBody.w); vBody=iBody.rgb; vEdge=iEdge.rgb; vDark=iDark.rgb; gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.); }`;

const FRAGMENT = /* glsl */ `precision highp sampler3D; ${COMMON_PARS}${DEPTH_PARS} uniform sampler3D uNoise; ${COLOR_PARS} uniform float uDaylight; ${GLOW_PARS} varying vec3 vWorld,vOut,vCore,vBody,vEdge,vDark; varying vec4 vPlace,vTime;
vec2 readNoise(vec3 p){ return texture(uNoise,p).rg; }
vec2 rollDice(vec2 cell){ return fract(sin(vec2(dot(cell,vec2(12.9,78.2)),dot(cell,vec2(39.3,11.1)))+vTime.z*9.)*43758.5); }
/// Грані бруківки: відстань до шва й власний нахил кожної.
vec4 findFacet(vec2 p){ vec2 cell=floor(p), part=fract(p); float best=9., next=9.; vec2 mine=vec2(0.); for(int i=0;i<9;i++){ vec2 step2=vec2(float(i%3)-1.,float(i/3)-1.); vec2 dice=rollDice(cell+step2); float far=length(step2+.5+(dice-.5)*.8-part); if(far<best){ next=best; best=far; mine=dice; } else next=min(next,far); } return vec4(next-best,mine,best); }
/// Бульбашка надимається, лускає й лишає кільце. xy — нахил, z — стінка бульбашки.
vec3 findBubble(vec2 p, float size, float pace){
  vec2 cell=floor(p/size), dice=rollDice(cell); float beat=vTime.x*pace*(.6+.7*dice.y)+dice.x*7.; dice=rollDice(cell+floor(beat)*3.7); beat=fract(beat); if(dice.x>.55) return vec3(0.); vec2 off=p-(cell+.5+(dice-.5)*.45)*size; float r=length(off), wide=size*(.1+.12*dice.y);
  if(beat<.62){ float grown=wide*sqrt(beat/.62); float inside=smoothstep(grown,grown*.8,r); return vec3(off/max(grown,.01)*inside*1.5,inside); }
  float late=(beat-.62)/.38; float ring=(r-wide*(1.+late*1.8))/(wide*.45); return vec3(off/max(r,.01)*-ring*exp(-ring*ring)*1.6*(1.-late),0.); }
void main(){
  vec2 p=vPlace.xy; float r=length(p)/vPlace.w; vec2 wide=readNoise(vec3(p*.09,vTime.z+vTime.x*.012)), near=readNoise(vec3(p*.21+wide*.2,vTime.z*2.+vTime.x*.03)), fine=readNoise(vec3(p*.7+near*.3,vTime.x*.05)), grit=readNoise(vec3(p*2.3,.4));
  float rim=r+(wide.x-.48)*.7+(near.y-.45)*.16; float inside=min(.98-rim,vPlace.z*1.12-rim); if(inside<0.) discard; float melt=smoothstep(.02,.2,vPlace.z*1.12-rim+(fine.x-.48)*.12);
  vec3 eye=normalize(cameraPosition-vWorld), key=normalize(uSunWay+vec3(0.,.5,0.)); vec4 lit=readLight(vWorld+vec3(0.,.4,0.)); vec3 air=uFogNear*1.1*mix(.35,1.,lit.a)+uAmbient*.5+lit.rgb*1.2;
  vec3 big=findBubble(p,1.1,.42), small=findBubble(p+7.3,.52,.6); vec2 lean=(big.xy+small.xy*.8)*melt; vec2 folds=vec2(readNoise(vec3(p*.7+near*.3+vec2(.03,0.),vTime.x*.05)).x,readNoise(vec3(p*.7+near*.3+vec2(0.,.03),vTime.x*.05)).x)-fine.x;
  vec3 mudOut=normalize(vOut+vec3(lean.x-folds.x*3.2,0.,lean.y-folds.y*3.2)); float drag=smoothstep(.35,.7,fine.y); vec3 mud=mix(vDark,vEdge,.18+.55*fine.x+.22*drag+.2*max(big.z,small.z)); mud*=mix(.8,1.12,grit.x);
  vec4 facet=findFacet(p*2.1+(near-.46)*.5*melt); vec3 stoneOut=normalize(vOut+vec3(facet.y-.5,0.,facet.z-.5)*(.5+1.2*melt)); float seam=smoothstep(.02,.1+.25*melt,facet.x); vec3 stone=mix(vDark,mix(vBody*.75,vBody*1.05,facet.y)*mix(.8,1.15,grit.x),seam);
  float sunk=smoothstep(.25,.85,melt+(.5-facet.z)*.5+(1.-seam)*.4); vec3 n=normalize(mix(stoneOut,mudOut,sunk)); vec3 tone=mix(stone,mud,sunk);
  vec3 color=tone*(air*(.6+.4*max(dot(n,normalize(vec3(.3,1.,.3))),0.))+uFogSun*.5*lit.a*max(dot(n,key),0.));
  /// Мокрий полиск: небо в пласких місцях і гострі відблиски на горбах.
  vec3 bounce=reflect(-eye,n); float skim=.05+.55*pow(1.-clamp(dot(n,eye),0.,1.),4.); vec3 mirror=mix(uFogNear*.35,uFogNear*1.3+uFogSun*.25,smoothstep(.1,.95,bounce.y))*lit.a+lit.rgb*.8+uAmbient*.4; color=mix(color,mirror,sunk*skim*(.3+.4*drag)); color+=sunk*(air*pow(max(dot(bounce,normalize(vec3(-.35,.85,.4))),0.),42.)*.28+uFogSun*lit.a*pow(max(dot(bounce,key),0.),80.)*.8);
  float lip=smoothstep(0.,.05,inside); color*=mix(.45,1.,lip); if(ditherNoise(gl_FragCoord.xy)>lip*1.3+.05||ditherNoise(gl_FragCoord.xy+17.)>smoothstep(0.,.02,vTime.y)*(1.-smoothstep(.9,1.,vTime.y))+.001) discard;
  gl_FragColor=vec4(liftShade(color),1.); }`;
