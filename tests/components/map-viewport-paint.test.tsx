// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { findSharpMapPart, findVisibleMapRect } from "@/components/games/map-viewport-paint";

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

describe("різка ділянка освітленої мапи", () => {
  const buildBoard = (paint: Record<string, string>) => {
    const board = document.createElement("div");
    Object.defineProperties(board, { offsetWidth: { value: 1000 }, offsetHeight: { value: 800 } });
    Object.entries(paint).forEach(([name, value]) => board.style.setProperty(name, value));
    return board;
  };
  const zoomed = { "--map-paint-left": "50%", "--map-paint-top": "45%", "--map-paint-width": "15%", "--map-paint-height": "12.5%", "--map-zoom": "10" };

  it("малює видиму частину в пікселях екрана, а не всю мапу", () => {
    expect(findSharpMapPart(buildBoard(zoomed), 40_000, 2)).toEqual({ left: 0.5, top: 0.45, width: 0.15, height: 0.125, pixelWidth: 3000, pixelHeight: 2000 });
  });

  it("не густіша за саму картинку, а без видимої частини її немає", () => {
    expect(findSharpMapPart(buildBoard(zoomed), 4000, 2)).toMatchObject({ pixelWidth: 600, pixelHeight: 400 });
    expect(findSharpMapPart(buildBoard({ ...zoomed, "--map-paint-width": "0%" }), 4000, 2)).toBeNull();
    expect(findSharpMapPart(buildBoard({}), 4000, 2)).toBeNull();
  });
});
