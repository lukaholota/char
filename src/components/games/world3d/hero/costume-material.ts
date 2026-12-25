import { Color, type DataArrayTexture, DoubleSide, FrontSide, MeshPhysicalMaterial, Vector4, type IUniform } from "three";
import type { SharedUniforms } from "../world-material";
import { HERO_FRAGMENT_PARS, HERO_PUT_FOG, HERO_PUT_LIGHT, HERO_READ_LIGHT, HERO_VERTEX_PARS, HERO_VERTEX_WORLD, patchHeroMaterial } from "./hero-shading";

/// Порядок збігається з номерами матеріалів у пакетах костюма.
export const COSTUME_KINDS = ["velvet", "jacquard", "braid", "linen", "wool", "cloak", "satin", "leather", "dark", "brass", "steel", "spruce", "rib", "gut", "gem", "sole", "mail", "fur", "horn", "hide"] as const;
export type CostumeKind = (typeof COSTUME_KINDS)[number];
export type CostumeDyes = Partial<Record<CostumeKind, string>>;

type Finish = { dye: string; second: string; layer: number; tile: number; roughness: number; metal: number; sheen: number; bump: number; contrast: number; pattern: number; wear: number };
const finish = (dye: string, layer: number, tile: number, roughness: number, more: Partial<Finish> = {}): Finish =>
  ({ dye, second: dye, layer, tile, roughness, metal: 0, sheen: 0, bump: 1, contrast: 1, pattern: 0, wear: 0.2, ...more });

const FINISHES: Record<CostumeKind, Finish> = {
  velvet: finish("#17494c", 0, 0.28, 0.82, { sheen: 0.75, contrast: 1.5 }),
  jacquard: finish("#123c40", 1, 0.105, 0.6, { second: "#83734c", sheen: 0.3, pattern: 1, contrast: 0.5 }),
  braid: finish("#1b2a2c", 2, 0.05, 0.62, { second: "#c69547", pattern: 2, contrast: 0.7 }),
  linen: finish("#d8cbb0", 3, 0.27, 0.86, { sheen: 0.12, contrast: 1.3, wear: 0.1 }),
  wool: finish("#40332b", 4, 0.27, 0.9, { sheen: 0.18, contrast: 1.2 }),
  cloak: finish("#4d2238", 5, 0.285, 0.86, { sheen: 0.4, contrast: 1.6 }),
  satin: finish("#93703c", 6, 0.26, 0.42, { sheen: 0.2, contrast: 1.5 }),
  leather: finish("#6e4124", 7, 0.24, 0.55, { bump: 0.8, contrast: 0.7, wear: 0.9 }),
  dark: finish("#33211a", 8, 0.3, 0.5, { contrast: 1.4, wear: 0.9 }),
  brass: finish("#d6a24f", 9, 0.09, 0.3, { metal: 1, wear: 0.5 }),
  steel: finish("#878a87", 9, 0.22, 0.44, { metal: 1, bump: 0.22, contrast: 0.6, wear: 0.5 }),
  spruce: finish("#c08848", 10, 0.42, 0.34, { bump: 0.4, contrast: 0.45, wear: 0.35 }),
  rib: finish("#5a2c18", 11, 0.6, 0.28, { bump: 0.35, contrast: 0.55, wear: 0.35 }),
  gut: finish("#d9c7a0", 9, 0.2, 0.4, { bump: 0 }),
  gem: finish("#0f6b48", 9, 0.2, 0.06, { bump: 0, wear: 0 }),
  sole: finish("#2a1f19", 8, 0.3, 0.75, { wear: 0.9 }),
  mail: finish("#7e807c", 12, 0.085, 0.5, { metal: 0.9, bump: 0.9, contrast: 1.1, wear: 0.3 }),
  fur: finish("#5b4636", 13, 0.16, 0.92, { sheen: 0.35, bump: 0.8, contrast: 1.5, wear: 0.5 }),
  horn: finish("#4a3a30", 8, 0.3, 0.4, { bump: 0.35, contrast: 0.6, wear: 0.6 }),
  hide: finish("#5b3a2e", 14, 0.17, 0.5, { bump: 0.8, contrast: 0.9, wear: 0.5 }),
};

/// Шар тканини: яскравість навколо 1 і нахил поверхні; фарбу дають барвники.
export const CLOTH_LAYERS = 15;

const COUNT = COSTUME_KINDS.length;
const VERTEX_PARS = /* glsl */ `${HERO_VERTEX_PARS} attribute float kind; attribute vec2 shade; flat varying int vKind; varying vec2 vShade; varying vec2 vCloth;`;
const FRAGMENT_PARS = /* glsl */ `${HERO_FRAGMENT_PARS}
flat varying int vKind; varying vec2 vShade; varying vec2 vCloth; uniform float uWet; uniform highp sampler2DArray uCloth;
uniform vec3 uDyes[${COUNT}],uSecond[${COUNT}]; uniform vec4 uFacts[${COUNT}],uMore[${COUNT}]; uniform float uSheen[${COUNT}];`;

const READ_CLOTH = /* glsl */ `${HERO_READ_LIGHT}
  vec4 facts=uFacts[vKind], more=uMore[vKind]; vec2 at=vec2(vCloth.x/more.x,more.z>1.5?vCloth.y:vCloth.y/more.x); vec3 weave=texture(uCloth,vec3(at,facts.x)).rgb;
  float cloud=textureLod(uCloth,vec3(vCloth*1.7+float(vKind)*.37,9.),5.).r*2.-1.; float light=weave.r*2., cavity=vShade.x, edge=vShade.y*2.-1.;
  float gold=more.z<.5?0.:more.z<1.5?smoothstep(.8,1.08,light)*.42:smoothstep(.56,.72,light); vec3 albedo=mix(uDyes[vKind],uSecond[vKind],gold);
  albedo*=max(1.+(light-1.)*more.w,.05)*(1.+cloud*2.2); float deep=smoothstep(.95,.25,cavity), metal=max(facts.z,more.z>1.5?gold*.75:0.);
  albedo=mix(albedo,albedo*albedo*1.1+albedo*vec3(.18,.13,.15),deep*.75); float worn=smoothstep(.12,.7,edge+cloud*1.5)*facts.w; albedo=mix(albedo,albedo*1.5+vec3(.05,.035,.022),worn*(1.-metal*.6));
  albedo*=mix(1.,mix(.35,1.,smoothstep(.2,.9,cavity)),facts.z); metal*=1.-deep*.45; diffuseColor.rgb=albedo; float wetness=uWet*smoothstep(.62,.95,open)*(1.-facts.z); diffuseColor.rgb*=1.-wetness*.35;
  float rough=facts.y+(1.-light)*.12*more.w+cloud*1.4*(1.-facts.z*.4)-worn*.1+deep*.2+facts.z*abs(light-1.)*.35; if(more.z>1.5) rough=mix(rough,.4,gold);
  vec2 strokes=vCloth*vec2(2.2,19.); float brushed=textureGrad(uCloth,vec3(strokes,3.),dFdx(strokes),dFdy(strokes)).r*2.-1., smudge=textureLod(uCloth,vec3(vCloth*3.1+.3,9.),2.).r*2.-1.;
  rough+=(brushed*.14+smudge*.5)*facts.z; diffuseColor.rgb*=1.+(brushed*.16+smudge*.3)*facts.z;`;
/// У русі полотнище перевертається, а кістки плаща лише нахиляються: де нормаль розійшлася з гранню, править грань.
const PUT_NORMAL = /* glsl */ ` { vec3 facet=normalize(cross(dFdx(-vViewPosition),dFdy(-vViewPosition))); normal=normalize(mix(facet,normal,smoothstep(-.1,.45,dot(facet,normal)))); vec3 slope=vec3((weave.gb*2.-1.)*more.y,1.); normal=normalize(findFrame(-vViewPosition,normal,at)*normalize(slope)); }`;
/// Небо для відбиттів світле й нижче обрію, а заливка героя рівна: без цього сталь скидається на білу фарбу.
const DARKEN_METAL_GROUND = /* glsl */ `
  float skyward=inverseTransformDirection(reflect(-geometryViewDir,normal),viewMatrix).y, mirror=mix(1.,.3+.85*smoothstep(-.25,.4,skyward),metal);
  reflectedLight.indirectSpecular*=mirror; diffuseColor.rgb*=mix(1.,mirror*.5,metal);`;

export function createCostumeMaterial(shared: SharedUniforms, layers: IUniform<DataArrayTexture>, dyes: CostumeDyes = {}) {
  const facts = COSTUME_KINDS.map((kind) => ({ ...FINISHES[kind], dye: dyes[kind] ?? FINISHES[kind].dye }));
  const uniforms = {
    uCloth: layers, uDyes: { value: facts.map(({ dye }) => new Color(dye)) }, uSecond: { value: facts.map(({ second }) => new Color(second)) }, uSheen: { value: facts.map(({ sheen }) => sheen) },
    uFacts: { value: facts.map(({ layer, roughness, metal, wear }) => new Vector4(layer, roughness, metal, wear)) }, uMore: { value: facts.map(({ tile, bump, pattern, contrast }) => new Vector4(tile, bump, pattern, contrast)) },
  };
  // Підкладка — окремі трикутники: виворіт не малюємо, інакше в русі вона прорізає верх.
  const material = new MeshPhysicalMaterial({ side: FrontSide, shadowSide: DoubleSide, sheen: 1, sheenRoughness: 0.38, sheenColor: "#ffffff" });
  return patchHeroMaterial(material, "costume", shared, uniforms, (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX_PARS}`)
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvKind=int(kind+.5); vShade=shade; vCloth=uv;")
      .replace("#include <project_vertex>", `#include <project_vertex>\n${HERO_VERTEX_WORLD}`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAGMENT_PARS}`)
      .replace("#include <map_fragment>", READ_CLOTH)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=clamp(rough*(1.-wetness*.45),.06,1.);")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor=metal;")
      .replace("#include <normal_fragment_maps>", PUT_NORMAL)
      .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\nmaterial.sheenColor=(albedo*1.6+.03)*uSheen[vKind]*mix(.25,1.,cavity); { float matt=mix(1.,.06,smoothstep(.6,.85,facts.y)*(1.-facts.z)); material.specularColor*=matt; material.specularColorBlended*=matt; material.specularF90*=matt; }")
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>\n${DARKEN_METAL_GROUND}\n${HERO_PUT_LIGHT}
  float shine=smoothstep(.05,.7,cavity); reflectedLight.directSpecular*=shine; reflectedLight.indirectSpecular*=mix(.5,1.,shine); reflectedLight.directDiffuse*=mix(.72,1.,smoothstep(.1,.8,cavity));`)
      .replace("#include <fog_fragment>", HERO_PUT_FOG);
  });
}
