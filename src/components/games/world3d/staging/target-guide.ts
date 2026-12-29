import { findPressedAction, findPressedTargetSave } from "@/lib/components/dice/roll-contexts";
import { findActionRollKind } from "@/lib/components/game/build-game-roll";
import { useMapTargetingStore, type RollTargeting } from "@/lib/components/game/map-targeting";
import type { DiceRollContext } from "@/lib/stores/diceUIStore";
import { TOKEN_CONDITION_LABELS } from "@/rules/token-conditions";
import { findAimLine, findGapMm, isWithinFeet } from "@/rules/world3d/combat/aim-line";
import { COVER_NAMES, describeAim, type AimAsk } from "@/rules/world3d/combat/aim-notes";
import { formatFeet } from "@/rules/world3d/units";
import type { CrewActor } from "../actors/actor-crew";
import type { WorldContext, WorldExtension } from "../session/world-extension";
import type { TargetCard } from "../session/world-hud-store";
import { findFighterRuleset, findRollerKey, isAlert, isOpponent, toSide } from "./target-cycle";

const CLOSE_FEET = 5;
const LEVEL_GAP_MM = 300;
const REACH_TEXTS = { melee: "дістає зблизька", ranged: "у межах дальності", long: "далі за звичайну дальність", beyond: null, unknown: "дальність невідома" };

export const openTargetGuide = (context: WorldContext): WorldExtension => new TargetGuide(context);

/// Картка цілі до підтвердження. Лише підказує: нічого не витрачає й не забороняє.
class TargetGuide implements WorldExtension {
  private readonly offs: (() => void)[];

  constructor(private readonly context: WorldContext) {
    this.offs = [
      useMapTargetingStore.subscribe((state, before) => {
        if (state.targeting && !before.targeting) context.host.focus({ preventScroll: true });
        if (!state.targeting && before.targeting) this.leave();
        this.refresh();
      }),
      context.hud.subscribe((state, before) => state.focusKey !== before.focusKey && this.refresh()),
    ];
  }

  showPeople = () => this.refresh();
  showWorld = () => this.refresh();

  dispose() {
    this.offs.forEach((off) => off());
  }

  private leave() {
    this.context.crew.mark({ hoveredKey: null });
    this.context.hud.setState({ focusKey: null });
  }

  private refresh() {
    const { targeting } = useMapTargetingStore.getState();
    const targetCard = targeting && "roll" in targeting ? this.describe(targeting) : null;
    if (targetCard || this.context.hud.getState().targetCard) this.context.hud.setState({ targetCard });
  }

  private describe({ roll, picks, isHeal }: RollTargeting): TargetCard | null {
    const { crew, hud, findOwnKey } = this.context;
    const last = picks.at(-1);
    const picked = last && crew.list().find(({ person: { target } }) => target && ("persId" in last ? "persId" in target && target.persId === last.persId : "creatureId" in target && target.creatureId === last.creatureId));
    const target = crew.find(hud.getState().focusKey) ?? picked;
    const attacker = crew.find(findRollerKey(roll, findOwnKey()));
    if (!target) return null;
    const conditions = target.person.conditions.flatMap((condition) => (condition in TOKEN_CONDITION_LABELS ? TOKEN_CONDITION_LABELS[condition as keyof typeof TOKEN_CONDITION_LABELS] : []));
    if (!attacker || attacker === target) return { name: target.person.name, facts: conditions, advantages: [], disadvantages: [], warnings: attacker ? [] : ["того, хто кидає, на полі немає — відстань невідома"] };
    return { name: target.person.name, ...this.measure(roll, attacker, target, isHeal, conditions) };
  }

  private measure(roll: DiceRollContext, attacker: CrewActor, target: CrewActor, isHeal: boolean, conditions: string[]): Omit<TargetCard, "name"> {
    const others = this.context.crew.list().filter((actor) => actor !== attacker && actor !== target && !actor.person.isDown);
    const line = findAimLine(this.context.stage.space, { ...toSide(attacker), isProne: attacker.person.conditions.includes("prone") }, toSide(target), others.map(toSide));
    const { kind, isDexteritySave } = findAimKind(roll);
    const foes = this.context.crew.list().filter((actor) => isOpponent(actor, attacker) && isAlert(actor));
    const notes = describeAim({
      ruleset: findFighterRuleset(attacker.person, this.context.hud.getState().actors, this.context.readView().creatures) ?? roll.spell?.ruleset ?? "RULES_2014", kind, isDexteritySave, range: roll.range ?? null, line,
      attacker: attacker.person.conditions, target: target.person.conditions,
      isFoeAdjacent: foes.some((foe) => isWithinFeet(findGapMm(toSide(attacker), toSide(foe)), CLOSE_FEET)),
    });
    const bonus = notes.coverBonus ? ` (+${notes.coverBonus} до ${kind === "save" ? "ряткидка Спритності" : "КБ"})` : "";
    const cover = COVER_NAMES[line.cover] && !isHeal && line.cover !== "total" ? `${COVER_NAMES[line.cover]}${bonus}` : null;
    const facts = [
      formatFeet(line.gapMm),
      Math.abs(line.riseMm) >= LEVEL_GAP_MM ? `${formatFeet(Math.abs(line.riseMm))} ${line.riseMm > 0 ? "вище" : "нижче"}` : null,
      REACH_TEXTS[notes.reach],
      ...conditions,
    ].filter((fact) => fact !== null);
    return { facts, cover, advantages: notes.advantages, disadvantages: notes.disadvantages, warnings: [...(notes.reach === "beyond" ? ["задалеко — не дістає"] : []), ...notes.warnings] };
  }
}

function findAimKind(roll: DiceRollContext): Pick<AimAsk, "kind" | "isDexteritySave"> {
  const action = findPressedAction(roll);
  if (action && !action.targetSave && findActionRollKind(roll, action) === "attack") return { kind: "attack", isDexteritySave: false };
  const save = findPressedTargetSave(roll);
  return { kind: save ? "save" : "other", isDexteritySave: save?.abilityName === "Спритності" };
}
