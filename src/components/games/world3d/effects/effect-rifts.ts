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

const VERTEX = /* glsl */ `uniform float uNow,uFlow; attribute vec4 iPlace,iTurn,iSize,iLook,iCore,iBody,iEdge,iDark; varying vec3 vWorld,vRay; varying vec2 vAt; flat varying vec3 vCore,vBody,vEdge,vDark; flat varying vec4 vGap,vLook;
void main(){
  float age=uNow-iPlace.w, left=iSize.z-age; if(age<0.||left<=0.||iSize.x<=0.){ gl_Position=vec4(2.,2.,2.,1.); return; }
  /// Спершу тонкий розріз згори донизу, тоді краї розходяться з пружним відскоком; закривається навпаки й різко.
  float cut=smoothstep(0.,.38,age/iLook.x), t=clamp((age/iLook.x-.3)/.7,0.,1.), wide=1.-exp(-5.5*t)*cos(t*8.); wide=mix(wide,1.,smoothstep(.85,1.,t)); if(uFlow<.5) wide=cut=smoothstep(0.,1.,age/iLook.x);
  float shuts=smoothstep(iLook.y,iLook.y*.3,left); wide*=1.-shuts*shuts; cut*=smoothstep(0.,iLook.y*.32,left); wide=max(wide,.035);
  vec2 grown=vec2(iSize.x*wide,iSize.y*cut); vec2 reach=iSize.xy*1.25+.35; vAt=position.xy*reach;
  vec3 X=vec3(cos(iTurn.x),0.,-sin(iTurn.x)), Z=vec3(sin(iTurn.x),0.,cos(iTurn.x)); vWorld=iPlace.xyz+X*vAt.x+vec3(0.,vAt.y,0.); vec3 way=vWorld-cameraPosition; vRay=vec3(dot(way,X),way.y,-dot(way,Z));
  vGap=vec4(max(grown,.004),iTurn.yz); vLook=vec4(iLook.zw,iSize.w*(1.+1.6*shuts+1.2*(1.-smoothstep(0.,.5,t))),iTurn.w); vCore=iCore.rgb; vBody=iBody.rgb; vEdge=iEdge.rgb; vDark=iDark.rgb; gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.); }`;

const FRAGMENT = /* glsl */ `precision highp sampler3D; ${COMMON_PARS} uniform vec4 uSceneLens; uniform sampler3D uNoise; ${COLOR_PARS} uniform float uDaylight,uNow,uFlow; ${GLOW_PARS} varying vec3 vWorld,vRay; varying vec2 vAt; flat varying vec3 vCore,vBody,vEdge,vDark; flat varying vec4 vGap,vLook;
/// Метри до краю розрізу: відʼємні — всередині.
float findGap(vec2 q){ vec2 r=vGap.xy; float rag=(texture(uNoise,vec3(q*.8,vLook.w)).g-.45)*.14+(texture(uNoise,vec3(q*2.6,vLook.w+.4)).g-.45)*.05; rag*=smoothstep(0.,.25,r.x);
  if(vLook.x<.5){ float y=q.y/r.y, bend=(texture(uNoise,vec3(q.y*.55,vLook.w,.2)).r-.45)*.5*r.y*.35; float x=abs(q.x-bend); return abs(y)<1.?(x-r.x*pow(1.-y*y,.8))*.9+rag:length(vec2(x,(abs(y)-1.)*r.y)); }
  if(vLook.x<1.5) return (length(q/r)-1.)*min(r.x,r.y)+rag;
  float spring=r.y-r.x; vec2 p=vec2(abs(q.x),q.y-spring); return (p.y>0.?length(p)-r.x:max(p.x-r.x,-q.y-r.y))+rag*.5; }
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
/// Порожнеча: шари туману на різній глибині й далекі жарини.
vec3 lookIntoVoid(vec2 q,vec2 m){ vec3 tone=vDark*.35; for(int i=4;i>=0;i--){ float z=.35+float(i)*float(i)*.42; vec2 p=q+m*z; float t=uNow*uFlow*.12; float mist=texture(uNoise,vec3(p*(.42/(1.+.18*z))+vec2(float(i)*.37,-t*.6),vLook.w+float(i)*.21+t*.3)).r; mist=smoothstep(.42,.8,mist); tone=mix(tone,mix(vDark,mix(vBody,vEdge,mist),.25+.5*mist)*(.35+.1*float(i)),mist*.75); vec3 far=texture(uNoise,vec3(p*1.9,float(i)*.31+vLook.w)).rgr; tone+=vCore*smoothstep(.83,.93,far.x)*(.4+.25*float(i))*vLook.z; } return tone; }
/// Ясний туман пластами: що глибше, то світліше, а біля країв він густий і темний.
vec3 lookIntoLight(vec2 q,vec2 m){ vec3 tone=vCore*1.2*vLook.z; for(int i=3;i>=0;i--){ float z=.4+float(i)*1.5; vec2 p=q+m*z; float away=length(p/vGap.xy), t=uNow*uFlow*.1; float mist=texture(uNoise,vec3(p*(.55/(1.+.15*z))+vec2(float(i)*.41,-t),vLook.w+float(i)*.27)).r; mist=smoothstep(.3,.75,mist+.28*away); tone=mix(tone,mix(vEdge,vCore,.08+.18*float(i))*(.2+.17*float(i))*vLook.z,mist*.72); } return tone; }
void main(){
  vec3 ray=vRay; ray.z=max(abs(ray.z),.02); vec2 m=ray.xy/ray.z-vGap.zw; float gap=findGap(vAt); vec4 lit=readLight(vWorld); vec3 air=uAmbient*.9*mix(.3,1.,lit.a)+uFogNear*.8*lit.a+lit.rgb*1.2; vec3 far=mix(vEdge,vCore,.5);
  if(gap<0.){
    /// Повітря має товщину: зріз видно по той бік краю.
    const float THICK=.16; float inner=findGap(vAt+m*THICK); if(inner>0.){ float f=clamp(-gap/(inner-gap),0.,1.); float scar=texture(uNoise,vec3((vAt+m*THICK*f)*2.2,f*.4+vLook.w)).g; vec3 cut=mix(vBody,vEdge,scar)*(air*.55+far*vLook.z*(.25+.9*f))*(.55+.8*scar); gl_FragColor=vec4(liftShade(liftGlow(cut)),1.); return; }
    vec3 tone=vLook.y<.5||vLook.y>2.5?lookThrough(vAt,m,air,vLook.y>2.5):vLook.y<1.5?lookIntoVoid(vAt,m):lookIntoLight(vAt,m); gl_FragColor=vec4(liftShade(liftGlow(tone)),1.); return; }
  /// Довкола повітря стягнуте до розрізу й підсвічене зсередини клаптями.
  vec2 way=normalize(vec2(findGap(vAt+vec2(.02,0.))-gap,findGap(vAt+vec2(0.,.02))-gap)+1e-5); float turn=atan(vAt.y,vAt.x); vec2 rag=texture(uNoise,vec3(cos(turn)*.8,sin(turn)*.8,gap*.7-uNow*uFlow*.12+vLook.w)).rg; float reach=.05+.42*smoothstep(.35,.75,rag.x); float flap=(1.-smoothstep(reach*.35,reach,gap))*step(gap,.4);
  float pull=exp(-gap*6.)*smoothstep(.5,.3,gap); float leak=exp(-gap*mix(16.,7.,rag.y))*vLook.z; vec3 torn=mix(vDark,vBody,.35+rag.y)*(air*.6+far*leak*.9); float cover=flap*.75;
#ifdef SHOWN
  vec3 seen=texture(uSceneColor,(gl_FragCoord.xy+way*pull*18.)*uSceneLens.zw).rgb*mix(1.,.62,pull); gl_FragColor=vec4(mix(seen,liftShade(liftGlow(torn)),cover)+liftGlow(far*leak*.3*(.35+rag.x)),1.)*smoothstep(.0,.15,max(pull,cover));
#else
  gl_FragColor=vec4(liftGlow(torn)*cover+liftGlow(far*leak*.3*(.35+rag.x)),cover);
#endif
}`;
