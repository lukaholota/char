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

  hold(index: number, from: Vector3, to: Vector3) {
    this.move(index, "iFrom", from.x, from.y, from.z);
    this.move(index, "iTo", to.x, to.y, to.z);
  }
}

const VERTEX = /* glsl */ `uniform float uNow; attribute vec4 iFrom,iTo,iLook,iCore,iBody; varying vec3 vWorld; flat varying vec3 vFrom,vAxis,vSide,vCore,vBody; flat varying vec4 vShape,vTime;
void main(){
  float age=uNow-iFrom.w; vec3 way=iTo.xyz-iFrom.xyz; float len=length(way); if(age<0.||age>=iTo.w+iLook.y||iLook.x<=0.||len<.001){ gl_Position=vec4(2.,2.,2.,1.); return; }
  vAxis=way/len; vSide=normalize(cross(vAxis,abs(vAxis.y)>.9?vec3(1.,0.,0.):vec3(0.,1.,0.))); vec3 front=cross(vAxis,vSide);
  float isStream=step(.0001,iTo.w), around=iLook.x*mix(1.7,3.1,isStream); vFrom=iFrom.xyz; vCore=iCore.rgb; vBody=iBody.rgb; vShape=vec4(len,iLook.x,around,iLook.w); vTime=vec4(age,iTo.w,iLook.y,iLook.z);
  /// Десятикутник описаний довкола кола, тож ніде не зрізає полумʼя.
  vWorld=iFrom.xyz+vAxis*((position.y+.5)*(len+around*2.)-around)+(front*position.x+vSide*position.z)*around*1.06; gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);
}`;

const FRAGMENT = /* glsl */ `precision highp sampler3D; ${COMMON_PARS}${DEPTH_PARS}${COLOR_PARS} uniform float uDaylight; ${GLOW_PARS} uniform sampler3D uNoise; varying vec3 vWorld; flat varying vec3 vFrom,vAxis,vSide,vCore,vBody; flat varying vec4 vShape,vTime;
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
void main(){
  vec3 ray=normalize(vWorld-cameraPosition), front=cross(vAxis,vSide); float isStream=step(.0001,vTime.y), age=vTime.x, around=vShape.z;
  float fromEye=distance(vWorld,cameraPosition), ends=findSceneWay(ray);
  vec3 start=vWorld-vFrom; vec3 p=vec3(dot(start,vAxis),dot(start,vSide),dot(start,front)), d=vec3(dot(ray,vAxis),dot(ray,vSide),dot(ray,front));
  float a=max(dot(d.yz,d.yz),1e-5), b=dot(p.yz,d.yz), c=dot(p.yz,p.yz)-around*around*1.13; float across=(-b+sqrt(max(b*b-a*c,0.)))/a;
  float cap=abs(d.x)<1e-4?1e3:((d.x>0.?vShape.x+around:-around)-p.x)/d.x; float reach=min(min(across,cap),ends-fromEye); if(reach<=0.) discard;
  float dust=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); float pace=reach/18., fine=vShape.y*NEAR*(.7+dust*.6); float at=fine*dust; vec3 light=vec3(0.); float clear=1.;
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
