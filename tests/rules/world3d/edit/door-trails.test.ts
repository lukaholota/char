import { describe, expect, it } from "vitest";
import { layDoorTrails, listDoors, type Door } from "@/rules/world3d/edit/door-trails";
import { buildWildCells } from "@/rules/world3d/edit/growth";
import { readCell, trimBuilding } from "@/rules/world3d/edit/trim";
import type { PropNode, SlabNode, TerrainNode, TerrainPaint, WallOpening, WorldNode, ZoneNode } from "@/rules/world3d/nodes";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";
import { buildTestWall } from "./helpers";

type FindPaint = (x: number, z: number) => TerrainPaint;
const STREET_Z = 14_000;
const street: FindPaint = (_, z) => (z >= STREET_Z && z < STREET_Z + 4000 ? "earth" : "grass");
const buildLand = (findPaint: FindPaint = street, findHeight: (x: number, z: number) => number = () => 0) => buildTerrainTiles({ corner: [-32_000, 0, -32_000], tiles: [4, 4], side: 16, cell: 1000, findHeight, findPaint });
const merge = (tiles: readonly TerrainNode[], changed: readonly TerrainNode[]) => tiles.map((tile) => changed.find(({ id }) => id === tile.id) ?? tile);

const opening: WallOpening = { id: "d", kind: "door", at: 0, width: 1200, height: 2200, sill: 0 };
const wall = buildTestWall("front", { at: [0, 0, 0], size: [8000, 3000, 300], openings: [opening] });
const floor: SlabNode = { id: "floor", kind: "slab", at: [0, 60, -3000], yaw: 0, size: [8000, 200, 6000], material: "planks", holes: [] };
const room: ZoneNode = { id: "room", kind: "zone", at: [0, -300, -3000], yaw: 0, size: [8000, 3300, 6000], use: "interior", group: "Хата" };
const house: WorldNode[] = [wall, floor, room];
const door: Door = { wall, opening };
const buildProp = (model: PropNode["model"], x: number, z: number, yaw = 0): PropNode => ({ id: `${model}${x}`, kind: "prop", model, at: [x, 0, z], yaw, scale: 1 });

const spots = Array.from({ length: 64 }, (_, index) => -31_500 + index * 1000);
const listEarth = (tiles: readonly TerrainNode[]) => spots.flatMap((z) => spots.filter((x) => readCell(tiles, x, z)?.paint === "earth").map((x) => [x, z] as const));
const listTrail = (tiles: readonly TerrainNode[]) => listEarth(tiles).filter(([, z]) => z > 2600 && z < STREET_Z);
const lay = (nodes: readonly WorldNode[] = house, land = buildLand(), doors: readonly Door[] = [door]) => merge(land, layDoorTrails(land, nodes, doors));

/// Чи можна пройти самою землею від порога до вулиці, крок за кроком.
function isJoined(tiles: readonly TerrainNode[]): boolean {
  const earth = listEarth(tiles);
  const queue = earth.filter(([x, z]) => Math.abs(x) < 1000 && z > 0 && z < 2000);
  const seen = new Set(queue.map(String));
  for (const [x, z] of queue) for (const next of earth) if (Math.abs(next[0] - x) + Math.abs(next[1] - z) === 1000 && !seen.has(String(next))) { seen.add(String(next)); queue.push(next); }
  return queue.some(([, z]) => z > STREET_Z);
}

describe("стежка від дверей до вулиці", () => {
  it("іде нерозривно, вузька, з рваним краєм", () => {
    const land = lay();
    expect(isJoined(land)).toBe(true);
    const widths = spots.filter((z) => z > 4000 && z < STREET_Z - 1000).map((z) => listTrail(land).filter(([, row]) => row === z).length);
    expect([Math.min(...widths) >= 1, Math.max(...widths) <= 4, new Set(widths).size > 1]).toEqual([true, true, true]);
  });

  it("за хатою землі не чіпає і вулицю не перемальовує", () => {
    const [before, after] = [buildLand(), lay()];
    for (const x of spots) for (const z of spots) if (z < -3000 || z > STREET_Z) expect(readCell(after, x, z)?.paint).toBe(readCell(before, x, z)?.paint);
  });

  it("обходить криницю на прямій", () => {
    const land = lay([...house, buildProp("well", 0, 8000)]);
    expect(isJoined(land)).toBe(true);
    expect(listTrail(land).filter(([x, z]) => Math.abs(x) < 850 && Math.abs(z - 8000) < 850)).toEqual([]);
  });

  it("обходить тин, а крізь ворота в мурі йде навпростець", () => {
    const fences = [-5000, -3000, -1000, 1000, 3000].map((x) => buildProp("fence", x, 8000));
    const around = lay([...house, ...fences]);
    expect(isJoined(around)).toBe(true);
    expect(listTrail(around).filter(([x, z]) => z === 7500 && x > -6000 && x < 4000)).toEqual([]);
    const gate: WallOpening = { ...opening, id: "g", width: 2600, height: 2900 };
    const yard = buildTestWall("yard", { at: [0, 0, 8000], size: [40_000, 2000, 300], openings: [gate] });
    const through = lay([...house, yard]);
    expect(isJoined(through)).toBe(true);
    expect(listTrail(through).every(([x]) => Math.abs(x) < 4000)).toBe(true);
  });

  it("крізь суцільний мур, воду чи кручу стежки немає, лише витоптаний поріг", () => {
    const solidWall = buildTestWall("yard", { at: [0, 0, 8000], size: [80_000, 2000, 300], openings: [] });
    const river: WorldNode = { id: "river", kind: "water", at: [0, 0, 8000], yaw: 0, size: [80_000, 600, 3000], style: "river" };
    const cliff = buildLand(street, (_, z) => (z > 8000 ? 6000 : 0));
    for (const land of [lay([...house, solidWall]), lay([...house, river]), lay(house, cliff)]) {
      expect(listEarth(land).some(([x, z]) => Math.abs(x) < 1000 && z > 0 && z < 2000)).toBe(true);
      expect(listTrail(land).filter(([, z]) => z > 4000)).toEqual([]);
    }
  });

  it("сад не вулиця: до латки землі чи далі за 24 м стежка не йде", () => {
    const patch: FindPaint = (x, z) => (Math.abs(x) < 2000 && z > 8000 && z < 12_000 ? "earth" : "grass");
    const far: FindPaint = (_, z) => (z > 27_000 ? "earth" : "grass");
    for (const paint of [patch, far]) expect(listEarth(lay(house, buildLand(paint))).filter(([, z]) => z > 4000 && z < 8000)).toEqual([]);
  });

  it("вузька вулиця притягує стежку, а слід воза такої ж довжини — ні", () => {
    const track: FindPaint = (x, z) => (Math.abs(x) < 16_000 && z > 8000 && z < 9000 ? "earth" : "grass");
    const grow = (code: string) => buildLand(track).map((tile) => ({ ...tile, growth: { ...buildWildCells(tile), seed: 1, density: code.repeat(tile.columns * tile.rows) } }));
    const listApproach = (code: string) => listEarth(lay(house, grow(code))).filter(([, z]) => z > 4000 && z < 8000);
    expect(listApproach("0").length).toBeGreaterThan(3);
    expect(listApproach("1")).toEqual([]);
  });

  it("вікно, внутрішні двері й двері на поверсі стежки не дають", () => {
    const window: Door = { wall, opening: { ...opening, kind: "window", sill: 900 } };
    expect(layDoorTrails(buildLand(), house, [window])).toEqual([]);
    expect(layDoorTrails(buildLand(), house, [{ wall: { ...wall, at: [0, 3200, 0] }, opening }])).toEqual([]);
    const next: ZoneNode = { ...room, id: "next", at: [0, -300, 3000] };
    expect(listTrail(lay([...house, next])).filter(([, z]) => z > 4000)).toEqual([]);
  });

  it("з низького ґанку стежка сходить на землю, а під ним землі не міняє", () => {
    const land = lay([...house, { ...floor, id: "porch", at: [0, 200, 3000], size: [4000, 300, 6000] }]);
    expect(listTrail(land).some(([, z]) => z > 12_000)).toBe(true);
    expect(listTrail(land).filter(([x, z]) => Math.abs(x) < 2000 && z > 3500 && z < 6000)).toEqual([]);
  });

  it("покладене навмисно й замкнена земля лишаються", () => {
    const paved = buildLand((x, z) => (z > 4000 && z < 9000 ? "sand" : street(x, z)));
    expect(listTrail(lay(house, paved)).filter(([, z]) => z > 4000 && z < 9000)).toEqual([]);
    const locked = buildLand().map((tile): TerrainNode => ({ ...tile, isLocked: true }));
    expect(layDoorTrails(locked, house, [door])).toEqual([]);
  });

  it("однакова земля дає однакову стежку, а друга хата виходить на готову", () => {
    expect(lay()).toEqual(lay());
    const second = buildTestWall("second", { at: [7000, 0, 6000], yaw: 90, size: [6000, 3000, 300], openings: [opening] });
    const both = lay([...house, second], buildLand(), [door, { wall: second, opening }]);
    expect(isJoined(both)).toBe(true);
    expect(listTrail(both).length).toBeGreaterThan(listTrail(lay()).length);
  });

  it("облямівка хати під стіною стежки не рве", () => {
    const land = buildLand();
    const trimmed = trimBuilding(land, [[-4000, -6000], [4000, -6000], [4000, 0], [-4000, 0]]);
    expect(isJoined(lay(house, trimmed))).toBe(true);
  });
});

it("двері шукають лише у стінах", () => {
  expect(listDoors(house)).toEqual([door]);
});
