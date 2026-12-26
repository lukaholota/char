import { Color, DataTexture, FloatType, LinearFilter, MeshPhysicalMaterial, RGBAFormat, type DataArrayTexture, type Texture, type IUniform } from "three";
import type { SpeciesFlesh } from "@/rules/world3d/heroes/species";
import type { SharedUniforms } from "../world-material";
import { HERO_FRAGMENT_PARS, HERO_PUT_FOG, HERO_PUT_LIGHT, HERO_READ_LIGHT, HERO_VERTEX_PARS, HERO_VERTEX_WORLD, patchHeroMaterial } from "./hero-shading";

/// shape — своє в кожної голови: нахил і заглибини; затінення/кривина/просвічування. tone — спільне: розмальовані зони відносно тону шкіри; шорсткість/губи/щетина; нахил і глибина зморшок; зерно.
export type HeadTextures = { shape: IUniform<DataArrayTexture>; tone: IUniform<DataArrayTexture> };
export type HeadColors = SpeciesFlesh & { skin: string; hair: string; stubble: number; gloss: number; old: number };

/// Наскільки далеко світло кожного кольору розходиться під шкірою (міліметри² і вага), за d'Eon та Luebke.
const SPREAD: readonly [number, number, number, number][] = [
  [0.0064, 0.233, 0.455, 0.649], [0.0484, 0.1, 0.336, 0.344], [0.187, 0.118, 0.198, 0], [0.567, 0.113, 0.007, 0.007], [1.99, 0.358, 0.004, 0], [7.41, 0.078, 0, 0],
];

/// Рядок — кривина, стовпець — кут до світла: скільки світла лишається після розсіювання.
export function paintSkinSpread(width = 128, height = 32): DataTexture {
  const values = new Float32Array(width * height * 4);
  for (let row = 0; row < height; row += 1) {
    const radius = 1 / Math.max(((row + 0.5) / height) * 0.3, 0.004);
    const steps = 90;
    const reach = Math.min(Math.PI, 11 / radius);
    const shares = Array.from({ length: steps * 2 + 1 }, (_, at) => {
      const turn = ((at - steps) / steps) * reach;
      const far = 2 * radius * Math.sin(Math.abs(turn) / 2);
      return { turn, share: [1, 2, 3].map((color) => SPREAD.reduce((sum, layer) => sum + (layer[color] * Math.exp((-far * far) / (2 * layer[0]))) / (2 * Math.PI * layer[0]), 0)) };
    });
    const totals = [0, 1, 2].map((color) => shares.reduce((sum, { share }) => sum + share[color], 0));
    for (let column = 0; column < width; column += 1) {
      const angle = Math.acos(((column + 0.5) / width) * 2 - 1);
      for (let color = 0; color < 3; color += 1) values[(row * width + column) * 4 + color] = shares.reduce((sum, { turn, share }) => sum + Math.max(0, Math.cos(angle + turn)) * share[color], 0) / totals[color];
      values[(row * width + column) * 4 + 3] = 1;
    }
  }
  const texture = new DataTexture(values, width, height, RGBAFormat, FloatType);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

const VERTEX_PARS = /* glsl */ `${HERO_VERTEX_PARS} varying vec2 vSkin; attribute float scalp; varying float vScalp;`;
const FRAGMENT_PARS = /* glsl */ `${HERO_FRAGMENT_PARS}
varying vec2 vSkin; varying float vScalp; uniform float uWet;
uniform highp sampler2DArray uShape,uTone; uniform sampler2D uSpread; uniform vec3 uSkin,uLips,uHair,uLids; uniform float uLipShare,uStubble,uGloss,uDepth,uOld;
vec3 smoothNormal, halfNormal; float thinness, bend, dark;`;

const SKIN_LIGHT = /* glsl */ `
#undef RE_Direct
#define RE_Direct RE_Direct_Head
void RE_Direct_Head(const in IncidentLight light, const in vec3 p, const in vec3 n, const in vec3 v, const in vec3 cn, const in PhysicalMaterial material, inout ReflectedLight reflectedLight){
  vec3 facing=vec3(dot(smoothNormal,light.direction),dot(halfNormal,light.direction),dot(mix(halfNormal,n,.6),light.direction))*.5+.5;
  vec3 lit=vec3(texture2D(uSpread,vec2(facing.r,bend)).r,texture2D(uSpread,vec2(facing.g,bend)).g,texture2D(uSpread,vec2(facing.b,bend)).b); lit=mix(lit,vec3(dot(lit,vec3(.3,.5,.2))),dark*.75);
  vec3 lamp=mix(vec3(dot(light.color,vec3(.2126,.7152,.0722))),light.color,.6);
  reflectedLight.directDiffuse+=lamp*lit*BRDF_Lambert(material.diffuseContribution);
  float through=pow(clamp(dot(v,-normalize(light.direction+n*.3)),0.,1.),2.)+.25*clamp(-dot(smoothNormal,light.direction),0.,1.); reflectedLight.directDiffuse+=lamp*mix(vec3(1.45,.83,.71),vec3(1.),dark*.7)*uSkin*through*thinness*.22;
  float bumped=clamp(dot(n,light.direction),0.,1.); PhysicalMaterial oily=material; oily.roughness=max(material.roughness*.55,.16);
  reflectedLight.directSpecular+=bumped*lamp*mix(BRDF_GGX(light.direction,v,n,material),BRDF_GGX(light.direction,v,n,oily),.28);
}`;

const READ_HEAD = /* glsl */ `${HERO_READ_LIGHT}
  vec3 tint=texture(uTone,vec3(vSkin,0.)).rgb*2., finish=texture(uTone,vec3(vSkin,1.)).rgb, bump=texture(uShape,vec3(vSkin,0.)).rgb, form=texture(uShape,vec3(vSkin,1.)).rgb, grain=texture(uTone,vec3(vSkin*30.,3.)).rgb, aged=texture(uTone,vec3(vSkin,2.)).rgb;
  /// У темній шкірі меланін гасить розсіяне червоне світло: без цього тіні на ній ідуть у червону пляму.
  dark=1.-smoothstep(.03,.24,dot(uSkin,vec3(.2126,.7152,.0722)));
  float warm=clamp((tint.r-tint.g)*4.,0.,1.), lined=(1.-aged.b)*uOld; tint=pow(tint,vec3(uDepth)); tint=mix(tint,vec3(dot(tint,vec3(.3,.5,.2))),dark*.45); float cavity=form.r*mix(.75,1.,bump.b)*(1.-lined*.38); bend=clamp(form.g,.02,.98); thinness=form.b;
  vec3 albedo=uSkin*tint*mix(vec3(1.),uLids,warm)*mix(vec3(1.),vec3(.9,.8,.76),lined); albedo=mix(albedo,uLips*mix(vec3(1.),tint,.55),finish.g*uLipShare);
  float hairs=clamp(finish.b*uStubble,0.,1.); albedo=mix(albedo,mix(albedo*vec3(.72,.74,.78),uHair,.25),hairs*.55+hairs*grain.b*.4);
  float capped=clamp(vScalp*1.15-grain.b*.3*(1.-vScalp),0.,1.); albedo=mix(albedo,uHair*(.7+grain.b*.5),capped);
  diffuseColor.rgb=albedo; float wetness=uWet*smoothstep(.62,.95,open);`;

const PUT_NORMAL = /* glsl */ ` smoothNormal=normal;
  { vec3 slope=vec3((bump.rg*2.-1.)+(grain.rg*2.-1.)*.16*(1.-finish.g)+(aged.rg*2.-1.)*uOld,1.); mat3 turn=findFrame(-vViewPosition,normal,vSkin); normal=normalize(turn*normalize(slope)); halfNormal=normalize(mix(smoothNormal,normal,.45)); }`;

export function createHeadMaterial(shared: SharedUniforms, textures: HeadTextures, spread: Texture, colors: HeadColors) {
  const linear = (hex: string) => ({ value: new Color(hex) });
  const uniforms = {
    uShape: textures.shape, uTone: textures.tone, uSpread: { value: spread },
    uSkin: linear(colors.skin), uLips: linear(colors.lips), uHair: linear(colors.hair), uLipShare: { value: colors.lipShare }, uStubble: { value: colors.stubble }, uGloss: { value: colors.gloss },
    uLids: linear(colors.lids), uDepth: { value: colors.depth }, uOld: { value: colors.old },
  };
  return patchHeroMaterial(new MeshPhysicalMaterial({ sheen: 0.12, sheenRoughness: 0.5, sheenColor: "#ffe9dc" }), "head", shared, uniforms, (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX_PARS}`)
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvSkin=vec2(uv.x,1.-uv.y); vScalp=scalp;")
      .replace("#include <project_vertex>", `#include <project_vertex>\n${HERO_VERTEX_WORLD}`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAGMENT_PARS}`)
      .replace("#include <lights_physical_pars_fragment>", `#include <lights_physical_pars_fragment>\n${SKIN_LIGHT}`)
      .replace("#include <map_fragment>", READ_HEAD)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=mix(clamp(finish.r*uGloss*mix(1.,.62,wetness),.16,1.),1.,capped);")
      .replace("#include <normal_fragment_maps>", PUT_NORMAL)
      .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\nmaterial.specularColor=vec3(.028);material.specularColorBlended=vec3(.028);")
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>\n${HERO_PUT_LIGHT}
  reflectedLight.indirectDiffuse*=mix(mix(vec3(1.25,.93,.86),vec3(1.),dark*.8),vec3(1.),form.r); reflectedLight.directDiffuse*=mix(mix(vec3(.76,.65,.62),vec3(.68),dark*.8),vec3(1.),smoothstep(.1,.75,form.r));
  float shine=(1.-capped*.9)*smoothstep(.15,.8,form.r); reflectedLight.directSpecular*=shine; reflectedLight.indirectSpecular*=shine;`)
      .replace("#include <fog_fragment>", HERO_PUT_FOG);
  });
}
