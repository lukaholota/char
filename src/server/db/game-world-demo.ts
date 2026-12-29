import type { Prisma, Ruleset } from "@prisma/client";
import { findCreatureByKey } from "@/lib/bestiaryData";
import { rollCreatureMaxHitPoints } from "@/rules/creature-hit-points";
import { findStatblockTokenSize } from "@/rules/game-map-creatures";
import type { WorldDocument } from "@/rules/world3d/nodes";
import { buildWorldSpace } from "@/rules/world3d/space";
import type { WorldTemplate } from "@/rules/world3d/template-names";
import { hasDemoCast, planDemoCast, type DemoCreature } from "@/rules/world3d/templates/demo-cast";
import { buildTokenPlace, toColumns } from "@/server/db/game-world-scene";

type DemoScene = { sessionId: number; sceneId: number; worldId: number };
type CatalogDemoCreature = DemoCreature & { ruleset: Ruleset; hp: string; number: number };

const RULESETS: readonly Ruleset[] = ["RULES_2014", "RULES_2024"];
const buildDemoKey = ({ creatureKey, number }: { creatureKey: string; number: number }) => `${creatureKey}:${number}`;

function findDemoEntry(creatureKey: string) {
  for (const ruleset of RULESETS) {
    const creature = findCreatureByKey(creatureKey, ruleset);
    if (creature) return { creature, ruleset };
  }
  throw new Error(`Демо-істоти «${creatureKey}» немає в бестіарії`);
}

export function planSceneDemoCast(template: WorldTemplate, { nodes }: WorldDocument): CatalogDemoCreature[] {
  if (!hasDemoCast(template)) return [];
  const cast = planDemoCast(template, buildWorldSpace(nodes), (key) => findStatblockTokenSize(findDemoEntry(key).creature.size));
  const counts = new Map<string, number>();
  return cast.map((planned) => {
    const number = (counts.get(planned.creatureKey) ?? 0) + 1;
    counts.set(planned.creatureKey, number);
    const { creature, ruleset } = findDemoEntry(planned.creatureKey);
    return { ...planned, ruleset, hp: creature.hp, number };
  });
}

/// Актори створюються в порядку складу: на першого камера дивиться, коли сцену відкрито вперше. Повертає тих, хто починає в бою.
export async function insertDemoCast(tx: Prisma.TransactionClient, { sessionId, sceneId, worldId }: DemoScene, cast: readonly CatalogDemoCreature[]): Promise<number[]> {
  if (!cast.length) return [];
  const created = await tx.gameMapCreature.createManyAndReturn({
    data: cast.map(({ creatureKey, ruleset, number, hp, at, isAlly }) => {
      const hpMax = rollCreatureMaxHitPoints(hp);
      return { gameSessionId: sessionId, gameSceneId: sceneId, creatureKey, ruleset, number, hpMax, hpCurrent: hpMax, isAlly, ...buildTokenPlace(at) };
    }),
    select: { id: true, creatureKey: true, number: true },
  });
  const ids = new Map(created.map((row) => [buildDemoKey(row), row.id]));
  const actors = cast.map((planned) => ({ ...planned, creatureId: ids.get(buildDemoKey(planned))! }));
  await tx.gameWorldActor.createMany({ data: actors.map(({ creatureId, at, supportId, facing }) => ({ worldId, creatureId, ...toColumns(at), supportId, facing })) });
  return actors.filter(({ isFighting }) => isFighting).map(({ creatureId }) => creatureId);
}
