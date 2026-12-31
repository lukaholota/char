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

/// Розріз у повітрі зі справжньою глибиною: піксель веде промінь усередину й шукає, у яку стінку той влучить.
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
  vGap=vec4(max(grown,.004),iTurn.yz); vLook=vec4(iLook.zw,iSize.w,iTurn.w); vCore=iCore.rgb; vBody=iBody.rgb; vEdge=iEdge.rgb; vDark=iDark.rgb; gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.); }`;

const FRAGMENT = /* glsl */ `precision highp sampler3D; ${COMMON_PARS} uniform vec4 uSceneLens; uniform sampler3D uNoise; ${COLOR_PARS} uniform float uDaylight,uNow,uFlow; ${GLOW_PARS} varying vec3 vWorld,vRay; varying vec2 vAt; flat varying vec3 vCore,vBody,vEdge,vDark; flat varying vec4 vGap,vLook; flat varying float vWide;
/// Метри до краю рівної форми: відʼємні — всередині. Розріз розходиться від середини, тож спершу кінці лишаються тріщиною.
float findShape(vec2 q,vec2 r){
  if(vLook.x<.5){ float y=q.y/r.y; return abs(y)<1.?(abs(q.x)-r.x*pow(1.-y*y,mix(2.4,.8,vWide)))*.9:length(vec2(q.x,(abs(y)-1.)*r.y)); }
  if(vLook.x<1.5) return (length(q/r)-1.)*min(r.x,r.y);
  float spring=r.y-r.x; vec2 p=vec2(abs(q.x),q.y-spring); return p.y>0.?length(p)-r.x:max(p.x-r.x,-q.y-r.y); }
/// Рваний край: великі хвилі, дрібні зубці й гострі надриви назовні.
float findGap(vec2 q){ vec2 wave=texture(uNoise,vec3(q*.8,vLook.w)).rg; vec2 fine=texture(uNoise,vec3(q*2.6,vLook.w+.4)).rg; float crease=max(.06-abs(texture(uNoise,vec3(q*1.5+3.1,vLook.w+.7)).r-.48),0.);
  float rag=((wave.g-.45)*.24+(fine.g-.45)*.12)*(vLook.x>1.5?.5:1.)*smoothstep(0.,.3,vGap.x)-crease*1.7*smoothstep(0.,.12,vGap.x); if(vLook.x<1.5) q.x-=(wave.r-.45)*.2*vGap.y*(vLook.x<.5?1.:.3)+(fine.r-.45)*.3*(1.-.7*vWide); return findShape(q,vGap.xy)+rag; }
/// Темний хід крізь товщу: стіни з брил чи з землі й коріння, пласти туману на різній глибині, а світло йде лише з далекого кінця.
vec3 lookThrough(vec2 q,vec2 m,vec3 outside,bool isHollow){
  vec2 s=q/vGap.xy, k=m/vGap.xy; float a=dot(k,k)+1e-5, b=dot(s,k), c=dot(s,s)-1.12; const float DEEP=11.; float z=min((-b+sqrt(max(b*b-a*c,0.)))/a,DEEP); vec3 far=mix(vEdge,vCore,isHollow?.85:.6); float t=uNow*uFlow;
  vec2 p=(s+k*z)*vGap.xy; vec3 spot=vec3(p*1.1,z*.5+vLook.w); vec2 big=texture(uNoise,spot*.7).rg, grain=texture(uNoise,spot*1.7).rg, fine=texture(uNoise,spot*5.3).rg; float turn=atan(p.x,p.y); vec3 wall;
  if(isHollow){ float vein=abs(sin(turn*3.+big.x*7.+z*.55)), root=smoothstep(.42,.05,vein)*smoothstep(.25,.6,big.y+.2), moss=smoothstep(.45,.75,grain.y+.25*big.x); wall=mix(vDark*.55,mix(vDark,vBody,.5),grain.x*.6+fine.x*.4); wall=mix(wall,vEdge*.55,moss*.6); wall=mix(wall,mix(vDark,vBody,.8)*(.6+.7*fine.x),root); }
  else {
    float bent=turn*vGap.x+(big.x-.45)*.5, deep=z/1.05+(big.y-.45)*.8, row=floor(deep), chance=fract(sin(row*31.7+vLook.w)*437.5), wide=.62+.5*chance, across=bent/wide+chance*7., own=fract(sin(row*17.3+floor(across)*7.3)*437.5);
    vec2 cell=vec2(fract(across),fract(deep)), near=min(cell,1.-cell)*vec2(wide,1.05); float gap=min(near.x,near.y)-(grain.y-.4)*.12, joint=1.-smoothstep(.0,.07,gap), swell=smoothstep(0.,.25,gap);
    /// Камінь опуклий: бік до світла ясніший, бік від нього тоне в тіні.
    float faces=(cell.y-.5)*swell*.6+(texture(uNoise,spot*1.7+vec3(0.,0.,.09)).r-grain.x)*1.6; wall=mix(vDark,vBody,.45+.35*smoothstep(.25,.7,grain.x*.5+fine.x*.5))*(.75+.35*own)*(.6+.4*swell)*(1.-.6*joint)*max(1.+faces*.5,.5); }
  vec3 tone=wall*(far*(1.5*exp(-(DEEP-z)*.42)+.05)*vLook.z+outside*1.1*exp(-z*.7));
  /// Далекий кінець — не картина, а саме світло, що густішає в тумані.
  vec2 way=(q+m*DEEP)/vGap.xy; float heart=exp(-dot(way,way)*1.3), drift=texture(uNoise,vec3(way*.35,vLook.w+t*.03)).r; vec3 shine=far*vLook.z*(.45+.9*heart)*(.6+.8*drift); tone=mix(tone,shine,smoothstep(DEEP*.35,DEEP*.96,z));
  for(int i=2;i>=0;i--){ float at=1.1+float(i)*float(i)*1.1+float(i)*.7; if(at>z) continue; vec2 r=q+m*at; float mist=texture(uNoise,vec3(r*(.5/(1.+.12*at))+vec2(float(i)*.43+t*.02*(float(i)-1.),-t*.035),vLook.w+float(i)*.31+t*.02)).r; mist=smoothstep(.4,.78,mist+.12*(-r.y/vGap.y))*smoothstep(0.,.8,z-at); vec3 lit=far*vLook.z*(.1+.16*float(i))*(.5+heart)+outside*.16*exp(-at*.6)*mix(vBody,vCore,.5); tone=mix(tone,lit,mist*(.42+.12*float(i))); }
  return tone; }
/// Рвані пласти один за одним: у кожному своя діра, вужча за попередню. Вони поволі відходять углиб, а що глибше, то темніше; ясне лише дно, коли там світло.
vec3 lookPast(vec2 q,vec2 m,vec3 outside,bool isBright){
  const float DEEP=6.5; float t=uNow*uFlow*.1, run=fract(t), first=floor(t); vec3 far=mix(vEdge,vCore,isBright?.6:.35), tone=vDark*.1; vec2 end=q+m*DEEP;
  if(isBright){ vec2 way=end/vGap.xy; float drift=texture(uNoise,vec3(way*.4,vLook.w+t*.4)).r; tone=far*vLook.z*(.35+1.1*exp(-dot(way,way)*1.1))*(.55+.9*drift); }
  else { float spark=texture(uNoise,vec3(end*1.6,vLook.w+.3)).r; tone+=vCore*.7*vLook.z*smoothstep(.8,.92,spark); }
  for(int i=5;i>=0;i--){
    float d=float(i)+run, z=.16+d*.38+d*d*.1, own=(float(i)-first)*.193+vLook.w; vec2 p=q+m*z; vec2 big=texture(uNoise,vec3(p*.75,own)).rg, fine=texture(uNoise,vec3(p*2.9,own+.5)).rg; float narrow=1.-.105*d, hole=findShape(p/narrow,vGap.xy)*narrow+((big.g-.45)*.5+(fine.g-.45)*.14)*min(1.,vGap.x*2.2);
    float cover=smoothstep(-.015-.01*z,.02+.03*z,hole)*min(1.,d*1.5)*smoothstep(6.,5.2,d); if(cover<=0.) continue;
    float lip=exp(-max(hole,0.)*14.)*smoothstep(.45,.65,fine.r); vec3 matter=mix(vDark,vBody,.12+.5*smoothstep(.3,.7,big.r*.6+fine.r*.4));
    vec3 seen=matter*(outside*.75*exp(-z*.85)+far*vLook.z*(isBright?.05+.06*z:.05))+far*vLook.z*lip*(isBright?.22+.12*z:.2*exp(-z*.5)); tone=mix(tone,seen,cover); }
  return tone; }
void main(){
  vec3 ray=vRay; ray.z=max(abs(ray.z),.02); vec2 m=ray.xy/ray.z-vGap.zw; float gap=findGap(vAt), px=max(length(vec2(dFdx(gap),dFdy(gap))),1e-4); vec2 way=vec2(dFdx(gap),dFdy(gap))/px; px=min(px,.05); if(gap>.6) discard;
  vec4 lit=readLight(vWorld); vec3 air=uAmbient*.9*mix(.3,1.,lit.a)+uFogNear*.8*lit.a+lit.rgb*1.2, far=mix(vEdge,vCore,.5);
  /// Світло живе на краю лише уривками, і вони повзуть довкола.
  float turn=atan(vAt.y/vGap.y,vAt.x/max(vGap.x,.12))+uNow*uFlow*.35, hot=smoothstep(.55-.08*(1.-vWide),.68,texture(uNoise,vec3(vec2(cos(turn),sin(turn))*.95,vLook.w+uNow*uFlow*.05)).r); vec4 shown=vec4(0.);
  if(gap>-px){
    float pull=exp(-gap*5.)*smoothstep(.6,.3,gap)*(.4+.6*vWide), spill=hot*exp(-max(gap,0.)*30.)*.35*vLook.z;
#ifdef SHOWN
    /// Повітря довкола стягнуте до розрізу, тож сцена за ним гнеться.
    vec3 seen=texture(uSceneColor,(gl_FragCoord.xy+way*min(pull*.11/px,48.))*uSceneLens.zw).rgb*mix(1.,.78,pull); shown=vec4(seen+liftGlow(far*spill),1.)*smoothstep(.02,.2,pull);
#else
    shown=vec4(liftGlow(far*spill),exp(-max(gap,0.)*28.)*.4);
#endif
  }
  if(gap<px){
    /// Повітря має товщину: зріз видно по той бік краю.
    float scar=texture(uNoise,vec3(vAt*2.4,vLook.w+.6)).g, thick=.05+.16*scar, inner=findGap(vAt+m*thick); vec3 tone;
    if(inner>0.){ float f=clamp(-gap/max(inner-gap,1e-3),0.,1.); tone=mix(vDark,vBody,.15+.6*scar)*(air*.5*(1.-.5*f)+far*vLook.z*.12)+far*vLook.z*hot*.35*(1.-f); }
    else tone=vLook.y<.5||vLook.y>2.5?lookThrough(vAt,m,air,vLook.y>2.5):lookPast(vAt,m,air,vLook.y>1.5);
    tone+=far*vLook.z*hot*1.5*smoothstep(max(.016,px*1.2),0.,abs(gap+.008)); shown=mix(shown,vec4(liftShade(liftGlow(tone)),1.),smoothstep(px,-px,gap));
  }
  gl_FragColor=shown;
}`;
