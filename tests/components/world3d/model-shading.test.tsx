import { MeshStandardMaterial, ShaderChunk, ShaderLib, Texture, type WebGLProgramParametersWithUniforms } from "three";
import { describe, expect, it } from "vitest";
import { createModelMaterial } from "@/components/games/world3d/assets/model-material";
import { createCoatMaterial, createHideMaterial } from "@/components/games/world3d/creatures/creature-material";
import { createCostumeMaterial } from "@/components/games/world3d/hero/costume-material";
import { createEyeMaterial, type EyeColors } from "@/components/games/world3d/hero/eyes";
import { createHeadMaterial, type HeadColors, type HeadTextures } from "@/components/games/world3d/hero/head-material";
import { createSkinMaterial, type SkinColors, type SkinTextures } from "@/components/games/world3d/hero/skin-material";
import { createSharedUniforms, createWorldMaterial } from "@/components/games/world3d/world-material";

const shared = createSharedUniforms();
const compile = (material: MeshStandardMaterial) => {
  const shader = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader };
  material.onBeforeCompile(shader as WebGLProgramParametersWithUniforms, null as never);
  return shader;
};
const countText = (text: string, part: string) => text.split(part).length - 1;

describe("світло ліхтарів за стіною", () => {
  it.each([
    ["завантажена модель", () => createModelMaterial(new MeshStandardMaterial(), shared)],
    ["шкіра", () => createSkinMaterial(shared, {} as SkinTextures, {} as SkinColors)],
    ["голова", () => createHeadMaterial(shared, {} as HeadTextures, new Texture(), {} as HeadColors)],
    ["очі", () => createEyeMaterial(shared, {} as EyeColors).material],
    ["одяг", () => createCostumeMaterial(shared, { value: null as never })],
    ["шкура істоти", () => createHideMaterial(shared, {})],
    ["шерсть істоти", () => createCoatMaterial(shared, {})],
    ["стіна", () => createWorldMaterial(shared, "solid")],
  ])("%s бере частку зі свого шару стін", (_, create) => {
    const { fragmentShader } = compile(create());
    const readAt = fragmentShader.search(/vec3 lampReach=(reaches\.yzw|1\.-walled\.gba);/);
    expect(countText(fragmentShader, "vec3 lampReach=")).toBe(1);
    expect(countText(fragmentShader, "found.color*=lamp.decay<24.?lampReach[int(lamp.decay*.125)]:1.")).toBe(1);
    expect(readAt).toBeGreaterThan(0);
    expect(fragmentShader.search(/#include <lights_fragment_begin>|getPointLightInfo\( pointLight, /)).toBeGreaterThan(readAt);
  });

  it("завантажена модель отримує всі свої заміни у спільному світлі героїв", () => {
    const { uniforms, fragmentShader } = compile(createModelMaterial(new MeshStandardMaterial(), shared));
    expect(countText(fragmentShader, "vec4 findReach(vec3 p)")).toBe(1);
    expect(countText(fragmentShader, "vec4 reaches=findReach(vWorld+vWorldNormal*.35); float ambientReach=reaches.x;")).toBe(1);
    expect(countText(fragmentShader, "float modelFill=vPart<0?uHeroFill:0.; float skyReach=")).toBe(1);
    expect(countText(fragmentShader, "heroLeast=max(modelFill*.34,1e-4)")).toBe(1);
    expect(countText(fragmentShader, "uHeroFill")).toBe(2);
    expect(uniforms.uHeroFill).toBe(shared.uHeroFill);
    for (const replaced of ["common", "map_fragment", "metalnessmap_fragment", "fog_fragment"]) expect(countText(fragmentShader, `#include <${replaced}>`)).toBe(["common", "map_fragment"].includes(replaced) ? 1 : 0);
  });
});

describe("добір світла для темного матеріалу", () => {
  const { fragmentShader } = compile(createCostumeMaterial(shared, { value: null as never }));
  const [, share, lift] = fragmentShader.match(/heroShade=(heroNear.+), heroDark=(.+);/)!;
  const readScript = (text: string) => text.replace("dot(reflectedLight.directDiffuse,vec3(.33))", "direct").replace("material.metalness", "metalness").replaceAll("max(", "Math.max(");
  const findLift = new Function("heroNear", "direct", "metalness", `const heroGrey=.05, uHeroFill=1, clamp=(value,least,most)=>Math.min(Math.max(value,least),most), heroShade=${readScript(share)}; return ${readScript(lift)}`) as (heroNear: number, direct: number, metalness: number) => number;

  it("не вибухає іскрою, коли затінення на краю трикутника виходить за нуль", () => {
    for (const heroNear of [-0.2, -0.01, -0.0001, 0, 0.3]) for (const direct of [0, 0.0005, 0.01, 0.5]) {
      expect(findLift(heroNear, direct, 0)).toBeGreaterThanOrEqual(0);
      expect(findLift(heroNear, direct, 0)).toBeLessThanOrEqual(1.1);
    }
  });

  it("добір у темряві не росте за свою межу, коли світло на краю трикутника виходить за нуль", () => {
    const [, lit] = fragmentShader.match(/float heroLit=(.+);/)!;
    const [, fade] = fragmentShader.match(/heroLeast\*(exp\(-heroLit\/heroLeast\))/)!;
    const findFade = new Function("around", `const heroGrey=.05, heroLeast=.01, heroLit=${lit.replace("dot(heroAround,vec3(.33))", "around").replace(/dot\(reflectedLight\.directDiffuse\+.+?,vec3\(\.33\)\)/, "0").replaceAll("max(", "Math.max(")}; return ${fade.replace("exp(", "Math.exp(")}`) as (around: number) => number;
    for (const around of [-3, -0.2, -0.001, 0, 0.3]) expect(findFade(around)).toBeLessThanOrEqual(1);
    expect(findFade(0.02)).toBeCloseTo(Math.exp(-2));
    expect(fragmentShader).toContain("cavity=clamp(vShade.x,0.,1.)");
  });

  it("повний у тіні, менший на світлі й нульовий на металі", () => {
    expect(findLift(0.3, 0, 0)).toBeCloseTo(1.1);
    expect(findLift(0.3, 0.015, 0)).toBeCloseTo(0.55);
    expect(findLift(0.3, 0, 1)).toBe(0);
  });
});

describe("вогонь, що нічого не дає", () => {
  it.each(["solid", "terrain"] as const)("%s не рахує ні його тіні, ні блиску, а щойно помітний рахує", (kind) => {
    const { fragmentShader } = compile(createWorldMaterial(shared, kind));
    const rules = [...fragmentShader.matchAll(/found\.visible=found\.visible&&(dot\(normal,found\.direction\)\*.+)$/gm)];
    expect(rules).toHaveLength(1);
    const script = rules[0][1].replace("dot(normal,found.direction)", "facing").replaceAll("max(", "Math.max(").replace(/found\.color\.([rgb])/g, "color.$1");
    const isCounted = new Function("facing", "color", `return ${script}`) as (facing: number, color: { r: number; g: number; b: number }) => boolean;
    expect(isCounted(1, { r: 0, g: 0, b: 0 })).toBe(false);
    expect(isCounted(-0.5, { r: 9, g: 9, b: 9 })).toBe(false);
    expect(isCounted(1, { r: 0.0039, g: 0.003, b: 0.002 })).toBe(false);
    expect(isCounted(0.05, { r: 0.07, g: 0.05, b: 0.02 })).toBe(false);
    expect(isCounted(1, { r: 0.002, g: 0.003, b: 0.0041 })).toBe(true);
    expect(isCounted(0.05, { r: 0.09, g: 0.05, b: 0.02 })).toBe(true);
    expect(fragmentShader).toContain("#define RE_Direct(light,at,facing,eye,coat,look,sum) if(light.visible) RE_Direct_Physical(");
    expect(ShaderChunk.lights_fragment_begin).toContain("( directLight.visible && receiveShadow ) ? getPointShadow(");
  });
});

describe("барва вершин на тонких предметах", () => {
  it.each(["solid", "terrain"] as const)("%s не продовжує її за край трикутника", (kind) => {
    const { vertexShader, fragmentShader } = compile(createWorldMaterial(shared, kind));
    for (const text of [vertexShader, fragmentShader]) expect(text.match(/\S+ varying vec3 vTint;/g)).toEqual(["centroid varying vec3 vTint;"]);
  });
});

describe("рельєф поверхні", () => {
  it.each(["solid", "terrain"] as const)("%s: лист його не має, тож і не рахує", (kind) => {
    const { fragmentShader } = compile(createWorldMaterial(shared, kind));
    expect(countText(fragmentShader, "findFrame(-vViewPosition")).toBe(1);
    expect(fragmentShader).toContain("if(!isLeaf) normal=normalize(findFrame(-vViewPosition");
    expect(fragmentShader).toContain(kind === "solid" ? "vec4 detail=isLeaf?vec4(.5,.5," : "bool isLeaf=false;");
  });
});

describe("місце в тіні ліхтаря", () => {
  it.each(["solid", "terrain"] as const)("%s рахує його в пікселі, а вершина не несе нічого", (kind) => {
    const { vertexShader, fragmentShader } = compile(createWorldMaterial(shared, kind));
    for (const text of [vertexShader, fragmentShader]) {
      expect(text).not.toContain("vPointShadowCoord");
      expect(text).not.toMatch(/#include <(shadowmap_pars_vertex|shadowmap_vertex|shadowmap_pars_fragment|lights_fragment_begin)>/);
    }
    expect(fragmentShader).toMatch(/#if NUM_POINT_LIGHT_SHADOWS > 0\s[^#]*#if defined\( SHADOWMAP_TYPE_PCF \)[\s\S]*?#endif\s+uniform mat4 pointShadowMatrix\[ NUM_POINT_LIGHT_SHADOWS \];/);
    expect(fragmentShader).toContain("vec4(vWorld+vWorldNormal*pointLightShadow.shadowNormalBias+pointShadowMatrix[ i ][3].xyz,1.)");
  });
});
