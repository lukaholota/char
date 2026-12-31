import { CustomBlending, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, type Color, type Data3DTexture, type Vector3 } from "three";
import { COMMON_PARS, type SharedUniforms } from "../world-material";
import type { EffectClock } from "./effect-clock";
import { InstancedLayer } from "./instanced-layer";
import { COLOR_PARS, GLOW_PARS, type SceneDepth } from "./scene-depth";

const CAPACITY = 14;
/// yaw — куди загинається гребінь; bend — дуга хвилі в радіанах, 0 — пряма. travel — скільки метрів котиться, 0 — стоїть на місці. ends — який край вільний і тому спадає донизу.
export type Breaker = { at: Vector3; yaw: number; half: number; bend: number; tall: number; bornAt: number; lasts: number; opens: number; travel: number; seed: number; clear: number; foam: number; ends: readonly [left: boolean, right: boolean]; colors: { core: Color; body: Color } };

/// Стіна води з товщиною: підошва, увігнуте тіло й гребінь, що загинається сам на себе або валиться вперед.
export class EffectBreakers extends InstancedLayer<"iPlace" | "iSize" | "iLook" | "iMatter" | "iCore" | "iBody"> {
  constructor(clock: EffectClock, shared: SharedUniforms, depth: SceneDepth, noise: Data3DTexture, isCalm: boolean) {
    super(CAPACITY, ["iPlace", "iSize", "iLook", "iMatter", "iCore", "iBody"], [{
      shape: new PlaneGeometry(1, 1, 72, 56), order: 6, side: 2, depthWrite: true, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, uniforms: { ...shared, ...depth.uniforms, uNoise: { value: noise }, uNow: clock.now, uFlow: { value: isCalm ? 0 : 1 } },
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

/// Скільки секунд хвиля осідає й розтікається.
export const BREAKER_FALLS = 0.9;

const VERTEX = /* glsl */ `uniform float uNow,uFlow; attribute vec4 iPlace,iSize,iLook,iMatter,iCore,iBody; varying vec3 vWorld,vOut,vBody; varying vec4 vRun,vMatter; varying vec3 vEnd;
const float FALLS=${BREAKER_FALLS.toFixed(1)};
float age,life,down,far,ends,big;
float sway(float w,float speed){ return sin(w*1.3+speed)*.5+sin(w*2.9-speed*1.7+1.3)*.3+sin(w*6.1+speed*.8+4.)*.2; }
/// a — вздовж хвилі від -1 до 1, q — по перерізу: спиною вгору, через гребінь і лицем донизу.
vec3 shape(float a,float q){
  float half1=iSize.y, tall=iSize.z, bend=iSize.w, travel=iLook.z, seed=iLook.w; bool rolls=travel>0.; vec3 F=vec3(sin(iSize.x),0.,cos(iSize.x)), X=vec3(F.z,0.,-F.x); vec3 base=iPlace.xyz+X*a*half1;
  if(bend>0.){ float round1=2.*half1/bend, turn=a*bend*.5; F=X*sin(turn)+F*cos(turn); base=iPlace.xyz+F*round1; }
  float w=(bend>0.?a*half1:dot(base,X))+seed*17., time=uNow*uFlow; float edge=min(iMatter.z>.5?(a+1.)*half1:99.,iMatter.w>.5?(1.-a)*half1:99.), open; big=rolls?smoothstep(1.4,2.8,tall):0.; open=pow(smoothstep(tall*mix(.08,0.,big),mix(tall*1.05,half1*.85,big),edge+sway(w*2.,0.)*.16*tall*(1.-big)),mix(.75,.9,big)); ends=open;
  /// Великий вал сходить до землі на всю довжину й відстає краями, решта обривається бризками. Середина встає першою, краї наздоганяють; вода перелітає свою висоту й осідає.
  float up=clamp((age-abs(a)*iLook.y*.35)/(iLook.y*.75),0.,1.); up=1.-pow(1.-up,2.5)+.12*sin(up*3.1416)*uFlow;
  /// Вал розпливається вперед, а стояча хвиля осідає в калюжу майже рівно.
  float gone=rolls?down*down:pow(clamp(down*1.15-.15*(.5+.5*sway(w*.5,seed*5.)),0.,1.),1.5);
  float whole=tall*open*up, high=whole*(1.-(rolls?.94:.25)*gone)*(.9+.1*sway(w*.9,time*1.4)), ripe=rolls?smoothstep(.12,.8,life):smoothstep(0.,1.,clamp((age-iLook.y*.7)/max(iLook.x-FALLS-iLook.y,.2),0.,1.));
  float s=1.-abs(q*2.-1.), face=q>.5?1.:-1., R=high*mix(.2,.29,ripe), stem=max(high-R,0.), curl=mix(.7,rolls?3.5:3.95,ripe)*(.84+.16*sway(w*1.7,time*.9))*mix(.35,1.,open), arc=R*curl, sum=stem+arc+1e-4, along=s*sum;
  vec2 mid,way; if(along<stem){ float k=along/max(stem,1e-4); mid=vec2(-.16*high*sin(3.1416*k*.9)+(rolls?.3:.12)*high*k*k,along); way=normalize(vec2(-.16*2.83*cos(2.83*k)*high+(rolls?.6:.24)*high*k,stem+1e-3)); }
  else { float turn=(along-stem)/max(R,1e-4), start=-.16*high*sin(2.827)+(rolls?.3:.12)*high; mid=vec2(start+R*1.2*(1.-cos(turn)),stem+R*sin(turn)); way=normalize(vec2(1.2*sin(turn),cos(turn))+1e-5); }
  /// Рваний край гребеня: пальці води різної довжини.
  float finger=pow(.5+.5*sin(w*5.3+sin(w*2.1+time)*1.6+seed*9.),2.)*.6+.4*(.5+.5*sin(w*12.7+seed*30.)); float tip=smoothstep(.82,1.,s); mid-=way*tip*finger*high*mix(.13,.05,big); mid.y-=tip*finger*high*.05*ripe;
  float thick=high*mix(.115,.035,smoothstep(0.,.9,s))+high*.13*exp(-s*8.)+gone*tall*.12*(1.-s); thick*=sqrt(max(1.-pow(max(s-.95,0.)/.05,2.),0.));
  thick*=1.+.22*sin(w*2.3+s*3.+time*.8)+.12*sin(w*5.7-s*11.+time*5.); if(rolls&&face<0.) thick+=high*1.15*pow(max(1.-mid.y/max(high,1e-3),0.),1.7);
  vec2 side=vec2(way.y,-way.x); mid+=side*face*thick; mid.x+=gone*(rolls?.9:.18)*tall*(1.-s*.3)*(face>0.?1.:-.6); mid.x+=face*high*.2*exp(-max(mid.y,0.)/max(high*.07,1e-3))*(.5+.5*sin(w*7.3+sin(w*3.1+time*.7)*2.+face))*(.6+.4*sin(w*17.+time*2.));
  far=(1.-s)*sum; mid.x-=(1.-open)*tall*.5*big; float goes=rolls?travel*(1.-pow(1.-min(life*1.08,1.),1.6)):0.; vec3 at=base+F*(mid.x+goes-travel*.5); at.y=iPlace.y+max(mid.y,-.02)-.02*step(s,.001)-(rolls?0.:gone*whole*1.06); return at; }
void main(){
  age=uNow-iPlace.w; life=age/iLook.x; if(age<0.||life>=1.||iSize.z<=0.){ gl_Position=vec4(2.,2.,2.,1.); return; } down=clamp((age-iLook.x+FALLS)/FALLS,0.,1.);
  float a=uv.x*2.-1., q=uv.y; vec3 da=shape(a+.004,q)-shape(a-.004,q), dq=shape(a,min(q+.004,1.))-shape(a,max(q-.004,0.)); vWorld=shape(a,q); vec3 n=cross(dq,da); vOut=length(n)>1e-10?normalize(n):vec3(0.,1.,0.);
  float s=1.-abs(q*2.-1.); vRun=vec4(iSize.w>0.?a*iSize.y:dot(vWorld,vec3(cos(iSize.x),0.,-sin(iSize.x))),far,s,vWorld.y-iPlace.y); vMatter=vec4(iMatter.xy,iLook.z>0.?down:down*.5,iSize.z); vEnd=vec3(ends,iLook.z>0.?0.:smoothstep(.25,.95,down),big); vBody=iBody.rgb; gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.); }`;

const FRAGMENT = /* glsl */ `precision highp sampler3D; ${COMMON_PARS} uniform vec4 uSceneLens; uniform sampler3D uNoise; ${COLOR_PARS} uniform float uDaylight,uNow,uFlow; ${GLOW_PARS} varying vec3 vWorld,vOut,vBody; varying vec4 vRun,vMatter; varying vec3 vEnd;
void main(){
  if(vRun.w<.004) discard; float along=vRun.x, far=vRun.y, s=vRun.z, high=vRun.w, tall=vMatter.w, time=uNow*uFlow, gone=vMatter.z, big=vEnd.z;
  /// Вода тече згори вниз і прискорюється, тож смуги розтягнуті вздовж падіння.
  float run=1.5*sqrt(far+.08)-time*1.15, wander=(texture(uNoise,vec3(along*.22,run*.12,.3)).r-.5)*.5;
  float broad=texture(uNoise,vec3(along*.55+wander,run*.16,.1)).r, strand=texture(uNoise,vec3(along*1.5+wander,run*.22,.6)).r, thread=texture(uNoise,vec3(along*3.4+wander,run*.3,.85)).g, lace=texture(uNoise,vWorld*1.9+vec3(0.,-time*.5,0.)).g, bubble=texture(uNoise,vWorld*4.6+vec3(0.,-time*.3,0.)).r;
  /// Край гребеня, вільні боки й підошва рвуться на бризки й грудки піни, а не закінчуються рівною облямівкою.
  float lump=texture(uNoise,vec3(vWorld.xz*.85,high*.6+time*.12)).r, shred=lace*.5+bubble*.28+lump*.3; float sinks=vEnd.y; float torn=max(max(.62*smoothstep(.9,1.,s),sinks*(.34+.24*s)),max(.66*smoothstep(mix(.55,.16,big),.02,vEnd.x),.78*smoothstep(tall*(.12+.12*sinks)*(.1+1.8*lump),0.,high))); if(shred<torn) discard;
  vec3 eye=normalize(cameraPosition-vWorld), n=normalize(vOut), X=normalize(cross(vec3(0.,1.,0.),n)+1e-4); if(dot(n,eye)<0.) n=-n; vec3 swell=vWorld*.55+vec3(0.,-time*.35,0.), chop=vWorld*1.5+vec3(time*.12,-time*.6,0.); vec2 heave=texture(uNoise,swell).rg-.47, ruffle=texture(uNoise,chop).rg-.47;
  /// Гладкі жолобки вздовж падіння роблять великий вал мушлею, тож його спину ламають брижі.
  n=normalize(n+X*((strand-.5)*.9+(thread-.5)*.6)*mix(1.,.15,big)+vec3(0.,(broad-.5)*.35,0.)+big*(X*(heave.x*1.5+ruffle.x*1.1)+vec3(0.,heave.y*1.3+ruffle.y*.9,0.)));
  float facing=clamp(dot(n,eye),0.,1.), skim=.03+.97*pow(1.-facing,4.); vec4 lit=readLight(vWorld+n*.1); vec3 air=uAmbient*.9*mix(.3,1.,lit.a)+uFogNear*.8*lit.a+lit.rgb*1.2; float sun=max(dot(n,uSunWay),0.);
  /// Біля гребеня вода тонка: світло проходить крізь неї, а не відбивається від товщі.
  float thin=smoothstep(.45,.95,s), deep=(1.-exp(-mix(2.6,.7,thin)*(1.+1.3*big)*(.6+.8*broad)))*(1.-.45*vMatter.x); vec3 pigment=vBody*(.55+.75*broad)*mix(1.,.3+.75*smoothstep(.25,1.,s)+heave.x*.8,big); vec3 inner=pigment*(air*(.6+.35*max(n.y,0.))+uFogSun*lit.a*(sun*.6+.5*thin)); vec3 under=inner*.6; float cover=1.;
#ifdef SHOWN
  vec3 seen=mat3(viewMatrix)*n; under=texture(uSceneColor,(gl_FragCoord.xy-seen.xy*30.)*uSceneLens.zw).rgb*mix(vec3(1.),vBody/max(max(vBody.r,max(vBody.g,vBody.b)),.01),.55);
#else
  cover=mix(1.,.72,vMatter.x);
#endif
  vec3 tone=mix(under,inner,deep); vec3 bounce=reflect(-eye,n), mirror=uFogNear*(.5+.7*max(bounce.y,0.))*lit.a+lit.rgb*.6+uAmbient*.5; tone=mix(tone,mirror,min(skim,.7)*mix(.55,.3,big)); tone+=uFogSun*lit.a*pow(max(dot(bounce,uSunWay),0.),60.)*mix(2.2,.35,big);
  float streak=smoothstep(.52,.74,strand*.55+thread*.45+.06*s)*(.3+.35*broad)*mix(1.,.2,big), crest=smoothstep(mix(.62,.8,big),1.,s+(lace-.5)*.45)*smoothstep(.34,.6,lace*.55+strand*.35+thread*.2+.18*smoothstep(.86,1.,s)), foot=smoothstep(.55*smoothstep(.34,.66,lump*.7+broad*.3)+.06,0.,high+(lace-.5)*.3)*smoothstep(.4,.62,lace*.45+bubble*.25+strand*.3+.06);
  /// Мармурові прожилки піни, що тягнуться спиною валу за гребенем.
  float vein=1.-abs(texture(uNoise,vWorld*vec3(.8,.5,.8)+vec3(heave.y,-time*.22,heave.x)*.8).r-.47)*11.; streak+=big*smoothstep(.15,.95,vein+(bubble-.5)*.7)*smoothstep(.28,.62,lump+s*.25)*.75;
  float tear=broad*.5+strand*.2+lace*.22+bubble*.08; float froth=clamp((streak+crest+foot)*(.35+.9*vMatter.y)+gone*1.2*smoothstep(.66-.4*gone,.78-.3*gone,tear),0.,1.); vec3 white=mix(vec3(.80,.86,.84),vec3(.95,.97,.95),bubble)*(air*(.62+.35*max(n.y,0.)+.3*(bubble-.4))+uFogSun*lit.a*(.25+.6*sun)); tone=mix(tone,white,froth*.92);
  if(gone>.55&&tear<(gone-.55)*1.7) discard; gl_FragColor=vec4(applyFog(liftShade(tone),vWorld,cameraPosition,lit.a),1.)*cover; }`;
