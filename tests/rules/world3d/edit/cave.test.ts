import { describe, expect, it } from "vitest";
import { findActorBody } from "@/rules/world3d/actor-body";
import { CEILING_MM, cutCave, findCaveWallBase, type CaveCut } from "@/rules/world3d/edit/cave";
import { applyEdits } from "@/rules/world3d/edit/document";
import type { FlatPoint } from "@/rules/world3d/edit/outline";
import { findGroundHeight, sculptTerrain } from "@/rules/world3d/edit/terrain-brush";
import { EMPTY_RUNTIME, findPaint, type TerrainNode, type WorldDocument, type WorldNode } from "@/rules/world3d/nodes";
import { parseWorldNode } from "@/rules/world3d/parse";
import { findWorldPath } from "@/rules/world3d/path";
import { buildWorldSpace, isInsideVolume } from "@/rules/world3d/space";
import { buildWorldFromTemplate } from "@/rules/world3d/templates";
import { findVaultHeight } from "@/rules/world3d/vault-shape";
import { rotateFlat, type Vec3Mm } from "@/rules/world3d/units";
import { createIds } from "./helpers";

const makeId = createIds();
const plain = buildWorldFromTemplate("empty");
const empty: WorldDocument = { ...plain, settings: { ...plain.settings, isUnderground: true } };
const hall = (x: number, z: number, rx = 6000, rz = 5000, floor = 0): CaveCut => ({ shape: { x, z, rx, rz }, floor, paint: "salt" });
const passage = (points: FlatPoint[], width = 3000, floor = 0): CaveCut => ({ shape: { points, width }, floor, paint: "gravel" });
const cut = (world: WorldDocument, ...cuts: CaveCut[]) => cuts.reduce((next, one) => {
  const edits = cutCave(next.nodes, one, makeId);
  if (typeof edits === "string") throw new Error(edits);
  return applyEdits(next, edits);
}, world);
const listLand = ({ nodes }: WorldDocument) => nodes.filter((node): node is TerrainNode => node.kind === "terrain");
const listVaults = ({ nodes }: WorldDocument) => nodes.filter((node) => node.kind === "roof");
const listZones = ({ nodes }: WorldDocument) => nodes.filter((node) => node.kind === "zone" && node.use === "interior");
const readHeight = (world: WorldDocument, x: number, z: number) => findGroundHeight(listLand(world), x, z)!;
const go = (world: WorldDocument, from: FlatPoint, goal: FlatPoint, body: "MEDIUM" | "LARGE" = "MEDIUM") => {
  const stand = ([x, z]: FlatPoint): Vec3Mm => [x, Math.round(readHeight(world, x, z)), z];
  return findWorldPath(buildWorldSpace(world.nodes, EMPTY_RUNTIME), { from: stand(from), goal: stand(goal), body: findActorBody(body), mode: "walk" }).ok;
};
/// Точки підлоги, над якими видно небо або стеля нижча за Середнього.
const listOpenSky = (world: WorldDocument) => {
  const vaults = listVaults(world);
  const bad: string[] = [];
  for (let x = -31_000; x <= 31_000; x += 500) for (let z = -31_000; z <= 31_000; z += 500) {
    const floor = readHeight(world, x, z);
    if (floor > 4800) continue;
    const ceilings = vaults.flatMap((vault) => {
      const local = rotateFlat(x - vault.at[0], z - vault.at[2], -vault.yaw);
      return Math.abs(local.x) <= vault.size[0] / 2 && Math.abs(local.z) <= vault.size[2] / 2 ? [vault.at[1] + findVaultHeight(vault, local.x, local.z)] : [];
    });
    if (!ceilings.length || (floor < 1500 && Math.min(...ceilings) - floor < 2400)) bad.push(`${x},${z}`);
  }
  return bad;
};

describe("прорізання печери", () => {
  const one = cut(empty, hall(0, 0));

  it("перше прорізання робить з рівного поля скелю, а залу лишає на заданій глибині", () => {
    expect(readHeight(one, 25_000, 25_000)).toBeGreaterThan(CEILING_MM - 1400);
    expect(Math.abs(readHeight(one, 0, 0))).toBeLessThanOrEqual(50);
    const corner = listLand(one).find(({ at }) => at[0] === 0 && at[2] === 0)!;
    expect([findPaint(corner.paint[0]), findPaint(corner.paint.at(-1)!)]).toEqual(["salt", "rock"]);
    expect(listVaults(one)).toHaveLength(1);
    expect(listZones(one)).toHaveLength(1);
  });
  it("ліплене руками до першого прорізання лишається, і плитки сходяться без щілин", () => {
    const pit = { ...empty, nodes: applyEdits(empty, { put: sculptTerrain(listLand(empty), "lower", { center: [2000, 0, 0], radius: 3000, hardness: 0.5, strength: 1000 }) }).nodes };
    const world = cut(pit, hall(0, 0, 9000, 8000));
    expect(readHeight(world, 2000, 0)).toBe(-1000);
    const byPlace = new Map<string, number>();
    for (const tile of listLand(world)) tile.heights.forEach((height, index) => {
      const place = `${tile.at[0] + (index % 33) * tile.cell},${tile.at[2] + Math.floor(index / 33) * tile.cell}`;
      expect(byPlace.get(place) ?? height, place).toBe(height);
      byPlace.set(place, height);
    });
  });
  it("друге прорізання не чіпає вже рівної підлоги першого, хоч яка вона велика", () => {
    const world = cut(empty, hall(0, 0, 20_000, 20_000));
    const levelled = applyEdits(world, { put: listLand(world).map((tile) => ({ ...tile, heights: tile.heights.map((height) => (height < 4000 ? 0 : height)) })) });
    expect(readHeight(cut(levelled, hall(-20_000, 0)), 0, 0)).toBe(0);
  });
  it("збережена печера лишається байт у байт, а насип під стіною має лише нова різьба", () => {
    const old = { ...one, nodes: one.nodes.map((node) => (node.kind === "terrain" ? { ...node, heights: node.heights.map((height) => (height < 1500 ? 0 : height)) } : node)) };
    const world = cut(old, hall(-18_000, -18_000));
    const readFoot = (from: typeof one, x: number, z: number) => Array.from({ length: 24 }, (_, step) => readHeight(from, x + Math.round(Math.cos((step * Math.PI) / 12) * 4) * 1000, z + Math.round(Math.sin((step * Math.PI) / 12) * 4) * 1000));
    expect(readFoot(world, 0, 0)).toEqual(readFoot(old, 0, 0));
    expect(Math.max(...readFoot(world, -18_000, -18_000).filter((height) => height < 1500))).toBeGreaterThan(100);
  });
  it("те саме ще раз нічого не міняє", () => {
    for (const cuts of [[hall(0, 0)], [hall(0, 0), hall(1000, 500, 2500, 2000)], [hall(0, 0), passage([[0, 0], [18_000, 6000]])]]) {
      const world = cut(empty, ...cuts);
      expect(cut(world, cuts.at(-1)!)).toEqual(world);
      expect(listVaults(world)).toHaveLength(cuts.length === 2 && "points" in cuts[1].shape ? 2 : 1);
    }
  });
  it.each<[string, CaveCut[], FlatPoint, FlatPoint]>([
    ["зали перетинаються", [hall(0, 0), hall(9000, 0)], [-4000, 0], [13_000, 0]],
    ["зала, хід, зала на кінці", [hall(-15_000, 0), passage([[-15_000, 0], [15_000, 3000]]), hall(15_000, 3000)], [-15_000, 0], [15_000, 3000]],
    ["розвилка", [passage([[0, 20_000], [0, 0], [-15_000, -15_000]]), passage([[0, 0], [15_000, -15_000]])], [-15_000, -15_000], [15_000, -15_000]],
    ["зала посеред ходу", [passage([[-20_000, 0], [20_000, 0]]), hall(0, 0)], [-19_000, 0], [19_000, 0]],
    ["вузький хід навскоси", [passage([[-15_000, -11_000], [14_000, 17_000]], 1524)], [-15_000, -11_000], [14_000, 17_000]],
    ["глибша зала, а хід до неї — схилом", [hall(-18_000, 0), hall(16_000, 0, 6000, 5000, -4000), passage([[-18_000, 0], [16_000, 0]])], [-18_000, 0], [16_000, 0]],
    ["хід униз у скелю", [hall(-18_000, 0), passage([[-18_000, 0], [10_000, 0]], 3000, -5000)], [-18_000, 0], [9500, 0]],
  ])("%s: Середній проходить в обидва боки, і над кожною точкою підлоги є стеля", (_name, cuts, from, goal) => {
    const world = cut(empty, ...cuts);
    expect(go(world, from, goal)).toBe(true);
    expect(go(world, goal, from)).toBe(true);
    expect(listOpenSky(world)).toEqual([]);
    for (const node of world.nodes) expect(parseWorldNode(node)).toEqual(node);
  });
  it("між залами, які не зʼєднано, лишається скеля", () => {
    expect(go(cut(empty, hall(-15_000, 0), hall(15_000, 0)), [-15_000, 0], [15_000, 0])).toBe(false);
  });
  it("схил ходу починається за залою, а не канавою в її підлозі", () => {
    const world = cut(empty, hall(-15_000, 0, 7000, 7000), passage([[-15_000, 0], [15_000, 0]], 3000, -5000));
    for (const x of [-15_000, -12_000, -9500]) expect(Math.abs(readHeight(world, x, 0)), `${x}`).toBeLessThan(200);
    expect(readHeight(world, 14_000, 0)).toBeLessThan(-4700);
  });
  it("під куполом зали немає низького склепіння ходу, хоч що прорізали першим", () => {
    const tunnel = passage([[-20_000, 0], [20_000, 0]]);
    for (const world of [cut(empty, tunnel, hall(0, 0)), cut(empty, hall(0, 0), tunnel)]) {
      const low = listVaults(world).filter(({ size }) => size[1] === 800);
      expect(low).toHaveLength(2);
      for (const { at, size } of low) expect(Math.abs(at[0]) - size[0] / 2).toBeGreaterThan(6000);
      expect(listZones(world)).toHaveLength(3);
    }
  });
  it("більша зала забирає склепіння й зону меншої під собою", () => {
    const world = cut(empty, hall(0, 0, 3000, 3000), hall(0, 0, 9000, 9000));
    expect([listVaults(world).length, listZones(world).length]).toEqual([1, 1]);
  });
  it("кожне склепіння лежить у своїй зоні, тож згори воно відкривається", () => {
    const world = cut(empty, hall(-15_000, 0), passage([[-15_000, 0], [0, 12_000], [18_000, 12_000]], 3000, -2000));
    for (const { at } of listVaults(world)) expect(listZones(world).some((zone) => zone.kind === "zone" && isInsideVolume(zone, at))).toBe(true);
    for (const zone of listZones(world)) expect(zone.at.every(Number.isInteger), `${zone.at}`).toBe(true);
  });
  it("річ на підлозі опускається разом із нею, а вхід лишається на місці", () => {
    const crate: WorldNode = { id: "crate", kind: "prop", model: "crate", at: [0, 0, 12_000], yaw: 0, scale: 1 };
    const world = cut({ ...empty, nodes: [...empty.nodes, crate] }, hall(0, 12_000, 6000, 5000, -3000));
    expect(world.nodes.find(({ id }) => id === "crate")!.at[1]).toBeLessThan(-2900);
    const findEntrance = ({ nodes }: WorldDocument) => nodes.find((node) => node.kind === "zone" && node.use === "entrance");
    expect(findEntrance(world)).toEqual(findEntrance(empty));
  });
  it("хід від озера починається від води, а не від дна", () => {
    const water: WorldNode = { id: "lake", kind: "water", at: [-15_000, -200, 0], yaw: 0, size: [8000, 3000, 8000], style: "still" };
    const dug = applyEdits(cut(empty, hall(-15_000, 0)), { put: [water] });
    const lake = applyEdits(dug, { put: sculptTerrain(listLand(dug), "flatten", { center: [-15_000, -2500, 0], radius: 3500, hardness: 0.8, strength: 1000 }) });
    const world = cut(lake, passage([[-15_000, 0], [10_000, 0]]));
    expect(readHeight(world, -15_000, 0)).toBe(readHeight(lake, -15_000, 0));
    expect(readHeight(world, -8000, 0)).toBeGreaterThan(-400);
  });
  it("стіна, чиї кінці заведено в скелю, стоїть на підлозі ходу, а поза печерою висоти не міняє", () => {
    const world = cut(empty, passage([[0, -8000], [0, 8000]], 3000, -1000));
    const line: FlatPoint[] = [[-3000, 0], [3000, 0]];
    const crest = readHeight(world, -3000, 0);
    expect(crest).toBeGreaterThan(500);
    const base = findCaveWallBase(world.nodes, line, crest);
    for (let x = -3000; x <= 3000; x += 250) expect(base).toBeLessThanOrEqual(readHeight(world, x, 0) + 1);
    expect(base).toBeGreaterThan(-1060);
    expect(findCaveWallBase(world.nodes, [[20_000, 20_000], [24_000, 20_000]], 12_000)).toBe(12_000);
  });

  it("пояснює, чому не можна", () => {
    const deny = (world: WorldDocument, one: CaveCut) => cutCave(world.nodes, one, makeId);
    expect(deny(empty, hall(30_000, 0))).toMatch(/за край землі/);
    expect(deny({ ...empty, nodes: empty.nodes.map((node) => (node.kind === "terrain" ? { ...node, isLocked: true } : node)) }, hall(0, 0))).toMatch(/немає землі/);
    expect(deny(cut(empty, hall(-6000, 0, 4000, 4000), hall(6000, 0, 4000, 4000, -8000)), passage([[-6000, 0], [6000, 0]]))).toMatch(/закрутим: підлога на початку 0 фт, у кінці -26 фт, а скелі між ними [1-9]\d? фт\. Відведіть кінець далі, щоб було хоча б 38 фт\.$/);
    expect(deny(cut(empty, hall(-6000, 0, 4000, 4000)), passage([[-6000, 0], [3000, 0]], 3000, -8000))).toMatch(/або змініть «Висоту підлоги»\.$/);
    expect(deny(empty, passage([[0, 0], [0, 0]]))).toMatch(/закороткий/);
  });
});
