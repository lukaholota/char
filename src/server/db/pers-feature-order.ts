"use server";

import { prisma } from "@/lib/prisma";
import { canEditPers } from "@/lib/actions/pers";
import { findCurrentUserId } from "@/server/db/current-user";
import { isFeatureOrder } from "@/rules/feature-order";

type SaveFeatureOrderResult = { success: true } | { success: false; error: string };

export async function savePersFeatureOrder(input: { persId: number; order: unknown }): Promise<SaveFeatureOrderResult> {
  const userId = await findCurrentUserId();
  if (!userId) return { success: false, error: "Не авторизовано" };
  if (!(await canEditPers(input.persId, userId))) return { success: false, error: "Немає доступу до персонажа" };
  if (!isFeatureOrder(input.order)) return { success: false, error: "Невідомий порядок здібностей" };
  await prisma.pers.update({ where: { persId: input.persId }, data: { featureOrder: input.order } });
  return { success: true };
}
