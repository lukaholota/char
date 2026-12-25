import { describe, expect, it } from "vitest";
import { parseVolume } from "@/rules/world3d/cue";
import { buildWorldSpace } from "@/rules/world3d/space";
import { toMm, type Vec3Mm } from "@/rules/world3d/units";
import { isBodyInVolume, isPointInVolume, type SpellVolume } from "@/rules/world3d/volumes";
import { findWallBase, findWallFoot, findWallLengthMm, findWallSide, isBodyNearWall, isBodyTouchingWall, isWallCrossed, listSideColumns, listWallSegments } from "@/rules/world3d/wall-volume";

const feet = (x: number, y: number, z: number): Vec3Mm => [toMm(x), toMm(y), toMm(z)];
const HERO = { radius: 400, height: 1800 };
const BENT: SpellVolume = { shape: "wall", origin: feet(0, 0, 0), sizeFeet: 60, heightFeet: 20, widthFeet: 1, points: [feet(0, 0, 0), feet(30, 0, 0), feet(30, 0, 30)] };
const RING: SpellVolume = { shape: "wall", bend: "ring", origin: feet(0, 0, 0), sizeFeet: 20, heightFeet: 20, widthFeet: 1 };
const DOME: SpellVolume = { shape: "wall", bend: "dome", origin: feet(0, 0, 0), sizeFeet: 20, heightFeet: 10, widthFeet: 1 / 48 };

describe("стіна заклинання", () => {
  it("ламана: точка на кожному відтинку, на згині, над верхом і поза товщею", () => {
    expect(isPointInVolume(BENT, feet(15, 19, 0))).toBe(true);
    expect(isPointInVolume(BENT, feet(30, 5, 20))).toBe(true);
    expect(isPointInVolume(BENT, feet(30, 5, 0))).toBe(true);
    expect(isPointInVolume(BENT, feet(15, 21, 0))).toBe(false);
    expect(isPointInVolume(BENT, feet(15, 5, 2))).toBe(false);
    expect(isPointInVolume(BENT, feet(15, -1, 0))).toBe(false);
    expect(findWallLengthMm(BENT)).toBe(toMm(60));
    expect(findWallLengthMm(RING)).toBe(0);
  });

  it("тіло торкається краєм, а не центром; запас розширює, відʼємний — звужує", () => {
    const beside = { at: feet(15, 0, 1.5), body: HERO };
    expect(isBodyTouchingWall(BENT, beside)).toBe(true);
    expect(isBodyTouchingWall(BENT, beside, -400)).toBe(false);
    expect(isBodyTouchingWall(BENT, { at: feet(15, 0, 10), body: HERO }, toMm(10))).toBe(true);
    expect(isBodyTouchingWall(BENT, { at: feet(15, 21, 0), body: HERO })).toBe(false);
    expect(isBodyTouchingWall(BENT, { at: feet(15, -7, 0), body: HERO })).toBe(false);
  });

  it("кільце порожнє всередині, а його радіус — половина діаметра", () => {
    expect(isPointInVolume(RING, feet(10, 5, 0))).toBe(true);
    expect(isPointInVolume(RING, feet(0, 5, 0))).toBe(false);
    expect(isBodyTouchingWall(RING, { at: feet(0, 0, -10), body: HERO })).toBe(true);
    expect(isBodyTouchingWall(RING, { at: feet(0, 0, 0), body: HERO })).toBe(false);
    expect(findWallBase(RING, feet(0, 0, 0)).flatMm).toBe(toMm(10));
    expect(listWallSegments(RING)).toHaveLength(32);
  });

  it("купол — оболонка: зачіпає того, хто в стінці, і не чіпає того, хто всередині чи зовні", () => {
    expect(isPointInVolume(DOME, feet(0, 10, 0))).toBe(true);
    expect(isPointInVolume(DOME, feet(0, 5, 0))).toBe(false);
    expect(isBodyTouchingWall(DOME, { at: feet(10, 0, 0), body: HERO })).toBe(true);
    expect(isBodyTouchingWall(DOME, { at: feet(3, 0, 0), body: HERO })).toBe(false);
    expect(isBodyTouchingWall(DOME, { at: feet(20, 0, 0), body: HERO })).toBe(false);
    expect(isBodyTouchingWall(DOME, { at: feet(0, -11, 0), body: HERO })).toBe(true);
    expect(isBodyTouchingWall(DOME, { at: feet(0, -30, 0), body: HERO })).toBe(false);
  });

  it("погляд перетинає стіну, але не проходить над нею, повз кінець чи вздовж", () => {
    expect(isWallCrossed(BENT, feet(15, 5, -5), feet(15, 5, 5))).toBe(true);
    expect(isWallCrossed(BENT, feet(15, 25, -5), feet(15, 25, 5))).toBe(false);
    expect(isWallCrossed(BENT, feet(15, -2, -5), feet(15, -2, 5))).toBe(false);
    expect(isWallCrossed(BENT, feet(-5, 5, -5), feet(-5, 5, 5))).toBe(false);
    expect(isWallCrossed(BENT, feet(0, 5, 2), feet(20, 5, 2))).toBe(false);
    expect(isWallCrossed(DOME, feet(0, 2, 0), feet(20, 2, 0))).toBe(true);
    expect(isWallCrossed(DOME, feet(-20, 2, 0), feet(20, 2, 0))).toBe(true);
    expect(isWallCrossed(DOME, feet(-2, 2, 0), feet(2, 2, 0))).toBe(false);
    expect(isWallCrossed(DOME, feet(-20, 2, 0), feet(-15, 2, 0))).toBe(false);
    expect(isWallCrossed(DOME, feet(20, 2, 0), feet(20, 2, 0))).toBe(false);
  });

  it("стіна світу між основою й тілом захищає", () => {
    const target = { at: feet(15, 0, 1), body: HERO };
    expect(isBodyInVolume(BENT, target, null)).toBe(true);
    expect(isBodyInVolume(BENT, target, buildWorldSpace([]))).toBe(true);
    expect(isBodyInVolume(BENT, target, { isRayClear: () => false, findLowestFloor: () => 0 })).toBe(false);
    expect(findWallFoot(DOME, feet(9, 0, 0))).toEqual([0, 100, 0]);
  });

  it("з мережі приймаємо або ламану, або загнуту стіну, й не довшу за дванадцять точок", () => {
    expect(parseVolume(BENT)).toEqual(BENT);
    expect(parseVolume(RING)).toEqual(RING);
    expect(parseVolume({ ...RING, points: BENT.points })).toBeUndefined();
    expect(parseVolume({ ...BENT, bend: "knot" })).toBeUndefined();
    expect(parseVolume({ ...BENT, points: [feet(0, 0, 0)] })).toBeUndefined();
    expect(parseVolume({ ...BENT, points: [feet(0, 0, 0), [0, 0.5, 0]] })).toBeUndefined();
    expect(parseVolume({ ...BENT, points: Array.from({ length: 13 }, (_, x) => feet(x, 0, 0)) })).toBeUndefined();
    expect(parseVolume({ ...BENT, points: undefined })).toBeUndefined();
  });

  it("бік стіни: ліворуч від напрямку чи зовні кільця, на зламі — той, до якого лежить тіло", () => {
    /// BENT іде на схід, а тоді на північ: внутрішній кут лишається ліворуч.
    expect([feet(15, 0, -3), feet(15, 0, 3), feet(33, 0, 15), feet(27, 0, 27), feet(33, 0, -3), feet(27, 0, 3)].map((at) => findWallSide(BENT, at))).toEqual([1, -1, 1, -1, 1, -1]);
    expect([feet(20, 0, 0), feet(5, 0, 0)].map((at) => findWallSide(RING, at))).toEqual([1, -1]);
  });

  it("«поруч» рахується лише з обраного боку, а в самій стіні — з обох", () => {
    const near = (side: 1 | -1 | undefined, z: number) => isBodyNearWall({ ...BENT, side }, { at: feet(10, 0, z), body: HERO }, toMm(10));
    expect([near(1, -8), near(1, 8), near(-1, -8), near(-1, 8)]).toEqual([true, false, false, true]);
    expect([near(undefined, -8), near(undefined, 8), near(undefined, 15)]).toEqual([true, true, false]);
    expect([near(1, 1), near(-1, -1)]).toEqual([true, true]);
  });

  it("смуга гарячого боку лежить саме там, де діє стіна, і не тонша на кутах", () => {
    for (const volume of [BENT, RING] as const) for (const side of [1, -1] as const) {
      const wall = { ...volume, side };
      const reach = toMm(5);
      const columns = listSideColumns(wall, reach);
      expect(columns.length).toBeGreaterThanOrEqual(3);
      for (const { base, away } of columns) {
        const at: Vec3Mm = [base[0] + away[0], base[1], base[2] + away[1]];
        expect(findWallSide(wall, at)).toBe(side);
        expect(findWallBase(wall, at).flatMm).toBeCloseTo(reach, 0);
      }
    }
  });

  it("бік з мережі — лише 1 або -1", () => {
    expect(parseVolume({ ...BENT, side: -1 })).toEqual({ ...BENT, side: -1 });
    expect([0, 2, "1", null].map((side) => parseVolume({ ...BENT, side }))).toEqual(Array(4).fill(undefined));
  });
});
