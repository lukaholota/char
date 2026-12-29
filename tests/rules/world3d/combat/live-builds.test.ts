import { describe, expect, it } from "vitest";
import { findActorBody } from "@/rules/world3d/actor-body";
import { buildLiveNodes, buildLivePassage, findActorIn, findActorOn, findBuildLabel, findCutOff, findDisturbed, findGroundIn, findLiveId, isLiveOf, isPassageNear, listLiveThings, LIVE_BUILDS, nameLive, readLiveId, type LiveBuild } from "@/rules/world3d/combat/live-builds";
import { inspectLinks } from "@/rules/world3d/links";
import type { WorldNode } from "@/rules/world3d/nodes";
import { parseWorldNode } from "@/rules/world3d/parse";
import { findWorldPath } from "@/rules/world3d/path";
import { BLOCKS_SIGHT } from "@/rules/world3d/solids";
import { buildWorldSpace, type WorldSpace } from "@/rules/world3d/space";
import type { Vec3Mm } from "@/rules/world3d/units";

const LIVE = findLiveId("3f2a1b0c-9d8e-4f7a-8b6c-5d4e3f2a1b0c");
const body = findActorBody("MEDIUM");
const slab = (id: string, at: Vec3Mm, size: Vec3Mm, group?: string): WorldNode => ({ id, at, yaw: 0, kind: "slab", size, material: "planks", holes: [], ...(group && { group }) });
const wall = (id: string, at: Vec3Mm, size: Vec3Mm, yaw = 0): WorldNode => ({ id, at, yaw, kind: "block", size, material: "ashlar", shape: "box" });
const FLOOR = slab("floor", [0, 0, 0], [20_000, 200, 20_000]);
const DOOR: WorldNode = { id: "door", at: [0, 0, 8000], yaw: 0, kind: "zone", size: [3000, 3000, 3000], use: "entrance" };
const place = (build: LiveBuild, at: Vec3Mm = [0, 0, 0], yaw = 0, nodes: WorldNode[] = [FLOOR]) => buildLiveNodes(LIVE, build, at, yaw, findGroundIn(buildWorldSpace(nodes))) ?? [];
const stand = (name: string, at: Vec3Mm) => ({ name, at, body });

describe("збірки під час гри", () => {
  it.each(LIVE_BUILDS)("%s — дійсні вузли однієї групи з власною назвою", (build) => {
    const nodes = place(build);
    expect(nodes.length).toBeGreaterThan(1);
    expect(nodes.map((node) => parseWorldNode(node))).toEqual(nodes);
    expect(new Set(nodes.map(({ group }) => group))).toEqual(new Set([`${findBuildLabel(build)} 3f2a`]));
    expect(nodes.every((node) => isLiveOf(node, LIVE))).toBe(true);
    expect(listLiveThings([FLOOR, ...nodes])).toEqual([{ liveId: LIVE, build, name: findBuildLabel(build), at: [0, 0, 0], yaw: 0 }]);
    expect(listLiveThings(place(build, [3000, 0, -2000], 90))).toMatchObject([{ at: [3000, 0, -2000], yaw: 90 }]);
  });

  it("та сама команда дає ту саму назву, інша — іншу", () => {
    expect(findLiveId("3f2a1b0c-9d8e-4f7a-8b6c-5d4e3f2a1b0c")).toBe(LIVE);
    expect(findLiveId("4f2a1b0c-9d8e-4f7a-8b6c-5d4e3f2a1b0c")).not.toBe(LIVE);
    expect([readLiveId("floor"), readLiveId(`${LIVE}-table-0`)]).toEqual([null, LIVE]);
  });

  it.each(LIVE_BUILDS)("%s перекриває пішу дорогу й зір за своєю висотою, а перелізти можна — хоч як стане", (build) => {
    const lane = [FLOOR, slab("ceiling", [0, 3200, 0], [3000, 200, 20_000]), wall("left", [-1350, 0, 0], [300, 3000, 20_000]), wall("right", [1350, 0, 0], [300, 3000, 20_000])];
    const go = (space: WorldSpace, mode: "walk" | "climb") => findWorldPath(space, { from: [0, 0, 4000], goal: [0, 0, -4000], body, mode }).ok;
    const look = (space: WorldSpace, y: number) => space.isRayClear([0, y, 4000], [0, y, -4000], BLOCKS_SIGHT);
    const empty = buildWorldSpace(lane);
    expect([go(empty, "walk"), look(empty, 700)]).toEqual([true, true]);
    for (const [at, yaw] of [[[0, 0, 0], 0], [[90, 0, 130], 15], [[-60, 0, 310], 180]] as [Vec3Mm, number][]) {
      const space = buildWorldSpace([...lane, ...place(build, at, yaw, lane)]);
      expect([go(space, "walk"), go(space, "climb"), look(space, 700), look(space, 1600)]).toEqual([false, true, false, true]);
    }
  });

  it("номер лишається за збіркою, хоч би в якому порядку вони лежали й що прибрали", () => {
    const put = (id: string, nodes: WorldNode[], build: LiveBuild = "barricade") =>
      [...nodes, ...buildLiveNodes(`live-${id.repeat(12)}`, build, [0, 0, 0], 0, () => 0, nameLive(build, nodes))!].sort((one, other) => (one.id < other.id ? -1 : 1));
    const list = (nodes: WorldNode[]) => listLiveThings(nodes).map(({ liveId, name }) => `${liveId.at(-1)} ${name}`).sort();
    const three = put("a", put("b", put("c", [{ ...FLOOR, name: "Барикада" }])));
    expect(list(three)).toEqual(["a Барикада 3", "b Барикада 2", "c Барикада"]);
    const two = three.filter(({ id }) => !id.startsWith("live-b"));
    expect(list(two)).toEqual(["a Барикада 3", "c Барикада"]);
    expect(list(put("d", put("e", two), "table"))).toEqual(["a Барикада 3", "c Барикада", "d Перекинутий стіл", "e Барикада 2"]);
    expect(nameLive("passage", buildLivePassage(LIVE, [0, 0, 0], { scene: 7 }))).toBe("Перехід 2");
  });

  it("бочка й ящик у барикаді для гравця лишаються собою", () => {
    expect(place("barricade").filter(({ kind }) => kind === "prop").map(({ name }) => name)).toEqual([undefined, undefined, undefined]);
  });

  it("над краєм не стає", () => {
    expect(buildLiveNodes(LIVE, "barricade", [9900, 0, 0], 0, findGroundIn(buildWorldSpace([FLOOR])))).toBeNull();
    expect(buildLiveNodes(LIVE, "sacks", [0, 5000, 0], 0, findGroundIn(buildWorldSpace([FLOOR])))).toBeNull();
  });
});

describe("перехід під час гри", () => {
  it("два кінці порталу звʼязані в обидва боки, вихід веде в сцену", () => {
    const pair = buildLivePassage(LIVE, [0, 0, 0], { at: [5000, 0, 0] });
    expect(pair).toHaveLength(2);
    expect(inspectLinks(pair)).toEqual([]);
    expect(pair.map((node) => parseWorldNode(node))).toEqual(pair);
    expect(buildLivePassage(LIVE, [0, 0, 0], { scene: 7 })).toMatchObject([{ use: "exit", target: { scene: 7 } }]);
    expect(listLiveThings(pair)).toEqual([{ liveId: LIVE, build: "passage", name: "Перехід", at: [0, 0, 0], to: { at: [5000, 0, 0] } }]);
    expect(listLiveThings(buildLivePassage(LIVE, [0, 0, 0], { scene: 7 }))).toMatchObject([{ to: { scene: 7 } }]);
  });

  it("поруч з іншим переходом не стає", () => {
    const pair = buildLivePassage(LIVE, [0, 0, 0], { at: [5000, 0, 0] });
    expect([isPassageNear(pair, [1500, 0, 0]), isPassageNear(pair, [2500, 0, 0]), isPassageNear([FLOOR, DOOR], [0, 0, 8000])]).toEqual([true, false, false]);
  });
});

describe("кого зачепить зміна світу", () => {
  it("збірку на істоту не ставлять, поруч — можна", () => {
    const [before, after] = [buildWorldSpace([FLOOR]), buildWorldSpace([FLOOR, ...place("barricade")])];
    expect(findDisturbed(before, after, [stand("Каель", [4000, 0, 0]), stand("Гоблін", [300, 0, 200])])?.name).toBe("Гоблін");
    expect(findDisturbed(before, after, [stand("Каель", [0, 0, 1500])])).toBeNull();
  });

  it("настил з-під ніг не забирають", () => {
    const bridge = slab("deck", [0, 3000, 0], [4000, 200, 4000], "Міст");
    const [before, after] = [buildWorldSpace([FLOOR, bridge]), buildWorldSpace([FLOOR])];
    expect(findDisturbed(before, after, [stand("Каель", [0, 3000, 0])])?.name).toBe("Каель");
    expect(findDisturbed(before, after, [stand("Під мостом", [0, 0, 0])])).toBeNull();
    expect(findActorOn(before, [bridge], [stand("Під мостом", [0, 0, 0]), stand("Крилатий", [0, 6000, 0])])).toBeNull();
  });

  it("на групі — і на поверсі над її підлогою, і в її зоні", () => {
    const [low, high] = [slab("low", [0, 0, 0], [4000, 200, 4000], "Вежа"), slab("high", [0, 3000, 0], [4000, 200, 4000])];
    const space = buildWorldSpace([FLOOR, low, high]);
    expect(findActorOn(space, [low], [stand("Нагорі", [0, 3000, 0])])?.name).toBe("Нагорі");
    expect(findActorOn(space, [DOOR], [stand("У зоні", [0, 0, 8000])])?.name).toBe("У зоні");
    expect(findActorIn([DOOR], [stand("Осторонь", [5000, 0, 0])])).toBeNull();
  });

  it("героя, що мав вихід, відрізати не можна; того, хто й так замкнений, не рахують", () => {
    const cell = [FLOOR, DOOR, slab("roof", [0, 3200, 0], [4600, 200, 4300]), wall("n", [0, 0, -2000], [4600, 3000, 300]), wall("w", [-2150, 0, 0], [300, 3000, 4000]), wall("e", [2150, 0, 0], [300, 3000, 4000])];
    const before = buildWorldSpace(cell);
    const after = buildWorldSpace([...cell, wall("s", [0, 0, 2000], [4600, 3000, 300])]);
    const hero = stand("Каель", [0, 0, 0]);
    expect(findCutOff(cell, before, after, [hero])?.name).toBe("Каель");
    expect(findCutOff(cell, after, after, [hero])).toBeNull();
    expect(findCutOff(cell, before, buildWorldSpace([...cell, ...place("sacks", [0, 0, 1000], 0, cell)]), [hero])).toBeNull();
    expect(findCutOff([FLOOR], before, after, [hero])).toBeNull();
  });
});
