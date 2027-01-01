import { CustomBlending, type Data3DTexture, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, type Color, type Vector3 } from "three";
import { COMMON_PARS, type SharedUniforms } from "../world-material";
import type { EffectClock } from "./effect-clock";
import { MATTER_PARS } from "./effect-noise";
import { InstancedLayer } from "./instanced-layer";
import { COLOR_PARS, DEPTH_PARS, GLOW_PARS, type SceneDepth } from "./scene-depth";

const CAPACITY = 240;
/// trail — слід снаряда, bolt — розряд, ring — нитка плетива по колу, helix — виток вихору, seam — шов, orb — лише ядро, haze — тремтіння гарячого повітря, mist — клуб пари, що пливе кривою.
const MODES = { trail: 0, bolt: 1, ring: 2, helix: 3, seam: 4, orb: 5, haze: 6, mist: 7 } as const;
export type RibbonMode = keyof typeof MODES;
/// points — крива Безьє; для helix: центр, вісь-права, вісь-вгору, (радіус, висота, оберти); ends — товщина розряду на початку й у кінці, відʼємна: там його продовжує сусідній; для mist — частка ширини на вдиху й на видиху: менша в кінці — пару втягує; для ring останнє — (радіус, напрям обертання, кути; 0 — коло), а isHeadless кладе його пласко у власну площину. jag шва: понад 0 — хвиля, менше 0 — шипи; jag 1 для orb — вибух назовні замість заряду, що росте.
export type Ribbon = {
  mode: RibbonMode; points: readonly [Vector3, Vector3, Vector3, Vector3]; bornAt: number; travel: number; lasts: number; seed: number;
  width: number; jag: number; dark: number; glow: number; cutAt?: number; isHeadless?: boolean; ends?: readonly [number, number]; isSpirit?: boolean;
};

/// Стрічки й сяйні ядра снарядів: один набір даних на дві сітки.
export class EffectRibbons extends InstancedLayer<"iA" | "iB" | "iC" | "iD" | "iTime" | "iLook" | "iCore" | "iEdge"> {
  constructor(shared: SharedUniforms, clock: EffectClock, depth: SceneDepth, noise: Data3DTexture, isCalm: boolean, capacity = CAPACITY) {
    const look = { side: 2, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, uniforms: { ...shared, ...depth.uniforms, uNoise: { value: noise }, uNow: clock.now, uBeat: { value: isCalm ? 0 : 1 } } } as const;
    super(capacity, ["iA", "iB", "iC", "iD", "iTime", "iLook", "iCore", "iEdge"], [
      { ...look, shape: new PlaneGeometry(1, 1, 1, 56), order: 31, vertexShader: STRIP_VERTEX, fragmentShader: STRIP_FRAGMENT },
      { ...look, shape: new PlaneGeometry(1, 1), order: 32, vertexShader: HEAD_VERTEX, fragmentShader: HEAD_FRAGMENT },
      { ...look, shape: new PlaneGeometry(1, 1), order: 30.5, vertexShader: MIST_VERTEX, fragmentShader: MIST_FRAGMENT },
      ...(depth.hasColor ? [{ ...look, shape: new PlaneGeometry(1, 1), order: 4.5, defines: { SHOWN: 1 }, vertexShader: HAZE_VERTEX, fragmentShader: HAZE_FRAGMENT }] : []),
    ]);
  }

  draw({ mode, points: [a, b, c, d], bornAt, travel, lasts, seed, width, jag, dark, glow, cutAt = 0, isHeadless = false, ends = [1, 0.35], isSpirit = false }: Ribbon, core: Color, edge: Color, index?: number): number {
    const [first, last] = mode === "bolt" || mode === "mist" ? ends : [cutAt, isHeadless ? 1 : 0];
    return this.add({
      iA: [a.x, a.y, a.z, MODES[mode]], iB: [b.x, b.y, b.z, first], iC: [c.x, c.y, c.z, last], iD: [d.x, d.y, d.z, isSpirit ? 1 : 0],
      iTime: [bornAt, travel, lasts, seed], iLook: [width, jag, dark, glow], iCore: [core.r, core.g, core.b, 0], iEdge: [edge.r, edge.g, edge.b, 0],
    }, index);
  }
}

const CURVE = /* glsl */ `uniform float uNow,uBeat; attribute vec4 iA,iB,iC,iD,iTime,iLook,iCore,iEdge;
float hash(float n){ return fract(sin(n)*43758.5453); }
float wander(float n){ float i=floor(n), f=fract(n); return mix(hash(i),hash(i+1.),f)*2.-1.; }
vec3 findCurve(float u){ float v=1.-u; return iA.xyz*v*v*v+iB.xyz*3.*v*v*u+iC.xyz*3.*v*u*u+iD.xyz*u*u*u; }
vec3 findAcross(){ vec3 way=normalize(iD.xyz-iA.xyz+vec3(0.,.0001,0.)); return normalize(cross(way,abs(way.y)>.9?vec3(1.,0.,0.):vec3(0.,1.,0.))); }
vec3 findSpot(float u, float age){
  int mode=int(iA.w+.5);
  if(mode==1){ float hold=u*(1.-u)*4.; float beat=iTime.w*91.+floor(min(age,.34)*3.)*7.*uBeat; vec3 across=findAcross(); vec3 rise=normalize(cross(across,iD.xyz-iA.xyz)); float reach=length(iD.xyz-iA.xyz); float n=u*reach;
    float x=wander(n*1.1+beat)*.55+wander(n*3.3+beat*1.7)*.3+wander(n*8.+beat*2.3)*.12; float y=wander(n*1.2+beat*3.1)*.55+wander(n*3.6+beat*.7)*.3+wander(n*7.+beat*1.3)*.12; return findCurve(u)+(across*x+rise*y)*iLook.y*min(1.,hold*2.5); }
  if(mode==2){ float turn=(u+iTime.w)*6.2831853+age*1.6*iD.y; float r=iD.x*(1.+.02*sin(turn*3.+iTime.w*20.+age*5.)); if(iD.z>.5){ float slice=3.14159265/iD.z; r*=cos(slice)/cos(mod(u*6.2831853,slice*2.)-slice); } vec3 p=iA.xyz+(iB.xyz*cos(turn)+iC.xyz*sin(turn))*r; float cut=age-iB.w; if(cut>0.&&iLook.y>.5){ float side=sign(cos(turn)); vec3 way=iB.xyz; p+=way*side*cut*1.5+vec3(0.,-1.,0.)*cut*cut*1.6+iC.xyz*wander(turn*2.+iTime.w*9.)*cut*.7; } if(iC.w<.5) p+=cross(iC.xyz,iB.xyz)*iD.x*(.16*sin(turn+iTime.w*23.)+.07*sin(turn*3.+iTime.w*41.+age*1.1)); return p; }
  if(mode==3){ float life=clamp(age/iTime.z,0.,1.); float turn=(u*iD.z+iTime.w)*6.2831853+age*7.*sign(iD.z); float shape=mix(1.,.16,u)*(iB.w>0.?mix(1.,.12,life):mix(.12,1.,sqrt(life))); return iA.xyz+vec3(cos(turn)*iD.x*shape,u*iD.y,sin(turn)*iD.x*shape); }
  if(mode==4){ vec3 p=findCurve(u); return p+findAcross()*sin(u*46.)*max(iLook.y,0.)*(1.-smoothstep(0.,.65,age/iTime.z)); }
  return findCurve(u)+findAcross()*sin(u*9.+iTime.w*30.+age*8.)*iLook.y*u*(1.-u);
}
/// Вільний кінець розряду звужується у вістря.
float findTip(float u, float end){ return end<0.?1.:sqrt(clamp(u*distance(iA.xyz,iD.xyz)/(iLook.x*2.5),0.,1.)); }
/// x — хвіст, y — голова вздовж кривої.
vec2 findWindow(float age){ int mode=int(iA.w+.5); if(mode==0||mode==5){ float u=clamp(age/max(iTime.y,.001),0.,1.); float run=u*u*(1.8-.8*u); float tail=clamp((age-iTime.z)/max(iTime.y,.001),0.,1.); return vec2(tail*tail*(1.8-.8*tail),run); } return vec2(0.,clamp(age/max(iTime.y,.001),0.,1.)); }
`;

/// Жива постать: кругла трубка з тінню знизу й бліком згори, нею біжить світло, з верхнього боку курить пасмами; темна лишається димом, а зникає клаптями.
const PAINT_SPIRIT = /* glsl */ `vec4 paintSpirit(float power){
  float t=vAt.x*vSpirit.x/.72, side=abs(vAt.x); float round=sqrt(max(1.-t*t,0.)); float core=smoothstep(1.,.55,abs(t)); float lift=t*vSpirit.y;
  float lit=clamp(.1+.6*round+.65*lift,0.,1.); float flow=.72+.16*sin(vAt.y*17.-vAge*9.+t*1.5)+.6*pow(.5+.5*sin(vAt.y*6.2831853-vAge*7.),4.);
  vec3 tube=mix(vEdge*.3,mix(vEdge,vCore,.7),lit)*flow+vCore*pow(clamp(round*.7+lift*.8,0.,1.),8.)*.6;
  float rises=step(0.,vAt.x*vSpirit.y); float wisp=.5+.5*sin(vAt.y*21.+sin(vAt.x*7.-vAge*6.)*2.4-vAge*4.); float haze=pow(max(1.-side,0.),mix(2.6,1.2,rises))*mix(.6,.35+1.3*wisp*wisp,rises);
  float grain=.5+.5*sin(vAt.y*31.+t*2.3)*sin(vAt.y*13.-t*1.7+2.); float keep=smoothstep(vSpirit.z*1.15-.15,vSpirit.z*1.15,grain);
  float solid=core*mix(.45,.92,smoothstep(.02,.2,max(vCore.r,max(vCore.g,vCore.b))));
  return vec4(tube*vLook.w*solid+mix(vEdge,vCore,.3)*haze*vLook.w*.6*(1.-solid),clamp(solid+haze*.14,0.,1.))*power*keep; }
`;

/// Маса рваної стрічки проти ниті: слід, обвід, вихор, шов.
const BULK = "mode==0?1.6:mode==2?1.5:mode==3?4.6:1.5";
const STRIP_VERTEX = /* glsl */ `precision highp sampler3D; ${COMMON_PARS}${MATTER_PARS}${CURVE} varying vec2 vAt; varying vec3 vCore,vEdge,vSpirit,vAir,vGrain; varying vec4 vLook; varying float vFade,vFar,vMode,vSpan,vAge,vWorn,vTorn;
void main(){
  float age=uNow-iTime.x; int mode=int(iA.w+.5); float total=mode==0||mode==5?iTime.y+iTime.z:iTime.z; if(age<0.||age>=total||total<=0.||mode>4){ gl_Position=vec4(2.,2.,2.,1.); return; }
  vec2 span=findWindow(age); float share=position.y+.5; float u=mix(span.x,span.y,share); if(span.y-span.x<.0005){ gl_Position=vec4(2.,2.,2.,1.); return; }
  float small=.004+.001*float(mode); vec3 at=findSpot(u,age); vec3 way=findSpot(min(u+small,1.),age)-findSpot(max(u-small,0.),age); vec3 eye=normalize(cameraPosition-at); vec3 side=cross(way,eye); side=length(side)>1e-6?normalize(side):vec3(1.,0.,0.);
  float life=age/total; float taper=mode==0?mix(.06,1.,pow(share,1.6)):mode==1?mix(abs(iB.w),abs(iC.w),u)*findTip(u,iB.w)*findTip(1.-u,iC.w):mode==4?(iLook.z>.5?mix(1.,.05,pow(share,.8)):iLook.z>.2&&iLook.z<.4?pow(max(sin(share*3.14159),0.),.3)*.95+.05:sin(share*3.14159)*.9+.1):sin(share*3.14159)*.75+.25;
  if(mode==4&&iLook.y<0.){ float knot=share*14.; taper*=1.-iLook.y*pow(1.-fract(knot),4.)*step(0.,position.x*(mod(floor(knot),2.)-.5)); }
  bool isSpirit=iD.w>.5; float gone=isSpirit?smoothstep(.66,1.,life):0.;
  float reach=1.; if(isSpirit){ float along=share*7.+iTime.w*40.; reach=min(3.,1.+.12/iLook.x); taper*=(1.+.1*sin(share*9.+iTime.w*30.+age*4.))*reach; at+=side*sin(along+age*3.)*(.004+.16*gone)+vec3(wander(along*.7),gone*.9,wander(along*.9+5.))*gone*.22; }
  vSpirit=vec3(isSpirit?reach:0.,dot(side,vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1])),gone);
  bool isTorn=!isSpirit&&mode!=1&&(mode==0||iLook.z<.15); if(isTorn&&mode==3) taper=sin(share*3.14159); if(isTorn&&mode==0) taper=mix(.3,1.,share)*sqrt(clamp((1.-share)*9.,0.,1.))*min(1.,(span.y-span.x)*distance(iA.xyz,iD.xyz)/(iLook.x*4.))*mix(.6,1.25,span.y); if(mode==2&&iC.w>.5) side=normalize(cross(way,cross(iB.xyz,iC.xyz)));
  float far=distance(cameraPosition,at); float width=iLook.x*taper*(isTorn?(${BULK}):1.); float shown=max(width,far*.0016); vAt=vec2(position.x*2.,share);
  float metres=u*(mode==2?6.2831853*iD.x:mode==3?abs(iD.z)*4.4*iD.x:distance(iA.xyz,iD.xyz)); vec2 scale=mode==3?vec2(.4,.95):mode==0?vec2(.42,1.5):mode==4?vec2(.5,1.6):vec2(1.4); vGrain=vec3(metres*scale.x+iTime.w*7.,vAt.x*shown*scale.y,iTime.w*5.+age*(mode==2?.05:.22)); vTorn=isTorn?1.:0.; vWorn=mode==0?pow(1.-share,1.7)+max(age-iTime.y,0.)/max(iTime.z,.01)*1.1:smoothstep(mode==2?.82:.45,1.,life); vAir=isTorn?readAir(at):vec3(0.);
  vFade=min(1.,width/shown*1.2); if(mode==1) vFade*=age<.05?1.:pow(1.-(age-.05)/(total-.05),2.2)*(1.-.3*uBeat*hash(floor(age*3.)+iTime.w*7.)); if(mode==2) vFade*=age>iB.w&&iLook.y>.5?pow(max(1.-(age-iB.w)/max(total-iB.w,.01),0.),1.5):smoothstep(0.,.12,age)*(1.-smoothstep(.84,1.,life)); if(mode==3||mode==4) vFade*=smoothstep(0.,min(total*.14,.7),age)*(1.-smoothstep(isSpirit?.82:.55,1.,life));
  vCore=iCore.rgb; vEdge=iEdge.rgb; vLook=iLook; vMode=float(mode); vSpan=u*distance(iA.xyz,iD.xyz); vAge=age; vec4 seen=viewMatrix*vec4(at+side*position.x*2.*shown,1.); vFar=-seen.z; gl_Position=projectionMatrix*seen; }`;

/// Рвана речовина: нерівний край і прогалини з шуму, тіло освітлене сценою, жар — лише у згустках.
const PAINT_MATTER = /* glsl */ `vec4 paintMatter(){
  vec2 grain=texture(uNoise,vGrain).rg-.45; bool isMist=vMode>2.5&&vMode<3.5; float solid=1.-vAt.x*vAt.x+grain.x*1.9+grain.y*(isMist?.6:1.1)-(isMist?.45:.3)-vWorn*.85; if(vMode<.5) solid+=vAt.y*.4; if(vMode>1.5&&vMode<2.5) solid+=(texture(uNoise,vGrain*.24).r-.4)*2.4; float cover=smoothstep(0.,isMist?1.1:.55,solid), hot=smoothstep(.55,1.2,solid)*(1.-vWorn*.8);
  bool isRing=vMode>1.5&&vMode<2.5; vec3 hue=findHue(isRing?vEdge+vCore:vEdge); float own=findOwnLight(hue); float heat=vMode<.5?1.6:vMode<2.5?1.9:isMist?own*own:.75, weight=vMode<.5?.4:vMode<2.5?.6:isMist?.4:.35; float shade=vLook.z*hot;
  return vec4((hue*(vAir*.75+own*.3)*cover*weight+mix(vEdge,vCore,isRing?.4+.6*hot:hot)*vLook.w*hot*heat*(isMist?own:.45+.55*own))*(1.-shade),max(cover*weight,shade)); }
`;

const STRIP_FRAGMENT = /* glsl */ `precision highp sampler3D; ${COMMON_PARS}${MATTER_PARS}${DEPTH_PARS} uniform float uDaylight; uniform sampler3D uNoise; ${GLOW_PARS}varying vec2 vAt; varying vec3 vCore,vEdge,vSpirit,vAir,vGrain; varying vec4 vLook; varying float vFade,vFar,vMode,vSpan,vAge,vWorn,vTorn;
${PAINT_MATTER}${PAINT_SPIRIT}void main(){ float across=abs(vAt.x); float body=1.-across*across; float vein=smoothstep(.42,.08,across); float flow=.8+.2*sin(vSpan*21.-vAge*15.+vAt.x*2.); float soft=smoothstep(0.,.1,readSceneFar(gl_FragCoord.xy)-vFar+.04);
  float along=vMode<.5?pow(clamp(vAt.y,0.,1.),1.7):1.; float power=body*body*vFade*along*soft; vec3 tone=mix(vEdge,vCore,vein*mix(.4,1.,along))*vLook.w*flow; float shade=vLook.z*smoothstep(.62,.2,across)*vFade*along*soft;
  gl_FragColor=vec4(tone*(power*.55+vein*along*vFade*soft*(1.-vLook.z)*1.5)*(1.-shade),clamp(shade+power*.12,0.,1.));
  if(vMode>3.5&&vLook.z>.5){ float cover=smoothstep(1.,.7,across)*vFade*soft; gl_FragColor=vec4(mix(vEdge,vCore,body*body*.6*(.7+.3*sin(vSpan*17.)))*vLook.w*cover,cover); }
  if(vTorn>.5) gl_FragColor=paintMatter()*vFade*soft; if(vSpirit.x>.5) gl_FragColor=paintSpirit(vFade*soft); gl_FragColor.rgb=liftGlow(gl_FragColor.rgb); }`;

const HEAD_VERTEX = /* glsl */ `precision highp sampler3D; ${COMMON_PARS}${MATTER_PARS}${CURVE} varying vec2 vAt; varying vec3 vCore,vEdge,vAir; varying vec4 vLook; varying float vFade,vFar,vAge,vSeed,vOrb;
void main(){
  float age=uNow-iTime.x; int mode=int(iA.w+.5); bool isOrb=mode==5; float total=isOrb?iTime.z:iTime.y; if((mode!=0&&!isOrb)||iC.w>.5||age<0.||age>=total){ gl_Position=vec4(2.,2.,2.,1.); return; }
  float life=age/total; float run=findWindow(age).y; vec3 at=isOrb?iA.xyz:findSpot(run,age); float size=iLook.x*(isOrb?mix(mix(1.,2.2,life),mix(1.3,2.2,sqrt(life)),iLook.y):mix(3.1,1.2,iLook.z)*mix(.7,1.2,run));
  vec4 seen=viewMatrix*vec4(at,1.); vec2 way=isOrb?vec2(0.,1.):seen.xy-(viewMatrix*vec4(findSpot(max(run-.04,0.),age),1.)).xy; way=length(way)>1e-4?normalize(way):vec2(0.,1.);
  vAt=position.xy*2.; vCore=iCore.rgb; vEdge=iEdge.rgb; vLook=iLook; vAge=age; vSeed=iTime.w; vOrb=isOrb?1.:0.; vAir=readAir(at); vFade=isOrb?mix(smoothstep(0.,.4,life),1.-smoothstep(.35,1.,life),iLook.y):1.;
  seen.xy+=(vec2(way.y,-way.x)*vAt.x+way*(vAt.y-(isOrb?0.:.4))*(isOrb?1.:1.5))*size; vFar=-seen.z; gl_Position=projectionMatrix*seen; }`;

/// Кадр за розпеченим хвилюється: зсув у метрах, тож зблизька й здалеку однаковий.
const HAZE_VERTEX = /* glsl */ `${CURVE} varying vec2 vAt; varying float vFade,vFar,vAge,vMetre,vRipple;
void main(){ float age=uNow-iTime.x; if(int(iA.w+.5)!=6||age<0.||age>=iTime.z){ gl_Position=vec4(2.,2.,2.,1.); return; }
  float life=age/iTime.z; vFade=smoothstep(0.,.2,life)*(1.-smoothstep(.7,1.,life)); vRipple=step(.5,iLook.y); if(vRipple>.5) vFade=1.-smoothstep(.45,1.,life); vAt=position.xy*2.; vAge=age; vec4 seen=viewMatrix*vec4(iA.xyz,1.); seen.xy+=position.xy*mix(vec2(.8,1.2),vec2(mix(.2,1.,sqrt(life))),vRipple)*iLook.x; vFar=-seen.z; vMetre=projectionMatrix[1][1]*.5/max(vFar,.3); gl_Position=projectionMatrix*seen; }`;
const HAZE_FRAGMENT = /* glsl */ `${DEPTH_PARS}${COLOR_PARS} varying vec2 vAt; varying float vFade,vFar,vAge,vMetre,vRipple;
void main(){ if(vRipple>.5){ float r=length(vAt); float band=smoothstep(.28,0.,abs(r-.7))*vFade; if(band<.02||readSceneFar(gl_FragCoord.xy)<vFar-.9) discard; vec2 push=vAt/max(r,1e-3)*band*.16*vMetre*vec2(uSceneLens.z/uSceneLens.w,1.); float held=min(band*3.,1.); gl_FragColor=vec4(texture(uSceneColor,clamp(gl_FragCoord.xy*uSceneLens.zw+push,.002,.998)).rgb*(1.+.45*band)*held,held); return; } float soft=(1.-smoothstep(.3,1.,length(vAt)))*vFade; if(soft<.01||readSceneFar(gl_FragCoord.xy)<vFar-.9) discard;
  vec2 sway=vec2(sin(vAt.y*13.-vAge*10.+sin(vAt.x*5.)*1.3)+.5*sin(vAt.y*29.-vAge*17.),.5*sin(vAt.x*9.+vAge*7.-vAt.y*6.))*.02*soft*vMetre*vec2(uSceneLens.z/uSceneLens.w,1.); float cover=min(soft*4.,1.); gl_FragColor=vec4(texture(uSceneColor,clamp(gl_FragCoord.xy*uSceneLens.zw+sway,.002,.998)).rgb*cover,cover); }`;

/// Клуби одного подиху вирізає спільний шум простору, тож вони зливаються в одну хмарку, а не лежать кружалами; тепле світло — лише всередині.
const MIST_VERTEX = /* glsl */ `precision highp sampler3D; ${COMMON_PARS}${MATTER_PARS}${CURVE} varying vec2 vAt; varying vec3 vCore,vEdge,vAir,vWorld; varying vec2 vLight; varying float vFar;
void main(){ float age=uNow-iTime.x; if(int(iA.w+.5)!=7||age<0.||age>=iTime.z){ gl_Position=vec4(2.,2.,2.,1.); return; }
  float life=age/iTime.z, run=clamp(age/max(iTime.y,.001),0.,1.), opens=iC.w-iB.w; run=abs(opens)<.05?mix(run,smoothstep(0.,1.,run),.6):opens>0.?run*(2.-run):run*run;
  float size=iLook.x*(mix(iB.w,iC.w,run)+(1.-min(abs(opens),1.))*sin(3.14159*run)); vec3 at=findCurve(run)+vec3(sin(iTime.w*40.+age*2.1),.6*sin(iTime.w*71.+age*1.7),cos(iTime.w*53.+age*1.9))*size*iLook.y*uBeat;
  vAt=position.xy*2.; vec3 right=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]), above=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]); vWorld=at+(right*vAt.x+above*vAt.y)*size;
  vCore=iCore.rgb; vEdge=iEdge.rgb; vAir=readAir(at); vLight=vec2(mix(.45,1.,hash(iTime.w*57.))*smoothstep(0.,.16,life)*(1.-smoothstep(.55,1.,life))*(opens>.05?mix(1.,.55,run):1.),iLook.w); vec4 seen=viewMatrix*vec4(vWorld,1.); vFar=-seen.z; gl_Position=projectionMatrix*seen; }`;
const MIST_FRAGMENT = /* glsl */ `precision highp sampler3D; ${COMMON_PARS}${MATTER_PARS}${DEPTH_PARS} uniform float uDaylight,uNow,uBeat; uniform sampler3D uNoise; ${GLOW_PARS}varying vec2 vAt; varying vec3 vCore,vEdge,vAir,vWorld; varying vec2 vLight; varying float vFar;
void main(){ float fall=max(1.-dot(vAt,vAt),0.); if(fall<=0.) discard; float drift=uNow*uBeat; vec2 broad=texture(uNoise,vWorld*1.3-vec3(0.,drift*.11,0.)).rg; float fine=texture(uNoise,vWorld*3.7+vec3(broad.y*.3,-drift*.24,0.)).g;
  float body=smoothstep(.2,1.3,fall*1.15+(broad.x-.45)*2.6+(fine-.45)*1.5)*smoothstep(0.,.5,fall), soft=smoothstep(0.,.22,readSceneFar(gl_FragCoord.xy)-vFar+.04)*vLight.x, cover=body*soft*.24;
  gl_FragColor=vec4(liftGlow(vCore*vAir*(.62+.22*vAt.y+.35*broad.y)*cover+mix(vEdge,vCore,.25)*vLight.y*fall*fall*(.2+body)*soft*.3),cover); }`;

/// Ядро має перед і хвіст: щільне чоло, а назад його здирає шумом. Заряд у долоні — той самий клапоть, лише без хвоста.
const HEAD_FRAGMENT = /* glsl */ `precision highp sampler3D; ${COMMON_PARS}${MATTER_PARS}${DEPTH_PARS} uniform float uDaylight; uniform sampler3D uNoise; ${GLOW_PARS}varying vec2 vAt; varying vec3 vCore,vEdge,vAir; varying vec4 vLook; varying float vFade,vFar,vAge,vSeed,vOrb;
void main(){
  float back=.4-vAt.y; float r=vOrb>.5?length(vAt):length(vec2(vAt.x*(1.5+max(back,0.)*1.1),back>0.?back/1.4:back/.55)); if(r>1.) discard;
  vec2 grain=texture(uNoise,vec3(vAt.x*.2*(1.+vLook.z)+vSeed*7.,vAt.y*.17+vAge*(vOrb>.5?.35:1.5),vSeed*5.+vAge*.4)).rg-.45; float solid=1.-r*r*1.1+grain.x*(vOrb>.5?2.:1.3+max(back,0.)*1.2+vLook.z*r*3.4)+grain.y*(1.2+vLook.z*r*2.6)-.3; solid*=smoothstep(1.,.8,r);
  if(vOrb>.5){ float turn=(1.-vLook.y)*(r*1.5-vAge*5.); vec2 way=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*(vAt/max(r,1e-3));
    float tongue=texture(uNoise,vec3(way*mix(.7,1.3,vLook.y)+vSeed*3.,r*.3+vAge*mix(1.1,-1.8,vLook.y)+vSeed*9.)).r-.45, torn=texture(uNoise,vec3(vAt*1.1+vSeed*5.,vAge*1.7+vSeed)).g-.45;
    float lean=mix(1.,smoothstep(.34,.62,texture(uNoise,vec3(way*.24+vSeed*11.,vSeed*3.)).r)*1.35+.2,vLook.y); float reach=mix(.5+tongue*1.5,.16+pow(max(tongue+.25,0.)*1.7,2.6)*lean,vLook.y); solid=(reach-r)*mix(1.25,1.9,vLook.y)+torn*mix(1.5,.9,vLook.y)*(.3+r)+pow(max(.55-r,0.),2.)*mix(2.6,7.*exp(-vAge*9.),vLook.y); solid*=smoothstep(1.,.6,r); }
  float cover=smoothstep(.05,.6+vLook.z*.5,solid)*mix(1.,smoothstep(-.12,.2,grain.y-grain.x),vLook.z), hot=smoothstep(vOrb>.5?.3:.6,vOrb>.5?1.:1.2,solid)*(1.-vLook.z), shade=vLook.z*smoothstep(.15,.8,solid); vec3 hue=findHue(vEdge); float soft=smoothstep(0.,.12,readSceneFar(gl_FragCoord.xy)-vFar+.12);
  float halo=pow(max(1.-length(vAt),0.),2.)*(vOrb>.5?.22:.2)*(1.-vLook.z); float own=findOwnLight(hue); vec3 tone=hue*(vAir*.7+own*.35)*cover*.6+mix(vEdge,vCore,hot)*vLook.w*(hot*mix(.45,.95,own)*(.75+grain.y)+cover*cover*.14+halo*(1.-cover*.5)); gl_FragColor=vec4(tone*(1.-shade),max(cover*.45+hot*.25,shade))*vFade*soft; gl_FragColor.rgb=liftGlow(gl_FragColor.rgb); }`;
