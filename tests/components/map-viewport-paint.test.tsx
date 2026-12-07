import { describe, expect, it } from "vitest";
import { findVisibleMapRect } from "@/components/games/map-viewport-paint";

describe("видима частина мапи", () => {
  const board = { width: 1000, height: 800 };
  const viewport = { width: 1500, height: 1000 };

  it("при наближенні обрізає область до видимої ділянки в координатах мапи", () => {
    expect(findVisibleMapRect(board, viewport, { x: -5000, y: -3600 }, 10)).toEqual({ x: 500, y: 360, width: 150, height: 100 });
  });

  it("враховує поля в початковому масштабі й межі при панорамуванні", () => {
    expect(findVisibleMapRect(board, viewport, { x: 250, y: 100 }, 1)).toEqual({ x: 0, y: 0, ...board });
    expect(findVisibleMapRect(board, viewport, { x: -960, y: 970 }, 1)).toEqual({ x: 960, y: 0, width: 40, height: 30 });
  });
});
