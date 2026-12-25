import { describe, expect, it } from "vitest";
import { findAimLine, findGapMm, isWithinFeet } from "@/rules/world3d/combat/aim-line";
import { BLOCKS_SIGHT } from "@/rules/world3d/solids";
import { toMm, type Vec3Mm } from "@/rules/world3d/units";

const feet = (x: number, y: number, z: number): Vec3Mm => [toMm(x), toMm(y), toMm(z)];
const stand = (x: number, y = 0, z = 0, size = "MEDIUM") => ({ at: feet(x, y, z), size });
const OPEN = { isRayClear: () => true };
/// Стіна, що закриває все нижче за вказану частку тіла цілі.
const hideBelow = (share: number) => ({ isRayClear: (_: Vec3Mm, to: Vec3Mm) => to[1] > 1800 * share });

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
    expect(find(hideBelow(0.6)).cover).toBe("half");
    expect(find(hideBelow(0.8)).cover).toBe("threeQuarters");
    expect(find({ isRayClear: () => false })).toMatchObject({ cover: "total", isSeen: false });
  });

  it("скло закриває від удару, але не від очей", () => {
    expect(find({ isRayClear: (_from, _to, blocks) => blocks === BLOCKS_SIGHT })).toMatchObject({ cover: "total", isSeen: true });
  });

  it("чуже тіло між нападником і ціллю — половинне укриття", () => {
    expect(find(OPEN, [stand(10)]).cover).toBe("half");
    expect(find(OPEN, [stand(10, 0, 5)]).cover).toBe("none");
    expect(find(OPEN, [stand(10, 10)]).cover).toBe("none");
    expect(find(OPEN, [stand(-5), stand(25)]).cover).toBe("none");
    expect(findAimLine(OPEN, stand(0), stand(0, 20), [stand(5)]).cover).toBe("none");
  });
});
