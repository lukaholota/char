import type { Prisma } from "@prisma/client";

export const COMBAT_STATE_SELECT = {
  currentHp: true,
  maxHp: true,
  tempHp: true,
  deathSaveSuccesses: true,
  deathSaveFailures: true,
  isDead: true,
  heroicInspirationCount: true,
  canStackHeroicInspiration: true,
} satisfies Prisma.PersSelect;

export type HeroCombatState = Prisma.PersGetPayload<{ select: typeof COMBAT_STATE_SELECT }>;
export type RoomHeroState = { combat: HeroCombatState; beastHitPoints: string | null; concentrationSpellId: number | null };

type HeroRow = HeroCombatState & { wildshapes: Array<{ persWildshapeId: number; currentHp: number | null }>; effects: Array<{ spellId: number | null }> };

export function buildRoomHeroState(pers: HeroRow): RoomHeroState {
  const form = pers.wildshapes[0];
  return {
    combat: {
      currentHp: pers.currentHp,
      maxHp: pers.maxHp,
      tempHp: pers.tempHp,
      deathSaveSuccesses: pers.deathSaveSuccesses,
      deathSaveFailures: pers.deathSaveFailures,
      isDead: pers.isDead,
      heroicInspirationCount: pers.heroicInspirationCount,
      canStackHeroicInspiration: pers.canStackHeroicInspiration,
    },
    beastHitPoints: form ? `${form.persWildshapeId}:${form.currentHp}` : null,
    concentrationSpellId: pers.effects[0]?.spellId ?? null,
  };
}
