import { SPECIES_LINEAGE_CHOICE_GROUPS } from "@/lib/logic/species-lineage-groups";
import type { HeroRecipe } from "../appearance";
import { readSpecies, type HeroSpecies, type SpeciesFacts } from "./species";

export type HeroOrigin = NonNullable<HeroRecipe["origin"]>;
type Palette = Partial<Pick<SpeciesFacts, "skins" | "hairs" | "eyes">>;

/// Підраси й родоводи з тим самим тілом, але іншою барвою. Решта вибору з аркуша на вигляд не впливає.
const PALETTES: Partial<Record<HeroSpecies, readonly [RegExp, Palette][]>> = {
  human: [
    [/^DHAMPIR/, { skins: ["#d6cbc6", "#c3b2ab", "#a08c86"], hairs: ["#1c1a1c", "#4a3a3a", "#c9ccd2"], eyes: ["#b8463c", "#a58a3a", "#8f9aa6"] }],
    [/^REBORN/, { skins: ["#b3b7b0", "#9aa39c", "#8f8d92"], hairs: ["#2a2624", "#6d6863", "#c9c6c2"], eyes: ["#c9d2d4", "#8fa0a6", "#a8a48a"] }],
  ],
  elf: [
    [/WOOD/, { skins: ["#b9835c", "#a9714c", "#c4926b", "#8a5d43"], hairs: ["#4a3324", "#7b4f2c", "#8a4a2c", "#2a1d17"], eyes: ["#5c8a64", "#7d7a3c", "#6a5234"] }],
    [/PALLID/, { skins: ["#e9e2e0", "#dcd6d8"], hairs: ["#f0eeea", "#d8d6da"], eyes: ["#a9c4dc", "#b9b4d0", "#c9ccd2"] }],
  ],
  tiefling: [
    [/INFERNAL/, { skins: ["#a3564c", "#8d3a38", "#b8665a"] }],
    [/CHTHONIC/, { skins: ["#8a858a", "#74707a", "#a09a98"] }],
    [/ABYSSAL/, { skins: ["#75567c", "#6a4a78", "#8a6a94"] }],
  ],
  dragonborn: [
    [/ BLACK/, { skins: ["#33343a", "#3f3e42"], eyes: ["#d8d04a", "#a8c84a"] }], [/ BLUE/, { skins: ["#34527c", "#3f5570"], eyes: ["#ffb23c", "#d8d04a"] }],
    [/ BRASS/, { skins: ["#a8854a", "#94713c"], eyes: ["#ffb23c", "#d89a4a"] }], [/ BRONZE/, { skins: ["#7d5a34", "#6d5a3c"], eyes: ["#6fd0c0", "#a8c84a"] }],
    [/ COPPER/, { skins: ["#a05c3a", "#8f5238"], eyes: ["#6fd0c0", "#ffb23c"] }], [/ GOLD/, { skins: ["#b8923c", "#9a7a3c"], eyes: ["#ffd23c", "#ffb23c"] }],
    [/ GREEN/, { skins: ["#3f6a44", "#4a6a52"], eyes: ["#d8d04a", "#a8c84a"] }], [/ RED/, { skins: ["#8a2f28", "#7a2a28"], eyes: ["#ffb23c", "#ff7a3c"] }],
    [/ SILVER/, { skins: ["#9aa3aa", "#7f8a92"], eyes: ["#7cc8f0", "#6fd0c0"] }], [/ WHITE/, { skins: ["#d3d6d6", "#bcc4c8"], eyes: ["#7cc8f0", "#a9c4dc"] }],
    [/ AMETHYST/, { skins: ["#6d4a86", "#7d5c94"], eyes: ["#d0a0f0", "#e8e4f0"] }], [/ CRYSTAL/, { skins: ["#bcd0d8", "#c8c4d4"], eyes: ["#e8e4f0", "#7cc8f0"] }],
    [/ EMERALD/, { skins: ["#2f7a5c", "#3a6e56"], eyes: ["#8fe0a0", "#d8d04a"] }], [/ SAPPHIRE/, { skins: ["#2c4a94", "#36569a"], eyes: ["#8fb8ff", "#e8e4f0"] }],
    [/ TOPAZ/, { skins: ["#b8763a", "#c08a44"], eyes: ["#ffd23c", "#6fd0c0"] }],
  ],
};

export function readOrigin(species: HeroSpecies, origin?: { race: string; lineage?: string | null } | null): SpeciesFacts {
  const facts = readSpecies(species), code = origin ? `${origin.race} ${origin.lineage ?? ""}` : "";
  const palette = PALETTES[species]?.find(([name]) => name.test(code))?.[1];
  return palette ? { ...facts, ...palette } : facts;
}

/// Спершу барви підраси, далі решта барв виду: вибір лишається вільним.
export const listOriginColors = ({ body, origin }: Pick<HeroRecipe, "body" | "origin">, kind: "skins" | "hairs" | "eyes"): string[] => [...new Set([...readOrigin(body.species, origin)[kind], ...readSpecies(body.species)[kind]])];

const DRAGON_GROUP = "Родовід дракона";
/// Драконам 2014 року довідник англійської назви не дає.
const DRAGONS: Readonly<Record<string, string>> = {
  Чорний: "BLACK", Синій: "BLUE", Латунний: "BRASS", Бронзовий: "BRONZE", Мідний: "COPPER", Золотий: "GOLD", Зелений: "GREEN", Червоний: "RED", Срібний: "SILVER", Білий: "WHITE",
  Аметистовий: "AMETHYST", Кришталевий: "CRYSTAL", Смарагдовий: "EMERALD", Сапфіровий: "SAPPHIRE", Топазовий: "TOPAZ",
};
export type LineageOption = { choiceGroupName: string; optionName: string; optionNameEng: string | null };
export const isLineageGroup = (group: string) => group === DRAGON_GROUP || SPECIES_LINEAGE_CHOICE_GROUPS.includes(group);
/// null — вибір стосується правил (навичка, характеристика), а не походження.
export function readLineageCode({ choiceGroupName, optionName, optionNameEng }: LineageOption): string | null {
  if (!isLineageGroup(choiceGroupName)) return null;
  return optionNameEng ? optionNameEng.replaceAll("'", "").replace(/[^A-Za-z]+/g, "_").toUpperCase() : (DRAGONS[optionName.split(" ")[0]] ?? null);
}
