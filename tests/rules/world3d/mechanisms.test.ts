import { describe, expect, it } from "vitest";
import { findActorBody } from "@/rules/world3d/actor-body";
import { buildTrapRollKey, dropLeftRequests, findPassageAt, findPassagePlace, findPassageTarget, findPulledState, findTrapEntry, findTrapRollKeys, isInSprungTrap, isInWaitingTrap, listArmedTraps, listExitRequests, listTraps, samplePath, tripPublishedTraps, tripTrap } from "@/rules/world3d/mechanisms";
import { EMPTY_RUNTIME, type WallNode, type WorldNode, type WorldRuntime, type ZoneNode } from "@/rules/world3d/nodes";
import { buildWorldSpace } from "@/rules/world3d/space";
import type { Vec3Mm } from "@/rules/world3d/units";

const buildZone = (id: string, rest: Partial<ZoneNode>): ZoneNode => ({ id, kind: "zone", at: [0, 0, 0], yaw: 0, size: [3000, 2000, 3000], use: "portal", ...rest });
const floor: WorldNode = { id: "floor", kind: "slab", at: [0, 0, 0], yaw: 0, size: [20000, 300, 20000], material: "planks", holes: [] };
const body = findActorBody("MEDIUM");

describe("куди веде прохід", () => {
  const first = buildZone("b", { target: { zone: "hub" } });
  const second = buildZone("a", { target: { zone: "hub" } });
  const hub = buildZone("hub", {});

  it("портал двобічний, а з кількох зворотний шлях іде в перший за порядком", () => {
    expect(findPassageTarget(first, [first, hub])?.id).toBe("hub");
    expect(findPassageTarget(hub, [first, hub])?.id).toBe("b");
    expect(findPassageTarget(hub, [first, hub, second])?.id).toBe("a");
  });

  it("спуск назад не веде: ні сам, ні як ціль порталу", () => {
    const chute = buildZone("chute", { use: "descent", target: { zone: "pit" } });
    const pit = buildZone("pit", { use: "descent" });
    expect(findPassageTarget(chute, [chute, pit])?.id).toBe("pit");
    expect(findPassageTarget(pit, [chute, pit, buildZone("c", { target: { zone: "pit" } })])).toBeNull();
    expect(findPassageTarget(buildZone("pit", {}), [chute])).toBeNull();
  });

  it("зникла, власна ціль чи сцена нікуди у світі не ведуть", () => {
    const targets = [{ zone: "gone" }, { zone: "x" }, { scene: 4 }];
    expect(targets.map((target) => findPassageTarget(buildZone("x", { target }), [buildZone("x", { target }), first]))).toEqual([null, null, null]);
  });

  it("прохід діє лише для того, хто стоїть у ньому", () => {
    const nodes = [floor, buildZone("note", { use: "note" }), hub];
    expect(findPassageAt(nodes, [1000, 0, 1000])?.id).toBe("hub");
    expect(findPassageAt(nodes, [1000, 2500, 1000])).toBeNull();
    expect(findPassageAt(nodes, [1600, 0, 0])).toBeNull();
  });
});

describe("місце виходу", () => {
  const space = buildWorldSpace([floor], EMPTY_RUNTIME);
  const exit = buildZone("exit", {});
  const occupant = { at: [0, 0, 0] as Vec3Mm, body, isHostile: false, isIncapacitated: false };

  it("середина, а зайняту оминає в межах зони", () => {
    expect(findPassagePlace(space, exit, body, [])?.at).toEqual([0, 0, 0]);
    const beside = findPassagePlace(space, exit, body, [occupant])?.at as Vec3Mm;
    expect(Math.hypot(beside[0], beside[2])).toBeGreaterThan(body.radius);
    expect(Math.max(Math.abs(beside[0]), Math.abs(beside[2]))).toBeLessThanOrEqual(1500);
  });

  it("поза зону не виштовхує, навіть коли поруч вільно", () => {
    const queue = [-1400, -700, 0, 700, 1400].map((z) => ({ ...occupant, at: [0, 0, z] as Vec3Mm }));
    expect(findPassagePlace(space, { ...exit, size: [900, 2000, 3000] }, body, queue)).toBeNull();
  });

  it("середина в камені: стає поруч, у межах зони й повз тих, хто вже там", () => {
    const pillar: WorldNode = { id: "pillar", kind: "slab", at: [0, 2700, 0], yaw: 0, size: [1000, 2700, 1000], material: "ashlar", holes: [] };
    const around = buildWorldSpace([floor, pillar], EMPTY_RUNTIME);
    const beside = findPassagePlace(around, exit, body, [])!.at;
    const reachOf = (at: Vec3Mm) => Math.max(Math.abs(at[0]), Math.abs(at[2]));
    expect([reachOf(beside) > 500, reachOf(beside) <= 1000]).toEqual([true, true]);
    const next = findPassagePlace(around, exit, body, [{ ...occupant, at: beside }])!.at;
    expect(Math.hypot(next[0] - beside[0], next[2] - beside[2])).toBeGreaterThan(body.radius);
    expect(reachOf(next)).toBeLessThanOrEqual(1500);
    expect(findPassagePlace(around, { ...exit, size: [1000, 2000, 1000] }, body, [])).toBeNull();
  });

  it("вільна середина не пускає за стіну, що ділить зону навпіл", () => {
    const wall: WallNode = { id: "wall", kind: "wall", at: [500, 0, 0], yaw: 90, size: [6000, 3000, 200], material: "brick", openings: [] };
    const split = buildWorldSpace([floor, wall], EMPTY_RUNTIME);
    const near = [-1200, -600, 0, 600, 1200].flatMap((z) => [-1200, -600, 0].map((x) => ({ ...occupant, at: [x, 0, z] as Vec3Mm })));
    expect(findPassagePlace(split, exit, body, near)).toBeNull();
    expect(findPassagePlace(split, { ...exit, at: [1200, 0, 0] }, body, [])).not.toBeNull();
  });

  it("велетень стає лише там, де вміститься", () => {
    const low: WorldNode = { id: "roof", kind: "slab", at: [0, 2700, 0], yaw: 0, size: [20000, 300, 20000], material: "planks", holes: [] };
    const cellar = buildWorldSpace([floor, low], EMPTY_RUNTIME);
    expect(findPassagePlace(cellar, exit, body, [])).not.toBeNull();
    expect(findPassagePlace(cellar, exit, findActorBody("HUGE"), [])).toBeNull();
  });
});

describe("важіль перемикає все одним станом", () => {
  const wall: WallNode = {
    id: "wall", kind: "wall", at: [0, 0, 0], yaw: 0, size: [6000, 3000, 300], material: "brick",
    openings: [{ id: "door", kind: "door", at: 0, width: 900, height: 2000, sill: 0, isBarred: true }, { id: "gap", kind: "arch", at: 2000, width: 900, height: 2000, sill: 0 }],
  };
  const hatch: WorldNode = { id: "hatch", kind: "hatch", at: [0, 0, 0], yaw: 0, size: [1000, 100, 1000], material: "planks", isOpen: true };
  const lamp: WorldNode = { id: "lamp", kind: "light", at: [0, 0, 0], yaw: 0, style: "torch", color: 1, power: 2, reach: 900 };
  const nodes = [wall, hatch, lamp, floor];
  const pulls = ["wall:door", "wall:gap", "hatch", "lamp"];

  it("коли хоч щось зачинено — відчиняє все, далі зачиняє все й повертає засув", () => {
    const opened = findPulledState(nodes, EMPTY_RUNTIME, pulls);
    expect(opened).toEqual({ openings: { "wall:door": "open", hatch: "open" }, lights: { lamp: "on" }, barred: [] });
    expect(findPulledState(nodes, { ...EMPTY_RUNTIME, ...opened }, pulls)).toEqual({ openings: { "wall:door": "barred", hatch: "closed" }, lights: { lamp: "off" }, barred: [] });
  });

  it("засув, накладений у грі, вертається, коли важіль зачиняє", () => {
    const barred: WorldRuntime = { ...EMPTY_RUNTIME, openings: { hatch: "barred" } };
    const opened = findPulledState(nodes, barred, ["hatch"]);
    expect(opened).toMatchObject({ openings: { hatch: "open" }, barred: ["hatch"] });
    expect(findPulledState(nodes, { ...barred, ...opened }, ["hatch"])).toMatchObject({ openings: { hatch: "barred" }, barred: [] });
  });

  it("чужого не чіпає", () => {
    expect(findPulledState(nodes, EMPTY_RUNTIME, ["lamp", "gone"])).toEqual({ openings: {}, lights: { lamp: "off" }, barred: [] });
  });
});

describe("пастка", () => {
  const trap = buildZone("trap", { use: "trap", at: [5000, 0, 0], size: [300, 2000, 3000] });
  const sprung: WorldRuntime = { ...EMPTY_RUNTIME, traps: { trap: { state: "sprung" } } };

  it("чекає, доки не спрацює чи не схибить", () => {
    const list = (runtime: WorldRuntime) => listArmedTraps([trap, floor, buildZone("gate", {})], runtime).map(({ id }) => id);
    expect(list(EMPTY_RUNTIME)).toEqual(["trap"]);
    expect(list(tripTrap(EMPTY_RUNTIME, "trap", "hero:1", "call"))).toEqual(["trap"]);
    expect([list(sprung), list({ ...EMPTY_RUNTIME, traps: { trap: { state: "missed" } } })]).toEqual([[], []]);
  });

  it("майстрові видно стан кожної й того, хто ступив; у спрацьованій видно, хто в ній стоїть", () => {
    const states = (runtime: WorldRuntime) => listTraps([trap, floor], runtime).map(({ state, actors, callId }) => [state, actors, callId]);
    expect([states(EMPTY_RUNTIME), states(tripTrap(EMPTY_RUNTIME, "trap", "hero:1", "call")), states(sprung)]).toEqual([[["armed", [], null]], [["waiting", ["hero:1"], "call"]], [["sprung", [], null]]]);
    expect([isInSprungTrap([trap], sprung, trap.at), isInSprungTrap([trap], sprung, [0, 0, 0]), isInSprungTrap([trap], EMPTY_RUNTIME, trap.at)]).toEqual([true, false, false]);
  });

  it("вузьку не переступити, а хто вже в ній — спершу виходить", () => {
    const walk = samplePath([[0, 0, 0], [10000, 0, 0]]);
    const entry = findTrapEntry(walk, [trap]);
    expect(entry?.trap.id).toBe("trap");
    expect(walk[(entry?.index ?? 0) - 1][0]).toBeLessThan(4850);
    expect(findTrapEntry(samplePath([[5000, 0, 0], [0, 0, 0]]), [trap])).toBeNull();
    expect(findTrapEntry(samplePath([[5000, 0, 0], [0, 0, 0], [10000, 0, 0]]), [trap])).not.toBeNull();
    expect(findTrapEntry(samplePath([[0, 3000, 0], [10000, 3000, 0]]), [trap])).toBeNull();
  });

  it("повторний крок не змінює картки", () => {
    const tripped = tripTrap(EMPTY_RUNTIME, "trap", "hero:1", "call");
    expect(tripped.traps).toEqual({ trap: { state: "waiting", actors: ["hero:1"], callId: "call" } });
    expect(tripTrap(tripped, "trap", "hero:1", "later")).toBe(tripped);
    expect(tripTrap(tripped, "trap", "hero:2", "later").traps).toEqual({ trap: { state: "waiting", actors: ["hero:1", "hero:2"], callId: "call" } });
    expect(tripTrap({ ...EMPTY_RUNTIME, traps: { trap: { state: "waiting" } } }, "trap", "hero:2", "later").traps).toEqual({ trap: { state: "waiting", actors: ["hero:2"], callId: "later" } });
    expect(tripTrap(sprung, "trap", "hero:2", "later")).toBe(sprung);
  });

  it("публікація кличе майстра до того, хто опинився в пастці без ходу, а не до того, хто вже стояв у ній", () => {
    const outside: Vec3Mm = [0, 0, 0];
    const publish = (before: WorldNode[], from: Vec3Mm, to: Vec3Mm, runtime = EMPTY_RUNTIME) => tripPublishedTraps(runtime, before, [trap, floor], [{ key: "hero:1", from, to }], () => "call");
    const called = { trap: { state: "waiting", actors: ["hero:1"], callId: "call" } };
    expect(publish([floor], trap.at, trap.at).traps).toEqual(called);
    expect(publish([{ ...trap, use: "danger" }, floor], trap.at, trap.at).traps).toEqual(called);
    expect(publish([{ ...trap, at: outside }, floor], trap.at, trap.at).traps).toEqual(called);
    expect(publish([trap, floor], outside, trap.at).traps).toEqual(called);
    expect(publish([trap, floor], trap.at, trap.at)).toBe(EMPTY_RUNTIME);
    expect(publish([floor], outside, outside)).toBe(EMPTY_RUNTIME);
    expect(publish([floor], trap.at, trap.at, sprung)).toBe(sprung);
    const both = tripPublishedTraps(EMPTY_RUNTIME, [floor], [trap, floor], ["hero:1", "hero:2"].map((key) => ({ key, from: trap.at, to: trap.at })), () => "call");
    expect(both.traps).toEqual({ trap: { ...called.trap, actors: ["hero:1", "hero:2"] } });
  });

  it("доки майстер вирішує, у пастці стоять; спрацьована вже не тримає", () => {
    const waiting = tripTrap(EMPTY_RUNTIME, "trap", "hero:1", "call");
    expect([isInWaitingTrap([trap], waiting, trap.at), isInWaitingTrap([trap], waiting, [0, 0, 0]), isInWaitingTrap([trap], sprung, trap.at)]).toEqual([true, false, false]);
  });

  it("прохання живе, доки той, хто просив, стоїть у виході", () => {
    const asked: WorldRuntime = { ...EMPTY_RUNTIME, requests: { "hero:1": "trap", "hero:2": "gone", "hero:3": "trap" } };
    expect(dropLeftRequests([trap], asked, [{ key: "hero:1", at: trap.at }, { key: "hero:2", at: trap.at }]).requests).toEqual({ "hero:1": "trap" });
    const kept: WorldRuntime = { ...EMPTY_RUNTIME, requests: { "hero:1": "trap" } };
    expect(dropLeftRequests([trap], kept, [{ key: "hero:1", at: trap.at }])).toBe(kept);
    expect(dropLeftRequests([trap], kept, [{ key: "hero:1", at: [0, 0, 0] }]).requests).toEqual({});
    expect(dropLeftRequests([trap], EMPTY_RUNTIME, [])).toBe(EMPTY_RUNTIME);
  });
});

describe("прохання перейти", () => {
  const exit = buildZone("exit", { use: "exit", target: { scene: 7 } });
  const asked: WorldRuntime = { ...EMPTY_RUNTIME, requests: { "hero:1": "exit", "hero:2": "exit", "hero:3": "other" } };
  const stand = (key: string, x: number) => ({ key, at: [x, 0, 0] as Vec3Mm });

  it("разом для всіх, хто просив і ще стоїть у виході", () => {
    expect(listExitRequests([exit, floor], asked, [stand("hero:1", 0), stand("hero:2", 9000), stand("hero:3", 0)])).toEqual([{ zone: exit, scene: 7, actorKeys: ["hero:1"] }]);
    expect(listExitRequests([exit], EMPTY_RUNTIME, [stand("hero:1", 0)])).toEqual([]);
  });

  it("вихід без сцени нікого не кличе", () => {
    expect(listExitRequests([{ ...exit, target: undefined }, buildZone("gate", { target: { zone: "exit" } })], asked, [stand("hero:1", 0)])).toEqual([]);
  });
});

describe("ключі кидків пастки", () => {
  it("свій на кожного учасника, і всі в межах своєї картки", () => {
    const [first, second] = ["0b7e1c52-3f0a-4d1e-9a55-111111111111", "0b7e1c52-3f0a-4d1e-9a56-111111111111"];
    const { gte, lte } = findTrapRollKeys(first);
    const keys = ["hero:7", "creature:7", "creature:2147483647"].map((key) => buildTrapRollKey(first, key));
    expect(new Set(keys).size).toBe(3);
    for (const key of keys) expect([/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(key), key >= gte && key <= lte]).toEqual([true, true]);
    expect(buildTrapRollKey(second, "hero:7") > lte).toBe(true);
  });
});
