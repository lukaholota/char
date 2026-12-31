import { showRoomTab } from "@/components/games/room-tabs";
import type { AimSpending, DiceRollContext } from "@/lib/stores/diceUIStore";
import { startLeapCast } from "./leap-cast";
import { isWorldOpen, openRoomRoll, publishSpellCast } from "./open-room-roll";
import { startSummonCast } from "./summon-cast";
import { startZoneCast } from "./zone-cast";

type SpellCast = Parameters<typeof publishSpellCast>[0];

/// Що відбувається після витраченої комірки: зона просить місце, кидок іде в кімнату, решту стіл бачить як мить чаклування, щойно гравець обрав місце.
export function openSpellCast({ slotLevel, spending, ...cast }: SpellCast & { slotLevel: number; spending?: AimSpending }, roll: DiceRollContext | null) {
  if (startZoneCast(cast.engName, cast.name, roll, slotLevel, cast.choice, spending)) return;
  if (roll) return openRoomRoll({ ...roll, spending });
  const keep = () => {
    spending?.keep?.();
    showSheetCast(cast);
  };
  const told = { giveBack: () => spending?.giveBack(), keep };
  if (!startSummonCast(cast.engName, told) && !startLeapCast(cast.engName, cast.name, told)) keep();
}

export function openCantripCast(cast: Omit<SpellCast, "slotLabel">, roll: DiceRollContext | null) {
  if (roll) openRoomRoll(roll);
  else showSheetCast({ ...cast, slotLabel: null });
}

/// На телефоні лист закриває 3D, тож без перемикання гравець не бачить власного заклинання.
function showSheetCast(cast: SpellCast) {
  publishSpellCast(cast);
  if (isWorldOpen()) showRoomTab("map");
}
