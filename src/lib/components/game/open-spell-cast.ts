import type { DiceRollContext } from "@/lib/stores/diceUIStore";
import { startLeapCast } from "./leap-cast";
import { openRoomRoll, publishSpellCast } from "./open-room-roll";
import { startSummonCast } from "./summon-cast";
import { startZoneCast } from "./zone-cast";

type SpellCast = Parameters<typeof publishSpellCast>[0];

/// Що відбувається після витраченої комірки: зона просить місце, кидок іде в кімнату, решту стіл бачить як мить чаклування.
export function openSpellCast({ slotLevel, ...cast }: SpellCast & { slotLevel: number }, roll: DiceRollContext | null) {
  if (startZoneCast(cast.engName, cast.name, roll, slotLevel, cast.choice)) return;
  if (roll) return openRoomRoll(roll);
  publishSpellCast(cast);
  if (!startSummonCast(cast.engName)) startLeapCast(cast.engName, cast.name);
}

export function openCantripCast(cast: Omit<SpellCast, "slotLabel">, roll: DiceRollContext | null) {
  if (roll) openRoomRoll(roll);
  else publishSpellCast({ ...cast, slotLabel: null });
}
