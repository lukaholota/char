// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

class FakeAudioContext {
  state: "suspended" | "running" = "suspended";
  resume = vi.fn(async () => { this.state = "running"; });
}
const opened: FakeAudioContext[] = [];
let stop = () => {};

beforeEach(() => {
  vi.resetModules();
  opened.length = 0;
});
afterEach(() => {
  stop();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function openRoom() {
  const { unlockRollChimeOnFirstTap } = await import("@/lib/components/game/play-roll-chime");
  stop = unlockRollChimeOnFirstTap();
}
async function tap() {
  window.dispatchEvent(new Event("pointerup"));
  await Promise.resolve();
}
function stubAudio() {
  vi.stubGlobal("AudioContext", class extends FakeAudioContext { constructor() { super(); opened.push(this); } });
}

it("дотик будить звук, а після переривання наступний дотик будить його знову", async () => {
  stubAudio();
  await openRoom();
  await tap();
  expect(opened[0].state).toBe("running");
  await tap();
  expect(opened[0].resume).toHaveBeenCalledTimes(1);

  opened[0].state = "suspended";
  await tap();
  expect(opened[0].state).toBe("running");

  opened[0].state = "suspended";
  stop();
  await tap();
  expect(opened[0].state).toBe("suspended");
});

it("без Web Audio перший дотик прибирає слухачів", async () => {
  vi.stubGlobal("AudioContext", undefined);
  await openRoom();
  const removed = vi.spyOn(window, "removeEventListener");
  await tap();
  expect(removed.mock.calls.map(([type]) => type)).toEqual(["pointerup", "touchend", "keydown"]);
});
