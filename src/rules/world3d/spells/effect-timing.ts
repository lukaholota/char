import type { CloudStep, EffectPresentation, EffectStep, FlightStep } from "./effect-steps";

export type EffectSchedule = { flightAt: number; impacts: readonly number[]; impact: number; end: number };

const findFlight = (steps: readonly EffectStep[]) => steps.find((step): step is FlightStep => step.kind === "flight" && step.course !== "back");

/// Усі моменти показу в мс: по одному дотику на кожну відстань.
export function scheduleEffect({ windupMs, steps }: EffectPresentation, distances: readonly number[]): EffectSchedule {
  const flight = findFlight(steps);
  const impacts = (distances.length ? distances : [0]).map((meters, index) => windupMs + (flight ? flight.at + index * flight.gapMs + findFlightMs(flight, meters) : 0));
  const farthest = Math.max(0, ...distances);
  const schedule = { flightAt: windupMs, impacts, impact: Math.min(...impacts) };
  const last = Math.max(...impacts);
  return { ...schedule, end: Math.max(last, ...steps.map((step) => (step.kind === "flight" ? last + findReturnMs(step, farthest) + step.tailMs : findStart(step.from, windupMs, last) + step.at + step.lasts))) };
}

const MOST_SHOTS = 12;
/// Дротики в одну ціль кидають разом, тож їхню кількість знають лише кубики.
export function repeatShots<Target>({ steps }: EffectPresentation, dice: number | undefined, targets: readonly Target[]): readonly Target[] {
  const count = findFlight(steps)?.isPerDie ? Math.min(MOST_SHOTS, Math.max(1, dice ?? 1)) : 1;
  return count === 1 ? targets : targets.flatMap((target) => Array.from({ length: count }, () => target));
}

/// Разом із замахом наслідок видно за секунду після кубиків навіть через усе поле.
export const LONGEST_FLIGHT_MS = 450;
export const findFlightMs = ({ metersPerSecond, minMs, maxMs }: FlightStep, meters: number) => Math.min(maxMs, LONGEST_FLIGHT_MS, Math.max(minMs, (meters / metersPerSecond) * 1000));

/// Шлях назад не затримує чисел, тож може тривати довше за LONGEST_FLIGHT_MS.
export const findCrossingMs = ({ metersPerSecond, minMs, maxMs }: FlightStep, meters: number) => Math.min(maxMs, Math.max(minMs, (meters / metersPerSecond) * 1000));
const findReturnMs = (step: FlightStep, meters: number) => (step.course === "back" ? step.at + (step.crossings ?? 1) * (findCrossingMs(step, meters) + step.gapMs) : 0);

export const findStart = (from: EffectStep["from"], windupMs: number, impact: number) => (from === "start" ? 0 : from === "flight" ? windupMs : impact);

/// Промінь згори падає ще до дотику, щоб число зʼявилося разом із ним.
export const SHAFT_FALLS_MS = 90;

/// Хвиля від рук: рвучка спочатку, спокійніша наприкінці. Туман, скалки, паморозь і лід одного закляття беруть цей самий відлік.
export const FRONT_EASE = 1.55;
/// Коли хвиля дійде до цієї частки шляху.
export const findFrontTime = (share: number) => 1 - (1 - Math.min(1, Math.max(0, share))) ** (1 / FRONT_EASE);

/// Скільки мс після дотику хвиля йде до цієї частки поля; показ без хвилі дістає все поле водночас.
export function findFrontMs(steps: readonly EffectStep[], share: number): number {
  const front = steps.find((step): step is CloudStep => step.kind === "cloud" && step.from === "impact" && step.place === "center" && step.meters === null);
  return front ? front.at + front.opensMs * findFrontTime(share) : 0;
}
