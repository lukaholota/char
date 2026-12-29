import { Color } from "three";
import { expect, it } from "vitest";
import { buildLookFromRecipe } from "@/components/games/world3d/hero/look-from-recipe";
import { DEFAULT_APPEARANCE } from "@/rules/world3d/appearance";
import { listSpecies, type HeroSpecies } from "@/rules/world3d/heroes/species";

const ROUNDING_TOLERANCE = 0.005;
const readLightness = (color: string) => new Color(color).getHSL({ h: 0, s: 0, l: 0 }, "srgb").l;

it.each(["#f0d2bd", "#b07a55", "#5a3a28", "#2e1c14"])("губи не світліші за шкіру %s", (skin) => {
  const look = buildLookFromRecipe({ ...DEFAULT_APPEARANCE, body: { ...DEFAULT_APPEARANCE.body, skin } });
  expect(readLightness(look.skin.lips)).toBeLessThanOrEqual(readLightness(skin));
});

it("на голеній голові нема темної шапочки, під волоссям шкіра закрита", () => {
  const findCover = (hair: string | null) => buildLookFromRecipe({ ...DEFAULT_APPEARANCE, parts: { ...DEFAULT_APPEARANCE.parts, hair } }).skin.cover;
  expect(findCover(null)).toBeLessThanOrEqual(0.12);
  expect(findCover(DEFAULT_APPEARANCE.parts.hair)).toBe(1);
});

it("світла шкіра не світиться порцеляною, темна лишається як обрано", () => {
  const findSkin = (skin: string) => new Color(buildLookFromRecipe({ ...DEFAULT_APPEARANCE, body: { ...DEFAULT_APPEARANCE.body, skin } }).skin.skin);
  const findLight = ({ r, g, b }: Color) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const tones = ["#4c3629", "#74503c", "#a86f4d", "#c98f6f", "#d9ab92", "#e3bda8", "#ffffff"].map((skin) => findLight(findSkin(skin)));
  expect(tones).toEqual([...tones].sort((a, b) => a - b));
  expect(tones.at(-1)).toBeLessThan(0.45);
  const [picked, dark] = [new Color("#4c3629"), findSkin("#4c3629")];
  const readChannels = (color: Color) => [1, 3, 5].map((at) => parseInt(`#${color.getHexString()}`.slice(at, at + 2), 16));
  readChannels(dark).forEach((channel, at) => expect(Math.abs(channel - readChannels(picked)[at])).toBeLessThanOrEqual(6));
  expect(readLightness(`#${dark.getHexString()}`)).toBeLessThanOrEqual(readLightness("#4c3629") + ROUNDING_TOLERANCE);
});

it("слід щетини мають голені чоловіки, а жінки й ельфи — ні", () => {
  const findStubble = (species: HeroSpecies, femininity: number) => buildLookFromRecipe({ ...DEFAULT_APPEARANCE, body: { ...DEFAULT_APPEARANCE.body, species, femininity, stubble: 0 } }).skin.stubble;
  expect(findStubble("human", 0)).toBeGreaterThan(0.2);
  expect(findStubble("dwarf", 0)).toBeGreaterThan(0.2);
  expect(findStubble("elf", 0)).toBe(0);
  for (const species of listSpecies()) for (const femininity of [0.5, 0.8, 1]) expect(findStubble(species, femininity)).toBe(0);
});

it("рум'янець і веснянки лише на світлій шкірі, а рельєф слабшає лише на світлій безбородій", () => {
  const findSkinLook = (skin: string, beard: string | null) => buildLookFromRecipe({ ...DEFAULT_APPEARANCE, parts: { ...DEFAULT_APPEARANCE.parts, beard }, body: { ...DEFAULT_APPEARANCE.body, femininity: 0, skin } }).skin;
  expect(findSkinLook("#e0b79f", null).fair).toBeGreaterThan(0.3);
  for (const skin of ["#d3a48d", "#5b3a28"]) expect(findSkinLook(skin, null).fair).toBe(0);
  expect(findSkinLook("#d8b29c", null).relief).toBeLessThan(findSkinLook("#d8b29c", "full").relief * 0.6);
  expect(findSkinLook("#5b3a28", null).relief).toBe(findSkinLook("#5b3a28", "full").relief);
});

it.each([["lizardfolk", "#4c5a3a"], ["tortle", "#6f7d56"], ["dragonborn", "#4a6a52"], ["thriKreen", "#6e7a38"]] as const)("зелена луска й панцир лишаються зеленими в наймолодшого: %s", (species, skin) => {
  const { body } = DEFAULT_APPEARANCE;
  const shown = new Color(buildLookFromRecipe({ ...DEFAULT_APPEARANCE, styling: 2, body: { ...body, species, skin, build: { ...body.build, age: 0 } } }).skin.skin);
  const [is, was] = [shown, new Color(skin)].map((color) => color.getHSL({ h: 0, s: 0, l: 0 }, "srgb").h * 360);
  expect(Math.abs(is - was)).toBeLessThan(12);
});
