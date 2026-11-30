"use server";

import { prisma } from "@/lib/prisma";
import { canEditPers } from "@/lib/actions/pers";
import { findCurrentUserId } from "@/server/db/current-user";
import { isFeatureDescriptionKind, readCustomDescriptionInput, type FeatureDescriptionTarget } from "@/lib/logic/feature-descriptions";
import { MAX_CUSTOM_FEATURE_NAME, buildNameKind, buildRemovedKind, canRemoveFromSheet, readCustomNameInput } from "@/rules/sheet-feature-overrides";

type Failure = { success: false; error: string };
type SaveFeatureDescriptionResult = { success: true; description: string | null } | Failure;
type SaveFeatureNameResult = { success: true; name: string | null } | Failure;
type SheetChangeResult = { success: true } | Failure;

export async function saveFeatureDescription(input: { persId: number; target: FeatureDescriptionTarget; description: string }): Promise<SaveFeatureDescriptionResult> {
  const accessError = await findEditAccessError(input.persId);
  if (accessError) return { success: false, error: accessError };
  if (!isKnownTarget(input.target)) return { success: false, error: "Невідома фіча" };

  const parsed = readCustomDescriptionInput(String(input.description ?? ""));
  if (parsed.action === "INVALID") return { success: false, error: parsed.error };
  if (parsed.action === "RESET") {
    await deleteOverride(input.persId, input.target.kind, input.target.refId);
    return { success: true, description: null };
  }

  await upsertOverride(input.persId, input.target.kind, input.target.refId, parsed.description);
  return { success: true, description: parsed.description };
}

export async function saveFeatureName(input: { persId: number; target: FeatureDescriptionTarget; name: string }): Promise<SaveFeatureNameResult> {
  const accessError = await findEditAccessError(input.persId);
  if (accessError) return { success: false, error: accessError };
  if (!isKnownTarget(input.target)) return { success: false, error: "Невідома фіча" };

  const parsed = readCustomNameInput(String(input.name ?? ""));
  if (parsed.action === "INVALID") return { success: false, error: parsed.error };
  const kind = buildNameKind(input.target.kind);
  if (parsed.action === "RESET") {
    await deleteOverride(input.persId, kind, input.target.refId);
    return { success: true, name: null };
  }

  await upsertOverride(input.persId, kind, input.target.refId, parsed.name);
  return { success: true, name: parsed.name };
}

/// Назва зберігається, щоб лист показав прибране й дав його повернути.
export async function removeFeatureFromSheet(input: { persId: number; target: FeatureDescriptionTarget; name: string }): Promise<SheetChangeResult> {
  const accessError = await findEditAccessError(input.persId);
  if (accessError) return { success: false, error: accessError };
  if (!isKnownTarget(input.target) || !canRemoveFromSheet(input.target)) return { success: false, error: "Цю здібність не можна прибрати" };

  const name = String(input.name ?? "").trim().slice(0, MAX_CUSTOM_FEATURE_NAME) || "Здібність";
  await upsertOverride(input.persId, buildRemovedKind(input.target.kind), input.target.refId, name);
  return { success: true };
}

export async function returnFeatureToSheet(input: { persId: number; target: FeatureDescriptionTarget }): Promise<SheetChangeResult> {
  const accessError = await findEditAccessError(input.persId);
  if (accessError) return { success: false, error: accessError };
  if (!isKnownTarget(input.target)) return { success: false, error: "Невідома фіча" };

  await deleteOverride(input.persId, buildRemovedKind(input.target.kind), input.target.refId);
  return { success: true };
}

function isKnownTarget(target: FeatureDescriptionTarget): boolean {
  return isFeatureDescriptionKind(target?.kind) && Number.isInteger(target.refId);
}

async function findEditAccessError(persId: number): Promise<string | null> {
  const userId = await findCurrentUserId();
  if (!userId) return "Не авторизовано";
  return (await canEditPers(persId, userId)) ? null : "Немає доступу до персонажа";
}

async function deleteOverride(persId: number, kind: string, refId: number) {
  await prisma.persFeatureDescription.deleteMany({ where: { persId, kind, refId } });
}

async function upsertOverride(persId: number, kind: string, refId: number, description: string) {
  await prisma.persFeatureDescription.upsert({
    where: { persId_kind_refId: { persId, kind, refId } },
    create: { persId, kind, refId, description },
    update: { description, updatedAt: new Date() },
  });
}
