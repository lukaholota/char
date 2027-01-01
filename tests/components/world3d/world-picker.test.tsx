import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import type { ActorCrew } from "@/components/games/world3d/actors/actor-crew";
import { readGround } from "@/components/games/world3d/build-terrain";
import { CameraRig } from "@/components/games/world3d/camera-rig";
import { Cutaway } from "@/components/games/world3d/cutaway";
import { PartStates } from "@/components/games/world3d/part-states";
import { RockCut } from "@/components/games/world3d/rock-cut";
import { WorldPicker } from "@/components/games/world3d/session/world-picker";
import type { WorldStage } from "@/components/games/world3d/world-stage";
import { buildWorldSpace } from "@/rules/world3d/space";
import type { WorldNode } from "@/rules/world3d/nodes";
import { buildSaltWorld } from "@/rules/world3d/templates/salt";
import type { WorldThing } from "@/rules/world3d/things";

const SIZE = { width: 800, height: 600 }, CENTRE = { x: 400, y: 300 }, WAY_MM = 170_000;

const buildPicker = (things: readonly WorldThing[], wallMm: number) => {
  const camera = new PerspectiveCamera(50, SIZE.width / SIZE.height, 0.1, 500);
  camera.position.set(0, 1, 8);
  camera.lookAt(0, 1, 0);
  camera.updateMatrixWorld();
  const hit = { share: wallMm / WAY_MM, point: [0, 1000, 8000 - wallMm], supportId: "box" };
  const space = { findRayHit: (_from: unknown, _to: unknown, findTop: (id: string) => number) => (findTop("box") < 0 ? null : hit), findSurfaceNear: () => ({ supportId: "floor", y: 1000 }), listSurfaces: () => [], ladders: [] };
  const stage = { rig: { camera }, cutaway: { findTopLimit: () => Infinity }, space, rock: new RockCut(), world: {} } as unknown as WorldStage;
  return new WorldPicker(stage, { list: () => [] } as unknown as ActorCrew, () => things);
};
const chest: WorldThing = { key: "chest", nodeId: "chest", kind: "light", name: "Скриня", at: [0, 1000, 0], yaw: 0, width: 900, height: 900, depth: 900, state: "off", isSecret: false };

describe("що під курсором", () => {
  it("скриня ловить дотик раніше за власну стінку", () => {
    expect(buildPicker([chest], 7850).listAll(CENTRE, SIZE).map(({ kind }) => kind)).toEqual(["thing", "ground"]);
  });

  it("далеку річ за стіною не взяти", () => {
    expect(buildPicker([chest], 5000).listAll(CENTRE, SIZE).map(({ kind }) => kind)).toEqual(["ground"]);
  });
});

describe("дотик у печері крізь зрізану породу", () => {
  const { nodes } = buildSaltWorld();
  const [space, ground] = [buildWorldSpace(nodes), readGround(nodes)];
  const findTouched = ([x, z, turn]: readonly [number, number, number], isCut: boolean, spot = CENTRE) => {
    const rig = new CameraRig();
    rig.resize(SIZE.width / SIZE.height);
    rig.look({ target: new Vector3(x, 0, z), yaw: turn * Math.PI, pitch: 0.82, distance: 16 }, true);
    rig.update(0);
    rig.camera.updateMatrixWorld();
    const [cutaway, rock] = [new Cutaway(new PartStates()), new RockCut()];
    const parts = new Map(nodes.map(({ id }, index) => [id, index]));
    cutaway.show(nodes, (key) => parts.get(key) ?? 4000);
    for (let frame = 0; frame < 3; frame += 1) cutaway.update({ at: [x * 1000, 0, z * 1000], camera: rig.camera.position, distance: 16 }, space, 0.5);
    rock.show(nodes, isCut);
    rock.update([x * 1000, 0, z * 1000], rig.camera.position, ground, false);
    const stage = { rig, cutaway, space, rock, world: { ground } } as unknown as WorldStage;
    return new WorldPicker(stage, { list: () => [] } as unknown as ActorCrew, () => []).findGround(spot, SIZE);
  };
  const isFloorTouched = (view: readonly [number, number, number], isCut: boolean) => {
    const at = findTouched(view, isCut);
    return at !== null && Math.hypot(at[0] - view[0] * 1000, at[2] - view[1] * 1000) < 1200;
  };
  /// Місце під стіною зали й бік, з якого його закриває скеля: x, z, поворот камери.
  const UNDER_WALLS = [[10, 8, 0], [10, -4, 0.5], [10, -4, 1], [-14, 0, 1.5]] as const;

  it("палець влучає в підлогу під стіною з кожного боку, а ціла скеля її закриває", () => {
    expect(UNDER_WALLS.map((view) => [isFloorTouched(view, true), isFloorTouched(view, false)])).toEqual(UNDER_WALLS.map(() => [true, false]));
  });

  it("палець на самому зрізі не веде ні на вершину зрізаної скелі, ні на підлогу за нею", () => {
    expect(UNDER_WALLS.map((view) => findTouched(view, true, { x: 400, y: 500 }))).toEqual(UNDER_WALLS.map(() => null));
  });
});

describe("дотик до боку стіни", () => {
  const nodes: WorldNode[] = [
    { id: "floor", kind: "slab", at: [0, 0, 0], yaw: 0, size: [20_000, 300, 20_000], material: "planks", holes: [] },
    { id: "wall", kind: "wall", at: [0, 0, 0], yaw: 0, size: [10_000, 3000, 219], material: "planks", openings: [] },
  ];
  const camera = new PerspectiveCamera(50, SIZE.width / SIZE.height, 0.1, 500);
  camera.position.set(0.37, 4.1, 8.3);
  camera.lookAt(0, 1.2, 0);
  camera.updateMatrixWorld();
  const stage = { rig: { camera }, cutaway: { findTopLimit: () => Infinity }, space: buildWorldSpace(nodes), rock: { skip: (from: unknown) => from }, world: {} } as unknown as WorldStage;
  const picker = new WorldPicker(stage, { list: () => [] } as unknown as ActorCrew, () => []);

  it("веде до її підніжжя з цього боку, хоч би де торкнулися", () => {
    const touched = Array.from({ length: 60 }, (_, index) => picker.findGround({ x: 250 + index * 5, y: 270 + (index % 7) * 9 }, SIZE));
    expect(touched.filter((at) => !at || at[2] < 109)).toEqual([]);
  });
});
