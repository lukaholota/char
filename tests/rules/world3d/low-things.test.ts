import { describe, expect, it } from "vitest";
import { buildSceneSight, findPointSight as findFlatSight } from "@/rules/game-lighting";
import { findActorBody } from "@/rules/world3d/actor-body";
import { findAimLine } from "@/rules/world3d/combat/aim-line";
import { describeAim } from "@/rules/world3d/combat/aim-notes";
import { checkSummon } from "@/rules/world3d/combat/summon-place";
import { DEFAULT_WORLD_SETTINGS, EMPTY_RUNTIME, type BlockNode, type WorldNode } from "@/rules/world3d/nodes";
import { projectWorldForPlayer } from "@/rules/world3d/projection";
import { WORLD_PROPS } from "@/rules/world3d/props";
import { isBodyInView } from "@/rules/world3d/sight/low-things";
import { buildWorldSight } from "@/rules/world3d/sight/sight";
import { BLOCKS_EFFECT, BLOCKS_MOVE, BLOCKS_SIGHT } from "@/rules/world3d/solids";
import { buildWorldSpace } from "@/rules/world3d/space";
import { findSpatialProfile } from "@/rules/world3d/spells/spatial-profile";
import type { Vec3Mm } from "@/rules/world3d/units";

const FLOOR: WorldNode = { id: "floor", kind: "slab", at: [0, 0, 0], yaw: 0, size: [40_000, 300, 40_000], material: "planks", holes: [] };
const buildBlock = (height: number, more: Partial<BlockNode> = {}): BlockNode => ({ id: "thing", kind: "block", at: [0, 0, 0], yaw: 0, size: [3000, height, 900], material: "planks", shape: "box", ...more });
const buildAsset = (height: number): WorldNode => ({ id: "thing", kind: "asset", assetId: 1, version: 1, at: [0, 0, 0], yaw: 0, size: [3000, height, 900], scale: 1 });
const HERO_AT: Vec3Mm = [0, 0, -4000];
const VIEWERS = { "людина": { size: "MEDIUM", eye: 1620 }, "гном": { size: "SMALL", eye: 990 }, "великий": { size: "LARGE", eye: 2430 }, "людина, що лежить": { size: "MEDIUM", eye: 450, isProne: true } };
type Viewer = { size: string; eye: number; isProne?: boolean };
const SIZES = ["TINY", "SMALL", "MEDIUM"];

const lookAt = (nodes: WorldNode[], { size, isProne }: Viewer, at = HERO_AT, hour = 12) => buildWorldSight({
  space: buildWorldSpace(nodes, EMPTY_RUNTIME), document: { settings: { ...DEFAULT_WORLD_SETTINGS, hour }, nodes }, runtime: EMPTY_RUNTIME, eyes: [{ at, body: findActorBody(size), darkvisionFeet: 0, isProne }],
});

/// Кого з трьох зростів і чи землі не видно впритул за річчю.
function listHidden(nodes: WorldNode[], viewer: Viewer, z: number) {
  const sight = lookAt(nodes, viewer);
  const hidden = SIZES.filter((size) => { const body = findActorBody(size); return !sight.isBodySeen({ at: [0, 0, z + body.radius + 50], body }); });
  return sight.findPointSight([0, 160, z + 300]) === "hidden" ? [...hidden, "земля"] : hidden;
}

/// На пласкій мапі зір знає лише стіни й двері: річ у вхідних не потрапляє взагалі.
function isSeenOnFlatMap() {
  const [eye, goal] = [{ x: 0.5, y: 0.4 }, { x: 0.5, y: 0.5 }];
  const sight = buildSceneSight({ lighting: "bright", segments: [], lights: [], eyes: [{ at: eye, darkvisionFeet: 0 }], frame: null, aspect: 1 });
  return findFlatSight(goal, sight!) === "bright";
}

describe("річ, нижча за очі, огляду не спиняє — як на пласкій мапі", () => {
  it.each(Object.entries(VIEWERS))("%s: кожна річ каталогу", (_, viewer) => {
    expect(isSeenOnFlatMap()).toBe(true);
    const low = Object.entries(WORLD_PROPS).filter(([, { size }]) => size[1] < viewer.eye);
    expect(low.length).toBeGreaterThan(20);
    const hiding = low.filter(([model, { size }]) => listHidden([FLOOR, { id: "thing", kind: "prop", model, at: [0, 0, 0], yaw: 0, scale: 1 } as WorldNode], viewer, size[2] / 2).length > 0);
    expect(hiding.map(([model]) => model)).toEqual([]);
  });

  it.each(Object.entries(VIEWERS))("%s: брила з картинкою й завантажена модель; від висоти очей — уже стіна", (_, viewer) => {
    for (const height of [20, 300, 600, 900, 1200, 1500, 2000, 2400].filter((height) => height < viewer.eye)) {
      expect([listHidden([FLOOR, buildBlock(height)], viewer, 450), listHidden([FLOOR, buildAsset(height)], viewer, 450)], String(height)).toEqual([[], []]);
    }
    for (const thing of [buildBlock(viewer.eye + 100), buildAsset(viewer.eye + 100)]) expect(listHidden([FLOOR, thing], viewer, 450)).toEqual(expect.arrayContaining(["TINY", "земля"]));
  });

  it("шафа й статуя ховають людину від людини, купа гною й валун — від того, хто лежить", () => {
    const place = (model: "wardrobe" | "statue" | "dungHeap" | "boulder") => ({ id: "thing", kind: "prop", model, at: [0, 0, 0], yaw: 0, scale: 1 }) as WorldNode;
    for (const model of ["wardrobe", "statue"] as const) expect(listHidden([FLOOR, place(model)], VIEWERS["людина"], WORLD_PROPS[model].size[2] / 2), model).toContain("TINY");
    for (const model of ["dungHeap", "boulder"] as const) expect(listHidden([FLOOR, place(model)], VIEWERS["людина, що лежить"], WORLD_PROPS[model].size[2] / 2), model).toContain("TINY");
    expect(listHidden([FLOOR, buildBlock(600)], VIEWERS["людина, що лежить"], 450)).toEqual(["TINY", "земля"]);
  });

  it("низька стіна лишається стіною", () => {
    const wall: WorldNode = { id: "wall", kind: "wall", at: [0, 0, 0], yaw: 0, size: [3000, 1000, 300], material: "stone", openings: [] };
    expect(listHidden([FLOOR, wall], VIEWERS["людина"], 150)).toContain("TINY");
  });
});

describe("висоту рахуємо від підлоги, на якій усе стоїть", () => {
  it("два складені ящики — стіна: ні над нижнім, ні крізь нього нікого не видно", () => {
    const pile = [buildBlock(1000), buildBlock(1000, { id: "upper", at: [0, 1000, 0] })];
    expect(listHidden([FLOOR, ...pile], VIEWERS["людина"], 450)).toEqual([...SIZES, "земля"]);
    expect(listHidden([FLOOR, ...pile], VIEWERS["великий"], 450)).toEqual([]);
  });

  it("людину на помості чи за низькою річчю на помості видно, як на підлозі", () => {
    const stage = buildBlock(500, { id: "stage", size: [6000, 500, 6000] });
    expect(lookAt([FLOOR, stage, buildBlock(600, { at: [0, 500, 0] })], VIEWERS["людина"]).isBodySeen({ at: [0, 500, 1000], body: findActorBody("SMALL") })).toBe(true);
  });

  it("брила-поверх донизу не прозора, а човен на воді — низький", () => {
    const storey = buildBlock(300, { id: "storey", at: [0, 3000, 0], size: [12_000, 300, 12_000] });
    const above = lookAt([FLOOR, storey], VIEWERS["людина"], [0, 3300, 0]);
    expect([above.findPointSight([0, 160, 1500]), above.isBodySeen({ at: [500, 0, 1500], body: findActorBody("MEDIUM") })]).toEqual(["hidden", false]);
    expect(lookAt([FLOOR, storey], VIEWERS["людина"]).isBodySeen({ at: [0, 3300, 0], body: findActorBody("MEDIUM") })).toBe(false);
    const lake: WorldNode = { id: "lake", kind: "water", at: [0, 0, 0], yaw: 0, size: [12_000, 3000, 12_000], style: "pond" };
    expect(listHidden([{ ...FLOOR, at: [0, -3000, 0] } as WorldNode, lake, buildBlock(600)], VIEWERS["людина"], 450)).toEqual([]);
  });
});

describe("наскрізна річ", () => {
  const gallows = buildBlock(3000, { isSeeThrough: true });

  it("огляду не спиняє за будь-якої висоти, а рух, удар і світло спиняє як глуха", () => {
    for (const viewer of Object.values(VIEWERS)) expect(listHidden([FLOOR, gallows], viewer, 450)).toEqual([]);
    const [open, solid] = [gallows, buildBlock(3000)].map((thing) => buildWorldSpace([FLOOR, thing], EMPTY_RUNTIME));
    const judge = (space: typeof open) => [BLOCKS_MOVE, BLOCKS_EFFECT, BLOCKS_SIGHT].map((blocks) => space.isRayClear([0, 1000, -4000], [0, 1000, 4000], blocks));
    expect(judge(open)).toEqual([false, false, false]);
    expect(judge(open)).toEqual(judge(solid));
    const lamp: WorldNode = { id: "lamp", kind: "light", at: [0, 1500, -1000], yaw: 0, style: "lantern", color: 0, power: 1, reach: 8000 };
    const readLight = (thing: WorldNode) => lookAt([FLOOR, lamp, thing], VIEWERS["людина"], [4000, 0, 0], 0).findPointSight([0, 160, 2000]);
    expect([readLight(gallows), readLight(buildBlock(3000))]).toEqual(["hidden", "hidden"]);
  });

  it("ящик, що стоїть на ній, лишається глухим", () => {
    const upper = buildBlock(3000, { id: "upper", at: [0, 3000, 0] });
    const isSeenFromHeight = (...things: WorldNode[]) => lookAt([FLOOR, ...things], VIEWERS["людина"], [0, 6100, -4000]).isBodySeen({ at: [0, 0, 2500], body: findActorBody("TINY") });
    expect([isSeenFromHeight(gallows), isSeenFromHeight(gallows, upper)]).toEqual([true, false]);
  });
});

describe("побачене за низькою річчю", () => {
  it("ціль у повному укритті видно, а відмова каже чому", () => {
    const space = buildWorldSpace([FLOOR, buildBlock(1400)], EMPTY_RUNTIME);
    const [from, to] = [{ at: HERO_AT, size: "MEDIUM" }, { at: [0, 0, 700] as Vec3Mm, size: "TINY" }];
    const line = findAimLine(space, from, to, []);
    expect(line).toMatchObject({ cover: "total", isSeen: true, isBehindGlass: false });
    const { warnings, disadvantages } = describeAim({ ruleset: "RULES_2014", kind: "attack", isDexteritySave: false, range: null, line, attacker: [], target: [], isFoeAdjacent: false });
    expect(warnings).toEqual(["повне укриття — прямо не поцілити"]);
    expect(disadvantages).not.toContain("цілі не видно");
    expect(findAimLine(space, { ...from, isProne: true }, to, [])).toMatchObject({ cover: "total", isSeen: false });
    expect(isBodyInView(space, { at: from.at, body: findActorBody("SMALL") }, { at: to.at, body: findActorBody("TINY") })).toBe(false);
  });

  it("прикликання туди, куди закляття не дістає, пояснює перешкоду", () => {
    const space = buildWorldSpace([FLOOR, buildBlock(1400)], EMPTY_RUNTIME);
    const profile = findSpatialProfile("RULES_2014", "find-familiar")!;
    expect(checkSummon(space, { caster: { at: [0, 0, -900], size: "MEDIUM" }, body: findActorBody("TINY"), goal: [0, 0, 700], profile, occupants: [], zones: [] })).toMatchObject({ ok: false, text: "Між заклиначем і цим місцем суцільна перешкода" });
  });

  it("таємний вузол і таємна зона за човном до гравця не доходять, відкриті — доходять", () => {
    const boat = buildBlock(600);
    const chest: WorldNode = { id: "hoard", kind: "prop", model: "chest", at: [0, 0, 1200], yaw: 0, scale: 1 };
    const zone: WorldNode = { id: "crypt-noise", kind: "zone", use: "sound", at: [0, 0, 1200], yaw: 0, size: [2000, 2000, 2000], sound: { key: "cave", volume: 40, reachMm: 0 } };
    const project = (nodes: WorldNode[]) => projectWorldForPlayer({ settings: DEFAULT_WORLD_SETTINGS, nodes }, EMPTY_RUNTIME).document.nodes.map(({ id }) => id);
    expect(project([FLOOR, boat, chest, zone])).toEqual(["floor", "thing", "hoard", "crypt-noise"]);
    expect(project([FLOOR, boat, { ...chest, isSecret: true }, { ...zone, isSecret: true }])).toEqual(["floor", "thing"]);
  });
});
