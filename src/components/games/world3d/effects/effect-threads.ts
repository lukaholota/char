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
const MOTIONS: readonly ThreadStep["motion"][] = ["grow", "pull", "tighten"];
export type ThreadPath = readonly [Vector3, Vector3, Vector3, Vector3];
/// coil — радіус звою навколо шляху й кількість обертів (відʼємна — в інший бік); isKnot — шлях стає вузлом радіуса coil.radius довкола першої точки.
export type ThreadShape = { path: ThreadPath; coil: { radius: number; turns: number; phase: number }; isKnot?: boolean };
export type Thread = ThreadShape & { bornAt: number; lasts: number; opens: number; width: number; motion: ThreadStep["motion"]; pulse: number; snaps: boolean; glow: number; colors: { core: Color; body: Color } };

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
      iCore: [core.r, core.g, core.b, 0], iBody: [body.r, body.g, body.b, 0],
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

const VERTEX = /* glsl */ `uniform float uNow; attribute vec4 iA,iB,iC,iD,iLook,iBend,iCore,iBody; varying vec3 vWorld,vNormalWay,vCore,vBody; varying vec4 vFacts;
float age,grown,left;
vec3 findSpan(float t){ float s=1.-t; return s*s*s*iA.xyz+3.*s*s*t*iB.xyz+3.*s*t*t*iC.xyz+t*t*t*iD.xyz; }
vec3 findPath(float t){
  float tight=iLook.w>1.5?mix(2.3,1.,grown)+.06*sin(age*18.)*exp(-max(age-iLook.x,0.)*7.)*step(iLook.x,age):1.;
  if(iBend.w>.5){ float a=t*6.2832+iC.w; vec3 knot=vec3(sin(a)+2.*sin(2.*a),cos(a)-2.*cos(2.*a),-1.4*sin(3.*a))/3.; float c=cos(age*.6),s=sin(age*.6); knot.xz=mat2(c,s,-s,c)*knot.xz; return iA.xyz+knot*iLook.y*tight; }
  vec3 at=findSpan(t);
  if(iLook.y>0.){
    vec3 axis=normalize(iD.xyz-iA.xyz), side=normalize(cross(axis,abs(axis.y)>.8?vec3(1.,0.,0.):vec3(0.,1.,0.))), over=cross(axis,side); float a=iLook.z*6.2832*t+iC.w;
    at+=(side*cos(a)+over*sin(a))*iLook.y*tight;
  } else { float free=sin(3.1416*t); at+=vec3(sin(t*9.+age*2.3+iC.w),sin(t*7.-age*1.9+iC.w*2.),cos(t*8.+age*2.1+iC.w))*free*distance(iA.xyz,iD.xyz)*(.005+(iLook.w>.5&&iLook.w<1.5?.03*smoothstep(0.,1.,(age-iLook.x)/iB.w):0.)); }
  return at;
}
void main(){
  age=uNow-iA.w; float life=age/iB.w; if(age<0.||life>=1.||iD.w<=0.){ gl_Position=vec4(2.,2.,2.,1.); return; }
  grown=1.-pow(1.-clamp(age/iLook.x,0.,1.),3.); left=1.-smoothstep(.84,1.,life); float t=position.y, turn=position.x*6.2832;
  float first=0., last=iLook.w>1.5?min(1.,age/iLook.x*2.5):grown;
  if(iLook.w>.5&&iLook.w<1.5){ first=1.-grown; float home=clamp((age-iLook.x)/max(iB.w-iLook.x,.01),0.,1.); last=1.-home*home*(3.-2.*home); }
  float gap=iBend.z*smoothstep(.8,1.,life), torn=abs(t-.5)*2.; float shown=smoothstep(0.,.03,t-first)*smoothstep(0.,.03,last-t);
  if(iLook.w<.5||iLook.w>1.5) shown*=gap>0.?smoothstep(gap*1.15-.05,gap*1.15,torn):1.;
  float step1=.5/float(${ALONG}); vec3 at=findPath(t), way=findPath(t+step1)-findPath(t-step1); way=length(way)>1e-6?normalize(way):vec3(0.,1.,0.);
  at.y-=gap*gap*(1.-torn)*.35*distance(iA.xyz,iD.xyz); at+=vec3(sin(torn*14.+iC.w),0.,cos(torn*12.+iC.w))*gap*(1.-torn)*.08;
  float run=fract(age*.75+iC.w*.159); run=iBend.y<0.?1.-run:run; float knot=abs(iBend.y)*exp(-pow((t-run)*16.,2.));
  vec3 side=normalize(cross(way,abs(way.y)>.9?vec3(1.,0.,0.):vec3(0.,1.,0.))), over=cross(side,way); vec3 n=side*cos(turn)+over*sin(turn);
  float far=distance(cameraPosition,at), width=max(iD.w,far*.0011)*(1.+.9*knot)*(.86+.2*sin(t*23.+iC.w*3.))*shown*mix(.35,1.,left);
  vWorld=at+n*width; vNormalWay=n; vCore=iCore.rgb; vBody=iBody.rgb; float fresh=(iLook.w<.5?exp(-abs(last-t)*22.)*step(age,iLook.x*1.3):iLook.w<1.5?exp(-abs(last-t)*14.):0.);
  vFacts=vec4(position.x,t*distance(iA.xyz,iD.xyz)/iD.w*(1.+6.2832*iLook.y*abs(iLook.z)/max(distance(iA.xyz,iD.xyz),.05)),iBend.x*left,knot+fresh); gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.); if(shown<=0.) gl_Position=vec4(2.,2.,2.,1.);
}`;

const FRAGMENT = /* glsl */ `precision highp sampler3D; ${COMMON_PARS}
#ifdef SHOWN
uniform vec4 uSceneLens;
#endif
${COLOR_PARS} uniform float uDaylight; ${GLOW_PARS} varying vec3 vWorld,vNormalWay,vCore,vBody; varying vec4 vFacts;
void main(){
  vec3 n=normalize(vNormalWay), eye=normalize(cameraPosition-vWorld); vec4 lit=readLight(vWorld+vec3(0.,.1,0.)); vec3 air=uAmbient*.9*mix(.3,1.,lit.a)+uFogNear*.7*lit.a+lit.rgb*1.3;
  /// Дві звиті пасма: темна борозна між ними біжить гвинтом. Здалеку вона дрібніша за піксель, тож згасає.
  float ply=vFacts.x*2.+vFacts.y*.11, groove=abs(fract(ply)-.5)*2., fine=smoothstep(.8,.2,fwidth(ply)); float strand=mix(.8,.35+.65*smoothstep(0.,.55,groove),fine);
  vec3 pigment=vBody*(.2+.6*dot(vBody,vec3(.3,.6,.1)))*strand; vec3 shade=air*(.4+.45*max(n.y,0.)+.2*max(dot(n,normalize(vec3(.55,.3,.45))),0.))+uFogSun*max(dot(n,uSunWay),0.)*.9*lit.a;
  float gloss=pow(max(dot(reflect(-eye,n),normalize(vec3(.2,.95,.15))),0.),18.)*.35; float heart=pow(max(dot(n,eye),0.),2.);
  vec3 glow=liftGlow(mix(vBody,vCore,heart*.55+.3*min(vFacts.w,1.))*(vFacts.z*(.35+.65*heart)*strand+vFacts.w*(.12+vFacts.z)*.8)); gl_FragColor=vec4(liftShade(pigment*(shade+.03)+air*gloss*strand+glow),1.);
}`;
