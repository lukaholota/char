// @vitest-environment jsdom
import { Group, PerspectiveCamera, Scene, Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WorldPerson } from "@/components/games/world3d/actors/people";
import type { WorldStage } from "@/components/games/world3d/world-stage";
import { findActorBody } from "@/rules/world3d/actor-body";
import { isNearLine } from "@/rules/world3d/movement/line";
import { runSlice } from "@/rules/world3d/movement/steps";
import { EMPTY_RUNTIME, type WorldNode } from "@/rules/world3d/nodes";
import { stepWorldRoute } from "@/rules/world3d/path";
import type { WorldActorView, WorldReply } from "@/rules/world3d/protocol";
import { buildWorldSpace } from "@/rules/world3d/space";
import { findMoveDurationMs } from "@/rules/world3d/turn";
import { findDistanceMm, type Vec3Mm } from "@/rules/world3d/units";

vi.mock("@/components/games/world-client", async (load) => ({ ...(await load<object>()), readQuickMove: () => true }));
vi.mock("@/components/games/world3d/actors/portrait-figure", () => ({
  PortraitFigure: function PortraitFigure() { return { kind: "portrait", root: new Group(), height: 1, update: vi.fn(), play: vi.fn(), setDown: vi.fn(), setProne: vi.fn(), setAlert: vi.fn(), jumpTo: vi.fn(), dispose: vi.fn() }; },
}));
vi.mock("@/components/games/world3d/actors/actor-label", () => ({ ActorLabel: class { show() {} place() {} remove() {} } }));
vi.mock("@/components/games/world3d/actors/actor-ring", () => ({ ActorRing: class { mark() {} drape() {} float() {} dispose() {} } }));

import { ActorCrew } from "@/components/games/world3d/actors/actor-crew";
import { WorldHands } from "@/components/games/world3d/session/world-hands";
import { createWorldHudStore } from "@/components/games/world3d/session/world-hud-store";
import type { Picked } from "@/components/games/world3d/session/world-picker";
import type { WorldOrder } from "@/components/games/world3d/session/world-sync";

type MoveOrder = Extract<WorldOrder, { kind: "move" }>;
const KEY = "hero:1";
const FRAME_MS = 20;
const floor: WorldNode = { id: "floor", kind: "slab", at: [0, 0, 0], yaw: 0, size: [60_000, 300, 60_000], material: "planks", holes: [] };
const wall: WorldNode = { id: "wall", kind: "wall", at: [3000, 0, 0], yaw: Math.PI / 2, size: [8000, 3000, 200], material: "planks", openings: [] };
/// Різні боки довкола героя, із розворотом назад.
const SPOTS: Vec3Mm[] = [[6000, 0, 1000], [-5000, 0, 3000], [2000, 0, -6000], [-6000, 0, -4000], [7000, 0, 5000], [0, 0, 7000]];

beforeEach(() => void vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance", "Date"] }));
afterEach(() => void vi.useRealTimers());

/// Справжні руки, шлях і загін; сервер — ті самі перевірки, що в game-world-moves.ts, із затримкою.
function openTable({ latencyMs = 150, readMs = 80, staleOrders = 0 } = {}) {
  const space = buildWorldSpace([floor, wall], EMPTY_RUNTIME);
  const start: Vec3Mm = [0, Math.round(space.findSurfaceNear([0, 0, 0], 500)!.y), 0];
  const lift = ([x, , z]: Vec3Mm): Vec3Mm => [x, start[1], z];
  const body = findActorBody("MEDIUM");
  const server = { at: start, revision: 1, walk: null as null | { points: Vec3Mm[]; at: number; durationMs: number }, orders: [] as MoveOrder[], refusals: [] as string[], commandTimes: [] as number[] };
  const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
  const refuse = (reason: string) => {
    server.refusals.push(reason);
    return { ok: false, reason, message: reason === "stale" ? "Світ щойно змінився — спробуйте ще раз" : reason } as WorldReply;
  };
  const obey = (order: MoveOrder): WorldReply => {
    if (staleOrders-- > 0) server.revision += 1;
    if (order.expect.actorRev !== server.revision) return refuse("stale");
    const { from, goal } = order;
    const isLive = from && server.walk && Date.now() <= server.walk.at + server.walk.durationMs + 3000 && isNearLine(server.walk.points, [...from], 400) && space.findSurfaceNear([...from]) !== null && space.isBodyClear([...from], body);
    if (from && !isLive) return refuse("stale");
    const done = runSlice(stepWorldRoute(space, { from: from ? [...from] : server.at, goal: [...goal], body, mode: "walk", occupants: [], maxCostMm: 200_000, walkLimitMm: 200_000, zones: [] } as never, []), 10_000)!;
    if (!done.value.ok) return refuse("blocked");
    const { points, lengthMm, supportId, costMm } = done.value.path;
    server.at = points.at(-1)!;
    server.revision += 1;
    const durationMs = findMoveDurationMs(lengthMm, "walk", []);
    server.walk = { points, durationMs, at: Date.now() };
    return { ok: true, move: { points, costMm, durationMs, supportId, actorRev: server.revision } } as unknown as WorldReply;
  };

  const scene = new Scene();
  const stage = {
    nodes: [floor, wall], waters: { follow: () => {} }, lamps: { refreshAround: () => {} }, scene, settle: async () => {}, shared: {}, quality: "high", thrift: 0,
    cutaway: { isWhole: true, isPointHidden: () => false, highlight: () => {} }, space, walkSpace: space, world: { findRoofTop: () => 0 }, rig: { want: { yaw: 0 } },
  } as unknown as WorldStage;
  const crew = new ActorCrew({ stage, overlay: document.createElement("div"), isCalm: false, wake: () => {} });
  const person = { name: "Мара", tone: "ally", isDown: false, isFighting: false, health: null, conditions: [], target: { key: KEY, persId: 1 } } as unknown as WorldPerson;
  const show = () => crew.show([{ key: KEY, at: server.at, facing: 0, revision: server.revision, size: "MEDIUM", mode: "walk", look: null, move: null, canMove: true, isFoe: false } as unknown as WorldActorView], new Map([[KEY, person]]), KEY);
  show();
  const hud = createWorldHudStore();
  const sync = {
    document: { nodes: [floor, wall] }, snapshot: { turn: null, geometryKey: "g", zones: [] }, isTableBusy: false,
    refresh: async () => {
      await wait(readMs);
      show();
      hands.refresh();
    },
    order: async (order: MoveOrder) => {
      server.orders.push(order);
      await wait(latencyMs / 2);
      sync.isTableBusy = server.commandTimes.filter((at) => at > Date.now() - 10_000).length >= 30;
      server.commandTimes.push(Date.now());
      const reply = sync.isTableBusy ? null : obey(order);
      await wait(latencyMs / 2);
      return reply;
    },
  };
  let under: Picked[] = [];
  const aim = { cast: null as object | null, refresh: () => {} };
  const hands: WorldHands = new WorldHands({
    crew, hud, sync, stage, host: document.body, overlay: document.createElement("div"), picker: { pick: () => under[0], listAll: () => under }, navigator: { attend: () => {} }, aim,
    findOwnKey: () => KEY, listThings: () => [], readSize: () => ({ width: 800, height: 600 }),
  } as unknown as ConstructorParameters<typeof WorldHands>[0]);
  const camera = new PerspectiveCamera();
  const pass = async (ms: number) => {
    for (let gone = 0; gone < ms; gone += FRAME_MS) {
      await vi.advanceTimersByTimeAsync(FRAME_MS);
      crew.update(FRAME_MS / 1000, camera, 0.8, { width: 800, height: 600 }, new Vector3());
    }
  };
  const tapAll = (picked: Picked[], isAdditive = false) => {
    under = picked;
    hands.tap({ x: 0, y: 0, isAdditive });
  };
  const readSpot = (): Vec3Mm => {
    const { x, y, z } = crew.find(KEY)!.spot;
    return [Math.round(x * 1000), Math.round(y * 1000), Math.round(z * 1000)];
  };
  return { crew, hud, hands, aim, pass, stage: stage as { space: typeof space; walkSpace: typeof space }, readSpot, server, tapAll, clickGround: (at: Vec3Mm) => tapAll([{ kind: "ground", at: lift(at) } as Picked]), lift };
}

/// Скільки мс герой іде не туди після останнього дотику.
async function measureTurnMs(table: ReturnType<typeof openTable>, goal: Vec3Mm) {
  let nearest = findDistanceMm(table.readSpot(), table.lift(goal));
  for (let ms = 0; ms < 8000; ms += 100) {
    await table.pass(100);
    const now = findDistanceMm(table.readSpot(), table.lift(goal));
    if (now < nearest - 100) return ms;
    nearest = Math.max(nearest, now);
  }
  return Infinity;
}

const listQuick = (count: number) => Array.from({ length: count }, (_, index): Vec3Mm => {
  const [x, , z] = SPOTS[index % SPOTS.length];
  return [x + Math.floor(index / SPOTS.length) * 300, 0, z];
});

describe("швидкі дотики поспіль", () => {
  it.each([[6, 150, 150], [6, 400, 150], [6, 90, 500], [20, 150, 150], [20, 250, 60], [40, 200, 120]])("%d дотиків кожні %d мс, відповідь за %d мс: герой іде до останнього", async (count, gapMs, latencyMs) => {
    const table = openTable({ latencyMs });
    const goals = listQuick(count);
    for (const goal of goals.slice(0, -1)) {
      table.clickGround(goal);
      await table.pass(gapMs);
    }
    const last = goals.at(-1)!;
    table.clickGround(last);
    const turnMs = await measureTurnMs(table, last);
    await table.pass(12_000);
    if (process.env.MEASURE) console.info(`${count}/${gapMs}/${latencyMs}: наказів ${table.server.orders.length}, відмов ${table.server.refusals.length}, поворот ${turnMs} мс, похибка ${Math.round(findDistanceMm(table.readSpot(), table.lift(last)))} мм, «${table.hud.getState().problem}»`);
    expect(findDistanceMm(table.readSpot(), table.lift(last))).toBeLessThan(100);
    expect(findDistanceMm(table.server.at, table.lift(last))).toBeLessThan(100);
    expect(table.server.refusals).toEqual([]);
    expect(table.hud.getState().problem).toBeNull();
    expect(turnMs).toBeLessThan(latencyMs * 2 + 400);
  });

  const goTo = async (table: ReturnType<typeof openTable>, goals: Vec3Mm[], gapMs = 60) => {
    for (const goal of goals) {
      table.clickGround(goal);
      await table.pass(gapMs);
    }
    await table.pass(12_000);
    return Math.round(findDistanceMm(table.readSpot(), table.lift(goals.at(-1)!)));
  };

  it("передумав і повернувся до першого місця, доки сервер думав: іде туди", async () => {
    expect(await goTo(openTable({ latencyMs: 400 }), [SPOTS[0], SPOTS[1], SPOTS[0]])).toBeLessThan(100);
  });

  it("світ змінився посеред наказу: дотик не губиться, його надсилають ще раз після оновлення", async () => {
    const table = openTable({ staleOrders: 1 });
    expect(await goTo(table, [SPOTS[0], SPOTS[1]])).toBeLessThan(100);
    expect(table.hud.getState()).toMatchObject({ problem: null, isGoing: false });
  });

  it("світ відмовляє раз за разом: герой стоїть, причина на екрані", async () => {
    const table = openTable({ staleOrders: 99 });
    await goTo(table, [SPOTS[0]]);
    expect(table.server.orders.length).toBe(2);
    expect(table.hud.getState()).toMatchObject({ problem: "Світ щойно змінився — спробуйте ще раз", isGoing: false });
    expect(table.readSpot()).toEqual(table.server.at);
  });

  it("після відмови шляху вже нема: герой вертається туди, де його бачить сервер", async () => {
    const table = openTable({ staleOrders: 1 });
    table.clickGround(SPOTS[0]);
    await table.pass(100);
    table.stage.walkSpace = buildWorldSpace([floor, ...[-1, 1].flatMap((side) => [0, Math.PI / 2].map((yaw, index) => ({ ...wall, id: `cage${side}${index}`, at: index ? [side * 1000, 0, 0] : [0, 0, side * 1000], yaw }) as WorldNode))], EMPTY_RUNTIME);
    await table.pass(3000);
    expect(table.server.orders.length).toBe(1);
    expect(table.readSpot()).toEqual(table.server.at);
    expect(table.hud.getState().problem).not.toBeNull();
  });

  it("обрали когось, поки наказ у дорозі: черговий дотик уже не ведуть", async () => {
    const table = openTable({ latencyMs: 400 });
    table.clickGround(SPOTS[0]);
    await table.pass(60);
    table.clickGround(SPOTS[1]);
    table.tapAll([{ kind: "actor", key: KEY }] as Picked[]);
    await table.pass(8000);
    expect(findDistanceMm(table.readSpot(), table.lift(SPOTS[0]))).toBeLessThan(100);
  });

  it("дотик посеред драбини чи стрибка веде, щойно є опора, а не аж наприкінці шляху", async () => {
    const table = openTable();
    const { space } = table.stage;
    table.clickGround(SPOTS[2]);
    await table.pass(500);
    table.stage.space = { ...space, findSurfaceNear: () => null };
    table.clickGround(SPOTS[1]);
    await table.pass(300);
    expect(table.server.orders.length).toBe(1);
    table.stage.space = space;
    await table.pass(400);
    expect(table.server.orders.length).toBe(2);
    await table.pass(8000);
    expect(findDistanceMm(table.readSpot(), table.lift(SPOTS[1]))).toBeLessThan(100);
  });

  it("на нерівній землі поворот на ходу лишається в цілих міліметрах: дробових сервер не приймає", async () => {
    const table = openTable();
    const { space } = table.stage;
    table.stage.space = { ...space, findSurfaceNear: (...args) => { const surface = space.findSurfaceNear(...args); return surface && { ...surface, y: surface.y + 0.014 }; } };
    await goTo(table, [SPOTS[0], SPOTS[1]], 500);
    const [, turned] = table.server.orders;
    expect(turned.from?.every(Number.isInteger)).toBe(true);
  });

  it("дотик, поки надсилають іншу дію, чекає її кінця", async () => {
    const table = openTable();
    table.hud.setState({ isBusy: true });
    table.clickGround(SPOTS[0]);
    await table.pass(300);
    table.hud.setState({ isBusy: false });
    await table.pass(6000);
    expect(findDistanceMm(table.readSpot(), table.lift(SPOTS[0]))).toBeLessThan(100);
  });

  it("дотик крізь власного героя, що йде, — теж наказ, а не зняття вибору", async () => {
    const table = openTable();
    table.clickGround(SPOTS[0]);
    await table.pass(1000);
    table.tapAll([{ kind: "actor", key: KEY }, { kind: "ground", at: table.lift(SPOTS[1]) }] as Picked[]);
    await table.pass(8000);
    expect(findDistanceMm(table.readSpot(), table.lift(SPOTS[1]))).toBeLessThan(100);
  });

  it("посеред швидких дотиків герой встиг дійти під курсор: вибір лишається; згодом дотик по ньому знімає", async () => {
    const table = openTable();
    const near: Vec3Mm = [600, 0, 0];
    const tapHero = () => table.tapAll([{ kind: "actor", key: KEY }, { kind: "ground", at: table.lift(near) }] as Picked[]);
    table.tapAll([{ kind: "actor", key: KEY }] as Picked[]);
    table.clickGround(near);
    await table.pass(900);
    expect(table.crew.findStride(KEY)).toBeNull();
    tapHero();
    await table.pass(150);
    expect(table.hud.getState().selectedKey).toBe(KEY);
    table.clickGround(SPOTS[1]);
    await table.pass(8000);
    expect(findDistanceMm(table.readSpot(), table.lift(SPOTS[1]))).toBeLessThan(100);
    tapHero();
    expect(table.hud.getState().selectedKey).toBeNull();
  });
});

it("Пробіл і Shift — камері, доки їх не просить приціл чи показаний шлях", async () => {
  const table = openTable();
  const readClaims = () => ["Space", "ShiftLeft"].map((code) => table.hands.findClaim(code));
  expect(readClaims()).toEqual([null, null]);
  table.aim.cast = {};
  expect(readClaims()).toEqual(["tap", "alone"]);
  table.aim.cast = null;
  table.tapAll([{ kind: "ground", at: table.lift(SPOTS[0]) } as Picked], true);
  await table.pass(100);
  expect(readClaims()).toEqual(["tap", "tap"]);
});
