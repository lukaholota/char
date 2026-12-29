import { describe, expect, it } from "vitest";
import { findAimLine, findGapMm, isWithinFeet } from "@/rules/world3d/combat/aim-line";
import { BLOCKS_SIGHT } from "@/rules/world3d/solids";
import { buildWorldSpace } from "@/rules/world3d/space";
import { toMm, type Vec3Mm } from "@/rules/world3d/units";

const feet = (x: number, y: number, z: number): Vec3Mm => [toMm(x), toMm(y), toMm(z)];
const stand = (x: number, y = 0, z = 0, size = "MEDIUM") => ({ at: feet(x, y, z), size });
const findThingRise = () => null;
const OPEN = { isRayClear: () => true, findThingRise };
/// Стіна, що закриває все нижче за вказану частку тіла цілі.
const hideBelow = (share: number) => ({ isRayClear: (_: Vec3Mm, to: Vec3Mm) => to[1] > 1800 * share, findThingRise });

describe("відстань між істотами", () => {
  it("сусіди стоять за 5 футів незалежно від розміру", () => {
    expect(isWithinFeet(findGapMm(stand(0), stand(5)), 5)).toBe(true);
    expect(isWithinFeet(findGapMm(stand(0), stand(5, 0, 5)), 5)).toBe(true);
    expect(isWithinFeet(findGapMm(stand(0), stand(7.5, 0, 0, "LARGE")), 5)).toBe(true);
    expect(isWithinFeet(findGapMm(stand(0), stand(12.5, 0, 0, "GARGANTUAN")), 5)).toBe(true);
    expect(isWithinFeet(findGapMm(stand(0), stand(10)), 5)).toBe(false);
  });

  it("висота входить у відстань, а зріст нижчого її зменшує", () => {
    expect(findGapMm(stand(0), stand(0, 15))).toBe(toMm(15));
    expect(findGapMm(stand(0, 15), stand(0))).toBe(toMm(15));
    expect(findGapMm(stand(0, 0, 0, "HUGE"), stand(0, 15))).toBe(toMm(5));
    expect(findGapMm(stand(0), stand(20, 15))).toBeCloseTo(toMm(25), 0);
  });
});

describe("укриття й лінія зору", () => {
  const find = (space: Parameters<typeof findAimLine>[0], others: Parameters<typeof findAimLine>[3] = []) => findAimLine(space, stand(0), stand(20), others);

  it("частка закритого тіла дає ступінь укриття", () => {
    expect(find(OPEN)).toMatchObject({ cover: "none", isSeen: true, riseMm: 0 });
    expect(find(hideBelow(0.4)).cover).toBe("none");
    expect(find(hideBelow(0.5)).cover).toBe("half");
    expect(find(hideBelow(0.6)).cover).toBe("half");
    expect(find(hideBelow(0.8)).cover).toBe("threeQuarters");
    expect(find({ isRayClear: () => false, findThingRise })).toMatchObject({ cover: "total", isSeen: false });
  });

  /// Очі на 1620 мм за 5 м до стіни, половина зросту — 900 мм. Тінь від краю стіни спадає до 900 мм за 855 мм позаду неї.
  it.each([
    [400, 600, "half"],
    [400, 1000, "half"],
    [600, 800, "half"],
    [600, 1140, "half"],
    [600, 1170, "none"],
    [600, 1200, "none"],
  ])("стіна в метр дає половинне укриття, доки закриває половину тіла: товщина %i мм, від осі стіни %i мм — %s", (thickness, behind, cover) => {
    const space = buildWorldSpace([{ id: "low", kind: "wall", at: [0, 0, 0], yaw: 0, size: [3000, 1000, thickness], material: "fieldstone", openings: [] }]);
    expect(findAimLine(space, { at: [0, 0, -5000], size: "MEDIUM" }, { at: [0, 0, behind], size: "MEDIUM" }, []).cover).toBe(cover);
  });

  /// Огляд низьку річ минає (low-things), а укриття лишається тим самим.
  it.each([[600, "none"], [800, "none"], [1000, "half"], [1200, "half"], [1500, "threeQuarters"], [2000, "total"]])("ящик заввишки %i мм за крок від цілі дає укриття %s", (height, cover) => {
    const space = buildWorldSpace([{ id: "crate", kind: "block", at: [0, 0, 0], yaw: 0, size: [3000, height, 900], material: "planks", shape: "box" }]);
    expect(findAimLine(space, { at: [0, 0, -4000], size: "MEDIUM" }, { at: [0, 0, 900], size: "MEDIUM" }, []).cover).toBe(cover);
  });

  it("скло закриває від удару, але не від очей", () => {
    expect(find({ isRayClear: (_from, _to, blocks) => blocks === BLOCKS_SIGHT, findThingRise })).toMatchObject({ cover: "total", isSeen: true, isBehindGlass: true });
    expect(find({ isRayClear: () => false, findThingRise }).isBehindGlass).toBe(false);
  });

  it("чуже тіло між нападником і ціллю — половинне укриття", () => {
    expect(find(OPEN, [stand(10)]).cover).toBe("half");
    expect(find(OPEN, [stand(10, 0, 5)]).cover).toBe("none");
    expect(find(OPEN, [stand(10, 10)]).cover).toBe("none");
    expect(find(OPEN, [stand(-5), stand(25)]).cover).toBe("none");
    expect(findAimLine(OPEN, stand(0), stand(0, 20), [stand(5)]).cover).toBe("none");
  });
});
