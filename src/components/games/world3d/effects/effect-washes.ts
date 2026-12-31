import { BackSide, BoxGeometry, Color, CustomBlending, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, Vector4, type Vector3, type Data3DTexture, type DataTexture } from "three";
import type { EffectPalette, WashStep } from "@/rules/world3d/spells/effect-steps";
import type { SpellVolume } from "@/rules/world3d/volumes";
import { findFieldReach, findZoneBound, READ_REACH, READ_ZONE, createWallUniform, writeZone } from "../spell-field";
import { COMMON_PARS, type SharedUniforms } from "../world-material";
import { READ_EDGE } from "./cloud-edge";
import { READ_FRONT, type EffectClock } from "./effect-clock";
import { createBodiesUniform, READ_BODIES, writeBodies } from "./near-bodies";
import { COLOR_PARS, DEPTH_PARS, type SceneDepth } from "./scene-depth";

const CAPACITY = 8;
const LOOKS: Record<WashStep["look"], number> = { scorch: 0, frost: 1, light: 2, ring: 3, roots: 4, slick: 5, blown: 6, pool: 7, maze: 8, cracks: 9, dust: 10 };
const FOOT = 0.3048;
/// Розломи поза лінією не тягнуться далі: коробка й шейдер рахують лише цю пляму.
const CRACK_SPAN = 2.6;
/// На стільки метрів слід виходить за межу; те саме рахує шейдер.
const findSpill = (look: WashStep["look"], size: number) => (look === "light" ? Math.min(0.5, size * 0.11) : look === "scorch" || look === "frost" ? size * 0.06 : 0);
/// hold — сила сліду, якою керує сцена: такий стоїть, доки його не сховають.
export type WashShot = { look: WashStep["look"]; at: Vector3; volume: SpellVolume | null; meters: number; reach: DataTexture; palette: EffectPalette; bornAt: number; lasts: number; seed: number; opens: number; hold?: number };

/// Слід на самих поверхнях: кіптява, іній, світло. Лягає на підлогу, стіни й сходи за глибиною кадру.
export class EffectWashes {
  readonly meshes: Mesh<BoxGeometry, ShaderMaterial>[];
  private readonly geometry = new BoxGeometry(2, 2, 2);
  owner = 0;
  private next = 0;

  constructor(shared: SharedUniforms, private readonly clock: EffectClock, depth: SceneDepth, noise: Data3DTexture, isCalm: boolean, capacity = CAPACITY) {
    this.meshes = Array.from({ length: capacity }, () => {
      const mesh = new Mesh(this.geometry, new ShaderMaterial({
        transparent: true, depthWrite: false, depthTest: false, side: BackSide, defines: { BISECT: depth.hasColor ? 5 : 4, FLOW: isCalm ? "0." : "1.", ...(depth.hasColor ? { SHOWN: 1 } : {}) }, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
        uniforms: { ...shared, ...depth.uniforms, uNow: clock.now, uNoise: { value: noise }, uTimes: { value: new Vector4() }, uPlace: { value: new Vector4() }, uAim: { value: new Vector4() }, uSide: { value: new Vector4() }, uZoneWall: createWallUniform(), uLook: { value: 0 }, uHold: { value: -1 }, uBodies: createBodiesUniform(), uFar: { value: 1 }, uReach: { value: null }, uCore: { value: new Color() }, uBody: { value: new Color() }, uEdge: { value: new Color() }, uDark: { value: new Color() } },
        vertexShader: "varying vec3 vWorld; void main(){ vWorld=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.); }",
        fragmentShader: FRAGMENT,
      }));
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.renderOrder = 5;
      return mesh;
    });
  }

  show(shot: WashShot) {
    const free = this.meshes.findIndex(({ visible }) => !visible);
    const index = free < 0 ? this.next : free;
    const mesh = this.meshes[index];
    this.next = (index + 1) % this.meshes.length;
    const { uniforms } = mesh.material;
    const size = shot.volume ? shot.volume.sizeFeet * FOOT : shot.meters;
    const { center, radius } = shot.volume ? findZoneBound(shot.volume) : { center: shot.at, radius: size };
    if (shot.volume) writeZone(uniforms.uAim.value, uniforms.uSide.value, shot.volume, uniforms.uZoneWall.value);
    else uniforms.uAim.value.set(0, 1, 0, 1);
    uniforms.uTimes.value.set(shot.bornAt, shot.lasts, shot.opens, shot.seed);
    uniforms.uPlace.value.set(...shot.at.toArray(), size);
    uniforms.uHold.value = shot.hold ?? -1;
    uniforms.uLook.value = LOOKS[shot.look];
    uniforms.uFar.value = shot.volume ? findFieldReach(shot.volume) : size;
    uniforms.uReach.value = shot.reach;
    uniforms.uCore.value.set(shot.palette.core);
    uniforms.uBody.value.set(shot.palette.body);
    uniforms.uEdge.value.set(shot.palette.edge);
    uniforms.uDark.value.set(shot.palette.dark);
    const isPatch = shot.look === "cracks" && shot.volume?.shape !== "line";
    mesh.position.copy(isPatch ? shot.at : center);
    mesh.scale.setScalar(isPatch ? Math.min(size, CRACK_SPAN) * 1.1 : radius * 1.02 + findSpill(shot.look, size));
    Object.assign(mesh.userData, { until: shot.bornAt + shot.lasts, reach: shot.reach, owner: this.owner });
    mesh.visible = true;
  }

  /// На одязі слід лежить лише зверху й тонко: інакше іній читається як камуфляж.
  coat(figures: Parameters<typeof writeBodies>[2]) {
    for (const mesh of this.meshes) if (mesh.visible) writeBodies(mesh.material.uniforms.uBodies.value, mesh.position, figures);
  }

  /// Межа аури йде за героєм разом зі своєю мірою досяжності.
  move(reach: DataTexture, at: Vector3, shown: DataTexture) {
    for (const mesh of this.meshes) {
      if (!mesh.visible || mesh.userData.reach !== reach) continue;
      const { uPlace } = mesh.material.uniforms;
      mesh.position.x += at.x - uPlace.value.x;
      mesh.position.y += at.y - uPlace.value.y;
      mesh.position.z += at.z - uPlace.value.z;
      uPlace.value.setX(at.x).setY(at.y).setZ(at.z);
      mesh.material.uniforms.uReach.value = shown;
    }
  }

  hold(reach: DataTexture, amount: number) {
    this.meshes.forEach((mesh) => { if (mesh.userData.reach === reach) mesh.material.uniforms.uHold.value = amount; });
  }

  hide(reach: DataTexture) {
    this.meshes.forEach((mesh) => { if (mesh.userData.reach === reach) mesh.visible = false; });
  }

  erase(owner: number) {
    this.meshes.forEach((mesh) => { if (mesh.userData.owner === owner) mesh.visible = false; });
  }

  update() {
    for (const mesh of this.meshes) if (mesh.visible && mesh.userData.until < this.clock.now.value) mesh.visible = false;
  }

  clear() {
    this.meshes.forEach((mesh) => { mesh.visible = false; });
  }

  dispose() {
    this.meshes.forEach((mesh) => mesh.material.dispose());
    this.geometry.dispose();
  }
}

const FRAGMENT = /* glsl */ `${COMMON_PARS}${DEPTH_PARS}${COLOR_PARS}${READ_REACH}${READ_ZONE}${READ_FRONT}${READ_EDGE}${READ_BODIES}
uniform mat4 projectionMatrix; uniform float uDaylight,uNow,uFar,uHold; uniform int uLook; uniform highp sampler3D uNoise; uniform vec4 uTimes,uPlace,uAim,uSide; uniform highp sampler2D uReach; uniform vec3 uCore,uBody,uEdge,uDark; varying vec3 vWorld;
/// Наскільки камінь тут темніший за сусідній: у швах і вибоїнах паморозь лягає першою.
float findSeam(float far){
#ifdef SHOWN
  vec2 pixel=gl_FragCoord.xy*uSceneLens.zw; vec2 step2=max(vec2(.05)*projectionMatrix[1][1]*.5/far*vec2(uSceneLens.z/uSceneLens.w,1.),uSceneLens.zw*1.5); vec3 lum=vec3(.3,.5,.2); float here=dot(texture(uSceneColor,pixel).rgb,lum); float round=0.;
  for(int i=0;i<6;i++){ float turn=float(i)*1.0472+.4; round+=dot(texture(uSceneColor,pixel+vec2(cos(turn),sin(turn))*step2).rgb,lum); } round/=6.; return smoothstep(.02,.4,(round-here)/max(round,.0005));
#else
  return 0.;
#endif
}
/// Іній на стоячій грані росте голками від ребер, стиків і щілин; середина лишається майже чистою. Ребро видно з глибини кадру: за ним далі, у стику — ближче.
bool isBrink(vec3 spot){
  vec4 seen=projectionMatrix*viewMatrix*vec4(spot,1.); vec2 at=seen.xy/seen.w*.5+.5; if(any(lessThan(at,vec2(0.)))||any(greaterThan(at,vec2(1.)))) return false; float gap=readSceneFar(at/uSceneLens.zw)-seen.w; float slack=.016+.005*seen.w; return gap>slack||(gap<-slack&&gap>-.45);
}
/// Повертає товщину голки й світлу жилку в ній. Доріжки голок беремо з координат світу, а не з нормалі: вона тремтить від пікселя до пікселя й різала край на смужки.
vec2 findNeedles(vec3 p,vec3 normal,float blur){
  vec3 along=normalize(vec3(-normal.z,0.,normal.x)+vec3(1e-5,0.,0.)), rise=cross(along,normal); vec2 grown=vec2(0.);
  for(int i=0;i<4;i++){ vec3 way=(i<2?along:rise)*(i%2==0?1.:-1.); vec3 lane=i<2?vec3(p.y,(p.x+p.z)*.07,float(i)*.31):vec3(p.x,p.y*.07,p.z+float(i)*.31);
    float thick=texture(uNoise,lane*(i<2?vec3(3.1,1.,1.):vec3(3.1,1.,3.1))).r; float thin=texture(uNoise,lane*(i<2?vec3(11.,1.4,1.):vec3(11.,1.4,11.))+.37).g; float reach=.03+.3*smoothstep(.42,.75,thick)*(.35+.65*thin)+.13*smoothstep(.45,.8,thin); reach*=i==2?1.5:i==3?.3:.75;
    if(!isBrink(p+way*reach)) continue; float near=0., away=reach; for(int k=0;k<BISECT;k++){ float mid=(near+away)*.5; if(isBrink(p+way*mid)) away=mid; else near=mid; }
    float left=reach-(near+away)*.5; float full=smoothstep(0.,.022+blur*1.5,left); float root=1.-(near+away)*.5/reach; grown=max(grown,vec2(full*(.5+.3*root+.2*thin),full*smoothstep(.4,.7,thin*.75+root*.25))); }
  return grown;
}
void main(){
  float age=uNow-uTimes.x; float life=uHold<0.?age/uTimes.y:.5; if(age<0.||life>1.) discard; vec3 ray=normalize(vWorld-cameraPosition); vec3 p=cameraPosition+ray*findSceneWay(ray); vec3 o=p-uPlace.xyz; float far=length(o); float size=uPlace.w;
  if(uLook==9&&abs(uAim.w-5.)>.5&&length(o.xz)>min(size,${CRACK_SPAN.toFixed(2)})) discard;
  /// Слід конуса й лінії міряємо на висоті їхньої осі: вісь іде в груди, і до самої підлоги тонка лінія не дістає зовсім.
  /// Конус зачіпає того, хто стоїть, і звужується до ніг заклинача. Далекий іній вертається до самої бруківки.
  vec3 low=o; bool isCone=abs(uAim.w-3.)<.5, isLine=abs(uAim.w-5.)<.5; if((uLook<2||uLook==5||uLook==9)&&(isCone||isLine)&&o.y<0.) low.y=mix(max(o.y,min(0.,uAim.y/max(length(uAim.xz),.001)*length(o.xz))),o.y,uLook==1&&isCone?smoothstep(1.2,3.6,length(o.xz)):0.); float inside=findZoneDepth(low,uAim,uSide,size); float wide=findZoneWidth(uLook==0?length(low):far,uAim,uSide,size); float spill=uLook==2?min(.5,size*.11):uLook<2?.06*wide:0.; if(inside<=-spill||(uAim.w>2.5&&uAim.y<.9&&length(o.xz)<(uLook==1||uLook!=2&&isCone?.22:.7))) discard; bool isTower=abs(uAim.w-2.)<.5; if(isTower) inside=size-length(o.xz);
  float seen=smoothstep(-.6,0.,readSurfaceReach(uReach,o,far)-far); if(uLook==2) seen=mix(.5,1.,seen); if(seen<.01) discard;
  vec3 normal=cross(dFdx(p),dFdy(p)); float steep=length(normal); normal=steep>1e-9?normal/steep:vec3(0.,1.,0.); vec2 grain=texture(uNoise,p*.31+uTimes.w).rg; vec2 fine=texture(uNoise,p*1.13).rg; float front=findFront(age/uTimes.z); float behind=front*uFar-far+(uLook<2?.8*smoothstep(.85,1.,front):0.); float reached=smoothstep(0.,.5,behind); float worn=uLook<2||uLook==9?findBody(p):0.;
  vec4 lit=readLight(p+normal*.4); vec3 air=uFogNear*1.3*mix(.3,1.,lit.a)+uFogSun*.2*lit.a+lit.rgb*1.2; vec3 tone=vec3(0.); float cover=0.;
  if(uLook==0){ float off=1.-inside/wide; float ground=isTower?smoothstep(.2,.7,abs(normal.y)):1.; float core=mix(.4,1.,ground)*(1.-pow(min(off,1.),12.)); float patch3=smoothstep(.3,.78,grain.x*.62+fine.x*.4+core*.42-.2); float ragged=findScorch(off,grain.x*.6+fine.y*.4); float fade=1.-smoothstep(.72,1.,life); float seam=findSeam(distance(cameraPosition,p)); cover=clamp((patch3*.45+.3+seam*.3)*ragged*mix(.66,1.,ground),0.,.88)*fade*reached; float hot=1.-smoothstep(0.,isLine?.3:.8,life); cover*=(1.-worn*.65)*(isLine?.6:1.); float ember=(1.-worn)*smoothstep(.52,.95,fine.y*.55+grain.y*.35+core*.12+seam*.2*smoothstep(.5,.75,grain.x))*smoothstep(.35,.85,normal.y); tone=uDark*air*cover*.3+mix(uEdge,uBody,ember*hot)*ember*ragged*hot*hot*(.35+core)*reached*(isTower?.7:1.1); }
  else if(uLook==1){ vec3 needle=vec3(p.x*2.2+p.z*.9,p.y*2.6,p.z*2.2-p.x*.9); vec2 lace=texture(uNoise,needle+grain.x*.5).rg; float ridge=pow(1.-abs(lace.r*2.-1.),3.)*mix(.35,1.,smoothstep(.4,.62,fine.y)); float spike=smoothstep(.45,.9,ridge*.7+lace.g*.55); float seam=isTower?0.:findSeam(distance(cameraPosition,p));
    float upright=smoothstep(.75,.4,abs(normal.y)); vec2 needles=upright>.01&&!isTower?findNeedles(p,normal,distance(cameraPosition,p)*uSceneLens.w/projectionMatrix[1][1]*2.):vec2(0.); float fibre=smoothstep(.3,.7,fine.y*.45+lace.r*.55);
    float heart=smoothstep(0.,min(1.2,wide*.2),inside); float drift=smoothstep(.36,.64,texture(uNoise,p*.085+uTimes.w).r*.75+heart*.2); float open=abs(uAim.w-3.)<.5?smoothstep(.5,3.4,length(o.xz)):1.; float hem=inside-((1.-spike)*(.12+.5*grain.y)*min(1.,wide*.12)+fine.x*min(.18,wide*.045))*mix(.2,1.,open)+.1*wide*open; hem-=(smoothstep(.42,.66,grain.x)*.85+smoothstep(.4,.65,fine.y)*.35)*min(1.,wide*.1)*open; float edge=smoothstep(0.,mix(.16,min(.5,.1*wide+.05),open),hem)*mix(1.,mix(.3+spike,1.,smoothstep(0.,min(1.1,wide*.13),hem)),open); float dust=smoothstep(.25,.75,grain.x*.6+fine.x*.5);
    float fade=1.-smoothstep(.4,1.,life+(1.-seam)*.16*life+fine.x*.12-.08); float crest=exp(-behind*1.6)*(1.-smoothstep(.8,1.1,age/uTimes.z)); vec3 lum=vec3(.3,.5,.2); vec3 lamp=mix(vec3(dot(air,lum)),air,mix(.45,1.,clamp(1.5*dot(lit.rgb,lum)/max(dot(air,lum),1e-4),0.,1.)));
#ifdef SHOWN
    float hoar=(dust*.44+spike*.2)*mix(.3,1.,heart)*mix(.45,1.,drift)+seam*mix(.12,.55,drift*heart);
#else
    float hoar=(dust*.44+spike*.34)*mix(.35,1.,heart)*mix(.5,1.,drift);
#endif
    hoar=mix(hoar,needles.x*mix(.62,1.05,fibre)+seam*.35,upright); spike=mix(spike,needles.x*mix(.35,1.,fibre)+needles.y*.7,upright);
    cover=reached*fade*edge*clamp(hoar*mix(mix(1.8,1.,upright),1.,open)+crest*.25,0.,.82)*mix(.55,1.,smoothstep(-.1,.7,normal.y))*mix(1.,.12+.55*smoothstep(.25,.9,normal.y),worn);
    float glint=step(.8,lace.g)*pow(max(sin(dot(p,vec3(41.,23.,37.))+dot(ray,vec3(60.))),0.),14.); tone=(mix(mix(uEdge,uBody,.6),uCore,clamp(spike*.5+seam*.35+crest*.3,0.,1.))*(lamp*1.1+.02)+uCore*glint*.4*(lamp+.04))*cover; }
  else if(uLook==2){ float thick=max(1.,distance(cameraPosition,p)*.075); /// З тактичної висоти риска ширшає, щоб на екрані лишатися тією самою; зблизька вона тонка.
    float edge=(inside>0.?exp(-inside*6.):exp(inside/spill*5.))*.42+smoothstep(.12*thick,0.,abs(inside+(grain.x-.45)*.3+(fine.x-.45)*.16-.08*thick))*2.6*smoothstep(.12,.45,fine.y*.5+grain.y*.6); if(isTower) edge=edge*.05+.3*smoothstep(-.1,.7*size,inside); float drift=.62+.38*texture(uNoise,vec3(p.xz*.2,age*FLOW*.06)).r; float fade=smoothstep(0.,.08,life)*(1.-smoothstep(.86,1.,life)); /// Середина лишається чистою: коло читається з межі на землі, а на стінах і постатях воно лише тонка риска.
    float flat3=mix(isTower?.72:mix(.3,.62,clamp(thick-1.,0.,1.)),1.,smoothstep(.2,.7,abs(normal.y)))*fade*reached; tone=mix(uBody,uCore,isTower?0.:.35)*edge*drift*flat3; cover=min(edge*.16,.4)*flat3;
    /// Удень додане світло губиться на траві: там межу тримає суцільна темна облямівка з кольоровою серединою, однакова на стеблі й на камені.
    if(uDaylight>.01&&!isTower){ float even=uDaylight*fade*reached; float gap=abs(inside+(fine.x-.45)*.1-.06*thick)/thick; float trim=smoothstep(.21,.12,gap); float heart=smoothstep(.09,.045,gap); tone=mix(tone,mix(uDark*.12,mix(uBody,uCore,.4)*1.9,heart)*trim*.92,even); cover=mix(cover,trim*.92,even); } }
  else if(uLook==4){ float ridge=1.-abs(texture(uNoise,p*.46+grain.y*.1).r*2.-1.); float vein=smoothstep(.7,.92,ridge+fine.x*.1); float hem=smoothstep(0.,.5,inside-fine.x*.45); cover=(vein*.8+.3*smoothstep(.5,.72,grain.x))*hem*(1.-smoothstep(.72,1.,life))*reached*smoothstep(.3,.8,abs(normal.y)); tone=mix(uDark,uBody,vein*(.25+fine.y*.6))*air*cover; }
  else if(uLook==5){ /// Бризки конуса лягають калюжами, а не суцільним килимом.
    float shore=inside-grain.x*.34-fine.x*.1; if(isCone) shore=min(shore,(grain.x*.75+fine.x*.35-.5)*2.5); float pool=smoothstep(.0,.1,shore); float flat3=smoothstep(.55,.9,abs(normal.y)); vec3 skin=normalize(vec3((fine.x-.5)*.5,1.,(fine.y-.5)*.5)); vec3 bounce=reflect(ray,skin); float sheen=.08+.7*pow(1.-clamp(dot(-ray,skin),0.,1.),3.); float glint=pow(max(dot(bounce,uSunWay),0.),48.)*lit.a; float rim=smoothstep(.22,.0,shore);
    float power=pool*flat3*reached*(1.-smoothstep(.75,1.,life)); cover=power*.88; float wet=smoothstep(.6,.72,fine.y*.6+grain.x*.5)*smoothstep(0.,.3,inside); tone=(mix(uDark,uBody,.1+.25*grain.y)*air*.3+uBody*rim*air*.6+mix(uBody,uCore,.6)*air*(sheen*.5+wet*.4)+uCore*glint*1.6)*power; }
  else if(uLook==6){ /// Під вітром бруківка видута, пил лежить пружком обабіч.
    vec3 lum=vec3(.3,.5,.2); float shore=inside-grain.x*.5-fine.x*.2; float heap=smoothstep(0.,.45,shore)*(1.-smoothstep(.35,.95,shore)); float ripple=texture(uNoise,vec3(p.x*1.1+p.z*2.3+grain.y*.6,uTimes.w,p.z*.5)).r; float flat3=smoothstep(.45,.85,normal.y);
    cover=clamp(heap*(.55+.5*smoothstep(.2,.75,fine.y*.65+ripple*.35)),0.,.94)*flat3*reached*(1.-smoothstep(.75,1.,life)); tone=mix(uEdge,mix(uBody,uCore,.35),smoothstep(.15,.95,ripple*.5+fine.x*.5))*mix(vec3(dot(air,lum)),air,.3)*.8*cover; }
  else if(uLook==8){ /// Коридори лабіринту: квадратні стіни одна в одній, у кожній свій прохід; ростуть від середини.
    float ring=max(abs(o.x),abs(o.z))/.34; float id=floor(ring); float wall=smoothstep(.16,.06,abs(fract(ring)-.5)); vec2 lot=fract(sin(vec2(id*12.9+3.1,id*7.7+1.3))*43758.5453); float along=abs(o.x)>abs(o.z)?o.z*sign(o.x):-o.x*sign(o.z); float side=floor(lot.y*4.); float mine=abs(o.x)>abs(o.z)?(o.x>0.?0.:2.):(o.z>0.?1.:3.);
    float gap=mine==side?1.-smoothstep(.17,.22,abs(along-(lot.x-.5)*id*.4)):0.; float spoke=mine==mod(side+2.,4.)?smoothstep(.06,.03,abs(along-(lot.y-.5)*id*.4)):0.; wall=max(wall*(1.-gap),spoke)*step(1.,ring); float flat3=smoothstep(.45,.85,normal.y)*reached*(1.-smoothstep(.75,1.,life)); float hem=smoothstep(0.,.2,inside);
    cover=(.72+.2*fine.x)*hem*flat3; tone=(uDark*air*.4*cover+mix(uBody,uCore,.35+.3*sin(uNow*2.+id))*wall*hem*flat3*mix(.8,1.25,uDaylight)); }
  else if(uLook==7){ /// Світло лежить на камінні плямою без межі: найясніше посередині, нерівне на швах бруківки; постаті й скрині над ним лишаються собою.
    float soft=smoothstep(0.,.85,inside/size+(grain.x-.5)*.22); float fade=smoothstep(0.,.14,life)*(1.-smoothstep(.6,1.,life))*reached; float flat3=mix(.3,1.,smoothstep(.2,.7,abs(normal.y)))*mix(1.,.08,smoothstep(.1,.4,o.y))*fade; float glow=soft*(.7+.45*fine.x)*(.8+.4*grain.y);
    tone=mix(mix(uBody,uCore,.45*soft)*glow*.62,mix(uBody,uCore,.5)*air*glow*.75,uDaylight)*flat3; cover=mix(.12,.62,uDaylight)*soft*flat3; }
  else if(uLook==9){ /// Розлом від удару: жар у щілинах холоне, темна тріщина лишається.
    /// Уздовж лінії розлом вилками йде за віссю, в інших місцях — променями від удару.
    bool forked=isLine; vec2 axis=normalize(uAim.xz+vec2(1e-5,0.)); float aside=o.x*axis.y-o.z*axis.x+(grain.x-.5)*.75+(fine.y-.5)*.3; float along=dot(o.xz,axis);
    float span=forked?1.4:min(size,${CRACK_SPAN.toFixed(2)}); float across=forked?abs(aside):length(o.xz); float lane=forked?along*1.7+across*.9*sign(aside)+uTimes.w*7.:atan(o.z,o.x)*1.11408+uTimes.w*7.+(grain.x-.5)*1.1+(fine.y-.5)*.4; float lot=fract(sin((forked?floor(lane):mod(floor(lane),7.))*12.99+uTimes.w*78.)*43758.5453); float stretch=span*(forked?.5+.5*lot:.12+.88*lot*lot); float within=1.-smoothstep(stretch*.7,stretch,across); float gap=forked?min(abs(fract(lane)-.5)*.5,across*.8):abs(fract(lane)-.5)*.8976*across;
    /// Здаля щілина ширшає, як і риска кола: волосину з тактичної висоти не видно.
    float wide=mix(.068,.006,pow(clamp(across/stretch,0.,1.),.7))*(forked?.6:1.)*clamp(distance(cameraPosition,p)*.075,1.,2.2); float web=1.-abs(texture(uNoise,p*.62+uTimes.w).r*2.-1.); float line=max((1.-smoothstep(wide*.3,wide,gap))*within,smoothstep(.955,.99,web+fine.x*.03)*(1.-smoothstep(span*.15,span*.5,across))*(forked?0.:.7));
    /// Надламаний край: з одного боку щілини камінь ловить світло, і вона читається глибиною, а не чорнилом.
    float lit3=forked?step(0.,aside):step(.5,fract(lane)); float lip=(1.-smoothstep(wide*1.3,wide*2.6+.012,gap))*(1.-line)*within*smoothstep(.34,.62,fine.y+grain.x*.3)*mix(.25,1.,lit3);
    float heat=1.-smoothstep(0.,.75,life); float power=smoothstep(.55,.9,abs(normal.y))*reached*(1.-smoothstep(.68,1.,life))*(1.-worn);
    /// Жевріє лише тепле: бліді палітри грому й блискавки світилися б у щілинах, як паморозь.
    float ember=smoothstep(.2,.45,uEdge.r-uEdge.b)*heat; cover=clamp(line*.9+lip*.5+(1.-smoothstep(0.,span*.45,across))*(forked?.04:.1),0.,.9)*power; tone=uDark*air*cover*.18+vec3(.46,.42,.36)*air*lip*.75*power+mix(uEdge,uBody,heat*heat)*line*ember*power; }
  else if(uLook==10){ /// Матовий пил осідає рваними клаптями: густіше в заглибинах, рідше на гребенях, і сам не світиться.
    vec3 drift=vec3(p.xz*.42,uTimes.w*3.); vec2 heap=texture(uNoise,drift).rg; float lee=heap.r-texture(uNoise,drift+vec3(.045,.045,0.)).r; float haze=smoothstep(.34,.72,heap.r*.62+fine.x*.24+grain.x*.2)*smoothstep(0.,.5,inside-heap.g*.35);
    cover=haze*.62*smoothstep(.45,.9,normal.y)*reached*(1.-smoothstep(.5,1.,life)); tone=mix(vec3(.46,.42,.36),uBody,.4)*air*(.8+lee*2.4)*cover; }
  else { /// Хвиля жене перед собою пил: чоло рване, вал то товщий, то зовсім зникає, а світиться лише його верх.
    float thick=clamp(distance(cameraPosition,p)*.075,1.,2.2); float run=size*(1.-pow(1.-life,2.6)); vec3 drift=vec3(p.xz*.42-o.xz*life*.12,uTimes.w*3.); vec2 heap=texture(uNoise,drift).rg; float lee=heap.r-texture(uNoise,drift+vec3(.045,.045,0.)).r;
    float gap=run-far-heap.r*min(.9,run*.45)-fine.y*.22; float bank=smoothstep(0.,.32*thick,gap)*exp(-max(gap,0.)*mix(4.2,1.1,smoothstep(.3,.65,grain.x))/thick); float torn=smoothstep(.16,.5,heap.g*.55+fine.x*.35+grain.x*.25); float flat3=mix(.22,1.,smoothstep(.3,.8,abs(normal.y)))*smoothstep(1.,.35,life);
    float mass=bank*torn*flat3, crest=mass*smoothstep(.6*thick,.1,gap)*smoothstep(.35,.8,fine.x+heap.g*.3); cover=mass*.85; tone=mix(uDark,uBody,.6)*air*(.75+lee*2.6)*cover+mix(uEdge,uCore,crest)*(crest*1.5+mass*.45); }
  seen*=uHold<0.?1.:uHold; gl_FragColor=vec4(tone*seen,cover*seen); }`;
