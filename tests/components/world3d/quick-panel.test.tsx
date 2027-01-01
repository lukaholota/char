// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AddPanel } from "@/components/games/world3d/quick/AddPanel";
import { ScenePanel } from "@/components/games/world3d/quick/ScenePanel";
import { createWorldHudStore } from "@/components/games/world3d/session/world-hud-store";
import type { WorldSession } from "@/components/games/world3d/session/world-session";
import { buildLiveNodes, findLiveId } from "@/rules/world3d/combat/live-builds";
import type { WorldNode } from "@/rules/world3d/nodes";
import type { GameSessionView } from "@/server/db/game-sessions";

vi.mock("@/components/games/AddMapCreaturesDialog", () => ({ AddMapCreaturesDialog: () => null }));
vi.mock("@/components/games/QuickNpcDialog", () => ({ QuickNpcDialog: () => null }));
vi.mock("@/components/games/world3d/staging/loot-spot", () => ({
  LootSpot: class {
    constructor(_kit: unknown, onSpot: (at: number[]) => void) { onSpot([1000, 0, 2000]); }
    outline() {}
    dispose() {}
  },
}));

const send = vi.fn();
const takeTool = vi.fn();
const onPerson = vi.fn();
const startPlacing = vi.fn();
const onHero = vi.fn();
const lookAt = vi.fn();
const lamp: WorldNode = { id: "lamp", at: [0, 0, 0], yaw: 0, kind: "light", style: "lantern", name: "Ліхтар", color: "#ffffff", intensity: 1, range: 5000 } as unknown as WorldNode;
const block = (id: string, group: string): WorldNode => ({ id, at: [0, 0, 0], yaw: 0, kind: "block", size: [1000, 1000, 1000], material: "planks", shape: "box", group });
const CREATURES = [4, 5].map((id) => ({ id, label: `Гоблін ${id}`, imageUrl: null, borderColor: null, controllerHeroId: null, isDown: false, conditions: [] }));
const HERO = { heroId: 1, persId: 7, persName: "Каель", lifeState: { kind: "up" }, conditions: { conditions: [] } };
const showPanel = (Panel: typeof AddPanel, nodes: WorldNode[], hiddenGroups: { group: string | null; count: number }[] = [], { people = {}, placed = [] as string[] } = {}) => {
  const hud = createWorldHudStore();
  hud.setState({ nodes, actors: placed.map((key) => ({ key })) as never });
  const session = { hands: { send, startPlacing }, takeTool, navigator: { lookAt }, sync: { snapshot: { hiddenGroups }, document: { settings: { hour: 18.5, isUnderground: false, levels: [] } } }, context: { world: { sessionId: 1, sceneId: 5 } } } as unknown as WorldSession;
  render(<Panel view={{ members: [], creatures: [], scenes: [{ id: 5, name: "Млин" }, { id: 6, name: "Печера" }], ...people } as unknown as GameSessionView} session={session} hud={hud} onPerson={onPerson} onHero={onHero} onClose={() => {}} />);
  return hud;
};
const tap = async (name: string | RegExp) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));

beforeEach(() => void [onPerson, startPlacing].forEach((spy) => spy.mockReset()));
beforeEach(() => send.mockReset().mockResolvedValue(true));
afterEach(cleanup);

it("«Героя на стіл» веде туди, де додають персонажа", async () => {
  showPanel(AddPanel, []);
  await tap("Героя на стіл");
  expect(onHero).toHaveBeenCalledOnce();
});

it("барикада стає одним наказом, а «Скасувати» прибирає саме її", async () => {
  showPanel(AddPanel, []);
  await tap("Барикада");
  await tap("Повернути");
  await tap("Поставити");
  const [order, , commandId] = send.mock.calls[0];
  expect(order).toEqual({ kind: "live-place", build: "barricade", at: [1000, 0, 2000], yaw: 45 });
  await tap(/Поставлено: Барикада/);
  expect(send.mock.calls[1][0]).toEqual({ kind: "live-remove", liveId: findLiveId(commandId) });
  expect(screen.queryByRole("button", { name: /Скасувати/ })).toBeNull();
});

it("після загубленої відповіді той самий наказ іде з тим самим номером, а далі — з новим", async () => {
  showPanel(AddPanel, []);
  await tap("Мішки");
  send.mockResolvedValueOnce(null);
  await tap("Поставити");
  await tap("Поставити");
  await tap("Мішки");
  await tap("Поставити");
  const [lost, again, next] = send.mock.calls.map(([, , commandId]) => commandId);
  expect(again).toBe(lost);
  expect(next).not.toBe(lost);
});

it("прибрану збірку повертає на те саме місце", async () => {
  const liveId = findLiveId(crypto.randomUUID());
  showPanel(ScenePanel, buildLiveNodes(liveId, "table", [3000, 0, 0], 90, () => 0)!);
  expect(screen.queryByRole("heading", { name: "Групи обʼєктів" })).toBeNull();
  await tap(/^Прибрати «Перекинутий стіл/);
  await tap(/Скасувати/);
  expect(send.mock.calls.map(([order]) => order)).toEqual([{ kind: "live-remove", liveId }, { kind: "live-place", build: "table", at: [3000, 0, 0], yaw: 90 }]);
});

it("друга збірка має номер у рядку, поставленні й скасуванні, а внутрішньої назви групи ніде не видно", async () => {
  const hud = showPanel(AddPanel, []);
  await tap("Барикада");
  await tap("Поставити");
  const second = findLiveId(send.mock.calls[0][2]);
  const nodes = [...buildLiveNodes("live-ffffffffffff", "barricade", [9000, 0, 0], 0, () => 0)!, ...buildLiveNodes(second, "barricade", [0, 0, 0], 0, () => 0, "Барикада 2")!];
  act(() => hud.setState({ nodes }));
  expect(screen.getByRole("button", { name: /Поставлено: Барикада 2/ })).toBeTruthy();
  cleanup();
  render(<ScenePanel session={{ hands: { send }, sync: { snapshot: {}, document: { settings: { hour: 18.5, isUnderground: false, levels: [] } } } } as unknown as WorldSession} hud={hud} onClose={() => {}} />);
  await tap("Прибрати «Барикада 2»");
  expect(screen.getByRole("button", { name: /Прибрано: Барикада 2/ })).toBeTruthy();
  expect(screen.queryByRole("heading", { name: "Групи обʼєктів" })).toBeNull();
  expect(document.body.textContent).not.toContain("Барикада ffff");
});

it("перехід на іншу сцену — без другого місця, на цю — з двома", async () => {
  showPanel(AddPanel, []);
  await tap("Перехід");
  expect(screen.queryByRole("button", { name: "Млин" })).toBeNull();
  await tap("Печера");
  await tap("Перехід");
  await tap("Вибрати вихід на цій сцені");
  await tap("Створити");
  expect(send.mock.calls.map(([order]) => order)).toEqual([{ kind: "live-passage", at: [1000, 0, 2000], to: { scene: 6 } }, { kind: "live-passage", at: [1000, 0, 2000], to: { at: [1000, 0, 2000] } }]);
  expect(takeTool).toHaveBeenLastCalledWith(null);
});

it("світло й групи: дія, стан і скасування; сховане стоїть першим і його видно майстрові", async () => {
  showPanel(ScenePanel, [lamp, block("a", "Вежа"), block("b", "Вежа")], [{ group: "Міст", count: 4 }, { group: null, count: 1 }]);
  await tap("Загасити «Ліхтар, Інше»");
  await tap(/Скасувати/);
  await tap("Сховати групу «Вежа»");
  await tap("Показати групу «Міст»");
  await tap(/Скасувати/);
  await tap("Показати групу «Без групи»");
  expect(screen.queryByRole("button", { name: /Скасувати/ })).toBeNull();
  expect(send.mock.calls.map(([order]) => order)).toEqual([
    { kind: "light", nodeId: "lamp", state: "off" }, { kind: "light", nodeId: "lamp", state: "on" },
    { kind: "group-hide", group: "Вежа", isHidden: true }, { kind: "group-hide", group: "Міст", isHidden: false }, { kind: "group-hide", group: "Міст", isHidden: true },
    { kind: "group-hide", group: null, isHidden: false },
  ]);
});

it("однакові світильники розрізняються за місцем і номером, а дотик по назві веде камеру до них", async () => {
  const candle = (id: string, group: string, y: number) => ({ id, at: [1000, y, 2000], yaw: 0, kind: "light", style: "candle", color: 1, power: 1, reach: 5000, group }) as WorldNode;
  showPanel(ScenePanel, [candle("one", "Таверна", 1000), candle("two", "Таверна", 1000), candle("three", "Хата", 1000)]);
  expect(screen.getByRole("region", { name: "Світло · Таверна" }).textContent).toMatch(/Свічка 1.*Свічка 2/);
  expect(screen.getByRole("button", { name: "Загасити «Свічка, Хата»" })).toBeTruthy();
  await tap(/^Свічка 2/);
  expect(lookAt).toHaveBeenCalledWith([1000, 1000, 2000], { distance: 10 });
});

it("майстер міняє час доби за столом і повертає попередній", async () => {
  showPanel(ScenePanel, []);
  expect(screen.getByRole("radio", { name: "Вечір" }).getAttribute("aria-checked")).toBe("true");
  await act(async () => void fireEvent.click(screen.getByRole("radio", { name: "Ніч" })));
  await tap(/Скасувати/);
  expect(send.mock.calls.map(([order]) => order)).toEqual([{ kind: "hour", hour: 23 }, { kind: "hour", hour: null }]);
});

it("майстер прибирає дощ за столом і повертає погоду світу", async () => {
  showPanel(ScenePanel, []);
  await act(async () => void fireEvent.click(screen.getByRole("radio", { name: "Дощ" })));
  await tap(/Скасувати/);
  expect(send.mock.calls.map(([order]) => order)).toEqual([{ kind: "weather", weather: "rain" }, { kind: "weather", weather: null }]);
});

it("відмова сервера не обіцяє скасування", async () => {
  showPanel(ScenePanel, [lamp]);
  send.mockResolvedValue(null);
  await tap("Загасити «Ліхтар, Інше»");
  expect(screen.queryByRole("button", { name: /Скасувати/ })).toBeNull();
});

it("«Додати»: хто ще не на сцені — ставлять, істота й герой зі сцени ведуть до себе, героя поза сценою — ставлять так само", async () => {
  showPanel(AddPanel, [], [], { people: { creatures: CREATURES, members: [HERO, { ...HERO, heroId: 2, persId: 8, persName: "Торвальд" }] }, placed: ["creature:4", "hero:1"] });
  await tap("Поставити «Гоблін 5»");
  await tap("Поставити «Торвальд»");
  expect(startPlacing.mock.calls).toEqual([["creature:5"], ["hero:2"]]);
  await tap("Показати «Гоблін 4»");
  expect(onPerson).toHaveBeenCalledWith("creature:4");
  await tap("Показати «Каель»");
  expect(onPerson).toHaveBeenLastCalledWith("hero:1");
  await tap("Поставити всіх героїв на мапу");
  expect(send).toHaveBeenCalledWith({ kind: "enter" });
});

it("«Додати»: усі стоять — блоку «Ще не на сцені» нема, і гравець без персонажа його не тримає", () => {
  showPanel(AddPanel, [], [], { people: { creatures: [], members: [HERO, { ...HERO, heroId: 2, persId: null, persName: null }] }, placed: ["hero:1"] });
  expect(screen.queryByText("Ще не на сцені")).toBeNull();
});
