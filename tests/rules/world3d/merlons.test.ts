import { describe, expect, it } from "vitest";
import { findAimLine, type AimSide } from "@/rules/world3d/combat/aim-line";
import { describeAim } from "@/rules/world3d/combat/aim-notes";
import { listMerlons, MERLON_HEIGHT_MM, MERLON_WIDTH_MM } from "@/rules/world3d/merlons";
import { EMPTY_RUNTIME, type WallNode } from "@/rules/world3d/nodes";
import { BLOCKS_EFFECT, BLOCKS_PAST_MERLONS, BLOCKS_SIGHT, buildSceneSolids } from "@/rules/world3d/solids";
import { buildWorldSpace } from "@/rules/world3d/space";
import type { Vec3Mm } from "@/rules/world3d/units";
import { findWallEnd, type WallCorner, type WallEnd } from "@/rules/world3d/wall-ends";
import { findPlaceTrouble } from "@/rules/world3d/zone-place";
import type { ZoneShape } from "@/rules/world3d/zone-space";
import { buildTestSlab, buildTestWall } from "./edit/helpers";

const TOP = 4000;
const buildRampart = (patch: Partial<WallNode> = {}) => buildTestWall("rampart", { size: [6000, TOP, 600], material: "ashlar", top: "crenels", ...patch });
const FLOOR = buildTestSlab("floor", { size: [40_000, 300, 40_000] });
const listSpots = (wall: WallNode, walls: readonly WallNode[]) => listMerlons(wall, [findWallEnd(wall, -1, walls), findWallEnd(wall, 1, walls)]).map(({ at }) => at);
/// Стрілець і ціль по різні боки муру, обоє на настилах при самому верху; x — навпроти чого вони стоять.
const PLATFORMS = ([-3000, 3000] as const).map((z) => buildTestSlab(`deck-${z}`, { at: [0, TOP - 700, z], size: [8000, 300, 4000] }));
const buildYard = (wall: WallNode) => buildWorldSpace([FLOOR, ...PLATFORMS, wall]);
const aimAcross = (wall: WallNode, x: number, size = "SMALL") => findAimLine(buildYard(wall), { at: [x, TOP - 700, -1200], size: "MEDIUM" }, { at: [x, TOP - 700, 1000], size }, []);

describe("зубці", () => {
  it("стоять рівним кроком від краю до краю", () => {
    expect(listMerlons(buildRampart(), ["open", "open"])).toEqual([-2550, -850, 850, 2550].map((at) => ({ at, scale: 1700 / 1500 })));
  });

  const buildCorner = (turn: 0 | 1): WallCorner => ({ reach: 300, width: 600, turn, until: TOP, outer: 1 });
  const listEnds = (): [WallEnd, WallEnd][] => {
    const kinds: WallEnd[] = ["open", "joined", buildCorner(0), buildCorner(1)];
    return kinds.flatMap((left) => kinds.map((right): [WallEnd, WallEnd] => [left, right]));
  };
  it.each([20, 224, 500, 749, 900, 1200, 1649, 1650, 1800])("на мурі %i мм камені справжнього розміру, не виходять за вільний край і не налазять один на одного", (length) => {
    for (const ends of listEnds()) {
      const stones = listMerlons({ size: [length, TOP, 600] }, ends).map(({ at, scale }) => ({ at, scale, from: at - (MERLON_WIDTH_MM * scale) / 2, to: at + (MERLON_WIDTH_MM * scale) / 2 }));
      stones.forEach(({ at, scale, from, to }, index) => {
        expect(scale).toBeGreaterThanOrEqual(0.5);
        expect(Math.abs(at)).toBeLessThanOrEqual(length / 2);
        const isOnCorner = Math.abs(at) === length / 2;
        if (!isOnCorner || at > 0) expect(from).toBeGreaterThanOrEqual(-length / 2);
        if (!isOnCorner || at < 0) expect(to).toBeLessThanOrEqual(length / 2);
        if (index) expect(from).toBeGreaterThan(stones[index - 1].to);
      });
    }
  });

  it("короткий мур має один камінь: посередині, а з рогом — на розі; вузькому за камінь не дістається жодного", () => {
    const list = (length: number, ends: [WallEnd, WallEnd]) => listMerlons({ size: [length, TOP, 600] }, ends);
    expect([20, 500, 900, 1200].map((length) => list(length, ["open", "open"]))).toEqual([[], [{ at: 0, scale: 5 / 9 }], [{ at: 0, scale: 1 }], [{ at: 0, scale: 1 }]]);
    expect([20, 500, 900].map((length) => list(length, [buildCorner(0), "open"]))).toEqual([[], [{ at: -250, scale: 1 }], [{ at: -450, scale: 1 }]]);
    expect(list(900, ["open", buildCorner(1)])).toEqual([]);
    expect(list(1800, ["open", "open"]).map(({ at }) => at)).toEqual([-450, 450]);
  });

  it("на розі двох мурів камінь один", () => {
    const [north, east] = [buildRampart({ id: "a", trim: "stone" }), buildRampart({ id: "b", trim: "stone", at: [3000, 0, 3000], yaw: 90 })];
    const walls = [north, east];
    const corners = buildSceneSolids(walls, EMPTY_RUNTIME).filter(({ at: [x, , z], topBack }) => topBack > TOP && Math.hypot(x - 3000, z) < 400);
    expect(corners).toHaveLength(1);
    expect(walls.map((wall) => listSpots(wall, walls).at(-1))).toEqual([3000, 1612.5]);
  });

  it("має їх лише зубчастий мур: рівний, зруйнований і поруччя — ні", () => {
    const countOver = (top: WallNode["top"]) => buildSceneSolids([buildRampart({ top })], EMPTY_RUNTIME).filter(({ topBack }) => topBack > TOP).length;
    expect([undefined, "flat", "broken", "rail", "crenels"].map((top) => countOver(top as WallNode["top"]))).toEqual([0, 0, 0, 0, 4]);
  });

  it("постріл крізь зубець закрито, у проміжку — ні, і причина саме в зубці", () => {
    const wall = buildRampart();
    expect(aimAcross(wall, 850)).toMatchObject({ cover: "total", isSeen: false, isBehindMerlon: true });
    expect(aimAcross(wall, 0)).toMatchObject({ isSeen: true, isBehindMerlon: false });
    expect(aimAcross(wall, 0).cover).not.toBe("total");
    expect(aimAcross(buildRampart({ top: "flat" }), 850).cover).not.toBe("total");
  });

  /// Настил нижчий за верх муру на drop; боєць — за 0,9 м від осі муру, ворог — у дворі.
  const aimFromYard = (top: WallNode["top"], drop: number, x: number, enemy: Vec3Mm) => {
    const space = buildWorldSpace([FLOOR, buildTestSlab("deck", { at: [0, TOP - drop, 2300], size: [8000, 300, 4000] }), buildRampart({ top })]);
    const [guard, foe]: AimSide[] = [{ at: [x, TOP - drop, 900], size: "MEDIUM" }, { at: enemy, size: "MEDIUM" }];
    return { atGuard: findAimLine(space, foe, guard, []), atFoe: findAimLine(space, guard, foe, []) };
  };
  it.each([
    ["у проміжку, ворог під муром", 900, 0, [0, 0, -6000], "threeQuarters", 5],
    ["у проміжку, ворог далі", 900, 0, [0, 0, -12_000], "half", 2],
    ["скраю зубця, ворог навскіс", 900, 850, [6850, 0, -12_000], "threeQuarters", 5],
    ["настил урівень із верхом муру, зубець по груди", 0, 850, [850, 0, -30_000], "half", 2],
  ] as const)("укриття бійця на мурі: %s", (_, drop, x, [ex, ey, ez], cover, bonus) => {
    const { atGuard } = aimFromYard("crenels", drop, x, [ex, ey, ez]);
    expect(atGuard).toMatchObject({ cover, isSeen: true });
    for (const ruleset of ["RULES_2014", "RULES_2024"] as const) {
      const range = { reachFeet: null, normalFeet: 150, longFeet: 600 };
      expect(describeAim({ ruleset, kind: "attack", isDexteritySave: false, range, line: atGuard, attacker: [], target: [], isFoeAdjacent: false })).toMatchObject({ reach: "ranged", coverBonus: bonus, disadvantages: [], warnings: [] });
    }
  });

  it("навскіс укриття збільшує саме зубець, а з проміжку бійцеві стріляти нічого не заважає", () => {
    expect(aimFromYard("flat", 900, 850, [6850, 0, -12_000]).atGuard.cover).toBe("half");
    expect(aimFromYard("flat", 0, 850, [850, 0, -30_000]).atGuard.cover).toBe("none");
    for (const away of [6000, 12_000, 30_000]) expect(aimFromYard("crenels", 900, 0, [0, 0, -away]).atFoe).toMatchObject({ cover: "none", isSeen: true });
  });

  it("за суцільним муром зубець не винен", () => {
    expect(findAimLine(buildYard(buildRampart()), { at: [850, 0, -3000], size: "MEDIUM" }, { at: [850, 0, 3000], size: "MEDIUM" }, [])).toMatchObject({ cover: "total", isBehindMerlon: false });
  });

  it("верхом муру ходять, як і ходили", () => {
    const [plain, crowned] = [buildYard(buildRampart({ top: "flat" })), buildYard(buildRampart())];
    for (let x = -2900; x <= 2900; x += 100) {
      const at: Vec3Mm = [x, TOP, 0];
      expect(crowned.findSurfaceNear(at)?.y).toBe(plain.findSurfaceNear(at)?.y);
      expect(crowned.isBodyClear(at, { radius: 250, height: 1800 })).toBe(plain.isBodyClear(at, { radius: 250, height: 1800 }));
    }
  });

  it("місце зони за зубцем відмовляє з назвою зубця, за муром чи стіною сили — загально", () => {
    const space = buildYard(buildRampart());
    const place = (origin: Vec3Mm, zones: readonly ZoneShape[] = []) => findPlaceTrouble({ ruleset: "RULES_2014", spell: "fog-cloud", caster: { at: [850, TOP - 700, -1200], size: "MEDIUM" }, volume: { shape: "sphere", sizeFeet: 20, origin } }, space, zones);
    const behind: Vec3Mm = [850, TOP + 500, 1000];
    const force: ZoneShape = { ruleset: "RULES_2014", spell: "wall-of-force", volume: { shape: "wall", origin: [-4000, 0, 600], points: [[-4000, 0, 600], [4000, 0, 600]], sizeFeet: 60, heightFeet: 20, widthFeet: 1 } };
    expect(place([-650, TOP + 500, 1000])).toBeNull();
    expect(place(behind)).toEqual({ kind: "line", text: "Зубець закриває це місце: ступіть до проміжку" });
    expect(place([850, 300, 1500])).toEqual({ kind: "line", text: "Між заклиначем і цим місцем суцільна перешкода" });
    expect(place(behind, [force])).toEqual({ kind: "line", text: "Між заклиначем і цим місцем суцільна перешкода" });
  });

  it("спиняє погляд і ефект, але не мур", () => {
    const space = buildYard(buildRampart());
    const cross = (x: number, y: number, blocks: number) => space.isRayClear([x, y, -2000], [x, y, 2000], blocks);
    const middle = TOP + MERLON_HEIGHT_MM / 2;
    expect([BLOCKS_SIGHT, BLOCKS_EFFECT, BLOCKS_PAST_MERLONS].map((blocks) => cross(850, middle, blocks))).toEqual([false, false, true]);
    expect([BLOCKS_SIGHT, BLOCKS_EFFECT, BLOCKS_PAST_MERLONS].map((blocks) => cross(850, TOP - 200, blocks))).toEqual([false, false, false]);
    expect(cross(850, TOP + MERLON_HEIGHT_MM + 20, BLOCKS_EFFECT)).toBe(true);
    const half = (MERLON_WIDTH_MM * (5100 / 3)) / 1500 / 2;
    expect([850 - half + 20, 850 - half - 20].map((x) => cross(x, middle, BLOCKS_EFFECT))).toEqual([false, true]);
  });
});
