import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { toEntitySlug } from "@/lib/slug-utils";
import { GAME_SESSION_SIGNAL_CHANNEL } from "@/server/db/game-sessions";
import { countToldZones, removeZones } from "@/server/db/game-world-zone-end";
import { CONCENTRATION_EFFECT_KEY } from "@/rules/concentration";
import { clampExhaustionLevel } from "@/rules/exhaustion";
import { buildItemStateKey, findSwitchableItemState } from "@/rules/magic-item-states";
import { SPELL_BUFF_KEYS, doesSpellBuffSurviveShortRest, isSpellBuffKey } from "@/rules/spell-buffs";
import { isSpellChoice } from "@/rules/world3d/spells/spell-choices";

export type PersEffectResult = { success: true } | { success: false; error: string };

/// Спільні кроки для дій листа й відтворення офлайн-черги; права перевіряє той, хто кличе.
/// Кожен крок ідемпотентний: повтор тієї самої операції з черги дає той самий стан.

/// isNewCast — закляття накладено знову, тож давня зона зникає; без нього лист лише повторює ту саму концентрацію.
/// Нову зону світ ставить уже після цього запису (див. zone-watch.ts).
export async function changeConcentration(persId: number, spellId: number | null, { isNewCast = false, choice }: { isNewCast?: boolean; choice?: string } = {}): Promise<PersEffectResult> {
  if (choice !== undefined && !(await isChoiceOfSpell(spellId, choice))) return { success: false, error: "Заклинання не має такого варіанта" };
  await prisma.$transaction((tx) => replaceConcentration(tx, persId, spellId, isNewCast ? null : spellId, choice));
  return { success: true };
}

async function isChoiceOfSpell(spellId: number | null, choice: string): Promise<boolean> {
  const spell = spellId === null ? null : await prisma.spell.findUnique({ where: { spellId }, select: { engName: true, ruleset: true } });
  return spell !== null && isSpellChoice(spell.ruleset, toEntitySlug(spell.engName), choice);
}

export async function replaceConcentration(tx: Prisma.TransactionClient, persId: number, spellId: number | null, keptSpellId: number | null = null, spellChoice: string | null = null): Promise<void> {
  await endEffects(tx, persId, Prisma.sql`effect_key = ${CONCENTRATION_EFFECT_KEY} OR ends_with_concentration`, { keptSpellId, nextSpellId: spellId, told: countToldWorldRooms(persId, spellId, spellChoice) });
  if (spellId === null) return;
  await tx.persEffect.upsert({
    where: { persId_effectKey: { persId, effectKey: CONCENTRATION_EFFECT_KEY } },
    create: { persId, effectKey: CONCENTRATION_EFFECT_KEY, spellId, spellChoice },
    update: { spellId, spellChoice },
  });
}

/// Ауру концентрації й відкритий лист показує лише кімната з 3D-світом; те саме закляття з тим самим варіантом нікого не будить.
const countToldWorldRooms = (persId: number, spellId: number | null, spellChoice: string | null) => Prisma.sql`
  SELECT count(pg_notify(${GAME_SESSION_SIGNAL_CHANNEL}, jsonb_build_object('s', room.game_session_id, 'k', 'members')::text))::int
  FROM game_session_member m JOIN game_session room ON room.game_session_id = m.game_session_id AND room.archived_at IS NULL
  WHERE m.pers_id = ${persId}
    AND EXISTS (SELECT 1 FROM game_scene s JOIN game_world w ON w.game_scene_id = s.game_scene_id WHERE s.game_session_id = room.game_session_id)
    AND (SELECT spell_id || ':' || coalesce(spell_choice, '') FROM pers_effect WHERE pers_id = ${persId} AND effect_key = ${CONCENTRATION_EFFECT_KEY})
      IS DISTINCT FROM ${spellId}::int || ':' || coalesce(${spellChoice}::text, '')`;

const SPELL_ORIGINAL_NAME = "\\s*\\[.*?\\]\\s*$";

/// shortcut: шаблон на пласкій мапі памʼятає лише власника й підпис (shortenSpellName); замало — то колонки героя й закляття в game_scene_area.
const removeAreasOfEndedSpell = (persId: number, nextSpellId: number | null) => Prisma.sql`
  DELETE FROM game_scene_area a USING game_scene s, game_session room, game_session_member m, pers_effect e, spell
  WHERE e.pers_id = ${persId} AND e.effect_key = ${CONCENTRATION_EFFECT_KEY} AND e.spell_id IS DISTINCT FROM ${nextSpellId}::int AND spell.spell_id = e.spell_id
    AND m.pers_id = e.pers_id AND room.game_session_id = m.game_session_id AND room.archived_at IS NULL
    AND s.game_session_id = room.game_session_id AND a.game_scene_id = s.game_scene_id
    AND a.user_id = m.user_id AND a.label = btrim(regexp_replace(spell.name, ${SPELL_ORIGINAL_NAME}, ''))
  RETURNING s.game_session_id AS session_id`;

type EffectsEnd = { keptSpellId: number | null; nextSpellId: number | null; told: Prisma.Sql };

/// Разом із концентрацією зникають зони цього героя у 3D-світі та його шаблони на пласкій мапі, крім закляття, яке він тримає далі.
const endEffects = (client: Pick<Prisma.TransactionClient, "$executeRaw">, persId: number, ended: Prisma.Sql, { keptSpellId, nextSpellId, told }: EffectsEnd = { keptSpellId: null, nextSpellId: null, told: Prisma.sql`SELECT 0` }) => client.$executeRaw`
  WITH cleared AS (${removeAreasOfEndedSpell(persId, nextSpellId)}),
    ended AS (DELETE FROM pers_effect WHERE pers_id = ${persId} AND (${ended})),
    gone AS (${removeZones(Prisma.sql`z.is_concentration AND z.spell_id IS DISTINCT FROM ${keptSpellId}::int AND z.owner_member_id = caster.game_session_member_id AND caster.pers_id = ${persId}`, Prisma.sql`, game_session_member caster`)})
  SELECT (${countToldZones(GAME_SESSION_SIGNAL_CHANNEL)}) + (${told}) + (
    SELECT count(pg_notify(${GAME_SESSION_SIGNAL_CHANNEL}, jsonb_build_object('s', session_id, 'k', 'session')::text))::int FROM cleared)`;

export async function changeSpellBuff(
  persId: number,
  change: { effectKey: string; isActive: boolean; spellId: number | null; endsWithConcentration: boolean },
): Promise<PersEffectResult> {
  if (!isSpellBuffKey(change.effectKey)) return { success: false, error: "Невідомий ефект" };

  if (!change.isActive) {
    await prisma.persEffect.deleteMany({ where: { persId, effectKey: change.effectKey } });
    return { success: true };
  }

  const data = { spellId: change.spellId, endsWithConcentration: change.endsWithConcentration };
  await prisma.persEffect.upsert({
    where: { persId_effectKey: { persId, effectKey: change.effectKey } },
    create: { persId, effectKey: change.effectKey, ...data },
    update: data,
  });
  return { success: true };
}

export async function changeItemState(persId: number, magicItemId: number, isActive: boolean): Promise<PersEffectResult> {
  const effectKey = buildItemStateKey(magicItemId);
  if (!isActive) {
    await prisma.persEffect.deleteMany({ where: { persId, effectKey } });
    return { success: true };
  }

  const link = await prisma.persMagicItem.findFirst({
    where: { persId, magicItemId },
    select: { magicItem: { select: { engName: true, ruleset: true, itemType: true } } },
  });
  if (!link || !findSwitchableItemState(link.magicItem)) return { success: false, error: "Цей предмет не має ефекту, який вмикають" };

  await prisma.persEffect.upsert({
    where: { persId_effectKey: { persId, effectKey } },
    create: { persId, effectKey, magicItemId },
    update: { magicItemId },
  });
  return { success: true };
}

export async function changeExhaustion(persId: number, level: number): Promise<PersEffectResult> {
  await prisma.pers.update({ where: { persId }, data: { exhaustionLevel: clampExhaustionLevel(level) } });
  return { success: true };
}

/// Дзеркало `endEffectsAfterRest` листа: короткий відпочинок лишає лише Обладунок мага, довгий
/// знімає все й один рівень виснаження.
export async function endPersEffectsAfterRest(persId: number, rest: "SHORT" | "LONG"): Promise<void> {
  if (rest === "SHORT") {
    const surviving = SPELL_BUFF_KEYS.filter(doesSpellBuffSurviveShortRest);
    await endEffects(prisma, persId, Prisma.sql`effect_key <> ALL(${surviving})`);
    return;
  }

  await endEffects(prisma, persId, Prisma.sql`TRUE`);
  await prisma.pers.updateMany({ where: { persId, exhaustionLevel: { gt: 0 } }, data: { exhaustionLevel: { decrement: 1 } } });
}
