import type { Prisma } from "@prisma/client";

type Database = Pick<Prisma.TransactionClient, "persWeapon" | "persArmor" | "armor">;
export type PersWeaponFields = Omit<Prisma.PersWeaponUncheckedCreateInput, "persWeaponId" | "persId" | "weaponId">;
export type PersArmorFields = Omit<Prisma.PersArmorUncheckedCreateInput, "persArmorId" | "persId" | "armorId">;

/// Одне місце, де на листі зʼявляється зброя з каталогу: і з діалогу «Додати зброю», і зі здобичі 3D-світу.
export const insertPersWeapon = (db: Database, persId: number, weaponId: number, fields: PersWeaponFields) =>
  db.persWeapon.create({ data: { attackBonus: 0, customDamageBonus: 0, isMagical: false, isProficient: true, ...fields, persId, weaponId } });

/// Які характеристики додаються до КБ, каже обладунок із каталогу, доки лист не скаже свого.
export async function insertPersArmor(db: Database, persId: number, armorId: number, fields: PersArmorFields) {
  const base = await db.armor.findUnique({ where: { armorId }, select: { abilityBonuses: true, abilityBonusType: true } });
  return db.persArmor.create({
    data: { abilityBonuses: base?.abilityBonuses ?? [], abilityBonusType: base?.abilityBonusType ?? "FULL", miscACBonus: 0, isProficient: true, equipped: false, ...fields, persId, armorId },
  });
}
