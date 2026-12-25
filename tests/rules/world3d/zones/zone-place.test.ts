import { describe, expect, it } from "vitest";
import { findActorBody } from "@/rules/world3d/actor-body";
import { findPaintCode, type WorldNode } from "@/rules/world3d/nodes";
import { buildWorldSpace } from "@/rules/world3d/space";
import { buildWallVolume, findWall } from "@/rules/world3d/spells/wall-forms";
import { toMm, type Vec3Mm } from "@/rules/world3d/units";
import { findPlaceTrouble, type ZonePlacing } from "@/rules/world3d/zone-place";
import type { ZoneShape } from "@/rules/world3d/zone-space";

const slab = (id: string, at: Vec3Mm, size: Vec3Mm): WorldNode => ({ id, kind: "slab", at, yaw: 0, size, material: "planks", holes: [] });
/// Підлога 30×30 м, глуха стіна на z = 3 м від x = -4 до 4 м.
const space = buildWorldSpace([slab("floor", [0, 0, 0], [30_000, 300, 30_000]), slab("wall", [0, 9000, 3000], [8000, 9000, 300])]);
const caster = { at: [0, 0, 0] as Vec3Mm, size: "MEDIUM" as const };
const SHAPES = {
  "spike-growth": { shape: "cylinder", sizeFeet: 20, heightFeet: 5 },
  "fog-cloud": { shape: "sphere", sizeFeet: 20 },
  moonbeam: { shape: "cylinder", sizeFeet: 5, heightFeet: 40 },
  "gust-of-wind": { shape: "line", sizeFeet: 60, widthFeet: 10, yaw: 0, pitch: 0 },
} as const;
const placeAt = (spell: keyof typeof SHAPES, origin: Vec3Mm, by: ZonePlacing["caster"] = caster): ZonePlacing => ({ ruleset: "RULES_2014", spell, caster: by, volume: { ...SHAPES[spell], origin } });
const find = (zone: ZonePlacing, zones: readonly ZoneShape[] = []) => findPlaceTrouble(zone, space, zones)?.kind ?? null;
const buildWall = (spell: string, points: Vec3Mm[]) => buildWallVolume(findWall("RULES_2014", spell)!.forms[0], points);

describe("де зона не стає", () => {
  it("відкрита підлога годиться, за глухою стіною лінії немає", () => {
    expect(find(placeAt("spike-growth", [0, 0, -8000]))).toBeNull();
    expect(find(placeAt("spike-growth", [0, 0, 8000]))).toBe("line");
    expect(find(placeAt("fog-cloud", [0, 0, 8000]))).toBe("line");
  });

  it("наземна вимагає опори, хмара тримається й у повітрі", () => {
    expect(find(placeAt("spike-growth", [0, 5000, -8000]))).toBe("ground");
    expect(find(placeAt("fog-cloud", [0, 5000, -8000]))).toBeNull();
  });

  it("під землею й за краєм світу не стає нічого", () => {
    for (const spell of ["spike-growth", "fog-cloud"] as const) for (const origin of [[0, -5000, -8000], [0, 0, -20_000]] as Vec3Mm[]) expect(find(placeAt(spell, origin))).toBe("world");
  });

  it("над урвищем і кручею, де не встояти, світ не закінчується", () => {
    const heights = Array.from({ length: 81 }, (_, index) => (index % 9 > 4 ? 4000 : 0));
    const cliff = buildWorldSpace([{ id: "cliff", kind: "terrain", at: [-4000, 0, -12_000], yaw: 0, cell: 1000, columns: 8, rows: 8, heights, paint: findPaintCode("grass").repeat(64) }]);
    const findAt = (y: number) => findPlaceTrouble(placeAt("fog-cloud", [500, y, -8000], { at: [-3000, 0, -8000], size: "MEDIUM" }), cliff, [])?.kind ?? null;
    expect(cliff.findSurfaceNear([500, 2000, -8000], 4000)).toBeNull();
    expect([findAt(6000), findAt(-5000)]).toEqual([null, "world"]);
  });

  it("над безоднею між берегами світ не закінчується, а край у нього — справжній край підлог і землі", () => {
    const turned: WorldNode = { id: "turned", kind: "slab", at: [0, 0, -8000], yaw: 90, size: [8000, 300, 2000], material: "planks", holes: [] };
    const terrain: WorldNode = { id: "land", kind: "terrain", at: [6000, 0, -2000], yaw: 0, cell: 1000, columns: 4, rows: 4, heights: Array(25).fill(0), paint: findPaintCode("grass").repeat(16) };
    const disk: WorldNode = { id: "disk", kind: "slab", at: [0, 0, 8000], yaw: 45, size: [4000, 300, 4000], material: "planks", holes: [], isRound: true };
    const split = buildWorldSpace([slab("near", [0, 0, 0], [4000, 300, 4000]), turned, disk, terrain, { id: "rail", kind: "wall", at: [0, 0, -14_000], yaw: 0, size: [2000, 900, 100], material: "planks", openings: [], top: "rail" }]);
    const floors = ([[0, -3000], [8000, -8000], [0, -11_900], [0, -12_100], [-1900, -8000], [-2100, -8000], [9900, 0], [10_100, 0], [0, 2100], [0, 9900], [1900, 9900], [0, 10_100]] as const).map(([x, z]) => split.findLowestFloor(x, z));
    expect(floors).toEqual([-Infinity, -Infinity, 0, Infinity, -Infinity, Infinity, 0, Infinity, -Infinity, 0, -Infinity, Infinity]);
    const findOver = (spell: "fog-cloud" | "spike-growth", x: number) => findPlaceTrouble(placeAt(spell, [x, 0, -3000], { at: [0, 0, -1000], size: "MEDIUM" }), split, [])?.kind ?? null;
    expect([findOver("fog-cloud", 0), findOver("spike-growth", 0), findOver("fog-cloud", -3000)]).toEqual([null, "ground", "world"]);
  });

  it("дальність рахується від краю тіла, з межею заклинання в поясненні", () => {
    expect(findPlaceTrouble(placeAt("moonbeam", [0, 0, -toMm(120)]), space, [])).not.toMatchObject({ kind: "range" });
    expect(findPlaceTrouble(placeAt("moonbeam", [0, 0, -toMm(130)]), space, [])).toEqual({ kind: "range", text: "Задалеко: дальність 120 фт" });
  });

  it("зона «від себе» починається біля самого тіла, хоч би якого розміру воно було", () => {
    for (const size of ["TINY", "SMALL", "MEDIUM", "LARGE", "HUGE", "GARGANTUAN"] as const) {
      const { height, radius } = findActorBody(size);
      const face: Vec3Mm = [0, Math.round(height * 0.7), radius];
      expect(find(placeAt("gust-of-wind", face, { at: [0, 0, 0], size })), size).toBeNull();
    }
    expect(find(placeAt("gust-of-wind", [0, 1000, 6000]))).toBe("range");
  });

  it("стіні досить чистої дороги до будь-якого місця основи, але вся вона має бути на землі", () => {
    const place = (points: Vec3Mm[], spell = "wall-of-fire") => find({ ruleset: "RULES_2014", spell, caster, volume: buildWall(spell, points) });
    expect(place([[-3000, 0, 5000], [3000, 0, 5000]])).toBe("line");
    expect(place([[0, 0, 5000], [12_000, 0, 1000]])).toBeNull();
    expect(place([[0, 0, -8000], [0, 4000, -12_000]])).toBe("ground");
  });

  it("силова стіна спиняє лінію, а вогняна й туман — ні", () => {
    const zone = (spell: string): ZoneShape => ({ spell, ruleset: "RULES_2014", volume: buildWall(spell, [[-8000, 0, -4000], [8000, 0, -4000]]) });
    expect(find(placeAt("moonbeam", [0, 0, -8000]), [zone("wall-of-force")])).toBe("line");
    expect(find(placeAt("moonbeam", [0, 0, -8000]), [zone("wall-of-fire")])).toBeNull();
  });
});
