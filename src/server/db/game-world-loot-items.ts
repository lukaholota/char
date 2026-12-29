import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { armorTranslations, weaponTranslations } from "@/lib/refs/translation";
import { fillDefaultCharges, findItemChargeRules } from "@/rules/magic-item-charge-text";
import { isStackableMagicItem } from "@/rules/magic-item-quantity";
import { findDefaultLook, type BagItem, type LootItemRef, type LootLook } from "@/rules/world3d/loot";
import { findOwnShape, type LootSource } from "@/rules/world3d/loot-shapes";
import { PlanRefusal, type Transaction } from "@/server/db/game-world-scene";
import { signalWithin } from "@/server/db/game-session-signals";
import { insertPersMagicItem, isMagicItemOfPersRuleset, type MagicItemStock } from "@/server/db/magic-items";
import { insertPersArmor, insertPersWeapon } from "@/server/db/pers-equipment";

/// Поправки з листа, що їдуть за річчю: назва, кістки, чари. Чия вона і чи вдягнена — лишається на старому листі.
export type LootState = Pick<MagicItemStock, "weapon" | "armor">;
/// item — рядок каталогу, а не листа.
export type LootGoods = { item: LootItemRef; chargesMax: number | null; chargesCurrent: number | null; state: LootState | null };
export type TakenGoods = LootGoods & { name: string; look: LootLook; quantity: number };

export const translateWeapon = (name: string): string => weaponTranslations[name as keyof typeof weaponTranslations] ?? name;
export const translateArmor = (name: string): string => armorTranslations[name as keyof typeof armorTranslations] ?? name;

type MagicSource = { engName: string; itemType: string; baseWeapon: { name: string } | null; baseArmor: { name: string } | null };
export const toMagicSource = ({ engName, itemType, baseWeapon, baseArmor }: MagicSource): LootSource => ({ kind: "magic", type: itemType, name: engName, base: (baseWeapon ?? baseArmor)?.name });
const findShape = (source: LootSource) => findOwnShape(source) ?? "bag";

const MAGIC_SELECT = {
  persMagicItemId: true, magicItemId: true, quantity: true, isAttuned: true, isEquipped: true, chargesMax: true, chargesCurrent: true, persWeaponId: true,
  magicItem: { select: { name: true, engName: true, itemType: true, description: true, baseArmorId: true, baseWeapon: { select: { name: true } }, baseArmor: { select: { name: true } } } },
  _count: { select: { infusions: true } },
} satisfies Prisma.PersMagicItemSelect;
type MagicRow = Prisma.PersMagicItemGetPayload<{ select: typeof MAGIC_SELECT }>;
type TwinArmor = { persArmorId: number; overrideName: string | null };

/// Обладунок із основою додається на лист двома рядками, спільна в них лише назва: котрий за ліком предмет, такий і рядок.
const findTwinArmor = <Armor extends TwinArmor>(row: MagicRow, magicRows: readonly MagicRow[], armors: readonly Armor[]): Armor | undefined =>
  row.magicItem.baseArmorId === null ? undefined : armors.filter(({ overrideName }) => overrideName === row.magicItem.name)[magicRows.filter(({ magicItemId }) => magicItemId === row.magicItemId).indexOf(row)];

const listMagicRows = (db: Transaction | typeof prisma, persId: number) => db.persMagicItem.findMany({ where: { persId }, orderBy: { persMagicItemId: "asc" }, select: MAGIC_SELECT });

/// Що герой може покласти чи передати: рядок зброї, привʼязаний до чарівного предмета, їде разом із ним.
export async function listBag(persId: number): Promise<BagItem[]> {
  const [magicRows, weapons, armors] = await Promise.all([
    listMagicRows(prisma, persId),
    prisma.persWeapon.findMany({ where: { persId, magicItems: { none: {} }, weapon: { name: { not: "UNARMED_STRIKE" } } }, orderBy: { persWeaponId: "asc" }, select: { persWeaponId: true, overrideName: true, weapon: { select: { name: true } } } }),
    prisma.persArmor.findMany({ where: { persId }, orderBy: { persArmorId: "asc" }, select: { persArmorId: true, overrideName: true, equipped: true, armor: { select: { name: true } } } }),
  ]);
  const twins = new Set(magicRows.flatMap((row) => findTwinArmor(row, magicRows, armors)?.persArmorId ?? []));
  return [
    ...magicRows.map((row) => ({ item: { kind: "magic" as const, id: row.persMagicItemId }, name: row.magicItem.name, shape: findShape(toMagicSource(row.magicItem)), quantity: row.quantity, note: describeUse(row) })),
    ...weapons.map((row) => ({ item: { kind: "weapon" as const, id: row.persWeaponId }, name: row.overrideName || translateWeapon(row.weapon.name), shape: findShape({ kind: "weapon", name: row.weapon.name }), quantity: 1, note: null })),
    ...armors.filter((row) => !twins.has(row.persArmorId)).map((row) => ({ item: { kind: "armor" as const, id: row.persArmorId }, name: row.overrideName || translateArmor(row.armor.name), shape: findShape({ kind: "armor", name: row.armor.name }), quantity: 1, note: row.equipped ? "вдягнено" : null })),
  ];
}

const describeUse = ({ isAttuned, isEquipped }: MagicRow) => (isAttuned ? "налаштовано" : isEquipped ? "вдягнено" : null);

/// Річ зникає з листа в тій самій транзакції, у якій зʼявляється деінде.
export async function takeOutOfBag(tx: Transaction, persId: number, { kind, id }: LootItemRef, asked: number): Promise<TakenGoods> {
  if (kind === "magic") return takeMagicItem(tx, persId, id, asked);
  return kind === "weapon" ? takeWeapon(tx, persId, id) : takeArmor(tx, persId, id);
}

async function takeMagicItem(tx: Transaction, persId: number, id: number, asked: number): Promise<TakenGoods> {
  await tx.$queryRaw`SELECT pers_magic_item_id FROM pers_magic_item WHERE pers_magic_item_id = ${id} FOR UPDATE`;
  const magicRows = await listMagicRows(tx, persId);
  const row = magicRows.find(({ persMagicItemId }) => persMagicItemId === id);
  if (!row) throw new PlanRefusal("gone", "Цієї речі вже немає в спорядженні");
  const quantity = Math.min(asked, row.quantity);
  const goods = {
    item: { kind: "magic" as const, id: row.magicItemId }, name: row.magicItem.name, look: findDefaultLook("magic", row.magicItem.itemType), quantity,
    ...fillDefaultCharges({ chargesMax: row.chargesMax, chargesCurrent: row.chargesCurrent }, findItemChargeRules(row.magicItem.description)),
  };
  if (quantity < row.quantity) {
    await tx.persMagicItem.update({ where: { persMagicItemId: id }, data: { quantity: { decrement: quantity } } });
    return { ...goods, state: null };
  }
  refuseInfused(row._count.infusions);
  const twin = findTwinArmor(row, magicRows, await tx.persArmor.findMany({ where: { persId }, orderBy: { persArmorId: "asc" }, select: { persArmorId: true, overrideName: true } }));
  await tx.persMagicItem.delete({ where: { persMagicItemId: id } });
  if (row.persWeaponId !== null) await tx.persMagicItem.updateMany({ where: { persWeaponId: row.persWeaponId }, data: { persWeaponId: null } });
  const weapon = row.persWeaponId === null ? undefined : (await takeWeapon(tx, persId, row.persWeaponId)).state?.weapon;
  const armor = twin && (await takeArmor(tx, persId, twin.persArmorId)).state?.armor;
  return { ...goods, state: weapon || armor ? { ...(weapon ? { weapon } : {}), ...(armor ? { armor } : {}) } : null };
}

// shortcut: власний вигляд зброї (PersWeaponLook) лишається в минулому; переносити, коли майстерня дасть спільну копію вигляду.
async function takeWeapon(tx: Transaction, persId: number, id: number): Promise<TakenGoods> {
  await tx.$queryRaw`SELECT pers_weapon_id FROM pers_weapon WHERE pers_weapon_id = ${id} FOR UPDATE`;
  const row = await tx.persWeapon.findFirst({ where: { persWeaponId: id, persId, weapon: { name: { not: "UNARMED_STRIKE" } } }, include: { weapon: { select: { name: true } }, _count: { select: { infusions: true, magicItems: true } } } });
  if (!row) throw new PlanRefusal("gone", "Цієї речі вже немає в спорядженні");
  if (row._count.magicItems) throw new PlanRefusal("invalid", "Це частина чарівного предмета — передайте сам предмет");
  refuseInfused(row._count.infusions);
  const { persWeaponId: _row, persId: _owner, weapon, _count, isProficient: _isProficient, isOffHand: _isOffHand, crimsonRiteFeatureId: _rite, overrideAttackAbility: _ability, ...fields } = row;
  await tx.persWeapon.delete({ where: { persWeaponId: id } });
  return { item: { kind: "weapon", id: row.weaponId }, name: row.overrideName || translateWeapon(weapon.name), look: "weapon", quantity: 1, chargesMax: null, chargesCurrent: null, state: { weapon: { ...dropNulls(fields), weaponId: row.weaponId } } };
}

async function takeArmor(tx: Transaction, persId: number, id: number): Promise<TakenGoods> {
  await tx.$queryRaw`SELECT pers_armor_id FROM pers_armor WHERE pers_armor_id = ${id} FOR UPDATE`;
  const row = await tx.persArmor.findFirst({ where: { persArmorId: id, persId }, include: { armor: { select: { name: true } }, _count: { select: { infusions: true } } } });
  if (!row) throw new PlanRefusal("gone", "Цієї речі вже немає в спорядженні");
  refuseInfused(row._count.infusions);
  const { persArmorId: _row, persId: _owner, armor, _count, isProficient: _isProficient, equipped: _equipped, ...fields } = row;
  await tx.persArmor.delete({ where: { persArmorId: id } });
  return { item: { kind: "armor", id: row.armorId }, name: row.overrideName || translateArmor(armor.name), look: "armor", quantity: 1, chargesMax: null, chargesCurrent: null, state: { armor: { ...dropNulls(fields), armorId: row.armorId } } };
}

const refuseInfused = (infusions: number) => {
  if (infusions) throw new PlanRefusal("invalid", "Спершу приберіть вливання з цієї речі");
};

type WithoutNulls<Fields> = { [Key in keyof Fields]?: Exclude<Fields[Key], null> };
const dropNulls = <Fields extends object>(fields: Fields) => Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== null)) as WithoutNulls<Fields>;

/// Нова річ на листі — неодягнена й неналаштована, як і додана з каталогу.
export async function putIntoBag(tx: Transaction, persId: number, { item: { kind, id }, chargesMax, chargesCurrent, state }: LootGoods, quantity: number): Promise<void> {
  const rows = kind === "magic" && (await isStackable(tx, id)) ? 1 : quantity;
  const kept = kind === "magic" ? await keepOwnEdition(tx, persId, state) : state;
  for (let index = 0; index < rows; index += 1) {
    if (kind === "weapon") await insertPersWeapon(tx, persId, id, kept?.weapon ?? {});
    else if (kind === "armor") await insertPersArmor(tx, persId, id, kept?.armor ?? {});
    else await insertPersMagicItem(tx, persId, { magicItemId: id, quantity: rows === 1 ? quantity : 1, ...(chargesMax === null ? {} : { charges: { chargesMax, chargesCurrent } }), ...kept });
  }
  const rooms = await tx.gameSessionMember.findMany({ where: { persId, gameSession: { archivedAt: null } }, select: { gameSessionId: true } });
  for (const { gameSessionId } of rooms) await signalWithin(tx, gameSessionId, "members");
}

/// Хоумбрю буває спільним для обох редакцій, а його зброя й обладунок — рядки каталогу однієї: в іншій їх добирають наново.
async function keepOwnEdition(tx: Transaction, persId: number, state: LootState | null): Promise<LootState | null> {
  if (!state) return null;
  const { ruleset } = await tx.pers.findUniqueOrThrow({ where: { persId }, select: { ruleset: true } });
  const [weapon, armor] = [state.weapon && (await tx.weapon.count({ where: { weaponId: state.weapon.weaponId, ruleset } })), state.armor && (await tx.armor.count({ where: { armorId: state.armor.armorId, ruleset } }))];
  return { ...(weapon ? { weapon: state.weapon } : {}), ...(armor ? { armor: state.armor } : {}) };
}

const isStackable = async (db: Transaction, magicItemId: number) => isStackableMagicItem(await db.magicItem.findUniqueOrThrow({ where: { magicItemId }, select: { itemType: true } }));

/// Каталог 2014 і 2024 — різні рядки: чужа редакція на лист не лягає.
export async function isItemOfPersRuleset(persId: number, { kind, id }: LootItemRef): Promise<boolean> {
  if (kind === "magic") return isMagicItemOfPersRuleset(persId, id);
  const { ruleset } = await prisma.pers.findUniqueOrThrow({ where: { persId }, select: { ruleset: true } });
  return (kind === "weapon" ? await prisma.weapon.count({ where: { weaponId: id, ruleset } }) : await prisma.armor.count({ where: { armorId: id, ruleset } })) > 0;
}

/// Який рядок каталогу стоїть за річчю з листа: редакцію звіряємо ще до того, як її чіпати.
export async function findBagSource(persId: number, { kind, id }: LootItemRef): Promise<{ item: LootItemRef; name: string } | null> {
  if (kind === "magic") {
    const row = await prisma.persMagicItem.findFirst({ where: { persMagicItemId: id, persId }, select: { magicItemId: true, magicItem: { select: { name: true } } } });
    return row && { item: { kind, id: row.magicItemId }, name: row.magicItem.name };
  }
  if (kind === "weapon") {
    const row = await prisma.persWeapon.findFirst({ where: { persWeaponId: id, persId }, select: { weaponId: true, overrideName: true, weapon: { select: { name: true } } } });
    return row && { item: { kind, id: row.weaponId }, name: row.overrideName || translateWeapon(row.weapon.name) };
  }
  const row = await prisma.persArmor.findFirst({ where: { persArmorId: id, persId }, select: { armorId: true, overrideName: true, armor: { select: { name: true } } } });
  return row && { item: { kind, id: row.armorId }, name: row.overrideName || translateArmor(row.armor.name) };
}
