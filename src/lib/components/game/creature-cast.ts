import { showRoomTab } from "@/components/games/room-tabs";
import type { RollTargetRef } from "@/rules/map-target-picks";
import type { Ruleset } from "@/rules/types";
import { countCastPicks } from "@/rules/world3d/combat/cast-target";
import { startCastTargeting } from "./map-targeting";
import { publishSpellCast } from "./open-room-roll";

export type StatblockCaster = { creatureId: number; isMaster: boolean; onCast?: () => void };

type CreatureCast = { engName: string; name: string; ruleset: Ruleset; creatureName: string; caster: StatblockCaster };

// shortcut: a statblock cast only shows the spell; give it the zone, summon and leap flows when the game master asks for them.
export function openCreatureCast({ creatureName, caster: { creatureId, isMaster }, ...spell }: CreatureCast) {
  const roller = isMaster ? { rollerCreatureId: creatureId } : { fromCreatureId: creatureId };
  const send = (targets?: RollTargetRef[]) => {
    publishSpellCast({ ...spell, slotLabel: null, targets, creature: { id: creatureId, name: creatureName } });
    showRoomTab("map");
  };
  if (!startCastTargeting({ ...spell, maxPicks: countCastPicks(spell.ruleset, spell.engName), roller, send })) send();
}
