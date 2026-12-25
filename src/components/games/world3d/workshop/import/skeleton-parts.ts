import type { ModelReport } from "@/rules/world3d/assets/inspect-model";

const PARTS: readonly [name: string, pattern: RegExp][] = [["Таз", /таз/], ["Хребет", /хребет/], ["Голова", /голова/], ["Руки", /плече|передпліччя/], ["Ноги", /стегно|гомілка|стопа/], ["Кисті під зброю", /кисть/]];
type Skeleton = Partial<Pick<ModelReport, "rig" | "bones" | "missing">>;

/// Яких звʼязків людського скелета бракує. null — скелета немає або давній звіт цього не каже.
export function listSkeletonParts({ rig, bones, missing = rig === "room" ? [] : undefined }: Skeleton): { name: string; missing: string[] }[] | null {
  if (!bones || !missing) return null;
  return PARTS.map(([name, pattern]) => ({ name, missing: missing.filter((bone) => pattern.test(bone)) }));
}
