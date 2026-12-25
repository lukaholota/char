import type { Side } from "./hero-rig";
import type { ClipName } from "./motion-clips";

/// Спокійні стійки: кадри кліпу — та сама поза з вагою на різних ногах.
export const CALM_STANCES = ["easy", "handOnHip", "post", "heavy", "study", "clasp", "nimble"] as const satisfies readonly ClipName[];
export type CalmStance = (typeof CALM_STANCES)[number];
export const isCalmStance = (clip: ClipName): clip is CalmStance => (CALM_STANCES as readonly string[]).includes(clip);

/// Які долоні в цій стійці лежать на тілі: near — там, куди їх опустила поза, front — складені попереду.
export type HandRest = "near" | "front";
export const RESTING_HANDS: Partial<Record<ClipName, Partial<Record<Side, HandRest>>>> = { handOnHip: { l: "near" }, study: { l: "near" }, nimble: { l: "near" }, clasp: { l: "front", r: "front" } };

/// Вдача людини; коли рецепт її не називає, стійку підказує вбрання.
export type Manner = "proud" | "calm" | "stern" | "fierce" | "thoughtful" | "humble" | "lively";
const BY_MANNER: Record<Manner, CalmStance> = { proud: "handOnHip", calm: "easy", stern: "post", fierce: "heavy", thoughtful: "study", humble: "clasp", lively: "nimble" };
const BY_TORSO: Record<string, readonly CalmStance[]> = {
  "bard-doublet": ["handOnHip", "easy"], "knight-cuirass": ["post", "easy"], "ranger-jerkin": ["easy", "nimble"], "wizard-robe": ["study", "clasp"],
  "cleric-vestment": ["clasp", "post"], "barbarian-harness": ["heavy", "easy"],
};
const PLAIN: readonly CalmStance[] = ["easy", "nimble", "clasp", "handOnHip"];

/// seed розводить двох однаково вбраних сусідів; руки з посохом чи списом не складаються докупи.
export function findCalmStance({ wear, holdsItem, seed, manner }: { wear: readonly string[]; holdsItem: boolean; seed: number; manner?: Manner }): CalmStance {
  if (manner) return holdsItem && manner === "humble" ? "study" : BY_MANNER[manner];
  if (wear.includes("ranger-jerkin") && !wear.some((name) => name.endsWith("-cloak"))) return "nimble";
  const fitting = wear.map((name) => BY_TORSO[name]).find(Boolean) ?? PLAIN;
  const free = holdsItem ? fitting.filter((stance) => stance !== "clasp") : fitting;
  return free[Math.abs(Math.floor(seed)) % 3 === 2 ? 1 : 0] ?? free[0];
}
