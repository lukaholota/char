import type { Hazard } from "@/rules/world3d/nodes";
import type { WorldMoveMode } from "@/rules/world3d/path";
import type { WorldTurnView } from "@/rules/world3d/protocol";
import { listLeftReactors } from "@/rules/world3d/combat/reactors";
import type { ActorCrew } from "../actors/actor-crew";
import { isSceneFighting } from "../session/scene-fight";
import type { PlannedMove } from "../session/world-planner";
import { isAlert, isOpponent, toSide } from "./target-cycle";

const MODE_NOTES: Record<WorldMoveMode, string | null> = {
  walk: null,
  jump: "Стрибок",
  climb: "Лазіння: майстер може попросити перевірку Атлетики",
  swim: "Плавання",
  fly: "Політ",
};

const HAZARD_NOTES: Record<Hazard, string> = {
  lava: "Крізь лаву, це небезпечно: шкоду визначає майстер",
  acid: "Крізь кислоту, це небезпечно: шкоду визначає майстер",
};

export const listHazardRisks = ({ steps }: PlannedMove["plan"]) => [...new Set(steps.slice(1).flatMap(({ hazard }) => (hazard ? [HAZARD_NOTES[hazard]] : [])))];

/// Чим загрожує показаний шлях. «Відступ» і реакції сайт не рахує, тож це попередження, а не заборона.
export function listPlanRisks({ key, plan, mode }: Pick<PlannedMove, "key" | "plan" | "mode">, crew: Pick<ActorCrew, "find" | "list">, turn: WorldTurnView | null): string[] {
  const note = MODE_NOTES[mode];
  const crawls = (mode === "walk" || mode === "climb") && crew.find(key)?.person.conditions.includes("prone");
  return [...listHazardRisks(plan), ...(note ? [note] : []), ...(crawls ? ["Лежить: повзе, кожен фут коштує вдвічі"] : []), ...listTurnRisks({ key, plan }, crew, turn)];
}

function listTurnRisks({ key, plan }: Pick<PlannedMove, "key" | "plan">, crew: Pick<ActorCrew, "find" | "list">, turn: WorldTurnView | null): string[] {
  const mover = crew.find(key);
  if (!mover) return [];
  if (!turn) return isSceneFighting() ? [describeOtherTurn(undefined)] : [];
  if (turn.key !== key) return [describeOtherTurn(crew.find(turn.key)?.person.name)];
  const steps = plan.stop ? plan.steps.slice(0, plan.steps.indexOf(plan.stop) + 1) : plan.steps;
  const foes = crew.list().filter((actor) => isOpponent(actor, mover) && isAlert(actor));
  const reactors = listLeftReactors(steps.map(({ at }) => at), mover.view.size, foes.map((foe) => ({ key: foe.key, ...toSide(foe) })));
  const names = reactors.map((reactor) => crew.find(reactor.key)?.person.name).filter(Boolean);
  return names.length ? [`Спровокує атаку, якщо без «Відступу»: ${names.join(", ")}`] : [];
}

/// Майстер може рухати й поза чергою, тож це підказка; гравцеві відмовить сервер.
const describeOtherTurn = (name: string | undefined) => (name ? `Зараз ходить: ${name}` : "Зараз не ваш хід");
