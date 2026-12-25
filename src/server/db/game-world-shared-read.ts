import { prisma } from "@/lib/prisma";
import type { WorldDocument } from "@/rules/world3d/nodes";
import { findActorModels, type ActorModel } from "@/server/db/game-world-actor-models";
import { listWorldActors, type WorldActor } from "@/server/db/game-world-actors";
import { WorldBusyError } from "@/server/db/game-world-busy";
import { loadPublishedWorld, type WorldRow } from "@/server/db/game-world-documents";
import { findSheetStamps, type SheetStamps } from "@/server/db/game-world-hero-sheets";
import { readWorldLoot, type WorldLoot } from "@/server/db/game-world-loot-view";
import { judgeZones, readZones, type WorldZone } from "@/server/db/game-world-zones";
import { findSceneWorld, findWorldCombat, type SceneSeat, type WorldCombat } from "@/server/db/game-worlds";

/// Повний світ для всіх, хто дивиться: його лише читають, а сховане від глядача прибирає showScene.
export type SceneFacts = {
  world: WorldRow; whole: WorldDocument; everyone: readonly WorldActor[]; combat: WorldCombat | null; loot: WorldLoot;
  everyZone: readonly WorldZone[]; models: ReadonlyMap<number, ActorModel>; stamps: SheetStamps; seats: readonly SceneSeat[];
};
type Slot = { running: Promise<unknown>; next: Promise<SceneFacts | null> | null };

/// Одне читання чекаємо не довше за межу транзакції Prisma, а хто став у чергу за завислим — удвічі довше. Покинутий запит у базі триває далі.
const READ_LIMIT_MS = 5000;
// shortcut: читання спільне в межах одного процесу сервера, як і сигнали кімнати; другий процес лише читатиме базу ще раз, відповіді лишаться правильні.
const slots = new Map<string, Slot>();

/// Рух бачать усі, тож і перечитують світ усі разом. До початого читання не приєднується ніхто: хто щойно записав, мусить побачити свій запис. Усі, хто прийшов під час читання, ділять одне наступне.
export function readSharedScene(sessionId: number, sceneId: number): Promise<SceneFacts | null> {
  const key = `${sessionId}:${sceneId}`;
  const start = () => {
    const facts = readInTime(readSceneFacts(sessionId, sceneId));
    const slot: Slot = { running: facts.catch(() => null), next: null };
    slots.set(key, slot);
    void slot.running.then(() => { if (!slot.next) slots.delete(key); });
    return facts;
  };
  const slot = slots.get(key);
  return slot ? (slot.next ??= slot.running.then(start)) : start();
}

async function readInTime(facts: Promise<SceneFacts | null>): Promise<SceneFacts | null> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([facts, new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new WorldBusyError()), READ_LIMIT_MS)))]);
  } finally {
    clearTimeout(timer);
  }
}

async function readSceneFacts(sessionId: number, sceneId: number): Promise<SceneFacts | null> {
  const world = await findSceneWorld(sessionId, sceneId);
  if (!world) return null;
  const [whole, everyone, zoneReading, loot] = await Promise.all([loadPublishedWorld(world), listWorldActors(world.id), readZones(world.id, () => findWorldCombat(sessionId, sceneId)), readWorldLoot(world.id)]);
  const [everyZone, models, stamps] = await Promise.all([
    judgeZones(zoneReading, everyone),
    findActorModels(everyone),
    findSheetStamps(everyone.flatMap(({ row }) => row.member?.persId ?? [])),
  ]);
  /// Місця за столом — останніми: кого вилучили чи перевели, доки читали світ, той відповіді не дістане.
  return { world, whole, everyone, combat: zoneReading.combat, loot, everyZone, models, stamps, seats: await listSeats(sessionId) };
}

const listSeats = (sessionId: number) => prisma.$queryRaw<SceneSeat[]>`
  SELECT m.user_id AS "userId", m.role, m.open_scene_id AS "openSceneId", s.active_scene_id AS "activeSceneId", s.archived_at IS NOT NULL AS "isArchived"
  FROM game_session_member m JOIN game_session s USING (game_session_id) WHERE m.game_session_id = ${sessionId} AND m.hero_slot = 0`;
