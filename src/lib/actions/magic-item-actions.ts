"use server";

import { auth } from "@/lib/auth";
import { canEditPers } from "@/lib/actions/pers";
import {
  addMagicItemLink,
  deletePersMagicItem,
  findAttunementLimitError,
  findMagicItemPersId,
  findPersMagicItemCharges,
  isMagicItemOfPersRuleset,
  savePersMagicItemCharges,
  isWeaponOfPers,
  updatePersMagicItem,
  type MagicItemUpdates,
} from "@/server/db/magic-items";
import { applyChangeOnce } from "@/server/db/offline-operations";
import { signalPersRooms } from "@/server/db/game-sessions";
import { drinkPersPotion, type PotionDrinkResult } from "@/server/db/potion-drink";
import { findUserIdByEmail } from "@/server/db/users";
import { revalidatePath } from "next/cache";
import { applyChargesMax, applyChargesStep, type MagicItemCharges } from "@/rules/magic-item-charges";
import { MAGIC_ITEM_QUANTITY_LIMIT, isMagicItemQuantity } from "@/rules/magic-item-quantity";

type ChargesResult = { success: true } | { success: false; error: string };

async function assertOwnsPers(persId: number) {
  const session = await auth();
  if (!session?.user?.email) return { ok: false as const, error: "Не авторизовано" };

  const userId = await findUserIdByEmail(session.user.email);
  if (!userId) return { ok: false as const, error: "Користувача не знайдено" };

  const canEdit = await canEditPers(persId, userId);
  if (!canEdit) return { ok: false as const, error: "Немає доступу до персонажа" };

  return { ok: true as const, userId };
}

export async function updateMagicItem(
  persMagicItemId: number,
  updates: MagicItemUpdates
) {
  const persId = await findMagicItemPersId(persMagicItemId);
  if (persId === null) return { success: false, error: "Предмет не знайдено" };

  const owned = await assertOwnsPers(persId);
  if (!owned.ok) return { success: false, error: owned.error };

  if (updates.isAttuned) {
    const limitError = await findAttunementLimitError(persId, persMagicItemId);
    if (limitError) return { success: false, error: limitError };
  }

  if (updates.quantity !== undefined && !isMagicItemQuantity(updates.quantity)) {
    return { success: false, error: `Кількість — ціле число від 1 до ${MAGIC_ITEM_QUANTITY_LIMIT}` };
  }

  if (updates.persWeaponId != null && !(await isWeaponOfPers(updates.persWeaponId, persId))) {
    return { success: false, error: "Цієї зброї немає на листі персонажа" };
  }

  try {
    const updated = await updatePersMagicItem(persMagicItemId, updates);
    if (updates.isEquipped !== undefined || updates.isAttuned !== undefined) await signalPersRooms(persId).catch(() => undefined);

    revalidatePath(`/char/${persId}`);
    revalidatePath(`/character/${persId}`);
    return { success: true, item: updated };
  } catch (error) {
    console.error("Error updating magic item:", error);
    return { success: false, error: "Помилка при оновленні предмета" };
  }
}

export async function setMagicItemChargesMax(persMagicItemId: number, chargesMax: number | null) {
  return changeMagicItemCharges(persMagicItemId, (charges) => applyChargesMax(charges, chargesMax));
}

export async function stepMagicItemCharges(persMagicItemId: number, step: number, operationId?: string) {
  return changeMagicItemCharges(persMagicItemId, (charges) => applyChargesStep(charges, Math.trunc(step)), operationId);
}

async function changeMagicItemCharges(
  persMagicItemId: number,
  change: (charges: MagicItemCharges) => MagicItemCharges,
  operationId?: string
): Promise<ChargesResult> {
  const persId = await findMagicItemPersId(persMagicItemId);
  if (persId === null) return { success: false, error: "Предмет не знайдено" };

  const owned = await assertOwnsPers(persId);
  if (!owned.ok) return { success: false, error: owned.error };

  return applyChangeOnce<ChargesResult>(
    owned.userId,
    { operationId, persId, kind: "magic-item-charges" },
    () => saveChangedCharges(persId, persMagicItemId, change),
    { isApplied: (result) => result.success, onDuplicate: () => ({ success: true }) },
  );
}

async function saveChangedCharges(
  persId: number,
  persMagicItemId: number,
  change: (charges: MagicItemCharges) => MagicItemCharges
): Promise<ChargesResult> {
  const charges = await findPersMagicItemCharges(persMagicItemId);
  if (!charges) return { success: false, error: "Предмет не знайдено" };

  await savePersMagicItemCharges(persMagicItemId, change(charges));
  revalidatePath(`/char/${persId}`);
  return { success: true };
}

export async function deleteMagicItem(persMagicItemId: number) {
  const persId = await findMagicItemPersId(persMagicItemId);
  if (persId === null) return { success: false, error: "Предмет не знайдено" };

  const owned = await assertOwnsPers(persId);
  if (!owned.ok) return { success: false, error: owned.error };

  try {
    await deletePersMagicItem(persMagicItemId);
    await signalPersRooms(persId).catch(() => undefined);

    revalidatePath(`/char/${persId}`);
    revalidatePath(`/character/${persId}`);
    return { success: true };
  } catch (error) {
    console.error("Error deleting magic item:", error);
    return { success: false, error: "Помилка при видаленні предмета" };
  }
}

export async function drinkPotion(persMagicItemId: number): Promise<PotionDrinkResult> {
  const persId = await findMagicItemPersId(persMagicItemId);
  if (persId === null) return { success: false, error: "Зілля вже випито або прибрано" };

  const owned = await assertOwnsPers(persId);
  if (!owned.ok) return { success: false, error: owned.error };

  const result = await drinkPersPotion(owned.userId, persMagicItemId);
  if (result.success) {
    await signalPersRooms(persId).catch(() => undefined);
    revalidatePath(`/char/${persId}`);
  }
  return result;
}

/// Каталог, меню «Додати до персонажа» й «Додати зброю» завжди додають ще один примірник; прибирають його на листі.
export async function addMagicItemToPers({ persId, magicItemId }: { persId: number; magicItemId: number }): Promise<{ success: true } | { success: false; error: string }> {
  const owned = await assertOwnsPers(persId);
  if (!owned.ok) return { success: false, error: owned.error };
  return linkMagicItem(persId, magicItemId);
}

async function linkMagicItem(persId: number, magicItemId: number): Promise<{ success: true } | { success: false; error: string }> {
  if (!(await isMagicItemOfPersRuleset(persId, magicItemId))) {
    return { success: false, error: "Цей предмет належить іншій редакції правил" };
  }
  await addMagicItemLink(persId, magicItemId);
  revalidatePath(`/char/${persId}`);
  return { success: true };
}
