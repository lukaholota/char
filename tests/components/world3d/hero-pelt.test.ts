import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { COSTUME_KINDS } from "@/components/games/world3d/hero/costume-material";
import { buildLookFromRecipe } from "@/components/games/world3d/hero/look-from-recipe";
import { listPeltUniforms, PELT_GLSL, PELT_PUT_MATT } from "@/components/games/world3d/hero/pelt";
import { DEFAULT_APPEARANCE } from "@/rules/world3d/appearance";
import type { HeroSpecies } from "@/rules/world3d/heroes/species";

const readBull = () => ({ source: Number(readFileSync("scripts/world3d/figures/heroes/beasts.py", "utf8").match(/"minotaur-head":build\(.*?coat=(\.\d+)[,)]/)?.[1]) });
const dress = (species: HeroSpecies, skin: string) => buildLookFromRecipe({ ...DEFAULT_APPEARANCE, body: { ...DEFAULT_APPEARANCE.body, species, skin } });

it("вибрана барва шерсті однакова на голові й на тілі", () => {
  const { skin, dyes } = dress("tabaxi", "#8f8579");
  expect(dyes?.pelt).toBe(skin.skin);
  expect(dress("tabaxi", "#4a3d34").dyes?.pelt).not.toBe(dyes?.pelt);
  expect(listPeltUniforms(skin.pelt).uPelt.value.toArray()).toEqual([1, 1, 1, 0.5]);
});

it("ааракокра вкрита пір'ям, а не шерстю", () => {
  expect((["aarakocra", "harengon"] as const).map((species) => listPeltUniforms(dress(species, "#7a5a38").skin.pelt).uPelt.value.x)).toEqual([2, 1]);
});

it("біле пір'я й плями сходять на шию на тій самій частці зросту", () => {
  const findHeight = (species: HeroSpecies, heightCm: number) => listPeltUniforms(buildLookFromRecipe({ ...DEFAULT_APPEARANCE, body: { ...DEFAULT_APPEARANCE.body, species, heightCm } }).skin.pelt).uTall.value;
  expect([findHeight("aarakocra", 150), findHeight("tabaxi", 180)]).toEqual([1.5, 1.8]);
  expect([...PELT_GLSL.matchAll(/vRest\.y\/uTall/g)].length).toBe(1);
  expect(PELT_GLSL).toMatch(/findPale\(float plume\)\{.*\/uTall\)/);
});

it("на голові табаксі розеток немає, а вухо чисте", () => {
  const head = PELT_GLSL.match(/float head=(.*?); return/)![1];
  expect([...head.matchAll(/findSpots\(vRest\*[\d.]+,([\d.]+)\)/g)].map(([, big]) => Number(big))).toEqual([0, 0]);
  expect(head).toContain("(1.-ear)");
});

it("ааракокра біла лише вище ключиць, а нижче носить барву гравця: і на шкірі, і на пір'ї кистей", () => {
  const [low, high] = PELT_GLSL.match(/float findPale\(float plume\)\{ return smoothstep\((\.\d+),(\.\d+),/)!.slice(1).map(Number);
  expect([low > 0.8, high < 0.86]).toEqual([true, true]);
  const readShader = (name: string) => readFileSync(`src/components/games/world3d/hero/${name}-material.ts`, "utf8");
  expect(["skin", "head"].map((name) => readShader(name).includes("dyePelt(uSkin,findCoat(strands))"))).toEqual([true, true]);
  expect(readShader("costume")).toContain("abs(vRest.x)<.3?vShade.y:max(vShade.y,uPelt.w)");
  const isBluer = (hex: string) => parseInt(hex.slice(5, 7), 16) > parseInt(hex.slice(1, 3), 16);
  expect(["#465a70", "#7a5a38"].map((skin) => isBluer(dress("aarakocra", skin).skin.skin))).toEqual([true, false]);
});

it("кисті й ступні пернатих мають барву дзьоба, темніють лише кігті", () => {
  const paw = readFileSync("src/components/games/world3d/hero/costume-material.ts", "utf8").match(/if\(vKind==KERATIN&&uPelt\.x>1\.5[^{]*\{([^}]*)\}/)![1];
  expect(paw).toMatch(/albedo=mix\(albedo,vec3\([^)]*\),smoothstep\(\.88,\.98,vShade\.y\)\)/);
});

it("маска масті за межами 0…1 не дає барви, яскравішої за світле, і від'ємної", () => {
  expect(PELT_GLSL).toMatch(/vec3 dyePelt\(vec3 dye,float mask\)\{ mask=clamp\(mask,0\.,1\.\); /);
});

it("шерсть тіла матова, як на голові: небо не сіріє на темних грудях", () => {
  const readShader = (name: string) => readFileSync(`src/components/games/world3d/hero/${name}-material.ts`, "utf8");
  expect(PELT_PUT_MATT).toMatch(/^if\(uPelt\.x>0\.\)/);
  expect(["skin", "head"].map((name) => readShader(name).indexOf("${PELT_PUT_MATT}") > readShader(name).indexOf("material.specularColorBlended=vec3(.028)"))).toEqual([true, true]);
  const findMatt = (glsl: string) => glsl.match(/matt=mix\(1\.,(\.\d+),/)?.[1];
  expect(findMatt(PELT_PUT_MATT)).toBe(findMatt(readShader("costume")));
});

it("тіло бика таке саме темне, як його голова", () => {
  const { source } = readBull();
  expect(listPeltUniforms(dress("minotaur", "#3a302b").skin.pelt).uPelt.value.w).toBe(source);
});

it("білок звіра темний, людини — світлий", () => {
  const readRed = (species: HeroSpecies) => parseInt(dress(species, "#c08a4a").eyes.sclera.slice(1, 3), 16);
  expect(readRed("harengon")).toBeLessThan(60);
  expect(readRed("human")).toBeGreaterThan(120);
});

it("людині й драконородженому шерсть не вмикається", () => {
  for (const species of ["human", "dragonborn"] as const) expect(listPeltUniforms(dress(species, "#c98f6f").skin.pelt).uPelt.value.toArray()).toEqual([0, 0, 0, 0]);
});

it("звірячі зіниці: у кота стоїть, у бика лежить, людська лишається колом", () => {
  expect((["tabaxi", "minotaur", "human"] as const).map((species) => Math.sign(dress(species, "#c08a4a").eyes.slit))).toEqual([1, -1, 0]);
});

it("номери шерсті й рогу в заготовках ті самі, що в матеріалі", () => {
  const baked = readFileSync("scripts/world3d/figures/heroes/beasts.py", "utf8").match(/^PELT,KERATIN=(\d+),(\d+)$/m)?.slice(1).map(Number);
  expect(baked).toEqual([COSTUME_KINDS.indexOf("pelt"), COSTUME_KINDS.indexOf("keratin")]);
});

it("намальовані ряди пір'я сходяться з пір'їнами заготовки: та сама маківка після стискання голови", () => {
  const baker = readFileSync("scripts/world3d/figures/heroes/beasts.py", "utf8");
  const [top, back] = baker.match(/CROWN,LANE,ROW=np\.array\(\[(\.\d+),(\.\d+)\]\)/)!.slice(1).map(Number);
  const kept = 1 - Number(baker.match(/"aarakocra-head":build\(.*?shrink=(\.\d+)/)![1]);
  const [crown, nape] = PELT_GLSL.match(/low=(\.\d+)-at\.y, back=mix\((\.\d+),/)!.slice(1).map(Number);
  expect(crown).toBeCloseTo(0.62 + (top - 0.62) * kept, 3);
  expect(nape).toBeCloseTo(back * kept, 3);
  expect(readFileSync("src/components/games/world3d/hero/costume-material.ts", "utf8")).toContain("findPlumes(vCloth.xy)");
  expect(PELT_GLSL).toContain("combBack(at):own");
});
