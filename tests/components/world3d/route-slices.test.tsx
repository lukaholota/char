// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TABLE_BUSY } from "@/components/games/world3d/session/world-hud-store";
import type { Picked } from "@/components/games/world3d/session/world-picker";
import type { WorldThing } from "@/rules/world3d/things";
import type { WorldNode } from "@/rules/world3d/nodes";
import { buildWorldSpace } from "@/rules/world3d/space";
import { toMm, type Vec3Mm } from "@/rules/world3d/units";
import { FAR, openHands, place, toGround, UNREACHABLE, YARD } from "./open-hands";

const quick = vi.hoisted(() => ({ isOn: false }));
vi.mock("@/components/games/world-client", async (load) => ({ ...(await load<object>()), readQuickMove: () => quick.isOn }));

const NEAR: Vec3Mm = [-9000, 0, 5000];
const ASIDE: Vec3Mm = [8000, 0, 0];
const MOVED = "Героя переставили. Вкажіть місце ще раз";
const slab = (id: string, at: Vec3Mm, size: Vec3Mm): WorldNode => ({ id, kind: "slab", at, yaw: 0, size, material: "planks", holes: [] });
const FLOOR = slab("floor", [0, 0, 0], [40_000, 300, 40_000]);
const ISLE: Vec3Mm = [0, 0, 30_000];
/// Острів за прірвою: дороги туди шукають довго й не знаходять.
const SHORES = [FLOOR, slab("isle", ISLE, [6000, 300, 6000])];
const BRIDGE = slab("bridge", [0, 0, 23_500], [3000, 300, 9000]);
/// Тут не стати: місце всередині кладки.
const makeBlock = (z: number): WorldNode => ({ id: `block${z}`, kind: "wall", at: [8000, 0, z], yaw: 0, size: [6000, 8000, 1200], material: "planks", openings: [] });
const toSpot = (at: Vec3Mm) => ({ kind: "ground", at }) as Picked;

/// Скільки коштує один погляд на годинник: 0 — усе вміщається в перший шматок, 10 — шматок має один крок.
let lookMs = 0;
let now = 0;
beforeEach(() => {
  [lookMs, now, quick.isOn] = [10, 0, false];
  vi.spyOn(performance, "now").mockImplementation(() => (now += lookMs));
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
});
afterEach(() => void vi.useRealTimers());

const finish = async () => {
  for (let round = 0; round < 20; round++) {
    vi.runAllTimers();
    await Promise.resolve();
  }
};
const settleNow = (act: () => void) => {
  lookMs = 0;
  act();
  lookMs = 10;
};
const readGoals = (orders: readonly unknown[]) => orders.map((order) => (order as { goal: Vec3Mm }).goal);
const openTable = (...terms: Parameters<typeof openHands>) => {
  const table = openHands(...terms);
  const read = () => table.hud.getState();
  const putHero = (at: Vec3Mm) => Object.assign(table.people[0].view, { at: place(at), revision: table.people[0].view.revision + 1 });
  return { ...table, read, putHero };
};

describe("довгий пошук шляху", () => {
  it("віддає екран між шматками й не каже «не пройти», доки не дошукав", async () => {
    const { read, tap } = openTable();
    tap(toGround(FAR));
    expect(read()).toMatchObject({ plan: null, problem: null });
    let slices = 0;
    for (; vi.getTimerCount(); slices++) {
      expect(read()).toMatchObject({ plan: null, problem: null });
      vi.advanceTimersToNextTimer();
    }
    expect(slices).toBeGreaterThan(1);
    expect(read()).toMatchObject({ plan: { canStop: true }, problem: null });
  });

  it("у дотику шукає до 5 мс, а далі шматками по 15", () => {
    const { tap } = openTable(null, SHORES);
    lookMs = 1;
    const measure = (act: () => void) => {
      const from = now;
      act();
      return now - from;
    };
    expect(measure(() => tap(toSpot(ISLE)))).toBeLessThanOrEqual(8);
    const next = measure(() => vi.advanceTimersToNextTimer());
    expect(vi.getTimerCount()).toBe(1);
    expect(next).toBeGreaterThanOrEqual(15);
    expect(next).toBeLessThanOrEqual(18);
  });

  it("лишає на місці попередню лінію, доки не знайшов нову", async () => {
    const { hud, read, tap } = openTable();
    settleNow(() => tap(toGround(NEAR)));
    const shown = read().plan;
    const seen = new Set<unknown>();
    hud.subscribe(({ plan }) => seen.add(plan));
    tap(toGround(FAR));
    expect(read().plan).toBe(shown);
    await finish();
    expect(read().plan).not.toBe(shown);
    expect([...seen].filter((plan) => plan !== shown)).toEqual([read().plan]);
  });

  it("скасовує нова ціль: шлях до старої ціль не зʼявляється навіть на мить", async () => {
    const [table, plain] = [openTable(), openTable()];
    settleNow(() => plain.tap(toGround(NEAR)));
    const seen = new Set<number>();
    table.hud.subscribe(({ plan }) => plan && seen.add(plan.costMm));
    table.tap(toGround(FAR));
    table.tap(toGround(NEAR));
    expect(vi.getTimerCount()).toBe(1);
    await finish();
    expect([...seen]).toEqual([plain.read().plan!.costMm]);
  });

  it("скасовує Escape, і шлях уже не зʼявиться", async () => {
    const { hands, read, tap } = openTable();
    tap(toGround(FAR));
    expect(hands.press("Escape")).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    expect(read().plan).toBeNull();
  });

  it("зупиняється разом зі сценою", () => {
    const { hands, tap } = openTable();
    tap(toGround(FAR));
    hands.dispose();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("«Іти», поки шлях шукають", () => {
  type Table = ReturnType<typeof openTable>;
  it.each<[string, (table: Table) => void]>([
    ["кнопка", ({ hands }) => void hands.confirmMove()],
    ["другий дотик", ({ tap }) => tap(toGround(FAR))],
    ["Enter", ({ hands }) => void hands.press("Enter")],
  ])("%s чекає шляху й веде до нової цілі, а не до показаної", async (_, go) => {
    const table = openTable();
    settleNow(() => table.tap(toGround(NEAR)));
    table.tap(toGround(FAR));
    go(table);
    expect([table.orders, table.read().problem]).toEqual([[], null]);
    await finish();
    expect(readGoals(table.orders)).toEqual([place(FAR)]);
  });

  it("нікуди не веде, коли шляху не знайшлось: ні туди, ні до попередньої цілі", async () => {
    const { hands, orders, people, read, tap } = openTable(null, SHORES);
    Object.assign(people[0].view, { at: [0, 0, 0] });
    settleNow(() => tap(toSpot([2000, 0, 0])));
    settleNow(() => hands.press("Space"));
    tap(toSpot(ISLE));
    void hands.confirmMove();
    await finish();
    expect(orders).toEqual([]);
    expect(read()).toMatchObject({ problem: "Туди не пройти" });
    expect(read().plan).not.toBeNull();
  });

  it("не діє, коли людина вже показала інше місце", async () => {
    const { hands, orders, tap } = openTable();
    tap(toGround(FAR));
    void hands.confirmMove();
    tap(toGround(NEAR));
    await finish();
    expect(orders).toEqual([]);
  });

  it("швидкий рух рушає, щойно шлях знайдено", async () => {
    quick.isOn = true;
    const { orders, tap } = openTable();
    tap(toGround(FAR));
    expect(orders).toEqual([]);
    await finish();
    expect(readGoals(orders)).toEqual([place(FAR)]);
  });
});

describe("швидкі руки поверх повільного пошуку", () => {
  const budgetsMm = { walk: toMm(30), climb: toMm(15), swim: toMm(15), jump: toMm(15), fly: toMm(60) };
  const ROOFED = [FLOOR, slab("roof", [0, 4000, 8000], [4000, 300, 4000])];
  type Move = string | Vec3Mm | { pin: Vec3Mm };
  const play = async (moves: readonly Move[], isSlow: boolean, isFlyer: boolean) => {
    lookMs = isSlow ? 10 : 0;
    const { hands, orders, people, read, tap } = openTable(null, ROOFED);
    Object.assign(people[0].view, { at: [0, 0, 0], ability: isFlyer ? { strength: 10, ownSpeeds: [], budgetsMm } : undefined });
    Object.assign(people[1].view, { at: [0, 0, -8000] });
    for (const move of moves) {
      if (typeof move === "string") hands.press(move);
      else if ("pin" in move) tap({ kind: "ground", at: move.pin }, true);
      else tap({ kind: "ground", at: move });
    }
    await finish();
    return { plan: read().plan, problem: read().problem, orders };
  };
  const A: Vec3Mm = [5000, 0, 0], B: Vec3Mm = [5000, 0, 5000], UNDER_ROOF: Vec3Mm = [0, 0, 8000];

  it.each<[string, Move[], boolean?]>([
    ["точки пробілом", [A, "Space", B, "Space", [0, 0, 5000], "Enter"]],
    ["точки з Shift", [{ pin: A }, { pin: B }, "Enter"]],
    ["точка й стрілка", [A, "Space", "ArrowUp", "ArrowUp"]],
    ["зняти точку й показати далі", [A, "Space", B, "Space", "Backspace", [0, 0, 5000]]],
    ["стрілки одна за одною", ["ArrowRight", "ArrowRight", "ArrowDown", "Enter"]],
    ["стрілки крізь стелю", ["ArrowRight", "ArrowLeft", "ArrowLeft"]],
    ["вгору двічі", [A, "PageUp", "PageUp", "Enter"], true],
    ["висота лишається для нової цілі", [A, "PageUp", "PageUp", B], true],
    ["вгору раз і одразу далі", [A, "PageUp", B, "Enter"], true],
    ["під стелею вище не можна", [UNDER_ROOF, "PageUp", "PageUp", "PageUp"], true],
    ["висота й точка", [A, "PageUp", "Space", B, "PageDown", "Enter"], true],
  ])("%s: кінець той самий, що й за миттєвого", async (_, moves, isFlyer = false) => {
    const [slow, instant] = [await play(moves, true, isFlyer), await play(moves, false, isFlyer)];
    expect(slow).toEqual(instant);
    expect(instant.plan ?? instant.orders[0]).toBeTruthy();
  });

  it("висота, на яку не піднятись, наступної цілі не стосується", async () => {
    const { plan } = await play([UNDER_ROOF, "PageUp", "PageUp", A], true, true);
    expect(plan).toMatchObject({ heightMm: toMm(5) });
  });

  it.each([["приземлитись", "land"], ["тримати рівень", "keepLevel"]] as const)("«%s» чекає шляху й не губиться від нової цілі", async (_, act) => {
    const run = async (isSlow: boolean) => {
      lookMs = isSlow ? 10 : 0;
      const { hands, people, read, tap } = openTable(null, ROOFED);
      Object.assign(people[0].view, { at: [0, 3000, 0], mode: "fly", ability: { strength: 10, ownSpeeds: [], budgetsMm } });
      Object.assign(people[1].view, { at: [0, 0, -8000] });
      tap({ kind: "ground", at: A });
      if (act === "land") hands.press("PageUp");
      hands[act]();
      tap({ kind: "ground", at: B });
      await finish();
      return read().plan;
    };
    const instant = await run(false);
    expect(instant).toMatchObject({ heightMm: act === "land" ? 0 : 3000 });
    expect(await run(true)).toEqual(instant);
  });
});

describe("світ змінився, поки шлях шукають", () => {
  it("героя переставили: пошук стає, а людині кажуть чому", async () => {
    const { hands, orders, putHero, read, tap } = openTable();
    tap(toGround(FAR));
    void hands.confirmMove();
    putHero([-6400, 0, 8000]);
    hands.refresh();
    expect(read()).toMatchObject({ plan: null, problem: MOVED });
    await finish();
    expect([read().plan, orders]).toEqual([null, []]);
  });

  it.each([["ще шукали", false], ["вже знайшли", true]])("героя переставили, коли шлях від стрілки %s: наступна стрілка веде від героя", async (_, isFound) => {
    const { hands, orders, people } = openTable(null, [FLOOR]);
    const stand = (z: number) => {
      Object.assign(people[0].spot, { x: 0, y: 0, z: z / 1000 });
      Object.assign(people[0].view, { at: [0, 0, z], revision: z });
    };
    stand(0);
    hands.press("ArrowRight");
    if (isFound) await finish();
    stand(9000);
    hands.refresh();
    hands.press("ArrowRight");
    await finish();
    await hands.confirmMove();
    expect(readGoals(orders)).toEqual([[toMm(5), 0, 9000]]);
  });

  it("стрілка переступає перешкоду, хоч світ і оновився, поки вона стояла в стіні", async () => {
    const { hands, orders, people } = openTable(null, [FLOOR, makeBlock(1100)]);
    Object.assign(people[0].spot, { x: 8, y: 0, z: -0.9 });
    Object.assign(people[0].view, { at: [8000, 0, -900] });
    hands.press("ArrowDown");
    await finish();
    hands.refresh();
    hands.press("ArrowDown");
    await finish();
    await hands.confirmMove();
    expect(readGoals(orders)).toEqual([[8000, 0, 2 * toMm(5) - 900]]);
  });

  it("часті оновлення не починають пошук знову, а знайдене звіряють із новим натовпом", async () => {
    const { hands, people, read, tap } = openTable();
    tap(toGround(FAR));
    let slices = 0;
    for (; !read().plan && slices < 1000; slices++) {
      hands.refresh();
      vi.advanceTimersToNextTimer();
    }
    expect(read().plan).not.toBeNull();
    expect(vi.getTimerCount()).toBe(1);
    Object.assign(people[2].view, { at: place(FAR) });
    hands.refresh();
    await finish();
    expect(read()).toMatchObject({ plan: null });
    expect(read().problem).not.toBeNull();
  });

  it("натовп, що змінився посеред пошуку, врахують без нового оновлення", async () => {
    const { hands, people, read, tap } = openTable();
    tap(toGround(FAR));
    vi.advanceTimersToNextTimer();
    Object.assign(people[2].view, { at: place(FAR) });
    hands.refresh();
    await finish();
    expect(read()).toMatchObject({ plan: null });
    expect(read().problem).not.toBeNull();
  });

  it("герой став більшим посеред ходу: у вузький прохід уже не вміститься, шлях веде через стіну", async () => {
    const wallBeside = (id: string, x: number): WorldNode => ({ id, kind: "wall", at: [x, 0, 0], yaw: 0, size: [19_450, 8000, 400], material: "planks", openings: [] });
    const { hands, people, read, tap } = openTable(null, [FLOOR, wallBeside("west", -10_275), wallBeside("east", 10_275)]);
    const { view } = people[0];
    Object.assign(view, { at: [0, 0, -4000] });
    tap(toSpot([0, 0, 4000]));
    await finish();
    expect(read().plan?.costMm).toBe(8000);
    view.size = "LARGE";
    hands.refresh();
    await finish();
    expect(read().plan?.costMm).toBeGreaterThan(16_000);
  });

  it("стіни змінились: шукає в новому просторі, а «Іти» не забуває", async () => {
    const { hands, orders, people, read, stage, tap } = openTable(null, SHORES);
    Object.assign(people[0].view, { at: [0, 0, 0] });
    const goThrough = async (nodes: WorldNode[]) => {
      tap(toSpot(ISLE));
      void hands.confirmMove();
      stage.space = buildWorldSpace(nodes);
      hands.refresh();
      await finish();
    };
    await goThrough([...SHORES, BRIDGE]);
    expect(readGoals(orders)).toEqual([ISLE]);
    await goThrough(SHORES);
    expect([orders.length, read().problem]).toEqual([1, "Туди не пройти"]);
  });

  it("«стіл зайнятий» лишається, доки звірка шляху ще йде й після неї", async () => {
    const { hands, hud, read, tap } = openTable();
    settleNow(() => tap(toGround(FAR)));
    hud.setState({ problem: TABLE_BUSY });
    hands.refresh();
    expect(read().problem).toBe(TABLE_BUSY);
    await finish();
    expect(read()).toMatchObject({ plan: { canStop: true }, problem: TABLE_BUSY });
  });
});

describe("підхід до дверей", () => {
  const makeDoor = (at: Vec3Mm) => ({ key: "door", name: "Двері", at, yaw: 0 }) as unknown as WorldThing;
  const approach = async (nodes: WorldNode[], at: Vec3Mm) => {
    const { hands, orders, people, read } = openTable(null, nodes);
    Object.assign(people[0].view, { at: [0, 0, 0] });
    hands.approach(makeDoor(at));
    const isPatient = read().problem === null;
    await finish();
    const { problem } = read();
    await hands.confirmMove();
    return { isPatient, problem, goal: readGoals(orders)[0] ?? null };
  };

  it("веде до ближчого боку, а не до першого", async () => {
    expect(await approach([FLOOR], [0, 0, 6000])).toEqual({ isPatient: true, problem: null, goal: [0, 0, 4900] });
    expect(await approach([FLOOR], [0, 0, -6000])).toEqual({ isPatient: true, problem: null, goal: [0, 0, -4900] });
  });

  it("веде до єдиного досяжного, а як нема жодного — каже «не пройти»", async () => {
    expect((await approach([FLOOR, makeBlock(1100)], ASIDE)).goal).toEqual([8000, 0, -1100]);
    expect(await approach([FLOOR, makeBlock(1100), makeBlock(-1100)], ASIDE)).toEqual({ isPatient: true, problem: "Туди не пройти", goal: null });
    expect((await approach([FLOOR], UNREACHABLE)).problem).toBe("Туди не пройти");
  });

  it("стрілка після підходу веде від нової цілі", async () => {
    const { hands, orders, people, tap } = openTable(null, [FLOOR]);
    Object.assign(people[0].view, { at: [0, 0, 0] });
    settleNow(() => tap(toSpot(ASIDE)));
    hands.press("ArrowUp");
    hands.approach(makeDoor([0, 0, 6000]));
    await finish();
    hands.press("ArrowRight");
    await finish();
    await hands.confirmMove();
    expect(readGoals(orders)).toEqual([[1524, 0, 4900]]);
  });
});

it("мить без очікування: короткий шлях видно одразу після дотику", () => {
  lookMs = 0;
  const { read, tap } = openTable();
  tap(toGround([YARD[0] - 1000, 0, YARD[2]]));
  expect(read().plan).not.toBeNull();
  expect(vi.getTimerCount()).toBe(0);
});
