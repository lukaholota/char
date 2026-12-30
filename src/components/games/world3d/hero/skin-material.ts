import { Color, MeshStandardMaterial, type DataArrayTexture, type Texture, type IUniform } from "three";
import type { SharedUniforms } from "../world-material";
import { HERO_FRAGMENT_PARS, HERO_PUT_FOG, HERO_PUT_LIGHT, HERO_READ_LIGHT, HERO_VERTEX_PARS, HERO_VERTEX_WORLD, patchHeroMaterial } from "./hero-shading";
import { type HeroMetal, listMetalUniforms, METAL_GLSL } from "./metal";
import { ROT_GLSL } from "./rot";
import { type HeroSlime, listSlimeUniforms, SLIME_GLSL } from "./slime";
import { FUR_GLSL, type HeroFur, type HeroPelt, listFurUniforms, listPeltUniforms, PELT_GLSL, PELT_PUT_MATT, PELT_PUT_REST, PELT_VERTEX } from "./pelt";

/// Шари: тон, шорсткість, рельєф тіла й ті самі три для кисті. Ліва половина розгортки — тіло, права — кисті. Голова має власну модель і власний матеріал.
export type SkinTextures = { body: IUniform<DataArrayTexture>; grain: IUniform<Texture> };
export type SkinColors = { skin: string; blood: string; freckles: number; relief: number; muscle: number; gloss: number; pelt?: HeroPelt; fur?: HeroFur; metal?: HeroMetal; slime?: HeroSlime; isRotten?: boolean };

const VERTEX_PARS = /* glsl */ `${HERO_VERTEX_PARS} varying vec2 vSkin; attribute float contact; varying float vContact; ${PELT_VERTEX}`;
const FRAGMENT_PARS = /* glsl */ `${HERO_FRAGMENT_PARS}
varying vec2 vSkin; varying float vContact;
uniform highp sampler2DArray uBody; uniform sampler2D uGrain,uSpread; uniform vec3 uSkin,uBlood; uniform float uFreckles,uRelief,uMuscle,uGloss,uRot;
#define GRAIN 19.
/// Крок вибірки по альфі finish і перерахунок її різниці в нахил (1 розгортки ≈ 1,55 м, повна альфа — 12 мм).
#define BRAWN_STEP .003
#define BRAWN_SLOPE 3.4
${ROT_GLSL}
${PELT_GLSL}
${FUR_GLSL}
${METAL_GLSL}
${SLIME_GLSL}
vec3 smoothNormal; float bend, dark, strands, fur, seam;`;

/// Те саме розсіювання, що на голові: інакше шия під підборіддям міняє колір.
const SKIN_LIGHT = /* glsl */ `
#undef RE_Direct
#define RE_Direct RE_Direct_Skin
void RE_Direct_Skin(const in IncidentLight light, const in vec3 p, const in vec3 n, const in vec3 v, const in vec3 cn, const in PhysicalMaterial material, inout ReflectedLight reflectedLight){
  vec3 facing=vec3(dot(smoothNormal,light.direction),dot(mix(smoothNormal,n,.45),light.direction),dot(mix(smoothNormal,n,.8),light.direction))*.5+.5; float bumped=dot(n,light.direction);
  vec3 lit=vec3(texture2D(uSpread,vec2(facing.r,bend)).r,texture2D(uSpread,vec2(facing.g,bend)).g,texture2D(uSpread,vec2(facing.b,bend)).b); lit=mix(lit,vec3(dot(lit,vec3(.3,.5,.2))),dark*.75);
  vec3 lamp=mix(vec3(dot(light.color,vec3(.2126,.7152,.0722))),light.color,.6);
  reflectedLight.directDiffuse+=lamp*lit*BRDF_Lambert(material.diffuseContribution);
  PhysicalMaterial oily=material; oily.roughness=max(material.roughness*.66,.28);
  reflectedLight.directSpecular+=clamp(bumped,0.,1.)*lamp*mix(BRDF_GGX(light.direction,v,n,material),BRDF_GGX(light.direction,v,n,oily),.22);
}`;

const READ_SKIN = /* glsl */ `${HERO_READ_LIGHT}
  float hand=step(1.,vSkin.x); vec2 bodyAt=vec2(vSkin.x-hand,1.-vSkin.y); vec3 tone=texture(uBody,vec3(bodyAt,hand*3.)).rgb, bodyBump=texture(uBody,vec3(bodyAt,hand*3.+2.)).rgb; vec4 paint=texture(uBody,vec3(bodyAt,hand*3.+1.)); vec3 finish=paint.rgb; float cavity=bodyBump.b, brawny=uMuscle*(1.-hand); vec2 brawn=vec2(0.); bend=mix(.09,.4,hand); dark=max(1.-smoothstep(.03,.24,dot(uSkin,vec3(.2126,.7152,.0722))),1.-smoothstep(.95,1.5,uSkin.r/max(uSkin.g,.001)));
  vec3 albedo=uSkin*tone.r*2.*pow(uBlood,vec3((tone.g-.3)*.85)); albedo*=mix(vec3(1.),vec3(.6,.42,.33),tone.b*uFreckles); float melanin=1.-smoothstep(.03,.24,dot(uSkin,vec3(.2126,.7152,.0722))), deep=max(dot(albedo,vec3(.2126,.7152,.0722)),.004); albedo*=mix(1.,sqrt(1.+.0012/(deep*deep)),melanin);
  if(brawny>0.){ brawn=(paint.a-vec2(texture(uBody,vec3(bodyAt+vec2(BRAWN_STEP,0.),1.)).a,texture(uBody,vec3(bodyAt-vec2(0.,BRAWN_STEP),1.)).a))*BRAWN_SLOPE*brawny; albedo*=mix(vec3(1.),vec3(.68,.55,.52),clamp((.75-paint.a)*3.5,0.,1.)*brawny)*(1.+max(paint.a-.75,0.)*.55*brawny); } vec3 grain=texture2D(uGrain,vSkin*GRAIN*mix(1.,.28,hand)).rgb;
  diffuseColor.rgb=albedo*mix(vec3(1.),vec3(.8,.62,.56),1.-cavity)*mix(vec3(1.),vec3(.66,.52,.5),vContact); if(uRot>0.) diffuseColor.rgb=rotSkin(diffuseColor.rgb,vSkin);
  if(uPelt.x>0.){ strands=findStrands(); float nail=finish.g*hand; diffuseColor.rgb=mix(dyePelt(uSkin,findCoat(strands))*(1.+strands*mix(.75,1.2,hand))*mix(.55,1.,cavity),vec3(.03,.022,.018),max(nail,finish.b*hand*.5)); finish=vec3(mix(.95,.4,nail),1.,finish.b); dark=1.; bend=.02; }
  if(uFur.a>0.){ strands=findStrands(); fur=findFur(finish.g*hand); diffuseColor.rgb=mix(diffuseColor.rgb,uFur.rgb*(1.+strands*1.4)*mix(.55,1.,cavity),fur); finish.rg=mix(finish.rg,vec2(.95,1.),fur); dark=mix(dark,1.,fur); }
  seam=0.; if(uMetal.a>0.){ seam=findBodySeams(); diffuseColor.rgb=uMetal.rgb*mix(.55,1.05,cavity)*(1.-.88*seam); finish=vec3(mix(.34,.8,seam)+(grain.r-.5)*.16,1.,0.); }
  float facing=1.; if(uSlime.x>0.){ vec3 view=normalize(vViewPosition); facing=clamp(dot(normalize(vNormal),view),0.,1.); diffuseColor.rgb=dyeSlime(uSkin,facing,view); finish=vec3(.12,1.,0.); bend=.4; dark=1.; cavity=1.; }
  float wetness=uWet*smoothstep(.62,.95,open);`;

const PUT_NORMAL = /* glsl */ ` smoothNormal=normal;
  { vec2 slope=(bodyBump.rg*2.-1.)*mix(uRelief,1.,hand)+brawn+(grain.rg*2.-1.)*.5*(1.-finish.g*hand*.85); vec3 bump=normalize(vec3(slope,1.)); normal=normalize(findFrame(-vViewPosition,normal,vSkin)*bump); if(uPelt.x>0.) normal=combNormal(-vViewPosition,smoothNormal,strands*.0011); if(uFur.a>0.) normal=normalize(mix(normal,combNormal(-vViewPosition,smoothNormal,strands*.0014),fur)); if(uMetal.a>0.) normal=combNormal(-vViewPosition,smoothNormal,-seam*.0016); if(uSlime.x>0.) normal=smoothNormal; }`;

export function createSkinMaterial(shared: SharedUniforms, textures: SkinTextures, spread: Texture, colors: SkinColors) {
  const linear = (hex: string) => ({ value: new Color(hex) });
  const uniforms = {
    ...listPeltUniforms(colors.pelt), ...listFurUniforms(colors.fur), ...listMetalUniforms(colors.metal), ...listSlimeUniforms(colors.slime), uBody: textures.body, uGrain: textures.grain, uSpread: { value: spread },
    uSkin: linear(colors.skin), uBlood: linear(colors.blood),
    uFreckles: { value: colors.freckles }, uRelief: { value: colors.relief }, uMuscle: { value: colors.muscle }, uGloss: { value: colors.gloss }, uRot: { value: colors.isRotten ? 1 : 0 },
  };
  return patchHeroMaterial(new MeshStandardMaterial(), "skin", shared, uniforms, (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX_PARS}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\nvSkin=vec2(uv.x*2.,uv.y); vContact=contact; ${PELT_PUT_REST}`)
      .replace("#include <project_vertex>", `#include <project_vertex>\n${HERO_VERTEX_WORLD}`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nuniform float uWet;\n${FRAGMENT_PARS}`)
      .replace("#include <lights_physical_pars_fragment>", `#include <lights_physical_pars_fragment>\n${SKIN_LIGHT}`)
      .replace("#include <map_fragment>", READ_SKIN)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=clamp(finish.r*uGloss*mix(1.,.62,wetness),uSlime.x>0.?.1:.2,1.);")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor=uMetal.a*.92*(1.-seam);")
      .replace("#include <normal_fragment_maps>", PUT_NORMAL)
      .replace("#include <lights_physical_fragment>", `#include <lights_physical_fragment>\nif(uMetal.a<.5&&uSlime.x<.5){ material.specularColor=vec3(.028);material.specularColorBlended=vec3(.028); } ${PELT_PUT_MATT}`)
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>\n${HERO_PUT_LIGHT} reflectedLight.directSpecular*=mix(.45,1.,cavity); if(uSlime.x>0.) reflectedLight.indirectDiffuse+=passThrough(uSkin,facing)*(reflectedLight.directDiffuse+reflectedLight.indirectDiffuse)/max(diffuseColor.rgb,vec3(.02));`)
      .replace("#include <fog_fragment>", HERO_PUT_FOG);
  });
}
