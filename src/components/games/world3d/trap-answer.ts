import type { useTokenConditionChanges } from "@/components/games/use-token-conditions";
import { ABILITY_GENITIVE, buildD20Action, describeTargetSave } from "@/lib/components/dice/roll-contexts";
import { buildActionGameRoll, buildTargetSaveGameRoll } from "@/lib/components/game/build-game-roll";
import { findMyRollVisibility, sendGameRoll } from "@/lib/components/game/game-roll-publisher";
import { rollDiceQuietly } from "@/lib/components/game/quiet-attack-roll";
import { damageTypeTranslations } from "@/lib/refs/damage-type-labels";
import type { DiceRollAction, TargetSaveRequest } from "@/lib/stores/diceUIStore";
import { findTokenConditionLabel } from "@/rules/token-conditions";
import { buildTrapRollKey, type TrapView } from "@/rules/world3d/mechanisms";
import type { ZoneTrap } from "@/rules/world3d/nodes";
import type { WorldPerson } from "./actors/people";

export const nameTrap = ({ zone }: Pick<TrapView, "zone">) => zone.name ?? "Пастка";

export function describeTrap(trap: ZoneTrap): string {
  const { damage, condition } = trap;
  const save = findTrapSave(trap);
  return [
    save ? describeTargetSave(save) : null,
    damage ? `${damage.count}к${damage.sides}${damage.bonus ? ` + ${damage.bonus}` : ""} шкоди${damage.type ? ` (${damageTypeTranslations[damage.type].toLocaleLowerCase("uk")})` : ""}` : null,
    condition ? findTokenConditionLabel(condition) : null,
  ].filter(Boolean).join(" · ");
}

function findTrapSave({ save, dc, damage, condition, isHalfOnSave }: ZoneTrap): TargetSaveRequest | null {
  if (!save || !dc) return null;
  return { abilityName: ABILITY_GENITIVE[save], dc, effect: { ability: save, damageType: damage?.type ? (damage.type.toLowerCase() as Lowercase<typeof damage.type>) : null, isHalfOnSave: isHalfOnSave === true, ...(condition ? { condition } : {}) } };
}

/// Каже, чи дійшло до кожного. Після збою картка лишається, а повтор із тим самим ключем шкоди вдруге не завдає.
export async function applyTrap(sessionId: number, trap: TrapView, people: readonly WorldPerson[], changeConditions: ReturnType<typeof useTokenConditionChanges>): Promise<boolean> {
  const effect = trap.zone.trap;
  if (!effect) return true;
  const save = findTrapSave(effect);
  for (const person of people) {
    if ((effect.damage || save) && !(await sendTrapRoll(sessionId, trap, effect, save, person))) return false;
    if (effect.condition && !save && !(await changeConditions(findToken(person), person, { kind: "toggle", condition: effect.condition, isActive: true }))) return false;
  }
  return true;
}

/// Ряткидок робить ціль на сервері; кампанію беремо з відкритого світу, а не активну в браузері.
function sendTrapRoll(sessionId: number, trap: TrapView, { damage }: ZoneTrap, save: TargetSaveRequest | null, { key, target }: WorldPerson) {
  const action: DiceRollAction = damage
    ? { key: "trap", label: "Шкода", count: damage.count, sides: damage.sides, bonus: damage.bonus ?? 0, isD20: false, ...(damage.type ? { damageType: damage.type } : {}) }
    : buildD20Action("trap", "Ряткидок", 0);
  const context = { title: nameTrap(trap), isCreatureRoll: true, actions: [action], ...(damage && save ? { targetSave: save } : {}) };
  const publication = !damage && save ? buildTargetSaveGameRoll(context, save) : buildActionGameRoll({ context, action, d20Mode: "NORMAL" }, rollDiceQuietly(action));
  const aim = { creatureId: target && "creatureId" in target ? target.creatureId : null, heroPersId: target && "persId" in target ? target.persId : null };
  return sendGameRoll({ sessionId, visibility: findMyRollVisibility(sessionId), persId: null, ...aim }, publication, buildTrapRollKey(trap.callId ?? "", key));
}

const findToken = ({ key }: WorldPerson) => {
  const [kind, id] = key.split(":");
  return { kind: kind === "hero" ? "hero" : "creature", id: Number(id) } as const;
};
