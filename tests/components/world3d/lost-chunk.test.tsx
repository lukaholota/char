// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps, ReactNode } from "react";
import { Toaster } from "sonner";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CreatureLookButton } from "@/components/games/hero-workshop/CreatureLookButton";
import { HeroLookDialog } from "@/components/games/hero-workshop/HeroLookDialog";
import { WorldEntry } from "@/components/games/WorldEntry";
import { readWorldSnapshot } from "@/components/games/world-client";
import { ModelShelf } from "@/components/games/world3d/workshop/import/ModelShelf";
import { captureGameEvent } from "@/lib/monitoring/game-analytics";
import type { WorldSnapshot } from "@/rules/world3d/protocol";

/// import() чекає на модуль, як на проміс: доки failure є, він відмовляє тією самою помилкою, як обірваний чанк у збирача.
const { chunk, asChunk, canLose } = vi.hoisted(() => {
  const chunk = { failure: null as Error | null, lostPart: null as string | null, asked: 0 };
  const refuse = (_: unknown, reject: (error: Error) => void) => { chunk.asked++; reject(chunk.failure!); };
  const asChunk = (name: string) => Object.defineProperty({ [name]: () => <p>відкрито</p> }, "then", { get: () => (chunk.failure && !chunk.lostPart ? refuse : undefined) });
  const canLose = async (name: string, load: () => Promise<object>) => Object.defineProperty({ ...(await load()) }, "then", { get: () => (chunk.lostPart === name ? refuse : undefined) });
  return { chunk, asChunk, canLose };
});
vi.mock("@/components/games/world3d/WorldRoom", () => asChunk("WorldRoom"));
vi.mock("@/components/games/world-opening", (load) => canLose("world-opening", load<object>));
vi.mock("@/components/games/hero-workshop/WorkshopDialog", (load) => canLose("WorkshopDialog", load<object>));
vi.mock("@/components/games/world3d/workshop/HeroWorkshop", () => asChunk("HeroWorkshop"));
vi.mock("@/components/games/world3d/workshop/creature/CreatureWorkshop", () => asChunk("CreatureWorkshop"));
vi.mock("@/components/games/world3d/workshop/import/ImportWizard", () => asChunk("ImportWizard"));
vi.mock("@/components/games/world-client", async (load) => ({ ...(await load<object>()), readWorldSnapshot: vi.fn(), canEnterAtOnce: () => false }));
vi.mock("@/components/games/world3d/assets/library-client", async (load) => ({ ...(await load<object>()), readLibrary: async () => ({ assets: [], canImport: true }) }));
vi.mock("@/lib/monitoring/game-analytics", () => ({ captureGameEvent: vi.fn() }));
vi.mock("@/components/games/CombatTracker", async () => ({ FoldedQueueContext: (await import("react")).createContext(false) }));
vi.mock("@/components/games/MapCreatureTokens", async () => ({ OpenCreatureCardContext: (await import("react")).createContext(null) }));
vi.mock("@/components/no-ai/NoAiModeProvider", () => ({ useModeRouter: () => ({ refresh: vi.fn() }) }));

const LOST = () => new Error("Failed to load chunk /_next/static/chunks/a.js from module 1");
const reload = vi.fn();
const setOnline = (value: boolean) => Object.defineProperty(window.navigator, "onLine", { value, configurable: true });
const press = async (name: string) => { const button = await screen.findByRole("button", { name }); await act(async () => void fireEvent.click(button)); };
const show = (place: ReactNode) => render(<>{place}<p>решта сторінки</p></>);

const buildWorld = () => ({ view: { id: 7, scenes: [], world: { isOpen: true } }, sceneId: 3, stageTop: null, combat: null, insideRef: { current: false } }) as unknown as ComponentProps<typeof WorldEntry>;
const creature = { creature: { label: "Вовк", imageUrl: null } } as unknown as ComponentProps<typeof CreatureLookButton>;
const PLACES: [string, () => Promise<unknown>][] = [
  ["вхід у 3D", async () => { show(<WorldEntry {...buildWorld()} />); await press("Увійти в 3D"); }],
  ["вигляд героя", async () => show(<HeroLookDialog persId={7} name="Каель" portraitUrl={null} isOpen onOpenChange={vi.fn()} onPortraitChange={vi.fn()} />)],
  ["вигляд істоти", async () => { show(<CreatureLookButton {...creature} />); await press("Вигляд у 3D"); }],
  ["завантаження моделі", async () => { show(<ModelShelf use={{ label: "Поставити", purposes: ["prop"], run: vi.fn() }} />); await press("Завантажити модель"); }],
];

beforeAll(async () => {
  await Promise.all([import("@/components/games/world3d/WorldRoom"), import("@/components/games/world3d/workshop/HeroWorkshop"), import("@/components/games/world3d/workshop/creature/CreatureWorkshop"), import("@/components/games/world3d/workshop/import/ImportWizard")]);
});

beforeEach(() => {
  chunk.failure = LOST();
  chunk.asked = 0;
  chunk.lostPart = null;
  reload.mockReset();
  vi.mocked(captureGameEvent).mockReset();
  vi.mocked(readWorldSnapshot).mockReset().mockResolvedValue({} as WorldSnapshot);
  vi.stubGlobal("location", { ...window.location, reload });
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  Element.prototype.scrollIntoView = vi.fn();
  setOnline(true);
});

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe.each(PLACES)("обірваний чанк: %s", (_name, open) => {
  it("«Спробувати ще раз» відкриває сторінку наново, а не просить той самий чанк", async () => {
    await open();
    expect((await screen.findByRole("alert")).textContent).not.toContain("Немає звʼязку");
    await press("Спробувати ще раз");
    expect(reload).toHaveBeenCalledTimes(1);
    expect(chunk.asked).toBe(1);
  });

  it("без звʼязку сторінка лишається й каже про звʼязок, а після його повернення відкривається наново", async () => {
    await open();
    await screen.findByRole("alert");
    setOnline(false);
    await press("Спробувати ще раз");
    expect(reload).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain("Немає звʼязку");
    expect(screen.getByText("решта сторінки")).toBeTruthy();
    setOnline(true);
    await press("Спробувати ще раз");
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("інша помилка сторінки не перезавантажує: вистачає ще однієї спроби", async () => {
    chunk.failure = new Error("збій");
    await open();
    await screen.findByRole("alert");
    chunk.failure = null;
    await press("Спробувати ще раз");
    expect(await screen.findByText("відкрито")).toBeTruthy();
    expect(reload).not.toHaveBeenCalled();
  });
});

it("вхід у 3D памʼятає обрив чанка, навіть коли першим відмовив знімок світу", async () => {
  setOnline(false);
  vi.mocked(readWorldSnapshot).mockImplementation(() => Promise.reject(new TypeError("Failed to fetch")));
  await PLACES[0][1]();
  expect((await screen.findByRole("alert")).textContent).toContain("Немає звʼязку");
  setOnline(true);
  await press("Спробувати ще раз");
  expect(reload).toHaveBeenCalledTimes(1);
});

it("про невдалий вхід звітуємо раз, навіть коли не приїхав сам чанк зі звітом", async () => {
  chunk.lostPart = "world-opening";
  await PLACES[0][1]();
  expect((await screen.findByRole("alert")).textContent).toContain("Світ не завантажився");
  expect(vi.mocked(captureGameEvent).mock.calls).toEqual([["game_world_failed", { reason: "server", device: "computer" }]]);
  await press("Спробувати ще раз");
  expect(reload).toHaveBeenCalledTimes(1);
});

it("аркуш без оболонки майстерні закриває її й каже чому", async () => {
  chunk.lostPart = "WorkshopDialog";
  const change = vi.fn();
  show(<><Toaster /><HeroLookDialog persId={7} name="Каель" portraitUrl={null} isOpen onOpenChange={change} onPortraitChange={vi.fn()} /></>);
  expect(await screen.findByText(/Майстерня не завантажилася/)).toBeTruthy();
  expect(change).toHaveBeenCalledWith(false);
  await press("Оновити");
  expect(reload).toHaveBeenCalledTimes(1);
});
