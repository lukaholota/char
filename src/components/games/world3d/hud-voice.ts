import { buildRollVerdict } from "@/lib/components/game/roll-verdict";
import type { Slowdown } from "@/rules/world3d/path-plan";
import { formatFeet } from "@/rules/world3d/units";
import { isLootThing } from "@/rules/world3d/loot";
import type { WorldThing } from "@/rules/world3d/things";
import type { GameRollEventView } from "@/server/db/game-roll-events";
import type { PlanCard, WorldHudState } from "./session/world-hud-store";

type NameOf = (key: string) => string | null;
export const STATE_NAMES: Record<WorldThing["state"], string> = { open: "відчинено", closed: "зачинено", barred: "замкнено", on: "горить", off: "погашено" };
const SLOWDOWN_NAMES: Record<Slowdown["reason"], string> = { swim: "плавання", climb: "лазіння", terrain: "важка місцевість" };
const TIMES: Record<number, string> = { 2: "удвічі", 3: "утричі", 4: "учетверо" };
const MOVE_TOLERANCE_MM = 100;
const NAMED_MOVERS = 3;

/// Вибір, шлях і наслідок дії — словами для читача екрана; чий хід, каже смуга бою. Кого глядач не має у своєму view, того не називаємо й на нього не натякаємо.
export function describeHudChange(before: WorldHudState, now: WorldHudState, nameOf: NameOf): string[] {
  const moves = describeMoves(before, now, nameOf);
  return [
    before.phase !== now.phase && now.phase === "ready" ? "Сцена готова" : null,
    ...moves,
    describeChoice(before, now, nameOf),
    now.plan && now.plan !== before.plan ? describePlan(now.plan) : null,
    before.plan && !now.plan && !now.problem && !moves.length ? "Шлях прибрано" : null,
    now.trouble !== before.trouble ? now.trouble ?? "Звʼязок відновлено" : null,
  ].filter((line): line is string => Boolean(line));
}

/// Влучання й шкода інших: наслідок власного кидка вже озвучує лоток кубиків.
export function describeOutcomes(events: GameRollEventView[], afterSeq: number, myUserId: number, nameOf: NameOf): string[] {
  return events
    .filter(({ seq, authorUserId, isCancelled }) => seq > afterSeq && authorUserId !== myUserId && !isCancelled)
    .flatMap((event) => {
      const verdict = buildRollVerdict(event);
      return verdict ? [[findAttackerName(event, nameOf), verdict.text].filter(Boolean).join(": ")] : [];
    });
}

/// persName кидка зі статблока — це герой гравця, а не істота. Без fromCreatureId її не видно, тож мовчимо, хто бив.
function findAttackerName({ source, fromCreatureId, persName, authorName }: GameRollEventView, nameOf: NameOf): string | null {
  if (fromCreatureId !== undefined) return nameOf(`creature:${fromCreatureId}`);
  return source === "CHARACTER" ? persName ?? authorName : null;
}

export const describeSlowdown = ({ reason, factor }: Slowdown) => `${SLOWDOWN_NAMES[reason]} — ${TIMES[factor] ?? `у ${factor} разів`} дорожче`;

export function describePlan({ costMm, leftMm, riseMm, slowdowns, isBeyond, canStop, isPinned, risks = [] }: PlanCard): string {
  return [
    `Шлях ${formatFeet(costMm)}`,
    Math.abs(riseMm) >= 300 ? `${riseMm > 0 ? "підйом" : "спуск"} ${formatFeet(Math.abs(riseMm))}` : null,
    ...slowdowns.map(describeSlowdown),
    isBeyond ? "далі, ніж дозволяє хід" : leftMm === null ? null : `лишиться ${formatFeet(leftMm - costMm)}`,
    isPinned ? "точку закріплено" : null,
    ...risks,
    canStop ? null : "тут не стати",
  ].filter(Boolean).join(", ");
}

function describeMoves(before: WorldHudState, now: WorldHudState, nameOf: NameOf): string[] {
  if (before.actors === now.actors || !before.actors.length) return [];
  const old = new Map(before.actors.map((actor) => [actor.key, actor]));
  const listNames = (keys: string[]) => keys.map(nameOf).filter((name): name is string => name !== null);
  const moved = listNames(now.actors.filter(({ key, at }) => old.get(key)?.at.some((value, axis) => Math.abs(value - at[axis]) > MOVE_TOLERANCE_MM)).map(({ key }) => key));
  const came = listNames(now.actors.filter(({ key }) => !old.has(key)).map(({ key }) => key));
  const kept = new Set(now.actors.map(({ key }) => key));
  const gone = listNames(before.actors.filter(({ key }) => !kept.has(key)).map(({ key }) => key));
  return [joinNames("Перемістилися", moved), joinNames("Зʼявилися", came), joinNames("Зникли з поля", gone)].filter((line): line is string => line !== null);
}

const joinNames = (title: string, names: string[]) =>
  names.length ? `${title}: ${names.slice(0, NAMED_MOVERS).join(", ")}${names.length > NAMED_MOVERS ? ` та ще ${names.length - NAMED_MOVERS}` : ""}` : null;

function describeChoice(before: WorldHudState, now: WorldHudState, nameOf: NameOf) {
  if (now.candidates) {
    const current = now.candidates.find(({ id }) => id === now.candidateId);
    if (now.candidates !== before.candidates) return `Тут є: ${now.candidates.map(({ label }) => label).join(", ")}${current ? `. Зараз: ${current.label}` : ""}`;
    return current && now.candidateId !== before.candidateId ? current.label : null;
  }
  if (now.thing && (now.thing.thing.key !== before.thing?.thing.key || now.thing.thing.state !== before.thing.thing.state)) return isLootThing(now.thing.thing) ? now.thing.thing.name : `${now.thing.thing.name}: ${STATE_NAMES[now.thing.thing.state]}`;
  if (now.selectedKey === before.selectedKey) return null;
  const name = now.selectedKey && nameOf(now.selectedKey);
  return name ? `Вибрано: ${name}` : now.selectedKey ? null : "Вибір знято";
}
