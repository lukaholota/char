// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { HeroLookDialog } from "@/components/games/hero-workshop/HeroLookDialog";
import type { HeroRecipe } from "@/rules/world3d/appearance";

const { shown, FakeViewer } = vi.hoisted(() => {
  const shown: HeroRecipe[] = [];
  class FakeViewer {
    constructor(_host: unknown, options: { onPhase: (phase: string) => void }) { queueMicrotask(() => options.onPhase("ready")); }
    show(look: HeroRecipe) { shown.push(look); }
    aim() {} setLight() {} play() {} turn() {} zoom() {} dispose() {}
    async takePortrait() { return null; }
  }
  return { shown, FakeViewer };
});
vi.mock("@/components/games/world3d/workshop/look-viewer", async (load) => ({ ...(await load<object>()), LookViewer: FakeViewer }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { user: { id: "1" } } }) }));
vi.mock("@/lib/actions/pers-portraits", () => ({ uploadPersPortrait: vi.fn() }));

const SHEET = { seed: 7, race: "ELF_2014", className: "RANGER_2014", armor: null, weapons: [], hasShield: false };
let server: Record<string, unknown>;
const orders: Record<string, unknown>[] = [];

beforeEach(() => {
  shown.length = orders.length = 0;
  server = { revision: 1, draftRevision: 1, look: null, draft: null, model: null, weapons: [], sheet: SHEET };
  const shelf = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (key: string) => shelf.get(key) ?? null, setItem: (key: string, value: string) => void shelf.set(key, value), removeItem: (key: string) => void shelf.delete(key) });
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === "PUT") {
      const order = JSON.parse(String(init.body));
      orders.push(order);
      if (order.change === "draft") server = { ...server, draft: order.look, draftRevision: (server.draftRevision as number) + 1 };
      if (order.change === "apply") server = { ...server, look: server.draft, draft: null, revision: (server.revision as number) + 1 };
      if (order.change === "model") server = { ...server, model: order.assetId === null ? null : { assetId: order.assetId, version: 1 }, revision: (server.revision as number) + 1 };
    }
    return Response.json(server);
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const openWorkshop = async () => {
  render(<HeroLookDialog persId={7} name="Каель" portraitUrl={null} isOpen onOpenChange={vi.fn()} onPortraitChange={vi.fn()} />);
  await screen.findByRole("navigation", { name: "Що змінюємо" }, { timeout: 10_000 });
  await waitFor(() => expect(shown).not.toHaveLength(0));
};
const pickTab = (name: string) => fireEvent.click(within(screen.getByRole("navigation", { name: "Що змінюємо" })).getByRole("button", { name }));
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

it("закрите вікно нічого не вантажить і не питає сервер", () => {
  render(<HeroLookDialog persId={7} name="Каель" portraitUrl={null} isOpen={false} onOpenChange={vi.fn()} onPortraitChange={vi.fn()} />);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});

it("готовий образ видно одразу, на полі — лише після «Застосувати»", async () => {
  await openWorkshop();
  const before = shown.at(-1);
  const names = screen.getAllByRole("button").map((button) => button.textContent ?? "");
  press(names[names.indexOf("Зробити з героя портрет") + 1]);
  await waitFor(() => expect(shown.at(-1)).not.toEqual(before));
  expect(orders.some(({ change }) => change === "apply")).toBe(false);
  press("Застосувати");
  await waitFor(() => expect(orders.map(({ change }) => change)).toEqual(["draft", "apply"]));
  expect(server.look).toEqual(shown.at(-1));
  await screen.findByText("На полі саме такий вигляд");
});

it("скасування з клавіатури повертає попередній вигляд", async () => {
  await openWorkshop();
  const before = shown.at(-1);
  press("Кинути");
  await waitFor(() => expect(shown.at(-1)).not.toEqual(before));
  fireEvent.keyDown(screen.getByRole("button", { name: "Кинути" }), { code: "KeyZ", ctrlKey: true });
  await waitFor(() => expect(shown.at(-1)).toEqual(before));
});

it("повторний дотик до категорії згортає панель", async () => {
  await openWorkshop();
  pickTab("Волосся");
  expect(screen.getByRole("region", { name: "Волосся" })).toBeTruthy();
  pickTab("Волосся");
  expect(screen.queryByRole("region", { name: "Волосся" })).toBeNull();
});

it("статус шапки сам підтверджує застосування й власну модель, без окремих повідомлень", async () => {
  server.model = { assetId: 4, version: 1 };
  await openWorkshop();
  const status = () => screen.getAllByRole("status").map((line) => line.textContent);
  expect(status()).toContain("На полі ваша модель");
  press("Прибрати модель");
  await waitFor(() => expect(status()).toContain("Ще не застосовано"));
  expect(orders).toEqual([expect.objectContaining({ change: "model", assetId: null })]);
  press("Кинути");
  press("Застосувати");
  await waitFor(() => expect(status()).toContain("На полі саме такий вигляд"));
});
