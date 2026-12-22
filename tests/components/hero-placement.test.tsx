// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { GameSessionView } from "@/server/db/game-sessions";

const mocks = vi.hoisted(() => ({ placeHeroesOnSceneAction: vi.fn(), toastError: vi.fn() }));
vi.mock("@/lib/actions/game-sessions", () => ({ placeHeroesOnSceneAction: mocks.placeHeroesOnSceneAction }));
vi.mock("@/lib/actions/game-token-images", () => ({}));
vi.mock("@/lib/actions/game-image-library", () => ({}));
vi.mock("@/lib/actions/game-creature-border-color", () => ({}));
vi.mock("@/lib/monitoring/game-analytics", () => ({ captureGameEvent: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: mocks.toastError } }));

import { HeroPlacementPanel, useHeroPlacement } from "@/components/games/HeroPlacement";
import { readOptimistic, resetOptimisticValues } from "@/components/games/optimistic-values";

const hero = (heroId: number, name: string, sceneId: number) => ({ heroId, userId: heroId, role: "PLAYER", persId: heroId + 100, name: `гравець-${heroId}`, persName: name, token: null, sceneId });
const view = {
  id: 7, viewedSceneId: 2, activeSceneId: 1,
  scenes: [{ id: 1, name: "Ліс" }, { id: 2, name: "Печера" }],
  members: [hero(1, "Арвен", 1), hero(2, "Борін", 1), { ...hero(3, "Глядач", 1), persId: null }],
} as unknown as GameSessionView;
const frame = { aspect: 1, grid: { columns: 10, offsetX: 0, offsetY: 0, isVisible: true } };

function Board() {
  const placement = useHeroPlacement({ view, frame, aspect: 1, findTokens: () => [{ key: "creature-9", position: { x: 0.55, y: 0.55 } }], findLanding: () => null });
  return (
    <>
      <HeroPlacementPanel view={view} placement={placement} findViewCentre={() => ({ x: 0.15, y: 0.15 })} onClose={vi.fn()} />
      <button type="button" onClick={() => placement.placeAt({ x: 0.56, y: 0.56 })}>мапа</button>
    </>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  resetOptimisticValues();
  mocks.placeHeroesOnSceneAction.mockResolvedValue({ ok: true, value: null });
});
afterEach(cleanup);

describe("«Розмістити»", () => {
  it("без вибору дотик нічого не ставить", () => {
    render(<Board />);
    fireEvent.click(screen.getByText("мапа"));
    expect(mocks.placeHeroesOnSceneAction).not.toHaveBeenCalled();
  });

  it("партія стає навколо дотику по різних вільних клітинках, глядача без героя не чіпає", async () => {
    render(<Board />);
    fireEvent.click(screen.getByRole("radio", { name: /Партія/ }));
    expect(screen.getByRole("status").textContent).toBe("Торкніться місця на мапі.");
    await act(async () => void fireEvent.click(screen.getByText("мапа")));
    const [sessionId, sceneId, placed, floor] = mocks.placeHeroesOnSceneAction.mock.calls[0];
    expect([sessionId, sceneId, floor]).toEqual([7, 2, null]);
    expect(placed.map((entry: { id: number }) => entry.id)).toEqual([1, 2]);
    const cells = placed.map(({ at }: { at: { x: number; y: number } }) => `${Math.floor(at.x * 10)}:${Math.floor(at.y * 10)}`);
    expect(new Set([...cells, "5:5"]).size).toBe(3);
    expect(readOptimistic("hero-position:2:1", null)).toEqual(placed[0].at);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("один герой: видно, де він зараз, і його можна поставити з клавіатури", async () => {
    render(<Board />);
    const option = screen.getByRole("radio", { name: /Борін/ });
    expect(option.textContent).toContain("Ліс");
    fireEvent.click(option);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Поставити посередині екрана" })));
    expect(mocks.placeHeroesOnSceneAction.mock.calls[0][2]).toEqual([{ id: 2, at: { x: expect.closeTo(0.15), y: expect.closeTo(0.15) } }]);
  });
});
