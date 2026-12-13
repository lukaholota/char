// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/actions/game-scene-tools", () => ({ editSceneTerrainAction: vi.fn() }));
const drawWaterFrame = vi.hoisted(() => vi.fn());
vi.mock("@/components/games/terrain-water", () => ({ hasFlowingTiles: () => true, buildWaterScene: () => ({}), drawWaterFrame }));
vi.mock("@/components/games/terrain-textures", () => ({ loadTiles: async () => undefined, createCanvas: () => document.createElement("canvas") }));
vi.mock("@/components/games/terrain-canvas", () => ({ buildTerrainSurface: () => ({ width: 10, height: 10, cell: 1 }), createTerrainPainter: () => ({ draw: vi.fn() }) }));

import { MapWaterLayer } from "@/components/games/MapTerrain";

const items: never[] = [];
const walls = { chains: [], gaps: [] };
const wait = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 150))));
const renderWater = (isHidden: boolean, isMasked = false) => render(
  <div aria-hidden={isHidden}><div><MapWaterLayer items={items} walls={walls} aspect={1} cellUnits={5} isMasked={isMasked} seenMaskRef={createRef()} /></div></div>,
);

describe("рух води", () => {
  beforeEach(() => {
    drawWaterFrame.mockClear();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ clearRect: vi.fn() } as never);
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("вода на видимій мапі рухається, хоча саме полотно сховане від читачів екрана", async () => {
    renderWater(false);
    await wait();
    expect(drawWaterFrame).toHaveBeenCalled();
  });

  it("мапа під повноекранним вікном воду не малює", async () => {
    renderWater(true);
    await wait();
    expect(drawWaterFrame).not.toHaveBeenCalled();
  });

  it("поки невідомо, що бачить гравець, води він не бачить", async () => {
    renderWater(false, true);
    await wait();
    expect(drawWaterFrame).not.toHaveBeenCalled();
  });

  it("за налаштуванням «менше руху» вода стоїть", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const { container } = renderWater(false);
    expect(container.querySelector("[data-map-water]")).toBeNull();
  });
});
