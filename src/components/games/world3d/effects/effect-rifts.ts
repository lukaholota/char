import { CustomBlending, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, type Color, type Data3DTexture, type Vector3 } from "three";
import { COMMON_PARS, type SharedUniforms } from "../world-material";
import type { EffectClock } from "./effect-clock";
import { InstancedLayer } from "./instanced-layer";
import { COLOR_PARS, GLOW_PARS, type SceneDepth } from "./scene-depth";

const CAPACITY = 12;
/// Порядок збігається з номерами у FRAGMENT.
const SHAPES = ["slit", "round", "arch"] as const;
const INSIDES = ["passage", "void", "light", "hollow"] as const;
/// at — середина розрізу. lean — нахил ходу вбік і вгору, щоб із камери було видно його глибину, а не лише стінку.
export type Rift = {
  at: Vector3; yaw: number; lean: readonly [side: number, up: number]; width: number; height: number; bornAt: number; lasts: number; opens: number; closes: number; seed: number; glow: number;
  shape: (typeof SHAPES)[number]; inside: (typeof INSIDES)[number]; colors: { core: Color; body: Color; edge: Color; dark: Color };
};

/// Розріз у повітрі зі справжньою глибиною: піксель веде промінь крізь рвані полотнища, що стоять одне за одним.
export class EffectRifts extends InstancedLayer<"iPlace" | "iTurn" | "iSize" | "iLook" | "iCore" | "iBody" | "iEdge" | "iDark"> {
  constructor(clock: EffectClock, shared: SharedUniforms, depth: SceneDepth, noise: Data3DTexture, isCalm: boolean) {
    super(CAPACITY, ["iPlace", "iTurn", "iSize", "iLook", "iCore", "iBody", "iEdge", "iDark"], [{
      shape: new PlaneGeometry(2, 2), order: 6, side: 2, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, uniforms: { ...shared, ...depth.uniforms, uNoise: { value: noise }, uNow: clock.now, uFlow: { value: isCalm ? 0 : 1 } },
      vertexShader: VERTEX, fragmentShader: `${depth.hasColor ? "#define SHOWN\n" : ""}${FRAGMENT}`,
    }]);
  }

  tear({ at, yaw, lean, width, height, bornAt, lasts, opens, closes, seed, glow, shape, inside, colors: { core, body, edge, dark } }: Rift): number {
    return this.add({
      iPlace: [at.x, at.y, at.z, bornAt], iTurn: [yaw, ...lean, seed], iSize: [width / 2, height / 2, lasts, glow], iLook: [opens, closes, SHAPES.indexOf(shape), INSIDES.indexOf(inside)],
      iCore: [core.r, core.g, core.b, 0], iBody: [body.r, body.g, body.b, 0], iEdge: [edge.r, edge.g, edge.b, 0], iDark: [dark.r, dark.g, dark.b, 0],
    });
  }
}

const VERTEX = /* glsl */ `uniform float uNow,uFlow; attribute vec4 iPlace,iTurn,iSize,iLook,iCore,iBody,iEdge,iDark; varying vec3 vWorld,vRay; varying vec2 vAt; flat varying vec3 vCore,vBody,vEdge,vDark; flat varying vec4 vGap,vLook; flat varying float vWide;
void main(){
  float age=uNow-iPlace.w, left=iSize.z-age; if(age<0.||left<=0.||iSize.x<=0.){ gl_Position=vec4(2.,2.,2.,1.); return; }
  /// Спершу тонка тріщина згори донизу, тоді її розтягують із пружним відскоком; закривається назад у тріщину.
  float cut=smoothstep(0.,.38,age/iLook.x), t=clamp((age/iLook.x-.3)/.7,0.,1.), wide=1.-exp(-5.5*t)*cos(t*8.); wide=mix(wide,1.,smoothstep(.85,1.,t)); if(uFlow<.5) wide=cut=smoothstep(0.,1.,age/iLook.x);
  float shuts=smoothstep(iLook.y,iLook.y*.3,left); wide*=1.-shuts*shuts; cut*=smoothstep(0.,iLook.y*.32,left); vWide=clamp(wide,0.,1.); wide=max(wide,.035);
  vec2 grown=vec2(iSize.x*wide,iSize.y*cut); vec2 reach=iSize.xy*1.25+.35; vAt=position.xy*reach;
  vec3 X=vec3(cos(iTurn.x),0.,-sin(iTurn.x)), Z=vec3(sin(iTurn.x),0.,cos(iTurn.x)); vWorld=iPlace.xyz+X*vAt.x+vec3(0.,vAt.y,0.); vec3 way=vWorld-cameraPosition; vRay=vec3(dot(way,X),way.y,-dot(way,Z));
  vec3 eye=iPlace.xyz-cameraPosition; vec2 lean=vec2(dot(eye,X),eye.y)/max(abs(dot(eye,Z)),.5); vGap=vec4(max(grown,.004),mix(iTurn.yz,clamp(lean,-3.,3.)*.8,.6)); vLook=vec4(iLook.zw,iSize.w,iTurn.w); vCore=iCore.rgb; vBody=iBody.rgb; vEdge=iEdge.rgb; vDark=iDark.rgb; gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.); }`;

const FRAGMENT = /* glsl */ `precision highp sampler3D; ${COMMON_PARS} uniform vec4 uSceneLens; uniform sampler3D uNoise; ${COLOR_PARS} uniform float uDaylight,uNow,uFlow; ${GLOW_PARS} varying vec3 vWorld,vRay; varying vec2 vAt; flat varying vec3 vCore,vBody,vEdge,vDark; flat varying vec4 vGap,vLook; flat varying float vWide;
/// Метри до краю рівної форми: відʼємні — всередині. Розріз розходиться від середини, тож спершу кінці лишаються тріщиною.
float findShape(vec2 q,vec2 r){
  if(vLook.x<.5){ float y=q.y/r.y; return abs(y)<1.?(abs(q.x)-r.x*pow(1.-y*y,mix(2.4,.8,vWide)))*.9:length(vec2(q.x,(abs(y)-1.)*r.y)); }
  if(vLook.x<1.5) return (length(q/r)-1.)*min(r.x,r.y);
  float spring=r.y-r.x; vec2 p=vec2(abs(q.x),q.y-spring); return p.y>0.?length(p)-r.x:max(p.x-r.x,-q.y-r.y); }
/// Клапті вздовж краю: гострі, різної довжини, щораз інші. cells — скільки їх довкола, доки обхід не замкнеться.
float findTeeth(float u,float cells,float own){ float at=floor(u), f=u-at; vec2 h=fract(sin(vec2(mod(at,cells),mod(at,cells)+.37)*91.7+own*57.)*4375.5); float peak=.2+.6*h.y; return (f<peak?f/peak:(1.-f)/(1.-peak))*(.15+.85*h.x*h.x); }
/// Полотнища рвуться від середини: край рівної форми плюс клапті, що заходять усередину.
float findTorn(vec2 q,vec2 r,float own){
  vec2 wave=texture(uNoise,vec3(q*.3,own)).rg; float bend=(wave.r-.48)*2.6, bold=.25+1.35*smoothstep(.34,.6,wave.g), cells=vLook.x<.5?999.:vLook.x<1.5?10.:14., u=vLook.x<.5?q.y*1.9+(q.x<0.?401.:200.):(atan(q.x/r.x,q.y/r.y)/6.2831853+.5)*cells;
  return findShape(q,r)+(findTeeth(u+bend,cells,own)*.36*bold+findTeeth((u+bend)*3.,cells*3.,own+.5)*.09*bold-.13)*min(1.,r.x*1.8)*(vLook.x>1.5?.65:1.); }
float findGap(vec2 q){ return findTorn(q,vGap.xy,vLook.w); }
/// Рвані полотнища одне за одним: у кожному своя діра, вужча за попередню, і кожне кидає тінь на наступне. Вони поволі відходять углиб, до темряви чи до світла.
vec3 lookPast(vec2 q,vec2 m,float gap,vec3 outside,bool isBright,float near){
  const float DEEP=6.5; float t=uNow*uFlow*.12, run=fract(t), first=floor(t), left=1., before=gap; vec3 far=mix(vEdge,vCore,isBright?.55:.3), tone=vec3(0.);
  for(int i=0;i<6;i++){
    float d=float(i)+run, z=.12+d*.36+d*d*.1, own=(float(i)-first)*.193+vLook.w, narrow=1.-.085*d; vec2 p=q+m*z; float hole=findTorn(p/narrow,vGap.xy,own)*narrow, here=min(1.,d*1.5)*smoothstep(6.,5.2,d), cover=smoothstep(-.012-(isBright?.05*z:0.),.012+.02*z,hole)*here;
    if(cover>0.){
      float fold=texture(uNoise,vec3(p*vec2(.62,.24),own)).r, open=smoothstep(0.,.34,-before), lip=exp(-max(hole,0.)*(isBright?7.:16.));
      vec3 seen=mix(vDark,vBody,.08+.42*smoothstep(.32,.62,fold))*outside*near*exp(-z*.5)*(.12+.88*open)+far*vLook.z*open*lip*(isBright?.12*near+.1*z:.09*exp(-z*.3));
      tone+=left*cover*seen; left*=1.-cover; }
    /// Туман між полотнищами: що глибше, то більше в ньому світла з дна.
    float mist=smoothstep(.42,.72,texture(uNoise,vec3(p*.33+vec2(0.,-t*.3),own+.4)).r)*here*(isBright?.34:.12); tone+=left*mist*(isBright?far*vLook.z*(.12*near+.1*z):mix(vBody,vCore,.2)*outside*.35*exp(-z*.4)); left*=1.-mist;
    if(left<.02) break; before=mix(before,hole,here);
  }
  vec2 end=(q+m*DEEP)/vGap.xy; vec3 floorTone=isBright?far*vLook.z*(.12+1.2*exp(-dot(end,end)*1.6))*(.6+.8*texture(uNoise,vec3(end*.3,vLook.w+t*.4)).r):vDark*.03+vCore*.5*vLook.z*smoothstep(.84,.95,texture(uNoise,vec3(end*1.3,vLook.w+.3)).r);
  return tone+left*floorTone; }
void main(){
  vec3 ray=vRay; ray.z=max(abs(ray.z),.02); vec2 m=ray.xy/ray.z-vGap.zw; float gap=findGap(vAt), near=findShape(vAt,vGap.xy), px=clamp(length(vec2(dFdx(gap),dFdy(gap))),1e-4,.05); vec2 way=vec2(dFdx(near),dFdy(near)); float slope=max(length(way),1e-4); way/=slope; if(gap>.6) discard;
  vec4 lit=readLight(vWorld); vec3 air=uAmbient*.9*mix(.3,1.,lit.a)+uFogNear*.8*lit.a+lit.rgb*1.2, far=mix(vEdge,vCore,.5);
  /// Світло живе на краю лише уривками, і вони повзуть довкола.
  float turn=atan(vAt.y/vGap.y,vAt.x/max(vGap.x,.12))+uNow*uFlow*.35, hot=smoothstep(.57-.07*(1.-vWide),.72,texture(uNoise,vec3(vec2(cos(turn),sin(turn))*.95,vLook.w+uNow*uFlow*.05)).r); vec4 shown=vec4(0.);
  if(gap>-px){
    float pull=exp(-max(near,0.)*4.5)*smoothstep(.6,.25,max(near,gap))*(.4+.6*vWide), spill=hot*exp(-max(gap,0.)*30.)*.35*vLook.z;
#ifdef SHOWN
    /// Повітря довкола стягнуте до розрізу, тож сцена за ним гнеться.
    vec3 seen=texture(uSceneColor,(gl_FragCoord.xy+way*min(pull*.12/slope,56.))*uSceneLens.zw).rgb*mix(1.,.88,pull); shown=vec4(seen+liftGlow(far*spill),1.)*smoothstep(.02,.2,pull);
#else
    shown=vec4(liftGlow(far*spill),exp(-max(gap,0.)*28.)*.4);
#endif
  }
  if(gap<px){
    /// Повітря має товщину: зріз видно по той бік краю.
    float scar=texture(uNoise,vec3(vAt*1.1,vLook.w+.6)).r, thick=.03+.1*scar, inner=findGap(vAt+m*thick); vec3 tone;
    if(inner>0.){ float f=clamp(-gap/max(inner-gap,1e-3),0.,1.); tone=mix(vDark,vBody,.15+.6*scar)*(air*.5*(1.-.5*f)+far*vLook.z*.12)+far*vLook.z*hot*.35*(1.-f); }
    else tone=lookPast(vAt,m,gap,air,abs(vLook.y-1.)>.5,vLook.y<.5?.5:1.);
    tone+=far*vLook.z*hot*1.5*smoothstep(max(.016,px*1.2),0.,abs(gap+.008)); shown=mix(shown,vec4(liftShade(liftGlow(tone)),1.),smoothstep(px,-px,gap));
  }
  gl_FragColor=shown;
}`;
