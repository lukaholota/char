import { describe, expect, it } from "vitest";
import type { WallLine } from "@/rules/game-walls";
import type { FlatPoint } from "@/rules/world3d/edit/outline";
import { buildPathWalls } from "@/rules/world3d/flat-scene/build-walls";
import type { FlatPlace } from "@/rules/world3d/flat-scene/scene";
import { buildWallPaths } from "@/rules/world3d/flat-scene/wall-paths";
import type { WallNode } from "@/rules/world3d/nodes";
import { isWallWhole, parseWorldNode } from "@/rules/world3d/parse";
import { rotateFlat } from "@/rules/world3d/units";
import { createIds } from "../edit/helpers";

const STYLE = { height: 3000, thickness: 300, material: "ashlar", trim: "none" } as const;
const draw = (kind: WallLine["kind"], ...points: FlatPoint[]) => ({ line: { kind, isOpen: false, lock: "none", isCurtained: false, points: [] } as WallLine, points });
const build = (lines: ReturnType<typeof draw>[], place: FlatPlace = "dungeon") => buildPathWalls(buildWallPaths(lines).paths, place, STYLE, createIds());
const listEnds = ({ at, yaw, openings }: WallNode) => openings.map((opening) => [-1, 1].map((end) => Math.round(at[0] + rotateFlat(opening.at + (end * opening.width) / 2, 0, yaw).x)));

describe("стіни з намальованих ліній", () => {
  it("двері між двома шматками стіни стають отвором в одній стіні, від краю до краю", () => {
    const { walls } = build([draw("wall", [-6000, 0], [-500, 0]), draw("door", [-500, 0], [700, 0]), draw("wall", [700, 0], [6000, 0])]);
    expect(walls).toHaveLength(1);
    expect(walls[0].size[0]).toBe(12_000);
    expect(listEnds(walls[0])).toEqual([[-500, 700]]);
  });

  it("щілина до 200 мм між стіною й дверима зникає, більша лишається", () => {
    const join = (gap: number) => build([draw("wall", [-6000, 0], [-500 - gap, 60]), draw("door", [-500, 0], [700, 0])]).walls.length;
    expect(join(150)).toBe(1);
    expect(join(400)).toBe(2);
  });

  it("стіна, що не дістала до чужої, упирається в неї", () => {
    const { paths } = buildWallPaths([draw("wall", [-5000, 0], [5000, 0]), draw("wall", [1000, 150], [1000, 4000])]);
    expect(paths.flatMap(({ points }) => points)).toContainEqual([1000, 0]);
  });

  it("на розвилці далі йде найпряміша стіна", () => {
    const { paths } = buildWallPaths([draw("wall", [-5000, 0], [0, 0]), draw("wall", [0, 0], [0, 4000]), draw("wall", [0, 0], [5000, 300])]);
    expect(paths).toHaveLength(2);
    expect(paths.find(({ points }) => points.length === 3)?.points.map(([x]) => Math.abs(x)).sort()).toEqual([0, 5000, 5000]);
  });

  it("стіни, складені майже вдвоє, не зливаються", () => {
    expect(buildWallPaths([draw("wall", [5000, 0], [0, 0]), draw("wall", [0, 0], [5000, 900])]).paths).toHaveLength(2);
  });

  it("обвід замикається, навіть коли його почато посеред стіни", () => {
    const { walls } = build([draw("wall", [0, -3000], [4000, -3000], [4000, 3000], [-4000, 3000], [-4000, -3000], [0, -3000])]);
    expect(walls).toHaveLength(4);
  });

  it("тремтіння руки зникає, а в печері зникає й дрібний злам", () => {
    const wavy = draw("wall", [0, 0], [2000, 30], [4000, 100], [6000, 0]);
    expect(build([wavy], "cave").walls).toHaveLength(1);
    expect(build([wavy], "dungeon").walls.length).toBeGreaterThan(1);
    expect(build([draw("wall", [0, 0], [3000, 60], [6000, 0])], "dungeon").walls).toHaveLength(1);
  });

  /// Ріг належить одній зі стін: якщо не цій, між рогом і дверима ще й стовпчик.
  it.each([1, -1].flatMap((side) => [[side, "від рогу", [302, 1524], [302, 1202], [302, 1152]], [side, "до рогу", [150, 1524], [150, 1200], [150, 1000]]] as const))("двері біля рогу відступають на товщину сусідньої стіни, а прохід лишається (бік %d, намальовано %s)", (side, order, wide, usual, narrow) => {
    const draft = (width: number) => [draw("door", [0, 0], [side * width, 0]), draw("wall", [0, 0], [0, 5000]), draw("wall", [side * width, 0], [side * 6000, 0])];
    const cut = (width: number) => listEnds(build(order === "від рогу" ? draft(width) : draft(width).reverse()).walls.find(({ openings }) => openings.length)!)[0].map((x) => x * side).sort((a, b) => a - b);
    expect([1524, 1200, 762].map(cut)).toEqual([wide, usual, narrow]);
  });

  it.each([[-200, 200, [-425, 425]], [5300, 5700, [4998, 5848]], [-5700, -5300, [-5848, -4998]]])("двері, завузькі для героя, ширшають у своїй стіні: %d…%d", (from, to, ends) => {
    const { walls, narrow } = build([draw("wall", [-6000, 0], [from, 0]), draw("door", [from, 0], [to, 0]), draw("wall", [to, 0], [6000, 0])]);
    expect(narrow).toBe(0);
    expect(listEnds(walls[0])).toEqual([ends]);
  });

  it("де прохід на 850 не вміщується, лишається стіна й рядок у переліку, а вікно — ні", () => {
    const between = (kind: "door" | "window", width: number) => build([draw(kind, [0, 0], [width, 0]), draw("wall", [0, 0], [0, 5000]), draw("wall", [width, 0], [width, 5000])]);
    expect(between("door", 1290)).toMatchObject({ narrow: 1, crowded: 0 });
    expect(between("door", 1310).narrow).toBe(0);
    expect(between("window", 1290).narrow).toBe(0);
  });

  it("широкий проїзд вищий за двері, але перемичка лишається", () => {
    const cut = (width: number, height = 5000) => buildPathWalls(buildWallPaths([draw("wall", [-9000, 0], [0, 0]), draw("door", [0, 0], [width, 0]), draw("wall", [width, 0], [9000, 0])]).paths, "building", { ...STYLE, height }, createIds()).walls[0].openings[0].height;
    expect(cut(3000)).toBeGreaterThan(cut(1200));
    expect(cut(3000, 2400)).toBe(2100);
  });

  it("задовга стіна ділиться поза дверима", () => {
    const { walls } = build([draw("wall", [-100_000, 0], [-600, 0]), draw("door", [-600, 0], [600, 0]), draw("wall", [600, 0], [100_000, 0])]);
    expect(walls.length).toBe(2);
    expect(walls.every((wall) => wall.size[0] <= 120_000 && isWallWhole(wall))).toBe(true);
    expect(walls.flatMap(({ openings }) => openings)).toHaveLength(1);
  });

  it("тринадцять вікон в одній стіні вміщуються у дві", () => {
    const lines = Array.from({ length: 13 }, (_, index) => [draw("window", [index * 3000, 0], [index * 3000 + 1000, 0]), draw("wall", [index * 3000 + 1000, 0], [index * 3000 + 3000, 0])]).flat();
    const { walls, narrow } = build(lines);
    expect(walls).toHaveLength(2);
    expect(narrow).toBe(0);
    expect(walls.reduce((sum, { openings }) => sum + openings.length, 0)).toBe(13);
  });

  it("тринадцять вікон упритул теж ділять стіну навпіл, і жодне не зникає", () => {
    const { walls, crowded } = build(Array.from({ length: 13 }, (_, index) => draw("window", [index * 1500, 0], [index * 1500 + 1500, 0])));
    expect(walls).toHaveLength(2);
    expect(crowded).toBe(0);
    expect(walls.every(isWallWhole)).toBe(true);
    expect(walls.flatMap(({ openings }) => openings)).toHaveLength(13);
  });

  it.each([
    ["двоє дверей у коридорі на 10 футів", ["door", "door"], 1524],
    ["три вікна поспіль", ["window", "window", "window"], 1000],
    ["вікно, двері, вікно", ["window", "door", "window"], 1200],
    ["вузькі двері між широкими вікнами", ["window", "door", "window"], 1050],
  ] as const)("%s: усі отвори на місці, крізь двері можна пройти", (_, kinds, width) => {
    const row = kinds.map((kind, index) => draw(kind, [index * width, 0], [(index + 1) * width, 0]));
    const sides = [draw("wall", [0, -4000], [0, 0]), draw("wall", [kinds.length * width, -4000], [kinds.length * width, 0])];
    for (const lines of [row, [...row, ...sides]]) {
      const { walls, narrow, crowded } = build(lines);
      const openings = walls.flatMap((wall) => wall.openings);
      expect([narrow, crowded]).toEqual([0, 0]);
      expect(openings.map(({ kind }) => kind).sort()).toEqual([...kinds].sort());
      expect(openings.filter(({ kind }) => kind === "door").every((door) => door.width >= 900)).toBe(true);
      expect(walls.every(isWallWhole)).toBe(true);
    }
  });

  it("де справді немає місця, вікно поступається дверям і лічиться окремо від завузьких", () => {
    const row = (["window", "door", "window"] as const).map((kind, index) => draw(kind, [index * 700, 0], [index * 700 + 700, 0]));
    const { walls, narrow, crowded } = build(row);
    expect(walls.flatMap(({ openings }) => openings).map(({ kind }) => kind)).toContain("door");
    expect(narrow).toBe(0);
    expect(crowded).toBeGreaterThan(0);
    expect(walls.every(isWallWhole)).toBe(true);
  });

  it("брама на 45 м стає трьома, кожна в межах світу", () => {
    const { walls, narrow, crowded } = build([draw("wall", [-5000, 0], [0, 0]), draw("door", [0, 0], [45_000, 0]), draw("wall", [45_000, 0], [50_000, 0])]);
    const gates = walls.flatMap(({ openings }) => openings);
    expect([gates.length, narrow, crowded]).toEqual([3, 0, 0]);
    expect(gates.reduce((sum, { width }) => sum + width, 0)).toBeGreaterThan(44_500);
    expect(walls.every((wall) => parseWorldNode(wall))).toBe(true);
  });

  it("обвід, намальований двічі, — одна стіна, з якої б точки й у який бік його не вели", () => {
    const box: FlatPoint[] = [[0, 0], [6000, 0], [6000, 4000], [0, 4000]];
    const around = (start: number, list = box) => [...list.slice(start), ...list.slice(0, start), list[start]];
    const { walls } = build([draw("wall", ...around(0)), draw("wall", ...around(2, [...box].reverse()))]);
    expect(walls).toHaveLength(4);
  });

  it("стіна поверх таких самих дверей їх не закладає", () => {
    const { walls } = build([draw("wall", [-4000, 0], [0, 0]), draw("wall", [0, 0], [1200, 0]), draw("door", [1200, 0], [0, 0]), draw("wall", [1200, 0], [5000, 0])]);
    expect(walls).toHaveLength(1);
    expect(walls[0].openings).toHaveLength(1);
  });

  it("точка замість стіни пропускається й рахується", () => {
    expect(buildWallPaths([draw("wall", [0, 0], [20, 0]), draw("wall", [0, 0], [5000, 0])])).toMatchObject({ tooShort: { walls: 1, openings: 0 }, paths: [{ isClosed: false }] });
  });
});
