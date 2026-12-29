import type { HeroRecipe } from "../appearance";
import SCULPTED from "./head-bases.json";
import { FACE_RANGES, FACE_YEARS, HERO_FACES, readSpecies, SLIDER_REACH, type FaceSlider, type HeroFace, type HeroSpecies, type SpeciesFacts } from "./species";

type HeadBaseFacts = {
  name: string;
  /// Хто носить цю голову й наскільки повно: напіворк — той самий орк, лише слабший.
  species: Readonly<Partial<Record<string, number>>>;
  /// Готові обличчя: файл head/<основа>-face-<ключ>-<рівень>.bin.
  faces: Readonly<Record<string, string>>;
  people: Readonly<Record<"man" | "woman", string>>;
  /// Власні карти; решту голова бере в людини.
  maps: readonly string[];
  /// Чи є власна міміка: інакше очі й рот рухаються як у людини.
  hasExpressions: boolean;
  /// Форми поверх обличчя: те, що вже виліплено в основі, вдруге не додається.
  shares: Readonly<Record<string, number>>;
  limits: Readonly<Partial<Record<string, number>>>;
};

/// Складає scripts/world3d/figures/heroes/adopt_head.py; тут лише ті голови, чиї файли вже лежать у public.
const SCULPTED_HEADS: Readonly<Record<string, HeadBaseFacts>> = SCULPTED;
export type HeadBase = "human" | keyof typeof SCULPTED;
export const HEAD_BASES = ["human", ...Object.keys(SCULPTED)] as [HeadBase, ...HeadBase[]];
export const HEAD_FACES = [...HERO_FACES, ...Object.values(SCULPTED_HEADS).flatMap(({ faces }) => Object.keys(faces))] as [string, ...string[]];

const HUMAN_FACES: Readonly<Record<HeroFace, string>> = { plain: "Просте", bard: "Тонке", warrior: "Загартоване", lean: "Худорляве", elf: "Витончене", dwarf: "Кремезне", orc: "Важке", lady: "Шляхетне", maiden: "Юне", matron: "Зріле" };

/// Далі цієї межі людська форма ламається.
const HUMAN_LIMITS: Readonly<Partial<Record<string, number>>> = { ears_big: 0.6 };
/// Протилежні форми разом дають потвору, тож у редакторі це один повзунок на дві сторони.
export const FACE_PAIRS: Readonly<Partial<Record<FaceSlider, { opposite: FaceSlider; label: string; ends: readonly [string, string] }>>> = {
  jaw_wide: { opposite: "jaw_narrow", label: "Щелепа", ends: ["Вузька", "Широка"] },
  nose_hook: { opposite: "nose_up", label: "Профіль носа", ends: ["Кирпатий", "З горбинкою"] },
};

/// Скільки жіночої форми людини пом'якшує голову, виліплену лише з чоловіка.
const WOMAN_SHARE = 0.6;

/// Давні обличчя ліплено від гладкої сітки: на повну силу вони вдруге розширюють щелепу й шию вже виліпленої людини.
const OLD_FACE_SHARE = 0.4;
/// Новому героєві готові обличчя різняться вдвічі сильніше; збережений лишається при своєму.
const NEW_FACE_SHARE = 0.8;

const readSculpted = (head: HeadBase) => SCULPTED_HEADS[head] ?? null;
export const readHeadName = (head: HeadBase) => readSculpted(head)?.name ?? "Людська";
/// Власна голова виду або undefined, доки її не виліплено.
export const findOwnHead = (species: HeroSpecies) => HEAD_BASES.find((head) => head !== "human" && canWear(head, species));

const canWear = (head: HeadBase, species: HeroSpecies) => head === "human" || species in (readSculpted(head)?.species ?? {});
/// Поле в рецепті — свідомий вибір іншої будови; без нього, з невідомою чи чужою головою діє голова виду.
export const findHeadBase = ({ head, body }: HeroRecipe): HeadBase => (head && canWear(head, body.species) ? head : findOwnHead(body.species) ?? "human");
export const listFaceNames = (head: HeadBase): Readonly<Record<string, string>> => readSculpted(head)?.faces ?? HUMAN_FACES;

export function findFace(recipe: HeroRecipe): string {
  const head = findHeadBase(recipe);
  if (recipe.face && recipe.face in listFaceNames(head)) return recipe.face;
  return (readSculpted(head) ?? readSpecies(recipe.body.species)).people[recipe.body.femininity > 0.5 ? "woman" : "man"];
}
export const readFaceYears = (face: string) => (FACE_YEARS as Readonly<Record<string, number>>)[face] ?? 0;

/// Форми, з якими народжується герой, і сила обличчя основи. human і woman — чоловік і жінка людини поверх спільної сітки.
export function readHeadShares(recipe: HeroRecipe): { shares: SpeciesFacts["face"]; strength: number } {
  const { species, femininity } = recipe.body;
  const sculpted = readSculpted(findHeadBase(recipe));
  if (!sculpted) return { shares: { human: 1 - femininity, woman: femininity, ...readSpecies(species).face }, strength: recipe.styling ? NEW_FACE_SHARE : OLD_FACE_SHARE };
  const softer = sculpted.people.man === sculpted.people.woman ? WOMAN_SHARE * femininity : 0;
  return { shares: { human: -softer, woman: softer, ...sculpted.shares }, strength: sculpted.species[species] ?? 1 };
}

/// Частка ears_long, з якою вухо лягає під шолом: у власній голові виду довгі вуха вже виліплено, тож їх віднімаємо.
export const readCoveredEars = (recipe: HeroRecipe) => (readSculpted(findHeadBase(recipe)) ? -(readSpecies(recipe.body.species).face.ears_long ?? 0) : 0);

export const readLimit = (head: HeadBase, slider: FaceSlider) => readSculpted(head)?.limits[slider] ?? HUMAN_LIMITS[slider] ?? 1;

/// Виліплена голова виду ламається раніше за людську, тож її межа важить більше.
export function readRange(head: HeadBase, slider: FaceSlider): readonly [number, number] {
  const opposite = FACE_PAIRS[slider]?.opposite;
  const min = opposite ? -FACE_RANGES[opposite][1] : FACE_RANGES[slider][0];
  return [min, readSculpted(head)?.limits[slider] ?? FACE_RANGES[slider][1]];
}

export function readSliderValue(recipe: HeroRecipe, slider: FaceSlider): number {
  const { shares } = readHeadShares(recipe);
  const read = (name: FaceSlider) => recipe.morphs[name] ?? (shares[name] ?? 0) / (SLIDER_REACH[name] ?? 1);
  const opposite = FACE_PAIRS[slider]?.opposite;
  return opposite ? read(slider) - read(opposite) : read(slider);
}

export function moveSlider(morphs: HeroRecipe["morphs"], slider: FaceSlider, value: number): HeroRecipe["morphs"] {
  const opposite = FACE_PAIRS[slider]?.opposite;
  return opposite ? { ...morphs, [slider]: Math.max(0, value), [opposite]: Math.max(0, -value) } : { ...morphs, [slider]: value };
}

/// Хто дає файл: власний є лише в того, що справді виліплено.
export const findMapOwner = (head: HeadBase, map: string): HeadBase => (readSculpted(head)?.maps.includes(map) ? head : "human");
export const findExpressionOwner = (head: HeadBase): HeadBase => (readSculpted(head)?.hasExpressions ? head : "human");
