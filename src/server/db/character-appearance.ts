import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { parseHeroAppearance, type HeroAppearance } from "@/rules/world3d/appearance";
import type { AssetVersion } from "@/rules/world3d/assets/asset-address";
import type { AssetPurpose } from "@/rules/world3d/assets/limits";
import { parseWeaponLook, type WeaponLook } from "@/rules/world3d/assets/weapon-look";
import type { SheetLook } from "@/rules/world3d/heroes/recipe-from-sheet";
import { toJson } from "@/server/db/game-world-documents";
import { CREATURE_PURPOSES } from "@/server/db/world-asset-access";
import { signalHeroWorlds } from "@/server/db/world-wearers";

type Transaction = Prisma.TransactionClient;
export type WeaponAppearance = { persWeaponId: number; revision: number; look: WeaponLook | null; model: AssetVersion | null };
/// look — те, що бачать інші; draft бачить лише власник, доки не застосує.
export type CharacterLook = { revision: number; look: HeroAppearance | null; draftRevision: number; draft: HeroAppearance | null; model: AssetVersion | null; weapons: WeaponAppearance[]; sheet: SheetLook };
export type LookChange =
  | { change: "draft"; draftRevision: number; look: HeroAppearance }
  | { change: "drop"; draftRevision: number }
  | { change: "apply"; revision: number; draftRevision: number }
  | { change: "model"; revision: number; assetId: number | null }
  | { change: "weapon"; persWeaponId: number; revision: number; look: WeaponLook; assetId: number | null };
export type LookReply = { ok: true; look: CharacterLook } | { ok: false; status: 404 | 409; error: "bad_asset" | "bad_weapon" | "no_draft" | "conflict" };
type Refusal = Extract<LookReply, { ok: false }>;

const CONFLICT: Refusal = { ok: false, status: 409, error: "conflict" };
const MODEL_SELECT = { select: { id: true, currentVersion: true } } as const;
const readModel = (asset: { id: number; currentVersion: number } | null | undefined): AssetVersion | null => (asset ? { assetId: asset.id, version: asset.currentVersion } : null);

/// Без рядка в базі ревізія 1: перше збереження теж звіряється з нею, тож дві вкладки не затруть одна одну.
export async function findCharacterLook(persId: number): Promise<CharacterLook> {
  const [sheet, row, weapons] = await Promise.all([
    findSheetLook(persId),
    prisma.persAppearance.findUnique({ where: { persId }, include: { asset: MODEL_SELECT } }),
    prisma.persWeaponLook.findMany({ where: { weapon: { persId } }, orderBy: { persWeaponId: "asc" }, include: { asset: MODEL_SELECT } }),
  ]);
  return {
    revision: row?.revision ?? 1, look: parseHeroAppearance(row?.recipe), draftRevision: row?.draftRevision ?? 1, draft: parseHeroAppearance(row?.draft), model: readModel(row?.asset),
    weapons: weapons.map(({ persWeaponId, revision, look, asset }) => ({ persWeaponId, revision, look: parseWeaponLook(look), model: readModel(asset) })), sheet,
  };
}

/// З цього майстерня складає першу пропозицію вигляду: раса, клас і вдягнене.
async function findSheetLook(persId: number): Promise<SheetLook> {
  const { race, class: heroClass, wearsShield, armors, weapons } = await prisma.pers.findUniqueOrThrow({
    where: { persId },
    select: {
      race: { select: { name: true } }, class: { select: { name: true } }, wearsShield: true,
      armors: { where: { equipped: true }, orderBy: { persArmorId: "asc" }, select: { armor: { select: { name: true } } } },
      weapons: { orderBy: { persWeaponId: "asc" }, select: { weapon: { select: { name: true } } } },
    },
  });
  const worn = armors.map(({ armor }) => armor.name);
  return { seed: persId, race: race.name, className: heroClass.name, armor: worn.find((name) => name !== "SHIELD") ?? null, weapons: weapons.map(({ weapon }) => weapon.name), hasShield: wearsShield || worn.includes("SHIELD") };
}

/// userId — той, хто змінює: власну модель можна дати лише зі своєї бібліотеки.
export async function changeCharacterLook(persId: number, userId: number, change: LookChange): Promise<LookReply> {
  const refusal = await prisma.$transaction(async (tx) => {
    if (change.change === "weapon") return saveWeaponLook(tx, persId, userId, change);
    await tx.persAppearance.createMany({ data: [{ persId }], skipDuplicates: true });
    if (change.change === "draft" || change.change === "drop") return saveDraft(tx, persId, change);
    const problem = await (change.change === "apply" ? applyDraft(tx, persId, change) : saveHeroModel(tx, persId, userId, change));
    if (!problem) await signalHeroWorlds(tx, persId);
    return problem;
  });
  if (refusal) return refusal;
  return { ok: true, look: await findCharacterLook(persId) };
}

async function saveDraft(tx: Transaction, persId: number, change: Extract<LookChange, { change: "draft" | "drop" }>): Promise<Refusal | null> {
  const draft = change.change === "draft" ? toJson(change.look) : Prisma.DbNull;
  const { count } = await tx.persAppearance.updateMany({ where: { persId, draftRevision: change.draftRevision }, data: { draft, draftRevision: { increment: 1 }, updatedAt: new Date() } });
  return count ? null : CONFLICT;
}

async function applyDraft(tx: Transaction, persId: number, { revision, draftRevision }: Extract<LookChange, { change: "apply" }>): Promise<Refusal | null> {
  await tx.$queryRaw`SELECT 1 FROM character_appearance WHERE pers_id = ${persId} FOR UPDATE`;
  const row = await tx.persAppearance.findUniqueOrThrow({ where: { persId } });
  if (row.revision !== revision || row.draftRevision !== draftRevision) return CONFLICT;
  const look = parseHeroAppearance(row.draft);
  if (!look) return { ok: false, status: 409, error: "no_draft" };
  await tx.persAppearance.update({ where: { persId }, data: { recipe: toJson(look), draft: Prisma.DbNull, revision: { increment: 1 }, draftRevision: { increment: 1 }, updatedAt: new Date() } });
  return null;
}

async function saveHeroModel(tx: Transaction, persId: number, userId: number, { revision, assetId }: Extract<LookChange, { change: "model" }>): Promise<Refusal | null> {
  if (assetId !== null && !(await isOwnAsset(tx, userId, assetId, CREATURE_PURPOSES))) return { ok: false, status: 404, error: "bad_asset" };
  const { count } = await tx.persAppearance.updateMany({ where: { persId, revision }, data: { assetId, revision: { increment: 1 }, updatedAt: new Date() } });
  return count ? null : CONFLICT;
}

async function saveWeaponLook(tx: Transaction, persId: number, userId: number, { persWeaponId, revision, look, assetId }: Extract<LookChange, { change: "weapon" }>): Promise<Refusal | null> {
  const weapon = await tx.persWeapon.findFirst({ where: { persWeaponId, persId }, select: { look: { select: { assetId: true } } } });
  if (!weapon) return { ok: false, status: 404, error: "bad_weapon" };
  if (assetId !== null && assetId !== weapon.look?.assetId && !(await isOwnAsset(tx, userId, assetId, ["gear"]))) return { ok: false, status: 404, error: "bad_asset" };
  if (revision === 1) await tx.persWeaponLook.createMany({ data: [{ persWeaponId, look: toJson(look) }], skipDuplicates: true });
  const { count } = await tx.persWeaponLook.updateMany({ where: { persWeaponId, revision }, data: { look: toJson(look), assetId, revision: { increment: 1 }, updatedAt: new Date() } });
  return count ? null : CONFLICT;
}

async function isOwnAsset(tx: Transaction, userId: number, assetId: number, purposes: AssetPurpose[]): Promise<boolean> {
  await tx.$queryRaw`SELECT 1 FROM world_asset WHERE world_asset_id = ${assetId} FOR SHARE`;
  return (await tx.worldAsset.findFirst({ where: { id: assetId, ownerUserId: userId, deletedAt: null, purpose: { in: purposes } }, select: { id: true } })) !== null;
}
