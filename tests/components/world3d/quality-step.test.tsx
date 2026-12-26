// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { findGraphics } from "@/components/games/world3d/graphics-presets";
import { PostPipeline } from "@/components/games/world3d/post";
import { WorldStage } from "@/components/games/world3d/world-stage";

const { setDrawingBufferSize } = vi.hoisted(() => ({ setDrawingBufferSize: vi.fn() }));
vi.mock("@/components/games/world3d/open-renderer", () => ({
  openRenderer: () => ({ shadowMap: {}, info: {}, extensions: { has: () => true, get: () => ({}) }, capabilities: {}, setDrawingBufferSize }),
}));

const PHONE = { width: 390, height: 844, ratio: 3 };
const resize = (stage: WorldStage, share: number, { width, height, ratio } = PHONE) => stage.resize(width, height, ratio, share);
const openStage = () => new WorldStage(document.createElement("canvas"), findGraphics("light"));

beforeEach(() => { vi.stubGlobal("fetch", () => new Promise(() => {})); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); setDrawingBufferSize.mockClear(); });

it("крок якості змінює лише внутрішній кадр, а полотно не стирає", () => {
  const paint = vi.spyOn(PostPipeline.prototype, "resize");
  const stage = openStage();
  expect(resize(stage, 1)).toBe(true);
  expect(resize(stage, 0.55)).toBe(false);
  expect(resize(stage, 1)).toBe(false);
  expect(paint.mock.calls.map(([width, height]) => [width, height])).toEqual([[624, 1350], [343, 743], [624, 1350]]);
  expect(setDrawingBufferSize.mock.calls).toEqual([[390, 844, 1.6]]);
});

it("поворот екрана міняє полотно й на зниженій якості, а щільність не вища за профіль", () => {
  const stage = openStage();
  resize(stage, 0.55);
  expect(resize(stage, 0.55, { width: 844, height: 390, ratio: 3 })).toBe(true);
  expect(setDrawingBufferSize.mock.calls).toEqual([[390, 844, 1.6], [844, 390, 1.6]]);
});
