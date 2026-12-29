import { describe, expect, it } from "vitest";
import { findActorBody } from "@/rules/world3d/actor-body";
import { cutCave, type CaveCut } from "@/rules/world3d/edit/cave";
import { CAVE_LIGHT_GROUP, type CaveGlow } from "@/rules/world3d/edit/cave-lights";
import { applyEdits } from "@/rules/world3d/edit/document";
import { findGroundHeight } from "@/rules/world3d/edit/terrain-brush";
import { EMPTY_RUNTIME, type LightNode, type TerrainNode, type WorldDocument, type WorldNode } from "@/rules/world3d/nodes";
import { parseWorldNode } from "@/rules/world3d/parse";
import { findWorldPath } from "@/rules/world3d/path";
import { buildWorldSpace } from "@/rules/world3d/space";
import { buildWorldFromTemplate } from "@/rules/world3d/templates";
import { findFlatDistanceMm, type Vec3Mm } from "@/rules/world3d/units";
import { createIds } from "./helpers";

const makeId = createIds();
const plain = buildWorldFromTemplate("empty");
const empty: WorldDocument = { ...plain, settings: { ...plain.settings, isUnderground: true } };
const light = (glow: CaveGlow) => ({ glow, group: CAVE_LIGHT_GROUP });
const hall = (x: number, glow: CaveGlow = "crystals", rx = 6000): CaveCut => ({ shape: { x, z: 0, rx, rz: 5000 }, floor: 0, paint: "salt", light: light(glow) });
const passage = (from: number, to: number, glow: CaveGlow = "crystals", width = 3000): CaveCut => ({ shape: { points: [[from, 0], [to, 0]], width }, floor: 0, paint: "gravel", light: light(glow) });
const cut = (world: WorldDocument, ...cuts: CaveCut[]) => cuts.reduce((next, one) => {
  const edits = cutCave(next.nodes, one, makeId);
  if (typeof edits === "string") throw new Error(edits);
  return applyEdits(next, edits);
}, world);
const readHeight = ({ nodes }: WorldDocument, x: number, z: number) => findGroundHeight(nodes.filter((node): node is TerrainNode => node.kind === "terrain"), x, z) ?? NaN;
const listGlow = ({ nodes }: WorldDocument) => nodes.filter(({ group }) => group === CAVE_LIGHT_GROUP);
const listLights = (world: WorldDocument) => listGlow(world).filter((node): node is LightNode => node.kind === "light");
const go = (world: WorldDocument, from: number, goal: number) => {
  const stand = (x: number): Vec3Mm => [x, Math.round(readHeight(world, x, 0)), 0];
  return findWorldPath(buildWorldSpace(world.nodes, EMPTY_RUNTIME), { from: stand(from), goal: stand(goal), body: findActorBody("MEDIUM"), mode: "walk" }).ok;
};

describe("нова печера не чорна", () => {
  it.each([["crystals", "crystalCluster"], ["mushrooms", "mushrooms"], ["torch", null]] as const)("%s: світло в малій залі стоїть у повітрі, а його джерело на підлозі під стіною", (glow, model) => {
    const world = cut(empty, hall(0, glow, 3800));
    const lights = listLights(world);
    expect(lights.length).toBeGreaterThan(0);
    for (const node of listGlow(world)) expect(parseWorldNode(node)).toEqual(node);
    for (const { at: [x, y, z], power } of lights) {
      const above = y - readHeight(world, x, z);
      expect(above).toBeGreaterThan(100);
      expect(above).toBeLessThan(2500);
      expect(power).toBeLessThanOrEqual(40);
    }
    const props = listGlow(world).filter((node) => node.kind === "prop");
    const [main, faint] = [lights.filter(({ power }) => power === 40), lights.filter(({ power }) => power < 40)];
    expect(main.length).toBeGreaterThan(0);
    expect(faint.length > 0).toBe(model !== null);
    expect(props.map((node) => node.kind === "prop" && node.model)).toEqual(model ? [...main.map(() => model), ...faint.map(() => "mushrooms")] : []);
    for (const { at: [x, y, z] } of props) expect(Math.abs(y - readHeight(world, x, z))).toBeLessThan(500);
  });

  it("«Без світла» справді без нього", () => {
    expect(listGlow(cut(empty, hall(0, "none")))).toEqual([]);
    const { light: _, ...dark } = hall(0);
    expect(listGlow(cut(empty, dark))).toEqual([]);
  });

  it("довгий хід освітлено вздовж, а не лише на одному кінці, і ним можна пройти", () => {
    for (const glow of ["crystals", "mushrooms", "torch"] as const) {
      const world = cut(empty, passage(-24000, 24000, glow));
      const spots = listLights(world).map(({ at }) => at);
      for (const x of [-20000, -8000, 4000, 16000]) expect(Math.min(...spots.map((at) => findFlatDistanceMm(at, [x, 0, 0])))).toBeLessThan(16_000);
      spots.forEach((at, index) => spots.slice(index + 1).forEach((other) => expect(findFlatDistanceMm(at, other)).toBeGreaterThan(6000)));
      expect(go(world, -23000, 23000)).toBe(true);
    }
  });

  it("вузький хід кристалами не перегороджено, а де тісно, вони ростуть зі стіни", () => {
    for (const width of [1500, 1800, 2400]) expect(go(cut(empty, passage(-10000, 10000, "crystals", width)), -9000, 9000)).toBe(true);
    expect(listLights(cut(empty, passage(-10000, 10000, "crystals", 1500))).some(({ style }) => style === "crystal")).toBe(true);
  });

  it("світло стоїть на підлозі ходу, а не на уступі його стіни", () => {
    const world = cut(empty, passage(-10000, 10000, "crystals", 2400));
    for (const { at } of listGlow(world)) expect(at[1]).toBeLessThan(2500);
  });
});

describe("велика зала", () => {
  const door: WorldNode = { id: "door", kind: "zone", use: "entrance", at: [0, 0, 8500], yaw: 0, size: [4000, 3000, 4000], name: "Вхід" };
  const big: CaveCut = { shape: { x: 0, z: 0, rx: 13_000, rz: 9000 }, floor: 0, paint: "rock", light: light("crystals") };
  const known = applyEdits(empty, { put: [door] });
  const listMain = (world: WorldDocument) => {
    const main = listLights(world).filter(({ power }) => power > 40);
    return { fires: main.filter(({ style }) => style === "torch"), cold: main.filter(({ style }) => style !== "torch") };
  };

  it("одне тепле джерело при вході, одне-два холодні далеко від нього, решта слабкі", () => {
    const { fires, cold } = listMain(cut(known, big));
    expect(fires).toHaveLength(1);
    expect(findFlatDistanceMm(fires[0].at, door.at)).toBeLessThan(7000);
    expect(cold.length).toBeGreaterThanOrEqual(1);
    expect(cold.length).toBeLessThanOrEqual(2);
    for (const { at } of cold) expect(findFlatDistanceMm(at, fires[0].at)).toBeGreaterThan(9000);
    for (const node of listGlow(cut(known, big))) expect(parseWorldNode(node)).toEqual(node);
  });

  it("вогонь майстра рахується, другого не буде, а повтор нічого не додає", () => {
    const hearth: WorldNode = { id: "hearth", kind: "light", at: [0, 500, 0], yaw: 0, style: "hearth", color: 0xff9a4a, power: 120, reach: 12_000 };
    expect(listMain(cut(applyEdits(known, { put: [hearth] }), big)).fires).toEqual([]);
    const lit = cut(known, big);
    expect(listGlow(cut(lit, big))).toEqual(listGlow(lit));
    const dark = applyEdits(lit, { remove: listGlow(lit).map(({ id }) => id) });
    expect(listGlow(cut(dark, big))).toEqual([]);
  });

  it("хід крізь смолоскип не гасить зали: той переходить до сусідньої стіни й не стоїть у проході", () => {
    const lit = cut(known, big);
    const [fire] = listMain(lit).fires;
    const { at: [x, , z] } = fire;
    const through = cut(lit, { shape: { points: [[x, z - 2000], [x, z + 12_000]], width: 3000 }, floor: 0, paint: "rock", light: light("none") });
    const { fires } = listMain(through);
    expect(fires).toHaveLength(1);
    expect(fires[0].id).not.toBe(fire.id);
    expect(findFlatDistanceMm(fires[0].at, fire.at)).toBeLessThan(9000);
    expect(Math.abs(fires[0].at[0] - x)).toBeGreaterThan(1500);
  });
});

describe("світло шанує зроблене", () => {
  const first = cut(empty, hall(0));

  it("повтор нового не додає, навіть коли майстер світло прибрав", () => {
    expect(listGlow(cut(first, hall(0)))).toEqual(listGlow(first));
    const dark = applyEdits(first, { remove: listGlow(first).map(({ id }) => id) });
    expect(listGlow(cut(dark, hall(0)))).toEqual([]);
  });

  it("поруч зі світлом, яке вже стоїть, другого не ставить", () => {
    const lamp: WorldNode = { id: "lamp", kind: "light", at: [0, 1800, 0], yaw: 0, style: "torch", color: 0xffa35c, power: 200, reach: 9000 };
    expect(listGlow(cut(applyEdits(empty, { put: [lamp] }), hall(0, "crystals", 4500)))).toEqual([]);
  });

  it("новий прохід прибирає кристал зі своєї дороги разом зі світлом, а замкнене лишає", () => {
    const glow: WorldNode[] = [
      { id: "crystal", kind: "prop", model: "crystalCluster", at: [5900, 0, 0], yaw: 0, scale: 0.5, group: CAVE_LIGHT_GROUP },
      { id: "glow", kind: "light", at: [5450, 800, 0], yaw: 0, style: "bare", color: 0x7fd8e6, power: 40, reach: 9000, group: CAVE_LIGHT_GROUP },
    ];
    const bare = cut(empty, hall(0, "none"));
    const known = applyEdits(bare, { put: glow });
    const through = cut(known, passage(3000, 20000, "none"));
    expect(listGlow(through)).toEqual([]);
    const locked = applyEdits(bare, { put: glow.map((node) => ({ ...node, isLocked: true })) });
    expect(listGlow(cut(locked, passage(3000, 20000, "none")))).toHaveLength(2);
    expect(listGlow(cut(known, passage(-3000, -20000, "none")))).toHaveLength(2);
  });

  it("від пари, зачепленої одним краєм, не лишається ні кристала без світла, ні світла без кристала", () => {
    const put = (id: string, z: number): WorldNode => id.startsWith("crystal")
      ? { id, kind: "prop", model: "crystalCluster", at: [12000, 0, z], yaw: 0, scale: 0.5, group: CAVE_LIGHT_GROUP }
      : { id, kind: "light", at: [12000, 800, z], yaw: 0, style: "bare", color: 0x7fd8e6, power: 40, reach: 9000, group: CAVE_LIGHT_GROUP };
    const bare = cut(empty, hall(0, "none"));
    const listLeft = (...nodes: WorldNode[]) => listGlow(cut(applyEdits(bare, { put: nodes }), passage(3000, 20000, "none"))).map(({ id }) => id);
    expect(listLeft(put("glow-far", 4900), put("crystal-far", -4900))).toEqual(["crystal-far", "glow-far"]);
    expect(listLeft(put("crystal-1", 4200), put("glow-1", 4900), put("glow-2", -4200), put("crystal-2", -4900))).toEqual([]);
  });
});
