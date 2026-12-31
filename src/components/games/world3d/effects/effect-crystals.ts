import { CustomBlending, LatheGeometry, OneFactor, OneMinusSrcAlphaFactor, Vector2, type Data3DTexture, type Vector3 } from "three";
import { COLOR_PARS, DEPTH_PARS, type SceneDepth } from "./scene-depth";
import { COMMON_PARS, type SharedUniforms } from "../world-material";
import type { CrystalMatter } from "@/rules/world3d/spells/effect-steps";
import type { EffectClock } from "./effect-clock";
import { InstancedLayer, type Four } from "./instanced-layer";

const CAPACITY = 480;
/// Порядок збігається з номерами у FRAGMENT.
const MATTERS: readonly CrystalMatter[] = ["ice", "stone", "molten"];
export const BREAKS_AT = 0.93;
const RIME_RING = 2.3;
const RESTS: Four = [0, 0, 0, 0];
/// Край паморозі у ширинах кристала: кільце, рваний кут (до 1.3) і глибина (до 1.25) з VERTEX.
export const RIME_REACH = RIME_RING * 1.3 * 1.25;
export type Crystal = { at: Vector3; way: Vector3; bornAt: number; lasts: number; width: number; height: number; seed: number; matter?: CrystalMatter; breaks?: boolean; drop?: Four };

/// Гранчастий лід, що проростає з поверхні й осідає: справжня геометрія, тож має силует і перекривається тілами.
export class EffectCrystals extends InstancedLayer<"iFrom" | "iWay" | "iLook" | "iDrop"> {
  /// Нижнє кільце — намерзла на камінь паморозь: шейдер рве її шумом, тож кристал росте з каменю, а не стоїть на ньому.
  constructor(clock: EffectClock, shared: SharedUniforms, depth: SceneDepth, noise: Data3DTexture) {
    const shape = new LatheGeometry([new Vector2(RIME_RING, -0.02), new Vector2(1, 0.1), new Vector2(0.8, 0.66), new Vector2(0.001, 1)], 6).toNonIndexed();
    super(CAPACITY, ["iFrom", "iWay", "iLook", "iDrop"], [{ shape, order: 6, depthWrite: true, side: 2, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, uniforms: { ...shared, ...depth.uniforms, uNoise: { value: noise }, uNow: clock.now }, vertexShader: VERTEX, fragmentShader: `${depth.hasColor ? "#define SHOWN\n" : ""}${FRAGMENT}` }]);
  }

  grow({ at, way, bornAt, lasts, width, height, seed, matter = "ice", breaks, drop = RESTS }: Crystal) {
    this.add({ iFrom: [at.x, at.y, at.z, bornAt], iWay: [way.x, way.y, way.z, lasts], iLook: [width, height, seed, MATTERS.indexOf(matter) + (breaks ? 4 : 0)], iDrop: drop });
  }
}

const VERTEX = /* glsl */ `uniform float uNow; attribute vec4 iFrom,iWay,iLook,iDrop; varying vec3 vWorld,vRound; varying vec2 vGrid; varying float vRise,vLeft,vSeed,vWide,vMatter;
float roll(float at){ return fract(sin(at*127.1+iLook.z*311.7)*43758.5453); }
void main(){
  float age=uNow-iFrom.w; float life=age/iWay.w; if(age<0.||life>=1.||iWay.w<=0.){ gl_Position=vec4(2.,2.,2.,1.); return; }
  float falls=iDrop.w>0.?clamp(age/iDrop.w,0.,1.):1.; float ahead=1.-falls*falls*(1.8-.8*falls); float grown=iDrop.w>0.?1.:1.-exp(-age*13.)*cos(age*17.); float breaks=step(3.5,iLook.w); vMatter=iLook.w-breaks*4.; float left=1.-smoothstep(mix(.62,.9,breaks),1.,life);
  vec3 up=normalize(iWay.xyz); vec3 side=normalize(cross(up,abs(up.y)>.95?vec3(1.,0.,0.):vec3(0.,1.,0.))); vec3 front=cross(side,up); float c=cos(iLook.z*6.28), s=sin(iLook.z*6.28); mat3 frame=mat3(side*c+front*s,up,front*c-side*s);
  vec3 size=vec3(iLook.x,iLook.y*grown*mix(.25,1.,left),iLook.x*mix(.8,1.25,fract(iLook.z*7.)))*vec3(min(grown,1.)*mix(.5,1.,left),1.,min(grown,1.)*mix(.5,1.,left));
  float corner=mod(floor(uv.x*6.+.5),6.); float tip=step(.9,uv.y); vec3 cut=position; cut.xz*=mix(.58,1.3,roll(corner)); cut.y*=mix(1.,mix(.62,1.12,roll(corner+9.)),step(.4,uv.y)*(1.-tip)); cut.xz+=tip*(vec2(roll(21.),roll(22.))-.5)*.7;
  /// Камінь — не вістря: присадкувата брила з рваними боками й тупим верхом, кожна з власним нахилом.
  if(vMatter>.5){ float ring=floor(uv.y*3.+.5); float girth=ring<.5?.75:ring<1.5?1.15:ring<2.5?.9:0.; cut.xz=normalize(position.xz)*girth*mix(.55,1.35,roll(corner+ring*6.))+tip*(vec2(roll(21.),roll(22.))-.5)*.6; cut.y=ring<.5?0.:ring<1.5?mix(.15,.5,roll(corner+31.)):mix(.6,1.,roll(corner*(1.-tip)+43.));
    size=vec3(.42*size.x/iLook.x,.7*grown*mix(.25,1.,left),.42*size.z/iLook.x)*iLook.y*(vMatter>1.5?.6:1.); up=normalize(up+vec3(roll(51.)-.5,0.,roll(52.)-.5)*1.3); side=normalize(cross(up,abs(up.y)>.95?vec3(1.,0.,0.):vec3(0.,1.,0.))); front=cross(side,up); frame=mat3(side*c+front*s,up,front*c-side*s); }
  float foot=1.-step(.1,uv.y); vec3 spread=frame*(cut*size); if(foot>.5&&up.y>.5&&falls>=1.) spread.y=.012; float spin=ahead*6.; spread=spread*cos(spin)+cross(side,spread)*sin(spin)+side*dot(side,spread)*(1.-cos(spin)); vWorld=iFrom.xyz+spread+iDrop.xyz*ahead; vRound=frame*normalize(vec3(cut.x,.3+tip,cut.z)); vWide=iLook.x; vGrid=vec2(uv.x*6.,foot); vRise=max(cut.y,0.); vLeft=left; vSeed=iLook.z; gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.); }`;

/// Лід видно з того, що він робить зі світлом: заломлена сцена, каламутна серцевина, прозорий кінчик. Злам між гранями лише заокруглений, без лінії.
const FRAGMENT = /* glsl */ `precision highp sampler3D; ${COMMON_PARS}${DEPTH_PARS}${COLOR_PARS} uniform float uNow; uniform sampler3D uNoise; varying vec3 vWorld,vRound; varying vec2 vGrid; varying float vRise,vLeft,vSeed,vWide,vMatter;
/// Камінь глухий і матовий; розпечена порода чорна, а в тріщинах і на вістрі світиться.
vec4 paintRock(vec3 n, vec2 grain, vec2 inner, vec3 air, float sunlit, float corner){
  float facet=.18+.9*max(dot(n,uSunWay),0.)*sunlit+.75*max(n.y,0.)+.3*max(dot(n,normalize(vec3(.55,.3,.45))),0.); vec2 pit=texture(uNoise,vWorld*3.6+vSeed*5.).rg; vec3 rock=mix(vec3(.11,.1,.088),vec3(.3,.27,.23),smoothstep(.3,.7,grain.x*.65+pit.x*.35))*(air*facet+.02); float crack=smoothstep(.035,0.,abs(inner.x-.5));
  /// Жар лише по рваних ребрах і в тонких тріщинах: суцільне світіння робило з уламка помаранчевий кубик.
  vec3 heat=vec3(1.5,.3,.025)*(crack*.8+smoothstep(.09,0.,corner)*smoothstep(.45,.7,grain.y)+.25*smoothstep(.16,0.,vRise))*(.7+.3*sin(uNow*9.+vSeed*40.)); if(vMatter>1.5) rock=rock*.2+heat*smoothstep(0.,.9,vLeft);
  float cover=smoothstep(0.,.25,vLeft); return vec4(rock*cover,cover);
}
#ifdef SHOWN
const float WARM=.65, GLINT=2.5;
#else
const float WARM=.95, GLINT=.35;
#endif
vec3 findLamp(vec4 lit){ vec3 air=uAmbient*.9*mix(.25,1.,lit.a)+uFogNear*.7*lit.a+lit.rgb*1.3; return mix(vec3(dot(air,vec3(.3,.5,.2))),air,WARM); }
float findLeft(){ float foot=clamp(vGrid.y,0.,1.); vec2 frost=texture(uNoise,vWorld*2.3+vSeed).rg; return smoothstep(0.,.25,vLeft)*smoothstep(foot*.72-.12,foot*.72+.1,frost.x*.55+frost.y*.45); }
void main(){
  /// Паморозь довкола кристала — те саме мереживо, що й на бруківці, й рідшає назовні: суцільне кільце лягало пласкою плямою.
  if(vGrid.y>.001) if(vMatter<.5){ float left=findLeft(); if(left<.02) discard; float foot=clamp(vGrid.y,0.,1.); vec4 lit=readLight(vWorld+vec3(0.,.25,0.)); vec3 lamp=findLamp(lit); vec2 lace=texture(uNoise,vec3(vWorld.x*2.2+vWorld.z*.9,vWorld.y*2.6,vWorld.z*2.2-vWorld.x*.9)).rg; float spike=smoothstep(.35,.85,pow(1.-abs(lace.r*2.-1.),3.)*.7+lace.g*.55); float cover=left*(1.-foot)*(.1+.62*spike); if(cover<.02) discard; gl_FragColor=vec4(mix(vec3(.5,.74,.9),vec3(.9,.97,1.),spike)*(lamp*1.05+.01)*cover,cover); return; }
  vec3 eye=normalize(cameraPosition-vWorld); vec2 grain=texture(uNoise,vWorld*.9+vSeed).rg; vec3 n=normalize(cross(dFdx(vWorld),dFdy(vWorld))); if(dot(n,eye)<0.) n=-n; vec3 hard=n; float corner=abs(fract(vGrid.x+.5)-.5); n=normalize(mix(n,normalize(vRound),smoothstep(.05+.3*grain.y,0.,corner)*.75)+(grain.x-.5)*.12); float facing=min(abs(dot(n,eye)),1.);
  vec4 lit=readLight(vWorld+n*.25); vec3 air=uAmbient*.9*mix(.25,1.,lit.a)+uFogNear*.7*lit.a+lit.rgb*1.3; 
  vec3 lamp=findLamp(lit); float shade=.5+.72*max(dot(n,normalize(vec3(.55,.62,.45))),0.); vec3 bent=refract(-eye,n,.76);
  vec2 inner=texture(uNoise,(vWorld+bent*vWide*1.6)*.7+vSeed*3.).rg; float rimed=smoothstep(.2+.25*grain.y,0.,vRise); float thick=facing*(1.-smoothstep(.35,1.05,vRise)); float milk=clamp(smoothstep(.5,-.05,vRise)*.75+smoothstep(.3,.78,inner.x)*thick*.6+smoothstep(.6,.75,inner.y)*.18+rimed*.5,0.,.96);
  float mirror=.03+.6*pow(1.-facing,4.); vec3 back=reflect(-eye,n); float sun=pow(max(dot(back,uSunWay),0.),60.)*lit.a; float sheen=pow(max(dot(back,normalize(vec3(.25,.9,.15))),0.),14.);
  /// Тонкий край і кінчик просвічують холодним: без цього лід на інеї читається камінням.
  vec3 glow=vec3(.1,.5,.85)*(lamp*.8+.008)*(1.-rimed)*(.7*pow(1.-facing,2.)+.45*smoothstep(.45,1.,vRise));
  vec3 snow=mix(vec3(.26,.56,.86),vec3(.84,.95,1.),smoothstep(.5,1.15,shade))*(lamp*shade+.008); vec3 shine=vec3(.8,.93,1.)*(lamp*.95+.01)*(1.-rimed)*(mirror+sheen*.55)+uFogSun*sun*GLINT+glow; float left=findLeft();
  if(vMatter>.5){ gl_FragColor=paintRock(normalize(hard+vec3(grain.x-.5,grain.y-.5,inner.x-.5)*.22),grain,inner,air,lit.a,corner); if(gl_FragColor.a<.02) discard; return; }
  if(left<.02) discard;
#ifdef SHOWN
  vec2 metre=vec2(uSceneLens.z/uSceneLens.w,1.)/max(distance(cameraPosition,vWorld),.5); vec2 at=clamp(gl_FragCoord.xy*uSceneLens.zw+(mat3(viewMatrix)*(bent+eye)).xy*vWide*(.5+thick)*metre*2.2,.002,.998);
  /// Товстий лід розмиває те, що за ним: інакше шви бруківки малюють на гранях чіткі хвилі.
  vec2 blur=metre*(.02+.09*thick), turned=vec2(blur.x,-blur.y);
  vec3 through=(texture(uSceneColor,at+blur).rgb+texture(uSceneColor,at-blur).rgb+texture(uSceneColor,at+turned).rgb+texture(uSceneColor,at-turned).rgb)*.25*mix(vec3(.62,.86,1.),vec3(.07,.34,.66),thick)+vec3(.02,.13,.26)*lamp*(.4+thick);
  gl_FragColor=vec4((mix(through*shade,snow,milk*.85)*(1.-mirror)+shine)*left,left);
#else
  /// Без знімка сцени заломлення замінює темна глибина льоду. Злам світліє плямами, а не лінією: рівна риска робить із льоду креслення.
  float cover=clamp(.68+milk*.25+mirror*.3,0.,.96)*left; vec3 depths=mix(vec3(.03,.17,.33),vec3(.12,.42,.62),grain.x)*(lamp*.95+.006); float chip=smoothstep(.02+.2*smoothstep(.42,.6,grain.y),0.,corner)*smoothstep(.42,.6,inner.x); gl_FragColor=vec4((mix(depths,snow*.9,clamp(milk*.55+smoothstep(.1,.8,n.y)*.35+chip*.22,0.,1.))*(1.-mirror)+shine)*cover,cover);
#endif
}`;
