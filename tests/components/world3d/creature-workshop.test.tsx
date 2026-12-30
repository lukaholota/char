// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { CreatureWorkshop, type CreatureWorkshopProps } from "@/components/games/world3d/workshop/creature/CreatureWorkshop";
import type { CreatureRecipe } from "@/rules/world3d/creatures/creature-recipe";

const { shown, session, removeImage, FakeViewer } = vi.hoisted(() => {
  const shown: CreatureRecipe[] = [];
  class FakeViewer {
    constructor(_host: unknown, options: { onPhase: (phase: string) => void }) { queueMicrotask(() => options.onPhase("ready")); }
    show(look: CreatureRecipe) { shown.push(look); }
    aim() {} setLight() {} play() {} turn() {} zoom() {} dispose() {}
  }
  return { shown, session: { user: { id: "1" } }, FakeViewer, removeImage: vi.fn(async () => ({ ok: true })) };
});
vi.mock("@/components/games/world3d/workshop/look-viewer", async (load) => ({ ...(await load<object>()), LookViewer: FakeViewer }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: session }) }));
vi.mock("@/lib/actions/game-token-images", () => ({ setMapCreatureImageAction: removeImage }));

const WOLF: CreatureRecipe = { body: "wolf", dyes: "timber", scale: 0.72 };
const sent: { url: string; recipe: CreatureRecipe | null }[] = [];
let shelf: Map<string, string>;
let refuse: string | null;

beforeEach(() => {
  shown.length = sent.length = 0;
  refuse = null;
  session.user.id = "1";
  shelf = new Map();
  vi.stubGlobal("localStorage", { getItem: (key: string) => shelf.get(key) ?? null, setItem: (key: string, value: string) => void shelf.set(key, value), removeItem: (key: string) => void shelf.delete(key) });
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    if (refuse) return Response.json({ error: "bad_look", reason: refuse }, { status: 400 });
    sent.push({ url, recipe: JSON.parse(String(init.body)).recipe });
    return Response.json({ ok: true });
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const open = (more: Partial<CreatureWorkshopProps> = {}, creatureKey: string | null = "wolf", customImageKey: string | null = null) => {
  const props: CreatureWorkshopProps = { world: { sessionId: 3, sceneId: 9 }, creature: { id: 5, label: "Сірий", creatureKey, tokenSize: "medium", customImageKey, imageUrl: null }, size: "MEDIUM", shown: WOLF, isStandingAsHero: false, modelId: null, modelVersion: null, onSaved: vi.fn(), onImageChange: vi.fn(), ...more };
  render(<Dialog open><DialogContent aria-describedby={undefined}><CreatureWorkshop {...props} /></DialogContent></Dialog>);
  return props;
};
const pickTab = (name: string) => fireEvent.click(within(screen.getByRole("navigation", { name: "Що змінюємо" })).getByRole("button", { name }));
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const choose = (group: string, name: string) => fireEvent.click(within(screen.getByRole("radiogroup", { name: group })).getByRole("radio", { name }));
const isApplyDisabled = () => (screen.getByRole("button", { name: "Застосувати" }) as HTMLButtonElement).disabled;

it("частини й колір видно одразу, а на поле йдуть після «Застосувати»", async () => {
  const { onSaved } = open();
  expect(isApplyDisabled()).toBe(true);
  pickTab("Частини");
  choose("Крила", "Дракон");
  pickTab("Колір");
  choose("Забарвлення", "Червоне");
  const look = { ...WOLF, wings: "drake", dyes: "redScale" };
  expect(shown.at(-1)).toEqual(look);
  expect(sent).toHaveLength(0);
  expect(shelf.size).toBe(1);
  press("Застосувати");
  await waitFor(() => expect(onSaved).toHaveBeenCalled());
  expect(sent).toEqual([{ url: "/api/game-sessions/3/scenes/9/world/creatures/5/look", recipe: look }]);
  expect(shelf.size).toBe(0);
});

it("тіло без місць для частин каже, що зникло, і скасування все повертає", () => {
  open({ shown: { ...WOLF, head: "griffon" } });
  choose("Тіло", "Павук");
  expect(screen.getByText(/зникло: голова/)).toBeTruthy();
  pickTab("Частини");
  expect(screen.getByText(/не має місця/)).toBeTruthy();
  press("Скасувати зміну");
  expect(shown.at(-1)).toEqual({ ...WOLF, head: "griffon" });
});

it("вигляд як у бестіарії записується без власного рецепта", async () => {
  open({ shown: { ...WOLF, dyes: "frost" } });
  press("Як у бестіарії");
  press("Застосувати");
  await waitFor(() => expect(sent.map(({ recipe }) => recipe)).toEqual([null]));
});

it("істота без моделі не стає вовком: тіло вибирає майстер, а до того нічого не зберігається", () => {
  open({ shown: null }, "goblin");
  expect(screen.getByText("На полі фігурка з портретом")).toBeTruthy();
  expect(screen.getByText(/власної 3D-моделі ця істота не має/)).toBeTruthy();
  expect(within(screen.getByRole("radiogroup", { name: "Тіло" })).queryAllByRole("radio", { checked: true })).toEqual([]);
  expect(screen.queryByRole("button", { name: "Колір" })).toBeNull();
  expect(isApplyDisabled()).toBe(true);
  expect(shown).toEqual([]);
  expect(shelf.size).toBe(0);
  cleanup();
  open({ shown: null, isStandingAsHero: true }, "goblin");
  expect(screen.getByText("На полі людиноподібна постать")).toBeTruthy();
});

it("вибране тіло видно на превʼю, скасування повертає портрет, а фігурку можна вернути на поле", async () => {
  const { onSaved } = open({ shown: null }, null);
  choose("Тіло", "Дракон");
  const drake = { body: "drake", dyes: "redScale", scale: 1 };
  expect(shown.at(-1)).toEqual(drake);
  expect(screen.queryByRole("button", { name: "Показати, як було" })).toBeNull();
  press("Скасувати зміну");
  expect(isApplyDisabled()).toBe(true);
  expect(shelf.size).toBe(0);
  choose("Тіло", "Дракон");
  press("Застосувати");
  await waitFor(() => expect(onSaved).toHaveBeenCalled());
  cleanup();
  open({}, null);
  press("Прибрати вигляд із майстерні");
  await waitFor(() => expect(sent.map(({ recipe }) => recipe)).toEqual([drake, null]));
});

it("картинка майстра закриває вигляд: про це сказано, і її можна прибрати тут", async () => {
  const { onImageChange } = open({ shown: null }, "wolf", "custom.webp");
  expect(isApplyDisabled()).toBe(true);
  press("Прибрати картинку");
  await waitFor(() => expect(onImageChange).toHaveBeenCalled());
  expect(removeImage).toHaveBeenCalledWith(3, 5, null);
});

it("відмова лишає чернетку, і вона повертається лише тому, хто її робив", async () => {
  const { onSaved } = open();
  pickTab("Колір");
  choose("Забарвлення", "Синє");
  refuse = "Ця частина не сяде.";
  press("Застосувати");
  await waitFor(() => expect(isApplyDisabled()).toBe(false));
  expect(onSaved).not.toHaveBeenCalled();
  cleanup();
  session.user.id = "2";
  open();
  expect(shown.at(-1)).toEqual(WOLF);
  cleanup();
  session.user.id = "1";
  open();
  expect(shown.at(-1)).toEqual({ ...WOLF, dyes: "blueScale" });
});

it("статус називає те, що зараз на полі", () => {
  const read = () => screen.getAllByRole("status").map((line) => line.textContent);
  open();
  expect(read()).toContain("На полі саме такий вигляд");
  cleanup();
  open({ modelId: 8, modelVersion: 1 });
  expect(read()).toContain("На полі ваша модель");
});
