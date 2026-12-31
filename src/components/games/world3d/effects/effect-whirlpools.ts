import { CustomBlending, DoubleSide, OneFactor, OneMinusSrcAlphaFactor, RingGeometry, type Color, type Data3DTexture, type Vector3 } from "three";
import { COMMON_PARS, type SharedUniforms } from "../world-material";
import type { EffectClock } from "./effect-clock";
import { InstancedLayer } from "./instanced-layer";
import { COLOR_PARS, DEPTH_PARS, GLOW_PARS, type SceneDepth } from "./scene-depth";

const CAPACITY = 3;
/// at — середина на підлозі, deep — глибина води в метрах.
export type Whirlpool = { at: Vector3; bornAt: number; radius: number; deep: number; lasts: number; opens: number; seed: number; clear: number; foam: number; isCalm: boolean; colors: { core: Color; body: Color; edge: Color; dark: Color } };

/// Вир: тонкий шар води над підлогою, а лійка намальована вглиб від нього, тож це провал, а не горб. Візерунок — логарифмічна спіраль, тож простий оберт уже тягне піну всередину.
/// shortcut: вода лежить рівно від підлоги під серединою, на сходах край висітиме; брати висоту під кожною точкою, коли вир ставитимуть на схилі.
export class EffectWhirlpools extends InstancedLayer<"iFrom" | "iLook" | "iMatter" | "iCore" | "iBody" | "iDark"> {
  constructor(clock: EffectClock, shared: SharedUniforms, depth: SceneDepth, noise: Data3DTexture) {
    super(CAPACITY, ["iFrom", "iLook", "iMatter", "iCore", "iBody", "iDark"], [{
      shape: new RingGeometry(0.004, 1, 128, 56), order: 8, side: DoubleSide, depthWrite: true, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, uniforms: { ...shared, ...depth.uniforms, uNoise: { value: noise }, uNow: clock.now },
      vertexShader: VERTEX, fragmentShader: `${depth.hasColor ? "#define SHOWN\n" : ""}${FRAGMENT}`,
    }]);
  }

  spin({ at, bornAt, radius, deep, lasts, opens, seed, clear, foam, isCalm, colors: { core, body, edge, dark } }: Whirlpool) {
    this.add({
      iFrom: [at.x, at.y, at.z, bornAt], iLook: [radius, lasts, opens, seed], iMatter: [clear, foam, deep, isCalm ? 0 : 1],
      iCore: [core.r, core.g, core.b, edge.r], iBody: [body.r, body.g, body.b, edge.g], iDark: [dark.r, dark.g, dark.b, edge.b],
    });
  }
}

const VERTEX = /* glsl */ `uniform float uNow; attribute vec4 iFrom,iLook,iMatter,iCore,iBody,iDark; varying vec3 vWorld,vOut,vCore,vBody,vEdge,vDark; varying vec4 vPlace,vMatter,vTime;
float age, open, still;
float findHeight(vec2 d){
  float r=length(d), a=atan(d.y,d.x), s=iLook.w*30., spin=age*2.6; float shore=1.-smoothstep(.82,1.,r+.05*sin(a*5.+s-spin*.4)+.03*sin(a*11.-s));
  float swell=sin(a*2.+log(r+.03)*4.6+spin+s)*.1+sin(a*5.+log(r+.03)*7.+spin*1.7)*.055*smoothstep(.1,.4,r)+sin(a*9.-spin*1.2+r*22.)*.025;
  return iMatter.z*.24*mix(.3,1.,open)*(1.-still)*shore*(1.+swell*open*2.); }
void main(){
  age=uNow-iFrom.w; if(age<0.||age>=iLook.y||iLook.x<=0.){ gl_Position=vec4(2.,2.,2.,1.); return; } still=smoothstep(.8,1.,age/iLook.y); vTime=vec4(age,age/iLook.y,iLook.w,1.-still); if(iMatter.w<.5) age=iLook.z; open=smoothstep(0.,1.,age/iLook.z); vTime.x=age;
  float size=iLook.x*mix(.35,1.,sqrt(open)); vec2 d=position.xy; float e=.012; float here=findHeight(d); 
  vec3 sideX=vec3(e*size,(findHeight(d+vec2(e,0.))-here)*2.2,0.), sideZ=vec3(0.,(findHeight(d+vec2(0.,e))-here)*2.2,e*size);
  vOut=normalize(cross(sideZ,sideX)); vWorld=iFrom.xyz+vec3(d.x*size,here+.012,d.y*size); vPlace=vec4(d,size,here); vMatter=iMatter; vCore=iCore.rgb; vBody=iBody.rgb; vDark=iDark.rgb; vEdge=vec3(iCore.w,iBody.w,iDark.w); gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.); }`;

const FRAGMENT = /* glsl */ `precision highp sampler3D; ${COMMON_PARS}${DEPTH_PARS} uniform sampler3D uNoise; ${COLOR_PARS} uniform float uDaylight; ${GLOW_PARS} varying vec3 vWorld,vOut,vCore,vBody,vEdge,vDark; varying vec4 vPlace,vMatter,vTime;
vec2 readNoise(vec3 p){ return texture(uNoise,p).rg; }
/// Місце на спіралі: уздовж рукава шум майже не міняється, упоперек — часто.
vec3 wind(vec2 d, float twist, float turn){ float r=length(d)+.09, a=atan(d.y,d.x)+twist*log(r)+turn; return vec3(cos(a),sin(a),log(r)); }
/// Лійка під рівнем води: промінь іде крізь поверхню, доки не торкнеться її стінки.
float findWell(vec2 d, float span){ float r=length(d)/.3; return -vMatter.z*2.4*span*exp(-r*sqrt(r))*(1.+.12*sin(atan(d.y,d.x)*2.+log(length(d)+.05)*4.-vTime.x*2.6)); }
void main(){
  float age=vTime.x, span=smoothstep(0.,1.,vTime.x/1.2)*vTime.w; vec3 eye=normalize(cameraPosition-vWorld), ray=-eye; vec2 spot=vPlace.xy; float drop=0.;
  for(int i=0;i<18;i++){ float gap=drop-findWell(spot,span); if(gap<.01) break; spot+=ray.xz*gap*.7/vPlace.z; drop+=ray.y*gap*.7; }
  float r=length(spot); const float E=.01; vec2 fall=vec2(findWell(spot+vec2(E,0.),span),findWell(spot+vec2(0.,E),span))-findWell(spot,span); vec3 n=normalize(normalize(vOut)-vec3(fall.x,0.,fall.y)/(E*vPlace.z)); vec4 lit=readLight(vWorld+vec3(0.,.4,0.)); vec3 air=uFogNear*1.1*mix(.35,1.,lit.a)+uAmbient*.5+lit.rgb*1.2, key=normalize(uSunWay+vec3(0.,.5,0.));
  vec3 q=wind(spot,2.3,age*1.5), fast=wind(spot,2.9,age*2.5); vec2 broad=readNoise(vec3(q.xy*.55,q.z*.2+vTime.z)), streak=readNoise(vec3(fast.xy*1.35,fast.z*.34+vTime.z*2.)), lace=readNoise(vec3(spot*vPlace.z*.8+q.xy*.3,age*.09)), fine=readNoise(vec3(q.xy*2.6,q.z*.9));
  vec2 out2=spot/max(r,.01), along=vec2(-out2.y,out2.x); float slope=streak.x-.478, chop=fine.y-.45; n=normalize(n+vec3(out2.x,0.,out2.y)*(slope*.75+chop*.3)+vec3(along.x,0.,along.y)*((broad.y-.45)*.35+(lace.y-.45)*.3));
  float facing=clamp(dot(n,eye),0.,1.), rim=1.-facing; float behind=max(findSceneWay(ray)-distance(vWorld,cameraPosition),0.); float deep=min(behind,vPlace.w/max(eye.y,.2)); float throat=smoothstep(.1,1.6,-drop/max(vMatter.z,.05)); float thick=max(1.-exp(-deep*3.4*(1.-vMatter.x*.8)),smoothstep(0.,.2,-drop));
  vec3 tint=vBody/max(max(vBody.r,max(vBody.g,vBody.b)),.01); vec3 water=mix(mix(vEdge,vBody,.2+.5*smoothstep(.3,.7,broad.x)),vDark*.5,throat*.92); vec3 body=water*(air*(.62+.35*max(dot(n,key),0.))+uFogSun*.3*lit.a*max(dot(n,key),0.)); float back=pow(clamp(dot(ray,key)*.5+.5,0.,1.),3.)*smoothstep(.02,.12,vPlace.w); body+=vBody*back*air*.35;
  float cover=smoothstep(0.,.05,vPlace.w); vec3 tone;
#ifdef SHOWN
  vec3 seen=mat3(viewMatrix)*n; vec2 pixel=gl_FragCoord.xy-seen.xy*26.*min(1.,deep*2.); if(readSceneFar(pixel)<readSceneFar(gl_FragCoord.xy)-1.2) pixel=gl_FragCoord.xy; vec3 under=texture(uSceneColor,pixel*uSceneLens.zw).rgb; tone=mix(under*mix(vec3(1.),tint,min(deep*1.5,.85))*mix(1.,.6,thick),body,thick*.82);
#else
  cover*=mix(.5,.96,thick); tone=body;
#endif
  vec3 bounce=reflect(-eye,n); vec3 mirror=mix(uFogNear*.6,uFogNear*1.5+uFogSun*.3,smoothstep(-.1,.8,bounce.y))*lit.a+lit.rgb*.9+uAmbient*.5; tone=mix(tone,mirror,min(.03+.75*pow(rim,5.),.35)); tone+=((uFogSun*lit.a+air*.5)*pow(max(dot(bounce,key),0.),150.)*1.6+air*pow(max(dot(bounce,normalize(vec3(-.35,.85,.4))),0.),70.)*.55)*(1.-smoothstep(.0,.25,-drop));
  /// Піна: довгі пасма вздовж спіралі, мереживо на гребені й біла облямівка біля берега.
  float crest=smoothstep(.62,.3,abs(r-.42)*3.4); vec2 clumps=readNoise(vec3(spot*vPlace.z*.34,age*.05+vTime.z)), holes=readNoise(vec3(spot*vPlace.z*1.9+q.xy*.4,age*.12)); float bare=mix(.17,-.05,smoothstep(.36,.62,clumps.x)); vec2 torn=readNoise(vec3(fast.xy*1.1+(lace-.46)*.55,fast.z*.3+vTime.z*2.+(holes.y-.46)*.3)); float strand=smoothstep(.44+bare,.74+bare,torn.x*.5+holes.y*.25+lace.x*.25)*smoothstep(.34,.66,holes.x+(fine.y-.45)*.4); float shore=smoothstep(.05,.005,vPlace.w/vMatter.z)*smoothstep(.55,.8,r)*smoothstep(.36,.54,lace.y);
  float froth=clamp(vMatter.y*(strand*mix(.45,1.15,crest)+shore*1.1)*(1.-.75*throat),0.,.92); tone=mix(tone,vCore*(air*(.55+.5*max(dot(n,key),0.))+uFogSun*.3*lit.a*max(dot(n,key),0.)),froth); cover=max(cover,froth*smoothstep(0.,.02,vPlace.w));
  float shown=smoothstep(0.,.03,vTime.y)*(1.-smoothstep(.9,1.,vTime.y)); if(cover*shown<.01) discard; gl_FragColor=vec4(liftShade(tone),1.)*cover*shown; }`;
