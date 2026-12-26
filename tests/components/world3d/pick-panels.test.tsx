// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { toast } from "sonner";
import { Scene } from "three";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { openLeapWatch } from "@/components/games/world3d/staging/leap-watch";
import { LeapControl, PushControl } from "@/components/games/world3d/PickPanels";
import { createWorldHudStore } from "@/components/games/world3d/session/world-hud-store";
import type { PointerTool } from "@/components/games/world3d/session/world-extension";
import { useLeapCastStore } from "@/lib/components/game/leap-cast";
import { useDiceUIStore } from "@/lib/stores/diceUIStore";
import { EMPTY_RUNTIME, findPaintCode, type WorldNode } from "@/rules/world3d/nodes";
import { buildWorldSpace } from "@/rules/world3d/space";
import type { Vec3Mm } from "@/rules/world3d/units";
import type { ZoneShape } from "@/rules/world3d/zone-space";

vi.mock("sonner", () => ({ toast: { info: vi.fn(), error: vi.fn() } }));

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
const PERSON = { key: "hero:1", name: "Каель", target: { persId: 5 } };

let tool: PointerTool | null = null;
let ground: Vec3Mm = [0, 0, 0];

function buildWorld(at: Vec3Mm, { mode = "walk", push = {}, message = undefined as string | undefined, zones = [] as ZoneShape[] } = {}) {
  const hud = createWorldHudStore();
  const actors = [buildActor("hero:1", at, mode), buildActor("creature:2", [at[0] - 1500, at[1], at[2]])];
  const order = vi.fn(async () => ({ ok: true, commandId: "c", push, message }));
  const crew = { list: () => actors, find: (key: string) => actors.find((actor) => actor.key === key) ?? null, mark: vi.fn() };
  const context = {
    stage: { scene: new Scene(), space, rig: { want: { yaw: 0 } } }, crew, hud, host: document.createElement("div"), wake: vi.fn(), findOwnKey: () => "hero:1",
    picker: { listAll: () => [{ kind: "ground", at: ground }] }, readSize: () => ({ width: 1, height: 1 }), sync: { order, refresh: vi.fn(), snapshot: { zones } },
  };
  const session = { context, takeTool: (next: PointerTool | null) => { tool = next; } };
  return { hud, order, context, props: { person: PERSON, session, hud } as never };
}

const tapGround = (at: Vec3Mm) => act(() => { ground = at; tool!.tap({ x: 0, y: 0 } as never); });
const press = (...codes: string[]) => act(async () => codes.forEach((code) => tool!.press(code, {} as KeyboardEvent)));

beforeEach(() => useLeapCastStore.setState({ cast: null }));
afterEach(() => {
  cleanup();
  useDiceUIStore.getState().close();
});

it("поштовх з краю показує падіння наперед, а шкоду лише пропонує кинути", async () => {
  const { order, props } = buildWorld([2500, LEDGE_MM, 0], { push: { movedMm: 1524, stoppedBy: null, fallMm: LEDGE_MM, dice: 2 } });
  render(<PushControl {...props} />);
  fireEvent.click(screen.getByRole("button", { name: "Штовхнути" }));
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
  fireEvent.click(screen.getByRole("button", { name: "Штовхнути" }));
  expect(screen.getByText(/^Далі зʼїжджає схилом на \d+ фт$/)).toBeTruthy();
  await press("Enter");
  expect(screen.getByText(slid).getAttribute("role")).toBe("status");
});

it("стіна спиняє, стрілки міняють відстань і напрям, літун з краю не падає", async () => {
  const { props } = buildWorld([1000, LEDGE_MM, 0]);
  const { unmount } = render(<PushControl {...props} />);
  fireEvent.click(screen.getByRole("button", { name: "Штовхнути" }));
  tapGround([-1800, LEDGE_MM, 0]);
  await press("ArrowUp", "ArrowUp");
  expect(screen.getByText(/далі (стіна|хтось стоїть)/)).toBeTruthy();
  expect(screen.getByText("15 фт")).toBeTruthy();
  unmount();
  render(<PushControl {...buildWorld([2500, LEDGE_MM, 0], { mode: "fly" }).props} />);
  fireEvent.click(screen.getByRole("button", { name: "Штовхнути" }));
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
  fireEvent.click(screen.getByRole("button", { name: "Штовхнути" }));
  expect(screen.queryByText("Зсунеться на 5 фт")).toBeNull();
});
