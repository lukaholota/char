import { describe, expect, it } from "vitest";
import { findActorBody } from "@/rules/world3d/actor-body";
import { finishSteps } from "@/rules/world3d/movement/steps";
import { findWalkGraph, toPlace, type Place } from "@/rules/world3d/movement/walk-graph";
import { warmWalkGraphs } from "@/rules/world3d/movement/warm-up";
import type { WorldNode } from "@/rules/world3d/nodes";
import { stepWorldRoute, type Occupant, type WorldMoveMode } from "@/rules/world3d/path";
import { buildWorldSpace, type WorldSpace } from "@/rules/world3d/space";
import type { Vec3Mm } from "@/rules/world3d/units";

const HERO = findActorBody("MEDIUM");
const slab = (id: string, at: Vec3Mm, size: Vec3Mm): WorldNode => ({ id, kind: "slab", at, yaw: 0, size, material: "planks", holes: [] });
const wall = (id: string, at: Vec3Mm, size: Vec3Mm): WorldNode => ({ id, kind: "wall", at, yaw: 0, size, material: "planks", openings: [] });
const ladder = (id: string, at: Vec3Mm, height: number): WorldNode => ({ id, kind: "ladder", at, yaw: 0, size: [600, height, 200], material: "timber" });

const YARD: Vec3Mm = [0, 0, 0];
const LEDGE: Vec3Mm = [6000, 2000, 0];
const LOFT: Vec3Mm = [0, 3000, -7000];
const ISLAND: Vec3Mm = [-14_000, 0, 0];
/// Двір, уступ під дві людські руки, горище з драбиною та острів за прірвою.
const WORLD: WorldNode[] = [
  slab("yard", YARD, [8000, 300, 8000]), slab("ledge", LEDGE, [4000, 2000, 4000]), slab("island", ISLAND, [6000, 300, 6000]), slab("loft", LOFT, [4000, 300, 6000]), ladder("ladder", [0, 0, -3500], 3000),
];

type Ask = { from?: Vec3Mm; goal: Vec3Mm; mode?: WorldMoveMode; occupants?: Occupant[] };

const seek = (space: WorldSpace, { from = YARD, goal, mode = "walk", occupants = [] }: Ask) => stepWorldRoute(space, { from, goal, body: HERO, mode, occupants }, []);

function ask(space: WorldSpace, request: Ask): string {
  const found = finishSteps(seek(space, request));
  return !found || found.ok ? "ok" : found.reason;
}

/// Скільки разів пошук спинявся перепочити: 0 — відмовив, не шукаючи.
function countRests(space: WorldSpace, request: Ask): number {
  const steps = seek(space, request);
  for (let count = 0; ; count += 1) if (steps.next().done) return count;
}

const listMarked = (space: WorldSpace, key: "walkRegion" | "climbRegion", around: Vec3Mm): Place[] =>
  findWalkGraph(space, HERO).listAround(toPlace(around[0], around[2], space.findSurfaceNear(around)!)).filter((place) => place[key] > 0);

const standFoe = (at: Vec3Mm): Occupant => ({ at, body: HERO, isHostile: true });

describe("області, звідки нема виходу", () => {
  it("доки не питали, нічого не обходить; перша відмова шукає, друга — ні", () => {
    for (const mode of ["walk", "climb"] as const) {
      const space = buildWorldSpace(WORLD);
      finishSteps(warmWalkGraphs(space, [{ at: YARD, body: HERO }]));
      expect(listMarked(space, "walkRegion", YARD)).toEqual([]);
      expect(listMarked(space, "climbRegion", YARD)).toEqual([]);
      expect(countRests(space, { goal: ISLAND, mode }), mode).toBeGreaterThan(20);
      expect(countRests(space, { goal: ISLAND, mode }), mode).toBe(0);
      expect(countRests(space, { goal: [-13_000, 0, 1000], mode }), `${mode}: інша ціль на тому ж острові`).toBe(0);
      expect(ask(space, { goal: ISLAND, mode })).toBe("blocked");
    }
  });

  it("відповідь та сама, що й у світі, де досі не питали", () => {
    const known = buildWorldSpace(WORLD);
    const spots: Vec3Mm[] = [YARD, [3600, 0, 0], [-3900, 0, 3900], LEDGE, [4300, 2000, 1700], LOFT, [0, 3000, -4500], ISLAND, [-12_800, 0, 1300]];
    const requests = spots.flatMap((from) => spots.flatMap((goal) => (["walk", "climb"] as const).map((mode) => ({ from, goal, mode }))));
    const answerAll = (findSpace: () => WorldSpace) => requests.map((request) => `${request.from} → ${request.goal} ${request.mode}: ${ask(findSpace(), request)}`);
    const first = answerAll(() => buildWorldSpace(WORLD));
    expect(answerAll(() => known)).toEqual(first);
    expect(answerAll(() => known)).toEqual(first);
    expect(ask(known, { goal: LOFT })).toBe("ok");
  });

  it("недосяжне пішки не заважає лізти, а недосяжне й стіною відмовляє пішому", () => {
    const space = buildWorldSpace(WORLD);
    expect([ask(space, { goal: LEDGE }), ask(space, { goal: LEDGE, mode: "climb" })]).toEqual(["blocked", "ok"]);
    ask(space, { goal: ISLAND, mode: "climb" });
    expect(countRests(space, { goal: ISLAND })).toBe(0);
  });

  it("хто стоїть в іншій області, той ходить нею, як і ходив", () => {
    const space = buildWorldSpace(WORLD);
    ask(space, { goal: ISLAND });
    expect(ask(space, { from: ISLAND, goal: [-13_000, 0, 500] })).toBe("ok");
    expect(ask(space, { from: LEDGE, goal: YARD, mode: "climb" })).toBe("ok");
  });

  it("крок просто зі свого місця лишається, навіть коли довкола нема жодної клітинки сітки", () => {
    const from: Vec3Mm = [10, 0, 125];
    const space = buildWorldSpace([slab("yard", YARD, [8000, 300, 8000]), wall("left", [0, 0, -430], [7000, 3000, 200]), wall("right", [0, 0, 680], [7000, 3000, 200])]);
    for (let time = 0; time < 2; time += 1) {
      expect(ask(space, { from, goal: [1200, 0, 125] })).toBe("blocked");
      expect(ask(space, { from, goal: [200, 0, 125] })).toBe("ok");
    }
  });

  it("ворог посеред кімнати її не ділить, а в дверях — лише доки стоїть", () => {
    const [door, foeInside]: Vec3Mm[] = [[0, 0, -1000], [0, 0, 1500]];
    const room = [slab("yard", YARD, [12_000, 300, 8000]), wall("left", [-3500, 0, -1000], [6000, 4000, 200]), wall("right", [3500, 0, -1000], [6000, 4000, 200])];
    const request: Ask = { from: [0, 0, 2500], goal: [0, 0, -3000] };
    const space = buildWorldSpace(room);
    expect(ask(space, { ...request, occupants: [standFoe(door)] })).toBe("blocked");
    expect(listMarked(space, "walkRegion", request.from!)).toEqual([]);
    expect(ask(space, request)).toBe("ok");
    const apart = buildWorldSpace([...room, wall("shut", door, [1000, 4000, 200])]);
    expect(ask(apart, { ...request, occupants: [standFoe(foeInside)] })).toBe("blocked");
    expect(countRests(apart, request)).toBe(0);
    expect(ask(apart, { ...request, goal: foeInside }), "ворог пішов — на його місце можна стати").toBe("ok");
  });

  it("куди спускаються драбиною без вороття, туди шлях є", () => {
    const blocks = ([[1000, 0], [-1000, 0], [0, 1000], [0, -1000]] as const).map(([x, z], index): WorldNode => ({ id: `block-${index}`, kind: "block", at: [x, 0, z], yaw: 0, size: [400, 2500, 400], material: "stone", shape: "box" }));
    const yard: WorldNode = { ...slab("yard", YARD, [14_000, 300, 14_000]), holes: [{ x: 0, z: 0, w: 500, d: 500 }] } as WorldNode;
    const space = buildWorldSpace([yard, slab("pit", [0, -4000, 0], [5000, 300, 5000]), ladder("ladder", [0, -4000, 0], 4000), ...blocks]);
    const [above, below]: Vec3Mm[] = [[5000, 0, 5000], [1500, -4000, 1500]];
    expect(findWalkGraph(space, HERO).isTwoWay).toBe(false);
    for (const from of [above, below, above]) expect(ask(space, { from, goal: from === above ? below : above })).toBe(from === above ? "ok" : "blocked");
  });

  it("пошуки поруч не псують один одного, а після себе не лишають позначок і пів області", () => {
    const space = buildWorldSpace(WORLD);
    const [short, long, dropped] = [seek(space, { goal: [3000, 0, 3000] }), seek(space, { goal: ISLAND }), seek(space, { goal: ISLAND, mode: "climb" })];
    for (let step = 0; step < 4; step += 1) for (const steps of [long, dropped]) expect(steps.next().done).toBe(false);
    dropped.return(undefined as never);
    expect(finishSteps(short)).toMatchObject({ ok: true });
    expect(finishSteps(long)).toMatchObject({ ok: false, reason: "blocked" });
    const graph = findWalkGraph(space, HERO);
    const places = new Set(graph.listAround(toPlace(0, 0, space.findSurfaceNear(YARD)!)));
    for (const place of places) graph.listSteps(place).forEach((to) => places.add(to));
    expect(places.size).toBeGreaterThan(500);
    expect([...places].filter(({ visits, climbRegion }) => visits?.some(Boolean) || climbRegion)).toEqual([]);
    expect(graph.busySlots.size).toBe(0);
  });
});

describe("пошук поруч", () => {
  it("що скінчився раніше, той не змушує інший шукати наново", () => {
    const alone = countRests(buildWorldSpace(WORLD), { goal: LOFT });
    const space = buildWorldSpace(WORLD);
    const [other, long] = [seek(space, { goal: LEDGE }), seek(space, { goal: LOFT })];
    let rests = Math.floor(alone / 2);
    for (let step = 0; step < rests; step += 1) expect(long.next().done).toBe(false);
    finishSteps(other);
    while (!long.next().done) rests += 1;
    expect(rests).toBe(alone);
  });
});

describe("стіна однакова в обидва боки", () => {
  const TOP: Vec3Mm = [500, 3800, 500];
  /// Звіс даху: зверху край ближчий за місце, звідки лізуть, тож сам він цієї стіни не бачить.
  const HOUSE: WorldNode[] = [
    slab("yard", YARD, [14_000, 300, 14_000]), slab("house", [0, 3000, 0], [4000, 3000, 4000]),
    { id: "roof", kind: "roof", at: [0, 3000, 0], yaw: 0, size: [5000, 1000, 5000], material: "slate", shape: "gable" },
  ];
  /// На один край тут лізуть із двох клаптів одразу.
  const TURNED_SHED: WorldNode[] = [
    slab("yard", YARD, [14_000, 300, 14_000]), slab("house", [500, 3000, 500], [2500, 3000, 2500]),
    { id: "roof", kind: "roof", at: [500, 3000, 500], yaw: 20, size: [3500, 1000, 3500], material: "slate", shape: "shed" },
  ];

  it("хто виліз на дах, той і злізе — і навпаки", () => {
    const foot: Vec3Mm = [0, 0, 5500];
    for (const [from, goal] of [[foot, TOP], [TOP, foot]]) expect(ask(buildWorldSpace(HOUSE), { from, goal, mode: "climb" }), `${from}`).toBe("ok");
  });

  it.each([["дім", HOUSE], ["повернута повітка", TURNED_SHED]])("переходи й порядок їх не залежать від того, звідки прийшли: %s", (_, nodes) => {
    const listWalls = (isReversed: boolean) => {
      const space = buildWorldSpace(nodes);
      const graph = findWalkGraph(space, HERO);
      const cells = Array.from({ length: 41 * 41 }, (_, index): [number, number] => [((index % 41) - 20) * 250, (Math.floor(index / 41) - 20) * 250]);
      const places = cells.flatMap(([x, z]) => space.listAllSurfaces(x, z).flatMap((surface) => graph.listAround(toPlace(x, z, surface)).filter(({ at }) => at[0] === x && at[2] === z)));
      for (const place of isReversed ? [...places].reverse() : places) graph.listClimbs(place, true);
      return places.map((place) => [place.at, graph.listClimbs(place, true).map(({ to }) => to.at)] as const);
    };
    const walls = listWalls(false);
    expect(listWalls(true)).toEqual(walls);
    const pairs = new Set(walls.flatMap(([from, tos]) => tos.map((to) => `${from}>${to}`)));
    expect(pairs.size).toBeGreaterThan(10);
    expect([...pairs].filter((pair) => !pairs.has(pair.split(">").reverse().join(">")))).toEqual([]);
  });
});
