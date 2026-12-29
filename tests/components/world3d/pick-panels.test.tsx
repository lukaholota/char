// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { toast } from "sonner";
import { Scene } from "three";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { openLeapWatch } from "@/components/games/world3d/staging/leap-watch";
import { openSummonWatch } from "@/components/games/world3d/staging/summon-watch";
import { LeapControl, PushControl, SummonControl } from "@/components/games/world3d/PickPanels";
import { createWorldHudStore } from "@/components/games/world3d/session/world-hud-store";
import type { PointerTool } from "@/components/games/world3d/session/world-extension";
import { useLeapCastStore } from "@/lib/components/game/leap-cast";
import { useSummonCastStore } from "@/lib/components/game/summon-cast";
import { useDiceUIStore } from "@/lib/stores/diceUIStore";
import { EMPTY_RUNTIME, findPaintCode, type WorldNode } from "@/rules/world3d/nodes";
import { buildWorldSpace } from "@/rules/world3d/space";
import type { Vec3Mm } from "@/rules/world3d/units";
import type { ZoneShape } from "@/rules/world3d/zone-space";

const server = vi.hoisted(() => ({ listSummonSpellsAction: vi.fn(), summonMapCreatureAction: vi.fn() }));
vi.mock("sonner", () => ({ toast: { info: vi.fn(), error: vi.fn(), success: vi.fn() } }));
vi.mock("@/components/no-ai/NoAiModeProvider", () => ({ useModeRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/actions/game-area-spells", () => ({ listSummonSpellsAction: server.listSummonSpellsAction }));
vi.mock("@/lib/actions/game-sessions", () => ({ summonMapCreatureAction: server.summonMapCreatureAction }));

const slab = (id: string, at: Vec3Mm, size: Vec3Mm): WorldNode => ({ id, kind: "slab", at, yaw: 0, size, material: "planks", holes: [] });
const LEDGE_MM = 6200;
/// Плато 9 м, з x = 66 м — крутий схил на шість метрів і рівнина.
const cliff: WorldNode = {
  id: "cliff", kind: "terrain", at: [60_000, 0, 0], yaw: 0, cell: 1000, columns: 24, rows: 24, paint: findPaintCode("grass").repeat(24 * 24),
  heights: Array.from({ length: 25 * 25 }, (_, index) => 9000 - Math.min(6, Math.max(0, (index % 25) - 6)) * 1500),
};
const space = buildWorldSpace([
  cliff,
  slab("floor", [0, 0, 0], [40_000, 300, 40_000]),
  slab("ledge", [0, LEDGE_MM, 0], [6000, 300, 6000]),
  { id: "wall", kind: "wall", at: [-2000, LEDGE_MM, 0], yaw: 0, size: [300, 3000, 6000], material: "fieldstone", openings: [] },
], EMPTY_RUNTIME);
const buildActor = (key: string, at: Vec3Mm, mode = "walk") => ({ key, person: { conditions: [] }, view: { at, size: "MEDIUM", mode, isFoe: false, ability: { budgetsMm: { fly: mode === "fly" ? 9000 : 0 } } } });
const PERSON = { key: "hero:1", name: "Каель", persId: 5, target: { persId: 5 } };

let tool: PointerTool | null = null;
let ground: Vec3Mm = [0, 0, 0];

function buildWorld(at: Vec3Mm, { mode = "walk", push = {}, message = undefined as string | undefined, zones = [] as ZoneShape[] } = {}) {
  const hud = createWorldHudStore();
  const actors = [buildActor("hero:1", at, mode), buildActor("creature:2", [at[0] - 1500, at[1], at[2]])];
  const order = vi.fn(async () => ({ ok: true, commandId: "c", push, message }));
  const crew = { list: () => actors, find: (key: string) => actors.find((actor) => actor.key === key) ?? null, mark: vi.fn() };
  const context = {
    stage: { scene: new Scene(), space, rig: { want: { yaw: 0 } } }, crew, hud, host: document.createElement("div"), wake: vi.fn(), findOwnKey: () => "hero:1",
    picker: { listAll: () => [{ kind: "ground", at: ground }] }, readSize: () => ({ width: 1, height: 1 }), sync: { order, refresh: vi.fn(), snapshot: { zones } }, readView: () => ({ myRole: "PLAYER" }),
  };
  const session = { context, takeTool: (next: PointerTool | null) => { tool = next; } };
  return { hud, order, context, props: { person: PERSON, session, hud } as never };
}

const tapGround = (at: Vec3Mm) => act(() => { ground = at; tool!.tap({ x: 0, y: 0 } as never); });
const press = (...codes: string[]) => act(async () => codes.forEach((code) => tool!.press(code, {} as KeyboardEvent)));

const openPush = () => {
  fireEvent.keyDown(screen.getByRole("button", { name: "Ще" }), { key: "Enter" });
  fireEvent.click(screen.getByRole("menuitem", { name: "Відкинути" }));
};

beforeEach(() => {
  useLeapCastStore.setState({ cast: null });
  useSummonCastStore.setState({ cast: null });
});
afterEach(() => {
  cleanup();
  useDiceUIStore.getState().close();
});

it("поштовх з краю показує падіння наперед, а шкоду лише пропонує кинути", async () => {
  const { order, props } = buildWorld([2500, LEDGE_MM, 0], { push: { movedMm: 1524, stoppedBy: null, fallMm: LEDGE_MM, dice: 2 } });
  render(<PushControl {...props} />);
  openPush();
  expect(screen.getByText("Зсунеться на 5 фт")).toBeTruthy();
  expect(screen.getByText(/^Впаде на 20 фт: 2к6 шкоди$/)).toBeTruthy();
  expect(order).not.toHaveBeenCalled();
  await press("Enter");
  expect(JSON.parse(JSON.stringify(order.mock.calls))).toEqual([[{ kind: "push", actor: { kind: "hero", memberId: 1 }, from: [1500, LEDGE_MM, 0], feet: 5 }]]);
  expect(tool).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Шкода від падіння: 2к6" }));
  expect(useDiceUIStore.getState().rollContext).toMatchObject({ rollTarget: { persId: 5 }, isCreatureRoll: true, actions: [{ label: "Шкода", count: 2, sides: 6 }] });
  expect(screen.queryByRole("button", { name: /Шкода від падіння/ })).toBeNull();
});

it("поштовх над крутим схилом каже про зʼїзд до й після", async () => {
  const slid = "Каель зʼїжджає схилом на 25 фт";
  const { props } = buildWorld([65_500, 9000, 12_000], { push: { movedMm: 1524, stoppedBy: null, fallMm: 1536, dice: 0 }, message: slid });
  render(<PushControl {...props} />);
  openPush();
  expect(screen.getByText(/^Далі зʼїжджає схилом на \d+ фт$/)).toBeTruthy();
  await press("Enter");
  expect(screen.getByText(slid).getAttribute("role")).toBe("status");
});

it("стіна спиняє, стрілки міняють відстань і напрям, літун з краю не падає", async () => {
  const { props } = buildWorld([1000, LEDGE_MM, 0]);
  const { unmount } = render(<PushControl {...props} />);
  openPush();
  tapGround([-1800, LEDGE_MM, 0]);
  await press("ArrowUp", "ArrowUp");
  expect(screen.getByText(/далі (стіна|хтось стоїть)/)).toBeTruthy();
  expect(screen.getByText("15 фт")).toBeTruthy();
  unmount();
  render(<PushControl {...buildWorld([2500, LEDGE_MM, 0], { mode: "fly" }).props} />);
  openPush();
  expect(screen.queryByText(/Впаде/)).toBeNull();
});

const CAST = { roomId: 119, spell: "misty-step", name: "Туманний крок", turnId: "1:7", isPicking: true };

it("перенесення пояснює відмову й шле лише дозволене місце", async () => {
  const { order, props } = buildWorld([0, 0, 8000]);
  useLeapCastStore.setState({ cast: CAST });
  render(<LeapControl {...props} />);
  const confirm = () => screen.getByRole<HTMLButtonElement>("button", { name: "Перенестися" });
  expect(confirm().disabled).toBe(true);
  tapGround([0, 0, -8000]);
  expect(screen.getByText("Задалеко: дальність 30 фт")).toBeTruthy();
  await press("Enter");
  expect(order).not.toHaveBeenCalled();
  tapGround([0, 0, 5000]);
  expect(confirm().disabled).toBe(false);
  await press("Enter");
  expect(order).toHaveBeenCalledWith({ kind: "teleport", actor: { kind: "hero", memberId: 1 }, goal: [0, 0, 5000], spell: "misty-step" });
  expect(useLeapCastStore.getState().cast).toBeNull();
});

it("поки сторінку не перезавантажили, закритий вибір повертає витрачене раз, а перенесення — ні", async () => {
  const { hud, context, order, props } = buildWorld([0, 0, 8000]);
  const watch = openLeapWatch(context as never);
  const spending = { giveBack: vi.fn(), keep: vi.fn() };
  const open = () => act(() => useLeapCastStore.setState({ cast: { ...CAST, spending } }));
  open();
  expect(sessionStorage.getItem("holota-leap-cast")).not.toContain("spending");
  render(<LeapControl {...props} />);
  act(() => hud.setState({ isBusy: true }));
  await press("Escape");
  expect(spending.giveBack).not.toHaveBeenCalled();
  act(() => hud.setState({ isBusy: false }));
  await press("Escape");
  expect(useLeapCastStore.getState().cast).toBeNull();
  expect(spending.giveBack).toHaveBeenCalledTimes(1);
  open();
  act(() => watch.showPeople!({ id: 119, combat: { round: 1, currentId: 8 } } as never));
  expect(spending.giveBack).toHaveBeenCalledTimes(2);
  open();
  tapGround([0, 0, 5000]);
  await press("Enter");
  expect(order).toHaveBeenCalledTimes(1);
  expect(spending.keep).toHaveBeenCalledTimes(1);
  expect(spending.giveBack).toHaveBeenCalledTimes(2);
  watch.dispose();
});

it("перезавантаження закриває вибір і повертає витрачене раз, а поки сервер відповідає — лишає сам вибір", () => {
  const { hud, context } = buildWorld([0, 0, 8000]);
  const watch = openLeapWatch(context as never);
  const spending = { giveBack: vi.fn(), keep: vi.fn() };
  const leavePage = () => act(() => void window.dispatchEvent(new Event("pagehide")));
  act(() => useLeapCastStore.setState({ cast: { ...CAST, spending } }));
  act(() => hud.setState({ isBusy: true }));
  leavePage();
  expect(spending.giveBack).not.toHaveBeenCalled();
  expect(sessionStorage.getItem("holota-leap-cast")).toContain("misty-step");
  act(() => hud.setState({ isBusy: false }));
  leavePage();
  leavePage();
  expect(spending.giveBack).toHaveBeenCalledTimes(1);
  expect(sessionStorage.getItem("holota-leap-cast")).not.toContain("misty-step");
  watch.dispose();
  window.dispatchEvent(new Event("pageshow"));
});

it("після перезавантаження закритий вибір не губить заклинання: місце можна обрати до кінця ходу", async () => {
  const { hud, context, props } = buildWorld([0, 0, 8000]);
  const watch = openLeapWatch(context as never);
  act(() => useLeapCastStore.setState({ cast: CAST }));
  expect(hud.getState().selectedKey).toBe("hero:1");
  render(<LeapControl {...props} />);
  await press("Escape");
  expect(toast.info).toHaveBeenCalledWith("«Туманний крок» уже витрачено", { description: "Місце можна обрати в картці героя до кінця ходу." });
  fireEvent.click(screen.getByRole("button", { name: "Туманний крок: обрати місце" }));
  expect(screen.getByText("Торкніться місця, де опиниться герой.")).toBeTruthy();
  watch.showPeople!({ id: 119, combat: { round: 1, currentId: 7 } } as never);
  expect(useLeapCastStore.getState().cast).not.toBeNull();
  act(() => watch.showPeople!({ id: 119, combat: { round: 1, currentId: 8 } } as never));
  expect(useLeapCastStore.getState().cast).toBeNull();
  watch.dispose();
});

it("після перезавантаження в той самий хід вибір місця відкривається знову, а минулий хід названо", async () => {
  const reopen = async (turn: { round: number; currentId: number }, id = 119) => {
    vi.resetModules();
    const [{ openLeapWatch: openAgain }, { useLeapCastStore: restored }] = await Promise.all([import("@/components/games/world3d/staging/leap-watch"), import("@/lib/components/game/leap-cast")]);
    const { hud, context } = buildWorld([0, 0, 8000]);
    const watch = openAgain(context as never);
    watch.showPeople!({ id, combat: turn } as never);
    watch.dispose();
    return { selectedKey: hud.getState().selectedKey, cast: restored.getState().cast };
  };
  useLeapCastStore.setState({ cast: CAST });
  expect(await reopen({ round: 1, currentId: 7 })).toEqual({ selectedKey: "hero:1", cast: CAST });
  expect(await reopen({ round: 1, currentId: 8 })).toEqual({ selectedKey: null, cast: null });
  expect(toast.info).toHaveBeenCalledWith("Хід завершено: «Туманний крок» нікуди не переніс");
  expect((await reopen({ round: 1, currentId: 7 })).cast).toBeNull();
});

it("тінь поштовху спиняє суцільна зона, як і на сервері", () => {
  const wall: ZoneShape = { spell: "wall-of-force", ruleset: "RULES_2014", volume: { shape: "wall", origin: [1500, 0, 0], sizeFeet: 20, points: [[1500, 0, -3000], [1500, 0, 3000]], heightFeet: 10, widthFeet: 1 / 48 } };
  render(<PushControl {...buildWorld([0, 0, 0], { zones: [wall] }).props} />);
  openPush();
  expect(screen.queryByText("Зсунеться на 5 фт")).toBeNull();
});

const STEED = { engName: "Find Steed", name: "Пошук скакуна", isKnown: true, creatures: [{ key: "warhorse", name: "Бойовий кінь", isChainOnly: false, size: "LARGE" }, { key: "mastiff", name: "Мастиф", isChainOnly: false, size: "MEDIUM" }] };
const HORSE_ORDER = { kind: "summon", actor: { kind: "hero", memberId: 1 }, spellEngName: "Find Steed", creatureKey: "warhorse", goal: [3000, 0, 8000] };

async function openSummon(at: Vec3Mm = [0, 0, 8000]) {
  server.listSummonSpellsAction.mockResolvedValue({ ok: true, value: [STEED] });
  const world = buildWorld(at);
  const spending = { giveBack: vi.fn(), keep: vi.fn() };
  useSummonCastStore.setState({ cast: { sessionId: 119, spellEngName: "Find Steed", spending } });
  render(<SummonControl {...world.props} sessionId={119} />);
  fireEvent.click(await screen.findByRole("button", { name: "Бойовий кінь" }));
  expect(server.listSummonSpellsAction).toHaveBeenLastCalledWith(119, PERSON.persId);
  return { ...world, spending };
}
const findSummonButton = () => screen.getByRole<HTMLButtonElement>("button", { name: "Прикликати" });
const listOrders = (order: ReturnType<typeof vi.fn>) => JSON.parse(JSON.stringify(order.mock.calls)) as [object, string][];

it("прикликання: істоту обрано, місце з її розміром, один наказ і витрачений слот", async () => {
  const { order, spending } = await openSummon();
  expect(server.summonMapCreatureAction).not.toHaveBeenCalled();
  expect(screen.getByText("Торкніться місця, де зʼявиться істота. Дальність 30 фт.")).toBeTruthy();
  expect(findSummonButton().disabled).toBe(true);
  tapGround([1000, 0, 8000]);
  expect(screen.getByText("Тут істота не поміститься")).toBeTruthy();
  tapGround([0, 0, -8000]);
  expect(screen.getByText("Задалеко: дальність 30 фт")).toBeTruthy();
  await press("Enter");
  expect(order).not.toHaveBeenCalled();
  tapGround([3000, 0, 8000]);
  await press("Enter");
  expect(listOrders(order)).toEqual([[HORSE_ORDER, expect.any(String)]]);
  expect([spending.keep.mock.calls.length, spending.giveBack.mock.calls.length]).toEqual([1, 0]);
  expect(toast.success).toHaveBeenCalledWith("«Бойовий кінь» уже поруч");
  expect(useSummonCastStore.getState().cast).toBeNull();
});

it("після відмови сервера вибір лишається, повтор іде з тим самим номером, а нове місце — з новим", async () => {
  const { order, spending } = await openSummon();
  order.mockResolvedValue(null as never);
  tapGround([3000, 0, 8000]);
  await press("Enter");
  await press("Enter");
  tapGround([-3500, 0, 8000]);
  await press("Enter");
  const ids = listOrders(order).map(([, id]) => id);
  expect([ids[0] === ids[1], ids[1] === ids[2]]).toEqual([true, false]);
  expect([spending.keep.mock.calls.length, spending.giveBack.mock.calls.length]).toEqual([0, 0]);
  await press("Escape");
  expect([spending.keep.mock.calls.length, spending.giveBack.mock.calls.length]).toEqual([0, 1]);
});

it("«Інша істота» повертає до вибору й нічого не витрачає і не повертає", async () => {
  const { order, spending } = await openSummon();
  fireEvent.click(screen.getByRole("button", { name: "Інша істота" }));
  expect(await screen.findByRole("button", { name: "Мастиф" })).toBeTruthy();
  expect(tool).toBeNull();
  expect([order.mock.calls.length, spending.keep.mock.calls.length, spending.giveBack.mock.calls.length]).toEqual([0, 0, 0]);
});

it("вихід зі світу повертає слот раз, а без героя у світі закляття лишається спрацьованим", () => {
  const { context } = buildWorld([0, 0, 8000]);
  const cast = (spending: object) => act(() => useSummonCastStore.setState({ cast: { sessionId: 119, spellEngName: "Find Steed", spending } as never }));
  const left = { giveBack: vi.fn(), keep: vi.fn() };
  const watch = openSummonWatch(context as never);
  cast(left);
  watch.dispose!();
  expect([left.keep.mock.calls.length, left.giveBack.mock.calls.length]).toEqual([0, 1]);
  const absent = { giveBack: vi.fn(), keep: vi.fn() };
  const lonely = openSummonWatch({ ...context, findOwnKey: () => null } as never);
  cast(absent);
  expect([absent.keep.mock.calls.length, absent.giveBack.mock.calls.length]).toEqual([1, 0]);
  expect(toast.info).toHaveBeenCalledWith("Вашого героя ще немає у світі", expect.anything());
  expect(useSummonCastStore.getState().cast).toBeNull();
  lonely.dispose!();
});

it("закляття майстра показує лише картка того героя, з чийого листа його накинуто", async () => {
  server.listSummonSpellsAction.mockResolvedValue({ ok: true, value: [STEED] });
  const { props } = buildWorld([0, 0, 8000]);
  const showCards = (casterPersId: number) => {
    useLeapCastStore.setState({ cast: { ...CAST, isPicking: false, casterPersId } });
    useSummonCastStore.setState({ cast: { sessionId: 119, spellEngName: "Find Steed", casterPersId } });
    return render(<><LeapControl {...props} /><SummonControl {...props} sessionId={119} /></>);
  };
  const other = showCards(6);
  expect(other.container.childElementCount).toBe(0);
  other.unmount();
  showCards(5);
  expect(screen.getByRole("button", { name: "Туманний крок: обрати місце" })).toBeTruthy();
  expect(await screen.findByRole("button", { name: "Бойовий кінь" })).toBeTruthy();
});

it("героя майстра ще немає у світі: перенесення повертає слот, а прикликання радить «Загін»", () => {
  const { context } = buildWorld([0, 0, 8000]);
  const absent = { ...context, findOwnKey: () => null, readView: () => ({ myRole: "GM" }) } as never;
  const watches = [openLeapWatch(absent), openSummonWatch(absent)];
  const [leap, summon] = [{ giveBack: vi.fn(), keep: vi.fn() }, { giveBack: vi.fn(), keep: vi.fn() }];
  act(() => useLeapCastStore.setState({ cast: { ...CAST, casterPersId: 5, spending: leap } }));
  act(() => useSummonCastStore.setState({ cast: { sessionId: 119, spellEngName: "Find Steed", casterPersId: 5, spending: summon } }));
  expect([leap.giveBack.mock.calls.length, summon.keep.mock.calls.length, summon.giveBack.mock.calls.length]).toEqual([1, 1, 0]);
  expect(toast.info).toHaveBeenLastCalledWith("Вашого героя ще немає у світі", { description: "Закляття спрацювало, а істоту можна додати із «Загону»." });
  watches.forEach((watch) => watch.dispose!());
});
