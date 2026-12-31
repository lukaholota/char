import { Color, DataTexture, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, type Matrix4Tuple, Mesh, MeshDepthMaterial, MeshDistanceMaterial, MeshStandardMaterial, RGBADepthPacking, RGBAIntegerFormat, ShortType, Vector2, BufferAttribute, type Sphere, type Material, type WebGLProgramParametersWithUniforms, type WebGLRenderer } from "three";
import { MOST_SCARS } from "@/rules/world3d/heroes/marks";
import type { SharedUniforms } from "../world-material";
import { EXPRESSIONS } from "./face-motion";
import { HERO_FRAGMENT_PARS, HERO_PUT_FOG, HERO_PUT_LIGHT, HERO_READ_LIGHT, HERO_VERTEX_PARS, patchHeroMaterial } from "./hero-shading";
import { GREY_FADE } from "./strand-detail";

/// spots — точки всіх волосин підряд: xyz і відкритість небу; whole — скільки волосин у повній зачісці.
export type Strands = { spots: DataTexture; seeds: Float32Array | Uint8Array; count: number; points: number; whole: number };
/// share — яка частка повної зачіски малюється; joints — скільки точок має стрічка здалеку; bulk — у скільки разів вона ширша, щоб рідший набір закривав шкіру; isBlended — справжня напівпрозорість замість маски згладжування: гладкіше впритул, але на полі дорожче за всю решту обличчя.
export type StrandDetail = { share: number; joints?: number; bulk?: number; isBlended?: boolean };
/// lock — скільки волосин намальовано на одній стрічці. thins — наскільки повільно волосини зникають, коли стають вужчими за піксель; solid — непрозорість решти відносно справжньої; loose — на скільки метрів волосина вибивається з пасма; fades — з якої частки пікселя коротка щетина лишається самій текстурі шкіри; gaps — матриці шрамів, на яких волосини не ростуть.
export type StrandLook = { root: string; tip: string; width: number; taper: number; gloss: number; spread: number; thins: number; solid: number; loose?: number; fades?: number; lock?: number; dyes?: StrandDyes; gaps?: readonly number[][] };
/// Сивина й другий колір: share — частка сивих волосин усюди, temples — на скронях; streak — бік пасма, 0 — фарбовано кінчики.
export type StrandDyes = { grey: string; share: number; temples: number; accent?: { color: string; streak: number } };
/// Голова й груди рухаються окремо: нижня частина довгого волосся лягає на плечі.
export type StrandPlace = { head: Matrix4; chest: Matrix4 };

/// Волосини, що ростуть із рухомої шкіри: брови й борода зсуваються з нею, вії повертаються з повікою довкола ока.
export type StrandFollow = { moves: DataTexture; shares: number[]; eye: readonly number[]; isLid: boolean };

const TEXTURE_WIDTH = 2000;
/// Точки лежать цілими числами по 0,03 мм від шиї: удвічі менше памʼяті, ніж дробові.
const SPOTS_PER_METRE = 32_000;
const SPOT_MIDDLE = 0.5;
/// Стільки волосин лежить в одному рядку текстури рухів, по тексель на вираз.
export const FOLLOW_ROW = 200;

const STILL_FACE = EXPRESSIONS.map(() => 0);

/// Пасмо за межами голови: другого кольору нема.
const NO_STREAK = 9;

/// Усі відмінності між волоссям, бородою, бровами й віями йдуть змінними: кожен #define тут — ще кілька програм, які гра збирає перед першим героєм.
const PLACE_STRAND = /* glsl */ `
uniform highp isampler2D uSpots; uniform float uLock,uPoints,uWidth,uTaper,uThins,uSolid,uLoose,uFades,uFollows; uniform bool uStraight; uniform vec2 uScreen; uniform mat4 uHead,uChest,uGaps[${MOST_SCARS}]; uniform int uGapCount; attribute vec2 seeds;
varying vec4 vHair; varying vec3 vWayView; varying float vAcross;
vec4 readSpot(float at){ int spot=int(float(gl_InstanceID)*uPoints+clamp(at,0.,uPoints-1.)+.5); return vec4(texelFetch(uSpots,ivec2(spot%${TEXTURE_WIDTH},spot/${TEXTURE_WIDTH}),0))/${SPOTS_PER_METRE}.+vec4(0.,${SPOT_MIDDLE},0.,0.); }
vec4 bend(float along,out vec3 way){
  float at=along*(uPoints-1.), from=min(floor(at),uPoints-2.), f=at-from; vec4 a=readSpot(from-1.),b=readSpot(from),c=readSpot(from+1.),d=readSpot(from+2.);
  vec4 found=.5*(2.*b+(c-a)*f+(2.*a-5.*b+4.*c-d)*f*f+(3.*b-a-3.*c+d)*f*f*f); way=.5*((c-a)+2.*(2.*a-5.*b+4.*c-d)*f+3.*(3.*b-a-3.*c+d)*f*f).xyz;
  vec3 turn=vec3(seeds.x*6.28,seeds.x*41.,seeds.x*97.)+vec3(3.1,2.3,2.7)*along; found.xyz+=sin(turn)*uLoose*smoothstep(.08,.9,along)*(.35+1.3*fract(seeds.x*23.7));
  /// Пряма стрічка лежить між хордою й вершиною своєї дуги: сама хорда на скронях іде під шкіру.
  if(uStraight){ float half_=(uPoints-1.)*.5; found.xyz+=.36*(readSpot(floor(half_))+readSpot(ceil(half_))-readSpot(0.)-readSpot(uPoints-1.)).xyz; }
  return found; }
uniform highp sampler2D uFollow; uniform float uFace[${EXPRESSIONS.length}]; uniform vec2 uEye;
void follow(inout vec3 p,inout vec3 way){ vec4 moved=vec4(0.); for(int shape=0;shape<${EXPRESSIONS.length};shape++) moved+=uFace[shape]*texelFetch(uFollow,ivec2(gl_InstanceID%${FOLLOW_ROW}*${EXPRESSIONS.length}+shape,gl_InstanceID/${FOLLOW_ROW}),0);
  if(uFollows<2.){ p+=moved.xyz; return; }
  mat2 turn=mat2(cos(moved.w),-sin(moved.w),sin(moved.w),cos(moved.w)); p.yz=turn*(p.yz-uEye)+uEye; way.yz=turn*way.yz; }
/// Коротка волосина не буває широким пасмом: інакше край чола й скроні стають лускою.
float findSlimness(){ return uLock>8.?clamp(distance(readSpot(0.).xyz,readSpot(uPoints-1.).xyz)/.08,.10,1.):1.; }
vec3 place(vec3 p){ float low=smoothstep(.66,.56,p.y); return mix((uHead*vec4(p,1.)).xyz,(uChest*vec4(p,1.)).xyz,low); }`;
const PUT_STRAND = /* glsl */ `
  vec3 course; vec4 spot=bend(position.y,course); float slimness=findSlimness();
  if(uFollows>0.) follow(spot.xyz,course);
  vec3 here=place(spot.xyz), before=here, after=place(spot.xyz+course/max(length(course),1e-7)*.002);
  vec4 seen=viewMatrix*modelMatrix*vec4(here,1.); vec3 way=normalize(mat3(viewMatrix)*mat3(modelMatrix)*(after-before));
  bool isNear=isPerspectiveMatrix(projectionMatrix); vec3 eye=isNear?normalize(-seen.xyz):vec3(0.,0.,1.);
  /// Пасмо лежить на голові, а не лише дивиться на камеру: інакше воно крутиться разом із поглядом.
  if(uLock>0.){ vec3 round=normalize(mat3(viewMatrix)*mat3(modelMatrix)*(here-place(vec3(0.,min(spot.y,.80)+.01,.035)))); eye=normalize(eye+round*.8); }
  vec3 aside=normalize(cross(way,eye));
  float pixel=(isNear?-seen.z:1.)*2./(projectionMatrix[1][1]*uScreen.y);
  float real=uWidth*mix(1.,uTaper,smoothstep(.35,1.,position.y))*slimness*mix(uLock>0.?.7:.25,1.,smoothstep(0.,.10,position.y))*(uLock>8.?.14+1.16*seeds.x:.3+seeds.x); float drawn=max(real,pixel*.95); float fill=real/drawn, kept=clamp(fill*uThins,0.,1.); if(fract(seeds.x*7.13+seeds.y*3.7)>kept) drawn=0.;
  if(uGapCount>0){ vec3 rooted=readSpot(0.).xyz; for(float at=0.;at<uPoints;at++){ vec3 lying=readSpot(at).xyz; if(distance(lying,rooted)>.006) break; for(int gap=0;gap<uGapCount;gap++) if(length((uGaps[gap]*vec4(lying,1.)).xyz)<.85+.3*seeds.y) drawn=0.; } }
  seen.xyz+=aside*position.x*drawn; vHair=vec4(spot.a,position.y,seeds); vWayView=way; vAcross=position.x*2.;`;

/// Скроня — від вилиці до чола збоку: там сивіють найперше.
export const FIND_DYES = /* glsl */ `
uniform bool uDyed; uniform vec2 uGreys; uniform float uStreak; varying vec2 vDyed;
vec2 findDyes(vec3 rooted,float along,float aside){ if(!uDyed) return vec2(0.);
  float temple=smoothstep(.042,.062,abs(rooted.x))*smoothstep(.70,.735,rooted.y)*smoothstep(.835,.795,rooted.y)*smoothstep(-.045,.01,rooted.z);
  return vec2(clamp(uGreys.x*1.08+uGreys.y*temple,0.,1.),uStreak==0.?smoothstep(.42,.86,along):exp(-pow((rooted.x-uStreak*.024)/.0125,2.))*smoothstep(.065,.09,rooted.z)*smoothstep(-.002,.012,aside*uStreak)); }`;

export const STRAND_FRAGMENT_PARS = /* glsl */ `${HERO_FRAGMENT_PARS}
uniform vec3 uRoot,uTip,uGreyDye,uAccent; uniform bool uDyed; uniform float uLock,uLoose,uGloss,uSpread; varying vec2 vDyed; varying vec4 vHair; varying vec3 vWayView; varying float vAcross; varying float vCover,vStack; varying vec3 vRound;
/// Корінь тане на перших міліметрах, а частка довжини в довгої й короткої стрижки різна.
#define ROOTS (uLock>8.?6.:1.)
vec3 strandWay, hue; float strandShade, seed, shine;
/// Сивіє кожна волосина окремо; здалеку пасмо бере їхню середину. Край пасма вплетено в сусіднє волосся, а корінь темніший: інакше це мазок фарби.
void dyeHair(float dice,float each){ if(!uDyed) return;
  float soft=max(dot(hue,vec3(.3,.5,.2)),.0001), silver=mix(vDyed.x,1.-smoothstep(vDyed.x-.12,vDyed.x+.06,dice+.06),each)*step(.001,vDyed.x);
  hue=mix(soft*pow(max(hue/soft,.0001),vec3(1.-min(1.,vDyed.x*${GREY_FADE}))),uGreyDye*mix(.72,1.18,seed),silver);
  float woven=vDyed.y*mix(.62,1.,dice)*mix(.55,1.,smoothstep(0.,.45,vHair.y)); hue=mix(sqrt(hue),sqrt(uAccent*mix(.45,.72,seed)),woven*.9); hue*=hue; }`;

/// Три шляхи світла у волосині: білий відблиск, пофарбований відблиск зсередини й світло наскрізь.
export const STRAND_LIGHT = /* glsl */ `
#undef RE_Direct
#define RE_Direct RE_Direct_Strand
float lobe(float x,float width){ return exp(-x*x/(2.*width*width))/(width*2.5066); }
void RE_Direct_Strand(const in IncidentLight light, const in vec3 p, const in vec3 n, const in vec3 v, const in vec3 cn, const in PhysicalMaterial material, inout ReflectedLight reflectedLight){
  float sinL=clamp(dot(strandWay,light.direction),-1.,1.), sinV=clamp(dot(strandWay,v),-1.,1.); float tilt=asin(sinL)+asin(sinV); float cosL=sqrt(max(0.,1.-sinL*sinL));
  vec3 flatL=normalize(light.direction-strandWay*sinL), flatV=normalize(v-strandWay*sinV); float turn=dot(flatL,flatV); float half_=sqrt(clamp(.5+.5*turn,0.,1.));
  float jitter=(seed-.5)*(ROOTS>1.?.40:.16); float face=clamp((dot(vRound,light.direction)+.45)/1.45,0.,1.); float reach=face*strandShade;
  float white=lobe(tilt+.10+jitter,ROOTS>1.?.13:.11)*half_*.25; float dyed=lobe(tilt-.14+jitter,.20)*exp(-1.6*(1.-turn)*.9)*.9; float through=lobe(tilt+.02,.24)*exp(-3.2*(1.+turn));
  reflectedLight.directSpecular+=light.color*cosL*uGloss*((white*.055+pow(hue,vec3(1.15))*dyed*.42)*reach*shine+sqrt(hue)*hue*through*.85*strandShade);
  reflectedLight.directDiffuse+=light.color*hue*RECIPROCAL_PI*(.35+.65*cosL)*mix(face,1.,.08)*strandShade*1.05;
}`;

const READ_STRAND = /* glsl */ `${HERO_READ_LIGHT}
  strandWay=normalize(vWayView); seed=vHair.z; shine=1.; float cover=vCover*(uLoose>0.?smoothstep(.0,.07,vHair.y*ROOTS-.13*fract(vHair.z*13.7+vHair.w*5.1)*fract(vHair.z*31.3)):1.-.92*smoothstep(.45,1.,vHair.y));
  float near=0., own=0.;
  /// Одна стрічка — пасмо з багатьох волосин: кожна має свій тон, свою довжину й свій корінь.
  if(uLock>0.){ float lane=(vAcross*.5+.5)*uLock+sin(vHair.y*4.+vHair.z*40.)*.4*vHair.y; own=fract(sin(floor(lane)*12.9898+vHair.z*78.233+vHair.w*37.719)*43758.5453); float other=fract(own*57.31); near=1.-smoothstep(.45,1.3,fwidth(lane)); float tuft=ROOTS>1.?mix(.5,own,near):own;
  float left=(1.-.22*tuft-.16*vAcross*vAcross-vHair.y)/.20, ends=1.-.42*own-.30*vAcross*vAcross, body=(uLoose>0.?1.:smoothstep(ends,ends-.16,vHair.y))*smoothstep(0.,.05,vHair.y*ROOTS-.10*other)*smoothstep(1.02,.86,abs(vAcross)+.22*other);
  float between=abs(fract(lane)-.5)*2., thin=mix(1.25,.62,smoothstep(.35,.95,vHair.y)), full=1.3*sqrt(clamp(left,0.,1.)), crisp=max(2.*fwidth(lane),.05); cover*=body*(uLoose>0.?mix(smoothstep(.0,.35,left),clamp((full-between)/crisp+.5,0.,1.)*step(0.,left),near):mix(min(thin,1.),smoothstep(thin+.12,thin-.12,between),near)); seed=mix(vHair.z,own,ROOTS>1.?.75*near:.75); if(ROOTS>1.) shine=mix(.55,.12+1.5*own*own,near)*(1.-.7*vAcross*vAcross); }
  float grit=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+vHair.z*97.3+vHair.w*31.7); diffuseColor.a=cover;
#ifdef ALPHA_TO_COVERAGE
  /// Маски сусідніх волосин збігаються й не додаються одна до одної, як напівпрозорі шари: густоту брови тримає сама волосина.
  if(uLoose==0.) cover=1.-pow(1.-cover,vStack);
  diffuseColor.a=floor(cover*4.+grit)*.25;
#endif
  if(diffuseColor.a<.004) discard;
  hue=mix(uRoot,uTip,smoothstep(.05,.95,vHair.y+(vHair.w-.5)*.5)); hue*=mix(vec3(1.),mix(vec3(.62,.58,.56),vec3(1.42,1.36,1.24),vHair.w),uSpread)*mix(.70,1.30,seed);
  float dice=fract(vHair.z*57.31+vHair.w*13.7); dyeHair(uLock>0.?mix(dice,fract(own*31.7),.75):dice,uLock>0.?near:1.);
  strandShade=mix(.26,1.,smoothstep(0.02,.75,vHair.x)); if(uLock>0.) strandShade*=mix(1.,.72,vAcross*vAcross*near)*mix(.62,1.,smoothstep(.0,.35,vHair.y));
  float cavity=strandShade; diffuseColor.rgb=hue; float wetness=uWet*smoothstep(.62,.95,open);`;

export const buildDyeUniforms = (dyes: StrandDyes | undefined) => ({ uDyed: { value: !!dyes }, uGreyDye: { value: new Color(dyes?.grey) }, uGreys: { value: new Vector2(dyes?.share, dyes?.temples) }, uAccent: { value: new Color(dyes?.accent?.color) }, uStreak: { value: dyes?.accent?.streak ?? NO_STREAK } });
/// Барви цього волосся: now малюється, own — рідна, щоб після зміни вернути саме її.
export type HairTone = { now: Color; own: Color };
export const listHairTones = (uniforms: Record<"uRoot" | "uTip" | "uGreyDye" | "uAccent", { value: Color }>): HairTone[] => [uniforms.uRoot, uniforms.uTip, uniforms.uGreyDye, uniforms.uAccent].map(({ value }) => ({ now: value, own: value.clone() }));
const buildGapUniforms = (gaps: readonly number[][]) => ({ uGapCount: { value: gaps.length }, uGaps: { value: Array.from({ length: MOST_SCARS }, (_, at) => (gaps[at] ? new Matrix4(...(gaps[at] as Matrix4Tuple)) : new Matrix4())) } });

/// У тіні видно лише силует: досить частини волосин, відповідно ширших.
const SHADOW_SHARE = 0.25;
const SHADOW_BULK = 4;

export function buildStrands(shared: SharedUniforms, strands: Strands, look: StrandLook, place: StrandPlace, bounds: Sphere, { share, joints = strands.points, bulk = 1, isBlended = false }: StrandDetail = { share: 1 }, follow: StrandFollow | null = null) {
  const drawn = Math.min(strands.count, Math.round(strands.whole * share));
  const geometry = buildRibbon(strands, drawn, joints, bounds);
  const screen = new Vector2(1, 1);
  const uniforms = {
    uLock: { value: look.lock ?? 0 }, uSpots: { value: strands.spots }, uPoints: { value: strands.points }, uWidth: { value: look.width * bulk * Math.sqrt(strands.whole / drawn) }, uStraight: { value: joints === 2 }, uTaper: { value: look.taper }, uThins: { value: look.thins }, uSolid: { value: look.solid }, uLoose: { value: look.loose ?? 0 }, uFades: { value: look.fades ?? 0 }, uScreen: { value: screen }, uHead: { value: place.head }, uChest: { value: place.chest },
    uRoot: { value: new Color(look.root) }, uTip: { value: new Color(look.tip) }, uGloss: { value: look.gloss }, uSpread: { value: look.spread },
    uFollows: { value: !follow ? 0 : follow.isLid ? 2 : 1 }, uFollow: { value: follow?.moves ?? null }, uFace: { value: follow?.shares ?? STILL_FACE }, uEye: { value: new Vector2(follow?.eye[1], follow?.eye[2]) }, ...buildDyeUniforms(look.dyes), ...buildGapUniforms(look.gaps ?? []),
  };
  // Стрічка завжди повернута до камери одним боком, тож другий прохід нічого б не додав.
  const layer = isBlended ? { transparent: true, depthWrite: false, forceSinglePass: true } : { alphaToCoverage: true };
  const material = patchHeroMaterial(new MeshStandardMaterial({ ...layer, side: 2, roughness: 0.6 }), isBlended ? "blended-strand" : "strand", shared, uniforms, patchStrand);
  const mesh = new Mesh(geometry, material);
  mesh.userData.tones = listHairTones(uniforms);
  const shadowScreen = new Vector2(1, 1);
  const shadows = [new MeshDepthMaterial({ depthPacking: RGBADepthPacking, side: 2 }), new MeshDistanceMaterial({ side: 2 })].map((shadow) => patchShadow(shadow, { ...uniforms, uScreen: { value: shadowScreen }, uWidth: { value: uniforms.uWidth.value * SHADOW_BULK * (look.lock ? 0.5 : 1) } }));
  [mesh.customDepthMaterial, mesh.customDistanceMaterial] = shadows;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.onBeforeRender = (renderer) => readScreen(renderer, screen);
  mesh.onBeforeShadow = (renderer) => { readScreen(renderer, shadowScreen); geometry.instanceCount = Math.ceil(drawn * SHADOW_SHARE); };
  mesh.onAfterShadow = () => { geometry.instanceCount = drawn; };
  return { mesh, dispose: () => [geometry, material, ...shadows].forEach((part) => part.dispose()) };
}

function readScreen(renderer: WebGLRenderer, into: Vector2) {
  const target = renderer.getRenderTarget();
  if (target) into.set(target.width, target.height);
  else renderer.getDrawingBufferSize(into);
}

export function paintStrandSpots(spots: Float32Array): DataTexture {
  const height = Math.ceil(spots.length / 4 / TEXTURE_WIDTH);
  const values = new Int16Array(TEXTURE_WIDTH * height * 4);
  for (let at = 0; at < spots.length; at += 1) values[at] = Math.round((spots[at] - (at % 4 === 1 ? SPOT_MIDDLE : 0)) * SPOTS_PER_METRE);
  const texture = new DataTexture(values, TEXTURE_WIDTH, height, RGBAIntegerFormat, ShortType);
  texture.needsUpdate = true;
  return texture;
}

export function readStrandRoot({ spots, points }: Strands, strand: number): number[] {
  const values = spots.image.data as Int16Array;
  return [0, 1, 2].map((axis) => values[strand * points * 4 + axis] / SPOTS_PER_METRE + (axis === 1 ? SPOT_MIDDLE : 0));
}

/// Волосини перемішані випадково, тож перша частка завжди рівномірно покриває голову.
function buildRibbon({ seeds }: Strands, count: number, points: number, bounds: Sphere): InstancedBufferGeometry {
  const geometry = new InstancedBufferGeometry();
  const corners = Array.from({ length: points * 2 }, (_, at) => [at % 2 ? 0.5 : -0.5, Math.floor(at / 2) / (points - 1), 0]).flat();
  const index = Array.from({ length: points - 1 }, (_, at) => [0, 1, 2, 2, 1, 3].map((corner) => corner + at * 2)).flat();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(corners), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(corners.map((_, at) => (at % 3 === 2 ? 1 : 0))), 3));
  geometry.setAttribute("seeds", new InstancedBufferAttribute(seeds, 2, seeds instanceof Uint8Array));
  geometry.setIndex(index);
  geometry.instanceCount = count;
  geometry.boundingSphere = bounds;
  return geometry;
}

function patchStrand(shader: WebGLProgramParametersWithUniforms) {
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", `#include <common>\n${HERO_VERTEX_PARS}${PLACE_STRAND}${FIND_DYES} varying float vCover,vStack; varying vec3 vRound;`)
    .replace("#include <begin_vertex>", `vec3 transformed=vec3(0.); ${PUT_STRAND} vDyed=findDyes(readSpot(0.).xyz,position.y+(seeds.y-.5)*.3,readSpot(uPoints*.4).x); vStack=1.+.85*kept/max(fill,.001); vCover=clamp(fill/max(kept,.001)*uSolid,0.,1.)*(uLock>8.?mix(.30,1.,smoothstep(.25,.65,slimness)):1.)*(uFades>0.?smoothstep(uFades*.5,uFades,fill):1.); vWorld=(modelMatrix*vec4(here,1.)).xyz;
  vec3 middle=place(vec3(0.,min(spot.y,.80)+.01,.035)); vRound=normalize(mat3(viewMatrix)*mat3(modelMatrix)*(here-middle)); vWorldNormal=normalize(mat3(modelMatrix)*(here-middle));`)
    .replace("#include <project_vertex>", "vec4 mvPosition=seen; gl_Position=projectionMatrix*mvPosition;")
    .replace("#include <worldpos_vertex>", "vec4 worldPosition=vec4(vWorld,1.);")
    .replace("#include <defaultnormal_vertex>", "#include <defaultnormal_vertex>\n transformedNormal=vec3(0.,0.,1.);");
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", `#include <common>\nuniform float uWet;\n${STRAND_FRAGMENT_PARS}`)
    .replace("#include <lights_physical_pars_fragment>", `#include <lights_physical_pars_fragment>\n${STRAND_LIGHT}`)
    .replace("#include <map_fragment>", READ_STRAND)
    .replace("#include <roughnessmap_fragment>", "float roughnessFactor=mix(.6,.42,wetness);")
    .replace("#include <normal_fragment_begin>", "vec3 normal=normalize(vRound); vec3 nonPerturbedNormal=normal; float faceDirection=1.;")
    .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\nmaterial.specularColor=vec3(.02);material.specularColorBlended=vec3(.02);material.specularF90=.02;")
    .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>\n${HERO_PUT_LIGHT}`)
    .replace("#include <fog_fragment>", HERO_PUT_FOG);
}

/// Сонце пише в тінь глибину, точкова лампа — відстань; без власного матеріалу для обох у тінь лягає непоставлена стрічка.
function patchShadow(material: Material, uniforms: Record<string, { value: unknown }>): Material {
  material.customProgramCacheKey = () => "strand-shadow";
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${PLACE_STRAND}`)
      .replace("#include <begin_vertex>", `vec3 transformed=vec3(0.); ${PUT_STRAND}`)
      .replace("#include <project_vertex>", "vec4 mvPosition=seen; gl_Position=projectionMatrix*mvPosition;")
      .replace("#include <worldpos_vertex>", "vec4 worldPosition=modelMatrix*vec4(here,1.);");
  };
  return material;
}
