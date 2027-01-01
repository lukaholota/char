// @vitest-environment jsdom
import { Scene } from "three";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ActorCrew } from "@/components/games/world3d/actors/actor-crew";
import { WorldHands } from "@/components/games/world3d/session/world-hands";
import { createWorldHudStore } from "@/components/games/world3d/session/world-hud-store";
import type { Picked } from "@/components/games/world3d/session/world-picker";
import type { WorldOrder } from "@/components/games/world3d/session/world-sync";
import type { WorldNode } from "@/rules/world3d/nodes";
import { buildWorldSpace } from "@/rules/world3d/space";
import { toMm, type Vec3Mm } from "@/rules/world3d/units";

const quick = vi.hoisted(() => ({ isOn: false }));
vi.mock("@/components/games/world-client", async (load) => ({ ...(await load<object>()), readQuickMove: () => quick.isOn }));

const START: Vec3Mm = [0, 0, 0];
const FAR: Vec3Mm = [6000, 0, 0];
const UNDER_ROOF: Vec3Mm = [0, 0, 8000];
const slab = (id: string, at: Vec3Mm, size: Vec3Mm): WorldNode => ({ id, kind: "slab", at, yaw: 0, size, material: "planks", holes: [] });
const space = buildWorldSpace([slab("floor", [0, 0, 0], [30_000, 300, 30_000]), slab("roof", [0, 4000, 8000], [4000, 300, 4000])]);

function openHands({ at = START, mode = "walk", flyFeet = 60 }: { at?: Vec3Mm; mode?: string; flyFeet?: number } = {}) {
  const budgetsMm = { walk: toMm(30), climb: toMm(15), swim: toMm(15), jump: toMm(15), fly: toMm(flyFeet) };
  const mover = { key: "hero:1", spot: { x: 0, y: 0, z: 0 }, person: { name: "Мара", conditions: [], target: { key: "hero:1" } }, view: { at, size: "MEDIUM", mode, revision: 1, isFoe: false, canMove: true, ability: { strength: 10, ownSpeeds: [], budgetsMm } } };
  const crew = { list: () => [mover], find: (key: string | null) => (key === mover.key ? mover : null), mark: vi.fn(), walkOwn: vi.fn(), walkAhead: vi.fn(() => vi.fn()), findStride: () => null } as unknown as ActorCrew;
  const [hud, orders, stepLevel] = [createWorldHudStore(), [] as WorldOrder[], vi.fn()];
  const under: { value: Picked[] } = { value: [] };
  const hands = new WorldHands({
    crew, hud, host: document.body, overlay: document.createElement("div"),
    sync: { document: { nodes: [] }, snapshot: { turn: null, geometryKey: "g", zones: [] }, refresh: async () => {}, order: async (order: WorldOrder) => (orders.push(order), { ok: true }) },
    stage: { scene: new Scene(), space, walkSpace: space, rig: { want: { yaw: 0 } }, cutaway: { highlight: () => {} } },
    picker: { pick: () => under.value[0] ?? null, listAll: () => under.value },
    navigator: { attend: () => {}, stepLevel }, aim: { cast: null, refresh: () => {} },
    findOwnKey: () => mover.key, listThings: () => [], readSize: () => ({ width: 800, height: 600 }),
  } as unknown as ConstructorParameters<typeof WorldHands>[0]);
  const tap = (goal: Vec3Mm) => {
    under.value = [{ kind: "ground", at: goal } as Picked];
    hands.tap({ x: 0, y: 0, isAdditive: false });
  };
  return { hands, hud, orders, stepLevel, tap, readPlan: () => hud.getState().plan };
}

/// Годинник стоїть: перший шматок пошуку доводить справу до кінця, хоч би яка завантажена машина.
beforeEach(() => void vi.spyOn(performance, "now").mockReturnValue(0));

describe("висота польоту", () => {
  beforeEach(() => { quick.isOn = false; });

  it("PageUp піднімає ціль на 5 футів, а сервер отримує точку в повітрі", async () => {
    const { hands, tap, orders, stepLevel, readPlan } = openHands();
    tap(FAR);
    expect(readPlan()).toMatchObject({ heightMm: 0, flight: null });
    hands.press("PageUp");
    hands.press("PageUp");
    expect(readPlan()).toMatchObject({ heightMm: toMm(10), flight: "held" });
    expect(stepLevel).not.toHaveBeenCalled();
    await hands.confirmMove();
    expect(orders[0]).toMatchObject({ kind: "move", mode: "fly", goal: [6000, toMm(10), 0] });
  });

  it("тримає висоту й для наступної цілі, а той самий дотик підтверджує", () => {
    const { hands, tap, orders, readPlan } = openHands();
    tap(FAR);
    hands.liftGoal(1);
    tap([-6000, 0, 0]);
    expect(readPlan()).toMatchObject({ heightMm: toMm(5), flight: "held" });
    tap([-6000, 0, 0]);
    expect(orders[0]).toMatchObject({ mode: "fly", goal: [-6000, toMm(5), 0] });
  });

  it("«Сісти» веде на опору, а нижче за неї не опуститись", () => {
    const { hands, tap, readPlan } = openHands();
    tap(FAR);
    hands.liftGoal(1);
    hands.liftGoal(1);
    hands.land();
    expect(readPlan()).toMatchObject({ heightMm: 0, flight: null });
    hands.liftGoal(-1);
    expect(readPlan()?.heightMm).toBe(0);
  });

  it("хто вже летить, сідає в обране місце або лишає свою висоту", () => {
    const { hands, tap, readPlan } = openHands({ at: [0, toMm(20), 0], mode: "fly" });
    tap(FAR);
    expect(readPlan()).toMatchObject({ heightMm: 0, flight: "landing" });
    hands.keepLevel();
    expect(readPlan()).toMatchObject({ heightMm: toMm(20), flight: "held" });
  });

  it("упершись у стелю, лишає останню висоту й пояснює", () => {
    const { hands, hud, tap, readPlan } = openHands();
    tap(UNDER_ROOF);
    hands.liftGoal(1);
    hands.liftGoal(1);
    expect(hud.getState().problem).toBeTruthy();
    expect(readPlan()?.heightMm).toBe(toMm(5));
    tap(FAR);
    expect(readPlan()?.heightMm).toBe(toMm(5));
  });

  it("стрілки ведуть піднятого літуна далі на тій самій висоті", () => {
    const { hands, hud, tap, readPlan } = openHands();
    tap(FAR);
    hands.liftGoal(1);
    hands.press("ArrowLeft");
    expect(readPlan()).toMatchObject({ heightMm: toMm(5), flight: "held" });
    expect(hud.getState().problem).toBeNull();
  });

  it("швидкий рух дає літунові обрати висоту, а далі летить одразу", () => {
    quick.isOn = true;
    const { hands, tap, orders } = openHands();
    tap(FAR);
    expect(orders).toHaveLength(0);
    hands.liftGoal(1);
    tap([-6000, 0, 0]);
    expect(orders).toHaveLength(1);
  });

  it("без крил висоти нема, а PageUp гортає поверхи", () => {
    const { hands, tap, stepLevel, readPlan } = openHands({ flyFeet: 0 });
    tap(FAR);
    expect(readPlan()?.heightMm).toBeNull();
    hands.press("PageUp");
    expect(stepLevel).toHaveBeenCalledWith(1);
  });
});
