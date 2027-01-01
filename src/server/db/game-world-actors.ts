import type { Prisma } from "@prisma/client";
import type { CreatureData } from "@/lib/bestiaryData";
import { prisma } from "@/lib/prisma";
import { findStatblockTokenSize, parseCreatureTokenSize } from "@/rules/game-map-creatures";
import { parseCreatureSpeeds } from "@/rules/creature-speed";
import { isTokenInvisible } from "@/rules/token-conditions";
import { parseAbilityScore } from "@/rules/wildshape";
import { findMoveAbility } from "@/rules/world3d/movement/ability";
import type { Ruleset } from "@/rules/spell-buffs";
import type { WorldMoveMode } from "@/rules/world3d/path";
import type { WorldActorRef, WorldActorView } from "@/rules/world3d/protocol";
import { addDashes, type ActorSpeeds } from "@/rules/world3d/turn";
import { buildPersCreature } from "@/server/db/pers-creature";
import { PERS_SHEET_INCLUDE } from "@/server/db/pers-sheet-include";
import { loadRoomCreatures, type RoomCreatureLookup } from "@/server/db/room-creatures";

/// Форма рядка. Читає його один сирий запит: Prisma на кожен вкладений вибір робить окремий. Те, що вони кажуть те саме, тримає game-world-snapshot-queries.test.ts.
export const ACTOR_SELECT = {
  id: true,
  memberId: true,
  creatureId: true,
  xMm: true,
  yMm: true,
  zMm: true,
  supportId: true,
  facing: true,
  moveMode: true,
  revision: true,
  lastMove: true,
  turnKey: true,
  turnSpentMm: true,
  turnDashes: true,
  creatureLook: true,
  assetId: true,
  assetVersion: true,
  member: {
    select: {
      userId: true,
      persId: true,
      conditions: true,
      exhaustionLevel: true,
      pers: { select: { name: true, ruleset: true, currentHp: true, exhaustionLevel: true, appearance: { select: { recipe: true, assetId: true } }, race: { select: { size: true } }, wildshapes: { where: { isActive: true }, take: 1, select: { creatureKey: true, ruleset: true } } } },
    },
  },
  creature: { select: { creatureKey: true, ruleset: true, hpCurrent: true, customName: true, customImageKey: true, isCutout: true, tokenSize: true, isAlly: true, conditions: true, exhaustionLevel: true, controllerMemberId: true, controller: { select: { userId: true } } } },
} as const;

/// Світло й поправка зору — з токена героя в цій сцені або з самої істоти.
export type TokenSight = { lightBrightFeet: number; lightDimFeet: number; darkvisionFeet: number | null };
export type WorldActorRow = Prisma.GameWorldActorGetPayload<{ select: typeof ACTOR_SELECT }> & { token: TokenSight };
export type WorldActor = {
  id: number;
  ref: WorldActorRef;
  row: WorldActorRow;
  name: string;
  at: [number, number, number];
  size: string;
  conditions: string[];
  exhaustion: number;
  ruleset: Ruleset;
  ownerUserId: number | null;
  isAlly: boolean;
  isHidden: boolean;
  isDown: boolean;
};

export const listWorldActorRows = (worldId: number) => prisma.$queryRaw<WorldActorRow[]>`
  SELECT a.world_actor_id AS id, a.game_session_member_id AS "memberId", a.game_map_creature_id AS "creatureId", a.x_mm AS "xMm", a.y_mm AS "yMm", a.z_mm AS "zMm",
    a.support_id AS "supportId", a.facing, a.move_mode AS "moveMode", a.revision, a.last_move AS "lastMove", a.turn_key AS "turnKey", a.turn_spent_mm AS "turnSpentMm", a.turn_dashes AS "turnDashes",
    a.creature_look AS "creatureLook", a.world_asset_id AS "assetId", a.asset_version AS "assetVersion",
    CASE WHEN m.user_id IS NOT NULL THEN jsonb_build_object('userId', m.user_id, 'persId', m.pers_id, 'conditions', m.conditions, 'exhaustionLevel', m.exhaustion_level, 'pers',
      CASE WHEN p.pers_id IS NOT NULL THEN jsonb_build_object('name', p.name, 'ruleset', p.ruleset, 'currentHp', p.current_hp, 'exhaustionLevel', p.exhaustion_level, 'race', jsonb_build_object('size', r.size),
        'appearance', CASE WHEN worn.pers_id IS NOT NULL THEN jsonb_build_object('recipe', worn.recipe, 'assetId', worn.world_asset_id) END,
        'wildshapes', CASE WHEN form.pers_id IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(jsonb_build_object('creatureKey', form.creature_key, 'ruleset', form.ruleset)) END) END) END AS member,
    CASE WHEN c.game_map_creature_id IS NOT NULL THEN jsonb_build_object('creatureKey', c.creature_key, 'ruleset', c.ruleset, 'hpCurrent', c.hp_current, 'customName', c.custom_name, 'customImageKey', c.custom_image_key, 'isCutout', c.is_cutout, 'tokenSize', c.token_size,
      'isAlly', c.is_ally, 'conditions', c.conditions, 'exhaustionLevel', c.exhaustion_level, 'controllerMemberId', c.controller_member_id,
      'controller', CASE WHEN keeper.user_id IS NOT NULL THEN jsonb_build_object('userId', keeper.user_id) END) END AS creature,
    jsonb_build_object('lightBrightFeet', COALESCE(t.light_bright_feet, c.light_bright_feet, 0), 'lightDimFeet', COALESCE(t.light_dim_feet, c.light_dim_feet, 0), 'darkvisionFeet', t.darkvision_feet) AS token
  FROM game_world_actor a
  JOIN game_world w USING (world_id)
  LEFT JOIN game_session_member m USING (game_session_member_id)
  LEFT JOIN pers p ON p.pers_id = m.pers_id
  LEFT JOIN race r ON r.race_id = p.race_id
  LEFT JOIN character_appearance worn ON worn.pers_id = p.pers_id
  LEFT JOIN pers_wildshape form ON form.pers_id = p.pers_id AND form.is_active
  LEFT JOIN game_scene_hero_token t ON t.game_scene_id = w.game_scene_id AND t.game_session_member_id = m.game_session_member_id
  LEFT JOIN game_map_creature c ON c.game_map_creature_id = a.game_map_creature_id
  LEFT JOIN game_session_member keeper ON keeper.game_session_member_id = c.controller_member_id
  WHERE a.world_id = ${worldId} ORDER BY a.world_actor_id`;

type Statblock = { creatureKey: string; ruleset: Ruleset };

/// Герой без подоби має розмір раси, решта — статблока, якщо майстер не задав інший.
export function findActorSize(findCreature: RoomCreatureLookup, statblock: Statblock | undefined | null, raceSize?: string, tokenSize?: string | null): string {
  const size = statblock ? parseCreatureTokenSize(tokenSize) ?? findStatblockTokenSize(findCreature(statblock.creatureKey, statblock.ruleset)?.size) : raceSize;
  return size?.toUpperCase() ?? "MEDIUM";
}

export async function listWorldActors(worldId: number): Promise<WorldActor[]> {
  return describeActors(await listWorldActorRows(worldId));
}

export async function describeActors(rows: WorldActorRow[]): Promise<WorldActor[]> {
  const statblocks = rows.flatMap((row) => [...(row.creature ? [row.creature] : []), ...(row.member?.pers?.wildshapes ?? [])]);
  const findCreature = await loadRoomCreatures(statblocks);
  return rows.map((row) => toWorldActor(row, findCreature));
}

function toWorldActor(row: WorldActorRow, findCreature: RoomCreatureLookup): WorldActor {
  const form = row.member?.pers?.wildshapes[0];
  const statblock = form ?? row.creature;
  const conditions = row.member?.conditions ?? row.creature?.conditions ?? [];
  return {
    id: row.id,
    ref: row.memberId === null ? { kind: "creature", creatureId: row.creatureId ?? 0 } : { kind: "hero", memberId: row.memberId },
    row,
    name: row.member?.pers?.name ?? row.creature?.customName ?? "Істота",
    at: [row.xMm, row.yMm, row.zMm],
    size: findActorSize(findCreature, statblock, row.member?.pers?.race.size[0], row.creature?.tokenSize),
    conditions,
    /// Рівень у кімнаті й на листі — той самий стан, тому більший, а не сума.
    exhaustion: Math.max(row.member?.exhaustionLevel ?? 0, row.member?.pers?.exhaustionLevel ?? 0, row.creature?.exhaustionLevel ?? 0),
    ruleset: row.member?.pers?.ruleset ?? row.creature?.ruleset ?? "RULES_2014",
    ownerUserId: row.member?.userId ?? row.creature?.controller?.userId ?? null,
    isAlly: row.member !== null || row.creature?.isAlly === true || row.creature?.controllerMemberId != null,
    isHidden: isTokenInvisible(conditions),
    /// Непритомність на листі не завжди має свій стан, а без відомих хітів істота вважається живою.
    isDown: (row.member?.pers?.currentHp ?? row.creature?.hpCurrent ?? 1) <= 0,
  };
}

/// Швидкості без виснаження й Сила, від яких залежить рух: героя — з листа зі спорядженням, у подобі й істоти — зі статблока.
export type MoveStats = { speeds: ActorSpeeds; strength: number };
type MoveSource = Pick<CreatureData, "speed" | "strength">;
const UNKNOWN_CREATURE: MoveSource = { speed: "30 фт.", strength: "10" };
const HERO_WITHOUT_SHEET: MoveSource = { speed: "0 фт.", strength: "10" };

export async function findMoveStats(actors: readonly WorldActor[]): Promise<Map<number, MoveStats>> {
  const statblocks = actors.flatMap((actor) => findStatblockRef(actor) ?? []);
  const persIds = actors.flatMap((actor) => (findStatblockRef(actor) ? [] : (actor.row.member?.persId ?? [])));
  const [findCreature, sheets] = await Promise.all([
    loadRoomCreatures(statblocks),
    persIds.length ? prisma.pers.findMany({ where: { persId: { in: persIds } }, include: PERS_SHEET_INCLUDE }) : [],
  ]);
  const heroes = new Map(sheets.map((pers) => [pers.persId, buildPersCreature({ ...pers, exhaustionLevel: 0 })] as const));
  return new Map(actors.map((actor) => {
    const statblock = findStatblockRef(actor);
    const source = statblock ? (findCreature(statblock.creatureKey, statblock.ruleset) ?? UNKNOWN_CREATURE) : (heroes.get(actor.row.member?.persId ?? 0) ?? HERO_WITHOUT_SHEET);
    return [actor.id, readMoveStats(source)];
  }));
}

export const findStatblockRef = ({ row }: WorldActor) => row.member?.pers?.wildshapes[0] ?? row.creature;

function readMoveStats({ speed, strength }: MoveSource): MoveStats {
  const speeds = parseCreatureSpeeds(speed);
  return {
    speeds: { walk: speeds.walkSpeed ?? 0, fly: speeds.flySpeed ?? 0, climb: speeds.climbSpeed ?? 0, swim: speeds.swimSpeed ?? 0 },
    strength: parseAbilityScore(strength) ?? 10,
  };
}

/// Межі й умови руху — однакові для показаного шляху й перевірки на сервері.
export function toAbilityView(stats: MoveStats, { conditions, ruleset }: Pick<WorldActor, "conditions" | "ruleset">, dashes: number): NonNullable<WorldActorView["ability"]> {
  const findBudget = (mode: WorldMoveMode) => addDashes(findMoveAbility({ ...stats, conditions }, mode)?.budgetMm ?? 0, dashes);
  return {
    strength: stats.strength,
    ruleset,
    isCrawling: conditions.includes("prone"),
    ownSpeeds: (["climb", "swim"] as const).filter((own) => stats.speeds[own] > 0),
    budgetsMm: { walk: findBudget("walk"), climb: findBudget("climb"), swim: findBudget("swim"), jump: findBudget("jump"), fly: findBudget("fly") },
  };
}
