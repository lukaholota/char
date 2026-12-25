import { describe, expect, it, vi } from "vitest";
import { findActorBody } from "@/rules/world3d/actor-body";
import { finishSteps, finishStepsWithRests } from "@/rules/world3d/movement/steps";
import { findWalkGraph } from "@/rules/world3d/movement/walk-graph";
import { warmWalkGraphs } from "@/rules/world3d/movement/warm-up";
import { findWorldRoute, stepWorldRoute, type PathRequest, type WorldMoveMode } from "@/rules/world3d/path";
import { buildWorldSpace, type WorldSpace } from "@/rules/world3d/space";
import { buildMillWorld } from "@/rules/world3d/templates/mill";
import type { Vec3Mm } from "@/rules/world3d/units";

const HERO = findActorBody("MEDIUM");
const MILL = buildMillWorld().nodes;
const FROM: Vec3Mm = [-6000, 0, -4000];
const GOALS: Record<WorldMoveMode, Vec3Mm> = { walk: [-5900, 4572, -500], climb: [-5900, 4572, -500], jump: [-7600, 0, 5000], fly: [15_000, 4000, -15_000], swim: [-7600, 0, 5000] };
const VIA: Vec3Mm[] = [[-7600, 0, 5000]];
const ask = (mode: WorldMoveMode): PathRequest => ({ from: FROM, goal: GOALS[mode], body: HERO, mode, maxCostMm: 150_000 });

/// Лічильник, а не vi.fn: той памʼятає кожен виклик, а їх тут сотні тисяч.
function countChecks(space: WorldSpace) {
  const checks = { count: 0, radii: new Set<number>() };
  const isBodyClear: WorldSpace["isBodyClear"] = (at, body) => {
    checks.count += 1;
    checks.radii.add(body.radius);
    return space.isBodyClear(at, body);
  };
  return { space: { ...space, isBodyClear }, checks };
}

/// slices — скільки примірок між перепочинками; перший шматок окремо, бо в ньому будується сам граф.
function searchCold(mode: WorldMoveMode) {
  const { space, checks } = countChecks(buildWorldSpace(MILL));
  const route = stepWorldRoute(space, ask(mode), VIA);
  const slices: number[] = [];
  let step = route.next();
  const opening = checks.count;
  while (!step.done) {
    checks.count = 0;
    step = route.next();
    slices.push(checks.count);
  }
  return { found: step.value, slices, checks: slices.reduce((sum, slice) => sum + slice, opening) };
}

/// Пошук у ще не обмацаному світі — найдорожче в цьому файлі, а звіряються з ним майже всі: по одному на спосіб руху.
const COLD = { walk: searchCold("walk"), climb: searchCold("climb"), jump: searchCold("jump"), swim: searchCold("swim"), fly: searchCold("fly") };

describe("прогрів місць", () => {
  it("перший пошук після прогріву приміряє тіло в рази рідше, а шлях той самий", () => {
    const { space, checks } = countChecks(buildWorldSpace(MILL));
    finishSteps(warmWalkGraphs(space, [{ at: FROM, body: HERO }]));
    /// Спершу пішки: стін, які обмацує скелелаз, такий пошук за нього не прогріє.
    for (const mode of ["walk", "climb"] as const) {
      checks.count = 0;
      const found = findWorldRoute(space, ask(mode), VIA);
      expect(found.ok, mode).toBe(true);
      expect(found, mode).toEqual(COLD[mode].found);
      expect(checks.count * 2, mode).toBeLessThan(COLD[mode].checks);
    }
  });

  it("хто завис у повітрі, прогріву не ламає", () => {
    const { space, checks } = countChecks(buildWorldSpace(MILL));
    finishSteps(warmWalkGraphs(space, [{ at: [0, 30_000, 0], body: HERO }]));
    /// Лише виходи з драбин: вони рахуються разом із графом.
    expect(checks.count).toBeLessThan(100);
  });

  it("обмацуючи стіни, теж перепочиває", () => {
    const { space, checks } = countChecks(buildWorldSpace(MILL));
    const slices: number[] = [];
    for (const _ of warmWalkGraphs(space, [{ at: FROM, body: HERO }])) {
      slices.push(checks.count);
      checks.count = 0;
    }
    expect(slices.length).toBeGreaterThan(10);
    expect(Math.max(...slices)).toBeLessThan(1000);
  });

  it("гріє кожен розмір тіла", () => {
    const { space, checks } = countChecks(buildWorldSpace([{ id: "floor", kind: "slab", at: [0, 0, 0], yaw: 0, size: [8000, 300, 8000], material: "planks", holes: [] }]));
    const tiny = findActorBody("TINY");
    finishSteps(warmWalkGraphs(space, [{ at: [0, 0, 0], body: HERO }, { at: [0, 0, 0], body: tiny }, { at: [2000, 0, 2000], body: HERO }]));
    expect(checks.radii).toEqual(new Set([HERO.radius, tiny.radius]));
  });

  it("спинений прогрів більше не працює", async () => {
    const { space, checks } = countChecks(buildWorldSpace(MILL));
    const steps = warmWalkGraphs(space, [{ at: FROM, body: HERO }]);
    steps.next();
    steps.return();
    checks.count = 0;
    await finishStepsWithRests(steps, async () => undefined, 0);
    expect(checks.count).toBe(0);
  });
});

describe("маршрут кроками", () => {
  it("маршрути різних учасників і прогрів, переплетені в одному світі, не псують одне одного", async () => {
    const modes = ["walk", "climb", "jump", "fly"] as const;
    const space = buildWorldSpace(MILL);
    const rest = vi.fn(() => new Promise((resolve) => setImmediate(resolve)));
    const steps = warmWalkGraphs(space, [{ at: FROM, body: HERO }]);
    const warming = finishStepsWithRests(steps, rest, 0);
    const together = await Promise.all(modes.map((mode) => finishStepsWithRests(stepWorldRoute(space, ask(mode), VIA), rest, 0)));
    steps.return();
    await warming;
    expect(together).toEqual(modes.map((mode) => COLD[mode].found));
    expect(together.every(({ ok }) => ok)).toBe(true);
    expect(rest.mock.calls.length).toBeGreaterThan(modes.length);
  });

  it.each(["walk", "climb", "jump", "swim", "fly"] as const)("%s: між перепочинками — жменя примірок тіла", (mode) => {
    const { slices } = COLD[mode];
    expect(slices.length).toBeGreaterThan(10);
    expect(Math.max(...slices)).toBeLessThan(1000);
  });

  it("покинутий посередині пошук звільняє своє місце для наступного", () => {
    const space = buildWorldSpace(MILL);
    const { busySlots } = findWalkGraph(space, HERO);
    const left = stepWorldRoute(space, ask("walk"), VIA);
    for (let step = 0; step < 5; step += 1) left.next();
    expect([...busySlots]).toEqual([0]);
    const beside = findWorldRoute(space, ask("walk"), VIA);
    left.return({ ok: false, reason: "invalid" });
    expect(busySlots.size).toBe(0);
    expect(findWorldRoute(space, ask("walk"), VIA)).toEqual(beside);
    expect(beside).toEqual(COLD.walk.found);
  });
});
