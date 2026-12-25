// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LootCard } from "@/components/games/world3d/loot/LootCard";
import { LootRequests } from "@/components/games/world3d/loot/LootRequests";
import { BagControl } from "@/components/games/world3d/loot/HeroBag";
import { createWorldHudStore } from "@/components/games/world3d/session/world-hud-store";
import { toLootThing, type LootRequestView, type LootView } from "@/rules/world3d/loot";
import { openHands } from "./open-hands";

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/games/9", useRouter: () => router }));

beforeEach(() => router.refresh.mockClear());
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });

const POTIONS: LootView = { id: 7, at: [0, 0, 0], nodeId: null, look: "potion", quantity: 5, isUnidentified: false, name: "Зілля лікування", item: { kind: "magic", id: 3 }, page: "/magic-items/3", charges: null, canTake: true, asksGm: false, gm: null };
const chest = toLootThing("chest-1", "Скриня", { at: [0, 0, 0], nodeId: "chest-1" });
const lying = toLootThing("loot:7", "Зілля лікування ×5", { at: [0, 0, 0], nodeId: null });
const AWAKE = { lifeState: { kind: "up" }, conditions: { conditions: [] } };

function openRoom({ isMaster = false, items = [] as LootView[], requests = [] as LootRequestView[] } = {}) {
  const send = vi.fn(async (_order: Record<string, unknown>) => true);
  const hud = createWorldHudStore();
  hud.setState({ loot: { items, requests }, actors: [{ key: "hero:1", canMove: true }, { key: "hero:2", canMove: isMaster }] as never });
  const view = { id: 9, viewedSceneId: 4, myRole: isMaster ? "GM" : "PLAYER", isArchived: false, creatures: [], combat: null, members: [{ heroId: 1, persId: 5, persName: "Каель", ...AWAKE }, { heroId: 2, persId: 6, persName: "Торвальд", ...AWAKE }] } as never;
  const session = { hands: { send, approach: vi.fn() }, wake: vi.fn(), context: { world: { sessionId: 9, sceneId: 4 } } } as never;
  return { send, hud, view, session };
}

it("зі стосу беруть стільки, скільки сказали, і видно, хто й що отримає", () => {
  const { send, ...room } = openRoom({ items: [POTIONS] });
  render(<LootCard {...room} thing={lying} reach="near" />);
  expect(screen.getByText("Хто забирає: Каель")).toBeTruthy();
  expect(screen.getByText(/не вдягнено й не налаштовано/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Скільки взяти: менше" }));
  fireEvent.click(screen.getByRole("button", { name: "Взяти: Зілля лікування" }));
  expect(send).toHaveBeenCalledWith({ kind: "loot-take", actor: { kind: "hero", memberId: 1 }, lootId: 7, quantity: 4 });
});

it("здалеку взяти не можна, а про вміст скрині картка не каже нічого", () => {
  const room = openRoom();
  render(<LootCard {...room} thing={chest} reach="far" />);
  expect(screen.getByRole("button", { name: "Підійти" })).toBeTruthy();
  expect(screen.getByText("Підійдіть, щоб зазирнути всередину.")).toBeTruthy();
  expect(screen.queryByText("Порожньо")).toBeNull();
  expect(screen.queryByRole("button", { name: /Взяти|каталогу/ })).toBeNull();
});

it("герой, що не може діяти, речі не бере: замість кнопок — пояснення", () => {
  const room = openRoom({ items: [POTIONS] });
  render(<LootCard {...room} thing={lying} reach="helpless" />);
  expect(screen.getByText("Зараз не може діяти")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Взяти|Підійти/ })).toBeNull();
});

it("невпізнане гравець просить у майстра, чуже для нього замкнено", () => {
  const strange: LootView = { ...POTIONS, quantity: 1, nodeId: "chest-1", name: "Каблучка з темним каменем", item: null, page: null, isUnidentified: true, asksGm: true };
  const room = openRoom({ items: [strange, { ...POTIONS, id: 8, nodeId: "chest-1", name: "Меч присяги", canTake: false }] });
  render(<LootCard {...room} thing={chest} reach="near" />);
  expect(screen.getByRole("button", { name: "Попросити: Каблучка з темним каменем" })).toBeTruthy();
  expect(screen.getByText("Майстер лишив це для інших")).toBeTruthy();
  expect(screen.getByText("Усередині: 2")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Меч присяги/ })).toBeNull();
});

it("майстер міняє умови, не чіпаючи кількості, яка могла поменшати", () => {
  const { send, ...room } = openRoom({ isMaster: true, items: [{ ...POTIONS, gm: { disguise: "", isHidden: true, needsApproval: false, allowed: [] } }] });
  render(<LootCard {...room} thing={lying} reach="far" />);
  fireEvent.click(screen.getByRole("button", { name: "Умови: Зілля лікування" }));
  fireEvent.click(screen.getByRole("switch", { name: "Приховано від гравців" }));
  fireEvent.click(screen.getByRole("button", { name: "Торвальд" }));
  fireEvent.click(screen.getByRole("button", { name: "Зберегти умови" }));
  expect(send).toHaveBeenCalledWith({ kind: "loot-change", lootId: 7, change: { look: "potion", disguise: "", isHidden: false, isUnidentified: false, needsApproval: false, allowed: [2] } });
});

it("подарунок приймає лише той, кому його дають", () => {
  const gift: LootRequestView = { id: 11, kind: "give", name: "Довгий меч", quantity: 1, fromName: "Торвальд", toName: "Каель", toMemberId: 1, canAccept: true };
  const { send, ...room } = openRoom({ requests: [gift, { ...gift, id: 12, canAccept: false, fromName: "Каель", toName: "Торвальд" }] });
  render(<LootRequests {...room} />);
  expect(screen.getAllByRole("button").map(({ textContent }) => textContent)).toEqual(["Прийняти", "Відмовити", "Скасувати"]);
  fireEvent.click(screen.getByRole("button", { name: "Прийняти" }));
  expect(send).toHaveBeenCalledWith({ kind: "loot-answer", requestId: 11, isAccepted: true });
});

it("свою річ передають вибраному героєві, після чого спорядження перечитується", async () => {
  const read = vi.fn(async () => new Response(JSON.stringify([{ item: { kind: "weapon", id: 2 }, name: "Довгий меч", quantity: 2, note: null }])));
  vi.stubGlobal("fetch", read);
  const { send, ...room } = openRoom();
  render(<BagControl {...room} memberId={1} />);
  fireEvent.click(screen.getByRole("button", { name: "Речі" }));
  fireEvent.click(await screen.findByRole("button", { name: "Довгий меч ×2" }));
  expect(screen.getByText("Отримає: Торвальд")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Передати" }));
  expect(send).toHaveBeenCalledWith({ kind: "loot-give", actor: { kind: "hero", memberId: 1 }, item: { kind: "weapon", id: 2 }, quantity: 1, toMemberId: 2 });
  await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(2));
});

it("збій читання спорядження видно, і його можна повторити", async () => {
  const read = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(new Response("[]"));
  vi.stubGlobal("fetch", read);
  const room = openRoom();
  render(<BagControl {...room} memberId={1} />);
  fireEvent.click(screen.getByRole("button", { name: "Речі" }));
  expect((await screen.findByRole("alert")).textContent).toBe("Не вдалося прочитати спорядження");
  fireEvent.click(screen.getByRole("button", { name: "Повторити" }));
  expect(await screen.findByText("У спорядженні порожньо.")).toBeTruthy();
});

const GIFT: LootRequestView = { id: 11, kind: "give", name: "Довгий меч", quantity: 1, fromName: "Торвальд", toName: "Каель", toMemberId: 1, canAccept: true };

it.each([
  ["узяли річ із землі", { loot: { items: [], requests: [GIFT] } }],
  ["зі стосу взяли частину", { loot: { items: [{ ...POTIONS, quantity: 3 }], requests: [GIFT] } }],
  ["на подарунок відповіли", { loot: { items: [POTIONS], requests: [] } }],
  ["річ передано між власними героями", { bagMoves: 1 }],
])("відкритий лист перечитується один раз: %s", (_name, change) => {
  vi.useFakeTimers();
  const { hud, session } = openRoom({ items: [POTIONS], requests: [GIFT] });
  render(<LootRequests session={session} hud={hud} />);
  act(() => hud.setState({ phase: "ready" }));
  act(() => hud.setState({ loot: { items: [{ ...POTIONS, at: [900, 0, 0] }], requests: [GIFT] } }));
  act(() => vi.advanceTimersByTime(1000));
  expect(router.refresh).not.toHaveBeenCalled();
  act(() => hud.setState(change));
  act(() => hud.setState({ isBusy: true }));
  act(() => vi.advanceTimersByTime(1000));
  expect(router.refresh).toHaveBeenCalledOnce();
});

it("лист дізнається лише про прийнятий наказ про річ", async () => {
  const { hands, hud, reply } = openHands();
  await hands.send({ kind: "loot-give", actor: { kind: "hero", memberId: 1 }, item: { kind: "weapon", id: 2 }, quantity: 1, toMemberId: 2 });
  await hands.send({ kind: "rest", actor: { kind: "hero", memberId: 1 } } as never);
  expect(hud.getState().bagMoves).toBe(1);
  reply.value = { ok: false, message: "Цієї речі тут уже немає" } as typeof reply.value;
  await hands.send({ kind: "loot-take", actor: { kind: "hero", memberId: 1 }, lootId: 7, quantity: 1 });
  expect(hud.getState().bagMoves).toBe(1);
});

it("відповідь і знімок про ту саму річ перечитують лист один раз", () => {
  vi.useFakeTimers();
  const { hud, session } = openRoom({ items: [POTIONS] });
  render(<LootRequests session={session} hud={hud} />);
  act(() => hud.setState({ phase: "ready" }));
  act(() => hud.setState({ bagMoves: 1 }));
  act(() => vi.advanceTimersByTime(100));
  act(() => hud.setState({ loot: { items: [], requests: [] } }));
  act(() => vi.advanceTimersByTime(1000));
  expect(router.refresh).toHaveBeenCalledOnce();
});
