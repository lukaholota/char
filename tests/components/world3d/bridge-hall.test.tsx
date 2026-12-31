// @vitest-environment jsdom
import { Scene, Vector3 } from "three";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ActorCrew } from "@/components/games/world3d/actors/actor-crew";
import { CameraRig } from "@/components/games/world3d/camera-rig";
import { Cutaway } from "@/components/games/world3d/cutaway";
import { readGround } from "@/components/games/world3d/build-terrain";
import { PartStates } from "@/components/games/world3d/part-states";
import { RockCut } from "@/components/games/world3d/rock-cut";
import { WorldHands } from "@/components/games/world3d/session/world-hands";
import { createWorldHudStore } from "@/components/games/world3d/session/world-hud-store";
import { WorldNavigator } from "@/components/games/world3d/session/world-navigator";
import { WorldPicker } from "@/components/games/world3d/session/world-picker";
import type { WorldOrder } from "@/components/games/world3d/session/world-sync";
import type { WorldStage } from "@/components/games/world3d/world-stage";
import type { WorldNode } from "@/rules/world3d/nodes";
import { buildWorldSpace } from "@/rules/world3d/space";
import { buildSaltWorld } from "@/rules/world3d/templates/salt";
import { findDistanceMm, toMm, type Vec3Mm } from "@/rules/world3d/units";
import { ABOVE_BRIDGE, buildBridgeHall, FLOORS, GALLERY_SIDE, standAt } from "../../fixtures/world3d/bridge-hall";

vi.mock("@/components/games/world-client", async (load) => ({ ...(await load<object>()), readQuickMove: () => false }));

const SIZE = { width: 1440, height: 900 };
/// Гребінь млина над містком.
const ROOF_MM = 11_565;
const HALL = buildBridgeHall().nodes;

/// Справжні камера, розріз, вибір і дотик; підставні лише герой та сервер.
function openTable(at: Vec3Mm, nodes: readonly WorldNode[] = HALL) {
  const space = buildWorldSpace(nodes);
  const [rig, cutaway, rock, scene] = [new CameraRig(), new Cutaway(new PartStates()), new RockCut(), new Scene()];
  const parts = new Map(nodes.map(({ id }, index) => [id, index]));
  cutaway.show(nodes, (key) => parts.get(key) ?? 4000);
  rock.show(nodes, false);
  rig.isCalm = true;
  rig.resize(SIZE.width / SIZE.height);
  const stage = { rig, cutaway, rock, scene, space, walkSpace: space, nodes, world: { ground: readGround(nodes) }, focus: null } as unknown as WorldStage;
  const budgetsMm = { walk: toMm(120), climb: toMm(60), swim: toMm(60), jump: toMm(60), fly: toMm(120) };
  const [x, y, z] = at.map((value) => value / 1000);
  const mover = { key: "hero:1", spot: new Vector3(x, y, z), person: { name: "Каель", conditions: [] }, view: { at, size: "MEDIUM", mode: "walk", revision: 1, isFoe: false, canMove: true, ability: { strength: 10, ownSpeeds: [], budgetsMm } } };
  /// Фігур не вибирають: торкаються лише підлог. Млин відкриває герой усередині, тож розріз його бачить.
  const crew = { list: () => [{ ...mover, place: { visible: false } }], find: (key: string | null) => (key === mover.key ? mover : null), mark: vi.fn(), walkOwn: vi.fn(), walkAhead: vi.fn(() => vi.fn()), findStride: () => null, listLeaders: () => [], hiddenKey: null } as unknown as ActorCrew;
  const [hud, orders] = [createWorldHudStore(), [] as WorldOrder[]];
  const navigator = new WorldNavigator({ stage, crew, storageKey: "bridge-hall", onMode: () => {}, onLevel: () => {} });
  const hands = new WorldHands({
    stage, crew, hud, navigator, picker: new WorldPicker(stage, crew, () => []), host: document.body, overlay: document.createElement("div"),
    sync: { document: { nodes }, snapshot: { turn: null, geometryKey: "g", zones: [] }, refresh: async () => {}, order: async (order: WorldOrder) => (orders.push(order), { ok: true }) },
    aim: { cast: null, refresh: () => {} }, findOwnKey: () => mover.key, listThings: () => [], readSize: () => SIZE,
  } as unknown as ConstructorParameters<typeof WorldHands>[0]);
  const settle = () => {
    for (let frame = 0; frame < 8; frame += 1) {
      navigator.update(0.5, { right: 0, back: 0, turn: 0 });
      rig.update(0.5);
      cutaway.update({ at: stage.focus!, camera: rig.camera.position, distance: rig.now.distance, isVacant: stage.isFocusVacant, isOccupied: stage.isBuildingOccupied }, space, 0.5);
    }
  };
  const tap = (point: Vec3Mm) => {
    settle();
    const seen = rig.now.target.clone().set(point[0] / 1000, point[1] / 1000, point[2] / 1000).project(rig.camera);
    hands.tap({ x: ((seen.x + 1) / 2) * SIZE.width, y: ((1 - seen.y) / 2) * SIZE.height });
  };
  const readOrder = async () => {
    await hands.confirmMove();
    return orders.at(-1) as Extract<WorldOrder, { kind: "move" }>;
  };
  return { stage, hands, hud, navigator, rig, cutaway, settle, tap, readOrder };
}
const expectAt = (goal: readonly number[], wanted: Vec3Mm) => expect(findDistanceMm([goal[0], goal[1], goal[2]], wanted)).toBeLessThan(60);

/// Годинник стоїть: перший шматок пошуку доводить справу до кінця, хоч би яка завантажена машина.
beforeEach(() => void vi.spyOn(performance, "now").mockReturnValue(0));

describe("вибір поверху, коли місток, зала й погріб на одній вертикалі", () => {
  it("згори «нижче» перебирає всі три, і той самий дотик веде на показаний", async () => {
    const table = openTable([-6000, 0, -4000]);
    table.navigator.setMode("top", null);
    table.navigator.lookAt(standAt(FLOORS[0].y), { distance: 22 });
    for (const [index, { y }] of FLOORS.entries()) {
      if (index) table.navigator.stepLevel(-1);
      table.tap(standAt(y));
      expectAt((await table.readOrder()).goal, standAt(y));
    }
  });

  it.each(FLOORS)("збоку: $name", async ({ y }) => {
    const table = openTable([-6000, 0, -4000]);
    table.rig.look({ pitch: 0.5 });
    table.navigator.lookAt(standAt(y), { distance: 17 });
    table.tap(standAt(y));
    expectAt((await table.readOrder()).goal, standAt(y));
  });

  it.each([0.3, 0.5, 0.7])("нахил %s: полиця під стіною погреба не відбирає дотику до підлоги за нею, хоч звідки дивитися", async (pitch) => {
    const cellar = standAt(FLOORS.at(-1)!.y);
    for (const yaw of [0, 0.6, 1, 2.2, 3.8, 5.4]) {
      const table = openTable([-6000, 0, -4000]);
      table.rig.look({ pitch, yaw });
      table.navigator.lookAt(cellar, { distance: 17 });
      table.tap(cellar);
      const order = await table.readOrder();
      expect(order, `поворот ${yaw}`).toBeDefined();
      expectAt(order.goal, cellar);
    }
  });

  it.each([["згори", "top"], ["збоку", "free"]] as const)("%s «вище» виводить на дах, і дотик веде на гребінь", async (_, mode) => {
    const table = openTable([-7600, -70, 5000]);
    table.navigator.setMode(mode, null);
    table.navigator.lookAt(standAt(FLOORS[1].y), { distance: 24 });
    for (let press = 0; press < 3; press += 1) table.navigator.stepLevel(1);
    table.tap(standAt(ROOF_MM));
    expectAt((await table.readOrder()).goal, standAt(ROOF_MM));
  });

  it("хто стоїть низько на схилі даху, під тим дах не зникає", () => {
    const y = Math.max(...buildWorldSpace(HALL).listSurfaces(-11_600, -6600).map((surface) => surface.y));
    const table = openTable([-11_600, y, -6600]);
    table.navigator.goToActor("hero:1");
    table.settle();
    expect(table.cutaway.findTopLimit("mill-roof")).toBe(Infinity);
  });

  const SALT = buildSaltWorld().nodes;
  const TOWER: WorldNode[] = [
    { id: "floor", kind: "slab", at: [0, 0, 0], yaw: 0, size: [8000, 300, 8000], material: "planks", holes: [] },
    { id: "stairs", kind: "stairs", at: [-2500, 0, 0], yaw: 0, size: [1200, 3000, 4000], material: "timber", turn: "none" },
    { id: "awning", kind: "roof", at: [2500, 2500, 0], yaw: 0, size: [2500, 600, 3000], material: "slate", shape: "shed" },
    { id: "zone", kind: "zone", at: [0, 0, 0], yaw: 0, size: [8000, 10_000, 8000], use: "interior" },
  ];
  const TOP: WorldNode = { id: "top", kind: "roof", at: [0, 7000, 0], yaw: 0, size: [9000, 4000, 9000], material: "slate", shape: "gable" };
  it.each<[string, string, readonly WorldNode[], [number, number]]>([
    ["підлога печери", "terrain", SALT, [2500, 2000]], ["похилий міст у печері", "bridge", SALT, [-700, -10_400]], ["сходи в печері", "stairs", SALT, [10_800, 100]],
    ["сходи башти з дахом", "stairs", [...TOWER, TOP], [-2500, 500]], ["сходи руїни без даху", "stairs", TOWER, [-2500, 500]], ["навіс під самим гребенем", "roof", [...TOWER, TOP], [2500, 0]],
    ["навіс у печері", "roof", [...SALT, { id: "awning", kind: "roof", at: [2500, 1500, 2000], yaw: 0, size: [2500, 600, 3000], material: "slate", shape: "shed" }], [2500, 2000]],
  ])("%s лишає погляд усередині", (_, kind, nodes, [x, z]) => {
    const surface = buildWorldSpace(nodes).listSurfaces(x, z).find(({ supportId }) => nodes.find(({ id }) => id === supportId)?.kind === kind)!;
    const at: Vec3Mm = [x, Math.round(surface.y), z];
    const table = openTable(at, nodes);
    table.navigator.goToActor("hero:1");
    table.settle();
    expect(table.stage.focus).toEqual(at);
  });

  it("літун, піднятий над містком, летить точно туди, а не на місток", async () => {
    const table = openTable(GALLERY_SIDE);
    table.rig.look({ pitch: 0.6 });
    table.navigator.lookAt(standAt(FLOORS[0].y), { distance: 14 });
    table.tap(standAt(FLOORS[0].y));
    table.hands.liftGoal(1);
    table.hands.liftGoal(1);
    expect(table.hud.getState().plan).toMatchObject({ heightMm: toMm(10), flight: "held" });
    const { goal, mode } = await table.readOrder();
    expect(mode).toBe("fly");
    expectAt(goal, ABOVE_BRIDGE);
  });
});
