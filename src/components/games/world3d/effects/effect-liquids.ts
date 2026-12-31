import { CustomBlending, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, type Color, type Data3DTexture, type Vector3 } from "three";
import { COMMON_PARS, type SharedUniforms } from "../world-material";
import type { EffectClock } from "./effect-clock";
import { InstancedLayer } from "./instanced-layer";
import { COLOR_PARS, GLOW_PARS, type SceneDepth } from "./scene-depth";

/// Три кислотні корони з бризками займають 57 місць: менший запас затирав краплі ще в польоті.
const CAPACITY = 128;
/// Порядок збігається з номерами у VERTEX.
const BODIES = ["twins", "crown", "drop", "stream", "run", "bubble", "beads"] as const;
/// to: для twins і stream — куди летить, для crown — вісь, для drop — швидкість, для run — нижній кінець. opens — за скільки секунд долітає чи виростає. lift — висота дуги в метрах. tears — на якій частці шляху струмінь рветься на краплі; beads — самі ці краплі, по пʼять на місце.
export type Liquid = {
  body: (typeof BODIES)[number]; at: Vector3; to: Vector3; bornAt: number; lasts: number; opens: number; size: number; lift: number; seed: number;
  clear: number; foam: number; glow: number; tears?: number; colors: { core: Color; body: Color };
};

/// Обʼємна рідина: одна сітка, яку вершинний шейдер ліпить у краплі, корону, струмінь чи бульбашку.
export class EffectLiquids extends InstancedLayer<"iFrom" | "iTo" | "iLook" | "iMatter" | "iCore" | "iBody"> {
  constructor(clock: EffectClock, shared: SharedUniforms, depth: SceneDepth, noise: Data3DTexture) {
    super(CAPACITY, ["iFrom", "iTo", "iLook", "iMatter", "iCore", "iBody"], [{
      shape: new PlaneGeometry(1, 1, 40, 26), order: 7, side: 2, depthWrite: true, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, uniforms: { ...shared, ...depth.uniforms, uNoise: { value: noise }, uNow: clock.now },
      vertexShader: VERTEX, fragmentShader: `${depth.hasColor ? "#define SHOWN\n" : ""}${FRAGMENT}`,
    }]);
  }

  pour({ body, at, to, bornAt, lasts, opens, size, lift, seed, clear, foam, glow, tears = 1, colors }: Liquid): number {
    return this.add({
      iFrom: [at.x, at.y, at.z, bornAt], iTo: [to.x, to.y, to.z, lasts], iLook: [BODIES.indexOf(body), size, opens, seed], iMatter: [clear, foam, glow, lift],
      iCore: [colors.core.r, colors.core.g, colors.core.b, 0], iBody: [colors.body.r, colors.body.g, colors.body.b, tears],
    });
  }
}

const VERTEX = /* glsl */ `uniform float uNow; attribute vec4 iFrom,iTo,iLook,iMatter,iCore,iBody; varying vec3 vWorld,vOut,vCore,vBody; varying vec4 vMatter; varying vec3 vSkin;
float age,life,seed,bead;
vec3 across(vec3 way){ return normalize(cross(way,abs(way.y)>.9?vec3(1.,0.,0.):vec3(0.,1.,0.))); }
vec3 findArc(float t){ return mix(iFrom.xyz,iTo.xyz,t)+vec3(0.,4.*t*(1.-t)*iMatter.w,0.); }
/// Дві краплі з одним полем притягання: шийка між ними виростає й зникає сама.
vec3 shapeTwins(float u,float v){
  float t=clamp(age/iLook.z,0.,1.), r=iLook.y; float d=r*mix(1.75,0.,smoothstep(.12,.72,t))*(1.+.12*sin(age*18.)); float far=sqrt(d*d+r*r+sqrt(4.*r*r*d*d+r*r*r*r)); float s=-cos(3.14159*v)*far;
  float a=(s-d)*(s-d), b=(s+d)*(s+d), m=a+b-2.*r*r; float x=(-m+sqrt(max(m*m-4.*(a*b-r*r*(a+b)),0.)))*.5; float wide=sqrt(max(x,0.));
  vec3 way=normalize(findArc(min(t+.02,1.))-findArc(t-.02)+1e-5), side=across(way), up=cross(side,way); float turn=seed*6.283+t*4.5; vec3 axis=side*cos(turn)+up*sin(turn); vec3 other=cross(way,axis);
  /// Щойно злилися — тіло ще гойдається, як пружне.
  float shake=smoothstep(.6,.72,t)*exp(-max(t-.72,0.)*9.)*sin((t-.66)*70.)*.28; float th=u*6.2832; return findArc(t)+axis*s*(1.+shake)+(way*cos(th)*(1.18-shake)+other*sin(th)*(1.-shake))*wide; }
vec3 shapeCrown(float u,float v){
  float g=clamp(age/iTo.w,0.,1.), out1=1.-pow(1.-g,2.4), r=iLook.y; vec3 up=normalize(iTo.xyz), side=across(up), ahead=cross(side,up); float th=u*6.2832; float lobes=floor(7.+seed*3.); float tooth=smoothstep(.1,1.,.5+.5*cos(th*lobes+seed*20.+sin(th*2.+seed*9.)*.7)); float uneven=.8+.4*sin(th*2.+seed*40.)*.5;
  float tall=r*1.25*sin(3.1416*min(g*1.08,1.))*(.62+.42*tooth)*uneven; float up1=1.-abs(v*2.-1.); bool inner=v>.5; float wall=r*(.06*(1.-g*.5))*(1.-up1*.5+(.7+1.5*tooth)*smoothstep(.84,1.,up1)); float ring=r*(.32+.62*out1)+tall*.55*up1*up1;
  float bead=sqrt(max(1.-pow((up1-.93)/.07,2.),0.)); ring+=(inner?-1.:1.)*wall*(up1>.93?bead:1.); return iFrom.xyz+(side*cos(th)+ahead*sin(th))*ring+up*(tall*up1-r*.06)-vec3(0.,1.6*r*pow(max(g-.45,0.),2.),0.); }
vec3 shapeDrop(float u,float v){ vec3 speed=iTo.xyz-vec3(0.,9.8*age,0.); vec3 way=normalize(speed+1e-5), side=across(way), over=cross(side,way); float th=u*6.2832, ph=v*3.14159, stretched=1.+min(length(speed)*.12,.7); vec3 at=iFrom.xyz+iTo.xyz*age-vec3(0.,4.9*age*age,0.); float r=iLook.y*(1.-.75*life); float tail=1.-.45*step(.5,v)*(v*2.-1.); return at+(way*cos(ph)*stretched+(side*cos(th)+over*sin(th))*sin(ph)*tail)*r; }
vec3 shapeStream(float u,float v){
  bool isRun=iLook.x>3.5; float head=clamp(age/iLook.z,0.,1.), tail=isRun?0.:smoothstep(iTo.w-iLook.z,iTo.w,age); if(isRun) head=1.-pow(1.-head,1.7); float torn=isRun?1.:iBody.w+(iBody.w<1.?.05*sin(age*13.+seed*40.):0.); float t=mix(tail,max(tail,min(head,torn)),v); vec3 at=findArc(t), way=normalize(findArc(t+.01)-findArc(t-.01)+vec3(0.,1e-5,0.)), side=across(way), over=cross(side,way); float th=u*6.2832; float r=iLook.y;
  if(isRun){ at+=side*sin(t*11.+seed*30.)*.018+over*sin(t*7.+seed*50.)*.008; float bead=exp(-pow((head-t)*distance(iFrom.xyz,iTo.xyz)/(r*2.2),2.)); r*=(.45+.95*bead)*smoothstep(0.,.05,t)*(1.-.8*smoothstep(.8,1.,life)); }
  /// Потовщення пливуть разом із рідиною; ближче до розриву шийки між ними тоншають.
  else { float far=distance(iFrom.xyz,iTo.xyz), along=(t-age/iLook.z)*far, near=smoothstep(0.,torn,t); float lump=.55+.25*sin(along*7.+seed*31.)+.2*sin(along*12.7+seed*77.)+.12*sin(along*4.+th+seed*9.); r*=mix(1.,.62,near)*mix(.8+.4*lump,.12+1.15*lump*lump,near); r*=mix(.42+.2*sin(along*16.+seed*23.+th),1.,smoothstep(0.,.6,t*far)); r=max(r,iLook.y*.07)*(1.-.75*smoothstep(.9,1.,near)); at+=(side*sin(along*3.1+seed*17.)+over*cos(along*2.6+seed*29.))*(.35*iLook.y+.045*near); }
  r*=smoothstep(0.,.03,v)*sqrt(max(1.-pow(max(v-.94,0.)/.06,2.),0.)); return at+(side*cos(th)+over*sin(th))*r; }
vec3 shapeBubble(float u,float v){ float th=u*6.2832, ph=v*3.14159; vec3 n=vec3(sin(ph)*cos(th),-cos(ph),sin(ph)*sin(th)); float open=1.-pow(1.-clamp(age/iLook.z,0.,1.),3.); float burst=smoothstep(.95,1.,life); return iFrom.xyz+n*iLook.y*open*(1.+.18*burst)*(1.+.022*sin(n.y*6.+age*3.1)+.018*sin(n.x*7.-age*2.6+n.z*4.)); }
/// Краплі, на які розірвався струмінь: видовжені в мить відриву, далі округлі й важкі.
vec3 shapeBeads(float u,float v){
  float leaves=iBody.w*.82, flight=iLook.z*(1.-leaves), turn=(age-iLook.z*leaves)/flight-bead*.2-seed; float phase=fract(turn), born=age-phase*flight; if(born<iLook.z*leaves||born>iTo.w-flight) return iFrom.xyz;
  vec4 luck=fract(sin(vec4(1.,2.,3.,4.)*(floor(turn)*7.31+bead*13.7+seed*91.))*43758.5); float t=mix(leaves,1.,phase); vec3 at=findArc(t), way=normalize(findArc(t+.02)-findArc(t-.02)+1e-5), side=across(way), over=cross(side,way);
  at+=(side*(luck.x-.5)+over*(luck.y-.5))*(.05+.3*phase); at.y-=.35*phase*phase*luck.z; float r=iLook.y*(.22+.75*luck.w*luck.w*luck.w)*(1.-smoothstep(.93,1.,phase))*smoothstep(0.,.06,phase), pull=1.+(1.2+2.6*luck.z)*(1.-phase)+.18*sin(age*16.+luck.x*20.);
  float th=u*6.2832, ph=v*3.14159, fat=mix(1.,.28,smoothstep(0.,1.,v)*min(pull-1.,1.)); return at-way*cos(ph)*r*pull*.8+(side*cos(th)+over*sin(th))*sin(ph)*r*fat*(1.+.12*sin(age*14.+th*2.)); }
vec3 shape(float u,float v){ float f=iLook.x; return f<.5?shapeTwins(u,v):f<1.5?shapeCrown(u,v):f<2.5?shapeDrop(u,v):f<4.5?shapeStream(u,v):f<5.5?shapeBubble(u,v):shapeBeads(u,v); }
void main(){
  age=uNow-iFrom.w; life=age/iTo.w; seed=iLook.w; if(age<0.||life>=1.||iLook.y<=0.){ gl_Position=vec4(2.,2.,2.,1.); return; }
  /// Довгим тілам потрібно більше рядів уздовж, ніж довкола.
  bool isBeads=iLook.x>5.5; vec2 net=iLook.x>2.5&&iLook.x<4.5||isBeads?uv.yx:uv; if(isBeads){ float row=floor(net.y*40.+.5); bead=min(floor(row/8.),4.); net.y=min((row-bead*8.)/7.,1.); } float u=net.x, v=clamp(net.y,.004,.996); vWorld=shape(u,v); vec3 du=shape(u+.006,v)-shape(u-.006,v), dv=shape(u,v+.003)-shape(u,v-.003); vec3 n=cross(dv,du); vOut=length(n)>1e-12?normalize(n):vec3(0.,1.,0.);
  vCore=iCore.rgb; vBody=iBody.rgb; vMatter=vec4(iMatter.xyz,iLook.x>4.5&&!isBeads?1.-smoothstep(.96,1.,life):1.); vSkin=vec3(isBeads?2.:iLook.x,age,iLook.x>.5&&iLook.x<1.5?smoothstep(.4,.95,life):0.); gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.); }`;

const FRAGMENT = /* glsl */ `precision highp sampler3D; ${COMMON_PARS} uniform vec4 uSceneLens; uniform sampler3D uNoise; ${COLOR_PARS} uniform float uDaylight,uNow; ${GLOW_PARS} varying vec3 vWorld,vOut,vCore,vBody; varying vec4 vMatter; varying vec3 vSkin;
void main(){
  vec3 eye=normalize(cameraPosition-vWorld), n=normalize(vOut); if(dot(n,eye)<0.) n=-n; bool isBubble=vSkin.x>4.5, isFlow=vSkin.x>2.5&&!isBubble; vec4 lit=readLight(vWorld); vec3 air=uAmbient*.9*mix(.3,1.,lit.a)+uFogNear*.8*lit.a+lit.rgb*1.3; float clear=vMatter.x;
  vec2 waves=texture(uNoise,vWorld*2.1+vec3(0.,-vSkin.y*.5,0.)).rg; /// Стінка корони рветься на клапті, а не всихає в обідок.
  if(vSkin.z>0.&&texture(uNoise,vWorld*3.6).r*.75+waves.y*.25<vSkin.z*.95) discard; n=normalize(n+(waves.xyx-.5)*(isBubble?.05:isFlow?.09:.3)); float facing=clamp(dot(n,eye),0.,1.), skim=.03+.97*pow(1.-facing,4.);
  vec3 pigment=vBody*(.45+.4*dot(vBody,vec3(.3,.6,.1))); float sun=max(dot(n,uSunWay),0.); vec3 inner=pigment*(air*(.55+.45*max(n.y,0.))+uFogSun*sun*.8*lit.a); inner+=pigment*(uFogSun*lit.a*.6+lit.rgb)*pow(1.-facing,2.)*.8; vec3 under=inner*.55; float cover=1.;
#ifdef SHOWN
  vec3 seen=mat3(viewMatrix)*n; under=texture(uSceneColor,(gl_FragCoord.xy-seen.xy*(isBubble?46.*pow(1.-facing,2.):isFlow?13.:26.))*uSceneLens.zw).rgb;
#else
  cover=mix(1.,isBubble?.12+.5*skim:.6,clear);
#endif
  vec3 tint=vBody/max(max(vBody.r,max(vBody.g,vBody.b)),.01); vec3 tone=mix(inner,under*mix(vec3(1.),tint,isBubble?.15+.5*pow(1.-facing,2.):.6),clear);
  vec3 bounce=reflect(-eye,n); vec3 mirror=uFogNear*(.5+.7*max(bounce.y,0.))*lit.a+lit.rgb*.7+uAmbient*.5; tone=mix(tone,mirror,min(skim,.8)*(isBubble?.7:.6)); tone+=(uFogSun*lit.a*pow(max(dot(bounce,uSunWay),0.),isBubble?600.:70.)*5.+air*pow(max(dot(bounce,normalize(vec3(.3,.9,.25))),0.),isBubble?220.:36.)*1.3);
  float froth=vMatter.y*smoothstep(.5,.72,waves.y*.7+waves.x*.35); tone=mix(tone,mix(vBody,vec3(1.),.6)*air*.9,froth); tone+=liftGlow(mix(vBody,vCore,pow(1.-facing,1.5)*.6)*vMatter.z*(.35+.65*pow(1.-facing,1.5)));
  gl_FragColor=vec4(liftShade(tone),1.)*cover*vMatter.w; }`;
