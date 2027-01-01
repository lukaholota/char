import { Color, type IUniform, Vector4 } from "three";
import type { LiquidStep } from "@/rules/world3d/spells/effect-steps";
import { GroundLayer, type GroundPlace, type GroundTools } from "./ground-layer";

const CAPACITY = 10;
type Pool = Omit<GroundPlace, "reach"> & Pick<LiquidStep, "clear" | "foam" | "glow" | "isMarbled"> & { colors: Record<"core" | "body" | "edge" | "dark", Color>; dye?: Color };

/// Калюжа: розтікається нижчими місцями, має круглий край і заломлює бруківку під собою.
export class EffectPools extends GroundLayer {
  constructor(tools: GroundTools) {
    super(CAPACITY, tools, FRAGMENT, createPoolUniforms);
  }

  spill({ clear, foam, glow, isMarbled = false, colors, dye, ...place }: Pool) {
    const uniforms = this.lay({ ...place, reach: place.meters * 1.35 });
    uniforms.uLiquid.value.setRGB(clear, foam, glow);
    uniforms.uCore.value.copy(colors.core);
    uniforms.uBody.value.copy(colors.body);
    uniforms.uEdge.value.copy(colors.edge);
    uniforms.uDark.value.copy(colors.dark);
    uniforms.uMarble.value = isMarbled ? 1 : 0;
    uniforms.uDye.value.set(dye?.r ?? 0, dye?.g ?? 0, dye?.b ?? 0, dye ? 1 : 0);
  }
}

const createPoolUniforms = (): Record<string, IUniform> => ({ uLiquid: { value: new Color() }, uCore: { value: new Color() }, uBody: { value: new Color() }, uEdge: { value: new Color() }, uDark: { value: new Color() }, uMarble: { value: 0 }, uDye: { value: new Vector4() } });

const FRAGMENT = /* glsl */ `uniform vec3 uLiquid,uCore,uBody,uEdge,uDark; uniform float uMarble; uniform vec4 uDye;
/// Барви ще не змішалися: розводи тягне за течією.
vec3 findPigment(vec2 at){
  if(uMarble<.5) return uBody; vec2 drag=(texture(uNoise,vec3(at*.19,uTimes.w+age*.02)).rg-.5)*.3; vec2 band=texture(uNoise,vec3(at*.17+drag,uTimes.w+.6)).rg;
  vec3 hue=mix(uBody,uEdge,smoothstep(.49,.57,band.x)); hue=mix(hue,uDark,smoothstep(.52,.62,band.y)*.85); return mix(hue,uCore,smoothstep(.45,.37,band.y)*.6); }
float findRise(vec2 at){ vec2 n=texture(uNoise,vec3(at*.42+uTimes.w,uTimes.w)).rg, m=texture(uNoise,vec3(at*1.3,uTimes.w+.3)).rg; return (n.x-.5)*.9+(m.x-.5)*.14; }
void main(){
  float size=uPlace.w; findGround(size*1.35); if(findBoots(p)>.9) discard; vec3 hue=findPigment(p.xz); float spread=1.-pow(1.-clamp(age/uTimes.z,0.,1.),2.6); float dries=smoothstep(.78,1.,life);
  float edge=size*spread*(1.-.35*dries); vec2 way=o.xz/max(length(o.xz),.001);
  /// Нижче місце рідина займає першим, на підвищення не лізе.
  float depth3=edge-length(o.xz)-max(o.y,-.25)*2.4+findRise(p.xz)*size*.55; float flat3=smoothstep(.45,.75,normal.y); float cover=smoothstep(0.,.018,depth3)*flat3*(1.-smoothstep(.6,1.,dries)); if(cover<.01) discard;
  vec2 lean=vec2(findRise(p.xz+vec2(.04,0.))-findRise(p.xz-vec2(.04,0.)),findRise(p.xz+vec2(0.,.04))-findRise(p.xz-vec2(0.,.04)))*size*7.; float brim=exp(-depth3*26.);
  vec2 ripple=(texture(uNoise,vec3(p.xz*.9,uNow*.13)).rg-.5)*.22; vec3 n=normalize(vec3(way*brim*.6-lean*brim*.4+ripple,1.).xzy); float facing=max(dot(n,eye),0.), skim=.03+.97*pow(1.-facing,5.);
  float thick=(1.-exp(-depth3*mix(22.,7.,uLiquid.x)))*mix(1.,.55,uLiquid.x); vec3 pigment=hue*(.5+.4*dot(hue,vec3(.3,.6,.1))); vec3 inner=pigment*air*(.75+.35*brim); vec3 under=inner*.5;
#ifdef SHOWN
  under=texture(uSceneColor,(gl_FragCoord.xy+n.xz*28.*min(1.,6./away)*(1.-brim*.5))*uSceneLens.zw).rgb;
#endif
  vec3 tint=mix(vec3(1.),hue/max(max(hue.r,max(hue.g,hue.b)),.01),.75*thick); vec3 tone=mix(inner,under*tint*mix(.92,.62,thick),uLiquid.x*mix(1.,.8,thick));
  /// Барвник розходиться від середини пасмами; дзеркало й брижі лягають поверх, тож це досі вода.
  if(uDye.a>0.){ float swirl=findRise(p.xz*2.1+vec2(sin(p.z*3.+uNow*.5),cos(p.x*3.-uNow*.4))*.22); float dyed=smoothstep(-.12,.16,smoothstep(.16,.75,life)*size*1.25-length(o.xz)+swirl*size*.75); tone=mix(tone,uDye.rgb*(air*(.7+.5*brim)+under*.35),dyed*.55); }
  vec3 mirror=uFogNear*mix(.6,1.4,lit.a)+uFogSun*pow(max(dot(reflect(-eye,n),uSunWay),0.),60.)*6.*lit.a+lit.rgb*pow(max(dot(reflect(-eye,n),vec3(0.,1.,0.)),0.),4.)*.8; tone=mix(tone,mirror,min(skim,.4)); tone+=air*pow(max(dot(n,normalize(eye+vec3(.35,.8,.3))),0.),60.)*.55*(1.-brim*.8);
  vec2 cell=p.xz*17.+ripple*6.; vec2 id=floor(cell); vec2 dice=fract(sin(vec2(dot(id,vec2(12.9,78.2)),dot(id,vec2(39.3,11.1))))*43758.5); float beat=fract(dice.x+uNow*.5*(.5+dice.y)); float ball=length(fract(cell)-.5-(dice-.5)*.4); float ring=smoothstep(.08,0.,abs(ball-.32*beat))*step(.75-.6*uLiquid.y,dice.y)*(1.-smoothstep(.8,1.,beat))*uLiquid.y; tone+=(mix(uBody,vec3(1.),.45)*air*.8)*ring;
  tone+=liftGlow(mix(uBody,uCore,brim*.6+ring*.4)*uLiquid.z*(.25+.6*brim+.4*ring)); float solid=1.;
#ifndef SHOWN
  solid=mix(1.,.45+.4*thick,uLiquid.x);
#endif
  gl_FragColor=vec4(liftShade(tone)*cover*solid,cover*solid); }`;
