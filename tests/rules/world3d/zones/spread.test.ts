import { describe, expect, it, vi } from "vitest";
import { findActorBody } from "@/rules/world3d/actor-body";
import { buildOpeningKey, EMPTY_RUNTIME, type WorldNode, type WorldRuntime } from "@/rules/world3d/nodes";
import type { Ruleset } from "@/rules/types";
import { buildWorldSpace } from "@/rules/world3d/space";
import { isReachedAround, isSpreading } from "@/rules/world3d/spread";
import { buildSaltWorld } from "@/rules/world3d/templates/salt";
import { placeLocal, toMm, type Vec3Mm } from "@/rules/world3d/units";
import { isBodyInVolume, isPointInVolume, listBodyPoints, type SpellVolume } from "@/rules/world3d/volumes";
import { FIREBALL_AT, YARD_NODES } from "../../../fixtures/world3d/fireball-yard";
import { expectStandable } from "../../../fixtures/world3d/standing";

const slab = (id: string, at: Vec3Mm, size: Vec3Mm): WorldNode => ({ id, kind: "slab", at, yaw: 0, size, material: "planks", holes: [] });
const floor = slab("floor", [0, 0, 0], [60_000, 300, 60_000]);
/// Стіна 4 м завширшки й 9 м заввишки на z = 3 м.
const corner = buildWorldSpace([floor, slab("wall", [0, 9000, 3000], [4000, 9000, 300])]);
const wide = buildWorldSpace([floor, slab("wall", [0, 9000, 3000], [40_000, 9000, 300])]);
const ORIGIN: Vec3Mm = [0, 1000, 0];
const cloud: SpellVolume = { shape: "sphere", origin: ORIGIN, sizeFeet: 20 };
const target = { at: [0, 0, 4000] as Vec3Mm, body: findActorBody("MEDIUM") };

const measureWay = (...way: number[][]) => way.slice(1).reduce((sum, at, index) => sum + Math.hypot(...at.map((value, axis) => value - way[index][axis])), 0);
const listSteps = (from: number, to: number, step: number) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, index) => from + index * step);
/// Відповідь мусить змінитися один раз і не далі, ніж за 100 мм від довжини, порахованої рукою.
function expectTurnAt(rest: readonly number[], answers: readonly boolean[]) {
  const wrong = rest.filter((left, index) => (left > 100 && !answers[index]) || (left < -100 && answers[index]));
  expect({ wrong, turns: answers.filter((answer, index) => index > 0 && answer !== answers[index - 1]).length }).toEqual({ wrong: [], turns: 1 });
}

describe("довжина дороги довкола кута", () => {
  const yard = buildWorldSpace(YARD_NODES);
  it.each([["SMALL", 6200], ["MEDIUM", 6200], ["LARGE", 6700], ["HUGE", 7400]] as const)("%s за рогом стіни: «так» до межі, «ні» після неї", (size, last) => {
    const body = findActorBody(size);
    const places = listSteps(3200 + body.radius, last, 50);
    const rest = places.map((z) => toMm(20) - measureWay([0, 0], [1501, 2849], [1501, 3151], [0, z - body.radius]));
    expectTurnAt(rest, places.map((z) => isBodyInVolume({ ...cloud, origin: FIREBALL_AT }, { at: [0, 0, z], body }, yard, true)));
  });

  const spares = listSteps(-500, 500, 50);
  const expectWay = (space: typeof yard, target: Vec3Mm, way: number) => expectTurnAt(spares, spares.map((spare) => isReachedAround(space, ORIGIN, [target], way + spare)));

  it.each([[1200, 5500], [2000, 5600], [2600, 6000], [3300, 5400]])("два повороти поміж двох стін до (%i, %i)", (x, z) => {
    const maze = buildWorldSpace([floor, slab("near", [-9250, 9000, 3000], [21_500, 9000, 300]), slab("far", [10_600, 9000, 5000], [20_000, 9000, 300])]);
    expectWay(maze, [x, 1000, z], measureWay([0, 0], [1501, 2849], [1501, 3151], [599, 4849], [599, 5151], [x, z]));
  });

  const attic = buildWorldSpace([floor, { ...slab("attic", [2000, 3000, 0], [60_000, 300, 60_000]), holes: [{ x: 0, z: 0, w: 2000, d: 2000 }] } as WorldNode]);
  it.each([[3600, 3150], [4500, 3900], [5000, 3300]])("отвір 2×2 м у стелі навскоси: лише верхнє ребро, до (%i, %i)", (x, y) => {
    expectWay(attic, [x, y, 0], measureWay([0, 1000], [2999, 3001], [x, y]));
  });
  it.each([[500, 3150], [-500, 3900], [-1500, 3300]])("отвір 2×2 м у стелі назад над головою: обидва ребра, до (%i, %i)", (x, y) => {
    expectWay(attic, [x, y, 0], measureWay([0, 1000], [1001, 2699], [1001, 3001], [x, y]));
  });
});

describe("зона, що огинає кути", () => {
  it("дістає за вузьку стіну, а звичайна — ні", () => {
    expect([isBodyInVolume(cloud, target, corner), isBodyInVolume(cloud, target, corner, true)]).toEqual([false, true]);
  });

  it("міряє дорогу, а не пряму: довкола довгої стіни не дістає", () => {
    expect(isBodyInVolume(cloud, target, wide, true)).toBe(false);
    const around = 2 * Math.hypot(2000, 3000);
    expect(isReachedAround(corner, [0, 1000, 0], [[0, 1000, 6000]], around + 400)).toBe(true);
    expect(isReachedAround(corner, [0, 1000, 0], [[0, 1000, 6000]], around - 100)).toBe(false);
    expect(isReachedAround(corner, [0, 1000, 0], [[0, 1000, 6000]], 5000)).toBe(false);
  });

  it("порожнеча за краєм світу — не дорога: стіну до самого краю не обійти", () => {
    const build = (width: number) => buildWorldSpace([slab("floor", [0, 0, 0], [16_000, 300, 16_000]), slab("wall", [0, 12_000, 0], [width, 12_000, 300])]);
    const isReached = (width: number) => isBodyInVolume({ ...cloud, origin: [7000, 1000, -1500] }, { ...target, at: [7000, 0, 1500] }, build(width), true);
    expect([isReached(16_000), isReached(13_000)]).toEqual([false, true]);
  });

  it("безодня всередині світу — дорога: на мосту хмара огинає опору на всю його ширину", () => {
    const [west, east] = [slab("west", [-20_000, 0, 0], [20_000, 300, 20_000]), slab("east", [20_000, 0, 0], [20_000, 300, 20_000])];
    const bridge = buildWorldSpace([west, east, slab("bridge", [0, 0, 0], [20_000, 300, 3000]), slab("pier", [2500, 9000, 0], [300, 9000, 3000])]);
    const targets = [3200, 3600, 4000].flatMap((x) => [-1000, 0, 1000].map((z) => ({ ...target, at: [x, 0, z] as Vec3Mm })));
    const countReached = (isAround: boolean) => targets.filter((each) => isBodyInVolume(cloud, each, bridge, isAround)).length;
    expect([countReached(false), countReached(true)]).toEqual([0, 9]);
  });

  describe("щілина, вужча за крок пошуку", () => {
    const putLoophole = (yaw: number, width: number, kind: "arch" | "window"): WorldNode => ({ id: "loophole", kind: "wall", at: [0, 0, 0], yaw, size: [30_000, 9000, 300], material: "fieldstone", openings: [{ id: "slit", kind, at: 0, width, height: 1200, sill: 1200 }] });
    const listReached = (yaw: number, width: number, { kind = "arch", isAround = true, runtime = EMPTY_RUNTIME }: { kind?: "arch" | "window"; isAround?: boolean; runtime?: WorldRuntime } = {}) => {
      const put = (at: Vec3Mm) => placeLocal([0, 0, 0], yaw, at).map(Math.round) as Vec3Mm;
      const space = buildWorldSpace([floor, putLoophole(yaw, width, kind)], runtime);
      return listSteps(1500, 2500, 100).map((x) => isBodyInVolume({ ...cloud, origin: put([0, 1500, -1000]) }, { ...target, at: put([x, 0, 1000]) }, space, isAround));
    };
    const shifts = listSteps(1500, 2500, 100);

    it.each([0, 17, 30, 45, 73])("бійниця у стіні під кутом %i° пускає хмару, хоч як зсунь ціль", (yaw) => {
      for (const width of [300, 350, 400, 450, 500]) expect([width, listReached(yaw, width)]).toEqual([width, shifts.map(() => true)]);
    });

    it("вогнекуля 2014 року проходить крізь бійницю 0,3 м, а крізь зачинене віконце — ні; 2024 року спиняється на стіні", () => {
      const window: WorldRuntime = { ...EMPTY_RUNTIME, openings: { [buildOpeningKey("loophole", "slit")]: "open" } };
      const cast = (ruleset: Ruleset, kind: "arch" | "window", runtime = EMPTY_RUNTIME) => new Set(listReached(0, 300, { kind, runtime, isAround: isSpreading(ruleset, "fireball") }));
      expect([cast("RULES_2014", "arch"), cast("RULES_2014", "window", window), cast("RULES_2014", "window")]).toEqual([new Set([true]), new Set([true]), new Set([false])]);
      expect([cast("RULES_2024", "arch"), cast("RULES_2024", "window", window), cast("RULES_2024", "window")]).toEqual(Array(3).fill(new Set([false])));
    });

    it("зачинене віконце не додає місць до пошуку", () => {
      const listSlits = (runtime: WorldRuntime) => buildWorldSpace([floor, putLoophole(0, 300, "window")], runtime).slits.length;
      expect([listSlits(EMPTY_RUNTIME), listSlits({ ...EMPTY_RUNTIME, openings: { [buildOpeningKey("loophole", "slit")]: "open" } })]).toEqual([0, 3]);
    });

    it("вузький люк у стелі теж: дорога крізь нього міряється так само", () => {
      const attic = buildWorldSpace([floor, { ...slab("attic", [0, 3000, 0], [60_000, 300, 60_000]), holes: [{ x: 0, z: 0, w: 350, d: 1200 }] } as WorldNode]);
      for (const x of shifts) {
        const way = measureWay([-1000, 1000], [-174, 2699], [174, 3001], [x, 3200]);
        expect([x, isReachedAround(attic, [-1000, 1000, 0], [[x, 3200, 0]], way + 150), isReachedAround(attic, [-1000, 1000, 0], [[x, 3200, 0]], way - 150)]).toEqual([x, true, false]);
      }
    });
  });

  it("на глуху кімнату витрачає обмежену роботу", () => {
    const [isRayClear, findLowestFloor] = [vi.fn(() => false), () => 0];
    expect(isReachedAround({ isRayClear, findLowestFloor, slits: [] }, ORIGIN, [[0, 1000, 4000]], toMm(60))).toBe(false);
    expect(isRayClear.mock.calls.length).toBeLessThan(20);
    const [x0, z0] = [0, 4000];
    const isBoxed = vi.fn((_: Vec3Mm, [x, y, z]: Vec3Mm) => Math.abs(x - x0) < 40_000 && Math.abs(z - z0) < 3500 && y > 0);
    expect(isReachedAround({ isRayClear: isBoxed, findLowestFloor, slits: [] }, ORIGIN, [[x0, 1000, z0]], toMm(200))).toBe(false);
    expect(isBoxed.mock.calls.length).toBeLessThan(25_000);
  });

  it("хто огинає — каже опис редакції", () => {
    expect(["cloudkill", "insect-plague", "incendiary-cloud", "fog-cloud"].map((spell) => [isSpreading("RULES_2014", spell), isSpreading("RULES_2024", spell)])).toEqual(Array(4).fill([true, false]));
    expect([isSpreading("RULES_2014", "sickening-radiance"), isSpreading("RULES_2024", "sickening-radiance"), isSpreading("RULES_2014", "moonbeam")]).toEqual([true, true, false]);
  });

  it("дорога звивистою печерою не розростається дрібними зламами, а коротку натягуємо до кінця", () => {
    const salt = buildWorldSpace(buildSaltWorld().nodes);
    const findPoints = (origin: Vec3Mm, size: "SMALL" | "MEDIUM", at: Vec3Mm) => listBodyPoints({ at, body: findActorBody(size) }, origin).filter((point) => isPointInVolume({ ...cloud, origin }, point));
    const [deep, near]: Vec3Mm[] = [[-4654, 2640, -14_841], [-16_855, 2881, -24_493]];
    const [deepTarget, nearTarget]: Vec3Mm[] = [[-6512, 2584, -21_011], [-11_367, 2668, -23_005]];
    expectStandable(salt, [deepTarget]);
    expectStandable(salt, [nearTarget], "SMALL");
    const isRayClear = vi.fn(salt.isRayClear);
    isReachedAround({ ...salt, isRayClear }, deep, findPoints(deep, "MEDIUM", deepTarget), toMm(20));
    expect(isRayClear.mock.calls.length).toBeLessThan(30_000);
    expect(isReachedAround(salt, near, findPoints(near, "SMALL", nearTarget), toMm(20))).toBe(true);
  });
});
