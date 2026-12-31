import { Color, CustomBlending, DataTexture, FloatType, Group, Mesh, NearestFilter, OneFactor, OneMinusSrcAlphaFactor, RGBAFormat, ShaderMaterial, Vector4, type BufferGeometry, type IUniform } from "three";
import type { BodyStep, EffectPalette } from "@/rules/world3d/spells/effect-steps";
import { COMMON_PARS } from "../world-material";
import { buildPose, type BodyMoment, type BodyPose } from "./body-poses";
import { buildEye } from "./body-shapes";
import { GLOW_PARS } from "./scene-depth";

/// Порядок збігається з номерами у шейдері.
const MATTERS = ["hide", "stone", "plates", "fire", "smoke", "spirit", "veil", "wisp"] as const;
/// pieces — шматки злітаються до місць, whole — форма зʼявляється цілою, mist — тіло густішає з туману від низу догори й у туман розходиться.
const GATHERS = ["pieces", "whole", "mist"] as const;
export type Gathering = (typeof GATHERS)[number];
/// Шари полумʼя чи диму над тілом: що вищий, то рідші в ньому клапті.
const FIRE_SHELLS = [0.03, 0.16, 0.3, 0.45, 0.62, 0.8];
const SMOKE_SHELLS = [0.12, 0.36, 0.62];
/// Тверде тіло стає до знімка глибини, а дим і дух — після нього, спершу глибина, тоді фарба.
const SOLID_ORDER = 3;
const AIRY_ORDER = 27;
/// Скільки секунд триває розпад.
export const BREAK_SECONDS = 1.3;
const SHEER: Partial<ShaderMaterial> = { transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor };
type Look = Pick<BodyStep, "matter" | "glow"> & { palette: EffectPalette; seed: number; tall: number; height: number; startsAt: number; gathers: Gathering; hem: number; isCalm: boolean };

/// Одна постать: шматки сходяться з землі до місць на живому скелеті, а в кінці розлітаються.
export class BodyFigure {
  readonly root = new Group();
  private readonly rows: DataTexture;
  private readonly uniforms;
  private readonly materials: ShaderMaterial[];

  /// shape спільна для всіх постатей цієї форми, тож її прибирає BodyShapes.
  constructor(shape: BufferGeometry, private readonly pose: BodyPose, look: Look, shared: Record<string, IUniform>) {
    const { palette, matter, glow, seed, tall, height, startsAt, gathers, hem, isCalm } = look;
    this.rows = new DataTexture(new Float32Array(pose.rig.rest.length * 12), pose.rig.rest.length * 3, 1, RGBAFormat, FloatType);
    this.rows.magFilter = this.rows.minFilter = NearestFilter;
    this.uniforms = {
      ...shared, uRows: { value: this.rows }, uFoot: { value: new Vector4(0, 0, 0, tall) }, uAge: { value: new Vector4(0, 1, 9, 0) }, uTrait: { value: new Vector4(MATTERS.indexOf(matter), glow, seed, isCalm ? 0 : 1) }, uRest: { value: new Vector4(height, startsAt, GATHERS.indexOf(gathers), hem) },
      uCore: { value: new Color(palette.core) }, uBody: { value: new Color(palette.body) }, uEdge: { value: new Color(palette.edge) }, uDark: { value: new Color(palette.dark) },
    };
    const isAiry = MATTERS.indexOf(matter) > MATTERS.indexOf("fire");
    const body = isAiry ? [this.dress(DEPTH_ONLY, { colorWrite: false, transparent: true }), this.dress(AIRY, SHEER)] : [this.dress(SOLID, {})];
    const shells = matter === "fire" ? FIRE_SHELLS : matter === "veil" || matter === "wisp" || hem ? SMOKE_SHELLS : [];
    this.materials = [...body, ...shells.map((level) => this.dress(SHELL, { ...SHEER, defines: { SHELL: 1 }, uniforms: { ...this.uniforms, uShell: { value: level } } }))];
    const findOrder = (pass: number) => (isAiry ? AIRY_ORDER : pass ? AIRY_ORDER + 1 : SOLID_ORDER) + pass;
    this.root.add(...this.materials.map((material, pass) => Object.assign(new Mesh(shape, material), { frustumCulled: false, renderOrder: findOrder(pass) })));
  }

  show(moment: BodyMoment) {
    const { spot } = moment.stand;
    const place = this.pose.pose(moment);
    this.pose.rig.write(this.rows.image.data as Float32Array, 0, place);
    this.rows.needsUpdate = true;
    this.uniforms.uFoot.value.set(spot.x, spot.y, spot.z, this.uniforms.uFoot.value.w);
    this.uniforms.uAge.value.set(moment.age, moment.opens, moment.left, 0);
  }

  dispose() {
    this.root.removeFromParent();
    this.materials.forEach((material) => material.dispose());
    this.rows.dispose();
  }

  private dress(fragmentShader: string, more: Partial<ShaderMaterial>) {
    return new ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERTEX, fragmentShader, side: 2, ...more });
  }
}

const VERTEX = /* glsl */ `invariant gl_Position; precision highp sampler3D; uniform highp sampler2D uRows; uniform sampler3D uNoise; uniform float uNow; uniform vec4 uFoot,uAge,uTrait,uRest; uniform float uShell; attribute float aThin; attribute vec4 dye,bones,weights,aPiece; varying vec3 vWorld,vOut,vRest,vField; varying float vThin; varying vec4 vDye; varying float vFresh,vGone,vUp,vPiece;
vec4 row0,row1,row2;
void findBones(){ row0=row1=row2=vec4(0.); float whole=dot(weights,vec4(1.)); for(int k=0;k<4;k++){ float share=weights[k]/whole; if(share<=0.) continue; int at=int(bones[k]+.5)*3; row0+=texelFetch(uRows,ivec2(at,0),0)*share; row1+=texelFetch(uRows,ivec2(at+1,0),0)*share; row2+=texelFetch(uRows,ivec2(at+2,0),0)*share; } }
vec3 turnBy(vec3 v){ return vec3(dot(row0.xyz,v),dot(row1.xyz,v),dot(row2.xyz,v)); }
vec3 turnAbout(vec3 v,vec3 axis,float angle){ return mix(axis*dot(axis,v),v,cos(angle))+cross(axis,v)*sin(angle); }
vec3 shake(float n){ return fract(sin(vec3(n*127.1+3.,n*311.7+7.,n*74.7+1.))*43758.5)*2.-1.; }
void main(){
  findBones(); vec3 move=vec3(row0.w,row1.w,row2.w), heart=turnBy(aPiece.xyz)+move, at=turnBy(position)+move, part=at-heart, n=normalize(turnBy(normal)+1e-6); vec3 chance=shake(aPiece.w*9.+uTrait.z); float tall=uFoot.w, opens=uAge.y; bool isAiry=uTrait.x>3.5, isPlates=uTrait.x==2.; vThin=aThin; vRest=position/uRest.x; vDye=dye; vPiece=aPiece.w; if(uTrait.x==1.) part*=1.04+.28*aPiece.w; vFresh=0.; vGone=0.;
  if(uTrait.w>.5&&uRest.z<.5){
    /// Шматки йдуть чергою від першого осередку: у звіра від лап, у руки від кісточок.
    float order=clamp(abs(aPiece.y/uRest.x-uRest.y)/max(uRest.y,1.-uRest.y),0.,1.), wait=opens*(order*.5+aPiece.w*.14), t=clamp((uAge.x-wait)/(opens*.36),0.,1.), lift=t*t*(3.-2.*t);
    vec3 ring=normalize(vec3(chance.x,0.,chance.z)+1e-3), from=uFoot.xyz+ring*tall*(isAiry?.62:isPlates?.5+.4*abs(chance.y):.3+.25*abs(chance.y)); from.y+=isAiry?tall*.12*chance.y:-.12; float swirl=(1.-lift)*(isAiry?2.4:.7); vec3 away=mix(from,heart,lift)-uFoot.xyz; away.xz=vec2(away.x*cos(swirl)-away.z*sin(swirl),away.x*sin(swirl)+away.z*cos(swirl)); away.y+=sin(3.1416*t)*tall*(isAiry?.05:isPlates?.3:.16);
    vec3 axis=normalize(chance+vec3(.01,.2,.0)); float spin=(1.-lift)*(3.+3.*aPiece.w); part=turnAbout(part,axis,spin); n=turnAbout(n,axis,spin); part*=smoothstep(0.,.22,t); heart=uFoot.xyz+away; float locked=max(uAge.x-wait-opens*.36,0.); vFresh=t<1.?1.:exp(-locked*4.5); part*=1.+.16*exp(-locked*8.)*sin(locked*16.)*step(1.,t);
    /// Розпад: важке падає, лягає й вгрузає, решта розвіюється у фарбі.
    float f=max(${BREAK_SECONDS.toFixed(1)}-uAge.z-(1.-order)*.28-aPiece.w*.22,0.); if(f>0.&&!isAiry){ float low=uFoot.y+.03*tall, high=max(heart.y-low,.01), lands=(.6+sqrt(.36+19.6*high))/9.8, b=min(f,lands); heart+=ring*(.35+.5*aPiece.w)*tall*.5*(b+.2*(1.-exp(-(f-b)*6.))); heart.y+=.6*b-4.9*b*b; part=turnAbout(part,axis,b*(3.+4.*aPiece.w)); n=turnAbout(n,axis,b*(3.+4.*aPiece.w)); float goes=1.-smoothstep(0.,.45,uAge.z); heart.y-=goes*.12*tall; part*=1.-goes*(uTrait.x<.5?1.:.75); }
    at=heart+part;
  }
  vGone=1.-smoothstep(0.,uTrait.w>.5?1.1:.5,uAge.z); if(uTrait.w<.5||uRest.z>.5) vFresh=1.-smoothstep(0.,.5,uAge.x); if(uTrait.w>.5&&uRest.z>1.5) vFresh=1.-smoothstep(0.,1.,(uAge.x/opens-vRest.y*.55)/.45);
  if(isAiry){ float t=uNow*uTrait.w; at+=n*tall*.012*sin(at.y*7./tall+t*2.6+uTrait.z)+vec3(0.,vGone*vGone*tall*.18,0.); }
  vField=(at-uFoot.xyz)/tall;
  if(uRest.w>0.){ float low=smoothstep(uRest.w,0.,vRest.y), t=uNow*uTrait.w; at.xz+=low*tall*.05*vec2(sin(vField.y*11.+t*1.9),cos(vField.y*9.+t*1.6)); }
#ifdef SHELL
  /// Клапті здіймаються вгору, а не їжаться навсібіч.
  { float t=uNow*uTrait.w; bool isFire=uTrait.x<3.5; vec3 lick=texture(uNoise,vec3(vField.x*1.4,vField.y*.7-t*.4,vField.z*1.4)+uTrait.z).rgr; at+=(n*vec3(1.,.3,1.)*(isFire?.045:.035)+vec3((lick.x-.5)*.22,isFire?.03+.3*lick.y*lick.y:.02+.13*lick.y,(lick.y-.5)*.22-(isFire?0.:.05)))*uShell*tall; }
#endif
  vUp=at.y-uFoot.y; vWorld=at; vOut=n; gl_Position=projectionMatrix*viewMatrix*vec4(at,1.); }`;

const READ_BODY = /* glsl */ `precision highp sampler3D; ${COMMON_PARS} uniform sampler3D uNoise; uniform float uDaylight,uNow; uniform vec4 uFoot,uAge,uTrait,uRest; uniform vec3 uCore,uBody,uEdge,uDark; varying vec3 vWorld,vOut,vRest,vField; varying vec4 vDye; varying float vFresh,vGone,vUp,vPiece,vThin; ${GLOW_PARS}
float findSmoke(float detail){ return texture(uNoise,vRest*detail+vec3(uTrait.z,-uNow*uTrait.w*.1,uTrait.z*.7)).r; }
/// Повітряне тіло тане клаптями, а не рівною прозорістю.
float findCover(){ float melts=max(vGone,uTrait.w>.5&&uRest.z<.5?0.:vFresh), low=uRest.w>0.?smoothstep(uRest.w,.02,vRest.y):0., whole=1.-melts*1.5-low*1.15+(findSmoke(1.3)-.5)*(.9*step(.001,melts)+1.5*low); if(whole<=0.) discard; return smoothstep(0.,uTrait.w>.5&&uRest.z>1.5?.6:.25,whole); }`;
const DEPTH_ONLY = `${READ_BODY} void main(){ findCover(); gl_FragColor=vec4(0.); }`;

const PAINT_EYE = /* glsl */ `
/// Райдужка з волокон, зіниця-щілина й мокрий білок.
vec3 paintEye(vec3 at){ vec3 way=normalize(at-vec3(0.,.5,0.)); float away=acos(clamp(way.z,-1.,1.)), turn=atan(way.y,way.x); float fibre=texture(uNoise,vec3(cos(turn)*1.4,sin(turn)*1.4,away*.6)).g; vec3 white=mix(uCore,uBody,.25)*(.55+.25*smoothstep(1.4,.4,away)); vec3 vein=mix(white,uDark*.6+vec3(.12,.01,.01),smoothstep(.62,.7,texture(uNoise,way*1.7).r)*.5); vec3 iris=mix(uEdge,uDark,smoothstep(.2,.52,away)*.7)*(.35+1.3*fibre); vec3 tone=mix(iris,vein,smoothstep(.5,.56,away)); tone*=1.-.7*smoothstep(.06,.0,abs(away-.53)); float slit=smoothstep(.02,.05,length(vec2(way.x*2.6,way.y*.75))-.2); tone*=.45+.55*smoothstep(.75,.1,way.y); return tone*slit; }`;

const SOLID = /* glsl */ `${READ_BODY}${PAINT_EYE}
void main(){
  float melts=0.; if(uTrait.w<.5||uRest.z>1.5){ float whole=findCover(); float grain=uRest.z>1.5?fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.0058)))):.5; if(whole<max(grain,.02)) discard; melts=1.-smoothstep(.5,1.,whole); }
  bool isStone=uTrait.x==1., isPlates=uTrait.x==2., isFire=uTrait.x==3., isBall=vDye.w>3.5, isEye=!isBall&&vDye.w>2.01, isWet=!isBall&&!isEye&&vDye.w>1.01; float toned=isWet?vDye.w-1.:min(vDye.w,1.); vec3 eye=normalize(cameraPosition-vWorld), hard=normalize(cross(dFdx(vWorld),dFdy(vWorld))), n=normalize(vOut); bool isInner=dot(n,eye)<0.; if(dot(hard,eye)<0.) hard=-hard; if(isInner) n=-n;
  float scale=clamp(uFoot.w,.6,2.4); vec3 spot=vRest*scale*1.3+uTrait.z; vec2 grain=texture(uNoise,spot).rg, fine=texture(uNoise,spot*4.1).rg; vec3 pigment; float gleam=0., shine=0.;
  if(isStone){ n=normalize(mix(n,hard,.55)+(vec3(grain.x,fine.x,fine.y)-.45)*.6); float bed=texture(uNoise,spot*vec3(.5,2.6,.5)).r, crack=1.-smoothstep(.0,.045,abs(texture(uNoise,spot*.9+.31).r-.48)); pigment=mix(uDark,uBody,.5+.5*smoothstep(.3,.7,grain.x*.6+fine.x*.4))*(.85+.3*smoothstep(.35,.65,bed))*(1.-.6*crack)*(.78+.44*vPiece); pigment=mix(pigment,uEdge*.8,smoothstep(.55,.75,fine.y)*.3*max(n.y,0.)); gleam=crack*uTrait.y*(.25+1.5*vFresh); }
  else if(isPlates){
    /// Плити: тесаний камінь і кований метал, а між ними темний остов, що жевріє.
    bool isMetal=vDye.x>.5, isFrame=vDye.y>.5; n=normalize(hard+(vec3(grain.x,fine.x,fine.y)-.45)*(isMetal?.1:.24)); float bed=texture(uNoise,spot*vec3(.6,2.2,.6)).r, worn=smoothstep(.5,.72,fine.x*.6+grain.y*.4);
    pigment=isMetal?mix(uEdge*.3,uEdge*.5,smoothstep(.3,.7,bed)):mix(uDark,uBody,.7+.28*smoothstep(.3,.7,grain.x*.6+fine.x*.4))*(.75+.4*vPiece); pigment=mix(pigment,pigment*1.45+.02,worn*(isMetal?.25:.4));
    if(isMetal) shine=1.;
    if(isFrame){ pigment=uDark*.35; gleam=uTrait.y*(.1+.26*smoothstep(.35,.65,texture(uNoise,spot*.8+vec3(0.,uNow*uTrait.w*.05,0.)).r))*(1.+.7*vFresh)*(1.-vGone); }
  }
  else if(isFire){ float seam=texture(uNoise,spot*.75+vec3(0.,-uNow*uTrait.w*.03,.31)).r, crack=1.-smoothstep(.01,.075,abs(seam-.49)), ember=smoothstep(.55,.75,fine.y*.5+grain.x*.5); n=normalize(n+(vec3(grain.x,fine.x,fine.y)-.45)*.9); pigment=mix(uDark*.18,uDark*.55,fine.x); gleam=(crack*.9+ember*.35)*(.6+.4*sin(uNow*uTrait.w*3.+seam*20.))*(1.-.8*vGone); }
  else { float fur=texture(uNoise,spot*vec3(7.,2.2,3.)).g, clump=smoothstep(.3,.7,texture(uNoise,spot*vec3(1.9,.8,1.5)+fur*.05).r); n=normalize(n+(vec3(fine.x,fur,fine.y)-.45)*.5+(vec3(grain.x,clump,grain.y)-.45)*.5); vec3 coat=mix(uBody,uEdge,vDye.z*.8); coat=mix(coat,uDark,vDye.y*.9); coat=mix(coat,uCore*.85,vDye.x*.75); if(isWet) n=normalize(normalize(vOut)*sign(dot(vOut,eye))+(vec3(fine.x,grain.y,fine.y)-.45)*.22); pigment=coat*(.5+.85*toned)*(isWet?.7+.5*grain.x:.68+.45*fur+.18*clump)*(.72+.28*smoothstep(-.5,.5,n.y)); }
  if(isBall) pigment=paintEye(vRest);
  vec4 lit=readLight(vWorld+n*.3); vec3 air=uAmbient*.9*mix(.3,1.,lit.a)+uFogNear*.8*lit.a; float shaded=mix(.55,1.,smoothstep(0.,.3*scale,vUp+max(n.y,0.)*.2)); vec3 shade=air*(.42+.4*max(n.y,0.)+.3*max(dot(n,normalize(vec3(.55,.62,.45))),0.))+lit.rgb*(.5+.8*max(n.y*.4+.5,0.))+uFogSun*max(dot(n,uSunWay),0.)*lit.a; if(isStone) shade*=.55+1.15*smoothstep(-.15,.85,dot(normalize(mix(normalize(vOut),n,.4)),normalize(vec3(.5,.7,.35)))); vec3 seen=pigment*shade*shaded;
  float rim=pow(1.-clamp(dot(n,eye),0.,1.),3.); seen+=pigment*(air+lit.rgb)*rim*.5; if(isBall||isWet) seen+=(uFogSun*lit.a+lit.rgb+air)*pow(max(dot(reflect(-eye,n),normalize(vec3(.3,.8,.5))),0.),isWet?14.:50.)*(isWet?.55:.9);
  if(shine>0.){ float hit=max(dot(reflect(-eye,n),normalize(vec3(.3,.8,.5))),0.); seen+=(uFogSun*lit.a+lit.rgb+air)*vec3(.95,.97,1.)*(.12*hit*hit+.75*pow(hit,14.)+.3*rim); }
  /// Поки тіло густішає, крізь зріз видно туман у ньому, а не порожню оболонку.
  if(isInner&&uRest.z>1.5&&max(vFresh,vGone)>.01) seen=mix(uBody,uCore,.4)*(air*.5+uTrait.y*uTrait.w*.25);
  seen+=mix(uBody,uCore,.6)*melts*uTrait.y*uTrait.w; if(isEye) seen=uCore*(.5+uTrait.y); if(isFire) seen+=liftGlow(mix(uEdge,uBody,.6)*gleam*1.5); else seen+=liftGlow(uCore*gleam+mix(uEdge,uCore,.5)*(isStone||isPlates?0.:vFresh*vFresh*uTrait.y*.8));
  gl_FragColor=vec4(applyFog(seen,vWorld,cameraPosition,lit.a),1.); }`;

const AIRY = /* glsl */ `${READ_BODY}${PAINT_EYE}
void main(){
  float whole=findCover(); bool isSpirit=uTrait.x==5., isVeil=uTrait.x==6., isWisp=uTrait.x>6.5, isBall=vDye.w>3.5, isEye=!isBall&&vDye.w>2.01; vec3 eye=normalize(cameraPosition-vWorld), n=normalize(vOut); if(dot(n,eye)<0.) n=-n; float facing=dot(n,eye), smoke=isVeil?findSmoke(1.1)*.8+findSmoke(3.4)*.2:findSmoke(1.7)*.6+findSmoke(4.6)*.4; n=normalize(n+(smoke-.5)*(isVeil?.3:.7));
  float rim=pow(1.-clamp(dot(n,eye),0.,1.),2.), sky=n.y*.5+.5, key=max(dot(n,normalize(vec3(.35,.8,.45))),0.), shade=.5+.7*(vDye.w>1.01&&vDye.w<2.01?vDye.w-1.:min(vDye.w,1.)); vec4 lit=readLight(vWorld+n*.3); vec3 air=uAmbient*.9*mix(.3,1.,lit.a)+uFogNear*.8*lit.a+lit.rgb+uFogSun*lit.a*.4; vec3 tone; float cover;
  if(isSpirit){ float marks=.5*vDye.x+.35*vDye.z; tone=mix(uDark,uBody,.25+.6*smoothstep(.3,.7,smoke))*shade*(air*.5+.16+.3*key)+mix(uBody,uCore,marks)*(.1+.22*sky)*shade+mix(uEdge,uCore,.5)*(rim*(.18+.7*uTrait.y)+vFresh*vFresh*.5*uTrait.y); cover=.68+.3*rim-.2*smoothstep(.5,.75,smoke); }
  else { float fray=smoothstep(.3,.68,smoke); tone=mix(uDark,uBody,.14+.7*fray*(.3+.6*key))*shade*(air*(.45+.6*sky)+.06)+uEdge*(rim*(.06+.5*uTrait.y)+vFresh*vFresh*.35*uTrait.y); cover=.98-.12*(1.-fray)*(1.-rim);
    /// Крізь перетинки видно, а хребет і краї крил густі.
    if(isVeil){ tone=mix(uDark,uBody,.2+.75*key+.12*(fray-.5))*(air*(.5+.6*sky)+.05)+mix(uBody,uCore,.4)*rim*air*.55; cover=clamp(mix(.72+.24*key,.34,vThin)+(fray-.5)*.16+rim*.45,.1,.97); } }
  /// Світло живе всередині: найясніше там, де тіло найтовще, а обрис тане в повітрі.
  if(isWisp){ float deep=smoothstep(.1,.95,facing), drift=smoothstep(.25,.75,smoke), heart=smoothstep(.8,0.,length(vRest-vec3(0.,.55,.15)))*(.85+.15*sin(uNow*uTrait.w*2.)); tone=mix(uEdge,uBody,deep)*(air*.45+.08)*shade+mix(uBody,uCore,heart)*deep*(.12+3.*heart*uTrait.y)*(.85+.3*drift)+uCore*.3*vDye.x; cover=smoothstep(0.,.8,facing)*(.2+.08*drift+.3*heart); }
  if(isBall){ tone=paintEye(vRest)*(air*.7+.3+uTrait.y*.5); cover=.98; } if(isEye){ tone=uCore*(.35+.5*uTrait.y); cover=1.; } if(isSpirit||isWisp) tone=liftGlow(tone);
  gl_FragColor=vec4(tone,1.)*cover*whole; }`;

const SHELL = /* glsl */ `${READ_BODY} uniform float uShell;
void main(){
  float whole=findCover(); if(vDye.w>2.5) discard; float t=uNow*uTrait.w; bool isFire=uTrait.x<3.5; float pace=isFire?1.:.3;
  vec2 big=texture(uNoise,vField*vec3(1.9,.8,1.9)+vec3(uTrait.z,-t*.5*pace,uTrait.z)).rg, fine=texture(uNoise,vField*vec3(4.8,1.8,4.8)+vec3(0.,-t*1.05*pace,uTrait.z)).rg; float heat=smoothstep(.3,.7,big.r*.55+fine.r*.45), cut=heat-(isFire?.2+.8*uShell:uShell); if(cut<=0.) discard; vec3 out1=normalize(vOut); float turned=smoothstep(.04,.42,abs(dot(out1,normalize(cameraPosition-vWorld))));
  if(isFire){ vec3 tone=mix(uEdge*.4,uBody*.75,smoothstep(.02,.4,cut)); tone=mix(tone,uCore*1.35,smoothstep(.38,.74,cut)*(1.-uShell)); float cover=smoothstep(0.,.2,cut)*mix(.6,.42,uShell)*whole*mix(.12,1.,turned); gl_FragColor=vec4(liftGlow(tone)*cover,cover*.8); return; }
  vec4 lit=readLight(vWorld); vec3 air=uAmbient*.9*mix(.3,1.,lit.a)+uFogNear*.8*lit.a+lit.rgb+uFogSun*lit.a*.3; float cover=smoothstep(0.,.35,cut)*mix(.42,.2,uShell)*(1.-.75*vThin)*(uTrait.x>6.5?.3:uTrait.x>5.5?.55:1.)*(1.-vGone)*mix(.2,1.,turned); if(cover<.004) discard; gl_FragColor=vec4((uTrait.x>6.5?mix(uBody,uCore,fine.g)*(air*.5+.3):mix(uDark,uBody,.2+.6*fine.g)*air)*cover,cover); }`;

/// Дві сховані постаті, тверда й повітряна: їхні програми збираються разом зі сценою, а не посеред показу.
export function buildBodySamples(shared: Record<string, IUniform>) {
  const { facts, shape } = buildEye();
  const palette: EffectPalette = { core: "#ffffff", body: "#ffffff", edge: "#ffffff", dark: "#000000" };
  const root = new Group();
  const samples = (["hide", "veil"] as const).map((matter) => new BodyFigure(shape, buildPose("eye", facts, 1, () => 0, 0), { matter, glow: 0, palette, seed: 0, tall: 1, height: 1, startsAt: 0, gathers: "pieces", hem: 0, isCalm: true }, shared));
  root.visible = false;
  root.add(...samples.map((sample) => sample.root));
  return { root, dispose: () => { root.removeFromParent(); samples.forEach((sample) => sample.dispose()); shape.dispose(); } };
}
