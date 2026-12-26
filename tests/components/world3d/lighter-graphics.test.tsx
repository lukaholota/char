// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WorldEntry } from "@/components/games/WorldEntry";
import { canLightenGraphics, lightenGraphics, pickWorldProfile, readWorldQuality, readWorldTuning, rememberGpuLoss, saveWorldQuality, saveWorldTuning, type WorldQuality, type WorldTuning } from "@/components/games/world-client";
import type { GameSessionView } from "@/server/db/game-sessions";

vi.mock("@/components/games/world-client", async (load) => ({ ...(await load<typeof import("@/components/games/world-client")>()), readWorldSnapshot: async () => ({}) }));
vi.mock("@/lib/actions/game-sessions", () => ({}));
vi.mock("@/lib/actions/game-token-images", () => ({}));
vi.mock("@/lib/actions/game-image-library", () => ({}));
vi.mock("@/lib/actions/game-creature-border-color", () => ({}));
vi.mock("@/components/no-ai/NoAiModeProvider", () => ({ useModeRouter: () => ({ refresh: vi.fn() }), useNoAiMode: () => ({ enabled: false }) }));
vi.mock("@/components/games/world3d/WorldRoom", () => ({ WorldRoom: ({ onFail }: { onFail: (message: string) => void }) => <button onClick={() => onFail("Відеокарта закрила світ")}>світ</button> }));

beforeEach(() => {
  const shelf = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (key: string) => shelf.get(key) ?? null, setItem: (key: string, value: string) => void shelf.set(key, value) });
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it.each<[string, WorldQuality, WorldTuning, boolean]>([
  ["обрано високий профіль", "high", {}, true],
  ["одна важка частина", "auto", { shadows: "ultra" }, true],
  ["нічого не обирали", "auto", {}, false],
  ["усе вже легке", "economy", { plants: "economy" }, false],
  ["лише рідші кадри", "auto", { fps: 30 }, false],
])("відеокарта закрила світ, %s", (_, quality, tuning, expected) => {
  saveWorldQuality(quality);
  saveWorldTuning(tuning);
  expect(canLightenGraphics()).toBe(false);
  rememberGpuLoss();
  expect(canLightenGraphics()).toBe(expected);
});

it("легша графіка — «Авто» без важких частин; обмеження кадрів лишається", () => {
  saveWorldQuality("ultra");
  saveWorldTuning({ shadows: "ultra", fps: 30 });
  rememberGpuLoss();
  lightenGraphics();
  expect([readWorldQuality(), readWorldTuning(), pickWorldProfile("auto")]).toEqual(["auto", { fps: 30 }, "light"]);
});

function Room() {
  const insideRef = useRef(false);
  const view = { id: 7, scenes: [{ id: 3, name: "Млин" }], world: { isOpen: true } } as unknown as GameSessionView;
  return <WorldEntry view={view} sceneId={3} stageTop={null} combat={null} insideRef={insideRef} />;
}
const loseWorld = async () => {
  render(<Room />);
  fireEvent.click(screen.getByRole("button", { name: "Увійти в 3D" }));
  const world = await screen.findByRole("button", { name: "світ" });
  rememberGpuLoss();
  fireEvent.click(world);
};

it("після втрати відеокарти з важкою графікою можна ввійти з легшою, не потрапляючи в налаштування", async () => {
  saveWorldQuality("ultra");
  await loseWorld();
  expect(document.activeElement?.textContent).toBe("Спробувати ще раз");
  fireEvent.click(screen.getByRole("button", { name: "Увійти з легшою графікою" }));
  expect(await screen.findByRole("button", { name: "світ" })).toBeTruthy();
  expect(readWorldQuality()).toBe("auto");
});

it("на «Авто» легшати нема куди: кнопки немає", async () => {
  await loseWorld();
  expect(screen.getByRole("button", { name: "Спробувати ще раз" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Увійти з легшою графікою" })).toBeNull();
});
