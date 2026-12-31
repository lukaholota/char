import { CustomBlending, OneFactor, OneMinusSrcAlphaFactor, SphereGeometry, type Color, type Data3DTexture, type Vector3 } from "three";
import { COMMON_PARS, type SharedUniforms } from "../world-material";
import type { EffectClock } from "./effect-clock";
import { InstancedLayer } from "./instanced-layer";
import { COLOR_PARS, DEPTH_PARS, GLOW_PARS, type SceneDepth } from "./scene-depth";

const CAPACITY = 6;
/// at — середина кулі. isRagged — важка нерівна маса з патьоками знизу, що зривається вниз, а не осідає кулею.
export type Globe = { at: Vector3; bornAt: number; radius: number; lasts: number; opens: number; seed: number; clear: number; foam: number; glow: number; isCalm: boolean; isRagged: boolean; colors: { core: Color; body: Color; edge: Color; dark: Color } };

/// Велика куля води: промінь міряє, скільки води між поверхнею й тим, що всередині, тож постать у ній видно крізь тонший шар.
export class EffectGlobes extends InstancedLayer<"iFrom" | "iLook" | "iMatter" | "iCore" | "iBody" | "iDark"> {
  constructor(clock: EffectClock, shared: SharedUniforms, depth: SceneDepth, noise: Data3DTexture) {
    super(CAPACITY, ["iFrom", "iLook", "iMatter", "iCore", "iBody", "iDark"], [{
      shape: new SphereGeometry(1, 72, 48), order: 8, depthWrite: true, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, uniforms: { ...shared, ...depth.uniforms, uNoise: { value: noise }, uNow: clock.now },
      vertexShader: VERTEX, fragmentShader: `${depth.hasColor ? "#define SHOWN\n" : ""}${FRAGMENT}`,
    }]);
  }

  fill({ at, bornAt, radius, lasts, opens, seed, clear, foam, glow, isCalm, isRagged, colors: { core, body, edge, dark } }: Globe) {
    this.add({
      iFrom: [at.x, at.y, at.z, bornAt], iLook: [radius, lasts, opens, seed], iMatter: [clear, foam, glow, isCalm ? 0 : isRagged ? 2 : 1],
      iCore: [core.r, core.g, core.b, edge.r], iBody: [body.r, body.g, body.b, edge.g], iDark: [dark.r, dark.g, dark.b, edge.b],
    });
  }
}

const VERTEX = /* glsl */ `uniform float uNow; attribute vec4 iFrom,iLook,iMatter,iCore,iBody,iDark; varying vec3 vWorld,vOut,vCore,vBody,vEdge,vDark; varying vec4 vBall,vMatter; varying vec3 vTime;
float age, wave;
/// Куля гойдається великими повільними хвилями й трохи сплюснута власною вагою; у кінці осідає й розпливається.
vec3 shape(vec3 n){
  float s=iLook.w*20., ragged=step(1.5,iMatter.w); float swell=.045*sin(n.y*3.1+age*1.9+s)+.035*sin(n.x*3.7-age*2.3+n.z*1.6+s*1.7)+.022*sin(n.z*6.1+age*3.1-n.y*4.)+.012*sin(n.x*11.+n.y*7.-age*4.6);
  float open=clamp(age/iLook.z,0.,1.), grown=1.-pow(1.-open,3.); float wobble=exp(-age*1.6)*sin(age*9.)*.09; float fall=smoothstep(.93,1.,age/iLook.y);
  float heave=ragged*(.24*sin(n.x*4.6+age*4.2+n.y*3.+s)*sin(n.z*4.1-age*3.6+s)+.15*sin(n.y*7.+n.x*6.-age*6.+s)+.07*sin(n.z*13.-n.x*9.+age*9.));
  float r=iLook.x*grown*(1.+swell*wave+heave); vec3 round=n*r*vec3(1.+wobble*.6+fall*.35,(1.-wobble)*(1.-fall*.9),1.+wobble*.6+fall*.35)-vec3(0.,fall*iLook.x*.85,0.);
  float hang=pow(max(0.,sin(n.x*6.3+s)*sin(n.z*5.7-s+age*2.4)),2.)*max(0.,-n.y);
  vec3 heavy=n*r*vec3(1.25-fall*.6,.62+fall*.7,1.25-fall*.6)-vec3(0.,(hang*1.3+fall*2.4)*iLook.x*grown,0.);
  return mix(round,heavy,ragged); }
void main(){
  age=uNow-iFrom.w; wave=mix(.4,1.,min(iMatter.w,1.)); if(age<0.||age>=iLook.y||iLook.x<=0.){ gl_Position=vec4(2.,2.,2.,1.); return; } if(iMatter.w<.5) age=min(age,iLook.z);
  vec3 n=normalize(position), a=normalize(cross(n,abs(n.y)>.9?vec3(1.,0.,0.):vec3(0.,1.,0.))), b=cross(n,a); vec3 here=shape(n); vOut=normalize(cross(shape(normalize(n+a*.03))-here,shape(normalize(n+b*.03))-here)); vWorld=iFrom.xyz+here;
  vBall=vec4(iFrom.xyz,iLook.x); vMatter=iMatter; vTime=vec3(age,(uNow-iFrom.w)/iLook.y,iLook.w); vCore=iCore.rgb; vBody=iBody.rgb; vDark=iDark.rgb; vEdge=vec3(iCore.w,iBody.w,iDark.w); gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.); }`;

const FRAGMENT = /* glsl */ `precision highp sampler3D; ${COMMON_PARS}${DEPTH_PARS} uniform sampler3D uNoise; ${COLOR_PARS} uniform float uDaylight; ${GLOW_PARS} varying vec3 vWorld,vOut,vCore,vBody,vEdge,vDark; varying vec4 vBall,vMatter; varying vec3 vTime;
vec2 readNoise(vec3 p){ return texture(uNoise,p).rg; }
vec3 turnAround(vec3 o, float turn){ float c=cos(turn), s=sin(turn); return vec3(o.x*c-o.z*s,o.y,o.x*s+o.z*c); }
/// Сітка світлих жилок у товщі води.
float findCaustic(vec3 p){ vec2 a=readNoise(p), b=readNoise(p*1.7+.4); float web=1.-abs(a.x+b.y*.6-.76)*9.; return pow(clamp(web,0.,1.),2.); }
void main(){
  float age=vTime.x; vec3 eye=normalize(cameraPosition-vWorld), ray=-eye, n=normalize(vOut); vec4 lit=readLight(vBall.xyz+vec3(0.,vBall.w*.5,0.)); vec3 air=uFogNear*1.1*mix(.35,1.,lit.a)+uAmbient*.5+lit.rgb*1.2, key=normalize(uSunWay+vec3(0.,.5,0.));
  vec3 o=(vWorld-vBall.xyz)/vBall.w; vec3 spin=turnAround(o,age*.55); vec3 rough=vec3(readNoise(spin*.55+vTime.z).x,readNoise(spin.zxy*.55+age*.03).x,readNoise(spin.yzx*.55-age*.02).x)-.478; vec3 fine=vec3(readNoise(spin*1.7-age*.05).y,readNoise(spin.yzx*1.7+age*.05).y,readNoise(spin.zxy*1.7).y)-.45; vec3 smooth3=normalize(n+rough*.16); n=normalize(n+rough*.55+fine*.22);
  float facing=clamp(dot(n,eye),0.,1.), rim=1.-facing; float mid=dot(vBall.xyz-vWorld,ray); vec3 miss=vWorld+ray*mid-vBall.xyz; float chord=mid+sqrt(max(vBall.w*vBall.w-dot(miss,miss),0.)); float enter=distance(vWorld,cameraPosition);
  float behind=findSceneWay(ray)-enter; bool isHeld=behind<chord; float deep=clamp(min(chord,behind),0.,chord), share=deep/(2.*vBall.w);
  vec3 tint=vBody/max(max(vBody.r,max(vBody.g,vBody.b)),.01);
  /// Промені світла падають у кулю згори й мʼяко розсіюються: верх світлий, низ і край темні.
  vec3 inside=vWorld+ray*deep*.45-vBall.xyz; float high=clamp(inside.y/vBall.w*.5+.5,0.,1.), toKey=clamp(dot(normalize(inside+1e-4),key)*.5+.5,0.,1.); vec3 water=mix(mix(vDark,vEdge,.55),mix(vEdge,vBody,.75),smoothstep(.1,.95,high*.6+toKey*.4)); vec3 body=water*(air*(.55+.75*high)+uFogSun*.35*lit.a*toKey+.02);
  vec3 near=turnAround((vWorld+ray*deep*.22-vBall.xyz)/vBall.w,age*.8), far=turnAround((vWorld+ray*deep*.62-vBall.xyz)/vBall.w,age*.45); float web=findCaustic(near*vec3(.62,.8,.62)+vec3(0.,age*.05,vTime.z))*.7+findCaustic(far*vec3(.5,.7,.5)-vec3(0.,age*.04,vTime.z*2.))*.6; body+=mix(vBody,vCore,.4)*web*(isHeld?.12:.3)*(air*.55+.05)*(.35+.65*high)*smoothstep(.05,.5,share);
  float thick=1.-exp(-deep*2.4*pow(1.-vMatter.x,1.5)); vec3 tone;
#ifdef SHOWN
  vec3 seen=mat3(viewMatrix)*n; vec2 bend=-seen.xy*(10.+70.*rim*rim); vec2 pixel=gl_FragCoord.xy+bend; if(readSceneFar(pixel)<enter*.72) pixel=gl_FragCoord.xy; vec3 under=texture(uSceneColor,pixel*uSceneLens.zw).rgb; tone=mix(under*mix(vec3(1.),mix(vec3(1.),tint,.55),min(share*1.6+.1,1.)),body,isHeld?min(thick,.5):thick); float cover=1.;
#else
  float cover=mix(isHeld?min(thick,.6):thick,1.,rim*rim*.7); tone=body;
#endif
  /// Край кулі темнішає там, де промінь ковзає вздовж води, а сама межа ловить небо.
  float shell=smoothstep(.22,.72,1.-clamp(dot(smooth3,eye),0.,1.)); tone=mix(tone,mix(vDark,vEdge,.35)*air*.8,shell*.72); vec3 bounce=reflect(-eye,n), shine3=reflect(-eye,normalize(smooth3+fine*.07)); float skim=.03+.8*pow(rim,5.); vec3 mirror=mix(uFogNear*.7,uFogNear*1.5+uFogSun*.25,smoothstep(-.2,.9,bounce.y))*lit.a+lit.rgb*.9+uAmbient*.6; tone=mix(tone,mirror,min(skim,.16));
  float sun=pow(max(dot(shine3,key),0.),420.), glint=pow(max(dot(shine3,normalize(vec3(-.35,.85,.4))),0.),260.); tone+=(uFogSun*lit.a+air*.6)*sun*2.2+air*glint*1.4+lit.rgb*pow(max(dot(bounce,vec3(0.,1.,0.)),0.),24.)*.5;
  /// Піна тягнеться смугами за обертом і рветься на клапті.
  vec3 q=turnAround(o,age*.9+o.y*1.3); vec2 band=readNoise(vec3(q.x*.42,q.y*2.6,q.z*.42)+vTime.z*3.), lace=readNoise(q*2.4+vec3(0.,age*.06,0.)); float froth=vMatter.y*(isHeld?.12:mix(.22,1.,smoothstep(.35,.85,abs(q.y))))*smoothstep(.57,.66,band.x*.75+lace.y*.32)*smoothstep(.34,.52,lace.x*.6+lace.y*.4); float bubbles=vMatter.y*smoothstep(.70,.80,readNoise(near*3.1-vec3(0.,age*.35,0.)).y)*.5;
  tone=mix(tone,mix(vCore,vec3(1.),.4)*(air*(.6+.5*max(dot(n,key),0.))+uFogSun*.3*lit.a*max(dot(n,key),0.)),clamp(froth*.7+bubbles*.4,0.,.9)); cover=max(cover,clamp(froth,0.,.85));
  tone+=liftGlow(mix(vBody,vCore,web*.5)*vMatter.z*(.12+0.12*pow(rim,2.5)+.35*high*share)); float shown=smoothstep(0.,.02,vTime.y)*(1.-smoothstep(.97,1.,vTime.y));
  gl_FragColor=vec4(liftShade(tone),1.)*cover*shown; }`;
