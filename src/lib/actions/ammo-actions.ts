"use server";

import { applyChangeOnce } from "@/server/db/offline-operations";
import { changePersAmmo, type AmmoChange } from "@/server/db/pers-ammo";
import { findEditingUser } from "@/server/db/pers-edit-access";
import { AMMO_COUNT_MAX, isAmmoKind } from "@/rules/ammunition";

type AmmoResult = { success: true } | { success: false; error: string };

export async function changeAmmoCount(change: AmmoChange, operationId?: string): Promise<AmmoResult> {
  if (!isValidAmmoChange(change)) return { success: false, error: "Неправильна кількість боєприпасів" };

  const editor = await findEditingUser(change.persId);
  if ("denial" in editor) return { success: false, error: editor.denial };

  return applyChangeOnce<AmmoResult>(
    editor.userId,
    { operationId, persId: change.persId, kind: "ammo" },
    () => saveAmmoChange(change),
    { isApplied: (result) => result.success, onDuplicate: () => ({ success: true }) },
  );
}

async function saveAmmoChange(change: AmmoChange): Promise<AmmoResult> {
  const count = await changePersAmmo(change);
  return count === null ? { success: false, error: "Персонажа не знайдено" } : { success: true };
}

function isValidAmmoChange(change: AmmoChange): boolean {
  return Number.isInteger(change.persId) && isAmmoKind(change.ammoKind) && (change.mode === "step" || change.mode === "set") && Number.isInteger(change.amount) && Math.abs(change.amount) <= AMMO_COUNT_MAX;
}
