// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { HeroLookDialog } from "@/components/games/hero-workshop/HeroLookDialog";
import { findLookRaces } from "@/lib/content/look-races";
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
  server = { revision: 1, draftRevision: 1, look: null, draft: null, model: null, weapons: [], sheet: SHEET, races: findLookRaces() };
  const shelf = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (key: string) => shelf.get(key) ?? null, setItem: (key: string, value: string) => void shelf.set(key, value), removeItem: (key: string) => void shelf.delete(key) });
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (url === "/api/world-assets") return Response.json({ assets: [], used: { assets: 0, bytes: 0 }, quota: { assets: 1, bytes: 1 }, canImport: false });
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

it("майстерня відкривається на расі, а категорії названо звичними словами", async () => {
  await openWorkshop();
  expect(within(screen.getByRole("region", { name: "Раса" })).getByRole("radio", { name: "Ельф" }).getAttribute("aria-checked")).toBe("true");
  const tabs = within(screen.getByRole("navigation", { name: "Що змінюємо" })).getAllByRole("button").map((tab) => tab.textContent);
  expect(tabs).toEqual(["Раса", "Тіло", "Обличчя", "Шкіра", "Волосся", "Одяг", "Поза", "Образи"]);
});

it("готовий образ видно одразу, на полі — лише після «Застосувати»", async () => {
  await openWorkshop();
  pickTab("Образи");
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
  pickTab("Образи");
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
  pickTab("Образи");
  const status = () => screen.getAllByRole("status").map((line) => line.textContent);
  expect(status()).toContain("На полі ваша модель");
  press("Прибрати модель");
  await waitFor(() => expect(status()).toContain("Ще не застосовано"));
  expect(orders).toEqual([expect.objectContaining({ change: "model", assetId: null })]);
  press("Кинути");
  press("Застосувати");
  await waitFor(() => expect(status()).toContain("На полі саме такий вигляд"));
});

it("кожна стороння робота в маніфесті має читабельну назву", () => {
  const { sources } = JSON.parse(readFileSync("public/world3d/figures/manifest.json", "utf8")) as { sources: { title?: string }[] };
  expect(sources.filter(({ title }) => !title || /^[\w.-]+\.\w+$|^[a-z\d]+(_[a-z\d]+)+$/.test(title))).toEqual([]);
});

it("автори моделей завантажуються з маніфесту лише після розкриття", async () => {
  await openWorkshop();
  const askServer = fetch;
  const answers = [new Response(null, { status: 500 }), Response.json({ sources: [
    { author: "Скульптор", license: "CC-BY-4.0", source: "https://example.com/orc", title: "Голова орка" },
    { author: "Лабораторія", license: "MIT", source: "https://example.com/face", notice: "head/LICENSE.txt" },
  ] })];
  const readManifest = vi.fn();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => (url.endsWith("/figures/manifest.json") ? (readManifest(), answers.shift()) : askServer(url, init))));
  pickTab("Образи");
  expect(readManifest).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Автори моделей"));
  fireEvent.click(await screen.findByRole("button", { name: "Спробувати ще раз" }));
  expect(await screen.findByText("Скульптор")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Голова орка" }).getAttribute("href")).toBe("https://example.com/orc");
  expect(screen.getByRole("link", { name: "CC BY 4.0" }).getAttribute("href")).toBe("https://creativecommons.org/licenses/by/4.0/");
  expect(screen.getByRole("link", { name: "MIT" }).getAttribute("href")).toBe("/world3d/figures/head/LICENSE.txt");
  expect(readManifest).toHaveBeenCalledTimes(2);
});

it("будь-який колір береться з видимої палітри чи з підписаної кнопки власного", async () => {
  await openWorkshop();
  pickTab("Шкіра");
  const colors = screen.getByRole("group", { name: "Колір шкіри" });
  expect(within(colors).getByText("Свій колір: відкрити палітру")).toBeTruthy();
  fireEvent.click(within(colors).getByRole("button", { name: "Синій" }));
  await waitFor(() => expect(shown.at(-1)?.body.skin).toBe("#26395a"));
  fireEvent.change(within(colors).getByLabelText("Колір шкіри: свій колір"), { target: { value: "#12ab34" } });
  await waitFor(() => expect(shown.at(-1)?.body.skin).toBe("#12ab34"));
});
