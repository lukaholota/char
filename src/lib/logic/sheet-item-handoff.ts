import type { PersArmorWithArmor, PersWeaponWithWeapon, PersWithRelations } from "@/lib/actions/pers";
import type { LootItemRef } from "@/rules/world3d/loot";

type MagicItemLink = PersWithRelations["magicItems"][number];
/// note — чим річ зараз є для власника: у нового цього не буде.
export type HandoffItem = { item: LootItemRef; quantity: number; note: string | null };
/// partOf — рядок листа, що їде лише разом із чарівним предметом.
export type Handoff = HandoffItem | { partOf: string };

export const findMagicItemHandoff = ({ persMagicItemId, quantity, isAttuned, isEquipped }: MagicItemLink): HandoffItem => ({
  item: { kind: "magic", id: persMagicItemId }, quantity, note: isAttuned ? "налаштовано" : isEquipped ? "вдягнено" : null,
});

/// Звичайна хомбрю-зброя в листі має лише рядок зброї, хоч у базі вона предмет.
export function findWeaponHandoff(pers: PersWithRelations, { persWeaponId, weapon }: PersWeaponWithWeapon): Handoff | null {
  if (weapon.name === "UNARMED_STRIKE") return null;
  const link = pers.magicItems.find((row) => row.persWeaponId === persWeaponId);
  if (!link) return { item: { kind: "weapon", id: persWeaponId }, quantity: 1, note: null };
  return link.magicItem.isMundane ? findMagicItemHandoff(link) : { partOf: link.magicItem.name };
}

/// Чарівний обладунок лежить у листі двома рядками, спільна в них лише назва: котрий за ліком рядок, такий і предмет.
export function findArmorHandoff(pers: PersWithRelations, { persArmorId, overrideName, equipped }: PersArmorWithArmor): Handoff {
  const links = pers.magicItems.filter(({ magicItem }) => magicItem.baseArmorId !== null && magicItem.name === overrideName);
  const order = pers.armors.filter((row) => row.overrideName === overrideName && row.persArmorId < persArmorId).length;
  const link = links[order];
  return link ? { partOf: link.magicItem.name } : { item: { kind: "armor", id: persArmorId }, quantity: 1, note: equipped ? "вдягнено" : null };
}
