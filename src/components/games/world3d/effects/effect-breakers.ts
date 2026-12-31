import { CustomBlending, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, type Color, type Data3DTexture, type Vector3 } from "three";
import { COMMON_PARS, type SharedUniforms } from "../world-material";
import type { EffectClock } from "./effect-clock";
import { InstancedLayer } from "./instanced-layer";
import { COLOR_PARS, GLOW_PARS, type SceneDepth } from "./scene-depth";

const CAPACITY = 14;
/// yaw — куди загинається гребінь; bend — дуга хвилі в радіанах, 0 — пряма. travel — скільки метрів котиться, 0 — стоїть на місці. ends — який край вільний і тому спадає донизу.
export type Breaker = { at: Vector3; yaw: number; half: number; bend: number; tall: number; bornAt: number; lasts: number; opens: number; travel: number; seed: number; clear: number; foam: number; ends: readonly [left: boolean, right: boolean]; colors: { core: Color; body: Color } };

/// Стіна води з товщиною: підошва, тіло й гребінь. Вал котиться й загинається сам на себе, стояча стіна тримає рівний верх; обидва падають і розливаються калюжею.
export class EffectBreakers extends InstancedLayer<"iPlace" | "iSize" | "iLook" | "iMatter" | "iCore" | "iBody"> {
  constructor(clock: EffectClock, shared: SharedUniforms, depth: SceneDepth, noise: Data3DTexture, isCalm: boolean) {
    super(CAPACITY, ["iPlace", "iSize", "iLook", "iMatter", "iCore", "iBody"], [{
      shape: new PlaneGeometry(1, 1, 112, 48), order: 6, side: 2, depthWrite: true, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, uniforms: { ...shared, ...depth.uniforms, uNoise: { value: noise }, uNow: clock.now, uFlow: { value: isCalm ? 0 : 1 } },
      vertexShader: VERTEX, fragmentShader: `${depth.hasColor ? "#define SHOWN\n" : ""}${FRAGMENT}`,
    }]);
  }

  raise({ at, yaw, half, bend, tall, bornAt, lasts, opens, travel, seed, clear, foam, ends: [left, right], colors: { core, body } }: Breaker): number {
    return this.add({
      iPlace: [at.x, at.y, at.z, bornAt], iSize: [yaw, half, tall, bend], iLook: [lasts, opens, travel, seed], iMatter: [clear, foam, left ? 1 : 0, right ? 1 : 0],
      iCore: [core.r, core.g, core.b, 0], iBody: [body.r, body.g, body.b, 0],
    });
  }
}

/// Скільки секунд вода падає, розтікається й сходить у землю.
export const BREAKER_FALLS = 1.4;

const VERTEX = /* glsl */ `uniform float uNow,uFlow; attribute vec4 iPlace,iSize,iLook,iMatter,iCore,iBody; varying vec3 vWorld,vOut,vBody; varying vec4 vRun,vMatter; varying vec3 vEnd;
const float FALLS=${BREAKER_FALLS.toFixed(1)};
float age,life,down,far,ends;
float sway(float w,float speed){ return sin(w*1.3+speed)*.5+sin(w*2.9-speed*1.7+1.3)*.3+sin(w*6.1+speed*.8+4.)*.2; }
/// a — вздовж хвилі від -1 до 1, q — по перерізу: спиною вгору, через гребінь і лицем донизу.
vec3 shape(float a,float q){
  float half1=iSize.y, tall=iSize.z, bend=iSize.w, travel=iLook.z, seed=iLook.w; bool rolls=travel>0.; vec3 F=vec3(sin(iSize.x),0.,cos(iSize.x)), X=vec3(F.z,0.,-F.x); vec3 base=iPlace.xyz+X*a*half1;
  if(bend>0.){ float round1=2.*half1/bend, turn=a*bend*.5; F=X*sin(turn)+F*cos(turn); base=iPlace.xyz+F*round1; }
  float w=(bend>0.?a*half1:dot(base,X))+seed*17., time=uNow*uFlow, free=a<0.?iMatter.z:iMatter.w;
  /// Гребінь рівний майже на всю довжину; лише біля вільного краю вода нижчає, тоншає й осипається.
  float brink=min(half1*.2,tall*(rolls?.9:.3)), edge=free>.5?(1.-abs(a))*half1:99., open=smoothstep(0.,brink,edge+sway(w*2.,time*.6)*.2*brink*step(edge,brink)); ends=open;
  float up=clamp((age-(rolls?abs(a):.2+.12*sway(w*.7,seed*3.))*iLook.y*.35)/(iLook.y*.75),0.,1.); up=1.-pow(1.-up,2.5)+.12*sin(up*3.1416)*uFlow;
  float high=tall*mix(rolls?.18:.7,1.,open)*up*(1.+.05*sway(w*.9,time*1.4)+.03*sway(w*2.7+4.,time*2.3)), ripe=rolls?smoothstep(.12,.8,life):smoothstep(0.,1.,clamp((age-iLook.y*.7)/max(iLook.x-FALLS-iLook.y,.2),0.,1.));
  /// Вал загинається сам на себе, стояча стіна лише хилить губу вперед.
  float s=1.-abs(q*2.-1.), face=q>.5?1.:-1., hollow=rolls?.16:.035, lean=rolls?.3:.05, R=high*(rolls?mix(.13,.2,ripe):.09), stem=max(high-R,0.), curl=(rolls?mix(.7,3.5,ripe):mix(.9,2.2,ripe))*(.78+.22*sway(w*1.7,time*.9))*mix(.35,1.,open), arc=R*curl, sum=stem+arc+1e-4, along=s*sum;
  vec2 mid,way; if(along<stem){ float k=along/max(stem,1e-4); mid=vec2(-hollow*high*sin(3.1416*k*.9)+lean*high*k*k,along); way=normalize(vec2(-hollow*2.83*cos(2.83*k)*high+2.*lean*high*k,stem+1e-3)); }
  else { float turn=(along-stem)/max(R,1e-4), start=-hollow*high*sin(2.827)+lean*high; mid=vec2(start+R*1.2*(1.-cos(turn)),stem+R*sin(turn)); way=normalize(vec2(1.2*sin(turn),cos(turn))+1e-5); }
  /// Рваний край гребеня: пальці води різної довжини.
  float finger=pow(.5+.5*sin(w*5.3+sin(w*2.1+time)*1.6+seed*9.),2.)*.6+.4*(.5+.5*sin(w*12.7+seed*30.+time*1.7)); float tip=smoothstep(.82,1.,s); mid-=way*tip*finger*high*(rolls?.05:.07); mid.y-=tip*finger*high*.05*ripe;
  float thick=high*mix(rolls?.115:.075,.035,smoothstep(0.,.9,s))+high*.13*exp(-s*8.); thick*=sqrt(max(1.-pow(max(s-.95,0.)/.05,2.),0.))*(1.+.12*sway(w*1.1+s*2.,time*.8)+.08*sway(w*2.3-s*5.,time*2.));
  if(rolls&&face<0.) thick+=high*(.95*mix(.3,1.,smoothstep(1.,.35,abs(a)))+.3*sway(w*.75,time*.5)+.14*sway(w*2.6+2.,time*.9))*pow(max(1.-mid.y/max(high,1e-3),0.),2.1); thick*=mix(.2,1.,open);
  vec2 side=vec2(way.y,-way.x); mid+=side*face*thick; mid.x+=face*high*.12*exp(-max(mid.y,0.)/max(high*.07,1e-3))*(.5+.5*sway(w*2.3+face,time*.7));
  far=(1.-s)*sum;
  /// Кінець: вода спершу падає, тоді розходиться по землі калюжею з нерівним краєм.
  float drop=min(down*1.8,1.), spread=1.-pow(1.-smoothstep(.12,.9,down),2.), reach=tall*(rolls?(face>0.?1.5:.8):.75)*(1.+.3*sway(w*.8,seed*5.))*sqrt(max(1.-pow(abs(a),6.)*free,0.));
  mid=vec2(mix(mid.x,mid.x*.4+face*reach*(1.-s),spread),mix(mid.y,.035*tall*(1.-pow(1.-s,3.)),drop*drop)); base+=X*sign(a)*free*smoothstep(.6,1.,abs(a))*spread*tall*.25;
  if(rolls) mid.x-=(1.-open)*tall*.35; float goes=rolls?travel*(1.-pow(1.-min(life*1.08,1.),1.6)):0.; vec3 at=base+F*(mid.x+goes-travel*.5); at.y=iPlace.y+max(mid.y,-.02)-.02*step(s,.001); return at; }
void main(){
  age=uNow-iPlace.w; life=age/iLook.x; if(age<0.||life>=1.||iSize.z<=0.){ gl_Position=vec4(2.,2.,2.,1.); return; } down=clamp((age-iLook.x+FALLS)/FALLS,0.,1.);
  float a=uv.x*2.-1., q=uv.y; vec3 da=shape(a+.004,q)-shape(a-.004,q), dq=shape(a,min(q+.004,1.))-shape(a,max(q-.004,0.)); vWorld=shape(a,q); vec3 n=cross(dq,da); vOut=length(n)>1e-10?normalize(n):vec3(0.,1.,0.);
  float s=1.-abs(q*2.-1.); vRun=vec4(iSize.w>0.?a*iSize.y:dot(vWorld,vec3(cos(iSize.x),0.,-sin(iSize.x))),far,s,vWorld.y-iPlace.y); vMatter=vec4(iMatter.xy,down,iSize.z); vEnd=vec3(ends,smoothstep(.62,1.,down),step(.001,iLook.z)); vBody=iBody.rgb; gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.); }`;

const FRAGMENT = /* glsl */ `precision highp sampler3D; ${COMMON_PARS} uniform vec4 uSceneLens; uniform sampler3D uNoise; ${COLOR_PARS} uniform float uDaylight,uNow,uFlow; ${GLOW_PARS} varying vec3 vWorld,vOut,vBody; varying vec4 vRun,vMatter; varying vec3 vEnd;
void main(){
  float along=vRun.x, far=vRun.y, s=vRun.z, high=vRun.w, tall=vMatter.w, time=uNow*uFlow, down=vMatter.z, sinks=vEnd.y, big=vEnd.z, flat1=smoothstep(.2,.6,down); if(high<.004&&flat1<.5) discard;
  /// Вода тече згори вниз і прискорюється, тож смуги розтягнуті вздовж падіння. На великому валі вони короткі й криві, інакше складаються в жилки листка.
  vec2 warp=(texture(uNoise,vec3(along*.13,far*.16-time*.09,.3+time*.03)).rg-.5)*mix(.5,2.4,big); float run=mix(1.5*sqrt(far+.08)-time*1.15,far*1.5-time*1.9+warp.y*2.,big), fine=mix(1.,.36,big);
  float broad=texture(uNoise,vec3(along*.55*fine+warp.x,run*.16,.1)).r, strand=texture(uNoise,vec3(along*1.5*fine+warp.x,run*.22,.6)).r, thread=texture(uNoise,vec3(along*3.4*fine+warp.x,run*.3,.85)).g, lace=texture(uNoise,vWorld*1.9+vec3(0.,-time*.5,0.)).g, bubble=texture(uNoise,vWorld*4.6+vec3(0.,-time*.3,0.)).r;
  /// Край гребеня, вільні боки й підошва рвуться на бризки й грудки піни, а не закінчуються рівною облямівкою.
  float lump=texture(uNoise,vec3(vWorld.xz*.85,high*.6+time*.12)).r, shred=lace*.5+bubble*.28+lump*.3, foot1=.78*smoothstep(tall*.12*(.1+1.8*lump),0.,high)*(1.-flat1), rim=.7*smoothstep(.22,0.,s)*flat1; if(shred<max(max(.62*smoothstep(.9,1.,s)*(1.-flat1),mix(.6,.8,big)*smoothstep(.75,.0,vEnd.x)*(1.-flat1)),max(foot1,rim))) discard;
  vec3 eye=normalize(cameraPosition-vWorld), n=normalize(vOut), X=normalize(cross(vec3(0.,1.,0.),n)+1e-4); if(dot(n,eye)<0.) n=-n; vec3 swell=vWorld*.55+vec3(0.,-time*.35,0.), chop=vWorld*1.5+vec3(time*.12,-time*.6,0.); vec2 heave=texture(uNoise,swell).rg-.47, ruffle=texture(uNoise,chop).rg-.47;
  /// Розлита вода лежить рівно й лише брижиться; спину великого валу ламають брижі.
  n=normalize(mix(n,vec3(0.,1.,0.),flat1*.7)+X*((strand-.5)*.9+(thread-.5)*.6)*mix(1.,.2,max(big,flat1))+vec3(0.,(broad-.5)*.35,0.)+big*(X*(heave.x*1.5+ruffle.x*1.1)+vec3(0.,heave.y*1.3+ruffle.y*.9,0.))*(1.-flat1)+flat1*vec3(ruffle.x,0.,ruffle.y)*.5);
  float facing=clamp(dot(n,eye),0.,1.), skim=.03+.97*pow(1.-facing,4.); vec4 lit=readLight(vWorld+n*.1); vec3 air=uAmbient*.9*mix(.3,1.,lit.a)+uFogNear*.8*lit.a+lit.rgb*1.2; float sun=max(dot(n,uSunWay),0.);
  /// Біля гребеня вода тонка: світло проходить крізь неї, а не відбивається від товщі.
  float thin=smoothstep(mix(.45,.74,big),.96,s)*(1.-flat1), deep=(1.-exp(-mix(2.6,.7,thin)*(1.-.2*big)*(.6+.8*broad)))*(1.-.45*vMatter.x)*(1.-.45*flat1); vec3 pigment=vBody*(.55+.75*broad)*mix(1.,.34+.3*s+.9*thin+heave.x*.5,big); vec3 inner=pigment*(air*(.6+.35*max(n.y,0.))+uFogSun*lit.a*(sun*mix(.6,.35,big)+.5*thin)); vec3 under=inner*.6; float cover=1.-sinks;
#ifdef SHOWN
  vec3 seen=mat3(viewMatrix)*n; under=texture(uSceneColor,(gl_FragCoord.xy-seen.xy*mix(30.,10.,flat1))*uSceneLens.zw).rgb*mix(vec3(1.),vBody/max(max(vBody.r,max(vBody.g,vBody.b)),.01),.55*(1.-.4*flat1));
#else
  cover*=mix(1.,.72,vMatter.x);
#endif
  vec3 tone=mix(under,inner,deep); vec3 bounce=reflect(-eye,n), mirror=uFogNear*(.5+.7*max(bounce.y,0.))*lit.a+lit.rgb*.6+uAmbient*.5; tone=mix(tone,mirror,min(skim,.7)*mix(.55,.3,big)); tone+=uFogSun*lit.a*pow(max(dot(bounce,uSunWay),0.),60.)*mix(2.2,.35,max(big,flat1));
  float streak=smoothstep(.52,.74,strand*.55+thread*.45+.06*s)*(.3+.35*broad)*mix(1.,.4*smoothstep(.5,.66,lump),big), crest=smoothstep(mix(.97,.72,smoothstep(.3,.65,lump)),1.,s+(lace-.5)*.4)*smoothstep(.34,.6,lace*.55+strand*.35+thread*.2+.18*smoothstep(.86,1.,s)), foot=smoothstep(.55*smoothstep(.34,.66,lump*.7+broad*.3)+.06,0.,high+(lace-.5)*.3)*smoothstep(.4,.62,lace*.45+bubble*.25+strand*.3+.06), brim=smoothstep(.95,.25,vEnd.x)*smoothstep(.4,.56,lace*.4+lump*.6)*mix(.18,1.,big);
  /// Збита піна клаптями тягнеться за гребенем і рідшає донизу спини.
  streak+=big*smoothstep(.5,.74,texture(uNoise,vWorld*.8+vec3(heave.y,-time*.22,heave.x)*.5).r*.55+lace*.3+bubble*.15+.16*s-.06)*.5*smoothstep(.3,.8,s);
  /// Піна на розлитій воді — мереживо з отворами різного розміру, великими клаптями, а не розсип однакових плям.
  float tear=0.; if(down>0.){ vec3 lies=vWorld.xzy*.3+vec3(warp*.35,time*.03); lies.xy+=(texture(uNoise,lies*.6).rg-.5)*.55; float web=1.-texture(uNoise,lies).r, veil=1.-texture(uNoise,lies*2.3+.4).r, patch1=texture(uNoise,vWorld.xzy*.07+.3).r; tear=web*.55+veil*.27+patch1*.45; }
  float splash=smoothstep(0.,.3,down)*(1.-smoothstep(.45,.95,down)); float froth=clamp((streak+crest+foot+brim)*(.35+.9*vMatter.y)*(1.-flat1)+smoothstep(.74-.09*splash,.88-.07*splash,tear+(bubble-.45)*.12)*smoothstep(0.,.25,down),0.,1.); vec3 white=mix(vec3(.80,.86,.84),vec3(.95,.97,.95),bubble)*(air*(.62+.35*max(n.y,0.)+.3*(bubble-.4))+uFogSun*lit.a*(.25+.6*sun)); tone=mix(tone,white,froth*.92);
  gl_FragColor=vec4(applyFog(liftShade(tone),vWorld,cameraPosition,lit.a),1.)*cover; }`;
