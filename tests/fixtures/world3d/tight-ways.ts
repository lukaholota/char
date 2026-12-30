import { findPaintCode, type TerrainNode, type WallNode, type WorldNode } from "@/rules/world3d/nodes";
import type { WorldMoveMode } from "@/rules/world3d/path";
import type { Vec3Mm } from "@/rules/world3d/units";

/// Осторонь будь-якого шаблону: кожна ділянка — острів, тож обхідної дороги немає.
const X = 100_000;
const SIDE = 8;
const buildGround = (id: string, at: Vec3Mm, findHeight: (column: number) => number): TerrainNode => {
  const heights = Array.from({ length: (SIDE + 1) ** 2 }, (_, index) => findHeight(index % (SIDE + 1)));
  return { id, kind: "terrain", at, yaw: 0, cell: 1000, columns: SIDE, rows: SIDE, heights, paint: findPaintCode("grass").repeat(SIDE * SIDE) };
};
const buildSeam = (id: string, z: number, step: number) => [buildGround(`${id}-low`, [X, 0, z], () => 0), buildGround(`${id}-high`, [X + SIDE * 1000, 0, z], () => step)];
const buildSlope = (id: string, z: number, tilt: number) => [buildGround(id, [X, 0, z], (column) => Math.round(Math.min(4, Math.max(0, column - 2)) * tilt * 1000))];

const slab = (id: string, at: Vec3Mm, size: Vec3Mm): WorldNode => ({ id, kind: "slab", at, yaw: 0, size, material: "planks", holes: [] });
const wall = (id: string, at: Vec3Mm, length: number, yaw = 0, openings: WallNode["openings"] = []): WorldNode => ({ id, kind: "wall", at, yaw, size: [length, 3000, 300], material: "fieldstone", openings });
/// Глуха кімната 4×4 м з низькою стелею й одним входом; перед входом — ґанок.
const buildRoom = (id: string, z: number, { ceiling, door }: { ceiling: number; door: WallNode["openings"][number] }) => [
  slab(`${id}-floor`, [X + 4000, 0, z], [12_000, 300, 4600]),
  slab(`${id}-ceiling`, [X + 7850, 3400, z], [4600, 3400 - ceiling, 4600]),
  wall(`${id}-front`, [X + 5700, 0, z], 4600, 90, [door]),
  wall(`${id}-back`, [X + 10_000, 0, z], 4600, 90),
  wall(`${id}-left`, [X + 7850, 0, z - 2150], 4000),
  wall(`${id}-right`, [X + 7850, 0, z + 2150], 4000),
];
const arch = (width: number) => ({ id: "way", kind: "arch" as const, at: 0, width, height: 2900, sill: 0 });

export const TIGHT_NODES: WorldNode[] = [
  ...buildSeam("seam-flat", 0, 0),
  ...buildSeam("seam-step", 20_000, 400),
  ...buildSeam("seam-cliff", 40_000, 2000),
  ...buildSlope("slope-soft", 60_000, 0.6),
  ...buildSlope("slope-steep", 80_000, 1.5),
  ...buildSlope("slope-edge", 240_000, 1.06),
  ...buildSlope("slope-shore", 260_000, 1.5),
  { id: "shore-lake", kind: "water", at: [X + 4000, 2500, 264_000], yaw: 0, size: [8000, 2500, 8000], style: "still" },
  ...buildRoom("cave", 104_000, { ceiling: 2200, door: arch(2000) }),
  ...buildRoom("crawl", 124_000, { ceiling: 1500, door: arch(2000) }),
  ...buildRoom("gap", 144_000, { ceiling: 3000, door: arch(700) }),
  ...buildRoom("doorway", 164_000, { ceiling: 3000, door: arch(1000) }),
  ...buildRoom("locked", 184_000, { ceiling: 3000, door: { ...arch(1200), kind: "door" } }),
  ...buildRoom("windowed", 204_000, { ceiling: 3000, door: { ...arch(1200), kind: "window", height: 1400, sill: 900 } }),
  buildGround("parking", [X, 0, 220_000], () => 0),
];

export type TightWay = { name: string; from: Vec3Mm; goal: Vec3Mm; size: "MEDIUM" | "LARGE"; mode: WorldMoveMode | null; modeAtTable?: WorldMoveMode };
const seam = (z: number, step: number) => ({ from: [X + 4000, 0, z + 4000] as Vec3Mm, goal: [X + 12_000, step, z + 4000] as Vec3Mm, size: "MEDIUM" as const });
const slope = (z: number, top: number) => ({ from: [X + 1000, 0, z + 4000] as Vec3Mm, goal: [X + 7000, top, z + 4000] as Vec3Mm, size: "MEDIUM" as const });
const room = (z: number, size: TightWay["size"] = "MEDIUM") => ({ from: [X + 2000, 0, z] as Vec3Mm, goal: [X + 7800, 0, z] as Vec3Mm, size });

/// Острів, де інший ходок нікому не заважає; кожному своє місце.
export const PARKING: Record<TightWay["size"], Vec3Mm> = { MEDIUM: [X + 2000, 0, 224_000], LARGE: [X + 6000, 0, 224_000] };

/// mode — чим туди потрапляють; null — ніяк.
export const TIGHT_WAYS: readonly TightWay[] = [
  { name: "рівний стик двох ділянок", ...seam(0, 0), mode: "walk" },
  { name: "великий через рівний стик", ...seam(0, 0), size: "LARGE", mode: "walk" },
  { name: "сходинка 40 см на стику", ...seam(20_000, 400), mode: "walk" },
  { name: "уступ 2 м на стику", ...seam(40_000, 2000), mode: "climb" },
  { name: "положистий схил", ...slope(60_000, 2400), mode: "walk" },
  { name: "крутий схил, на якому не встояти", ...slope(80_000, 6000), mode: "climb" },
  { name: "великий крутим схилом", ...slope(80_000, 6000), size: "LARGE", mode: "climb" },
  { name: "схил, ледь крутіший за прохідний", ...slope(240_000, 4240), mode: "climb" },
  { name: "з води на крутий берег", ...slope(260_000, 6000), from: [X + 1000, 1200, 264_000], mode: "climb" },
  { name: "середній у низькій печері", ...room(104_000), mode: "walk" },
  { name: "великий у низькій печері", ...room(104_000, "LARGE"), mode: null },
  { name: "середній у лазі 1,5 м", ...room(124_000), mode: null },
  { name: "щілина 0,7 м", ...room(144_000), mode: null },
  { name: "двері 1 м", ...room(164_000), mode: "walk" },
  { name: "великий у дверях 1 м", ...room(164_000, "LARGE"), mode: null },
  /// За столом незамкнені двері відчиняє сам той, хто йде.
  { name: "зачинені двері", ...room(184_000), mode: null, modeAtTable: "walk" },
  { name: "вікно", ...room(204_000), mode: null },
  { name: "на пласку покрівлю", ...room(204_000), goal: [X + 7800, 3400, 204_000], mode: "climb" },
];
