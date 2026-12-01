export type AmmoKind = "ARROW" | "BOLT" | "SLING_BULLET" | "NEEDLE" | "FIREARM_BULLET" | "ENERGY_CELL" | "AMMUNITION";
export type AmmoChangeMode = "step" | "set";
export type AmmoPool = { poolKey: string; usesRemaining: number | null };
type AmmoWeapon = { name: string; properties: readonly string[] };

export const AMMO_COUNT_MAX = 9999;
const AMMO_POOL_PREFIX = "AMMO_";

export const AMMO_LABELS: Record<AmmoKind, string> = {
  ARROW: "Стріли",
  BOLT: "Болти",
  SLING_BULLET: "Кулі для пращі",
  NEEDLE: "Голки для духової трубки",
  FIREARM_BULLET: "Кулі",
  ENERGY_CELL: "Енергетичні комірки",
  AMMUNITION: "Боєприпаси",
};

const FIREARMS = ["PISTOL", "PISTOL_RENAISSANCE", "MUSKET", "PISTOL_AUTOMATIC", "REVOLVER", "RIFLE_HUNTING", "RIFLE_AUTOMATIC", "SHOTGUN"];
const ENERGY_WEAPONS = ["LASER_PISTOL", "ANTIMATTER_RIFLE", "LASER_RIFLE"];

const AMMO_KIND_BY_WEAPON: Record<string, AmmoKind> = {
  SHORTBOW: "ARROW",
  LONGBOW: "ARROW",
  LIGHT_CROSSBOW: "BOLT",
  HAND_CROSSBOW: "BOLT",
  HEAVY_CROSSBOW: "BOLT",
  SLING: "SLING_BULLET",
  BLOWGUN: "NEEDLE",
  ...Object.fromEntries(FIREARMS.map((name) => [name, "FIREARM_BULLET"])),
  ...Object.fromEntries(ENERGY_WEAPONS.map((name) => [name, "ENERGY_CELL"])),
};

const INVENTORY_WORDS: Record<AmmoKind, RegExp> = {
  ARROW: /^стріл(а|и|ами|ам|ах)?$/u,
  BOLT: /^болт(и|ів|а|ами|ам|ах)?$/u,
  SLING_BULLET: /^кул(і|ь|я|ями)$/u,
  NEEDLE: /^голк(и|а|ок|ами)$/u,
  FIREARM_BULLET: /^(кул(і|ь|я|ями)|набо(ї|їв|ій))$/u,
  ENERGY_CELL: /^комірк(и|а|ок|ами)$/u,
  AMMUNITION: /^боєприпас(и|ів)?$/u,
};

export function findWeaponAmmoKind(weapon: AmmoWeapon | null | undefined): AmmoKind | null {
  if (!weapon?.properties.includes("AMMUNITION")) return null;
  return AMMO_KIND_BY_WEAPON[weapon.name] ?? "AMMUNITION";
}

export const NO_AMMO = "NONE";

/// Рядок листа може сам назвати боєприпаси (своя зброя) або відмовитися від них.
export function findPersWeaponAmmoKind(pw: { ammoKind?: string | null; weapon?: AmmoWeapon | null }): AmmoKind | null {
  if (pw.ammoKind === NO_AMMO) return null;
  return isAmmoKind(pw.ammoKind) ? pw.ammoKind : findWeaponAmmoKind(pw.weapon);
}

export function buildAmmoPoolKey(kind: AmmoKind): string {
  return `${AMMO_POOL_PREFIX}${kind}`;
}

export function isAmmoKind(value: unknown): value is AmmoKind {
  return typeof value === "string" && Object.hasOwn(AMMO_LABELS, value);
}

/// Нема рядка в пулі — беремо кількість зі списку спорядження («Стріли x20»); null — гравець ще не рахує.
export function findAmmoCount(pools: readonly AmmoPool[], inventory: string | null | undefined, kind: AmmoKind): number | null {
  const stored = pools.find((pool) => pool.poolKey === buildAmmoPoolKey(kind));
  if (stored) return stored.usesRemaining;
  return findInventoryAmmoCount(inventory, kind);
}

export function findInventoryAmmoCount(inventory: string | null | undefined, kind: AmmoKind): number | null {
  const counts = (inventory ?? "").split("\n").flatMap((line) => (isAmmoLine(line, kind) ? [readLineCount(line)] : []));
  const known = counts.filter((count): count is number => count !== null);
  return known.length ? clampAmmoCount(known.reduce((total, count) => total + count, 0)) : null;
}

function isAmmoLine(line: string, kind: AmmoKind): boolean {
  const words = line.toLowerCase().match(/[\p{L}ʼ']+/gu) ?? [];
  const isSlingLine = words.some((word) => word.startsWith("пращ"));
  if (kind === "SLING_BULLET" && !isSlingLine) return false;
  if (kind === "FIREARM_BULLET" && isSlingLine) return false;
  return words.some((word) => INVENTORY_WORDS[kind].test(word));
}

function readLineCount(line: string): number | null {
  const multiplied = line.match(/[x×х]\s*(\d+)/iu);
  const leading = line.match(/\d+/u);
  const count = multiplied?.[1] ?? leading?.[0];
  return count === undefined ? null : Number(count);
}

export function applyAmmoChange(count: number | null, mode: AmmoChangeMode, amount: number): number {
  return clampAmmoCount(mode === "set" ? amount : (count ?? 0) + amount);
}

export function clampAmmoCount(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.min(AMMO_COUNT_MAX, Math.trunc(value))) : 0;
}
