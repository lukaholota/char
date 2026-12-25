import { describe, expect, it } from "vitest";
import type { RoofNode } from "@/rules/world3d/nodes";
import { buildRoofSlopes, listSlopeCorners } from "@/rules/world3d/roof-shape";
import { BLOCKS_SIGHT } from "@/rules/world3d/solids";
import { buildWorldSpace } from "@/rules/world3d/space";
import { placeLocal, type Vec3Mm } from "@/rules/world3d/units";

const buildRoof = (shape: RoofNode["shape"], size: Vec3Mm = [10_000, 2000, 6000], yaw = 0): RoofNode => ({ id: "roof", kind: "roof", at: [0, 3000, 0], yaw, size, material: "slate", shape });
const readCorners = (roof: RoofNode) => buildRoofSlopes(roof).map((slope) => listSlopeCorners(slope).map((corner) => corner.map((mm) => Math.round(mm) + 0)));
const findTop = (roof: RoofNode, x: number, z: number) => {
  const [worldX, , worldZ] = placeLocal(roof.at, roof.yaw, [x, 0, z]);
  const tops = buildWorldSpace([roof]).listSurfaces(worldX, worldZ).map(({ y }) => Math.round(y) - roof.at[1]);
  return tops.length === 1 ? tops[0] : tops;
};

describe("форма даху", () => {
  it("вальма має два трапецієві й два трикутні схили однакової крутості", () => {
    expect(readCorners(buildRoof("hip"))).toEqual([
      [[-5000, 0, -3000], [5000, 0, -3000], [2000, 2000, 0], [-2000, 2000, 0]],
      [[5000, 0, 3000], [-5000, 0, 3000], [-2000, 2000, 0], [2000, 2000, 0]],
      [[-5000, 0, 3000], [-5000, 0, -3000], [-2000, 2000, 0], [-2000, 2000, 0]],
      [[5000, 0, -3000], [5000, 0, 3000], [2000, 2000, 0], [2000, 2000, 0]],
    ]);
  });

  it("над квадратом усі чотири схили сходяться в одній вершині, а над глибшим за ширину домом хребет іде вздовж глибини", () => {
    for (const slope of readCorners(buildRoof("hip", [6000, 2000, 6000]))) expect(slope.slice(2)).toEqual([[0, 2000, 0], [0, 2000, 0]]);
    const ridge = readCorners(buildRoof("hip", [6000, 2000, 10_000])).flatMap((slope) => slope.slice(2));
    expect(new Set(ridge.map(([x, , z]) => `${x}:${z}`))).toEqual(new Set(["0:-2000", "0:2000"]));
  });

  it("двосхилий і односхилий лишаються прямокутними", () => {
    expect(readCorners(buildRoof("gable"))).toEqual([
      [[-5000, 0, -3000], [5000, 0, -3000], [5000, 2000, 0], [-5000, 2000, 0]],
      [[5000, 0, 3000], [-5000, 0, 3000], [-5000, 2000, 0], [5000, 2000, 0]],
    ]);
    expect(readCorners(buildRoof("shed"))).toEqual([[[-5000, 0, -3000], [5000, 0, -3000], [5000, 2000, 3000], [-5000, 2000, 3000]]]);
  });
});

describe("тіло вальмового даху", () => {
  it.each([0, 30, 90, 217])("опора йде за найнижчим зі схилів без щілин на ребрах, поворот %i°", (yaw) => {
    const roof = buildRoof("hip", undefined, yaw);
    for (let x = -4900; x <= 4900; x += 350)
      for (let z = -2900; z <= 2900; z += 290) expect([x, z, findTop(roof, x, z)]).toEqual([x, z, Math.round((Math.min(3000 - Math.abs(z), 5000 - Math.abs(x)) * 2) / 3)]);
    for (const away of [0, 700, 1500, 2900]) for (const [sideX, sideZ] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) expect(findTop(roof, sideX * (2000 + away), sideZ * away)).toBe(Math.round(((3000 - away) * 2) / 3));
  });

  it("над торцем вальми видно й можна пролетіти, де двосхилий дах спиняв", () => {
    const [from, to]: Vec3Mm[] = [[4600, 4200, -8000], [4600, 4200, 8000]];
    const [hip, gable] = [buildWorldSpace([buildRoof("hip")]), buildWorldSpace([buildRoof("gable")])];
    expect([hip.isRayClear(from, to, BLOCKS_SIGHT), gable.isRayClear(from, to, BLOCKS_SIGHT)]).toEqual([true, false]);
    const body = { radius: 400, height: 1800 };
    expect([hip.isBodyClear([4600, 4000, 0], body), gable.isBodyClear([4600, 4000, 0], body)]).toEqual([true, false]);
  });

  it("промінь не прослизає ребром, а тіло не проходить крізь схил", () => {
    const space = buildWorldSpace([buildRoof("hip")]);
    for (const away of [300, 1500, 2700]) for (const side of [-1, 1]) {
      const spot = [side * (2000 + away), side * away] as const;
      expect(space.findRayHit([spot[0], 9000, spot[1]], [spot[0], 0, spot[1]])?.point[1]).toBeCloseTo(3000 + ((3000 - away) * 2) / 3, -1);
    }
    const body = { radius: 400, height: 1800 };
    expect(space.isBodyClear([3500, 2000, 0], body)).toBe(false);
    for (const [x, z] of [[2000, 0], [3500, 1500], [3500, -1500], [4300, 200], [-3000, 1900]]) {
      const surface = space.listSurfaces(x, z)[0];
      expect(space.isBodyClear([x, surface.y, z], body)).toBe(true);
    }
    expect(space.isBodyClear([4900, 3300, 3500], body)).toBe(true);
    expect(space.isBodyClear([5600, 2000, 0], body)).toBe(true);
  });
});

describe("склепіння печери", () => {
  const vault = buildRoof("vault", [16_000, 2400, 12_000], 30);
  const space = buildWorldSpace([vault]);
  const place = (x: number, y: number, z: number) => placeLocal(vault.at, vault.yaw, [x, y, z]);

  it("посередині вище, ніж біля краю, а під каменем тіло не застрягає", () => {
    const body = { radius: 400, height: 1800 };
    expect([space.isBodyClear(place(0, 300, 0), body), space.isBodyClear(place(7400, 300, 0), body)]).toEqual([true, false]);
    for (let x = -7800; x <= 7800; x += 600) expect(space.isBodyClear(place(x, -1900, 0), body)).toBe(true);
  });

  it("крізь нього не видно й не пролетіти, а стати на верх не можна", () => {
    for (const [x, z] of [[0, 0], [7900, 0], [2000, 5900], [-4000, 2000]]) expect(space.isRayClear(place(x, -1000, z), place(x, 5000, z), BLOCKS_SIGHT)).toBe(false);
    expect(space.isRayClear(place(-7000, -500, 0), place(7000, -500, 0), BLOCKS_SIGHT)).toBe(true);
    const [x, , z] = place(0, 0, 0);
    expect(space.listSurfaces(x, z)).toEqual([]);
  });
});
