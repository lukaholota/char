import { describe, expect, it, vi } from "vitest";

const diceBoxStarted = vi.hoisted(() => vi.fn());
vi.mock("@sentry/nextjs", () => ({ captureMessage: vi.fn() }));
vi.mock("@3d-dice/dice-box", () => ({
  default: class {
    constructor() {
      diceBoxStarted();
    }
  },
}));

import { diceService } from "./diceService";

describe("анімацію кубиків вимкнено", () => {
  it("кидає числом без запуску dice-box, а увімкнення повертає очікування 3D", async () => {
    diceService.setAnimated(false);
    expect(diceService.getStatus()).toBe("plain");
    expect(diceService.isInitialized()).toBe(true);

    const onRollComplete = vi.fn();
    diceService.onRollComplete(onRollComplete);
    vi.useFakeTimers();
    await diceService.rollMany(["2d6"]);
    await vi.runAllTimersAsync();
    vi.useRealTimers();

    expect(onRollComplete).toHaveBeenCalledWith(expect.objectContaining({ rolls: [expect.objectContaining({ sides: 6 }), expect.objectContaining({ sides: 6 })] }));
    expect(diceBoxStarted).not.toHaveBeenCalled();

    diceService.stepAside();
    expect(diceService.isSteppedAside()).toBe(true);
    void diceService.roll(1, 8);
    expect(diceService.isSteppedAside()).toBe(false);
    diceService.stepAside();
    expect(diceService.isSteppedAside()).toBe(false);

    diceService.setAnimated(true);
    expect(diceService.getStatus()).toBe("loading");
    expect(diceService.isInitialized()).toBe(false);
  });
});
