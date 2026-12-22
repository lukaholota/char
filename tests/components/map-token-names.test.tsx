import { describe, expect, it } from "vitest";
import { findBoardTokenSize, findGhostTokenSize, hasTokenNames, type TokenLayout } from "@/components/games/MapTokenSlot";

const gridLayout = (cellPx: number, zoom = 1): TokenLayout => ({ cellPx, zoom, scale: 1, frame: null, isHidden: () => false, isHighlighted: () => false, findFreeSpot: () => ({ x: 0.5, y: 0.5 }) });

describe("імена під токенами на сітці", () => {
  it("на дрібних клітинках підписано велику істоту, а середню — лише коли її видно", () => {
    expect(hasTokenNames(gridLayout(20), 1)).toBe(false);
    expect(hasTokenNames(gridLayout(20), 3)).toBe(true);
    expect(hasTokenNames(gridLayout(29), 1)).toBe(true);
    expect(hasTokenNames(gridLayout(20, 1.5), 1)).toBe(true);
  });
});

describe("розміри токенів", () => {
  it.each([4, 60])("на клітинці %s px крихітна істота — чверть середньої, маленька — половина", (cellPx) => {
    const medium = findGhostTokenSize(gridLayout(cellPx), 1, 1);
    expect(findGhostTokenSize(gridLayout(cellPx), 0.5, 0.5)).toBe(medium / 2);
    expect(findGhostTokenSize(gridLayout(cellPx), 0.25, 0.25)).toBe(medium / 4);
    expect(findBoardTokenSize(gridLayout(cellPx), 0.25, 0.25)).toContain(", 7px)");
  });
});
