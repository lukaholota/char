type GripWeapon = {
  isTwoHanded?: boolean | null;
  twoHandedDamage?: string | null;
  customDamageDice?: string | null;
  weapon?: { properties?: readonly string[] | null; versatileDamage?: string | null } | null;
};

export const TWO_HANDED_DAMAGE_MAX = 60;

/// Своя формула двох рук важить більше за універсальну зброю з книги.
export function findTwoHandedDamage(pw: GripWeapon): string | null {
  const own = pw.twoHandedDamage?.trim();
  if (own) return own;
  if (!pw.weapon?.properties?.includes("VERSATILE")) return null;
  return pw.weapon.versatileDamage?.trim() || null;
}

export function canHoldTwoHanded(pw: GripWeapon): boolean {
  return findTwoHandedDamage(pw) !== null;
}

export function isHeldTwoHanded(pw: GripWeapon): boolean {
  return Boolean(pw.isTwoHanded) && canHoldTwoHanded(pw);
}

export function canHoldInOffHand(pw: GripWeapon): boolean {
  return !pw.weapon?.properties?.includes("TWO_HANDED");
}

export function applyTwoHandedGrip<T extends GripWeapon>(pw: T): T {
  const damage = pw.isTwoHanded ? findTwoHandedDamage(pw) : null;
  return damage ? { ...pw, customDamageDice: damage } : pw;
}
