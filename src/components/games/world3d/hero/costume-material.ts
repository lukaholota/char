import { Color, type DataArrayTexture, DoubleSide, FrontSide, MeshPhysicalMaterial, ShaderChunk, Vector4, type IUniform } from "three";
import { SKIP_UNLIT, type SharedUniforms } from "../world-material";
import { HERO_FRAGMENT_PARS, HERO_PUT_FOG, HERO_PUT_LIGHT, HERO_READ_LIGHT, HERO_VERTEX_PARS, HERO_VERTEX_WORLD, patchHeroMaterial } from "./hero-shading";
import { type HeroPelt, listPeltUniforms, PELT_GLSL, PELT_PUT_REST, PELT_VERTEX } from "./pelt";
import { type HeroSlime, listSlimeUniforms, SLIME_GLSL } from "./slime";

/// Порядок збігається з номерами матеріалів у пакетах костюма.
export const COSTUME_KINDS = ["velvet", "jacquard", "braid", "linen", "wool", "cloak", "satin", "leather", "dark", "brass", "steel", "spruce", "rib", "gut", "gem", "sole", "mail", "fur", "horn", "hide", "wrinkled", "pelt", "keratin", "plate", "slime"] as const;
export type CostumeKind = (typeof COSTUME_KINDS)[number];
export type CostumeDyes = Partial<Record<CostumeKind, string>>;

type Finish = { dye: string; second: string; layer: number; tile: number; roughness: number; metal: number; sheen: number; bump: number; contrast: number; pattern: number; wear: number };
const finish = (dye: string, layer: number, tile: number, roughness: number, more: Partial<Finish> = {}): Finish =>
  ({ dye, second: dye, layer, tile, roughness, metal: 0, sheen: 0, bump: 1, contrast: 1, pattern: 0, wear: 0.2, ...more });

const FINISHES: Record<CostumeKind, Finish> = {
  velvet: finish("#17494c", 0, 0.28, 0.82, { sheen: 0.75, contrast: 1.5, wear: 0.45 }),
  jacquard: finish("#123c40", 1, 0.105, 0.6, { second: "#83734c", sheen: 0.3, pattern: 1, contrast: 0.5 }),
  braid: finish("#1b2a2c", 2, 0.05, 0.78, { second: "#94794c", pattern: 2, contrast: 0.7 }),
  linen: finish("#d8cbb0", 3, 0.27, 0.86, { sheen: 0.12, contrast: 1.3, wear: 0.1 }),
  wool: finish("#40332b", 4, 0.27, 0.9, { sheen: 0.18, contrast: 1.2 }),
  cloak: finish("#4d2238", 5, 0.285, 0.86, { sheen: 0.4, contrast: 1.6 }),
  satin: finish("#93703c", 6, 0.26, 0.6, { sheen: 0.2, contrast: 1.5 }),
  leather: finish("#6e4124", 7, 0.24, 0.68, { contrast: 0.7, wear: 0.9 }),
  dark: finish("#33211a", 8, 0.3, 0.5, { contrast: 1.4, wear: 0.9 }),
  brass: finish("#d6a24f", 9, 0.09, 0.3, { metal: 1, wear: 0.5 }),
  steel: finish("#878a87", 9, 0.22, 0.44, { metal: 1, bump: 0.22, contrast: 0.6, wear: 1 }),
  spruce: finish("#c08848", 10, 0.42, 0.34, { bump: 0.4, contrast: 0.45, wear: 0.35 }),
  rib: finish("#5a2c18", 11, 0.6, 0.28, { bump: 0.35, contrast: 0.55, wear: 0.35 }),
  gut: finish("#d9c7a0", 9, 0.2, 0.4, { bump: 0 }),
  gem: finish("#0f6b48", 9, 0.2, 0.06, { bump: 0, wear: 0 }),
  sole: finish("#2a1f19", 8, 0.3, 0.75, { wear: 0.9 }),
  mail: finish("#7e807c", 12, 0.085, 0.5, { metal: 0.9, bump: 0.9, contrast: 1.1, wear: 0.3 }),
  fur: finish("#5b4636", 13, 0.16, 0.92, { sheen: 0.35, bump: 0.8, contrast: 1.5, wear: 0.5 }),
  horn: finish("#4a3a30", 8, 0.3, 0.4, { bump: 0.35, contrast: 0.6, wear: 0.6 }),
  hide: finish("#5b3a2e", 14, 0.17, 0.5, { bump: 0.8, contrast: 0.9, wear: 0.5 }),
  wrinkled: finish("#8b8580", 7, 0.4, 0.68, { bump: 0.8, wear: 0.15 }),
  // pattern 3 — жива шерсть: друга частка shade тримає не край, а маску від світлого до темного.
  pelt: finish("#b98a4c", 13, 0.045, 0.92, { sheen: 0.3, bump: 0.45, contrast: 0.7, pattern: 3, wear: 0 }),
  keratin: finish("#b9a582", 8, 0.3, 0.68, { bump: 0.3, contrast: 0.5, pattern: 3, wear: 0 }),
  slime: finish("#2f9a68", 9, 0.3, 0.12, { bump: 0, contrast: 0, pattern: 3, wear: 0 }),
  plate: finish("#878a87", 9, 0.22, 0.4, { metal: 1, bump: 0.2, contrast: 0.5, pattern: 3, wear: 0 }),
};

/// Шар тканини: яскравість навколо 1 і нахил поверхні; фарбу дають барвники.
export const CLOTH_LAYERS = 15;

const COUNT = COSTUME_KINDS.length;
const VERTEX_PARS = /* glsl */ `${HERO_VERTEX_PARS} attribute float kind; attribute vec2 shade; flat varying int vKind; varying vec2 vShade; varying vec3 vCloth; ${PELT_VERTEX}`;
const FRAGMENT_PARS = /* glsl */ `${HERO_FRAGMENT_PARS}
flat varying int vKind; varying vec2 vShade; varying vec3 vCloth; uniform float uWet,uWorn; uniform highp sampler2DArray uCloth;
uniform vec3 uDyes[${COUNT}],uSecond[${COUNT}]; uniform vec4 uFacts[${COUNT}],uMore[${COUNT}]; uniform float uSheen[${COUNT}];
${PELT_GLSL}
${SLIME_GLSL}
const int PELT=${COSTUME_KINDS.indexOf("pelt")}, KERATIN=${COSTUME_KINDS.indexOf("keratin")}, SLIME=${COSTUME_KINDS.indexOf("slime")}; // uv.y від 4 — махове перо крила: смуги пір'я вже виліплені`;

/// Поріг стін тут зрізав би відблиск каменя й сталі від далекої лампи, тож минаємо лише лампи, що не додають нічого.
const SKIP_IDLE_LAMPS = SKIP_UNLIT.replace(">.004", ">0.");
/// Сталь, шкіра й дерево ворсу не мають.
const DIRECT_LIGHT = ShaderChunk.lights_physical_pars_fragment
  .replace("sheenSpecularDirect += irradiance", "if(material.sheenColor.g>0.){ sheenSpecularDirect += irradiance")
  .replace("irradiance *= sheenEnergyComp;", "irradiance *= sheenEnergyComp; }");

/// Дорога витирає й бруднить поділ, майстерня ще й плямить полотняний фартух.
export const WORN_KINDS = ["road", "workshop", "grave"] as const;
export type WornKind = (typeof WORN_KINDS)[number];
/// Плями зілля на фартусі: де по полотну, висота й розмах у метрах, сила.
const SPILLS = [[0.05, 0.92, 0.02, 0.9], [-0.045, 0.85, 0.027, 0.55], [0.004, 0.75, 0.014, 0.35], [-0.062, 1.12, 0.016, 0.7]];
/// Дірки в лахмітті й рани: де в позі спокою (x, y), напіврозмахи, нахил, чи це рана з ребрами, спереду (1) чи ззаду (-1). Метри.
const TEARS = [[0.085, 1.27, 0.08, 0.105, 0.3, 1, 1], [-0.1, 1.1, 0.038, 0.095, 0.9, 0, 1], [-0.14, 1.36, 0.03, 0.085, -0.7, 0, 1], [-0.11, 0.45, 0.036, 0.08, -0.4, 0, 1], [-0.06, 1.22, 0.075, 0.095, -0.2, 1, -1], [0.12, 1.02, 0.036, 0.095, 1.1, 0, -1]];
/// Мрець у лахмітті: одяг у землі й запеклій крові, крізь дірки — мертва шкіра та ребра.
const SOIL_GRAVE = /* glsl */ `
    if(uWorn>2.5 && facts.z<.5){
      float ragged=(texture(uCloth,vec3(vRest.xy*5.+.13,9.)).r*2.-1.)*.7+(texture(uCloth,vec3(vRest.xy*13.+.71,9.)).r*2.-1.)*.45;
      float fray=(texture(uCloth,vec3(vRest.xy*vec2(31.,9.)+.37,9.)).r*2.-1.)*.4;
      albedo*=mix(vec3(1.),vec3(.45,.38,.28),smoothstep(-.15,.45,blot+(.85-vRest.y)*.9)*.85);
      albedo=mix(albedo,vec3(.045,.007,.004),smoothstep(.22,.5,speck*.6+blot*.7+(vRest.y-1.15)*.5)*.85);
      ${TEARS.map(([x, y, wide, tall, lean, isWound, side]) => `if(vRest.z*${side.toFixed(1)}>0.){ vec2 spot=mat2(${Math.cos(lean).toFixed(3)},${(-Math.sin(lean)).toFixed(3)},${Math.sin(lean).toFixed(3)},${Math.cos(lean).toFixed(3)})*(vRest.xy-vec2(${x},${y}))/vec2(${wide},${tall}); float hole=length(spot)+ragged*.55+fray${isWound ? "+sin(atan(spot.y,spot.x)*4.+1.)*.2+sin(atan(spot.y,spot.x)*9.+2.)*.12" : ""};
        albedo*=mix(vec3(1.),vec3(.34,.27,.22),smoothstep(1.6,1.05,hole));
        if(hole<1.){ albedo=${isWound ? `mix(vec3(.03,.003,.002),vec3(.17,.022,.014),smoothstep(-.1,.45,ragged+speck*.5)); float rib=abs(fract((vRest.y+(vRest.x-(${x}))*(vRest.x-(${x}))*7.+ragged*.006)*30.)-.5)/.24; albedo=mix(albedo,vec3(.25,.19,.1)*(1.-.75*rib*rib),smoothstep(1.,.75,rib)*smoothstep(.85,.45,hole+speck*.3)); albedo=mix(albedo,vec3(.085,.02,.013)*(.6+speck*.8),smoothstep(.78,.97,hole))` : "mix(vec3(.012,.01,.008),vec3(.23,.23,.17),smoothstep(.95,.35,hole)*(.8+ragged*.5))"}; metal=0.; } }`).join("\n      ")}
      ${TEARS.filter((tear) => tear[5]).map(([x, y, wide, tall, , , side]) => `if(vRest.z*${side.toFixed(1)}>0.){ float run=smoothstep(${(wide * 0.55).toFixed(3)},${(wide * 0.2).toFixed(3)},abs(vRest.x-(${x})+ragged*.025))*step(vRest.y,${y})*smoothstep(${(y - 0.36).toFixed(3)},${(y - 0.1).toFixed(3)},vRest.y); albedo=mix(albedo,vec3(.05,.004,.002),run*step(${tall},${y}-vRest.y+ragged*.03)*.9); }`).join(" ")}
    }`;
/// Ношений одяг: шкіра витерта на ребрах, поділ темніший від землі вгору, над ним рідкі бризки. vCloth.z — висота в позі спокою.
/// shortcut: полотно подолу вдвічі ширше за свою розгортку, тож на халявах бризки виходять вузькими; міряти розгортку, якщо їх видно зблизька.
const SOIL_CLOTH = /* glsl */ `
  float soil=0.; if(uWorn>0.){
    float blot=textureLod(uCloth,vec3(vCloth.xy*2.6+.61,9.),4.).r*2.-1., speck=textureLod(uCloth,vec3(vCloth.xy*4.3+.27,9.),2.).r*2.-1.;
    float rub=smoothstep(.02,.4,edge+(blot*1.6+speck*.5)*smoothstep(.8,1.05,vCloth.z))*mix(.4,1.,smoothstep(.5,.9,facts.w))*(1.-facts.z); albedo=mix(albedo,albedo*1.7+vec3(.030,.020,.013),rub*.75); albedo*=1.-deep*(vKind==3?.12:.4);
    vec2 cloth=vCloth.xy*vec2(2.,1.); float span=fwidth(vCloth.z), near=1.-smoothstep(.0015,.004,span), grit=(texture(uCloth,vec3(cloth*13.,9.)).r*2.-1.)*near, crumb=(texture(uCloth,vec3(cloth*3.7,4.)).r*2.-1.)*near;
    float rise=vCloth.z-(vKind==3?.36:.14); soil=smoothstep(.29,.06,rise+grit*.55+crumb*.07);
    vec2 cell=cloth*14., home=floor(cell); vec3 dice=fract(sin(vec3(dot(home,vec2(127.1,311.7)),dot(home,vec2(269.5,183.3)),dot(home,vec2(419.2,371.9))))*43758.5);
    float drop=mix(.026,.07,dice.z), blur=span*14.; soil=max(soil,smoothstep(drop+blur,drop-blur,length(cell-home-.2-dice.xy*.6))*step(fract(dice.z*57.),.38*smoothstep(.55,.2,rise))*step(.12,rise)*near*.8);
    if(uWorn>1.5 && vKind==3){ albedo*=vec3(.90,.865,.81); ${SPILLS.map(([x, y, reach, force]) => `{ float away=length(vCloth.xz-vec2(${x.toFixed(3)},${y.toFixed(3)}))/${reach.toFixed(3)}+grit*1.4+speck*4.5; albedo*=mix(vec3(1.),mix(vec3(.82,.76,.58),vec3(.52,.44,.31),smoothstep(.3,1.,away)),smoothstep(1.12,.9,away)*${force}); }`).join(" ")} }
    albedo=albedo*mix(vec3(1.),vec3(.71,.645,.55),soil)+vec3(.020,.015,.010)*smoothstep(.12,-.02,rise)*deep;
    ${SOIL_GRAVE}
  }`;
const READ_CLOTH = /* glsl */ `${HERO_READ_LIGHT.trimEnd()}${SKIP_IDLE_LAMPS}
  vec4 facts=uFacts[vKind], more=uMore[vKind]; bool isGrown=more.z>2.5, isBraid=more.z>1.5&&!isGrown;
  if(vKind==PELT){ more.yw*=mix(.15,1.,smoothstep(.03,.16,vCloth.y)*smoothstep(.0,.3,abs(sin(vCloth.x*14.96)))); facts.y=mix(.42,facts.y,max(smoothstep(.018,.026,vCloth.y),smoothstep(.86,.74,vShade.y))); }
  vec2 at=vec2(vCloth.x/more.x,isBraid?vCloth.y:vCloth.y/more.x); if(vKind==PELT&&uPelt.x==1.) at=combNape(vCloth.xy,vCloth.xy)/more.x; vec3 weave=texture(uCloth,vec3(at,facts.x)).rgb;
  if(vKind==${COSTUME_KINDS.indexOf("hide")}) weave=mix(vec3(.5),weave,smoothstep(0.,.25,vShade.y));
  float cloud=textureLod(uCloth,vec3(vCloth.xy*1.7+float(vKind)*.37,9.),5.).r*2.-1.; float light=weave.r*2., cavity=clamp(vShade.x,0.,1.), edge=clamp(vShade.y,0.,1.)*2.-1.;
  float gold=more.z<.5||isGrown?0.:more.z<1.5?smoothstep(.8,1.08,light)*.42:smoothstep(.56,.72,light); vec3 albedo=mix(uDyes[vKind],uSecond[vKind],gold);
  if(uCat.a>0.&&vKind==PELT){ catLong=vCloth.y-2.2; catPart=vCloth.y>7.5?5.:vCloth.y>6.25?3.:vCloth.y>5.?2.:vCloth.y>1.5?1.:vCloth.y<.018&&vShade.y>.6?4.:0.; if(isBareCat()) more.yw*=.12; }
  if(isGrown){ float spots=vKind==PELT&&uPelt.y>0.?findHeadSpots(vCloth.xy)*uPelt.y*smoothstep(.12,.24,vShade.y):0.; albedo=dyePelt(uDyes[vKind],max(vShade.y,spots*.97)); edge=-1.; } float scales=0.; if(vKind==PELT&&uPelt.x>1.5){ more.yw*=.35; if(vCloth.y>3.5) albedo=vShade.y<.5?mix(mix(uPale.rgb,uDyes[KERATIN],.6),uDyes[PELT],vShade.y*2.):albedo; else { cavity=max(cavity,.7-vShade.y); scales=findPlumes(vCloth.xy); albedo=dyePelt(uDyes[vKind],abs(vRest.x)<.3?vShade.y:max(vShade.y,uPelt.w))*(1.+scales*.5); } }
  if(vKind==KERATIN&&uPelt.x>1.5&&(abs(vRest.x)>.3||vRest.y<.5)){ facts.y=.62; albedo=mix(albedo,vec3(.016,.013,.011),smoothstep(.88,.98,vShade.y)); }
  albedo*=max(1.+(light-1.)*more.w,.05)*(1.+cloud*2.2); float deep=smoothstep(.95,.25,cavity), metal=max(facts.z,isBraid?gold*.25:0.);
  albedo=mix(albedo,albedo*albedo*1.1+albedo*vec3(.18,.13,.15),deep*.75); float worn=smoothstep(.12,.7,edge+cloud*1.5)*facts.w; albedo=mix(albedo,albedo*1.5+min(vec3(.05,.035,.022),albedo*.9),worn*(1.-metal*.6));
  albedo*=mix(1.,mix(.24,1.,smoothstep(.25,.95,cavity)),facts.z); metal*=1.-deep*.45;${SOIL_CLOTH}
  float facing=1.; if(vKind==SLIME){ vec3 view=normalize(vViewPosition); facing=clamp(dot(normalize(vNormal),view),0.,1.); albedo=dyeSlime(uDyes[SLIME],facing,view)*mix(.35,1.,cavity); }
  diffuseColor.rgb=albedo; float wetness=uWet*smoothstep(.62,.95,open)*(1.-facts.z); diffuseColor.rgb*=1.-wetness*.35;
  float rough=facts.y+(1.-light)*.12*more.w+cloud*1.4*(1.-facts.z*.4)-worn*.1+deep*.2+facts.z*abs(light-1.)*.35; if(isBraid) rough=mix(rough,.7,gold); rough+=soil*.14;
  vec2 strokes=vCloth.xy*vec2(2.2,19.), strokeX=dFdx(strokes), strokeY=dFdy(strokes);
  if(facts.z>0.){ float brushed=textureGrad(uCloth,vec3(strokes,3.),strokeX,strokeY).r*2.-1., smudge=textureLod(uCloth,vec3(vCloth.xy*3.1+.3,9.),2.).r*2.-1.; rough+=(brushed*.14+smudge*.5)*facts.z; diffuseColor.rgb*=1.+(brushed*.16+smudge*.3)*facts.z; }`;
/// У русі полотнище перевертається, а кістки плаща лише нахиляються: де нормаль розійшлася з гранню, править грань.
const PUT_NORMAL = /* glsl */ ` { vec3 facet=normalize(cross(dFdx(-vViewPosition),dFdy(-vViewPosition))); normal=normalize(mix(facet,normal,smoothstep(-.1,.45,dot(facet,normal)))); vec3 slope=vec3((weave.gb*2.-1.)*more.y,1.); normal=normalize(findFrame(-vViewPosition,normal,at)*normalize(slope)); if(scales!=0.) normal=combNormal(-vViewPosition,normal,scales*.0012); }`;

export function createCostumeMaterial(shared: SharedUniforms, layers: IUniform<DataArrayTexture>, dyes: CostumeDyes = {}, worn?: WornKind, pelt?: HeroPelt, slime?: HeroSlime) {
  const facts = COSTUME_KINDS.map((kind) => ({ ...FINISHES[kind], dye: dyes[kind] ?? FINISHES[kind].dye }));
  const uniforms = {
    ...listPeltUniforms(pelt), ...listSlimeUniforms(slime), uCloth: layers, uWorn: { value: worn ? WORN_KINDS.indexOf(worn) + 1 : 0 }, uDyes: { value: facts.map(({ dye }) => new Color(dye)) }, uSecond: { value: facts.map(({ second }) => new Color(second)) }, uSheen: { value: facts.map(({ sheen }) => sheen) },
    uFacts: { value: facts.map(({ layer, roughness, metal, wear }) => new Vector4(layer, roughness, metal, wear)) }, uMore: { value: facts.map(({ tile, bump, pattern, contrast }) => new Vector4(tile, bump, pattern, contrast)) },
  };
  // Підкладка — окремі трикутники: виворіт не малюємо, інакше в русі вона прорізає верх.
  const material = new MeshPhysicalMaterial({ side: FrontSide, shadowSide: DoubleSide, sheen: 1, sheenRoughness: 0.38, sheenColor: "#ffffff" });
  return patchHeroMaterial(material, "costume", shared, uniforms, (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX_PARS}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\nvKind=int(kind+.5); vShade=shade; vCloth=vec3(uv,9.); ${PELT_PUT_REST}\n#ifdef USE_SKINNING\nvCloth.z=position.y;\n#endif`)
      .replace("#include <project_vertex>", `#include <project_vertex>\n${HERO_VERTEX_WORLD}`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAGMENT_PARS}`)
      .replace("#include <map_fragment>", READ_CLOTH)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=clamp(rough*(1.-wetness*.45),.06,1.);")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor=metal;")
      .replace("#include <normal_fragment_maps>", PUT_NORMAL)
      .replace("#include <lights_physical_pars_fragment>", DIRECT_LIGHT)
      .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\nmaterial.sheenColor=(albedo*1.6+.03)*uSheen[vKind]*mix(.25,1.,cavity); { float matt=mix(1.,.06,smoothstep(.6,.85,facts.y)*(1.-facts.z)); material.specularColor*=matt; material.specularColorBlended*=matt; material.specularF90*=matt; }")
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>\n${HERO_PUT_LIGHT}
  float shine=smoothstep(.05,.7,cavity); reflectedLight.directSpecular*=shine; reflectedLight.indirectSpecular*=mix(.5,1.,shine); reflectedLight.directDiffuse*=mix(.72,1.,smoothstep(.1,.8,cavity)); if(vKind==SLIME) reflectedLight.indirectDiffuse+=passThrough(uDyes[SLIME],facing)*(reflectedLight.directDiffuse+reflectedLight.indirectDiffuse)/max(diffuseColor.rgb,vec3(.02));`)
      .replace("#include <fog_fragment>", HERO_PUT_FOG);
  });
}
