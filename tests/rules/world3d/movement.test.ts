import { describe, expect, it } from "vitest";
import { findActorBody } from "@/rules/world3d/actor-body";
import { findMoveAbility } from "@/rules/world3d/movement/ability";
import { findJumpReach, RUN_UP_MM } from "@/rules/world3d/movement/jump";
import { listSamples } from "@/rules/world3d/movement/line";
import { checkPlace, checkTeleport, findFall, findFreePlace, findGroupPlaces, findPushEnd, settlePlace } from "@/rules/world3d/movement/place";
import { finishSteps } from "@/rules/world3d/movement/steps";
import { StepQueue } from "@/rules/world3d/movement/step-queue";
import { findPaintCode, type WallNode, type WorldNode } from "@/rules/world3d/nodes";
import { findWorldPath, findWorldRoute, stepWorldRoute, WORLD_MOVE_MODES, type Occupant, type PathRequest, type PathResult } from "@/rules/world3d/path";
import { buildWorldSpace } from "@/rules/world3d/space";
import { buildMillWorld } from "@/rules/world3d/templates/mill";
import { formatFeet, findDistanceMm, toFeet, toMm, type Vec3Mm } from "@/rules/world3d/units";

const HERO = findActorBody("MEDIUM");
const slab = (id: string, at: Vec3Mm, size: Vec3Mm, holes: { x: number; z: number; w: number; d: number }[] = []): WorldNode => ({ id, kind: "slab", at, yaw: 0, size, material: "planks", holes });
const wall = (id: string, at: Vec3Mm, size: Vec3Mm, openings: WallNode["openings"] = []): WorldNode => ({ id, kind: "wall", at, yaw: 0, size, material: "fieldstone", openings });
const FLOOR = slab("floor", [0, 0, 0], [24_000, 300, 24_000]);
const LEDGE = slab("ledge", [0, 3000, 4000], [6000, 3000, 6000]);
const go = (nodes: WorldNode[], request: Partial<PathRequest> & Pick<PathRequest, "from" | "goal">) => findWorldPath(buildWorldSpace(nodes), { body: HERO, mode: "walk", ...request });
const feet = (result: PathResult) => (result.ok ? Math.round(toFeet(result.path.costMm)) : result.reason);
const foe = (at: Vec3Mm, isHostile = true): Occupant => ({ at, body: HERO, isHostile });
const PIT: WorldNode[] = [slab("near", [0, 0, -5000], [6000, 300, 10_000]), slab("far", [0, 0, 8000], [6000, 300, 10_000])];

describe("ходьба", () => {
  it("пряма під будь-яким кутом вкладається рівно у свої фути", () => {
    const goal: Vec3Mm = [Math.round(toMm(30) * Math.sin(0.39)), 0, Math.round(toMm(30) * Math.cos(0.39))];
    expect(feet(go([FLOOR], { from: [0, 0, 0], goal, maxCostMm: toMm(30) }))).toBe(30);
    expect(feet(go([FLOOR], { from: [0, 0, 0], goal, maxCostMm: toMm(29) }))).toBe("out_of_range");
    expect(feet(go([FLOOR], { from: [-11_000, 0, 0], goal: [11_000, 0, 0], maxCostMm: toMm(10) }))).toBe("out_of_range");
  });

  it("зі зайнятої клітинки можна вийти, крізь ворога — ні", () => {
    const corridor = slab("floor", [0, 0, 0], [900, 300, 8000]);
    expect(go([corridor], { from: [0, 0, 0], goal: [0, 0, 3000], occupants: [foe([0, 0, 200])] }).ok).toBe(true);
    expect(feet(go([corridor], { from: [0, 0, -2000], goal: [0, 0, 3000], occupants: [foe([0, 0, 200])] }))).toBe("blocked");
    expect(feet(go([corridor], { from: [0, 0, -2000], goal: [0, 0, 200], occupants: [foe([0, 0, 200], false)] }))).toBe("blocked");
  });

  it("затиснутий стіною герой починає з вільного місця поруч", () => {
    const crate = wall("crate", [0, 0, 0], [900, 1200, 900]);
    expect(go([FLOOR, crate], { from: [0, 0, 300], goal: [0, 0, 4000] }).ok).toBe(true);
    const cell = [slab("floor", [0, 0, 0], [900, 300, 900]), crate];
    expect(go(cell, { from: [0, 0, 0], goal: [0, 0, 0] }).ok).toBe(false);
  });

  it("велетень, що виріс під стіною, виходить на вільне місце свого боку, а в комірчині лишається", () => {
    const fence = wall("fence", [0, 0, 0], [24_000, 6000, 100]);
    const grown = { from: [0, 0, -450] as Vec3Mm, body: findActorBody("HUGE") };
    const corner = [FLOOR, fence, wall("side", [-450, 0, -5000], [100, 6000, 10_000])];
    expect(go(corner, { ...grown, goal: [4000, 0, -4000] }).ok).toBe(true);
    expect(feet(go(corner, { ...grown, goal: [4000, 0, 4000] }))).toBe("blocked");
    const closet = [...corner, wall("other", [1000, 0, -5000], [100, 6000, 10_000])];
    expect(feet(go(closet, { ...grown, goal: [4000, 0, -4000] }))).toBe("blocked");
  });

  it("проміжні точки ведуть довшою дорогою, а межа спільна", () => {
    const space = buildWorldSpace([FLOOR]);
    const request: PathRequest = { from: [0, 0, 0], goal: [toMm(10), 0, 0], body: HERO, mode: "walk" };
    expect(feet(findWorldRoute(space, request, []))).toBe(10);
    expect(feet(findWorldRoute(space, request, [[0, 0, toMm(10)]]))).toBe(24);
    expect(feet(findWorldRoute(space, { ...request, maxCostMm: toMm(20) }, [[0, 0, toMm(10)]]))).toBe("out_of_range");
  });

  it("довгу пряму перевіряють частинами: екран не чекає на неї всю", () => {
    const space = buildWorldSpace([FLOOR]);
    let looks = 0;
    const watched: typeof space = { ...space, findSurfaceNear: (...asked) => ((looks += 1), space.findSurfaceNear(...asked)) };
    const request: PathRequest = { from: [-11_000, 0, -11_000], goal: [11_000, 0, 11_000], body: HERO, mode: "walk" };
    finishSteps(stepWorldRoute(watched, request, []));
    const perStep: number[] = [];
    looks = 0;
    for (const steps = stepWorldRoute(watched, request, []); !steps.next().done; looks = 0) perStep.push(looks);
    expect(perStep.reduce((sum, count) => sum + count, 0)).toBeGreaterThan(100);
    expect(Math.max(...perStep)).toBeLessThanOrEqual(12);
  });

  it("з погреба драбиною виходять назад до зали", () => {
    const space = buildWorldSpace(buildMillWorld().nodes);
    const climb = (from: Vec3Mm, goal: Vec3Mm) => findWorldPath(space, { from, goal, body: HERO, mode: "walk" }).ok;
    expect([climb([-6000, 0, -4000], [-4200, -3000, -7500]), climb([-4200, -3000, -7500], [-6000, 0, -4000])]).toEqual([true, true]);
  });
});

describe("право на режим руху", () => {
  const human = { speeds: { walk: 30, fly: 0, climb: 0, swim: 0 }, strength: 16, conditions: [] as string[] };
  const eagle = { ...human, speeds: { walk: 10, fly: 80, climb: 0, swim: 0 } };

  it("літає лише той, хто має швидкість польоту, і не лежачи", () => {
    expect(findMoveAbility(human, "fly")).toBeNull();
    expect(findMoveAbility(eagle, "fly")?.budgetMm).toBe(toMm(80));
    expect(findMoveAbility({ ...eagle, conditions: ["prone"] }, "fly")).toBeNull();
  });

  it("плаває й лізе кожен, але без надбавки — лише з власною швидкістю", () => {
    expect(findMoveAbility(human, "swim")).toEqual({ budgetMm: toMm(30), strength: 16, ownSpeeds: [], isCrawling: false });
    expect(findMoveAbility({ ...human, speeds: { walk: 20, fly: 0, climb: 20, swim: 40 } }, "swim")).toEqual({ budgetMm: toMm(40), strength: 16, ownSpeeds: ["climb", "swim"], isCrawling: false });
  });

  it("лежачи не стрибають і не лізуть, лише повзуть, а схоплений і нерухомий не рухаються ніяк", () => {
    for (const mode of ["jump", "climb"] as const) expect(findMoveAbility({ ...human, conditions: ["prone"] }, mode)).toBeNull();
    expect(findMoveAbility({ ...human, conditions: ["prone"] }, "walk")).toMatchObject({ isCrawling: true, budgetMm: toMm(30) });
    for (const mode of WORLD_MOVE_MODES) expect(findMoveAbility({ ...eagle, conditions: ["grappled"] }, mode)).toBeNull();
    expect(findMoveAbility({ ...human, speeds: { walk: 0, fly: 60, climb: 0, swim: 0 } }, "jump")).toBeNull();
  });
});

describe("лазіння", () => {
  it("підіймає на приступок удвічі дорожче, а власна швидкість — без надбавки", () => {
    const route = { from: [0, 0, 0] as Vec3Mm, goal: [0, 3000, 3000] as Vec3Mm };
    expect(feet(go([FLOOR, LEDGE], route))).toBe("blocked");
    const slow = go([FLOOR, LEDGE], { ...route, mode: "climb" });
    const quick = go([FLOOR, LEDGE], { ...route, mode: "climb", ownSpeeds: ["climb"] });
    expect(slow.ok && quick.ok && slow.path.costMm - quick.path.costMm).toBeGreaterThan(3000);
    expect(slow.ok && slow.path.points.some(([, y, z]) => y === 3000 && z < 1000)).toBe(true);
    expect(go([FLOOR, LEDGE], { from: route.goal, goal: route.from, mode: "climb" }).ok).toBe(true);
  });

  it("у повітрі триматися нема за що, а низька стеля не пускає", () => {
    const balcony = slab("balcony", [0, 3000, 4000], [6000, 200, 6000]);
    expect(feet(go([FLOOR, balcony], { from: [0, 0, 0], goal: [0, 3000, 3000], mode: "climb" }))).toBe("blocked");
    const ceiling = slab("ceiling", [0, 4000, 0], [24_000, 200, 24_000]);
    expect(feet(go([FLOOR, LEDGE, ceiling], { from: [0, 0, 0], goal: [0, 3000, 3000], mode: "climb" }))).toBe("blocked");
  });

  it("крізь перекриття не пролізе й найменший", () => {
    /// Підлога лише довкола приступка: крихітне тіло обмацує кожну її клітинку, а перекриття вкриває її всю.
    const [tiny, floor, above] = [findActorBody("TINY"), slab("floor", [0, 0, 2000], [8000, 300, 12_000]), slab("above", [0, 2000, 2000], [8000, 100, 12_000])];
    const request = { from: [0, 0, 0] as Vec3Mm, goal: [0, 3000, 3000] as Vec3Mm, mode: "climb" as const, body: tiny };
    expect(go([floor, LEDGE], request).ok).toBe(true);
    expect(go([floor, LEDGE, above], request).ok).toBe(false);
  });

  it("той, хто йде, не користується стінами, які щойно обмацав скелелаз", () => {
    const space = buildWorldSpace([FLOOR, LEDGE]);
    const find = (mode: "walk" | "climb") => findWorldPath(space, { from: [0, 0, 0], goal: [0, 3000, 3000], body: HERO, mode }).ok;
    expect([find("walk"), find("climb"), find("walk"), find("climb")]).toEqual([false, true, false, true]);
  });
});

describe("плавання", () => {
  const paint = findPaintCode("grass").repeat(100);
  const bed: WorldNode = { id: "bed", kind: "terrain", at: [-10_000, 0, -10_000], yaw: 0, cell: 2000, columns: 10, rows: 10, heights: new Array(121).fill(-6000), paint };
  const lake: WorldNode = { id: "lake", kind: "water", at: [0, 0, 0], yaw: 0, size: [20_000, 6500, 20_000], style: "still" };
  it("поверхнею коштує вдвічі без власної швидкості й рівно — з нею", () => {
    const route = { from: [-3000, -1300, 0] as Vec3Mm, goal: [toMm(10) - 3000, -1300, 0] as Vec3Mm, mode: "swim" as const };
    expect(feet(go([bed, lake], route))).toBe(20);
    expect(feet(go([bed, lake], { ...route, ownSpeeds: ["swim"] }))).toBe(10);
    expect(feet(go([bed, lake], { ...route, mode: "walk", ownSpeeds: ["swim"] }))).toBe(20);
  });

  it("пірнає вглиб, але не виринає в повітря", () => {
    const dive = { from: [0, -1300, 0] as Vec3Mm, goal: [0, -5000, toMm(5)] as Vec3Mm, mode: "swim" as const };
    expect(go([bed, lake], dive).ok).toBe(true);
    const [own, foreign] = [go([bed, lake], { ...dive, ownSpeeds: ["swim"] }), go([bed, lake], dive)];
    expect(own.ok && foreign.ok && Math.round(foreign.path.costMm / own.path.costMm)).toBe(2);
    expect(feet(go([bed, lake], { ...dive, from: [0, -5000, 0], goal: [0, 3000, 0] }))).toBe("blocked");
  });
});

describe("політ", () => {
  const room = [FLOOR, slab("roof", [0, 3300, 0], [6400, 300, 6400]), wall("n", [0, 0, -3000], [6400, 3000, 300]), wall("s", [0, 0, 3000], [6400, 3000, 300])];
  const sides = (openings: WallNode["openings"]): WorldNode[] => [-3000, 3000].map((x, index) => ({ id: `side${index}`, kind: "wall", at: [x, 0, 0], yaw: 90, size: [6400, 3000, 300], material: "fieldstone", openings: index ? openings : [] }));
  it("зачинену кімнату облітає швидко й чесно каже «ні»", () => {
    const startedAt = performance.now();
    expect(feet(go([...room, ...sides([])], { from: [9000, 1000, 9000], goal: [0, 1000, 0], mode: "fly" }))).toBe("blocked");
    expect(performance.now() - startedAt).toBeLessThan(2000);
  });

  it("залітає крізь отвір в обхід стіни", () => {
    const window = { id: "w", kind: "arch" as const, at: 0, width: 2000, height: 2600, sill: 0 };
    const result = go([...room, ...sides([window])], { from: [-9000, 1000, 0], goal: [0, 1000, 0], mode: "fly" });
    expect(result.ok && result.path.points.length).toBeGreaterThan(2);
  });

  it("далі за межу не летить, крізь союзника — удвічі дорожче", () => {
    expect(feet(go([FLOOR], { from: [0, 2000, 0], goal: [0, 9000, 0], mode: "fly", maxCostMm: 3000 }))).toBe("out_of_range");
    const pipe = [-900, 900].flatMap((x, index) => [{ ...wall(`p${index}`, [x, 0, 0], [8000, 3000, 300]), yaw: 90 } as WorldNode]);
    const roof = slab("roof", [0, 3200, 0], [2400, 200, 8000]);
    const free = go([FLOOR, ...pipe, roof], { from: [0, 600, -3000], goal: [0, 600, 3000], mode: "fly" });
    const crowded = go([FLOOR, ...pipe, roof], { from: [0, 600, -3000], goal: [0, 600, 3000], mode: "fly", occupants: [foe([0, 600, 0], false)] });
    expect(free.ok && crowded.ok && crowded.path.costMm > free.path.costMm).toBe(true);
  });
});

describe("стрибок", () => {
  it("рахує довжину й висоту від Сили та розбігу", () => {
    expect(toFeet(findJumpReach(16, true).longMm)).toBeCloseTo(16);
    expect(toFeet(findJumpReach(16, false).longMm)).toBeCloseTo(8);
    expect(toFeet(findJumpReach(16, true).highMm)).toBeCloseTo(6);
    expect(findJumpReach(3, true).highMm).toBe(0);
  });

  it("з місця долає вузьку яму дугою, а не пішки", () => {
    const [near, far] = [slab("near", [0, 0, -3000], [6000, 300, 6000]), slab("far", [0, 0, 4200], [6000, 300, 6000])];
    const jump = go([near, far], { from: [0, 0, -300], goal: [0, 0, 1700], mode: "jump", strength: 16 });
    expect(feet(jump)).toBe(7);
    expect(jump.ok && Math.max(...jump.path.points.map(([, y]) => y))).toBeGreaterThan(200);
    expect(feet(go([near, far], { from: [0, 0, -300], goal: [0, 0, 1700] }))).toBe("blocked");
  });

  it("ширшу яму — лише з розбігу 10 футів, а слабкому задалеко", () => {
    const route = { from: [0, 0, -6000] as Vec3Mm, goal: [0, 0, 3600] as Vec3Mm, mode: "jump" as const };
    const jump = go(PIT, { ...route, strength: 16 });
    expect(jump.ok && jump.path.costMm).toBeGreaterThanOrEqual(findDistanceMm(route.from, route.goal) - 60);
    expect(jump.ok && jump.path.points.some(([, y]) => y > 300)).toBe(true);
    expect(feet(go(PIT, { ...route, strength: 8 }))).toBe("blocked");
    expect(feet(go(PIT, { ...route, strength: 16, maxCostMm: toMm(20) }))).toBe("out_of_range");
  });

  it("у млині знаходить вузький прохід для розбігу між речами двору", () => {
    const space = buildWorldSpace(buildMillWorld().nodes);
    const goal: Vec3Mm = [4000, -2300, 3000];
    const jump = findWorldPath(space, { from: [-7600, 0, 5000], goal, body: HERO, mode: "jump", strength: 18 });
    if (!jump.ok) throw new Error(jump.reason);
    const { points } = jump.path;
    const takeoff = points.findIndex(([, y], index) => points[index + 1]?.[1] > y + 100);
    const [runFrom, at] = [points[takeoff - 1], points[takeoff]];
    expect(findDistanceMm(runFrom, at)).toBeGreaterThanOrEqual(RUN_UP_MM - 1);
    expect(findDistanceMm(at, goal)).toBeLessThanOrEqual(findDistanceMm([0, at[1], 0], [findJumpReach(18, true).longMm, goal[1], 0]) + 2);
    for (const spot of listSamples(runFrom, at)) {
      const floor = space.findSurfaceNear(spot);
      expect(floor).toMatchObject({ isDifficult: false });
      expect(space.isBodyClear([spot[0], floor!.y, spot[2]], HERO)).toBe(true);
    }
    for (const point of points.slice(takeoff)) expect(space.isBodyClear(point, HERO)).toBe(true);
    expect(points.at(-1)).toEqual(goal);
  });

  it("не стрибає в зайняте, у стіну й без опори", () => {
    const route = { from: [0, 0, 0] as Vec3Mm, goal: [0, 0, 2000] as Vec3Mm, mode: "jump" as const, strength: 14 };
    expect(feet(go([FLOOR], { ...route, occupants: [foe([0, 0, 2000])] }))).toBe("blocked");
    expect(feet(go([FLOOR, wall("w", [0, 0, 1000], [24_000, 6000, 300])], route))).toBe("blocked");
    expect(feet(go(PIT, { ...route, from: [0, 0, -1000] }))).toBe("invalid");
    const mud: WorldNode = { id: "mud", kind: "zone", use: "difficult", at: [0, 0, 2000], yaw: 0, size: [2000, 1000, 2000] };
    const [dry, wet] = [go([FLOOR], route), go([FLOOR, mud], route)];
    expect(dry.ok && wet.ok && wet.path.costMm - dry.path.costMm).toBe(HERO.radius);
  });
});

describe("місце, штовхання, падіння, загін", () => {
  const space = buildWorldSpace([FLOOR, LEDGE, wall("wall", [-4000, 0, 0], [300, 3000, 8000])]);
  it("телепорт перевіряє дальність, опору й вільне місце", () => {
    expect(checkTeleport(space, [0, 0, -5000], [0, 3000, 3000], HERO, toMm(30))).toMatchObject({ ok: true, place: { supportId: "ledge" } });
    expect(checkTeleport(space, [0, 0, -9000], [0, 3000, 3000], HERO, toMm(30))).toEqual({ ok: false, reason: "out_of_range" });
    expect(checkPlace(space, [0, 9000, 0], HERO)).toEqual({ ok: false, reason: "invalid" });
    expect(checkPlace(space, [-4000, 0, 0], HERO)).toEqual({ ok: false, reason: "blocked" });
  });

  it("штовхнутий спиняється об стіну й істоту, а з краю падає", () => {
    expect(findPushEnd(space, [-2000, 0, 0], [-1, 0], toMm(10), HERO)).toMatchObject({ stoppedBy: "wall", fallMm: 0 });
    expect(findPushEnd(space, [0, 0, -6000], [1, 0], toMm(10), HERO, [foe([2000, 0, -6000])])).toMatchObject({ stoppedBy: "actor" });
    const fall = findPushEnd(space, [2500, 3000, 4000], [1, 0], toMm(5), HERO);
    expect(fall).toMatchObject({ supportId: "floor", fallMm: 3000, movedMm: 1524, dice: 1, stoppedBy: null });
    expect(findPushEnd(space, [0, 0, 0], [0, 0], 0, HERO)).toMatchObject({ movedMm: 0 });
    expect(findPushEnd(space, [11_900, 0, 0], [1, 0], 3000, HERO)).toBeNull();
  });

  it("падіння дає по кубику за 10 футів, не більше 20", () => {
    expect(findFall(space, [6000, toMm(35), 0])).toMatchObject({ dice: 3, supportId: "floor" });
    const listShown = (...feet: number[]) => feet.map((height) => { const { fallMm, dice } = findFall(space, [6000, toMm(height), 0])!; return [formatFeet(fallMm), dice]; });
    expect(listShown(9.4, 9.6, 10.4, 19.4, 19.6)).toEqual([["9 фт", 0], ["10 фт", 1], ["10 фт", 1], ["19 фт", 1], ["20 фт", 2]]);
    expect(listShown(199.4, 199.6, 210, 500)).toEqual([["199 фт", 19], ["200 фт", 20], ["210 фт", 20], ["500 фт", 20]]);
    expect(findFall(space, [90_000, 1000, 0])).toBeNull();
  });

  it("фігура з руки майстра стає поруч, коли влучили в стіну чи в чужу фігуру, а відмова каже чому", () => {
    expect(settlePlace(space, [0, 0, -5000], HERO)).toMatchObject({ ok: true, place: { at: [0, 0, -5000], supportId: "floor" } });
    const beside = settlePlace(space, [-3700, 0, 0], HERO);
    expect(beside.ok && beside.place.at[0]).toBeGreaterThan(-3500);
    expect(settlePlace(space, [-4000, 0, 0], HERO)).toMatchObject({ ok: true, place: { supportId: "floor" } });
    const near = settlePlace(space, [0, 0, -5000], HERO, [foe([0, 0, -5000])]);
    expect(near.ok && findDistanceMm(near.place.at, [0, 0, -5000])).toBeGreaterThanOrEqual(750);
    expect(settlePlace(space, [0, 9000, 0], HERO)).toEqual({ ok: false, reason: "invalid" });
    const cupboard = buildWorldSpace([slab("shelf", [0, 0, 0], [900, 300, 900])]);
    expect(settlePlace(cupboard, [0, 0, 0], HERO, [foe([0, 0, 0])])).toEqual({ ok: false, reason: "occupied" });
    const cell = buildWorldSpace([FLOOR, slab("ceiling", [0, 1500, 0], [9000, 300, 9000])]);
    expect(settlePlace(cell, [0, 0, 0], HERO)).toEqual({ ok: false, reason: "blocked" });
  });

  it("вільне місце шукає в тій самій кімнаті, загін не стає один на одного", () => {
    const beside = findFreePlace(space, [-4600, 0, 0], HERO, [foe([-4600, 0, 0])]);
    expect(beside && beside.at[0]).toBeLessThan(-4400);
    expect(findFreePlace(space, [0, -9000, 0], HERO)).toBeNull();
    const members = ["a", "b", "c", "d"].map((key, index) => ({ key, from: [index * 1000, 0, -8000] as Vec3Mm, body: findActorBody(index ? "MEDIUM" : "LARGE") }));
    const places = [...findGroupPlaces(space, [5000, 0, -6000], members, [foe([5000, 0, -6000])]).values()];
    expect(places.length).toBe(4);
    for (const [index, one] of places.entries()) for (const other of places.slice(index + 1)) expect(findDistanceMm(one.at, other.at)).toBeGreaterThanOrEqual(750);
    expect(findGroupPlaces(space, [0, -9000, 0], members).size).toBe(0);
  });
});

it("черга віддає найменший ключ першим", () => {
  const queue = new StepQueue<number>();
  [5, 1, 4, 1, 3, 9, 2].forEach((key) => queue.push(key, key));
  expect(Array.from({ length: 8 }, () => queue.pop())).toEqual([1, 1, 2, 3, 4, 5, 9, undefined]);
});
