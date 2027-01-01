import { CustomBlending, OneFactor, OneMinusSrcAlphaFactor, type Color, type Data3DTexture, type Mesh, type Quaternion, type Vector3 } from "three";
import { PROP_MATTERS, type PlateShape, type PropForm, type PropMatter } from "@/rules/world3d/spells/prop-forms";
import { COMMON_PARS, type SharedUniforms } from "../world-material";
import type { EffectClock } from "./effect-clock";
import { NOTHING_KEPT, type Kept, type Life, type Pace } from "./held-life";
import { InstancedLayer } from "./instanced-layer";
import { shapeProp } from "./prop-shapes";
import { COLOR_PARS, GLOW_PARS, type SceneDepth } from "./scene-depth";

const CAPACITY = 48;
type Name = "iFrom" | "iTurn" | "iLook" | "iTint" | "iTrim" | "iMove";
type Shape = PropForm | PlateShape;
export type Prop = { form: Shape; matter: PropMatter; at: Vector3; turn: Quaternion; bornAt: number; lasts: number; opens: number; seed: number; size: readonly [number, number, number]; tint: Color; trim: Color; glow: number; isBreaking: boolean };
/// Поставлена річ: далі її рухає показ, щокадру.
export type PlacedProp = { move: (at: Vector3, turn: Quaternion, scale: number) => void };
/// Прозоре й димне малюється після знімка сцени, бо читає його; решта — до нього, тож хмари й туман лягають на неї як на справжню річ.
const isClear = (matter: PropMatter) => matter === "glass" || matter === "shadow" || matter === "ghost";

/// Речі з матерії. На кожну форму — власний запас, створений з першою такою річчю; шейдерів лише два, тож нова форма нічого не компілює.
export class EffectProps {
  readonly solids: Mesh[] = [];
  readonly clears: Mesh[] = [];
  readonly groups = [this.solids, this.clears];
  private readonly layers = new Map<string, InstancedLayer<Name>>();
  private shownBy = 0;
  private keptOwners = NOTHING_KEPT;

  constructor(private readonly clock: EffectClock, private readonly shared: SharedUniforms, private readonly depth: SceneDepth, private readonly noise: Data3DTexture) {
    this.findLayer("orb", false);
    this.findLayer("orb", true);
  }

  get meshes() { return [...this.solids, ...this.clears]; }
  get owner() { return this.shownBy; }
  set owner(owner: number) {
    this.shownBy = owner;
    this.layers.forEach((layer) => { layer.owner = owner; });
  }

  get kept() { return this.keptOwners; }
  set kept(kept: Kept) {
    this.keptOwners = kept;
    this.layers.forEach((layer) => { layer.kept = kept; });
  }

  place({ form, matter, at, turn, bornAt, lasts, opens, seed, size, tint, trim, glow, isBreaking }: Prop): PlacedProp {
    const layer = this.findLayer(form, isClear(matter));
    const index = layer.add({
      iFrom: [at.x, at.y, at.z, bornAt], iTurn: [turn.x, turn.y, turn.z, turn.w], iLook: [1, lasts, opens, seed],
      iTint: [tint.r, tint.g, tint.b, PROP_MATTERS.indexOf(matter)], iTrim: [trim.r, trim.g, trim.b, glow], iMove: [...size, isBreaking ? 1 : 0],
    });
    return { move: (spot, way, scale) => {
      layer.move(index, "iFrom", spot.x, spot.y, spot.z);
      layer.move(index, "iTurn", way.x, way.y, way.z, way.w);
      layer.adjust(index, "iLook", 0, scale);
    } };
  }

  /// Скільки від середини форми до її низу при розмірі 1.
  measureHalf(form: Shape, isUpright: boolean): number {
    const { geometry } = this.findLayer(form, false).meshes[0];
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const { max } = geometry.boundingBox!;
    return isUpright ? max.y : max.z;
  }

  flush() { this.layers.forEach((layer) => layer.flush()); }
  erase(owner: number) { this.layers.forEach((layer) => layer.erase(owner)); }
  clear() { this.layers.forEach((layer) => layer.clear()); }
  makeRoom() { this.layers.forEach((layer) => layer.makeRoom()); }
  rest() { this.layers.forEach((layer) => layer.rest()); }
  pace(owner: number, life: Life<Name>, pace: Pace) { this.layers.forEach((layer) => layer.pace(owner, life, pace)); }
  dispose() { this.layers.forEach((layer) => layer.dispose()); }

  private findLayer(form: Shape, isSeeThrough: boolean): InstancedLayer<Name> {
    const key = `${form} ${isSeeThrough}`;
    const known = this.layers.get(key);
    if (known) return known;
    const { shared, depth, clock, noise, shownBy } = this;
    const defines = `${depth.hasColor ? "#define SHOWN\n" : ""}${isSeeThrough ? "#define CLEAR\n" : ""}`;
    const layer = new InstancedLayer<Name>(CAPACITY, ["iFrom", "iTurn", "iLook", "iTint", "iTrim", "iMove"], [{
      shape: shapeProp(form), order: isSeeThrough ? 6 : 3, depthWrite: true, side: 2, uniforms: { ...shared, ...depth.uniforms, uNoise: { value: noise }, uNow: clock.now },
      ...(isSeeThrough && { blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor }),
      vertexShader: VERTEX, fragmentShader: `${defines}${FRAGMENT}`,
    }]);
    [layer.owner, layer.kept] = [shownBy, this.keptOwners];
    this.layers.set(key, layer);
    const siblings = isSeeThrough ? this.clears : this.solids;
    siblings[0]?.parent?.add(...layer.meshes);
    siblings.push(...layer.meshes);
    return layer;
  }
}

export const TURN_PARS = /* glsl */ `vec3 spinBy(vec4 q, vec3 v){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }`;

const VERTEX = /* glsl */ `uniform float uNow; attribute vec4 aCell,iFrom,iTurn,iLook,iTint,iTrim,iMove; varying vec3 vWorld,vNormalWay,vLocal,vTint,vTrim; varying vec4 vFacts; varying float vLeft,vRough; ${TURN_PARS}
float roll(float at){ return fract(sin(at*127.1+iLook.w*311.7)*43758.5453); }
const float BREAKS=.7;
void main(){
  float age=uNow-iFrom.w, life=age/iLook.y; if(age<0.||life>=1.||iLook.x<=0.||iLook.y<=0.){ gl_Position=vec4(2.,2.,2.,1.); return; }
  vec3 size=iMove.xyz*iLook.x, local=position*size, n=normalize(normal/iMove.xyz); float cloth=step(5.5,iTint.w)*step(iTint.w,6.5);
  /// Полотно ходить від верху донизу; край біля держака стоїть.
  if(cloth>.5&&aCell.w<1.5){ float loose=clamp(.42-position.y,0.,1.); float wave=sin(uNow*3.1+position.y*7.+position.x*5.); local.z+=wave*loose*.09*size.z/max(iMove.z/iMove.y,.001); n=normalize(n+vec3(cos(uNow*3.1+position.y*7.+position.x*5.)*loose*.5,cos(uNow*3.1+position.y*7.+position.x*5.)*loose*.5,0.)); }
  float breaks=min(BREAKS,iLook.y*.4), falls=iMove.w>.5?max(0.,age-(iLook.y-breaks)):0.; vec3 away=vec3(0.);
  if(falls>0.){ vec3 middle=aCell.xyz*size; float seed=dot(aCell.xyz,vec3(17.3,31.7,53.9)); vec3 axis=normalize(vec3(roll(seed),roll(seed+1.),roll(seed+2.))-.5+.001); float turn=falls*(6.+9.*roll(seed+3.)), c=cos(turn), s=sin(turn), shrink=1.-smoothstep(.55,1.,falls/breaks);
    vec3 arm=(local-middle)*shrink; arm=arm*c+cross(axis,arm)*s+axis*dot(axis,arm)*(1.-c); n=n*c+cross(axis,n)*s+axis*dot(axis,n)*(1.-c); local=middle+arm; away=(normalize(middle+.001)*.9+axis*.6)*falls*(.7+roll(seed+4.)); away.y+=.5*falls-4.2*falls*falls; }
  vWorld=iFrom.xyz+spinBy(iTurn,local)+away; vNormalWay=spinBy(iTurn,n); vLocal=position*size+iLook.w*7.; vTint=iTint.rgb; vTrim=iTrim.rgb; vRough=length(size);
  float opens=clamp(iLook.z*.6,.04,.35); vLeft=min(smoothstep(0.,opens,age),iMove.w>.5?1.:1.-smoothstep(.8,1.,life)); vFacts=vec4(iTint.w,aCell.w,iTrim.w,position.y+.5); gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);
}`;

/// Матерію видно з того, як вона відповідає світлу: метал дзеркалить небо й смолоскипи, дерево має шар, камінь — злам, папір просвічує.
const FRAGMENT = /* glsl */ `precision highp sampler3D; ${COMMON_PARS}
#ifdef SHOWN
uniform vec4 uSceneLens;
#endif
${COLOR_PARS} uniform float uDaylight; ${GLOW_PARS} uniform sampler3D uNoise; uniform float uNow; varying vec3 vWorld,vNormalWay,vLocal,vTint,vTrim; varying vec4 vFacts; varying float vLeft,vRough;
const vec3 SKY=normalize(vec3(.55,.62,.45));
/// Сітка світла не знає, звідки воно; дві-три сусідні клітини знають.
vec3 findLampWay(vec3 p, vec4 lit){ float here=dot(lit.rgb,vec3(1.)); vec3 lean=vec3(dot(readLight(p+vec3(.7,0.,0.)).rgb,vec3(1.))-here,dot(readLight(p+vec3(0.,.7,0.)).rgb,vec3(1.))-here,dot(readLight(p+vec3(0.,0.,.7)).rgb,vec3(1.))-here); return normalize(lean/max(here,.02)+SKY*.35); }
float findShine(vec3 n, vec3 eye, vec3 way, float sharp){ return pow(max(dot(n,normalize(way+eye)),0.),sharp); }
void main(){
  float matter=vFacts.x, role=vFacts.y; bool isTrim=role>.5&&role<1.5, isHeart=role>1.5&&role<2.5, isGrip=role>2.5&&role<3.5, isPane=role>3.5;
  float melt=texture(uNoise,vWorld*3.).g; if(melt>vLeft*1.4+.02) discard;
  vec3 eye=normalize(cameraPosition-vWorld), n=normalize(vNormalWay); if(dot(n,eye)<0.) n=-n; vec3 hard=normalize(cross(dFdx(vWorld),dFdy(vWorld))); if(dot(hard,eye)<0.) hard=-hard;
  vec2 grain=texture(uNoise,vLocal*(matter>1.5&&matter<2.5?2.4:5.)/max(vRough,1.)).rg, fine=texture(uNoise,vLocal*19.).rg; vec4 lit=readLight(vWorld+n*.2+vec3(0.,.1,0.)); vec3 air=uAmbient*.9*mix(.3,1.,lit.a)+uFogNear*.7*lit.a, lamp=lit.rgb*1.3, lampWay=findLampWay(vWorld+vec3(0.,.1,0.),lit);
  bool isMetal=matter<.5||(isTrim&&matter<1.5); vec3 pigment=isTrim?vTrim:vTint; float sharp=14., gloss=.06; vec3 through=vec3(0.);
  if(isGrip){ pigment=mix(vec3(.05,.026,.014),vec3(.17,.09,.045),grain.x*.6+fine.y*.5); isMetal=false; }
  else if(isPane){ pigment=vec3(.025,.03,.035); gloss=.5; sharp=90.; isMetal=false; }
  else if(matter>.5&&matter<1.5&&!isTrim){ float ring=texture(uNoise,vLocal*vec3(16.,1.6,16.)).r; pigment*=mix(.35,1.15,smoothstep(.3,.7,ring))*(.8+.4*fine.x); n=normalize(n+(ring-.5)*vec3(.5,0.,.5)); }
  else if(matter>1.5&&matter<2.5){ float pit=smoothstep(.3,.7,grain.x*.65+fine.x*.35); pigment=isTrim?pigment*(.6+.5*pit):pigment*mix(.72,1.06,pit); n=normalize(hard+(vec3(grain,fine.x)-.5)*.14); gloss=.02; }
  else if(matter>3.5&&matter<4.5){ pigment=mix(pigment*vec3(.5,.4,.3),pigment,smoothstep(.25,.6,grain.y))*(.85+.25*fine.x); gloss=.1; sharp=22.; }
  else if(matter>4.5&&matter<5.5){ pigment*=(isTrim?.16:.86+.2*fine.x)*mix(.8,1.,grain.x); through=pigment*.4; gloss=.01; }
  else if(matter>5.5&&matter<6.5){ vec2 thread=sin(vLocal.xy*900.); pigment*=.8+.12*thread.x*thread.y*smoothstep(.004,.0,fwidth(vLocal.x))+.2*(grain.x-.5); through=pigment*.25; gloss=.01; if(isTrim) isMetal=true; }
  else if(matter>8.5&&matter<9.5){ /// Збитий сніг: м'яті грані, крупинки, у западинах холодна тінь; світло трохи проходить углиб.
    n=normalize(mix(n,hard,.45)+(vec3(grain,fine.x)-.5)*.7+(vec3(fine,grain.x)-.5)*.35); pigment*=mix(.42,.86,smoothstep(.3,.62,grain.x*.6+fine.y*.4)); through=pigment*vec3(.3,.42,.55); gloss=.03; sharp=30.; }
  float sun=dot(n,uSunWay), bulb=dot(n,lampWay), facing=max(dot(n,eye),0.); vec3 shade=air*(.4+.4*max(n.y,0.)+.3*max(dot(n,SKY),0.))+lamp*(.3+.95*max(bulb*.75+.25,0.))+uFogSun*max(sun,0.)*lit.a;
  /// Скол читається ребрами: одна грань світла, сусідня в тіні.
  if(matter>1.5&&matter<2.5) shade*=mix(.4,1.45,smoothstep(.05,.95,dot(n,SKY)));
  vec3 color=pigment*(shade+.02)+through*(uFogSun*max(-sun,0.)*lit.a+lamp*max(-bulb,0.)); float edge=pow(1.-facing,5.);
  color+=(lamp*2.2*findShine(n,eye,lampWay,sharp)+uFogSun*lit.a*1.6*findShine(n,eye,uSunWay,sharp)+air*edge)*gloss;
  if(isMetal){
    /// Дзеркало без знімка довкілля: темна підлога, світла смуга обрію, тьмяне небо; подряпини ламають смугу.
    vec3 worn=n+(vec3(grain,fine.x)-.5)*mix(.1,.34,smoothstep(.45,.75,grain.y)); vec3 back=reflect(-eye,normalize(worn)); float up=back.y; float band=smoothstep(-.28,.06,up)*(1.-.62*smoothstep(.1,.75,up)); vec3 room=(air+lamp)*(.3+1.25*band)+lamp*1.5*pow(max(dot(back,lampWay),0.),5.);
    float worked=mix(.62,1.,smoothstep(.2,.55,grain.x*.6+fine.y*.4)); vec3 mirror=mix(pigment*1.15+.02,vec3(1.),edge*.6); color=mirror*(room*worked+lamp*5.*pow(max(dot(back,lampWay),0.),46.)+uFogSun*lit.a*(4.*pow(max(dot(back,uSunWay),0.),70.)+.5*max(sun,0.)))+pigment*shade*.13+mix(pigment,vec3(1.),.35)*(air+lamp)*1.1*pow(1.-facing,3.);
  }
  float own=isHeart?max(.85,vFacts.z):vFacts.z; vec3 heat=isHeart||isTrim?vTrim:vTint; float swirl=texture(uNoise,vLocal*2.6/max(vRough*1.4,1.)+vec3(0.,-uNow*.22,uNow*.06)).r;
  if(matter>6.5&&matter<7.5){ /// Тіло зі світла: гарячіше там, де товщі більше, а грані лишаються видними.
    float deep=pow(facing,.8), form=.5+.32*max(n.y,0.)+.34*max(dot(n,SKY),0.); vec3 bright=mix(vTint,vec3(1.,.985,.94),.55*deep*smoothstep(.35,.7,swirl)+(isTrim?.25:0.)); color=liftGlow(bright*(.35+.95*deep)*form*(.75+.5*swirl)*mix(.55,1.25,own)); }
  else if(own>0.){ float vein=isHeart?1.:smoothstep(.45,.72,swirl)*.7+.18+.25*edge; color=color*(1.-.35*own)+liftGlow(mix(heat,vec3(1.,.97,.88),isHeart?.35*facing:.12)*own*vein*(isHeart?1.35:.95)); }
  float brim=vLeft>.99?0.:1.-smoothstep(0.,.14,vLeft*1.4+.02-melt); color=mix(color,liftGlow(mix(vTrim,vTint,.5)*1.3),brim*.7);
#ifndef CLEAR
  gl_FragColor=vec4(color,1.);
#else
  if(matter>9.5){ /// Привид справжньої речі: крізь нього видно, краї яскравіші, а грані, смуги й держак читаються.
    float rim=pow(1.-facing,1.5), facet=.25+.75*max(dot(hard,SKY),0.), cover=(isGrip?.8:isTrim?.65:.34+.45*rim)*vLeft; vec3 body=(isGrip?vTint*.4:vTint*.7)*facet*(air+lamp);
    gl_FragColor=vec4(liftShade(body)*cover+liftGlow(mix(vTint,vTrim,rim)*(.04+.9*rim*rim+(isTrim?.3:isGrip?.22:0.)+.25*smoothstep(.5,.75,swirl))*(.35+own))*vLeft,cover); return; }
  if(matter>7.5){ /// Тінь має товщу: густа посередині, краї їсть дим, і всередині тьмяно жевріє власна барва.
    float smoke=texture(uNoise,vWorld*2.1+vec3(0.,-uNow*.3,0.)).r*.65+texture(uNoise,vWorld*5.7+vec3(uNow*.1,-uNow*.55,0.)).g*.35; float cover=smoothstep(0.,.3,facing*.9+smoke*.8-.3)*(.86+.1*facing)*smoothstep(0.,.5,vLeft); if(cover<.02) discard; float form=.12+.95*max(dot(n,SKY),0.)+.7*max(bulb,0.);
    vec3 deep=pigment*(air+lamp)*form*(.6+.5*smoke)+(air+lamp)*.05*pow(1.-facing,3.)+liftGlow(heat*own*(.25+.75*smoothstep(.42,.7,smoke))*form); gl_FragColor=vec4(liftShade(deep)*cover,cover); return; }
  vec3 bent=refract(-eye,n,.74); float mirror=.06+.8*pow(1.-facing,3.); vec3 back=reflect(-eye,n); vec3 spark=lamp*4.*pow(max(dot(back,lampWay),0.),60.)+uFogSun*lit.a*5.*pow(max(dot(back,uSunWay),0.),90.)+(air+lamp)*mirror*smoothstep(-.3,.5,back.y); vec3 stain=mix(vec3(1.),vTint,.62); float cloudy=smoothstep(.5,.8,grain.x)*.07+(isTrim?.45:.09); vec3 glow=liftGlow(heat*own*(.12+.6*edge+.45*smoothstep(.5,.72,swirl)));
  if(isHeart||isGrip){ gl_FragColor=vec4(liftShade(color),1.); return; }
#ifdef SHOWN
  vec2 metre=vec2(uSceneLens.z/uSceneLens.w,1.)/max(distance(cameraPosition,vWorld),.5); vec2 at=clamp(gl_FragCoord.xy*uSceneLens.zw+(mat3(viewMatrix)*(bent+eye)).xy*vRough*.32*metre*2.,.002,.998); vec3 seen=texture(uSceneColor,at).rgb*mix(stain,stain*stain*.8,1.-facing);
  gl_FragColor=vec4(mix(seen,pigment*shade,cloudy)*(1.-mirror)+liftShade(spark+glow),1.)*smoothstep(0.,.3,vLeft);
#else
  float cover=clamp(.34+cloudy+mirror*.5,0.,.95)*vLeft; gl_FragColor=vec4((pigment*shade+spark+glow)*cover,cover);
#endif
#endif
}`;
