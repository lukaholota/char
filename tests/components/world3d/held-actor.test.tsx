// @vitest-environment jsdom
import { Vector3 } from "three";
import { toast } from "sonner";
import { describe, expect, it, vi } from "vitest";
import { PLACE_PROBLEMS } from "@/rules/world3d/movement/place";
import type { WorldReply } from "@/rules/world3d/protocol";
import type { Vec3Mm } from "@/rules/world3d/units";
import { FAR, openHands, place, toActor, toGround, UNREACHABLE, YARD } from "./open-hands";

vi.mock("sonner", () => ({ toast: { info: vi.fn() } }));

const CALM_AIR = new Vector3();
const NEWCOMER = "creature:4";

function takeNewcomer(key = NEWCOMER) {
  const table = openHands();
  table.under.value = [toGround(FAR)];
  table.hands.startPlacing(key);
  const pass = (seconds: number) => { for (let left = seconds; left > 0; left -= 0.05) table.hands.update(0.05, CALM_AIR); };
  return { ...table, pass, readProblem: () => table.hud.getState().placingProblem, findFeet: () => table.crew.findCarried()!.figure.root.parent!.position };
}
const settle = () => new Promise((resolve) => setTimeout(resolve));

describe("фігура в руці майстра", () => {
  it("летить за курсором ще до першого натискання", () => {
    const { hands, pass, crew, orders } = takeNewcomer();
    hands.hover({ x: 1, y: 1, isAdditive: false });
    pass(1.5);
    const { spot } = lastMotion(crew);
    expect([spot.x, spot.z]).toEqual([expect.closeTo(FAR[0] / 1000, 1), expect.closeTo(FAR[2] / 1000, 1)]);
    expect(spot.y).toBeGreaterThan(0.6);
    expect(orders).toEqual([]);
  });

  it("одягає справжній вигляд, щойно його прочитано", async () => {
    const { crew, readNewcomer, hands, hud } = openHands();
    readNewcomer.mockResolvedValue({ size: "LARGE", look: null });
    hands.startPlacing(NEWCOMER);
    expect(crew.findCarried()!.view.size).toBe("MEDIUM");
    await settle();
    expect(crew.findCarried()!.view.size).toBe("LARGE");
    expect(hud.getState().isPlacingBodiless).toBe(true);
    readNewcomer.mockResolvedValue({ size: "LARGE", look: { model: "bard" } });
    hands.startPlacing("hero:9");
    expect(hud.getState().isPlacingBodiless).toBe(false);
  });

  it("клавіші одразу ведуть фігуру: фокус переходить із кнопки на стіл", () => {
    const { hands, host } = openHands();
    host.tabIndex = 0;
    document.body.append(host);
    hands.startPlacing(NEWCOMER);
    expect(document.activeElement).toBe(host);
  });

  it("слова над велетнем не виходять за край екрана й не ховаються під стрічку портретів", () => {
    const { hands, overlay } = takeNewcomer();
    hands.update(0.05, CALM_AIR);
    const { transform } = (overlay.lastElementChild as HTMLElement).style;
    expect(transform).toContain("calc(792px - 100%)");
    expect(transform).toContain("calc(592px - 100%)");
    expect(transform).toContain("var(--world-strip, 0px)");
  });

  it("поставив хтось інший — каже, що фігура вже на сцені", () => {
    const { people, hands, hud } = takeNewcomer();
    people.push({ ...people[2], key: NEWCOMER });
    hands.refresh();
    expect(toast.info).toHaveBeenCalledWith(expect.stringContaining("уже на сцені"));
    expect(hud.getState().placingKey).toBeNull();
  });

  it("падає туди, де відпустили, і лишає руку, коли стала на сцену", async () => {
    const { tap, orders, hud, hands, people, pass } = takeNewcomer();
    tap(toGround(FAR));
    expect(orders).toEqual([{ kind: "place", actor: { kind: "creature", creatureId: 4 }, goal: place(FAR) }]);
    await settle();
    expect(hud.getState()).toMatchObject({ placingKey: null, placingProblem: null });
    expect(hands.isHolding()).toBe(true);
    people.push({ ...people[2], key: NEWCOMER, view: { ...people[2].view, at: place(FAR) } });
    hands.refresh();
    pass(1);
    expect(hands.isHolding()).toBe(false);
  });

  it("«Переставити» не зривається, коли світ оновився", () => {
    const { hands, hud } = takeNewcomer("hero:2");
    hands.refresh();
    expect(hud.getState().placingKey).toBe("hero:2");
    expect(hands.isHolding()).toBe(true);
  });

  it("клавіатурою: стрілка веде, Enter ставить", async () => {
    const { hands, orders } = takeNewcomer();
    hands.press("ArrowRight");
    hands.press("Enter");
    await settle();
    expect(orders).toHaveLength(1);
  });
});

describe("кожна невдача має слова, а фігура лишається в руці", () => {
  const expectStillHeld = ({ hud, hands }: ReturnType<typeof takeNewcomer>) => {
    expect(hud.getState().placingKey).toBe(NEWCOMER);
    expect(hands.isHolding()).toBe(true);
  };

  it("тицьнули повз землю", () => {
    const table = takeNewcomer();
    table.tap([]);
    expect(table.readProblem()).toContain("Наведіть на підлогу");
    expect(table.orders).toEqual([]);
    expectStillHeld(table);
  });

  it("тут не стати", () => {
    const table = takeNewcomer();
    table.tap(toGround(UNREACHABLE));
    expect(Object.values(PLACE_PROBLEMS)).toContain(table.readProblem());
    expect(table.orders).toEqual([]);
    expectStillHeld(table);
  });

  it("стіл ще зайнятий", () => {
    const table = takeNewcomer();
    table.hud.setState({ isBusy: true });
    table.tap(toGround(FAR));
    table.pass(1);
    expect(table.readProblem()).toContain("Зачекайте");
    table.hud.setState({ isBusy: false });
    table.pass(0.05);
    expect(table.readProblem()).toBeNull();
    expectStillHeld(table);
  });

  it("стіл відмовив — його слова, без звʼязку — свої", async () => {
    const table = takeNewcomer();
    table.reply.value = { ok: false, reason: "blocked", message: "Місце зайняте" } as WorldReply;
    table.tap(toGround(FAR));
    await settle();
    expect(table.readProblem()).toBe("Місце зайняте");
    table.reply.value = null as unknown as WorldReply;
    table.tap(toGround(FAR));
    await settle();
    expect(table.readProblem()).toContain("немає звʼязку");
    expectStillHeld(table);
  });

  it("тицьнули в іншу фігуру: земля під нею теж місце", () => {
    const { tap, orders } = takeNewcomer();
    tap([toActor("hero:1"), toGround(YARD)]);
    const [order] = orders as { goal: Vec3Mm }[];
    expect(Math.hypot(order.goal[0] - YARD[0], order.goal[2] - YARD[2])).toBeGreaterThan(500);
  });
});

function lastMotion(crew: ReturnType<typeof openHands>["crew"]) {
  const update = crew.findCarried()!.figure.update as unknown as { mock: { lastCall: [{ spot: Vector3 }] } };
  return update.mock.lastCall[0];
}
