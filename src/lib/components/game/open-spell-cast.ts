import { showRoomTab } from "@/components/games/room-tabs";
import type { AimSpending, DiceRollContext } from "@/lib/stores/diceUIStore";
import { useSheetPersStore } from "@/lib/stores/sheetPersStore";
import { countCastPicks, isCastPlaced } from "@/rules/world3d/combat/cast-target";
import { findMapRoomId, startShownAreaCast } from "./area-cast";
import { startLeapCast } from "./leap-cast";
import { startCastTargeting } from "./map-targeting";
import { isSceneShown, isWorldOpen, openRoomRoll, publishSpellCast } from "./open-room-roll";
import { startSummonCast } from "./summon-cast";
import { startZoneCast } from "./zone-cast";

type SpellCast = Parameters<typeof publishSpellCast>[0] & { rangeText?: string | null };

/// Що відбувається після витраченої комірки: зона просить місце, кидок іде в кімнату, решту стіл бачить як мить чаклування, щойно гравець обрав місце.
export function openSpellCast({ slotLevel, spending, ...cast }: SpellCast & { slotLevel: number; spending?: AimSpending }, roll: DiceRollContext | null) {
  if (startZoneCast(cast.engName, cast.name, roll, slotLevel, cast.choice, spending)) return;
  if (roll) return openRoomRoll({ ...roll, spending });
  const keep = () => {
    spending?.keep?.();
    showSheetCast(cast);
  };
  const told = { giveBack: () => spending?.giveBack(), keep };
  if (startSummonCast(cast.engName, told) || startLeapCast(cast.engName, cast.name, told)) return;
  startPlacedCast(cast, spending, keep);
}

export function openCantripCast(cast: Omit<SpellCast, "slotLabel">, roll: DiceRollContext | null) {
  if (roll) return openRoomRoll(roll);
  const cantrip = { ...cast, slotLabel: null };
  startPlacedCast(cantrip, undefined, () => showSheetCast(cantrip));
}

/// На пласкій мапі зона спершу просить місце; її форма й розмір їдуть із сервера.
function startPlacedCast(cast: SpellCast, spending: AimSpending | undefined, keep: () => void) {
  const startAim = () => startAimedCast(cast, spending) || keep();
  if (cast.targets || isWorldOpen() || findMapRoomId({ needsGrid: true }) === null || !isCastPlaced(cast.ruleset, cast.engName)) return void startAim();
  const persId = findCasterPersId(cast);
  void startShownAreaCast(cast.engName, {
    spending,
    show: (area, { creatureIds, persIds }) => showSheetCast({ ...cast, persId, area, targets: [...creatureIds.map((creatureId) => ({ creatureId })), ...persIds.map((id) => ({ persId: id }))] }),
  }).then((isStarted) => isStarted || startAim());
}

/// Автор фіксується зараз: поки обирають ціль, лист можуть закрити.
function startAimedCast(cast: SpellCast, spending?: AimSpending): boolean {
  if (cast.targets || !isSceneShown()) return false;
  const persId = findCasterPersId(cast);
  return startCastTargeting({ ...cast, maxPicks: countCastPicks(cast.ruleset, cast.engName), spending, send: (targets) => showSheetCast({ ...cast, persId, targets }) });
}

const findCasterPersId = (cast: SpellCast) => cast.persId ?? useSheetPersStore.getState().pers?.persId;

/// На телефоні лист закриває мапу, тож без перемикання гравець не бачить власного заклинання.
function showSheetCast(cast: SpellCast) {
  publishSpellCast(cast);
  if (isSceneShown()) showRoomTab("map");
}
