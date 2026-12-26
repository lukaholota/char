import { describe, expect, it } from "vitest";
import { readGround } from "@/components/games/world3d/build-terrain";
import { buildCaveWalls, findCaveLedge, listCaveBoxes } from "@/components/games/world3d/draw-cave-walls";
import { buildCliffs } from "@/components/games/world3d/draw-cliffs";
import { findBedLevel, readBed, readLedge } from "@/components/games/world3d/rock-beds";
import type { CutNode, RoofNode } from "@/rules/world3d/nodes";
import { buildSaltWorld } from "@/rules/world3d/templates/salt";
import { findVaultHeight } from "@/rules/world3d/vault-shape";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";

/// Круча вздовж осі x: зліва дно, справа на шість метрів вище.
const terrains = buildTerrainTiles({ corner: [-16_000, 0, -16_000], tiles: [1, 1], side: 32, cell: 1000, findHeight: (x) => (x < 0 ? 0 : 6000), findPaint: () => "gravel" });
const vault: RoofNode = { id: "hall", kind: "roof", shape: "vault", at: [0, 0, -8000], yaw: 0, size: [30_000, 9000, 14_000], pitch: 0, material: "stone" };
const ground = readGround(terrains);
const caves = listCaveBoxes([vault]);
const listPoints = (geometry: ReturnType<typeof buildCaveWalls>) => {
  const spots = geometry?.getAttribute("position").array ?? [];
  return Array.from({ length: spots.length / 3 }, (_, at) => [spots[at * 3], spots[at * 3 + 1], spots[at * 3 + 2]] as const);
};
const countTriangles = (geometry: ReturnType<typeof buildCaveWalls>) => (geometry?.index?.count ?? 0) / 3;

describe("печерні стіни", () => {
  it("вкривають кручу лише під склепінням, а просто неба її малюють скелі", () => {
    const walls = listPoints(buildCaveWalls(ground, terrains, caves));
    const cliffs = listPoints(buildCliffs({ ...ground, cuts: [...ground.cuts, ...caves] }, terrains));
    expect(walls.length).toBeGreaterThan(500);
    expect(Math.max(...walls.map(([, , z]) => z))).toBeLessThan(1.5);
    expect(cliffs.filter(([, , z]) => z > 1).length).toBeGreaterThan(100);
    expect(cliffs.filter(([, , z]) => z < -2 && z > -14)).toHaveLength(0);
  });
  it("без склепіння не ростуть, і в прорізі, який вирізав майстер, теж", () => {
    const cut: CutNode = { id: "door", kind: "cut", at: [0, -1000, -8000], yaw: 0, size: [6000, 9000, 4000] };
    const opened = listPoints(buildCaveWalls({ ...ground, cuts: [cut] }, terrains, caves));
    expect(buildCaveWalls(ground, terrains, [])).toBeNull();
    expect(opened.length).toBeGreaterThan(300);
    expect(opened.filter(([, y, z]) => y > 0.5 && y < 6 && z > -9 && z < -7)).toHaveLength(0);
  });
  it("не відходять від скелі, з якою стикаються правила, далі ніж на 0,85 м", () => {
    const { nodes } = buildSaltWorld();
    const salt = readGround(nodes);
    const points = listPoints(buildCaveWalls(salt, salt.terrains, listCaveBoxes(nodes)));
    const around = Array.from({ length: 48 }, (_, at) => (at * Math.PI) / 24).flatMap((turn) => [0, 0.2, 0.4, 0.6, 0.75, 0.87].map((away) => [Math.cos(turn) * away, Math.sin(turn) * away]));
    const strays = points.filter((_, at) => at % 5 === 0).filter(([x, y, z]) => {
      const near = around.map(([dx, dz]) => salt.findHeight(x + dx, z + dz) ?? 0);
      return y > Math.max(...near) + 0.03 || y < Math.min(...near) - 0.03;
    });
    expect(points.length).toBeGreaterThan(5000);
    expect(points.flat().every(Number.isFinite)).toBe(true);
    expect(strays).toHaveLength(0);
  });
  it("скеля над склепінням не звисає крізь стелю в залу", () => {
    const { nodes } = buildSaltWorld();
    const salt = readGround(nodes);
    const vaults = nodes.filter((node): node is RoofNode => node.kind === "roof" && node.shape === "vault");
    const cliffs = listPoints(buildCliffs({ ...salt, cuts: [...salt.cuts, ...listCaveBoxes(nodes)] }));
    const hanging = cliffs.filter(([x, y, z]) => y > (salt.findHeight(x, z) ?? y) + 0.05 && vaults.some((lid) => {
      const [dx, dz] = [x * 1000 - lid.at[0], z * 1000 - lid.at[2]];
      return Math.abs(dx) < lid.size[0] / 2 - 300 && Math.abs(dz) < lid.size[2] / 2 - 300 && y * 1000 < lid.at[1] + findVaultHeight(lid, dx, dz);
    }));
    expect(cliffs.length).toBeGreaterThan(0);
    expect(hanging).toHaveLength(0);
  });
  it("темніші в нішах, ніж на виступах, а біля підлоги тон той самий", () => {
    const walls = buildCaveWalls(ground, terrains, caves);
    const shade = walls!.getAttribute("shade");
    const tones = listPoints(walls).map(([, y], at) => ({ y, tone: shade.getX(at) }));
    expect(Math.min(...tones.map(({ tone }) => tone))).toBeLessThan(-0.3);
    expect(Math.max(...tones.map(({ tone }) => tone))).toBeGreaterThan(0.1);
    expect(tones.filter(({ y }) => y < 0.03).every(({ tone }) => Math.abs(tone) < 0.05)).toBe(true);
    expect(shade.getW(0)).toBe(1);
  });
  it("у легкому профілі удвічі дешевші", () => {
    expect(countTriangles(buildCaveWalls(ground, terrains, caves, true)) * 2).toBeLessThan(countTriangles(buildCaveWalls(ground, terrains, caves)));
  });
});

describe("пласти породи", () => {
  const levels = Array.from({ length: 4000 }, (_, at) => at * 0.05 - 100);
  it("мають різну товщину: у стіні 0,4–2,3 м, у склепінні 0,15–0,85 м", () => {
    const [walls, vaults] = [readBed, readLedge].map((read) => levels.map((level) => read(level)));
    for (const [beds, least, most] of [[walls, 0.4, 2.31], [vaults, 0.15, 0.86]] as const) {
      const thick = beds.map((bed) => bed.thick);
      expect(Math.min(...thick)).toBeGreaterThanOrEqual(least - 0.01);
      expect(Math.max(...thick)).toBeLessThanOrEqual(most);
      expect(Math.max(...thick) / Math.min(...thick)).toBeGreaterThan(2.5);
      expect(beds.every(({ above, thick: whole }) => above >= -1e-9 && above <= whole + 1e-9)).toBe(true);
    }
  });
  it("ідуть похило й ламаються: рівний шов, довший за два метри, читався б кладкою", () => {
    const spots = Array.from({ length: 200 }, (_, at) => at * 0.4 - 40);
    for (const place of [(along: number) => [along, 3, -7], (along: number) => [5, 3, along]] as const) {
      const drops = spots.map((along) => findBedLevel(...(place(along + 2) as [number, number, number])) - findBedLevel(...(place(along) as [number, number, number])));
      expect(drops.filter((drop) => Math.abs(drop) < 0.1).length / drops.length).toBeLessThan(0.25);
      expect(Math.min(...drops)).toBeLessThan(-0.2);
      expect(Math.max(...drops)).toBeGreaterThan(0.2);
    }
  });
  it("виступають зі стіни нерівно, та не далі за 0,8 м", () => {
    const reach = levels.map((level) => findCaveLedge(level * 0.3, level % 7, level * 0.17, level > 0));
    expect(Math.min(...reach)).toBeGreaterThan(0);
    expect(Math.max(...reach)).toBeLessThan(0.8);
    expect(Math.max(...reach) - Math.min(...reach)).toBeGreaterThan(0.35);
  });
  it("на кожних п'ятнадцяти метрах стіни мають велику нішу й великий виступ", () => {
    const findMiddle = (along: number, from: number) => Array.from({ length: 30 }, (_, row) => findCaveLedge(along, row * 0.2, from, false)).reduce((sum, value) => sum + value) / 30;
    for (const from of [-40, -7, 12, 31]) {
      const middles = Array.from({ length: 30 }, (_, at) => findMiddle(from + at * 0.5, from));
      expect(Math.max(...middles) - Math.min(...middles)).toBeGreaterThan(0.25);
    }
  });
});
