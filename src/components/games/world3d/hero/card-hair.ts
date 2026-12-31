import { BufferAttribute, BufferGeometry, Color, Mesh, MeshDepthMaterial, MeshDistanceMaterial, MeshStandardMaterial, RGBADepthPacking, TextureLoader, type Material, type Matrix4, type Sphere, type Texture, type WebGLProgramParametersWithUniforms } from "three";
import type { SharedUniforms } from "../world-material";
import type { Cage } from "./cage";
import { HERO_PUT_FOG, HERO_PUT_LIGHT, HERO_READ_LIGHT, HERO_VERTEX_PARS, patchHeroMaterial } from "./hero-shading";
import { layStrands, pressStrands, tuckStrands, type ClothReach, type HairPress, type Lid } from "./lay-hair";
import { buildDyeUniforms, FIND_DYES, listHairTones, STRAND_FRAGMENT_PARS, STRAND_LIGHT, type StrandLook, type StrandPlace } from "./strand-hair";
import type { HeroPack } from "./hero-pack";

/// Зачіска готовими картками: сітка з текстурою пасом замість інстансованих стрічок.
type CardTexture = { gain: [number, number]; roots: [number, number]; ragged: number };
export type CardPack = HeroPack<{ step: number; map: Texture } & CardTexture>;

export type HairRoom = { press?: HairPress; reach?: ClothReach; lid?: Lid | null };

export async function loadCardMap(root: string, name: string): Promise<Texture> {
  const map = await new TextureLoader().loadAsync(`${root}/strands/${name}.webp`);
  map.anisotropy = 8;
  return map;
}

const PLACE_CARD = /* glsl */ `
uniform mat4 uHead,uChest; attribute vec3 way,grown; attribute vec2 card,facts; varying vec2 vCard;
vec3 place(vec3 p){ float low=smoothstep(.66,.56,p.y); return mix((uHead*vec4(p,1.)).xyz,(uChest*vec4(p,1.)).xyz,low); }`;

/// Далеко волосини тонші за піксель і зникають: відсіч слабшає разом із мірою зменшення.
const READ_COVER = /* glsl */ `
uniform vec2 uGain;
float readCover(vec2 at,out vec2 light){ vec4 found=texture2D(uCards,at); light=found.gb; vec2 span=max(abs(dFdx(at)),abs(dFdy(at)))*vec2(textureSize(uCards,0)); float far=max(0.,log2(max(span.x,span.y))); return clamp(found.r*(mix(at.x<.52?uGain.x:uGain.y,1.2,smoothstep(.45,.9,at.y))+far*.55),0.,1.); }`;

/// Рисунок волосин на картах у середньому 0.69, тож без надбавки та сама фарба темніша, ніж на пасмах.
const CARD_BRIGHTNESS = 1.5;

/// На обрисі голови крізь корені видно небо, тож там картка суцільна.
const READ_CARD = /* glsl */ `${HERO_READ_LIGHT}
  vec2 read; float cover=readCover(vCard,read); float light=read.x; seed=.5+(read.y-.5)*.55+(vHair.z-.5)*.12; shine=.55;
  float edge=max(fwidth(cover),.12); cover=clamp((cover-.34)/edge*.5+.5,0.,1.)*smoothstep(uRoots.x,uRoots.y,vHair.y+(read.y-.5)*uRagged);
  cover=max(cover,smoothstep(.5,.3,abs(normalize(vRound).z))*smoothstep(.45,.25,vHair.y));
  float grit=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+vHair.z*97.3); diffuseColor.a=floor(cover*4.+grit)*.25; if(diffuseColor.a<.004) discard;
  strandWay=normalize(vWayView); hue=mix(uRoot,uTip,smoothstep(.05,.95,vHair.w+(seed-.5)*.4))*mix(.9,1.1,seed);
  dyeHair(fract(read.y*7.31+vHair.z*57.31),smoothstep(3.,1.,length(fwidth(vCard)*vec2(textureSize(uCards,0))))); hue*=light*${CARD_BRIGHTNESS};
  strandShade=mix(.4,1.,smoothstep(.0,.8,vHair.x))*mix(.5,1.,smoothstep(.05,.3,vHair.y));
  float cavity=strandShade; diffuseColor.rgb=hue; float wetness=uWet*smoothstep(.62,.95,open);`;

/// Понад 8 волосин у пасмі світло волосся рахує як для довгої зачіски; саме число картці байдуже.
const CARD_LOCK = 9;

export function* buildCards(shared: SharedUniforms, pack: CardPack, look: StrandLook, place: StrandPlace, bounds: Sphere, cage: Cage | null, room: HairRoom) {
  const geometry = yield* buildCardMesh(pack, cage, room);
  geometry.boundingSphere = bounds;
  const uniforms = { uCards: { value: pack.map }, uGain: { value: pack.gain }, uRoots: { value: pack.roots }, uRagged: { value: pack.ragged }, uHead: { value: place.head as Matrix4 }, uChest: { value: place.chest as Matrix4 }, uRoot: { value: new Color(look.root) }, uTip: { value: new Color(look.tip) }, uGloss: { value: look.gloss }, uSpread: { value: look.spread }, uLoose: { value: 0 }, uLock: { value: CARD_LOCK }, ...buildDyeUniforms(look.dyes) };
  const material = patchHeroMaterial(new MeshStandardMaterial({ alphaToCoverage: true, side: 2, roughness: 0.6 }), "card-hair", shared, uniforms, patchCard);
  const mesh = new Mesh(geometry, material);
  mesh.userData.tones = listHairTones(uniforms);
  /// Для alphaToCoverage рендерер сам ставить тіні alphaTest 0.5; без нього тут тіньова програма збиралася б двічі.
  const shadows = [new MeshDepthMaterial({ depthPacking: RGBADepthPacking, side: 2, alphaTest: 0.5 }), new MeshDistanceMaterial({ side: 2, alphaTest: 0.5 })].map((shadow) => patchCardShadow(shadow, uniforms));
  [mesh.customDepthMaterial, mesh.customDistanceMaterial] = shadows;
  mesh.castShadow = mesh.receiveShadow = true;
  const { count } = geometry.drawRange;
  mesh.onBeforeShadow = () => geometry.setDrawRange(count, geometry.index!.count - count);
  mesh.onAfterShadow = () => geometry.setDrawRange(0, count);
  return { mesh, dispose: () => [geometry, material, ...shadows].forEach((part) => part.dispose()) };
}

/// Широкі картки, підняті лише наполовину, стирчать крізь стійкий комір: ззаду вони лягають поверх нього повністю.
const COLLAR_REACH = 0.05;

/// Кути карток у метрах, по чотири числа на кут, як і точки пасом.
export function readCardSpots(pack: CardPack): Float32Array {
  const steps = pack.read("spots");
  const spots = new Float32Array((steps.length / 3) * 4);
  for (let at = 0; at < steps.length / 3; at += 1) for (let axis = 0; axis < 3; axis += 1) spots[at * 4 + axis] = steps[at * 3 + axis] * pack.step;
  return spots;
}

function* buildCardMesh(pack: CardPack, cage: Cage | null, { press, reach, lid }: HairRoom): Generator<void, BufferGeometry> {
  const [ways, uvs, facts, index] = ["ways", "uvs", "facts", "index"].map((part) => pack.read(part));
  const spots = readCardSpots(pack);
  const count = spots.length / 4;
  if (cage) yield* cage.pushSteps(spots, 4);
  if (press) pressStrands(spots, press);
  if (reach) layStrands(spots, reach, COLLAR_REACH);
  if (lid) tuckStrands(spots, lid, reach);
  yield;
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(Float32Array.from({ length: count * 3 }, (_, at) => spots[Math.floor(at / 3) * 4 + (at % 3)]), 3));
  geometry.setAttribute("way", new BufferAttribute(ways, 3, true));
  geometry.setAttribute("grown", new BufferAttribute(findCardRoots(spots, uvs), 3));
  geometry.setAttribute("card", new BufferAttribute(uvs, 2, true));
  geometry.setAttribute("facts", new BufferAttribute(facts, 2, true));
  yield;
  const [whole, shade] = [index, buildShadeIndex(uvs)].map((part) => (lid && !press ? keepBelowHelmet(part, spots) : part));
  const both = new Uint32Array(whole.length + shade.length);
  both.set(whole);
  both.set(shade, whole.length);
  geometry.setIndex(new BufferAttribute(both, 1));
  geometry.setDrawRange(0, whole.length);
  return geometry;
}

/// Кути картки йдуть рядами від кореня: перший ряд, де довжина нульова, і є її корінь.
function listCards(uvs: ArrayLike<number>) {
  const cards: { first: number; width: number; next: number }[] = [];
  const count = uvs.length / 2;
  for (let first = 0; first < count; ) {
    let grown = first;
    while (grown < count && uvs[grown * 2 + 1] === 0) grown += 1;
    let next = grown;
    while (next < count && uvs[next * 2 + 1] !== 0) next += 1;
    if (grown === first) throw new Error("Картка зачіски починається не з кореня");
    cards.push({ first, width: grown - first, next });
    first = next;
  }
  return cards;
}

export function findCardRoots(spots: Float32Array, uvs: ArrayLike<number>): Float32Array {
  const roots = new Float32Array((spots.length / 4) * 3);
  for (const { first, width, next } of listCards(uvs)) for (let axis = 0; axis < 3; axis += 1) {
    let sum = 0;
    for (let at = first; at < first + width; at += 1) sum += spots[at * 4 + axis];
    for (let at = first; at < next; at += 1) roots[at * 3 + axis] = sum / width;
  }
  return roots;
}

/// У тіні видно лише силует: картці досить країв і кількох вигинів.
const SHADE_BENDS = 5;

export function buildShadeIndex(uvs: ArrayLike<number>): number[] {
  return listCards(uvs).flatMap(({ first, width, next }) => {
    const last = (next - first) / width - 1, bends = Math.min(last, SHADE_BENDS);
    const rows = Array.from({ length: bends + 1 }, (_, bend) => first + Math.round((bend * last) / bends) * width);
    return rows.slice(1).flatMap((row, at) => { const [left, right] = [rows[at], rows[at] + width - 1]; return [left, right, row, row, right, row + width - 1]; });
  });
}

/// Шолом без місця для зачіски: видно лише пасма, що виходять з-під його краю ззаду й збоку.
const [HELMET_TOP, HELMET_FRONT] = [0.725, 0.045];
export const keepBelowHelmet = (index: ArrayLike<number>, spots: Float32Array) => Uint32Array.from(index).filter((_, at, all) => {
  const first = at - (at % 3);
  return [0, 1, 2].every((corner) => { const spot = all[first + corner] * 4; return spots[spot + 1] < HELMET_TOP && spots[spot + 2] < HELMET_FRONT; });
});

function patchCard(shader: WebGLProgramParametersWithUniforms) {
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", `#include <common>\n${HERO_VERTEX_PARS}${PLACE_CARD}${FIND_DYES} varying vec4 vHair; varying vec3 vWayView,vRound;`)
    .replace("#include <beginnormal_vertex>", "vec3 objectNormal=vec3(0.,0.,1.);")
    .replace("#include <begin_vertex>", `vec3 here=place(position), transformed=here, middle=place(vec3(0.,min(position.y,.80)+.01,.035)); vWorld=(modelMatrix*vec4(here,1.)).xyz; vWorldNormal=normalize(mat3(modelMatrix)*(here-middle));
  mat3 turn=mat3(viewMatrix)*mat3(modelMatrix); vRound=turn*normalize(here-middle); vWayView=turn*normalize(place(position+way*.004)-here); vCard=card; vHair=vec4(facts.x,card.y,facts.y,smoothstep(.86,.56,position.y)); float side=abs(grown.x)<.012?sign(position.x)*(.024+max(0.,.118-grown.z)*.6):grown.x; vDyed=findDyes(vec3(side,grown.yz),card.y+(facts.y-.5)*.3,uStreak);`)
    .replace("#include <worldpos_vertex>", "vec4 worldPosition=vec4(vWorld,1.);");
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", `#include <common>\nuniform float uWet,uRagged; uniform vec2 uRoots; uniform sampler2D uCards; varying vec2 vCard;\n${STRAND_FRAGMENT_PARS}${READ_COVER}`)
    .replace("#include <lights_physical_pars_fragment>", `#include <lights_physical_pars_fragment>\n${STRAND_LIGHT}`)
    .replace("#include <map_fragment>", READ_CARD)
    .replace("#include <roughnessmap_fragment>", "float roughnessFactor=mix(.6,.42,wetness);")
    .replace("#include <normal_fragment_begin>", "vec3 normal=normalize(vRound); vec3 nonPerturbedNormal=normal; float faceDirection=1.;")
    .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\nmaterial.specularColor=vec3(.02);material.specularColorBlended=vec3(.02);material.specularF90=.02;")
    .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>\n${HERO_PUT_LIGHT}`)
    .replace("#include <fog_fragment>", HERO_PUT_FOG);
}

function patchCardShadow(material: Material, uniforms: Record<string, { value: unknown }>): Material {
  material.customProgramCacheKey = () => "card-hair-shadow";
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${PLACE_CARD}`)
      .replace("#include <begin_vertex>", "vec3 transformed=place(position); vCard=card;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nuniform sampler2D uCards; varying vec2 vCard;${READ_COVER}`)
      .replace("#include <map_fragment>", "vec2 light; if(readCover(vCard,light)<.45) discard;");
  };
  return material;
}
