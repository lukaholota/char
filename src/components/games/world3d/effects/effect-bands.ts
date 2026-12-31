import { BufferAttribute, BufferGeometry, CustomBlending, OneFactor, OneMinusSrcAlphaFactor, type Color, type Data3DTexture, type Vector3 } from "three";
import { FRONT_EASE } from "@/rules/world3d/spells/effect-timing";
import { COMMON_PARS, type SharedUniforms } from "../world-material";
import type { EffectClock } from "./effect-clock";
import { InstancedLayer } from "./instanced-layer";
import { COLOR_PARS, GLOW_PARS, type SceneDepth } from "./scene-depth";

const CAPACITY = 48;
const ALONG = 96;
const AROUND = 8;
/// rise — на якій висоті коло стає (метри), climb — наскільки завиток підіймається вздовж себе.
/// Відʼємне число обертів — не коло, а пряма стіна, що йде вперед; тоді turns — куди вона йде (кут), rise — її висота.
export const FRONT_LOOPS = -1;
/// Шовк: щільна стрічка на похиленому колі; climb — нахил (метри), знак turns — куди біжить.
export const SILK_LOOPS = -2;
/// Хвиля: сторчове кільце, що росте; turns — куди дивиться (кут), climb — скільки пролітає вперед, rise — висота середини.
export const RIPPLE_LOOPS = -3;
export type Band = { at: Vector3; bornAt: number; lasts: number; opens: number; radius: number; width: number; rise: number; climb: number; turns: number; loops: number; seed: number; tint: Color };

/// Стрічка повітря має переріз лінзи, тож з ребра не зникає; сама майже прозора й лише гне світло за собою.
export class EffectBands extends InstancedLayer<"iFrom" | "iLook" | "iPath" | "iTint"> {
  constructor(clock: EffectClock, shared: SharedUniforms, depth: SceneDepth, noise: Data3DTexture) {
    super(CAPACITY, ["iFrom", "iLook", "iPath", "iTint"], [{
      shape: shapeBand(), order: 6, side: 0, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, uniforms: { ...shared, ...depth.uniforms, uNoise: { value: noise }, uNow: clock.now },
      vertexShader: VERTEX, fragmentShader: `${depth.hasColor ? "#define SHOWN\n" : ""}${FRAGMENT}`,
    }]);
  }

  wind({ at, bornAt, lasts, opens, radius, width, rise, climb, turns, loops, seed, tint }: Band): number {
    return this.add({ iFrom: [at.x, at.y, at.z, bornAt], iLook: [radius, width, lasts, opens], iPath: [rise, climb, turns, loops], iTint: [tint.r, tint.g, tint.b, seed] });
  }
}

function shapeBand(): BufferGeometry {
  const spots: number[] = [], faces: number[] = [];
  for (let row = 0; row <= ALONG; row += 1) for (let side = 0; side < AROUND; side += 1) {
    spots.push(row / ALONG, side / AROUND, 0);
    if (row === ALONG) continue;
    const [at, next] = [row * AROUND + side, row * AROUND + ((side + 1) % AROUND)];
    faces.push(at, next, at + AROUND, next, next + AROUND, at + AROUND);
  }
  const shape = new BufferGeometry();
  shape.setAttribute("position", new BufferAttribute(new Float32Array(spots), 3));
  shape.setIndex(faces);
  return shape;
}

const VERTEX = /* glsl */ `uniform float uNow; attribute vec4 iFrom,iLook,iPath,iTint; varying vec3 vWorld,vNormalWay,vTint; varying vec4 vFacts; varying float vPress;
void main(){
  vPress=iPath.w<-2.5?1.:iPath.w<-1.5?2.:iPath.w<0.?1.:0.; float age=uNow-iFrom.w, life=age/iLook.z; if(age<0.||life>=1.||iLook.x<=0.){ gl_Position=vec4(2.,2.,2.,1.); return; }
  if(iPath.w<-2.5){
    float grown=1.-pow(1.-clamp(age/iLook.w,0.,1.),2.), s=position.x*6.2832, a=position.y*6.2832; vec3 way=vec3(sin(iPath.z),0.,cos(iPath.z)), across=vec3(way.z,0.,-way.x), out3=across*cos(s)+vec3(0.,sin(s),0.);
    float radius=iLook.x*max(grown,.08)*(1.+.035*sin(s*5.+iTint.w*9.+age*6.));
    vWorld=iFrom.xyz+way*iPath.y*grown+vec3(0.,iPath.x,0.)+out3*(radius+sin(a)*iLook.y*.5)+way*cos(a)*iLook.y*.12;
    vNormalWay=normalize(way*cos(a)+out3*sin(a)*.6); vTint=iTint.rgb; vFacts=vec4(position.x*6.2832*radius,sin(a),.6*smoothstep(-.45,.6,sin(s*3.+iTint.w*20.+age*1.5)),smoothstep(0.,.12,life)*(1.-smoothstep(.45,1.,life))); gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.); return;
  }
  if(iPath.w<-1.5){
    float grown=clamp(age/iLook.w,0.,1.), s=position.x, a=position.y*6.2832, phase=iTint.w*11.+age*.25, turn=iTint.w*6.2832+s*sign(iPath.z)*5.+age*iPath.z*6.2832, ends=smoothstep(0.,.2,s)*smoothstep(0.,.2,1.-s);
    float radius=iLook.x*(1.+.5*pow(1.-grown,2.))*(1.+.07*sin(turn*3.+age*1.4+iTint.w*9.)), wide=iLook.y*(.2+.8*ends), twist=.9*sin(s*7.-age*1.6+iTint.w*13.), ripple=sin(a)*3.+s*15.-age*2.6;
    vec3 out3=vec3(sin(turn),0.,cos(turn)), tall=normalize(vec3(0.,cos(twist),0.)+out3*sin(twist)), thin=normalize(out3*cos(twist)-vec3(0.,sin(twist),0.));
    vWorld=iFrom.xyz+out3*radius+vec3(0.,iPath.x+iPath.y*sin(turn+phase),0.)+tall*sin(a)*wide*.5+thin*(cos(a)*wide*.025+sin(ripple)*wide*.11);
    vNormalWay=normalize(thin-tall*cos(ripple)*.65); vTint=iTint.rgb; vFacts=vec4(s*5.*iLook.x,sin(a),ends,smoothstep(0.,.5,grown)*(1.-smoothstep(.75,1.,life))); gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.); return;
  }
  if(iPath.w<0.){
    float gone=1.-pow(1.-clamp(age/iLook.w,0.,1.),${FRONT_EASE}), s=position.x, side=s-.5, a=position.y*6.2832, lift=.5+.5*sin(a); vec3 way=vec3(sin(iPath.z),0.,cos(iPath.z)), across=vec3(way.z,0.,-way.x);
    float tall=iPath.x*(.6+.4*gone)*(1.+.12*sin(s*13.+iTint.w*20.+age*7.)), deep=sin(s*17.-age*9.+iTint.w*9.)*.07;
    vWorld=iFrom.xyz+way*(iLook.x*gone-side*side*iLook.x*.55+lift*lift*.35+deep+cos(a)*iLook.y*.5)+across*side*iLook.x*(.5+.5*gone)+vec3(0.,lift*tall,0.);
    vNormalWay=normalize(way*cos(a)+across*(side+.35*cos(s*17.-age*9.))+vec3(0.,sin(a)*.25,0.)); vTint=iTint.rgb; vFacts=vec4(s*iLook.x,sin(a),smoothstep(0.,.14,s)*smoothstep(0.,.14,1.-s),smoothstep(0.,.2,gone)*(1.-smoothstep(.62,1.,life))); gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.); return;
  }
  float grown=clamp(age/iLook.w,0.,1.); grown=1.-(1.-grown)*(1.-grown); float s=position.x, turn=iTint.w*6.2832+(s*iPath.w+age*iPath.z)*6.2832; float wave=sin(turn*2.+iTint.w*20.+age*2.3)*.5+sin(turn*3.-age*1.7)*.3;
  float radius=iLook.x*(.72+.28*grown)*(1.+wave*.07)+.05*sin(s*9.+age*3.); float up=(iPath.x+iPath.y*s)*grown+wave*.045+.03;
  float ends=smoothstep(0.,.22,s)*smoothstep(0.,.22,1.-s), wide=iLook.y*(.25+.75*ends)*(.75+.35*sin(turn+age)), a=position.y*6.2832; vec3 out3=vec3(sin(turn),0.,cos(turn));
  /// Стрічка закручена довкола власної осі: то стоїть сторчма, то лягає.
  float twist=.55*sin(turn+iTint.w*11.+age*1.3); vec3 tall=normalize(vec3(0.,cos(twist),0.)+out3*sin(twist)), thin=normalize(out3*cos(twist)-vec3(0.,sin(twist),0.)); vWorld=iFrom.xyz+out3*radius+vec3(0.,up,0.)+tall*sin(a)*wide*.5+thin*cos(a)*wide*.13;
  vNormalWay=normalize(tall*sin(a)*.26+thin*cos(a)); vTint=iTint.rgb; vFacts=vec4(s*iPath.w*iLook.x*6.2832,sin(a),ends,smoothstep(0.,.25,grown)*(1.-smoothstep(.72,1.,life))); gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);
}`;

const FRAGMENT = /* glsl */ `precision highp sampler3D; ${COMMON_PARS}
#ifdef SHOWN
uniform vec4 uSceneLens;
#endif
${COLOR_PARS} uniform float uDaylight; ${GLOW_PARS} uniform sampler3D uNoise; uniform float uNow; varying vec3 vWorld,vNormalWay,vTint; varying vec4 vFacts; varying float vPress;
void main(){
  vec3 eye=normalize(cameraPosition-vWorld), n=normalize(vNormalWay); if(dot(n,eye)<0.) n=-n; float facing=abs(dot(n,eye)); vec4 lit=readLight(vWorld); vec3 air=uAmbient*.9*mix(.3,1.,lit.a)+uFogNear*.7*lit.a+lit.rgb*1.3+uFogSun*lit.a*.35;
  if(vPress>1.5){
    float fold=.5+.5*sin(vFacts.x*4.5+vFacts.y*2.4-uNow*1.3), sheen=pow(max(dot(reflect(-eye,n),normalize(vec3(.3,.9,.35))),0.),9.);
    vec3 cloth=(vTint*(air*(.5+.5*(n.y*.5+.5))+.06)*(.5+.75*fold)+mix(vTint,vec3(1.),.35)*air*sheen*.8)*(1.+.7*smoothstep(.7,.9,abs(vFacts.y)));
    float dense=.92*smoothstep(1.,.88,abs(vFacts.y))*smoothstep(0.,.3,vFacts.z)*vFacts.w; if(dense<.012) discard; gl_FragColor=vec4(liftShade(cloth)*dense,dense); return;
  }
  /// Струмені довгі й тонкі, біжать уздовж стрічки; краї розчиняються самі.
  vec2 streak=texture(uNoise,vec3(vFacts.x*.2-uNow*.55,vFacts.y*.34,vTint.b+uNow*.05)).rg, fine=texture(uNoise,vec3(vFacts.x*.5-uNow*1.1,vFacts.y*.6,.3)).rg; float lace=smoothstep(.3,.75,streak.x*.6+fine.y*.4);
  float cover=smoothstep(1.,.45,abs(vFacts.y))*smoothstep(.05,.5,facing)*vFacts.z*vFacts.w; float dense=cover*(.12+.36*lace+vPress*(.1+.22*lace)); if(dense<.012) discard;
  vec3 light=vTint*(air*(.75+.5*max(n.y,0.))+.05)*(.75+.7*lace)+vTint*air*.9*pow(max(dot(reflect(-eye,n),normalize(vec3(.3,.9,.2))),0.),8.);
#ifdef SHOWN
  vec2 metre=vec2(uSceneLens.z/uSceneLens.w,1.)/max(distance(cameraPosition,vWorld),.5); vec3 seen=texture(uSceneColor,clamp(gl_FragCoord.xy*uSceneLens.zw+(mat3(viewMatrix)*n).xy*metre*(.05+.09*vPress)*(streak.y+.3),.002,.998)).rgb; float bends=cover*.85; gl_FragColor=vec4(mix(seen*bends,liftShade(light),dense),dense+bends*(1.-dense));
#else
  gl_FragColor=vec4(light*dense,dense);
#endif
}`;
