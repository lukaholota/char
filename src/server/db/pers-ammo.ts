import { withSerializableRetry } from "@/server/db/feature-use-change";
import { applyAmmoChange, buildAmmoPoolKey, findAmmoCount, type AmmoChangeMode, type AmmoKind } from "@/rules/ammunition";

export type AmmoChange = { persId: number; ammoKind: AmmoKind; mode: AmmoChangeMode; amount: number };

/// Боєприпаси — ключовий пул без фічі-джерела: відпочинок і рівень такі пули оминають.
export async function changePersAmmo({ persId, ammoKind, mode, amount }: AmmoChange): Promise<number | null> {
  const poolKey = buildAmmoPoolKey(ammoKind);
  return withSerializableRetry(async (tx) => {
    const pers = await tx.pers.findUnique({
      where: { persId },
      select: { customEquipment: true, resourcePools: { where: { poolKey }, select: { poolKey: true, usesRemaining: true } } },
    });
    if (!pers) return null;
    const count = applyAmmoChange(findAmmoCount(pers.resourcePools, pers.customEquipment, ammoKind), mode, amount);
    await tx.persResourcePool.upsert({
      where: { persId_poolKey: { persId, poolKey } },
      create: { persId, poolKey, usesRemaining: count },
      update: { usesRemaining: count },
    });
    return count;
  });
}
