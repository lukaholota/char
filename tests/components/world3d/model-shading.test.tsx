import { MeshStandardMaterial, ShaderLib, Texture, type WebGLProgramParametersWithUniforms } from "three";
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
    expect(countText(fragmentShader, "found.color*=lampReach[int(lamp.decay*.125)]")).toBe(1);
    expect(readAt).toBeGreaterThan(0);
    expect(fragmentShader.indexOf("#include <lights_fragment_begin>")).toBeGreaterThan(readAt);
  });

  it("завантажена модель отримує всі свої заміни у спільному світлі героїв", () => {
    const { uniforms, fragmentShader } = compile(createModelMaterial(new MeshStandardMaterial(), shared));
    expect(countText(fragmentShader, "vec4 findReach(vec3 p)")).toBe(1);
    expect(countText(fragmentShader, "vec4 reaches=findReach(vWorld+vWorldNormal*.35); float ambientReach=reaches.x;")).toBe(1);
    expect(countText(fragmentShader, "float modelFill=vPart<0?uHeroFill:0.; float skyReach=")).toBe(1);
    expect(countText(fragmentShader, "heroLack=modelFill*modelFill/max(modelFill+heroLit,1e-4)")).toBe(1);
    expect(countText(fragmentShader, "uHeroFill")).toBe(2);
    expect(uniforms.uHeroFill).toBe(shared.uHeroFill);
    for (const replaced of ["common", "map_fragment", "metalnessmap_fragment", "fog_fragment"]) expect(countText(fragmentShader, `#include <${replaced}>`)).toBe(["common", "map_fragment"].includes(replaced) ? 1 : 0);
  });
});

describe("барва вершин на тонких предметах", () => {
  it.each(["solid", "terrain"] as const)("%s не продовжує її за край трикутника", (kind) => {
    const { vertexShader, fragmentShader } = compile(createWorldMaterial(shared, kind));
    for (const text of [vertexShader, fragmentShader]) expect(text.match(/\S+ varying vec3 vTint;/g)).toEqual(["centroid varying vec3 vTint;"]);
  });
});
