import { BufferAttribute, BufferGeometry, type Color, type Vector3 } from "three";
import type { ThreadStep } from "@/rules/world3d/spells/effect-steps";
import { COMMON_PARS, type SharedUniforms } from "../world-material";
import type { EffectClock } from "./effect-clock";
import { InstancedLayer } from "./instanced-layer";
import { COLOR_PARS, GLOW_PARS, type SceneDepth } from "./scene-depth";

const CAPACITY = 96;
const ALONG = 72;
const AROUND = 6;
/// Порядок збігається з номерами у VERTEX.
const MOTIONS = ["grow", "pull", "tighten", "burst", "draw"] as const satisfies readonly (ThreadStep["motion"] | "burst" | "draw")[];
/// burst — грановане вістря вистрілює й ламається на скалки; draw — пасмо повільно витягується, закручене на кінці, і рветься на завитки.
export type ThreadMotion = (typeof MOTIONS)[number];
export type ThreadPath = readonly [Vector3, Vector3, Vector3, Vector3];
/// coil — радіус звою навколо шляху й кількість обертів (відʼємна — в інший бік), flat — наскільки звій сплюснуто вздовж погляду тіла; isKnot — шлях стає вузлом радіуса coil.radius довкола першої точки.
export type ThreadShape = { path: ThreadPath; coil: { radius: number; turns: number; phase: number; flat?: { yaw: number; share: number } }; isKnot?: boolean };
export type Thread = ThreadShape & { bornAt: number; lasts: number; opens: number; width: number; motion: ThreadMotion; pulse: number; snaps: boolean; glow: number; colors: { core: Color; body: Color } };

export class EffectThreads extends InstancedLayer<"iA" | "iB" | "iC" | "iD" | "iLook" | "iBend" | "iCore" | "iBody"> {
  constructor(clock: EffectClock, shared: SharedUniforms, depth: SceneDepth) {
    super(CAPACITY, ["iA", "iB", "iC", "iD", "iLook", "iBend", "iCore", "iBody"], [{
      shape: buildTube(), order: 6, depthWrite: true, uniforms: { ...shared, ...depth.uniforms, uNow: clock.now },
      vertexShader: VERTEX, fragmentShader: `${depth.hasColor ? "#define SHOWN\n" : ""}${FRAGMENT}`,
    }]);
  }

  spin({ path: [a, b, c, d], coil, isKnot, bornAt, lasts, opens, width, motion, pulse, snaps, glow, colors: { core, body } }: Thread): number {
    return this.add({
      iA: [a.x, a.y, a.z, bornAt], iB: [b.x, b.y, b.z, lasts], iC: [c.x, c.y, c.z, coil.phase], iD: [d.x, d.y, d.z, width],
      iLook: [opens, coil.radius, coil.turns, MOTIONS.indexOf(motion)], iBend: [glow, pulse, snaps ? 1 : 0, isKnot ? 1 : 0],
      iCore: [core.r, core.g, core.b, coil.flat?.share ?? 0], iBody: [body.r, body.g, body.b, coil.flat?.yaw ?? 0],
    });
  }

  bend(index: number, path: ThreadPath) {
    (["iA", "iB", "iC", "iD"] as const).forEach((name, at) => this.move(index, name, path[at].x, path[at].y, path[at].z));
  }
}

/// position.x — довкола 0..1, position.y — уздовж 0..1.
function buildTube(): BufferGeometry {
  const spots: number[] = [];
  const index: number[] = [];
  for (let row = 0; row <= ALONG; row += 1) for (let side = 0; side <= AROUND; side += 1) {
    spots.push(side / AROUND, row / ALONG, 0);
    if (row === ALONG || side === AROUND) continue;
    const corner = row * (AROUND + 1) + side;
    index.push(corner, corner + 1, corner + AROUND + 1, corner + 1, corner + AROUND + 2, corner + AROUND + 1);
  }
  const shape = new BufferGeometry();
  shape.setAttribute("position", new BufferAttribute(new Float32Array(spots), 3));
  shape.setIndex(index);
  return shape;
}

const VERTEX = /* glsl */ `uniform float uNow; attribute vec4 iA,iB,iC,iD,iLook,iBend,iCore,iBody; varying vec3 vWorld,vNormalWay,vCore,vBody; varying vec4 vFacts; varying vec2 vTorn;
float age,grown,left,fall;
vec3 findSpan(float t){ float s=1.-t; return s*s*s*iA.xyz+3.*s*s*t*iB.xyz+3.*s*t*t*iC.xyz+t*t*t*iD.xyz; }
vec3 findPath(float t){
  if(iLook.w>2.5){
    bool isStrand=iLook.w>3.5; vec3 at=findSpan(t), axis=normalize(iD.xyz-iA.xyz), side=normalize(cross(axis,abs(axis.y)>.8?vec3(1.,0.,0.):vec3(0.,1.,0.))), over=cross(axis,side);
    if(!isStrand) return mix(iA.xyz,at,1.+.13*sin((age-iLook.x)*34.)*exp(-max(age-iLook.x,0.)*9.)*step(iLook.x,age));
    float strain=smoothstep(iLook.x*.8,iB.w*.6,age), a=iLook.z*6.2832*t*t+iC.w+age*.5;
    return at+(side*cos(a)+over*sin(a))*iLook.y*t*t*mix(1.,.35,strain)+side*.012*sin(t*31.+iC.w*5.)*t;
  }
  float tight=iLook.w>1.5?mix(2.3,1.,grown)+.06*sin(age*18.)*exp(-max(age-iLook.x,0.)*7.)*step(iLook.x,age):1.;
  if(iBend.w>.5){ float a=t*6.2832+iC.w; vec3 knot=vec3(sin(a)+2.*sin(2.*a),cos(a)-2.*cos(2.*a),-1.4*sin(3.*a))/3.; float c=cos(age*.6),s=sin(age*.6); knot.xz=mat2(c,s,-s,c)*knot.xz; return iA.xyz+knot*iLook.y*tight; }
  vec3 at=findSpan(t);
  if(iLook.y>0.){
    vec3 axis=normalize(iD.xyz-iA.xyz), side=normalize(cross(axis,abs(axis.y)>.8?vec3(1.,0.,0.):vec3(0.,1.,0.))), over=cross(axis,side); float a=iLook.z*6.2832*t+iC.w;
    vec3 off=(side*cos(a)+over*sin(a))*iLook.y*tight, ahead=vec3(sin(iBody.w),0.,cos(iBody.w)); at+=off-ahead*dot(off,ahead)*iCore.w;
  } else { float free=sin(3.1416*t); at+=vec3(sin(t*9.+age*2.3+iC.w),sin(t*7.-age*1.9+iC.w*2.),cos(t*8.+age*2.1+iC.w))*free*distance(iA.xyz,iD.xyz)*(.005+(iLook.w>.5&&iLook.w<1.5?.03*smoothstep(0.,1.,(age-iLook.x)/iB.w):0.)); }
  return at;
}
mat3 tumble(vec3 axis,float turn){ float c=cos(turn),s=sin(turn),o=1.-c; return mat3(o*axis.x*axis.x+c,o*axis.x*axis.y-axis.z*s,o*axis.z*axis.x+axis.y*s,o*axis.x*axis.y+axis.z*s,o*axis.y*axis.y+c,o*axis.y*axis.z-axis.x*s,o*axis.z*axis.x-axis.y*s,o*axis.y*axis.z+axis.x*s,o*axis.z*axis.z+c); }
void main(){
  age=uNow-iA.w; float life=age/iB.w; if(age<0.||life>=1.||iD.w<=0.){ gl_Position=vec4(2.,2.,2.,1.); return; }
  grown=1.-pow(1.-clamp(age/iLook.x,0.,1.),3.); left=1.-smoothstep(.84,1.,life); float t=position.y, turn=position.x*6.2832;
  float first=0., last=iLook.w>1.5&&iLook.w<2.5?min(1.,age/iLook.x*2.5):grown;
  if(iLook.w>.5&&iLook.w<1.5){ first=1.-grown; float home=clamp((age-iLook.x)/max(iB.w-iLook.x,.01),0.,1.); last=1.-home*home*(3.-2.*home); }
  float gap=iBend.z*smoothstep(.8,1.,life), torn=abs(t-.5)*2.; float shown=smoothstep(0.,.03,t-first)*smoothstep(0.,.03,last-t);
  if(iLook.w<.5||(iLook.w>1.5&&iLook.w<2.5)) shown*=gap>0.?smoothstep(gap*1.15-.05,gap*1.15,torn):1.;
  float step1=.5/float(${ALONG}); vec3 at=findPath(t), way=findPath(t+step1)-findPath(t-step1); way=length(way)>1e-6?normalize(way):vec3(0.,1.,0.);
  vTorn=vec2(0.);
  if(iLook.w>2.5){
    bool isStrand=iLook.w>3.5; fall=iBend.z*max(age-iB.w*.62,0.); float pieces=3.+floor(fract(iC.w*1.7)*2.99), id=floor(min(t,.9999)*pieces), part=fract(min(t,.9999)*pieces);
    vec3 dice=fract(sin(vec3(id+iC.w,id*1.7+iC.w*3.1,id*2.9+iC.w*5.3))*vec3(437.,753.,219.))-.5, middle=findPath((id+.5)/pieces), out1=normalize(iD.xyz-iA.xyz);
    float broken=smoothstep(0.,.05,fall); mat3 spin=tumble(normalize(dice+vec3(.01,.02,.03)),fall*(isStrand?3.:9.)*(.6+dice.y));
    if(isStrand){ float a=part*7.5+iC.w; vec3 lead=normalize(cross(way,vec3(.3,.9,.2))); at=mix(at,middle+(at-middle)*.45+(lead*cos(a)+cross(way,lead)*sin(a))*.055*(1.-.5*part),smoothstep(0.,.22,fall)); }
    at=middle+spin*(at-middle)+(out1*(isStrand?.35:1.5)*(.4+id/pieces)+dice*(isStrand?.5:1.2)+vec3(0.,.35,0.))*fall-vec3(0.,isStrand?1.7:4.9,0.)*fall*fall; way=spin*way;
    shown=step(t,last)*(isStrand?(1.-.55*smoothstep(0.,.5,t/max(last,.01))+5.5*smoothstep(.5,1.,t/max(last,.01)))*smoothstep(0.,.06,last-t):pow(max(1.-t/max(last,.01),0.),.8)*(1.+.22*sin(t*19.+iC.w*4.)));
    shown=max(shown*mix(1.,smoothstep(0.,.22,part)*smoothstep(0.,isStrand?.3:.5,1.-part),broken),0.)*(1.-smoothstep(.86,1.,life)); vTorn=vec2(isStrand?1.:iBend.z>.5?2.:3.,isStrand?max(smoothstep(.5,.95,t/max(last,.01)),smoothstep(0.,.3,fall)*.75):t); gap=0.;
  }
  at.y-=gap*gap*(1.-torn)*.35*distance(iA.xyz,iD.xyz); at+=vec3(sin(torn*14.+iC.w),0.,cos(torn*12.+iC.w))*gap*(1.-torn)*.08;
  float run=fract(age*.75+iC.w*.159); run=iBend.y<0.?1.-run:run; if(iBend.y>1.5) run=1.-abs(1.-2.*clamp((age-iLook.x)/max(iB.w*.84-iLook.x,.01),0.,1.)); float knot=min(abs(iBend.y),1.6)*exp(-pow((t-run)*16.,2.));
  vec3 side=normalize(cross(way,abs(way.y)>.9?vec3(1.,0.,0.):vec3(0.,1.,0.))), over=cross(side,way); vec3 n=side*cos(turn)+over*sin(turn);
  float far=distance(cameraPosition,at), width=max(iD.w,far*.0011)*(1.+.9*knot)*(.86+.2*sin(t*23.+iC.w*3.))*shown*mix(.35,1.,left);
  vWorld=at+n*width; vNormalWay=n; vCore=iCore.rgb; vBody=iBody.rgb; float fresh=(iLook.w<.5?exp(-abs(last-t)*22.)*step(age,iLook.x*1.3):iLook.w<1.5?exp(-abs(last-t)*14.):0.);
  vFacts=vec4(position.x,t*distance(iA.xyz,iD.xyz)/iD.w*(1.+6.2832*iLook.y*abs(iLook.z)/max(distance(iA.xyz,iD.xyz),.05)),iBend.x*left,knot+fresh); gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.); if(shown<=0.) gl_Position=vec4(2.,2.,2.,1.);
}`;

const FRAGMENT = /* glsl */ `precision highp sampler3D; ${COMMON_PARS}
#ifdef SHOWN
uniform vec4 uSceneLens;
#endif
${COLOR_PARS} uniform float uDaylight; ${GLOW_PARS} varying vec3 vWorld,vNormalWay,vCore,vBody; varying vec4 vFacts; varying vec2 vTorn;
void main(){
  vec3 n=normalize(vNormalWay), eye=normalize(cameraPosition-vWorld); vec4 lit=readLight(vWorld+vec3(0.,.1,0.)); vec3 air=uAmbient*.9*mix(.3,1.,lit.a)+uFogNear*.7*lit.a+lit.rgb*1.3;
  /// Дві звиті пасма: темна борозна між ними біжить гвинтом. Здалеку вона дрібніша за піксель, тож згасає.
  float ply=vFacts.x*2.+vFacts.y*.11, groove=abs(fract(ply)-.5)*2., fine=smoothstep(.8,.2,fwidth(ply)); float strand=mix(.8,.35+.65*smoothstep(0.,.55,groove),fine);
  if(vTorn.x>1.5&&vTorn.x<2.5){ n=normalize(cross(dFdx(vWorld),dFdy(vWorld))); n*=sign(dot(n,eye)); strand=.75+.25*sin(vTorn.y*47.+vFacts.x*9.)*sin(vTorn.y*21.); }
  if(vTorn.x>2.5) strand=1.;
  /// Кінець пасма розходиться димом, а відірвані завитки тануть цілком.
  float seen=1.; if(vTorn.x>.5&&vTorn.x<1.5){ float wisp=.5+.5*sin(vWorld.x*61.+vWorld.y*47.+sin(vWorld.z*53.+vWorld.y*29.)*2.); seen=mix(1.,.45*(.35+.65*wisp)*pow(max(dot(n,eye),0.),1.6),vTorn.y); if(seen<.03) discard; }
  vec3 pigment=vBody*(.2+.6*dot(vBody,vec3(.3,.6,.1)))*strand; vec3 shade=air*(.4+.45*max(n.y,0.)+.2*max(dot(n,normalize(vec3(.55,.3,.45))),0.))+uFogSun*max(dot(n,uSunWay),0.)*.9*lit.a;
  if(vTorn.x>.5) pigment=mix(vBody,vCore,vTorn.x>1.5?.75*smoothstep(.4,.05,vTorn.y):0.)*.8*strand;
  float gloss=pow(max(dot(reflect(-eye,n),normalize(vec3(.2,.95,.15))),0.),18.)*(vTorn.x>2.5?1.2:vTorn.x>.5?.08:.35); float heart=pow(max(dot(n,eye),0.),2.);
  vec3 glow=liftGlow(mix(vBody,vCore,heart*.55+.3*min(vFacts.w,1.))*(vFacts.z*(.35+.65*heart)*strand+vFacts.w*(.12+vFacts.z)*.8)); gl_FragColor=vec4(liftShade(pigment*(shade+.03)+air*gloss*strand+glow),seen);
}`;
