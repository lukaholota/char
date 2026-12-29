import type { PropNode } from "../nodes";
import type { Vec3Mm } from "../units";
import { splitWords } from "./object-words";

/// Річ, на якій горить чи може горіти вогонь. id — предмет мапи. at — де сяє картинка без моделі; reach — як близько до неї ставлять світло майстра.
export type ObjectFire = { id: number; at: Vec3Mm; prop: PropNode | null; reach: number; isLit: boolean; isSecret: boolean };

const NOT_FIRE = ["ash", "broken", "burnt", "debris", "embers", "fallen", "firewood", "mount", "snuffer", "wax"];
const WORKING_FIRE = ["cauldron", "forge", "kiln"];

/// null — вогню тут не буває; true — уже горить на самій картинці.
export function findFlame(category: string, slug: string): { isLit: boolean } | null {
  const words = splitWords(slug);
  const hasFire = category === "light" ? !NOT_FIRE.some((word) => words.has(word)) : WORKING_FIRE.some((word) => words.has(word));
  return hasFire ? { isLit: words.has("lit") || (words.has("fire") && !words.has("unlit")) } : null;
}
