import { Color, MeshStandardMaterial, type DataArrayTexture, type Texture, type IUniform } from "three";
import type { SharedUniforms } from "../world-material";
import { HERO_FRAGMENT_PARS, HERO_PUT_FOG, HERO_PUT_LIGHT, HERO_READ_LIGHT, HERO_VERTEX_PARS, HERO_VERTEX_WORLD, patchHeroMaterial } from "./hero-shading";

/// Шари: тон, шорсткість, рельєф тіла й ті самі три для кисті. Ліва половина розгортки — тіло, права — кисті. Голова має власну модель і власний матеріал.
export type SkinTextures = { body: IUniform<DataArrayTexture>; grain: Texture };
export type SkinColors = { skin: string; blood: string; freckles: number; relief: number; gloss: number };

const VERTEX_PARS = /* glsl */ `${HERO_VERTEX_PARS} varying vec2 vSkin;`;
const FRAGMENT_PARS = /* glsl */ `${HERO_FRAGMENT_PARS}
varying vec2 vSkin;
uniform highp sampler2DArray uBody; uniform sampler2D uGrain; uniform vec3 uSkin,uBlood; uniform float uFreckles,uRelief,uGloss;
#define GRAIN 38.
vec3 smoothNormal;`;

/// Світло заходить у шкіру: червоне розходиться найдалі, тому тінь мʼяка й тепла, а відблиск лишається гострим.
const SKIN_LIGHT = /* glsl */ `
#undef RE_Direct
#define RE_Direct RE_Direct_Skin
void RE_Direct_Skin(const in IncidentLight light, const in vec3 p, const in vec3 n, const in vec3 v, const in vec3 cn, const in PhysicalMaterial material, inout ReflectedLight reflectedLight){
  float bumped=dot(n,light.direction), broad=dot(smoothNormal,light.direction); vec3 wrap=vec3(.34,.13,.07);
  vec3 lit=clamp((mix(vec3(bumped),vec3(broad),vec3(.72,.4,.22))+wrap)/(1.+wrap),0.,1.); lit*=lit*(1.-wrap*.35)+wrap*.35;
  vec3 lamp=mix(vec3(dot(light.color,vec3(.2126,.7152,.0722))),light.color,.6);
  reflectedLight.directDiffuse+=lamp*lit*BRDF_Lambert(material.diffuseContribution);
  PhysicalMaterial oily=material; oily.roughness=max(material.roughness*.58,.12);
  reflectedLight.directSpecular+=clamp(bumped,0.,1.)*lamp*mix(BRDF_GGX(light.direction,v,n,material),BRDF_GGX(light.direction,v,n,oily),.32);
}`;

const READ_SKIN = /* glsl */ `${HERO_READ_LIGHT}
  float hand=step(1.,vSkin.x); vec2 bodyAt=vec2(vSkin.x-hand,1.-vSkin.y); vec3 tone=texture(uBody,vec3(bodyAt,hand*3.)).rgb, finish=texture(uBody,vec3(bodyAt,hand*3.+1.)).rgb, bodyBump=texture(uBody,vec3(bodyAt,hand*3.+2.)).rgb; float cavity=bodyBump.b;
  vec3 albedo=uSkin*tone.r*2.*pow(uBlood,vec3((tone.g-.3)*.85)); albedo*=mix(vec3(1.),vec3(.6,.42,.33),tone.b*uFreckles); vec3 grain=texture2D(uGrain,vSkin*GRAIN*mix(1.,.28,hand)).rgb;
  diffuseColor.rgb=albedo*mix(vec3(1.),vec3(.8,.62,.56),1.-cavity);
  float wetness=uWet*smoothstep(.62,.95,open);`;

const PUT_NORMAL = /* glsl */ ` smoothNormal=normal;
  { vec2 slope=(bodyBump.rg*2.-1.)*mix(uRelief,1.,hand)+(grain.rg*2.-1.)*.5*(1.-finish.g*hand*.85); vec3 bump=normalize(vec3(slope,1.)); normal=normalize(findFrame(-vViewPosition,normal,vSkin)*bump); }`;

export function createSkinMaterial(shared: SharedUniforms, textures: SkinTextures, colors: SkinColors) {
  const linear = (hex: string) => ({ value: new Color(hex) });
  const uniforms = {
    uBody: textures.body, uGrain: { value: textures.grain },
    uSkin: linear(colors.skin), uBlood: linear(colors.blood),
    uFreckles: { value: colors.freckles }, uRelief: { value: colors.relief }, uGloss: { value: colors.gloss },
  };
  return patchHeroMaterial(new MeshStandardMaterial(), "skin", shared, uniforms, (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX_PARS}`)
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvSkin=vec2(uv.x*2.,uv.y);")
      .replace("#include <project_vertex>", `#include <project_vertex>\n${HERO_VERTEX_WORLD}`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nuniform float uWet;\n${FRAGMENT_PARS}`)
      .replace("#include <lights_physical_pars_fragment>", `#include <lights_physical_pars_fragment>\n${SKIN_LIGHT}`)
      .replace("#include <map_fragment>", READ_SKIN)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=clamp(finish.r*uGloss*mix(1.,.62,wetness),.2,1.);")
      .replace("#include <normal_fragment_maps>", PUT_NORMAL)
      .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\nmaterial.specularColor=vec3(.028);material.specularColorBlended=vec3(.028);")
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>\n${HERO_PUT_LIGHT} reflectedLight.indirectDiffuse*=mix(vec3(1.),vec3(1.1,.98,.94),.6); reflectedLight.directSpecular*=mix(.45,1.,cavity);`)
      .replace("#include <fog_fragment>", HERO_PUT_FOG);
  });
}
