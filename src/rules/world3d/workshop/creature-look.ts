import type { DyeName } from "../creatures/creature-dyes";
import { BODIES, buildModelKey, CREATURE_PARTS, findDonors, type BodyName, type CreaturePart, type CreatureRecipe } from "../creatures/creature-recipe";
import { findCreatureModel, listCreatureKeys } from "../creatures/creature-registry";

export const DYE_TITLES: Record<DyeName, string> = {
  timber: "Сіро-буре", dire: "Темно-буре", frost: "Снігове", worg: "Чорно-руде", brownBear: "Ведмеже буре", blackBear: "Ведмеже чорне", polarBear: "Ведмеже біле", griffon: "Золотисто-буре", python: "Піщане", hunter: "Руде", ogre: "Землисте", rottingOgre: "Трупне", viper: "Оливкове", brood: "Темно-багряне", phase: "Синьо-фіолетове", rat: "Щуряче",
  redCap: "Червона шапка", ochreCap: "Вохриста шапка", violetCap: "Фіолетова шапка",
  greySlime: "Попелясте", ochreJelly: "Вохристе", blackPudding: "Смоляне", redScale: "Червоне", blackScale: "Чорне", blueScale: "Синє", greenScale: "Зелене", whiteScale: "Біле",
  imp: "Пекельно-червоне", quasit: "Жаб'ячо-зелене", lemure: "Тілесно-багряне", dretch: "Болотяно-жовте", manes: "Мертвотно-сіре", beholder: "Бузково-багряне", rottingBeholder: "Трупно-сіре",
  brassScale: "Латунне", bronzeScale: "Бронзове", copperScale: "Мідне", goldScale: "Золоте", silverScale: "Срібне",
};
export const PART_NAMES: Record<CreaturePart, string> = { head: "Голова", tail: "Хвіст", wings: "Крила" };

/// Забарвлення — як у першої істоти бестіарію з таким тілом.
export function buildStartingLook(body: BodyName): CreatureRecipe {
  const { dyes } = listCreatureKeys().map((key) => findCreatureModel(key)!).find((model) => model.body === body)!;
  return { body, dyes, scale: 1 };
}

export const isSameCreature = (one: CreatureRecipe | null, other: CreatureRecipe | null) =>
  one === other || (one !== null && other !== null && buildModelKey(one) === buildModelKey(other) && one.dyes === other.dyes && one.scale === other.scale);

export const canTakeParts = (body: BodyName) => BODIES[body].takes.length > 0;
export const listPartHosts = () => (Object.keys(BODIES) as BodyName[]).filter(canTakeParts);

/// Нове тіло лишає все, що на нього сяде; lost — чужі частини, яким на ньому немає місця.
export function changeBody(recipe: CreatureRecipe, body: BodyName): { recipe: CreatureRecipe; lost: CreaturePart[] } {
  const next: CreatureRecipe = { body, dyes: recipe.dyes, scale: recipe.scale };
  const lost: CreaturePart[] = [];
  for (const part of CREATURE_PARTS) {
    const donor = recipe[part];
    if (!donor || donor === body) continue;
    if (findDonors(body, part).includes(donor)) next[part] = donor;
    else lost.push(part);
  }
  return { recipe: next, lost };
}

/// donor null повертає тілу його власну частину.
export function changePart(recipe: CreatureRecipe, part: CreaturePart, donor: BodyName | null): CreatureRecipe {
  const { [part]: _replaced, ...rest } = recipe;
  return donor ? { ...rest, [part]: donor } : rest;
}
