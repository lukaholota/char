// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";
import { noteWorldAction, noteWorldFailure, noteWorldRoute, noteWorldShown, startWorldVisit } from "@/components/games/world-usage";
import { captureGameEvent } from "@/lib/monitoring/game-analytics";

vi.mock("@/lib/monitoring/game-analytics", () => ({ captureGameEvent: vi.fn() }));
const listEvents = () => vi.mocked(captureGameEvent).mock.calls.map(([name]) => name);

beforeEach(() => {
  vi.mocked(captureGameEvent).mockClear();
  window.matchMedia = vi.fn(() => ({ matches: false })) as never;
});

it("за одне відвідування кожна подія йде раз, навіть коли світ збирають наново", () => {
  startWorldVisit();
  noteWorldAction();
  for (let times = 0; times < 2; times += 1) {
    noteWorldShown("high");
    noteWorldAction();
    noteWorldRoute();
  }
  expect(listEvents()).toEqual(["game_world_opened", "game_world_first_action", "game_world_first_route"]);
});

it("наступний вхід каже, після якого збою світ повернувся, і лише раз", () => {
  startWorldVisit();
  noteWorldFailure("gpu_lost");
  for (const after of ["gpu_lost", null]) {
    startWorldVisit();
    noteWorldShown("light");
    expect(captureGameEvent).toHaveBeenLastCalledWith("game_world_opened", expect.objectContaining({ after, quality: "light", device: "computer" }));
  }
});
