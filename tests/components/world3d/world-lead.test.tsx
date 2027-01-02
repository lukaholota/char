// @vitest-environment jsdom
import { PerspectiveCamera, Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useGameSessionLiveStore } from "@/lib/components/game/game-session-live-store";
import { useMapTargetingStore } from "@/lib/components/game/map-targeting";
import { TABLE_BUSY } from "@/components/games/world3d/session/world-hud-store";
import { RockCut } from "@/components/games/world3d/rock-cut";
import { WorldPicker, type Picked } from "@/components/games/world3d/session/world-picker";
import { EMPTY_RUNTIME, type WorldNode } from "@/rules/world3d/nodes";
import { WAYPOINTS_LIMIT } from "@/rules/world3d/path";
import type { WorldReply } from "@/rules/world3d/protocol";
import { buildWorldSpace } from "@/rules/world3d/space";
import { listWorldThings } from "@/rules/world3d/things";
import type { Vec3Mm } from "@/rules/world3d/units";
import { FAR, openHands, place, toActor, toGround, UNREACHABLE, YARD } from "./open-hands";

const quick = vi.hoisted(() => ({ isOn: false }));
vi.mock("@/components/games/world-client", async (load) => ({ ...(await load<object>()), readQuickMove: () => quick.isOn }));
afterEach(() => { quick.isOn = false; });

const door = { kind: "thing", thing: { key: "door", name: "Двері", at: YARD, yaw: 0 } } as unknown as Picked;

/// Годинник стоїть: перший шматок пошуку доводить справу до кінця, хоч би яка завантажена машина.
beforeEach(() => void vi.spyOn(performance, "now").mockReturnValue(0));

describe("річ, до якої сервер пустить", () => {
  const lamp: WorldNode = { id: "lamp", kind: "light", at: [YARD[0], 1500, YARD[2] - 2000], yaw: 0, style: "lantern", color: 0xffffff, power: 60, reach: 9000 };
  const floor: WorldNode = { id: "floor", kind: "slab", at: [0, 0, 0], yaw: 0, size: [40_000, 300, 40_000], material: "planks", holes: [] };
  const wall: WorldNode = { id: "wall", kind: "wall", at: [YARD[0], 0, YARD[2] - 1000], yaw: 0, size: [12_000, 3000, 200], material: "planks", openings: [] };
  const inspect = (nodes: WorldNode[], turn: { key: string; spentMm: number; dashes: number } | null = null) => {
    const { hands, hud } = openHands(turn, nodes);
    hands.inspect(listWorldThings(nodes, EMPTY_RUNTIME)[0]);
    return hud.getState().thing?.reach;
  };
  afterEach(() => useGameSessionLiveStore.setState({ view: null }));

  it("близьку річ за стіною не пропонує", () => {
    expect([inspect([lamp, floor]), inspect([lamp, floor, wall])]).toEqual(["near", "far"]);
  });

  it.each([["з 0 ПЗ", { isDown: true }], ["непритомний", { conditions: ["unconscious"] }]])("герой %s рукою не діє, а майстрові можна", (_, own) => {
    const reach = () => {
      const { hands, hud } = openHands(null, [lamp, floor], own);
      hands.inspect(listWorldThings([lamp, floor], EMPTY_RUNTIME)[0]);
      return hud.getState().thing?.reach;
    };
    expect(reach()).toBe("helpless");
    useGameSessionLiveStore.setState({ view: { myRole: "GM" } as never });
    expect(reach()).toBe("near");
  });

  it("у бою річ бере лише той, чий хід", () => {
    useGameSessionLiveStore.setState({ view: { myRole: "PLAYER", combat: {} } as never });
    expect([inspect([lamp, floor], { key: "hero:1", spentMm: 0, dashes: 0 }), inspect([lamp, floor], { key: "creature:9", spentMm: 0, dashes: 0 })]).toEqual(["near", "waiting"]);
  });
});

describe("«Що тут є» під довгим дотиком", () => {
  const makeSlab = (id: string, y: number, height: number): WorldNode => ({ id, kind: "slab", at: [0, y, 0], yaw: 0, size: [40_000, height, 40_000], material: "planks", holes: [] });
  const listRows = (nodes: WorldNode[]) => {
    const { hands, hud, under } = openHands(null, nodes);
    const camera = new PerspectiveCamera(50, 800 / 600);
    camera.position.set(-7.6, 14, 14);
    camera.lookAt(-7.6, 0, 5);
    camera.updateMatrixWorld();
    const stage = { nodes, space: buildWorldSpace(nodes), rig: { camera }, cutaway: { findTopLimit: (id: string) => (id === "upper" ? -Infinity : Infinity) }, rock: new RockCut(), world: {} };
    const picker = new WorldPicker(stage as never, { list: () => [] } as never, () => []);
    under.value = picker.listAll({ x: 400, y: 300 }, { width: 800, height: 600 });
    hands.menu({ x: 400, y: 300 });
    return { picked: under.value.length, rows: hud.getState().candidates?.map(({ note }) => note) ?? null };
  };

  it("ґрунт за кілька сантиметрів під підлогою не додає другого такого самого рядка", () => {
    const floor = makeSlab("floor", 0, 260);
    expect(listRows([floor, makeSlab("ground", -70, 400)])).toEqual({ picked: 2, rows: null });
    expect(listRows([floor, makeSlab("ground", -70, 400), makeSlab("cellar", -3048, 200)])).toEqual({ picked: 3, rows: ["цей рівень", "на 10 фт нижче"] });
  });

  it("килим, що перетинає межу «цього рівня», лишається одним рядком із підлогою", () => {
    expect(listRows([makeSlab("rug", 240, 20), makeSlab("floor", 215, 260), makeSlab("cellar", -3048, 200)]).rows).toEqual(["на 1 фт вище", "на 10 фт нижче"]);
  });
});

describe("вибір цілі кидка", () => {
  const roll = { kind: "ATTACK", label: "Лук" };
  beforeEach(() => useMapTargetingStore.setState({ targeting: { roll, picks: [], maxPicks: 1, isHeal: false } as never }));
  afterEach(() => useMapTargetingStore.setState({ targeting: null }));
  const readPicks = () => useMapTargetingStore.getState().targeting?.picks.length;

  it("дотик бере істоту за поручнем, а довгий дотик не пропонує «Стати тут»", () => {
    const { hands, hud, tap } = openHands();
    tap([door, toGround(FAR)]);
    expect(readPicks()).toBe(0);
    tap([door, toActor("creature:9"), toGround(FAR)]);
    expect(readPicks()).toBe(1);
    useMapTargetingStore.setState({ targeting: { roll, picks: [], maxPicks: 1, isHeal: false } as never });
    hands.menu({ x: 0, y: 0, isAdditive: false });
    expect([readPicks(), hud.getState().candidates]).toEqual([1, null]);
  });

  const HERO_AT = [0, 0, 2], GOBLIN_AT = [0.25, 0, 0];
  /// Камера дивиться згори: герой стоїть ближче й перекриває гобліна.
  const pickOnScreen = (isHeal: boolean, actors: readonly { key: string; spot: readonly number[] }[], x = 400) => {
    useMapTargetingStore.setState({ targeting: { roll, picks: [], maxPicks: 1, isHeal } as never });
    const camera = new PerspectiveCamera(50, 800 / 600, 0.1, 500);
    camera.position.set(0, 1.6, 9);
    camera.lookAt(0, 0.9, 0);
    camera.updateMatrixWorld();
    const list = () => actors.map(({ key, spot: [px, y, z] }) => ({ key, spot: new Vector3(px, y, z), radius: 0.4, place: { visible: true }, figure: { height: 1.8 } }));
    const stage = { nodes: [], rig: { camera }, cutaway: { findTopLimit: () => Infinity }, space: { ladders: [], findRayHit: () => null }, rock: new RockCut(), world: {} };
    const { tap } = openHands();
    tap(new WorldPicker(stage as never, { list } as never, () => []).listAll({ x, y: 300 }, { width: 800, height: 600 }));
    return useMapTargetingStore.getState().targeting?.picks.map((pick) => (pick as unknown as { key: string }).key);
  };
  const HERO = { key: "hero:1", spot: HERO_AT }, GOBLIN = { key: "creature:9", spot: GOBLIN_AT }, ALLY = { key: "hero:2", spot: HERO_AT };

  it("фігури перекрились: атака бере ворога, а не власного героя перед ним; лікування — ближчого, як досі", () => {
    expect(pickOnScreen(false, [HERO, GOBLIN])).toEqual(["creature:9"]);
    expect(pickOnScreen(true, [HERO, GOBLIN])).toEqual(["hero:1"]);
  });

  it("серед чужих атака бере найближчого до дотику на екрані, а не до камери", () => {
    expect([pickOnScreen(false, [ALLY, GOBLIN], 425), pickOnScreen(false, [ALLY, GOBLIN], 395)]).toEqual([["creature:9"], ["hero:2"]]);
  });

  it("дотик лише в себе вибирає себе", () => {
    expect(pickOnScreen(false, [HERO])).toEqual(["hero:1"]);
  });
});

describe("картка героя після переходу", () => {
  it("перехід вибирає героя тихо, а дотик по ньому відкриває картку", () => {
    const { tap, hud } = openHands();
    tap(toGround(FAR));
    expect(hud.getState()).toMatchObject({ selectedKey: "hero:1", isCardQuiet: true });
    tap(toActor("hero:1"));
    expect(hud.getState()).toMatchObject({ selectedKey: "hero:1", isCardQuiet: false });
  });
});

describe("учасника переставили, поки шлях показано", () => {
  const MOVED = "Героя переставили. Вкажіть місце ще раз";
  const openRoute = () => {
    const table = openHands();
    table.tap(toGround(FAR));
    expect(table.hud.getState().plan).not.toBeNull();
    const putHero = (at: Vec3Mm) => Object.assign(table.people[0].view, { at: place(at), revision: table.people[0].view.revision + 1 });
    return { ...table, putHero };
  };

  it("каже, чому шлях зник, і мовчить, щойно людина вкаже нове місце", () => {
    const { hands, hud, putHero, tap } = openRoute();
    putHero([-6500, 0, 6000]);
    hands.refresh();
    expect(hud.getState()).toMatchObject({ plan: null, problem: MOVED });
    hands.refresh();
    expect(hud.getState().problem).toBe(MOVED);
    tap(toGround(FAR));
    expect(hud.getState().problem).toBeNull();
    expect(hud.getState().plan).not.toBeNull();
  });

  it("власне «Іти», про яке світ дізнався раніше за відповідь, перестановкою не називає", async () => {
    const { hands, hud, putHero, sync } = openRoute();
    const reply = { ok: true, commandId: "c", move: { points: [place(YARD), place(FAR)], costMm: 1, durationMs: 1, supportId: null, actorRev: 2 } };
    const seen: (string | null)[] = [];
    sync.order = async () => {
      putHero(FAR);
      hands.refresh();
      seen.push(hud.getState().problem);
      return reply as unknown as WorldReply;
    };
    await hands.confirmMove();
    hands.refresh();
    expect([seen, hud.getState().problem, hud.getState().plan]).toEqual([[null], null, null]);
  });

  it("шлях, прибраний самою людиною, нічого не пояснює", () => {
    const { hands, hud, putHero } = openRoute();
    hands.press("Escape");
    putHero([-6500, 0, 6000]);
    hands.refresh();
    expect(hud.getState()).toMatchObject({ plan: null, problem: null });
  });
});

describe("шлях через точки", () => {
  let table: ReturnType<typeof openHands>;
  beforeEach(() => {
    table = openHands();
    table.tap(toGround(FAR));
  });

  it("герой, що спинився на півдорозі, іде, а примітка сервера лишається видимою", async () => {
    table.reply.value = { ok: true, commandId: "c", message: "Далі не пройти" };
    table.hands.press("Enter");
    await vi.waitFor(() => expect(table.hud.getState()).toMatchObject({ isBusy: false, plan: null, problem: "Далі не пройти" }));
    table.hands.refresh();
    expect(table.hud.getState().problem).toBe("Далі не пройти");
  });

  it("поки хід летить на сервер, картку «Іти» ховає, а після відмови зайнятого столу вертає", async () => {
    quick.isOn = true;
    const { hud, sync, tap } = openHands();
    const pending = Promise.withResolvers<null>();
    sync.order = () => pending.promise as never;
    tap(toGround(FAR));
    expect(hud.getState().isGoing).toBe(true);
    pending.resolve(null);
    await vi.waitFor(() => expect(hud.getState().isGoing).toBe(false));
    expect(hud.getState().plan).not.toBeNull();
  });

  it("крізь лаву швидкий рух сам не веде: показує небезпеку й чекає «Іти»", async () => {
    quick.isOn = true;
    const floor: WorldNode = { id: "floor", kind: "slab", at: [0, 0, 0], yaw: 0, size: [40_000, 300, 40_000], material: "planks", holes: [] };
    const lava: WorldNode = { id: "lava", kind: "water", style: "lava", at: [0, 100, 5900], yaw: 0, size: [40_000, 300, 800] };
    const { crew, hands, hud, orders, tap } = openHands(null, [floor, lava]);
    const findStride = vi.spyOn(crew, "findStride").mockReturnValue({ at: YARD, leftMs: 0 });
    tap(toGround(FAR));
    await vi.waitFor(() => expect(hud.getState().plan?.risks).toContain("Крізь лаву, це небезпечно: шкоду визначає майстер"));
    expect(orders).toHaveLength(0);
    /// Хода закінчилась: картка перераховується, і «Іти» не шле «з пів дороги», яке сервер уже відхилить.
    findStride.mockReturnValue(null);
    await new Promise((resolve) => setTimeout(resolve, 60));
    await hands.confirmMove();
    expect(orders).toHaveLength(1);
    expect(orders[0]).not.toHaveProperty("from");
  });

  it("зайнятий стіл лишає маршрут, а «Повторити» надсилає той самий рух", async () => {
    const { hands, hud, orders, reply, sync, tap } = openHands();
    hands.select("hero:1");
    tap(toGround(FAR));
    const accepted = reply.value;
    Object.assign(sync, { isTableBusy: true });
    reply.value = null as unknown as WorldReply;
    await hands.confirmMove();
    expect(hud.getState()).toMatchObject({ problem: TABLE_BUSY, isBusy: false });
    hands.refresh();
    expect(hud.getState().problem).toBe(TABLE_BUSY);
    expect(hud.getState().plan).not.toBeNull();
    Object.assign(sync, { isTableBusy: false });
    reply.value = accepted;
    hud.getState().retry!();
    await vi.waitFor(() => expect(orders).toHaveLength(2));
    expect(orders[1]).toEqual(orders[0]);
    expect(hud.getState().problem).toBeNull();
  });

  it("стрілки переступають перешкоду, навіть коли вже перший крок веде в глухий кут", () => {
    const at = (x: number, z: number): Vec3Mm => [YARD[0] + x, 0, YARD[2] + z];
    const floor: WorldNode = { id: "floor", kind: "slab", at: [0, 0, 0], yaw: 0, size: [40_000, 300, 40_000], material: "planks", holes: [] };
    const block: WorldNode = { id: "block", kind: "wall", at: at(1524, 0), yaw: 0, size: [600, 3000, 1400], material: "planks", openings: [] };
    const { hands, hud } = openHands(null, [floor, block]);
    hands.select("hero:1");
    hands.press("ArrowRight");
    expect(hud.getState()).toMatchObject({ plan: null, problem: expect.any(String) });
    hands.press("ArrowRight");
    expect(hud.getState().plan).not.toBeNull();
    hands.press("Escape");
    hands.press("ArrowRight");
    expect(hud.getState().plan).toBeNull();
  });

  it("звичайний другий дотик іде як раніше, без точок", async () => {
    table.tap(toGround(FAR));
    await vi.waitFor(() => expect(table.orders).toHaveLength(1));
    expect(table.orders[0]).toMatchObject({ kind: "move", goal: place(FAR) });
    expect(table.orders[0]).not.toHaveProperty("via");
  });

  it("Shift+дотик закріплює показану ціль і веде далі, Enter надсилає точку", async () => {
    const next: Vec3Mm = [-7000, 0, 6500];
    table.tap(toGround(next), true);
    expect(table.hud.getState().plan).toMatchObject({ pins: 1, isPinned: false });
    table.hands.press("Enter");
    await vi.waitFor(() => expect(table.orders).toHaveLength(1));
    expect(table.orders[0]).toMatchObject({ kind: "move", goal: place(next), via: [place(FAR)] });
  });

  it("з одним дотиком Shift+дотик лише веде точки й нічого не надсилає", () => {
    quick.isOn = true;
    const { hud, orders, tap } = openHands();
    tap(toGround(FAR), true);
    tap(toGround([-7000, 0, 6500]), true);
    expect([orders, hud.getState().plan?.pins]).toEqual([[], 1]);
  });

  it("закріплену ціль не дублює, а Backspace знімає останню точку", () => {
    table.hands.press("Space");
    table.hands.press("Space");
    expect(table.hud.getState().plan).toMatchObject({ pins: 1, isPinned: true });
    table.hands.press("Backspace");
    expect(table.hud.getState().plan).toMatchObject({ pins: 0, isPinned: false });
    expect(table.hands.press("Backspace")).toBe(false);
  });

  it("недосяжне місце лишає намальований шлях і пояснює чому", () => {
    table.hands.press("Space");
    const before = table.hud.getState().plan;
    table.tap({ kind: "ground", at: UNREACHABLE } as Picked);
    expect(table.hud.getState()).toMatchObject({ plan: before, problem: "Тут не стати" });
  });

  it("ведучи шлях, крізь двері бере землю за ними", () => {
    table.hands.press("Space");
    table.tap([door, toGround([-7000, 0, 6500])]);
    expect(table.hud.getState()).toMatchObject({ thing: null, plan: { pins: 1 } });
  });

  it("має межу точок, а Escape прибирає все", () => {
    for (let index = 0; index <= WAYPOINTS_LIMIT; index += 1) {
      table.hands.press("Space");
      table.tap(toGround([-9000 + (index % 2) * 1500, 0, 5500 + (index % 3) * 500]));
    }
    expect(table.hud.getState().plan!.pins).toBe(WAYPOINTS_LIMIT);
    table.hands.press("Space");
    expect(table.hud.getState().problem).toBe("Не більше 12 точок на шляху");
    table.hands.press("Escape");
    expect(table.hud.getState()).toMatchObject({ plan: null, problem: null });
  }, 60_000);
});

describe("рух загону", () => {
  afterEach(() => { useGameSessionLiveStore.setState({ view: null }); vi.unstubAllGlobals(); });

  it("від героя бере всіх керованих, показує місця й надсилає одним наказом", async () => {
    const { hands, hud, orders, tap } = openHands();
    hands.gather("hero:1");
    expect(hud.getState().group).toMatchObject({ members: [{ name: "Мара" }, { name: "Бран" }], canGo: false });
    tap([door, toGround(FAR)]);
    expect(hud.getState().group).toMatchObject({ hasGoal: true, canGo: true });
    hands.press("Enter");
    await vi.waitFor(() => expect(hud.getState().group).toMatchObject({ hasGoal: false }));
    expect(orders).toEqual([{ kind: "gather", actors: [{ kind: "hero", memberId: 1 }, { kind: "hero", memberId: 2 }], goal: place(FAR) }]);
  });

  it("Shift+дотик по фігурках збирає загін від вибраного, чужу істоту не бере", () => {
    const { hud, tap } = openHands();
    tap(toActor("hero:1"));
    tap(toActor("hero:2"), true);
    expect(hud.getState().group!.members.map(({ key }) => key)).toEqual(["hero:1", "hero:2"]);
    tap(toActor("creature:9"));
    expect(hud.getState().problem).toBe("«Вовк» ходить не з вашої руки");
    tap(toActor("hero:2"));
    expect(hud.getState().group).toMatchObject({ members: [{ key: "hero:1" }], others: [{ key: "hero:2" }], canGo: false });
  });

  /// Хід невидимого сервер віддає як null: бій видно зі столу, а не з ходу.
  const startFight = (sceneId = 5) => useGameSessionLiveStore.setState({ view: { myRole: "PLAYER", viewedSceneId: 5, combat: { sceneId } } as never });

  it.each([["чийсь", { key: "hero:1", spentMm: 0, dashes: 0 }], ["невидимого", null]])("у бою не збирає, а бій, що почався, розпускає (хід: %s)", (_, turn) => {
    const calm = openHands(turn);
    calm.hands.gather("hero:1");
    expect(calm.hud.getState().group).not.toBeNull();
    startFight();
    calm.hands.refresh();
    expect(calm.hud.getState()).toMatchObject({ group: null, problem: "Загін ходить разом лише поза боєм" });
    const fighting = openHands(turn);
    fighting.hands.gather("hero:1");
    expect(fighting.hud.getState()).toMatchObject({ group: null, problem: "Загін ходить разом лише поза боєм" });
  });

  it("майстру, чий вибір почав бій, пояснення про загін не показує", () => {
    const { hands, hud } = openHands();
    hands.gather("hero:1");
    useGameSessionLiveStore.setState({ view: { myRole: "GM", viewedSceneId: 5, combat: { sceneId: 5 } } as never });
    hands.refresh();
    expect(hud.getState()).toMatchObject({ group: null, problem: null });
  });

  it("у хід невидимого швидкий рух чекає підтвердження, а картка каже те саме, що й у будь-який чужий хід", () => {
    quick.isOn = true;
    startFight();
    const { hud, orders, tap } = openHands();
    tap(toGround(FAR));
    expect([orders, hud.getState().plan?.risks]).toEqual([[], ["Зараз не ваш хід"]]);
    startFight(6);
    const elsewhere = openHands();
    elsewhere.tap(toGround(FAR));
    expect(elsewhere.orders).toHaveLength(1);
  });

  it("каже, кому не стане місця, і відмову сервера не стирає оновленням світу", async () => {
    const { hands, hud, reply, tap } = openHands();
    hands.gather("hero:1");
    tap({ kind: "ground", at: UNREACHABLE } as Picked);
    expect(hud.getState()).toMatchObject({ problem: "Тут не стане місця для всіх: Мара, Бран", group: { canGo: false } });
    tap(toGround(FAR));
    expect(hud.getState().problem).toBeNull();
    reply.value = { ok: false, message: "Мара туди не дійде" } as WorldReply;
    hands.press("Enter");
    await vi.waitFor(() => expect(hud.getState().problem).toBe("Мара туди не дійде"));
    hands.refresh();
    expect(hud.getState()).toMatchObject({ problem: "Мара туди не дійде", group: { hasGoal: true } });
    hands.press("Escape");
    hands.press("Escape");
    expect(hud.getState().group).toBeNull();
  });
});

describe("перелік відкрито, а світ міняється", () => {
  const openList = () => {
    const lamp: WorldNode = { id: "lamp", kind: "light", name: "Ліхтар", at: [YARD[0], 1500, YARD[2]], yaw: 0, style: "lantern", color: 0xffffff, power: 60, reach: 9000 };
    const nodes = [lamp];
    const opened = openHands(null, nodes);
    opened.under.value = [{ kind: "thing", thing: listWorldThings(nodes, EMPTY_RUNTIME)[0], share: 0.5 }, toActor("creature:9"), toGround(FAR)];
    opened.hands.menu({ x: 0, y: 0, isAdditive: false });
    const listLabels = () => {
      opened.hands.refresh();
      return opened.hud.getState().candidates?.map(({ label }) => label) ?? null;
    };
    expect(listLabels()).toEqual(["Ліхтар", "Вовк", "Стати тут"]);
    return { ...opened, nodes, listLabels };
  };

  it.each<[string, (opened: ReturnType<typeof openList>) => void]>([
    ["річ сховано", ({ nodes }) => void nodes.pop()],
    ["річ перейменовано", ({ nodes }) => void Object.assign(nodes[0], { name: "Свічка" })],
    ["істоти вже не видно", ({ people }) => void people.pop()],
  ])("%s — перелік закрито, давньої назви не вибрати", (_, change) => {
    const opened = openList();
    change(opened);
    expect(opened.listLabels()).toBeNull();
    opened.hands.choose("0");
    expect(opened.hud.getState().thing).toBeNull();
  });
});

describe("миша стоїть, а світ під нею міняється", () => {
  const spot = { x: 1, y: 1 };
  const openHovered = () => {
    const opened = openHands();
    opened.under.value = [door];
    opened.hands.hover(spot);
    opened.hands.update(1);
    expect(opened.host.style.cursor).toBe("pointer");
    return opened;
  };
  const change = ({ hands, host, under }: ReturnType<typeof openHovered>, now: Picked[]) => {
    under.value = now;
    hands.refresh();
    hands.update(1);
    return host.style.cursor;
  };
  afterEach(() => useMapTargetingStore.setState({ targeting: null }));

  it("схована річ забирає з собою вказівник, а показана вертає його", () => {
    const opened = openHovered();
    expect(change(opened, [])).toBe("");
    expect(change(opened, [door])).toBe("pointer");
    opened.hands.hover(null);
    expect(change(opened, [door])).toBe("");
  });

  it("ціль, вибрану з клавіатури, оновлення світу під мишу не перекидає", () => {
    const opened = openHovered();
    useMapTargetingStore.setState({ targeting: {} as never });
    opened.hud.setState({ focusKey: "hero:2" });
    change(opened, [toActor("creature:9")]);
    expect(opened.hud.getState().focusKey).toBe("hero:2");
  });
});
