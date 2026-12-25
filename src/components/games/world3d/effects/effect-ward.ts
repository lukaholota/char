import { CustomBlending, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, type Color, type Vector3 } from "three";
import type { EffectClock } from "./effect-clock";
import { InstancedLayer } from "./instanced-layer";

const CAPACITY = 6;
export type Facet = { at: Vector3; towards: Vector3; bornAt: number; lasts: number; size: number; hitAfter: number; seed: number; tall?: number };

/// tall > 0 — цілий кокон із такою витягнутістю. Вигнута грань із шестикутних скалок між героєм і нападником: спалахує від місця дотику й обсипається.
export class EffectWard extends InstancedLayer<"iFrom" | "iWay" | "iLook" | "iCore" | "iEdge"> {
  constructor(clock: EffectClock) {
    super(CAPACITY, ["iFrom", "iWay", "iLook", "iCore", "iEdge"], [{ shape: new PlaneGeometry(2, 2, 26, 26), order: 29, side: 2, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, uniforms: { uNow: clock.now }, vertexShader: VERTEX, fragmentShader: FRAGMENT }]);
  }

  raise({ at, towards, bornAt, lasts, size, hitAfter, seed, tall = 0 }: Facet, core: Color, edge: Color) {
    this.add({ iFrom: [at.x, at.y, at.z, bornAt], iWay: [towards.x, towards.y, towards.z, lasts], iLook: [size, hitAfter, seed, tall], iCore: [core.r, core.g, core.b, 0], iEdge: [edge.r, edge.g, edge.b, 0] });
  }
}

const VERTEX = /* glsl */ `uniform float uNow; attribute vec4 iFrom,iWay,iLook,iCore,iEdge; varying vec2 vAt; varying vec3 vWorld,vOut,vCore,vEdge; varying vec4 vTime; varying float vWhole;
void main(){
  float age=uNow-iFrom.w; if(age<0.||age>=iWay.w||iWay.w<=0.){ gl_Position=vec4(2.,2.,2.,1.); return; }
  vec3 front=normalize(iWay.xyz); vec3 side=normalize(vec3(front.z,0.,-front.x)+vec3(1e-4,0.,0.)); vec3 up=cross(front,side); up*=sign(up.y); vWhole=step(.01,iLook.w); vec2 turn=position.xy*mix(vec2(.86,.98),vec2(3.14159265,1.5),vWhole); vec3 out3=front*cos(turn.x)*cos(turn.y)+side*sin(turn.x)*cos(turn.y)+up*sin(turn.y);
  float push=.06*exp(-max(age-iLook.y,0.)*11.)*step(iLook.y,age)*exp(-dot(position.xy,position.xy)*3.); vWorld=iFrom.xyz+out3*vec3(1.,mix(1.,iLook.w,vWhole),1.)*iLook.x*(.93+.07*min(age*14.,1.)-push); vOut=out3; vAt=position.xy; vCore=iCore.rgb; vEdge=iEdge.rgb; vTime=vec4(age,age/iWay.w,iLook.y,iLook.z); gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.); }`;

const FRAGMENT = /* glsl */ `varying vec2 vAt; varying vec3 vWorld,vOut,vCore,vEdge; varying vec4 vTime; varying float vWhole;
float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
void main(){
  vec2 scale=mix(vec2(4.1,4.6),vec2(5.,5.1961524),vWhole); vec2 p=vAt*scale; vec2 r=vec2(1.,1.7320508); vec2 a=mod(p,r)-r*.5; vec2 b=mod(p-r*.5,r)-r*.5; vec2 g=dot(a,a)<dot(b,b)?a:b; vec2 cell=p-g; vec2 q=abs(g); float rim=.5-max(dot(q,vec2(.5,.8660254)),q.x);
  float home=length(cell/scale); if(home>.86&&vWhole<.5) discard; if(vWhole>.5){ cell.x=mod(cell.x+.001,10.); home*=.7; } float age=vTime.x; float born=smoothstep(home*.11,home*.11+.05,age); float chip=hash(cell+vTime.w); float gone=smoothstep(mix(.42,.66,vWhole)+chip*mix(.38,.22,vWhole),mix(.6,.74,vWhole)+chip*mix(.4,.25,vWhole),vTime.y); float shown=born*(1.-gone); if(shown<.01) discard;
  float after=age-vTime.z; float wave=after>0.?exp(-after*5.)*smoothstep(.17,0.,abs(home-after*4.2)):0.; float hit=after>0.?exp(-after*9.)*exp(-home*home*7.):0.; vec3 eye=normalize(cameraPosition-vWorld); float skim=pow(max(1.-abs(dot(eye,normalize(vOut))),0.),2.);
  float line=smoothstep(.075+gone*.3,.0,rim); float bevel=smoothstep(.3,.02,rim)*.32; float sheen=smoothstep(.55,1.,sin(vAt.x*2.2+vAt.y*3.1-age*5.)*.5+.5)*.16; float outer=mix(smoothstep(.62,.84,home),skim,vWhole);
  /// Кокон спалахує цілим, а далі передня половина тане: героя всередині видно, силует тримають край і задня стінка.
  float veil=mix(1.,mix(1.,.16+.84*smoothstep(.12,.55,skim),smoothstep(.2,.55,age)),vWhole*step(0.,dot(eye,vOut))); skim*=1.+vWhole*.9; vec3 tone=vEdge*(.10+bevel*.55+skim*.8)+mix(vEdge,vCore,.45)*(line*(.75+outer*.8)+sheen)+vCore*(wave*(1.1+line*2.)+hit*1.1); float cover=(.10+bevel*.3+line*.25+wave*.25+hit*.3)*shown; gl_FragColor=vec4(tone*shown,cover)*veil; }`;
