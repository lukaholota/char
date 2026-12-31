import { CustomBlending, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, type Color, type Data3DTexture, type Vector3 } from "three";
import { COMMON_PARS, type SharedUniforms } from "../world-material";
import type { EffectClock } from "./effect-clock";
import { InstancedLayer } from "./instanced-layer";
import { COLOR_PARS, GLOW_PARS, type SceneDepth } from "./scene-depth";

const CAPACITY = 12;
/// Порядок збігається з номерами у FRAGMENT.
const SHAPES = ["slit", "round", "arch"] as const;
const INSIDES = ["passage", "void", "light", "hollow", "sky"] as const;
/// at — середина розрізу. lean — нахил ходу вбік і вгору, щоб із камери було видно його глибину, а не лише стінку.
export type Rift = {
  at: Vector3; yaw: number; lean: readonly [side: number, up: number]; width: number; height: number; bornAt: number; lasts: number; opens: number; closes: number; seed: number; glow: number;
  shape: (typeof SHAPES)[number]; inside: (typeof INSIDES)[number]; colors: { core: Color; body: Color; edge: Color; dark: Color };
};

/// Розріз у повітрі зі справжньою глибиною: піксель веде промінь крізь пласти туману до місця, що лежить далеко за отвором. Збоку він тоншає до рваної риски.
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
  float shuts=smoothstep(iLook.y,iLook.y*.3,left); wide*=1.-shuts*shuts; cut*=smoothstep(0.,iLook.y*.32,left); vWide=clamp(wide,0.,1.); vec3 X=vec3(cos(iTurn.x),0.,-sin(iTurn.x)), Z=vec3(sin(iTurn.x),0.,cos(iTurn.x)), eye=iPlace.xyz-cameraPosition; wide*=mix(.07,1.,smoothstep(.2,.8,abs(dot(normalize(eye.xz),Z.xz)))); wide=max(wide,.035);
  vec2 grown=vec2(iSize.x*wide,iSize.y*cut); vec2 reach=iSize.xy*1.25+.35; vAt=position.xy*reach;
  vWorld=iPlace.xyz+X*vAt.x+vec3(0.,vAt.y,0.); vec3 way=vWorld-cameraPosition; vRay=vec3(dot(way,X),way.y,-dot(way,Z));
  vec2 lean=vec2(dot(eye,X),eye.y)/max(abs(dot(eye,Z)),.5); vGap=vec4(max(grown,.004),mix(iTurn.yz,clamp(lean,-3.,3.)*.8,.6)); vLook=vec4(iLook.zw,iSize.w,iTurn.w); vCore=iCore.rgb; vBody=iBody.rgb; vEdge=iEdge.rgb; vDark=iDark.rgb; gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.); }`;

const FRAGMENT = /* glsl */ `precision highp sampler3D; ${COMMON_PARS} uniform vec4 uSceneLens; uniform sampler3D uNoise; ${COLOR_PARS} uniform float uDaylight,uNow,uFlow; ${GLOW_PARS} varying vec3 vWorld,vRay; varying vec2 vAt; flat varying vec3 vCore,vBody,vEdge,vDark; flat varying vec4 vGap,vLook; flat varying float vWide;
/// Метри до краю рівної форми: відʼємні — всередині. Розріз розходиться від середини, тож спершу кінці лишаються тріщиною.
float findShape(vec2 q,vec2 r){
  if(vLook.x<.5){ float y=q.y/r.y; return abs(y)<1.?(abs(q.x)-r.x*pow(1.-y*y,mix(2.4,.8,vWide)))*.9:length(vec2(q.x,(abs(y)-1.)*r.y)); }
  if(vLook.x<1.5) return (length(q/r)-1.)*min(r.x,r.y);
  float spring=r.y-r.x; vec2 p=vec2(abs(q.x),q.y-spring); return p.y>0.?length(p)-r.x:max(p.x-r.x,-q.y-r.y); }
/// Уздовж краю шум тягнеться нитками всередину: край рветься пасмами, а не зубцями.
vec3 findRim(vec2 q){ return vLook.x<.5?vec3(q.y+abs(q.x)*(q.x<0.?.55:-.4),q.x<0.?.43:0.,0.):vec3(normalize(q/vGap.xy+1e-4)*min(vGap.x,vGap.y),0.); }
vec2 findGap(vec2 q){
  float even=findShape(q,vGap.xy), room=min(1.,vGap.x*(vLook.x<.5?1.6:.75)); vec3 rim=findRim(q); vec2 bays=texture(uNoise,rim*.42+vLook.w).rg; vec2 strand=texture(uNoise,rim*.62+vec3(0.,0.,vLook.w+.3+even*.09)).rg;
  if(vLook.x>1.5) even=max(even,.03+.75*(texture(uNoise,vec3(q.x*.55,vLook.w,.2)).r-.34)-q.y-vGap.y);
  even+=(.5-bays.r)*(vLook.x<.5?.5:.34)*room; float deep=smoothstep(.5,.7,strand.r); return vec2(even+(deep*deep*(vLook.x<.5?.3:.42)+smoothstep(.5,.75,strand.g)*.09)*smoothstep(.42,.58,bays.g)*room-.03*room,even); }
float findLeaves(vec2 p,float far,float own,float blur){
  vec2 cell=floor(p), at=fract(p)-.5; vec3 h=fract(sin(vec3(dot(cell,vec2(12.9,78.2)),dot(cell,vec2(39.3,11.1)),dot(cell,vec2(73.1,52.2)))+own*40.)*43758.5); if(h.z>far) return 0.;
  float turn=h.x*6.28+sin(uNow*uFlow*.8+h.y*20.)*.35, c=cos(turn), s=sin(turn); at-=(h.xy-.5)*.35; at=vec2(at.x*c-at.y*s,at.x*s+at.y*c); return smoothstep(blur,-blur,abs(at.x)-.17*max(1.-at.y*at.y*7.,0.))*.9; }
#ifdef SHOWN
uniform mat4 projectionMatrix;
/// Той бік проходу — справжнє каміння цієї ж сцени за кілька метрів звідси, розмите відстанню.
vec3 readYonder(vec3 at,float blur){
  vec4 clip=projectionMatrix*viewMatrix*vec4(at,1.); vec2 uv=clip.xy/max(clip.w,.1)*.5+.5; uv=1.-abs(1.-mod(uv,2.)); vec3 sum=vec3(0.); float spin=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))))*6.28;
  for(int i=0;i<7;i++){ float a=spin+float(i)*2.4; sum+=min(texture(uSceneColor,uv+vec2(cos(a),sin(a)*1.6)*blur*sqrt(float(i)/7.)).rgb,vec3(1.5)); } return sum/7.; }
#endif
/// Те, що лежить на самому дні.
vec3 findPlace(vec2 q,vec2 m,vec3 air,vec3 far){
  float t=uNow*uFlow; vec2 e=q+m*4., share=e/vGap.xy;
  if(vLook.y<.5){
    vec3 way=vWorld-cameraPosition; float span=max(abs(vRay.z),.02), deep=clamp((q.y+vGap.y)/max(-vRay.y/span,.12),0.,7.); vec3 ground=vWorld+way/span*deep, seen;
#ifdef SHOWN
    seen=readYonder(ground+vec3(cos(vLook.w*6.28),0.,sin(vLook.w*6.28))*2.6,.0015+.0012*deep);
#else
    seen=mix(vec3(dot(vBody,vec3(.21,.72,.07))),vBody,.3)*air*(.25+.75*smoothstep(.3,.55,texture(uNoise,vec3(ground.xz*.3,.4)).r));
#endif
    return seen*1.5*exp(-deep*.22)+far*.3*smoothstep(1.4,5.,deep); }
  if(vLook.y<2.5){
    vec2 p=q+m*2.2; float away=dot(share-vec2(0.,.15),share-vec2(0.,.15)), beam=smoothstep(.38,.6,texture(uNoise,vec3((p.x-p.y*.45)*.34,vLook.w,t*.015)).r)*smoothstep(-1.3,.9,p.y/vGap.y); return far*(.14+1.05*exp(-away*1.4)+.42*beam*exp(-away*.5)); }
  if(vLook.y<3.5){
    float low=exp(-dot(share-vec2(0.,-.1),share-vec2(0.,-.1))*1.1); vec3 dusk=mix(vEdge,vCore,low*.6)*vLook.z*(.06+.5*low);
    for(int i=0;i<3;i++){ float z=3.2-float(i)*1.1; vec2 p=q+m*z; float crowd=smoothstep(.15,1.1,length(p/vGap.xy)); dusk=mix(dusk,vEdge*air*.1+dusk*.12,findLeaves(p*(2.2+.9*float(i))+vec2(t*.05,t*.07),.12+.85*crowd,vLook.w+float(i),.05+.03*z)); } return dusk; }
  float above=share.y+.35; vec3 sky=mix(vEdge,vCore,exp(-max(above,0.)*1.2))*vLook.z*(.16+.75*exp(-abs(above)*1.7));
  for(int i=0;i<2;i++){ float z=5.-float(i)*2.2; vec2 p=q+m*z; float n=texture(uNoise,vec3(p*vec2(.13,.3)+vec2(t*.012*float(i+1),0.),vLook.w+float(i)*.37)).r, up=texture(uNoise,vec3((p+vec2(0.,.16))*vec2(.13,.3)+vec2(t*.012*float(i+1),0.),vLook.w+float(i)*.37)).r; float bank=smoothstep(.4,.6,n-.1*above); sky=mix(sky,mix(vDark,vBody,.5)*.35+sky*(.35+2.5*max(n-up,0.)),bank*.75); }
  return sky; }
/// Чорна порожнеча: тонкі напнуті запони на різній глибині поволі пливуть, а за ними далекі зорі-цятки.
vec3 lookIntoVoid(vec2 q,vec2 m){
  float t=uNow*uFlow; vec3 tone=vDark*.05;
  for(int i=3;i>=0;i--){
    float layer=float(i), z=.4+layer*layer*.45, own=vLook.w+layer*.37; vec2 p=q+m*z, grid=p*(5.5-layer*.6)+own*9., cell=floor(grid); vec3 h=fract(sin(vec3(dot(cell,vec2(12.9,78.2)),dot(cell,vec2(39.3,11.1)),dot(cell,vec2(73.1,52.2)))+own*40.)*43758.5);
    float px=max(length(vec2(dFdx(grid.x),dFdy(grid.x))),1e-4), wide=max(.018+.03*h.y*h.y,px*.9), dot2=length(fract(grid)-.2-h.xy*.6);
    tone+=mix(vCore,vec3(1.),.4)*smoothstep(wide,0.,dot2)*step(.45,h.z)*(.35+1.5*h.x*h.x)*(.75+.25*sin(t*1.3+h.y*40.))*vLook.z;
    vec2 bent=p*vec2(.34,.15)/(1.+.12*z)+vec2(t*.006*(layer+1.),-t*.004); float fold=texture(uNoise,vec3(bent,own+t*.006)).r, crowd=smoothstep(.45,.68,texture(uNoise,vec3(bent*.8+.4,own*1.7)).g), away=abs(fold-.5);
    tone=mix(tone,mix(vDark,mix(vBody,vEdge,.5),.55)*.5,(exp(-away*70.)*.55+exp(-away*13.)*.16)*crowd); }
  return tone; }
/// Чотири пласти туману поволі йдуть углиб і зсуваються один щодо одного, коли рухається камера. Стінок немає: ближче до краю просто темнішає.
vec3 lookPast(vec2 q,vec2 m,float gap,float bays,vec3 air){
  float t=uNow*uFlow*.1, run=fract(t), first=floor(t), left=1., size=min(vGap.x,vGap.y); vec3 far=mix(vEdge,vCore,.5)*vLook.z, tone=vec3(0.);
  float shade=smoothstep(.12,(vLook.y<2.5?-.24:-.13)*size,findShape(q+m*.3,vGap.xy)+bays)*smoothstep(.02,-.05*size,gap);
  if(abs(vLook.y-1.)<.5){ vec3 tone=lookIntoVoid(q,m); return mix(vec3(dot(tone,vec3(.21,.72,.07))),tone,.8)*mix(.2,1.,shade); }
  for(int i=0;i<4;i++){
    float d=float(i)+run, z=.2+d*.5+d*d*.12, own=(float(i)-first)*.193+vLook.w; vec2 p=q+m*z; float n=texture(uNoise,vec3(p*vec2(.17,.24)+own*2.7,own+uNow*uFlow*.015)).r*.65+texture(uNoise,vec3(p*.3-own,own-uNow*uFlow*.02)).g*.35;
    float mist=smoothstep(.34,.66,n)*smoothstep(0.,1.,d)*smoothstep(4.,3.,d)*.32; vec2 e=p/vGap.xy;
    tone+=left*mist*(mix(vDark,vBody,.45)*air*.32*exp(-z*.55)+far*(.03+.09*z)*exp(-dot(e,e)*.8)); left*=1.-mist; }
  return (tone+left*findPlace(q,m,air,far))*mix(vLook.y<2.5?.14:.32,1.,shade); }
void main(){
  vec3 ray=vRay; ray.z=max(abs(ray.z),.02); vec2 m=ray.xy/ray.z-vGap.zw, both=findGap(vAt); float gap=both.x, even=findShape(vAt,vGap.xy), near=both.y, px=clamp(length(vec2(dFdx(gap),dFdy(gap))),1e-4,.05); vec2 way=vec2(dFdx(even),dFdy(even)); float slope=max(length(way),1e-4); way/=slope; if(gap>.6) discard;
  vec4 lit=readLight(vWorld); vec3 air=uAmbient*.9*mix(.3,1.,lit.a)+uFogNear*.8*lit.a+lit.rgb*1.2, far=mix(vEdge,vCore,.5);
  /// Світло живе на краю лише уривками, і вони повзуть довкола.
  float turn=atan(vAt.y/vGap.y,vAt.x/max(vGap.x,.12))+uNow*uFlow*.35, hot=smoothstep(.57-.07*(1.-vWide),.72,texture(uNoise,vec3(vec2(cos(turn),sin(turn))*.95,vLook.w+uNow*uFlow*.05)).r); vec4 shown=vec4(0.);
  if(gap>-px){
    float band=max(near,0.), pull=exp(-band*4.6)*smoothstep(.6,.3,max(near,gap)), spill=hot*exp(-max(gap,0.)*34.)*.35*vLook.z;
#ifdef SHOWN
    /// Повітря довкола стягнуте до розрізу, тож сцена за ним гнеться вузькою смугою.
    vec3 seen=texture(uSceneColor,(gl_FragCoord.xy+way*min(pull*.22/slope,90.))*uSceneLens.zw).rgb*(1.+.3*pull*hot); shown=vec4(seen+liftGlow(far*spill),1.)*smoothstep(.04,.2,pull);
#else
    shown=vec4(liftGlow(far*spill),exp(-max(gap,0.)*28.)*.4);
#endif
  }
  if(gap<px){
    /// Тонкі світлі пасма: одні лежать на краю, інші затягує всередину.
    vec3 rim=findRim(vAt)*.8; rim.xy+=gap*.22; float thread=smoothstep(.035,.0,abs(texture(uNoise,rim+vec3(0.,0.,vLook.w+gap*.06+uNow*uFlow*.05)).g-.5)), drawn=thread*exp(gap*(vLook.x<.5?12.:6.))*(.12+.88*hot);
    vec3 tone=lookPast(vAt,m,gap,near-even,air)+far*vLook.z*(drawn*.8+(.15+hot)*1.6*smoothstep(max(.012,px*1.2),0.,abs(gap+.006))); shown=mix(shown,vec4(liftShade(liftGlow(tone)),1.),smoothstep(px,-px,gap));
  }
  gl_FragColor=shown;
}`;
