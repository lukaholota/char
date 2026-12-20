"use server";

import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { canEditPers } from "@/lib/actions/pers";
import { findCurrentUserId } from "@/server/db/current-user";
import { USES_MAX_BONUS_LIMIT, isUsesMaxBonus, readUsesMaxBonuses } from "@/rules/uses-maximum-bonus";

type SaveUsesMaxBonusResult = { success: true } | { success: false; error: string };

const BONUS_KEY = /^(pool:[A-Z0-9_]{1,64}|feature:\d{1,9})$/;

export async function saveUsesMaxBonus(input: { persId: number; key: string; bonus: number }): Promise<SaveUsesMaxBonusResult> {
  const userId = await findCurrentUserId();
  if (!userId) return { success: false, error: "Не авторизовано" };
  if (!(await canEditPers(input.persId, userId))) return { success: false, error: "Немає доступу до персонажа" };
  if (!BONUS_KEY.test(String(input.key))) return { success: false, error: "Невідомий лічильник" };
  if (!isUsesMaxBonus(input.bonus)) return { success: false, error: `Бонус — ціле число від −${USES_MAX_BONUS_LIMIT} до ${USES_MAX_BONUS_LIMIT}` };

  const pers = await prisma.pers.findUnique({ where: { persId: input.persId }, select: { usesMaxBonuses: true } });
  if (!pers) return { success: false, error: "Персонажа не знайдено" };

  const { [input.key]: previous = 0, ...others } = readUsesMaxBonuses(pers.usesMaxBonuses);
  const bonuses = input.bonus === 0 ? others : { ...others, [input.key]: input.bonus };
  await prisma.$transaction([
    prisma.pers.update({
      where: { persId: input.persId },
      data: { usesMaxBonuses: Object.keys(bonuses).length > 0 ? bonuses : Prisma.DbNull },
    }),
    ...shiftRemainingUses(input.persId, input.key, input.bonus - previous),
  ]);
  return { success: true };
}

/// Залишок зсувається разом із максимумом, як при новому рівні: повний запас лишається повним.
function shiftRemainingUses(persId: number, key: string, delta: number) {
  if (delta === 0) return [];
  const [kind, ref] = key.split(":");
  const change = delta > 0 ? { increment: delta } : { decrement: -delta };
  const counter = kind === "pool"
    ? prisma.persResourcePool.updateMany({ where: { persId, poolKey: ref, usesRemaining: { not: null } }, data: { usesRemaining: change } })
    : prisma.persFeature.updateMany({ where: { persId, featureId: Number(ref), usesRemaining: { not: null } }, data: { usesRemaining: change } });
  const floor = kind === "pool"
    ? prisma.persResourcePool.updateMany({ where: { persId, poolKey: ref, usesRemaining: { lt: 0 } }, data: { usesRemaining: 0 } })
    : prisma.persFeature.updateMany({ where: { persId, featureId: Number(ref), usesRemaining: { lt: 0 } }, data: { usesRemaining: 0 } });
  return [counter, floor];
}
