import { toEntitySlug } from "@/lib/slug-utils";
import type { AimSpending, DiceRollContext } from "@/lib/stores/diceUIStore";
import { isSpellChoice } from "@/rules/world3d/spells/spell-choices";
import { canCastOnArea, cancelAreaCast, findMapRoomId, showMapForPicking, useAreaCastStore } from "./area-cast";
import { cancelMapTargeting } from "./map-targeting";
import { isWorldOpen } from "./open-room-roll";
import { findZoneForm, rememberZoneRoll } from "./zone-orders";

/// Зона без ряткидка при накладанні («Туманна хмара», «Шипувате зростання») одразу просить місце у 3D-світі.
/// roll — кидок, який знадобиться пізніше: його запропонує нагадування. Зону з ряткидком веде звичайний openRoomRoll.
export function startZoneCast(engName: string | null | undefined, name: string, roll: DiceRollContext | null = null, slotLevel = 0, choice?: string, spending?: AimSpending): boolean {
  const sessionId = findMapRoomId();
  const form = engName ? findZoneForm(engName, slotLevel) : null;
  if (!engName || !form || sessionId === null || !isWorldOpen() || (roll && canCastOnArea(roll))) return false;
  if (roll) rememberZoneRoll(toEntitySlug(engName), roll);
  const isChoiceKnown = choice !== undefined && isSpellChoice(form.ruleset, toEntitySlug(engName), choice);
  const title = name.replace(/\s*\[[^\]]+\]$/u, "");
  cancelMapTargeting();
  cancelAreaCast();
  useAreaCastStore.setState({
    cast: { sessionId, roll: { title, actions: [], isCreatureRoll: roll?.isCreatureRoll, fromCreatureId: roll?.fromCreatureId, rollerCreatureId: roll?.rollerCreatureId, spell: { engName, level: 0, ruleset: form.ruleset, ...(isChoiceKnown ? { choice } : {}) } }, area: { name: title, shape: form.shape, sizeFeet: form.sizeFeet }, isPlaced: false, spending },
  });
  showMapForPicking();
  return true;
}
