import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { holdWorld, isWorldHeld, watchWorldHold } from "@/components/games/world-hold";
import { WorldLoop } from "@/components/games/world3d/session/world-loop";
import { diceService } from "@/lib/components/dice/diceService";

const GAP_MS = 1000 / 60;
let planned: FrameRequestCallback | null = null;
let now = 0;
let releases: (() => void)[] = [];
const page = { hidden: false };

const hold = (reason: string) => {
  const release = holdWorld(reason);
  releases.push(release);
  return release;
};

function openLoop() {
  const draw = vi.fn((_seconds: number) => true);
  const [onScale, onReturn] = [vi.fn(), vi.fn()];
  const loop = new WorldLoop({ draw, onScale, onReturn });
  const play = (seconds: number, gapMs = GAP_MS) => {
    draw.mockClear();
    for (const end = now + seconds * 1000; now < end - 0.001; ) {
      now += gapMs;
      const frame = planned;
      planned = null;
      frame?.(now);
    }
    return draw.mock.calls.length;
  };
  const setHidden = (isHidden: boolean) => {
    page.hidden = isHidden;
    document.dispatchEvent(new Event("visibilitychange"));
  };
  return { loop, play, draw, onScale, onReturn, setHidden };
}

beforeEach(() => {
  [now, planned, page.hidden] = [1000, null, false];
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.spyOn(diceService, "isInitialized").mockReturnValue(true);
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("requestAnimationFrame", (next: FrameRequestCallback) => ((planned = next), 1));
  vi.stubGlobal("cancelAnimationFrame", () => void (planned = null));
  vi.stubGlobal("document", Object.defineProperty(new EventTarget(), "hidden", { get: () => page.hidden }));
});
afterEach(() => {
  releases.forEach((release) => release());
  releases = [];
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("світ тримають, доки не знято обидві причини; подвійне зняття чужої не чіпає", () => {
  const listener = vi.fn();
  const off = watchWorldHold(listener);
  const [first, second] = [hold("майстерня"), hold("майстерня")];
  first();
  first();
  expect(isWorldHeld()).toBe(true);
  now += 5000;
  second();
  second();
  expect(isWorldHeld()).toBe(false);
  expect(listener.mock.calls).toEqual([[true, 0], [false, 5]]);
  off();
  hold("після відписки");
  expect(listener).toHaveBeenCalledTimes(2);
});

it("поки світ тримають, кадр навіть не запланований, а зупинений цикл уже не вертається", () => {
  const { loop, play, onReturn } = openLoop();
  expect(play(1)).toBeGreaterThan(55);
  const [first, second] = [hold("майстерня"), hold("друге вікно")];
  expect(planned).toBeNull();
  loop.wake();
  loop.limitFrames(null);
  expect(play(5)).toBe(0);
  first();
  expect(planned).toBeNull();
  second();
  expect(onReturn).toHaveBeenCalledTimes(1);
  expect(play(1)).toBeGreaterThan(55);
  const last = hold("майстерня");
  loop.stop();
  last();
  expect(planned).toBeNull();
});

it("після паузи час не стрибає, а якість не падає", () => {
  const { play, draw, onScale } = openLoop();
  play(2);
  const release = hold("майстерня");
  play(60);
  release();
  play(1);
  expect(draw.mock.calls[0][0]).toBeCloseTo(GAP_MS / 1000, 3);
  play(5);
  expect(onScale).not.toHaveBeenCalled();
});

it("повільні кадри перед паузою не докидаються до лічби після неї", () => {
  const { play, onScale } = openLoop();
  play(2.9, 40);
  hold("майстерня")();
  play(2.9, 40);
  expect(onScale).not.toHaveBeenCalled();
});

it("пауза складається зі схованою вкладкою, хоч би що закінчилося першим", () => {
  const { play, onReturn, setHidden } = openLoop();
  const release = hold("майстерня");
  setHidden(true);
  setHidden(false);
  expect(play(1)).toBe(0);
  setHidden(true);
  release();
  expect([play(1), onReturn.mock.calls.length]).toEqual([0, 0]);
  setHidden(false);
  expect(play(1)).toBeGreaterThan(55);
});

it("світ, відкритий уже під вікном, починає малювати лише після нього", () => {
  const release = hold("майстерня");
  const { play } = openLoop();
  expect(play(1)).toBe(0);
  release();
  expect(play(1)).toBeGreaterThan(55);
});
