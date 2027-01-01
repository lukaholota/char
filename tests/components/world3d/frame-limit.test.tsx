import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WorldLoop } from "@/components/games/world3d/session/world-loop";
import { diceService } from "@/lib/components/dice/diceService";

const SCREEN_GAP_MS = 1000 / 60;
let tick: FrameRequestCallback = () => {};
let now = 0;

beforeEach(() => {
  now = 1000;
  vi.spyOn(diceService, "isInitialized").mockReturnValue(true);
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("requestAnimationFrame", (next: FrameRequestCallback) => ((tick = next), 1));
  vi.stubGlobal("cancelAnimationFrame", () => {});
  vi.stubGlobal("document", new EventTarget());
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function openLoop(fps: number | null) {
  const draw = vi.fn(() => true);
  const onScale = vi.fn();
  const loop = new WorldLoop({ fps, draw, onScale, onReturn: () => {} });
  const play = (seconds: number, gapMs = SCREEN_GAP_MS) => {
    draw.mockClear();
    for (const end = now + seconds * 1000; now < end - 0.001; now += gapMs) tick(now);
    return Math.round(draw.mock.calls.length / seconds);
  };
  return { loop, play, onScale };
}

it("обмеження кадрів міняється на ходу, без нового циклу", () => {
  const { loop, play } = openLoop(null);
  expect(play(2)).toBe(60);
  loop.limitFrames(30);
  expect(play(2)).toBe(30);
  loop.limitFrames(60);
  expect(play(2)).toBe(60);
  loop.limitFrames(null);
  expect(play(2)).toBe(60);
});

it("рідші з волі людини кадри роздільності не знижують", () => {
  const { loop, play, onScale } = openLoop(null);
  loop.limitFrames(30);
  play(12);
  expect(onScale).not.toHaveBeenCalled();
});

it("нове обмеження починає з повної роздільності, а не з тієї, що впала раніше", () => {
  const { loop, play, onScale } = openLoop(null);
  play(4, 40);
  expect(onScale.mock.calls.map(([scale]) => scale)).toEqual([0.85]);
  loop.limitFrames(30);
  play(1);
  expect(onScale.mock.calls.map(([scale]) => scale)).toEqual([0.85, 1]);
});

it("у тиші кадри рідшають, а під дощем — ні", () => {
  const quiet = (isNeverIdle: boolean) => {
    const draw = vi.fn(() => false);
    new WorldLoop({ draw, isNeverIdle: () => isNeverIdle, onScale: () => {}, onReturn: () => {} });
    for (const end = now + 12_000; now < end - 0.001; now += SCREEN_GAP_MS) tick(now);
    draw.mockClear();
    for (const end = now + 2000; now < end - 0.001; now += SCREEN_GAP_MS) tick(now);
    return draw.mock.calls.length / 2;
  };
  expect(quiet(false)).toBeLessThanOrEqual(20);
  expect(quiet(true)).toBe(60);
});
