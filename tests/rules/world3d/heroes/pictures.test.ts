import { statSync } from "node:fs";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { CAT_BREED_NAMES } from "@/rules/world3d/heroes/cat-traits";
import { HEAD_BASES, listFaceNames } from "@/rules/world3d/heroes/head-bases";
import { findPicture, PICTURE_SIZE, type PictureLook, type PictureSet } from "@/rules/world3d/heroes/pictures";
import SHOT from "@/rules/world3d/heroes/pictures.json";
import { HORN_SHAPES, listSpecies } from "@/rules/world3d/heroes/species";
import { BEARDS, HAIRSTYLES, OUTFITS } from "@/rules/world3d/heroes/wardrobe";

const MAN: PictureLook = { species: "human", femininity: 0, head: "human" };
const WOMAN: PictureLook = { ...MAN, femininity: 1 };
const listForBoth = (keys: readonly (string | null)[]) => [MAN, WOMAN].flatMap((look) => keys.map((key) => [key, look] as const));
const CHOICES: Record<PictureSet, readonly (readonly [string | null, PictureLook])[]> = {
  hair: listForBoth([null, ...Object.keys(HAIRSTYLES)]),
  beard: [null, ...Object.keys(BEARDS)].map((key) => [key, MAN]),
  horns: [[null, MAN], [null, { ...MAN, species: "tiefling" }], ...HORN_SHAPES.map((key) => [key, MAN] as const)],
  cats: [null, ...CAT_BREED_NAMES].map((key) => [key, { ...MAN, species: "tabaxi" }]),
  "species-man": listSpecies().map((key) => [key, MAN]),
  "species-woman": listSpecies().map((key) => [key, WOMAN]),
  outfit: listForBoth(Object.keys(OUTFITS)),
  face: HEAD_BASES.flatMap((head) => listForBoth(Object.keys(listFaceNames(head))).map(([key, look]) => [key, { ...look, head }] as const)),
};
const SETS = Object.keys(CHOICES) as PictureSet[];
const readFile = (set: PictureSet) => `public/world3d/figures/pictures/${set}.webp`;

describe("картинки редактора героя", () => {
  it.each(SETS)("%s: кожен вибір має власну клітинку; якщо ні, перезніми scripts/world3d/figures/pictures/shoot.mjs", (set) => {
    const found = CHOICES[set].map(([key, look]) => ({ key, picture: findPicture(set, key, look) }));
    expect(found.filter(({ picture }) => !picture).map(({ key }) => key)).toEqual([]);
    expect(new Set(found.map(({ picture }) => `${picture?.column}:${picture?.row}`)).size).toBe(found.length);
  });

  it.each(SETS)("%s: аркуш має розмір своєї сітки", async (set) => {
    const { columns, rows, cells } = SHOT[set];
    expect(cells.length).toBeLessThanOrEqual(columns * rows);
    expect(await sharp(readFile(set)).metadata()).toMatchObject({ width: columns * PICTURE_SIZE, height: rows * PICTURE_SIZE, hasAlpha: true });
  });

  it("жінка бачить бороди й роги на тій самій голові, незнайоме лишається написом", () => {
    expect(findPicture("beard", "full", WOMAN)).toEqual(findPicture("beard", "full", MAN));
    expect(findPicture("hair", "mohawk-of-tomorrow", MAN)).toBeNull();
  });

  it("гравець вантажить раси лише однієї статі, і аркуші не важчі за бюджет", () => {
    const weigh = (sets: readonly PictureSet[]) => sets.reduce((sum, set) => sum + statSync(readFile(set)).size, 0) / 1024;
    for (const species of ["species-man", "species-woman"] as const) expect(weigh(["hair", "beard", "horns", species])).toBeLessThanOrEqual(450);
    expect(weigh(["outfit", "face"])).toBeLessThanOrEqual(350);
  });
});
