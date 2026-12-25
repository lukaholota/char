import { z } from "zod";
import { HERO_ITEMS } from "../heroes/items";

const color = z.string().regex(/^#[0-9a-f]{6}$/);
/// item null — зброю показує модель за її категорією, змінено лише кольори.
const weaponLook = z.strictObject({ version: z.literal(1), item: z.enum(HERO_ITEMS).nullable(), metal: color, grip: color });
export type WeaponLook = z.infer<typeof weaponLook>;

export function parseWeaponLook(raw: unknown): WeaponLook | null {
  const parsed = weaponLook.safeParse(raw);
  return parsed.success ? parsed.data : null;
}
