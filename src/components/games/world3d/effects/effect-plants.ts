import { BufferAttribute, BufferGeometry, type Color, type Data3DTexture, type Vector3 } from "three";
import { listBlades, PLANT_FORMS, type PlantBlade, type PlantForm, type PlantPart } from "@/rules/world3d/spells/plant-forms";
import { COMMON_PARS, type SharedUniforms } from "../world-material";
import type { EffectClock } from "./effect-clock";
import { LEAF_PARS } from "./effect-noise";
import { InstancedLayer } from "./instanced-layer";
import { COLOR_PARS, GLOW_PARS, type SceneDepth } from "./scene-depth";

const CAPACITY = 160;
/// Порядок збігається з номерами у VERTEX і FRAGMENT.
const PARTS: readonly PlantPart[] = ["stem", "leaf", "petal", "heart", "seed"];
const ALONG = 7;
const ACROSS: Record<PlantPart, number> = { stem: 5, leaf: 4, petal: 4, heart: 7, seed: 7 };
export type PlantColors = { core: Color; body: Color; petal: Color };
export type Plant = { at: Vector3; bornAt: number; lasts: number; opens: number; size: number; turn: number; form: PlantForm; glow: number; colors: PlantColors };

/// Рослина цілком — один екземпляр: частини розкриває вершинний шейдер за часом народження.
/// shortcut: кожна рослина несе вершини всіх видів (зайві згортаються), окремі проходи — коли видів стане більше за пʼять.
export class EffectPlants extends InstancedLayer<"iFrom" | "iLook" | "iCore" | "iBody" | "iPetal"> {
  constructor(clock: EffectClock, shared: SharedUniforms, depth: SceneDepth, noise: Data3DTexture) {
    super(CAPACITY, ["iFrom", "iLook", "iCore", "iBody", "iPetal"], [{
      shape: buildPlants(), order: 6, depthWrite: true, side: 2, uniforms: { ...shared, ...depth.uniforms, uNoise: { value: noise }, uNow: clock.now },
      vertexShader: VERTEX, fragmentShader: `${depth.hasColor ? "#define SHOWN\n" : ""}${FRAGMENT}`,
    }]);
  }

  plant({ at, bornAt, lasts, opens, size, turn, form, glow, colors: { core, body, petal } }: Plant): number {
    return this.add({
      iFrom: [at.x, at.y, at.z, bornAt], iLook: [size, lasts, opens, turn], iCore: [core.r, core.g, core.b, glow],
      iBody: [body.r, body.g, body.b, 0], iPetal: [petal.r, petal.g, petal.b, PLANT_FORMS.indexOf(form)],
    });
  }
}

function buildPlants(): BufferGeometry {
  const lists = { position: [] as number[], aRoot: [] as number[], aPose: [] as number[], aTime: [] as number[] };
  const index: number[] = [];
  PLANT_FORMS.forEach((form, at) => {
    const blades = listBlades(form);
    const stems = blades.filter(({ part }) => part === "stem");
    blades.forEach((blade) => addBlade(lists, index, blade, blade.part === "stem" ? blade : stems[blade.on ?? 0], at));
  });
  const shape = new BufferGeometry();
  shape.setAttribute("position", new BufferAttribute(new Float32Array(lists.position), 3));
  ([["aRoot", 4], ["aPose", 4], ["aTime", 4]] as const).forEach(([name, size]) => shape.setAttribute(name, new BufferAttribute(new Float32Array(lists[name]), size)));
  shape.setIndex(index);
  return shape;
}

/// position.x — впоперек 0..1, position.y — уздовж 0..1; усе інше однакове для всієї частини.
function addBlade(lists: Record<"position" | "aRoot" | "aPose" | "aTime", number[]>, index: number[], { part, turn, root, length, width, tilt, curl, opensAt, open }: PlantBlade, stem: PlantBlade, form: number) {
  const across = ACROSS[part];
  const first = lists.position.length / 3;
  for (let row = 0; row <= ALONG; row += 1) for (let column = 0; column <= across; column += 1) {
    lists.position.push(column / across, row / ALONG, part === "stem" ? 0 : stem.tilt);
    lists.aRoot.push(turn, Math.min(1, root / stem.length), length, width);
    lists.aPose.push(tilt, curl, PARTS.indexOf(part), form);
    lists.aTime.push(opensAt, open, stem.length, stem.curl);
    if (row === ALONG || column === across) continue;
    const corner = first + row * (across + 1) + column;
    index.push(corner, corner + 1, corner + across + 1, corner + 1, corner + across + 2, corner + across + 1);
  }
}

const VERTEX = /* glsl */ `uniform float uNow; attribute vec4 aRoot,aPose,aTime,iFrom,iLook,iCore,iBody,iPetal; varying vec3 vWorld,vNormalWay,vTint; varying vec4 vFacts; varying float vLeft,vLeafRoll;
mat2 turnBy(float a){ float c=cos(a),s=sin(a); return mat2(c,s,-s,c); }
/// Дуга сталого вигину: кут від вертикалі росте вздовж неї від tilt на curl.
vec2 bendArc(float along, float tilt, float curl){ return abs(curl)<.01?vec2(sin(tilt),cos(tilt))*along:vec2(cos(tilt)-cos(tilt+curl*along),sin(tilt+curl*along)-sin(tilt))/curl; }
void main(){
  float age=uNow-iFrom.w, life=age/iLook.y; if(age<0.||life>=1.||iLook.x<=0.||abs(iPetal.w-aPose.w)>.5){ gl_Position=vec4(2.,2.,2.,1.); return; }
  float grown=age/iLook.z, open=smoothstep(0.,1.,(grown-aTime.x)/aTime.y), part=aPose.z; vLeft=1.-smoothstep(.82,1.,life);
  bool onCane=abs(aPose.w-${PLANT_FORMS.indexOf("bramble")}.)<.5;
  /// Широкий листок — не травинка й не шип: менший за свій крій і в кожного свій відтінок.
  bool isBroadLeaf=part>.5&&part<1.5&&aRoot.w>.05; vLeafRoll=isBroadLeaf?fract(sin(iFrom.x*41.7+iFrom.z*17.3+aRoot.x*5.1)*437.5):-1.; float shrink=isBroadLeaf?.55+.35*fract(vLeafRoll*7.3):1.;
  float stemOpen=part<.5?open:smoothstep(0.,1.,(grown-aTime.x+.18)/.36); float across=position.x, along=position.y, round=across*6.2832; vec3 p,n; float wide=1.;
  float sway=sin(uNow*1.7+iLook.w*3.)*.035*smoothstep(.6,1.2,grown), stemTilt=(part<.5?aPose.x:position.z)+sway;
  if(part<.5){ vec2 arc=bendArc(along,stemTilt,aTime.w)*aRoot.z*open; float a=stemTilt+aTime.w*along, girth=aRoot.w*(1.15-.6*along)*smoothstep(0.,.25,open); vec3 side=vec3(cos(a),-sin(a),0.); n=side*cos(round)+vec3(0.,0.,1.)*sin(round); p=vec3(arc.x,arc.y,0.)+n*girth; }
  else {
    float stemWay=aRoot.y; vec2 root=bendArc(stemWay,stemTilt,aTime.w)*aTime.z*max(stemOpen,0.);
    if(part>2.5){ float swell=part>3.5?smoothstep(0.,.1,grown)*(1.-smoothstep(.34,.62,grown)):open; float lat=(along-.5)*3.1416; n=vec3(cos(lat)*cos(round),sin(lat),cos(lat)*sin(round));
      p=n*vec3(aRoot.w,aRoot.z,aRoot.w)*.5*swell; if(part>3.5) p*=1.+.16*cos(round*3.+along*7.); p.y+=aRoot.z*.5*swell; }
    else { float tilt=mix(.04,aPose.x,open), curl=mix(-.25,aPose.y,open); float length=aRoot.z*shrink*mix(.25,1.,open)*smoothstep(0.,.12,open); vec2 arc=bendArc(along,tilt,curl)*length; float a=tilt+curl*along;
      wide=part>1.5?pow(sin(3.1416*min(pow(along,.72)*.93+.045,1.)),.62):pow(sin(3.1416*(along*.94+.03)),.85); float off=(across-.5)*2.; wide*=shrink; float cup=part>1.5?.16:.34; vec3 up=vec3(-cos(a),sin(a),0.);
      p=vec3(arc.x+aRoot.w*.12,arc.y,0.)+vec3(0.,0.,1.)*off*wide*aRoot.w*.5*mix(.45,1.,open)+up*(off*off*cup*wide*aRoot.w*.5+(part>1.5?sin(along*9.+off*2.)*.012*open:0.)); n=normalize(up-vec3(0.,0.,1.)*off*cup*1.4); }
    /// Поки бутон стулений, пелюстки закручені довкола стебла й розкручуються разом із ним.
    if(onCane) p.xy+=root; else { mat2 spin=turnBy(aRoot.x+(1.-open)*2.4); p.xz=spin*p.xz; n.xz=spin*n.xz; p.xy+=root; }
  }
  if(onCane){ mat2 spin=turnBy(aRoot.x); p.xz=spin*p.xz; n.xz=spin*n.xz; }
  /// Насінина крутиться дзиґою, і що далі росте, то повільніше.
  float unwind=max(1.-grown,0.); mat2 whirl=turnBy(iLook.w+unwind*unwind*(iPetal.w<.5?22.:3.)); p.xz=whirl*p.xz; n.xz=whirl*n.xz; vWorld=iFrom.xyz+p*iLook.x*mix(.55,1.,vLeft); vNormalWay=n;
  float tip=clamp(p.y,0.,1.); vTint=part<1.5?mix(iBody.rgb,iPetal.rgb,min(1.,iCore.w)*tip*tip):part<2.5?iPetal.rgb:part<3.5?iCore.rgb:iBody.rgb*vec3(1.5,.75,.6); if(onCane&&part<1.5) vTint=iBody.rgb*vec3(1.5,.7,.5); vFacts=vec4(part,along,across-.5,iCore.w); gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);
}`;

const FRAGMENT = /* glsl */ `precision highp sampler3D; ${COMMON_PARS}
#ifdef SHOWN
uniform vec4 uSceneLens;
#endif
${COLOR_PARS} uniform float uDaylight; ${GLOW_PARS} uniform sampler3D uNoise; varying vec3 vWorld,vNormalWay,vTint; varying vec4 vFacts; varying float vLeft,vLeafRoll;
${LEAF_PARS}
void main(){
  float melt=texture(uNoise,vWorld*4.).g; if(melt>vLeft*1.4+.02) discard; vec3 eye=normalize(cameraPosition-vWorld), n=normalize(vNormalWay); if(vFacts.x>.5&&vFacts.x<2.5&&dot(n,eye)<0.) n=-n;
  vec4 lit=readLight(vWorld+vec3(0.,.12,0.)+n*.08); vec3 air=uAmbient*.9*mix(.3,1.,lit.a)+uFogNear*.7*lit.a+lit.rgb*1.3; float sun=dot(n,uSunWay);
  /// Пелюстка тонка: сонце з іншого боку просвічує її теплішою й насиченішою.
  vec3 pigment=vTint*vTint*.9+vTint*.1; float vein=smoothstep(.09,.0,abs(vFacts.z))*step(vFacts.x,2.5)*step(.5,vFacts.x); pigment*=vFacts.x>1.5&&vFacts.x<2.5?mix(.62,1.12,smoothstep(0.,.65,vFacts.y)):mix(.72,1.1,vFacts.y); pigment=mix(pigment,pigment*1.35+.03,vein*.6); if(vLeafRoll>-.5) pigment=shadeLeaf(pigment,vLeafRoll)*1.6;
  vec3 shade=air*(.45+.4*max(n.y,0.)+.25*max(dot(n,normalize(vec3(.55,.3,.45))),0.))+uFogSun*(max(sun,0.)*.9+max(-sun,0.)*.45)*lit.a; float brim=pow(max(0.,1.-abs(dot(n,eye))),2.);
  float own=vFacts.w*(vFacts.x>2.5&&vFacts.x<3.5?1.3:vFacts.x<.5?.1+.3*vFacts.y:.06+.75*vFacts.y*vFacts.y+.35*vein); if(vLeafRoll>-.5) own*=.15; vec3 glow=liftGlow(mix(vTint,vec3(1.,.97,.8),.25+.3*brim)*own*(.75+brim)); vec3 color=pigment*(shade+.02)+glow; float edge=smoothstep(.0,.12,vLeft*1.4+.02-melt); gl_FragColor=vec4(liftShade(mix(vTint*2.2,color,vLeft>.99?1.:edge)),1.);
}`;
