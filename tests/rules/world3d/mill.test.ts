import { describe, expect, it } from "vitest";
import { findActorBody } from "@/rules/world3d/actor-body";
import { findGap, findNodeBox } from "@/rules/world3d/edit/node-box";
import { buildRoofOver, type RoofPlan } from "@/rules/world3d/edit/roofs";
import { EMPTY_RUNTIME, type WorldNode, type WorldRuntime } from "@/rules/world3d/nodes";
import { findWorldPath } from "@/rules/world3d/path";
import { BLOCKS_EFFECT, BLOCKS_SIGHT, findTerrainHeight } from "@/rules/world3d/solids";
import { buildWorldSpace } from "@/rules/world3d/space";
import { buildMillWorld, MILL_GALLERY_MM } from "@/rules/world3d/templates/mill";
import { placeLocal, type Vec3Mm } from "@/rules/world3d/units";
import { createIds } from "./edit/helpers";

const { nodes } = buildMillWorld();
const body = findActorBody("MEDIUM");
const YARD: Vec3Mm = [-7600, 0, 5000];
const HALL: Vec3Mm = [-6000, 0, -4000];
const GALLERY: Vec3Mm = [-5900, MILL_GALLERY_MM, -500];
const FOOTBRIDGE: Vec3Mm = [-7600, MILL_GALLERY_MM - 180, 5000];
const LOFT: Vec3Mm = [-9000, MILL_GALLERY_MM, 12_000];
const CELLAR: Vec3Mm = [-4200, -3000, -7500];
const BRIDGE: Vec3Mm = [5300, 1580, 15_000];
const EAST_ROAD: Vec3Mm = [19_000, 1456, 0];
const TOWER_FLOOR: Vec3Mm = [26_000, 3250, -17_000];
const TOWER_TOP: Vec3Mm = [26_000, 11_600, -17_000];
const RAVINE: Vec3Mm = [4500, -10_700, 20_000];
const open = (openings: WorldRuntime["openings"]) => ({ ...EMPTY_RUNTIME, openings });
const mill = buildWorldSpace(nodes, EMPTY_RUNTIME);
const go = (from: Vec3Mm, goal: Vec3Mm, runtime = EMPTY_RUNTIME) => {
  const space = runtime === EMPTY_RUNTIME ? mill : buildWorldSpace(nodes, runtime);
  const snap = (point: Vec3Mm): Vec3Mm => [point[0], space.findSurfaceNear(point, 700)?.y ?? point[1], point[2]];
  return findWorldPath(space, { from: snap(from), goal: snap(goal), body, mode: "walk" });
};

describe("млин над урвищем", () => {
  it("має унікальні вузли, вісім джерел світла й понад сто предметів", () => {
    expect(new Set(nodes.map((node) => node.id)).size).toBe(nodes.length);
    expect(nodes.filter((node) => node.kind === "light").length).toBe(8);
    expect(nodes.length).toBeGreaterThan(150);
  });

  it.each([
    ["дорога → зал", [-20_000, 0, 5400] as Vec3Mm, HALL, "mill-hall"],
    ["зал → галерея", HALL, GALLERY, "mill-gallery"],
    ["зал → погріб", HALL, CELLAR, "cellar-floor"],
    ["двір → міст", YARD, BRIDGE, "stone-bridge"],
    ["міст → східна дорога", BRIDGE, EAST_ROAD, "ground-1-0"],
    ["східна дорога → низ вежі", EAST_ROAD, TOWER_FLOOR, "tower-floor"],
    ["низ вежі → верх", TOWER_FLOOR, TOWER_TOP, "tower-top"],
  ])("%s", (_name, from, goal, supportId) => {
    const result = go(from, goal);
    expect(result.ok ? result.path.supportId : result.reason).toBe(supportId);
  });

  it.each(Array.from({ length: 25 }, (_, index) => index * 10))("сходами на галерею підіймаються й сходять, хоч куди зсунь млин на сітці (%i мм)", (shift) => {
    const building = nodes.filter(({ group }) => group === "Млин").map((node) => ({ ...node, at: [node.at[0] + shift, node.at[1], node.at[2]] as const }));
    const space = buildWorldSpace(building);
    const [foot, top]: Vec3Mm[] = [[-10_650 + shift, 0, -5900], [-5900 + shift, MILL_GALLERY_MM, -10_600]];
    expect([[foot, top], [top, foot]].map(([from, goal]) => findWorldPath(space, { from, goal, body, mode: "walk" }).ok)).toEqual([true, true]);
  });

  it.each([2500, 3000, 3500])("двір лишає розбіг: із Силою 10 річку перестрибують до z = %s", (z) => {
    const result = findWorldPath(mill, { from: YARD, goal: [3000, -2300, z], body, mode: "jump" });
    expect(result.ok ? result.path.supportId : result.reason).toMatch(/^ground/);
  });

  it("на навісний місток виводять лише відчинені двері галереї", () => {
    expect(go(GALLERY, FOOTBRIDGE).ok).toBe(false);
    expect(go(GALLERY, FOOTBRIDGE, open({ "mill-upper-south:bridge": "open" })).ok).toBe(true);
    const direct = go(GALLERY, LOFT, open({ "mill-upper-south:bridge": "open" }));
    const around = go(GALLERY, LOFT, open({ "store-north:door": "open" }));
    expect(direct.ok && around.ok && direct.path.costMm < around.path.costMm / 2).toBe(true);
    expect(go(GALLERY, LOFT).ok).toBe(false);
  });

  it("місток над двором — окрема опора на тій самій вертикалі", () => {
    const supports = mill.listSurfaces(-7600, 5000).map((surface) => surface.supportId);
    expect(supports).toContain("foot-bridge");
    expect(supports.length).toBe(2);
  });

  it("ґрунт вийнято лише під погребом, а під рештою першого поверху він не вищий за підлогу", () => {
    const pick = <Kind extends WorldNode["kind"]>(id: string, kind: Kind) => nodes.find((node): node is Extract<WorldNode, { kind: Kind }> => node.id === id && node.kind === kind)!;
    const [cut, hall, floor] = [pick("mill-cut", "cut"), pick("mill-hall", "slab"), pick("cellar-floor", "slab")];
    const wall = pick("cellar-west", "wall").size[2];
    for (const axis of [0, 2] as const) expect(cut.size[axis] / 2 + Math.abs(cut.at[axis] - floor.at[axis]), `вісь ${axis}`).toBeLessThanOrEqual(floor.size[axis] / 2 + wall);
    const terrains = nodes.filter((node) => node.kind === "terrain");
    const heights: number[] = [];
    for (let x = hall.at[0] - hall.size[0] / 2; x <= hall.at[0] + hall.size[0] / 2; x += 200)
      for (let z = hall.at[2] - hall.size[2] / 2; z <= hall.at[2] + hall.size[2] / 2; z += 200) heights.push(...terrains.flatMap((terrain) => findTerrainHeight(terrain, x, z) ?? []));
    expect(heights.length).toBeGreaterThan(3000);
    expect(Math.max(...heights)).toBeLessThan(hall.at[1]);
  });

  it("камʼяний стовп стоїть надворі: ні галереї, ні вікон не займає", () => {
    const stacks = nodes.filter((node) => node.kind === "block" && node.id.startsWith("mill-stack-"));
    expect(stacks).toHaveLength(7);
    const walls = nodes.filter((node) => node.kind === "wall" && (node.id === "mill-west" || node.id === "mill-upper-west"));
    const blocked = stacks.flatMap((stack) => walls.flatMap((wall) => {
      if (stack.kind !== "block" || wall.kind !== "wall") return [];
      const isInside = stack.at[0] + stack.size[0] / 2 > wall.at[0];
      const covered = wall.openings.filter(({ at, width, height, sill }) => Math.abs(placeLocal(wall.at, wall.yaw, [at, 0, 0])[2] - stack.at[2]) < (width + stack.size[2]) / 2 && wall.at[1] + sill < stack.at[1] + stack.size[1] && wall.at[1] + sill + height > stack.at[1]);
      return [...(isInside ? [stack.id] : []), ...covered.map(({ id }) => `${wall.id}:${id}`)];
    }));
    expect(blocked).toEqual([]);
  });

  describe("робочі речі двору", () => {
    const WORK = ["yard-old-stone", "yard-worn-stone", "yard-sacks", "yard-sack", "yard-load", "yard-load-2", "yard-load-3", "yard-block"];
    const things = nodes.filter((node) => node.kind === "prop" && WORK.includes(node.id));
    const bare = buildWorldSpace(nodes.filter(({ id }) => !WORK.includes(id)), EMPTY_RUNTIME);

    it("стоять на землі й не врізані одна в одну чи в стіни", () => {
      expect(things.map(({ id }) => id).sort()).toEqual([...WORK].sort());
      const boxes = things.map((node) => ({ id: node.id, box: findNodeBox(node) }));
      for (const { id, box } of boxes) {
        const [x, , z] = box.center;
        const earth = nodes.flatMap((node) => (node.kind === "terrain" ? findTerrainHeight(node, x, z) ?? [] : []));
        expect(Math.abs(box.center[1] - box.size[1] / 2 - Math.max(...earth)), id).toBeLessThan(60);
      }
      const solid = nodes.filter((node) => node.kind === "wall" || (node.kind === "prop" && node.model !== "bush")).map((node) => ({ id: node.id, box: findNodeBox(node) }));
      const crossed = boxes.flatMap(({ id, box }) => solid.filter((other) => other.id !== id && findGap(box, other.box) < 0 && Math.abs(box.center[1] - other.box.center[1]) < (box.size[1] + other.box.size[1]) / 2).map((other) => `${id} × ${other.id}`));
      expect(crossed).toEqual([]);
    });

    it.each<[string, Vec3Mm, Vec3Mm, number]>([["дорога → галерея", [-20_000, 0, 5400], GALLERY, 0], ["двір → комора", YARD, [-10_700, 0, 8100], 100], ["дорога → міст", [-20_000, 0, 5400], BRIDGE, 0]])("%s: обходити їх не доводиться", (_name, from, goal, spareMm) => {
      const [withThings, without] = [mill, bare].map((space) => {
        const snap = (point: Vec3Mm): Vec3Mm => [point[0], space.findSurfaceNear(point, 700)?.y ?? point[1], point[2]];
        const result = findWorldPath(space, { from: snap(from), goal: snap(goal), body, mode: "walk" });
        return result.ok ? result.path.costMm : NaN;
      });
      expect(withThings - without).toBeLessThanOrEqual(spareMm);
    });

    it("бій у дворі: нікого не закривають від колін до голови, хоч де хто стане", () => {
      const spots: Vec3Mm[] = [YARD, [-9500, -70, 7000], [-6000, -70, 7000], [-7600, -70, 8000], [-5400, 0, 2100], [-14_000, -70, 5200]];
      for (const from of spots) for (const to of spots) for (const rise of [500, 1100, 1600]) {
        const [eye, aim]: Vec3Mm[] = [[from[0], 1500, from[2]], [to[0], rise, to[2]]];
        const all = BLOCKS_EFFECT | BLOCKS_SIGHT;
        expect(mill.isRayClear(eye, aim, all), `${from} → ${to} (${rise})`).toBe(bare.isRayClear(eye, aim, all));
      }
    });
  });

  it("зачинений люк відрізає погріб, а урвище — дно", () => {
    expect(go(HALL, CELLAR, open({ "mill-hatch": "closed" })).ok).toBe(false);
    expect(go(YARD, RAVINE).ok).toBe(false);
  });

  it.each<[string, RoofPlan]>([
    ["Млин", { shape: "gable", material: "shingle", rise: 4500, overhang: 650 }],
    ["Комора", { shape: "gable", material: "thatch", rise: 3250, overhang: 500 }],
  ])("%s: дах і фронтони лежать так само, як після «Накрити дахом»", (group, plan) => {
    const covered = buildRoofOver(nodes, group, plan, createIds())?.put ?? [];
    const readSeat = (all: readonly WorldNode[]) => all.flatMap<unknown>((node) => (node.kind === "roof" ? [[node.at, node.size]] : node.kind === "wall" && node.gable ? [[node.id, node.gable]] : []));
    expect(readSeat(covered)).toEqual(expect.arrayContaining(readSeat(nodes.filter((node) => node.group === group))));
    expect(readSeat(covered)).toHaveLength(3);
  });
});
