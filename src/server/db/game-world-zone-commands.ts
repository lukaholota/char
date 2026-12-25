import { Prisma } from "@prisma/client";
import { calculateCasterLevel, findPactSlots } from "@/lib/logic/spell-logic";
import { shortenSpellName } from "@/lib/logic/spell-name";
import { SPELL_SLOT_PROGRESSION } from "@/lib/refs/static";
import { getSpellByIdOrSlug } from "@/lib/spellsData";
import { prisma } from "@/lib/prisma";
import { toEntitySlug } from "@/lib/slug-utils";
import { isConcentrationSpell } from "@/rules/concentration";
import type { GameRoll } from "@/rules/game-roll";
import { getStandardSpellSlots } from "@/rules/spellcasting";
import type { Ruleset } from "@/rules/types";
import { buildActorKey, type WorldCommand } from "@/rules/world3d/protocol";
import { findSlotForSize, findSpatialProfile, isVolumeFromCaster } from "@/rules/world3d/spells/spatial-profile";
import { isSpellChoice } from "@/rules/world3d/spells/spell-choices";
import { findWall } from "@/rules/world3d/spells/wall-forms";
import { findZoneRule, isZoneVolumeAllowed } from "@/rules/world3d/spells/zone-rules";
import { canAct } from "@/rules/world3d/turn";
import type { SpellVolume } from "@/rules/world3d/volumes";
import { findMoveObstacle, findZoneGoal, findZoneMove, moveZoneTo } from "@/rules/world3d/zone-move";
import { findPlaceTrouble } from "@/rules/world3d/zone-place";
import { detachVolume, parseSpellDuration } from "@/rules/world3d/zones";
import type { WorldActor } from "@/server/db/game-world-actors";
import { knowsSpell } from "@/server/db/game-world-moves";
import { GAME_SESSION_SIGNAL_CHANNEL } from "@/server/db/game-sessions";
import { findActor, isInTurn, PlanRefusal, refuse, type Plan, type Planned, type Refusal, type Scene, type Transaction } from "@/server/db/game-world-scene";
import { countToldZones, endWorldZone, removeZones } from "@/server/db/game-world-zone-end";
import { canControlZone, storeVolume, type WorldZone } from "@/server/db/game-world-zones";
import { canCommandActor } from "@/server/db/game-worlds";
import { replaceConcentration } from "@/server/db/pers-effect-change";
import { findSpellcastingSlotState } from "@/server/db/spell-slots";

type CommandOf<Kind extends WorldCommand["kind"]> = Extract<WorldCommand, { kind: Kind }>;
type ZoneCast = CommandOf<"zone-cast">;
type ZoneSpell = { spellId: number | null; name: string; durationSeconds: number | null; isConcentration: boolean };

const ZONE_LIMITS = { scene: 60, owner: 12 } as const;
const NOT_A_ZONE = "Це заклинання не лишає зони";
const ROLL_GONE = "Кидок цього заклинання скасовано";
const ROLL_IS_PRIVATE = "Кидок бачите лише ви, тож зона у спільному світі не стала. Киньте відкрито або майстрові";

export async function planZoneCast(scene: Scene, command: ZoneCast): Promise<Planned> {
  const { actor: ref, spell, volume, rollKey, choice } = command;
  const { viewer, combat, world } = scene;
  const actor = findActor(scene, ref);
  if (!actor) return refuse("gone");
  if (!canCommandActor(actor, viewer)) return refuse("forbidden");
  const rule = findZoneRule(actor.ruleset, spell);
  if (!rule) return refuse("invalid", NOT_A_ZONE);
  if (choice !== undefined && !isSpellChoice(actor.ruleset, spell, choice)) return refuse("invalid", "Заклинання не має такого варіанта");
  if (!viewer.isGm && !(await knowsSpell(actor, spell))) return refuse("forbidden", ref.kind === "hero" ? "У героя немає цього заклинання" : "Заклинання істоти накладає майстер");
  if (combat && !viewer.isGm && !isInTurn(scene, actor)) return refuse("out_of_turn");
  if (!canAct(actor.conditions) || actor.isDown) return refuse("blocked", `${actor.name} зараз не може діяти`);
  const refusal = refuseVolume(scene, actor, spell, volume);
  if (refusal) return refusal;
  const persId = actor.row.member?.persId ?? null;
  const growthRefusal = viewer.isGm ? null : await refuseGrowth(actor.ruleset, persId, spell, volume);
  if (growthRefusal) return growthRefusal;
  const [facts, visibility] = await Promise.all([findZoneSpell(actor.ruleset, spell), rollKey ? findRollVisibility(prisma, scene, { ...command, rollKey }) : "PUBLIC"]);
  if (!facts) return refuse("invalid", NOT_A_ZONE);
  if (visibility === null) return refuse("gone", ROLL_GONE);
  if (visibility === "SELF") return refuse("forbidden", ROLL_IS_PRIVATE);
  const isHidden = visibility !== "PUBLIC" || (actor.isHidden && (actor.ref.kind === "creature" || rule.isCarried || isVolumeFromCaster(actor.ruleset, spell, volume.shape)));
  const replaced = facts.isConcentration ? scene.everyZone.filter((zone) => zone.isConcentration && zone.ownerActorKey === buildActorKey(ref)) : [];
  const owner = ref.kind === "hero" ? { ownerMemberId: ref.memberId } : { ownerCreatureId: ref.creatureId };
  return {
    ...buildAudience([{ isHidden, ownerUserId: actor.ownerUserId }, ...replaced]),
    changesRoom: facts.isConcentration && persId !== null,
    apply: async (tx) => {
      if (rollKey) await checkRollStillStands(tx, scene, { ...command, rollKey });
      if (facts.isConcentration) {
        if (persId !== null && facts.spellId !== null) await replaceConcentration(tx, persId, facts.spellId, null, choice);
        else await endOwnConcentrationZones(tx, ref);
      }
      await checkZoneRoom(tx, world.id, owner);
      await tx.gameWorldZone.create({
        data: {
          worldId: world.id, spellKey: spell, spellName: facts.name, spellId: facts.spellId, ruleset: actor.ruleset, isHidden, ...owner,
          volume: storeVolume(rule.isCarried ? detachVolume(volume, actor.at) : volume, choice), anchorActorId: rule.isCarried ? actor.id : null,
          rollKey, rollAuthorId: rollKey ? viewer.userId : null, startedRound: combat?.round ?? null, startedAt: new Date(), durationSeconds: facts.durationSeconds, isConcentration: facts.isConcentration,
        },
        select: { id: true },
      });
    },
  };
}

function refuseVolume({ viewer, space, zones }: Scene, actor: WorldActor, spell: string, volume: SpellVolume): Refusal | null {
  const { ruleset, at, size } = actor;
  if (!isZoneVolumeAllowed(ruleset, spell, volume)) return refuse("invalid", "Заклинання не має такої форми");
  if (findWall(ruleset, spell)?.isOneSided && !volume.side) return refuse("invalid", "Оберіть, який бік стіни палить");
  const trouble = findPlaceTrouble({ ruleset, spell, volume, caster: { at, size } }, space, zones);
  if (!trouble || (viewer.isGm && trouble.kind === "line")) return null;
  return refuse(trouble.kind === "range" ? "out_of_range" : "blocked", trouble.text);
}

/// Комірку вже списано, а її рівня команда не несе, тож межа — найвища комірка, яку герой узагалі має.
async function refuseGrowth(ruleset: Ruleset, persId: number | null, spell: string, volume: SpellVolume): Promise<Refusal | null> {
  const shape = findSpatialProfile(ruleset, spell)?.shape;
  const neededSlot = shape ? findSlotForSize(spell, shape.sizeFeet, volume.sizeFeet) : null;
  if (!neededSlot || (persId !== null && neededSlot <= (await findTopSlot(persId)))) return null;
  return refuse("forbidden", `Для такого розміру потрібен слот ${neededSlot}-го рівня, а в героя такого немає`);
}

async function findTopSlot(persId: number): Promise<number> {
  const state = await findSpellcastingSlotState(persId);
  if (!state) return 0;
  const slots = getStandardSpellSlots(calculateCasterLevel(state).casterLevel, SPELL_SLOT_PROGRESSION.FULL);
  return Math.max(slots.findLastIndex((count) => count > 0) + 1, findPactSlots(state)?.level ?? 0);
}

/// Для героя з листом те саме робить replaceConcentration; тут — істоти й закляття, якого немає в базі.
async function endOwnConcentrationZones(tx: Transaction, ref: ZoneCast["actor"]): Promise<void> {
  const isOwn = ref.kind === "hero" ? Prisma.sql`z.owner_member_id = ${ref.memberId}` : Prisma.sql`z.owner_creature_id = ${ref.creatureId}`;
  await tx.$executeRaw`WITH gone AS (${removeZones(Prisma.sql`${isOwn} AND z.is_concentration`)}) ${countToldZones(GAME_SESSION_SIGNAL_CHANNEL)}`;
}

async function checkZoneRoom(tx: Transaction, worldId: number, owner: { ownerMemberId: number } | { ownerCreatureId: number }): Promise<void> {
  const [inScene, ofOwner] = await Promise.all([tx.gameWorldZone.count({ where: { worldId } }), tx.gameWorldZone.count({ where: { worldId, ...owner } })]);
  if (ofOwner >= ZONE_LIMITS.owner) throw new PlanRefusal("blocked", `У цього заклинача вже ${ZONE_LIMITS.owner} зон — приберіть зайву`);
  if (inScene >= ZONE_LIMITS.scene) throw new PlanRefusal("blocked", "У сцені забагато зон — приберіть зайві");
}

/// Герой 2024 може мати давнє закляття, якого у новій редакції немає.
async function findZoneSpell(ruleset: Ruleset, key: string): Promise<ZoneSpell | null> {
  const spell = getSpellByIdOrSlug(key, ruleset) ?? getSpellByIdOrSlug(key, ruleset === "RULES_2024" ? "RULES_2014" : "RULES_2024");
  const durationSeconds = spell ? parseSpellDuration(spell.duration) : 0;
  if (!spell || durationSeconds === 0) return null;
  const row = await prisma.spell.findUnique({ where: { engName_ruleset: { engName: spell.engName, ruleset: spell.ruleset ?? "RULES_2014" } }, select: { spellId: true } });
  return { spellId: row?.spellId ?? null, name: shortenSpellName(spell.name), durationSeconds, isConcentration: isConcentrationSpell(spell.hasConcentration) };
}

/// Ключ кидка надсилає браузер, тож кидок має сам назвати цю сцену, це закляття й цього заклинача.
async function findRollVisibility(client: Pick<Transaction, "gameRollEvent">, { sessionId, sceneId, viewer }: Scene, { rollKey, spell, actor }: ZoneCast & { rollKey: string }): Promise<string | null> {
  const event = await client.gameRollEvent.findFirst({ where: { gameSessionId: sessionId, authorUserId: viewer.userId, idempotencyKey: rollKey }, select: { visibility: true, roll: true } });
  const roll = event?.roll as Pick<GameRoll, "worldCue"> & { isCancelled?: true } | undefined;
  const cue = roll?.worldCue;
  const isSameCast = cue?.sceneId === sceneId && !!cue.spell && toEntitySlug(cue.spell) === spell && (cue.from === null || cue.from === buildActorKey(actor));
  return event && isSameCast && !roll?.isCancelled ? event.visibility : null;
}

/// Скасування тримає рядок кімнати, запис світу — теж: тут уже видно, чи майстер устиг першим.
async function checkRollStillStands(tx: Transaction, scene: Scene, cast: ZoneCast & { rollKey: string }): Promise<void> {
  if ((await findRollVisibility(tx, scene, cast)) === null) throw new PlanRefusal("gone", ROLL_GONE);
  if (await tx.gameWorldZone.count({ where: { rollKey: cast.rollKey, rollAuthorId: scene.viewer.userId } })) throw new PlanRefusal("stale", "Цей кидок уже поставив зону");
}

/// Прихованої зони немає у scene.zones, тож відповідь про неї така сама, як про неіснуючу (Р100).
export function planZoneRemove(scene: Scene, zoneId: number): Planned {
  const zone = scene.zones.find(({ id }) => id === zoneId);
  if (!zone) return refuse("gone");
  if (!canControlZone(zone, scene.viewer)) return refuse("forbidden");
  return { ...buildAudience([zone]), apply: async (tx) => { await endWorldZone(tx, zoneId); } };
}

export function planZoneShow(scene: Scene, { zoneId, isShown }: CommandOf<"zone-show">): Planned {
  if (!scene.viewer.isGm) return refuse("forbidden");
  if (!scene.zones.some(({ id }) => id === zoneId)) return refuse("gone");
  return { apply: async (tx) => { await tx.gameWorldZone.updateMany({ where: { id: zoneId }, data: { isHidden: !isShown } }); } };
}

export function planZoneMove(scene: Scene, { zoneId, goal: asked }: CommandOf<"zone-move">): Planned {
  const { zones, viewer, actors, combat, space } = scene;
  const zone = zones.find(({ id }) => id === zoneId);
  if (!zone) return refuse("gone");
  if (!canControlZone(zone, viewer)) return refuse("forbidden");
  if (!findZoneMove(zone)) return refuse("invalid", "Ця зона не рухається");
  const owner = actors.find(({ ref }) => buildActorKey(ref) === zone.ownerActorKey);
  if (combat && !viewer.isGm && !(owner && isInTurn(scene, owner))) return refuse("out_of_turn");
  const goal = findZoneGoal(zone, asked, space);
  const obstacle = findMoveObstacle(zone, goal, { space, casterAt: owner?.at ?? null, zones: zones.filter(({ id }) => id !== zoneId) });
  if (obstacle) return refuse("blocked", obstacle);
  const volume = storeVolume(moveZoneTo(zone.volume, goal), zone.choice);
  return {
    ...buildAudience([zone]),
    apply: async (tx) => {
      const { count } = await tx.gameWorldZone.updateMany({ where: { id: zoneId }, data: { volume } });
      if (!count) throw new PlanRefusal("gone");
    },
  };
}

/// Сигнал лише для майстра й власника — коли всі зачеплені зони таємні. Склад той самий, що в countToldZones: однакові сигнали база зливає в один.
const buildAudience = (zones: readonly Pick<WorldZone, "isHidden" | "ownerUserId">[]): Pick<Plan, "isHidden" | "owners"> =>
  ({ isHidden: zones.every(({ isHidden }) => isHidden), owners: [...new Set(zones.flatMap(({ ownerUserId }) => ownerUserId ?? []))] });
