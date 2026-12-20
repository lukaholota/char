import { describe, expect, it } from "vitest";
import { OFF_MAP_REACH, clampTokenPosition, findMapShareInRect, findPastePosition, findShiftToPoint, findTokenPositionInRect, isOnMap, parseTokenPosition, shiftTokenPosition } from "@/rules/game-map";

describe("позиція токена на мапі кімнати", () => {
  it("приймає лише скінченні числа й тримає токен у межах мапи", () => {
    expect(parseTokenPosition({ x: 0.25, y: 0.5 })).toEqual({ x: 0.25, y: 0.5 });
    expect(parseTokenPosition({ x: -0.2, y: 1.7 })).toEqual({ x: 0, y: 1 });
    expect(parseTokenPosition({ x: 0.123456, y: 0.9 })).toEqual({ x: 0.1235, y: 0.9 });
    expect(parseTokenPosition({ x: Number.NaN, y: 0.5 })).toBeNull();
    expect(parseTokenPosition({ x: "0.5", y: 0.5 })).toBeNull();
    expect(parseTokenPosition(null)).toBeNull();
    expect(parseTokenPosition("0.5,0.5")).toBeNull();
  });

  it("переводить точку дотику в частки мапи, а точку поза мапою — у «прибрати з мапи»", () => {
    const rect = { left: 100, top: 50, width: 400, height: 200 };
    expect(findTokenPositionInRect({ clientX: 300, clientY: 100 }, rect)).toEqual({ x: 0.5, y: 0.25 });
    expect(findTokenPositionInRect({ clientX: 500, clientY: 50 }, rect)).toEqual({ x: 1, y: 0 });
    expect(findTokenPositionInRect({ clientX: 501, clientY: 100 }, rect)).toBeNull();
    expect(findTokenPositionInRect({ clientX: 300, clientY: 251 }, rect)).toBeNull();
    expect(findTokenPositionInRect({ clientX: 300, clientY: 100 }, { ...rect, width: 0 })).toBeNull();
  });

  it("на повернутій на 90° мапі ширина мапи йде вниз екрана, а висота — справа наліво", () => {
    const turned = { left: 100, top: 50, width: 200, height: 400 };
    expect(findTokenPositionInRect({ clientX: 300, clientY: 50 }, turned, true)).toEqual({ x: 0, y: 0 });
    expect(findTokenPositionInRect({ clientX: 100, clientY: 450 }, turned, true)).toEqual({ x: 1, y: 1 });
    expect(findTokenPositionInRect({ clientX: 250, clientY: 150 }, turned, true)).toEqual({ x: 0.25, y: 0.25 });
    expect(findTokenPositionInRect({ clientX: 250, clientY: 451 }, turned, true)).toBeNull();
  });

  it("стрілки зсувають токен і не виводять за край", () => {
    expect(shiftTokenPosition({ x: 0.5, y: 0.5 }, { x: 0.02, y: 0 })).toEqual({ x: 0.52, y: 0.5 });
    expect(shiftTokenPosition({ x: 0.99, y: 0.01 }, { x: 0.02, y: -0.02 })).toEqual({ x: 1, y: 0 });
  });

  it("майстрові пускає точку в чорне поле на пів мапи довкола, але не далі", () => {
    const rect = { left: 100, top: 50, width: 400, height: 200 };
    expect(parseTokenPosition({ x: -0.2, y: 1.7 }, OFF_MAP_REACH)).toEqual({ x: -0.2, y: 1.5 });
    expect(findTokenPositionInRect({ clientX: 501, clientY: 100 }, rect, false, OFF_MAP_REACH)).toEqual({ x: 1.0025, y: 0.25 });
    expect(findTokenPositionInRect({ clientX: 700, clientY: 100 }, rect, false, OFF_MAP_REACH)).toEqual({ x: 1.5, y: 0.25 });
    expect(findTokenPositionInRect({ clientX: 701, clientY: 100 }, rect, false, OFF_MAP_REACH)).toBeNull();
    expect(shiftTokenPosition({ x: 0.99, y: 0.01 }, { x: 0.02, y: -0.02 }, OFF_MAP_REACH)).toEqual({ x: 1.01, y: -0.01 });
  });

  it("відрізняє точку на мапі, включно з краєм, від точки в чорному полі", () => {
    expect(isOnMap({ x: 1, y: 0 })).toBe(true);
    expect(isOnMap({ x: 1.01, y: 0.5 })).toBe(false);
    expect(isOnMap({ x: 0.5, y: -0.01 })).toBe(false);
  });

  it("повертає токен гравця з чорного поля на край мапи, а майстрові лишає його там", () => {
    expect(clampTokenPosition({ x: 1.3, y: -0.2 })).toEqual({ x: 1, y: 0 });
    expect(clampTokenPosition({ x: 1.3, y: -0.2 }, OFF_MAP_REACH)).toEqual({ x: 1.3, y: -0.2 });
    expect(clampTokenPosition({ x: 0.4, y: 0.6 })).toEqual({ x: 0.4, y: 0.6 });
  });

  it("для інструментів дає частки й поза мапою, щоб рамку можна було тягнути за край", () => {
    const rect = { left: 100, top: 50, width: 400, height: 200 };
    expect(findMapShareInRect({ clientX: 600, clientY: 0 }, rect)).toEqual({ x: 1.25, y: -0.25 });
    expect(findMapShareInRect({ clientX: 300, clientY: 450 }, { left: 200, top: 50, width: 200, height: 400 }, true)).toEqual({ x: 1, y: 0.5 });
    expect(findMapShareInRect({ clientX: 0, clientY: 0 }, { ...rect, height: 0 })).toBeNull();
  });
});

describe("findShiftToPoint", () => {
  it("ставить середину групи під курсор, а один предмет — рівно під нього", () => {
    const shifted = findShiftToPoint([{ x: 0.2, y: 0.2 }, { x: 0.4, y: 0.6 }], { x: 0.5, y: 0.5 });
    expect(shifted.x).toBeCloseTo(0.2);
    expect(shifted.y).toBeCloseTo(0.1);
    const [only] = [{ x: 0.1, y: 0.9 }];
    const shift = findShiftToPoint([only], { x: 0.7, y: 0.3 });
    expect(shiftTokenPosition(only, shift)).toEqual({ x: 0.7, y: 0.3 });
    expect(findShiftToPoint([], { x: 0.7, y: 0.3 })).toEqual({ x: 0, y: 0 });
  });
});

describe("findPastePosition", () => {
  it("зсуває кожну наступну вставку далі, а біля краю — назад", () => {
    expect(findPastePosition({ x: 0.5, y: 0.2 }, 1)).toEqual({ x: 0.53, y: 0.23 });
    expect(findPastePosition({ x: 0.5, y: 0.2 }, 3)).toEqual({ x: 0.59, y: 0.29 });
    expect(findPastePosition({ x: 0.99, y: 1 }, 2)).toEqual({ x: 0.93, y: 0.94 });
    expect(findPastePosition({ x: 0.99, y: 1 }, 2, OFF_MAP_REACH)).toEqual({ x: 1.05, y: 1.06 });
  });
});
