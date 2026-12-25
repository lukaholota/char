import { afterEach, expect, it, vi } from "vitest";

vi.mock("@sentry/nextjs", () => ({ captureMessage: vi.fn() }));
vi.mock("@3d-dice/dice-box", () => ({ default: class { init = () => new Promise<void>(() => {}); } }));

import { diceService } from "./diceService";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("повільний прогрів 3D-кубиків не вимикає: час рахується, коли кидка вже чекають", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("window", { WebGLRenderingContext: class {} });
  vi.stubGlobal("document", { createElement: () => ({ getContext: () => ({}) }) });

  void diceService.warmUp("#dice-box");
  await vi.advanceTimersByTimeAsync(60_000);
  expect([diceService.getStatus(), diceService.isStarting()]).toEqual(["loading", false]);

  void diceService.init("#dice-box");
  await vi.advanceTimersByTimeAsync(11_000);
  expect([diceService.getStatus(), diceService.isStarting()]).toEqual(["loading", true]);
  await vi.advanceTimersByTimeAsync(1_000);
  expect(diceService.getStatus()).toBe("fallback");
});
