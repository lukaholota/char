// @vitest-environment jsdom
import { Vector3 } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readGround } from "@/components/games/world3d/build-terrain";
import { CameraRig } from "@/components/games/world3d/camera-rig";
import { RockCut } from "@/components/games/world3d/rock-cut";
import { findOpenYaw } from "@/components/games/world3d/session/open-side";
import { WorldNavigator } from "@/components/games/world3d/session/world-navigator";
import { EMPTY_RUNTIME, type TerrainNode, type ZoneNode } from "@/rules/world3d/nodes";
import { buildWorldSpace } from "@/rules/world3d/space";
import type { Vec3Mm } from "@/rules/world3d/units";

const [SIDE, CELL, ROCK_MM, HALL] = [40, 1000, 9000, 9.5];
/// Кругла зала в суцільній породі: підлога на нулі, далі скеля на девʼять метрів.
const nodes = carveHall(2 * HALL, 2 * HALL, (x, z) => Math.hypot(x, z) > HALL);
const ground = readGround(nodes);
const space = buildWorldSpace(nodes, EMPTY_RUNTIME);
const WALLS: [string, Vec3Mm][] = [["північна", [0, 0, -8000]], ["східна", [8000, 0, 0]], ["південна", [0, 0, 8000]], ["західна", [-8000, 0, 0]], ["кут", [5600, 0, 5600]]];
const YAWS = [0, 90, 180, 270, 34];

function openCave({ at, isUnderground = true, aspect = 1.6 }: { at: Vec3Mm; isUnderground?: boolean; aspect?: number }) {
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, text: string) => void kept.set(key, text) });
  const rig = new CameraRig();
  rig.resize(aspect);
  const hero = { key: "hero:5", spot: new Vector3(...at).divideScalar(1000), yaw: 1, walk: null, view: { size: "MEDIUM" } };
  const rock = new RockCut();
  rock.show(nodes, true);
  const stage = { rig, rock, nodes, space, world: { ground, isUnderground }, cutaway: { isWhole: false } };
  const crew = { listLeaders: () => [], hiddenKey: null, list: () => [hero], find: () => hero };
  const navigator = new WorldNavigator({ stage, crew, storageKey: "погляд", onMode: () => {}, onLevel: () => {} } as unknown as ConstructorParameters<typeof WorldNavigator>[0]);
  opened.push(navigator);
  const settle = () => { for (let step = 0; step < 60; step++) { navigator.update(0.05, { turn: 0, right: 0, back: 0 }); rig.update(0.05); } };
  return { navigator, rig, kept, settle };
}

/// Частка кадру, яку закриває зрізана скеля.
function measureRock(rig: CameraRig, at: Vec3Mm): number {
  const rock = new RockCut();
  rock.show(nodes, true);
  rock.update(at, rig.camera.position, ground, false);
  const toMm = (point: Vector3) => point.clone().multiplyScalar(1000).toArray() as Vec3Mm;
  const rays = Array.from({ length: 30 * 20 }, (_, index) => new Vector3(((index % 30) + 0.5) / 15 - 1, (Math.floor(index / 30) + 0.5) / 10 - 1, 0.5).unproject(rig.camera).sub(rig.camera.position).setLength(60).add(rig.camera.position));
  return rays.map(toMm).filter((far) => rock.skip(toMm(rig.camera.position), far, ground) === far).length / rays.length;
}

function carveHall(width: number, length: number, isRock: (x: number, z: number) => boolean) {
  const heights = Array.from({ length: (SIDE + 1) ** 2 }, (_, index) => (isRock((index % (SIDE + 1)) - SIDE / 2, Math.floor(index / (SIDE + 1)) - SIDE / 2) ? ROCK_MM : 0));
  const corner = (-SIDE / 2) * CELL;
  return [
    { id: "ground", kind: "terrain", name: "", at: [corner, 0, corner], yaw: 0, columns: SIDE, rows: SIDE, cell: CELL, heights, paint: "k".repeat(SIDE * SIDE) } as unknown as TerrainNode,
    { id: "hall", kind: "zone", name: "", use: "interior", at: [0, 0, 0], yaw: 0, size: [width * 1000, 9000, length * 1000] } as unknown as ZoneNode,
  ];
}

const toYaw = (degrees: number) => (degrees * Math.PI) / 180;
const opened: WorldNavigator[] = [];
afterEach(() => { opened.splice(0).forEach((navigator) => navigator.dispose()); vi.unstubAllGlobals(); });

describe("камера біля стіни печери", () => {
  it("без вибору боку зріз скелі забирав би третину кадру: є з чим порівнювати", () => {
    const { rig, navigator, settle } = openCave({ at: WALLS[2][1] });
    navigator.lookAt(WALLS[2][1], { distance: 17, yaw: 0, isInstant: true });
    settle();
    expect(measureRock(rig, WALLS[2][1])).toBeGreaterThan(0.3);
  });

  it.each(WALLS.flatMap(([name, at]) => [1.6, 0.46].map((aspect) => [name, aspect, at] as const)))("%s стіна, кадр %f: і перший погляд, і «До героя» лишають зрізу не більше чверті", (_, aspect, at) => {
    for (const degrees of YAWS) {
      const { rig, navigator, settle } = openCave({ at, aspect });
      navigator.lookFromOpenSide(at, { distance: 17, yaw: toYaw(degrees), isInstant: true });
      settle();
      expect(measureRock(rig, at), `перший погляд ${degrees}`).toBeLessThanOrEqual(0.25);
      rig.look({ yaw: toYaw(degrees) }, true);
      navigator.goToActor("hero:5");
      settle();
      expect(measureRock(rig, at), `до героя ${degrees}`).toBeLessThanOrEqual(0.25);
    }
  });

  it("у довгій залі з незакритих боків береться той, звідки видно найбільше підлоги, а не найближчий", () => {
    const long = carveHall(10, 32, (x, z) => Math.abs(x) > 5 || Math.abs(z) > 16);
    const outlook = { target: new Vector3(4, 0.9, 0), yaw: 0, pitch: 0.82, distance: 17 };
    expect(findOpenYaw({ nodes: long, ground: readGround(long), aspect: 1.6 }, [4000, 0, 0], outlook)).toBeCloseTo(toYaw(-90), 5);
  });

  it("посеред зали й просто неба бажаний бік лишається", () => {
    for (const cave of [{ at: [0, 0, 0] as Vec3Mm }, { at: WALLS[2][1], isUnderground: false }]) {
      const { rig, navigator } = openCave(cave);
      navigator.lookFromOpenSide(cave.at, { distance: 17, yaw: 0.3, isInstant: true });
      expect(rig.want.yaw).toBe(0.3);
    }
  });

  it("запамʼятований і повернутий рукою погляд ніхто не перевертає, хода камеру не крутить", () => {
    const at = WALLS[2][1];
    const { rig, navigator, kept, settle } = openCave({ at });
    kept.set("погляд", JSON.stringify([0, 0.9, 8, 0, 0.82, 17]));
    expect(navigator.restore()).toBe(true);
    settle();
    expect(rig.want.yaw).toBe(0);
    navigator.turn(0.2, 0);
    navigator.attend("hero:5", [0, 0, -8000]);
    settle();
    expect(rig.want.yaw).toBeCloseTo(0.2, 5);
  });

  it("згори північ лишається вгорі", () => {
    const { rig, navigator } = openCave({ at: WALLS[2][1] });
    navigator.setMode("top", null);
    rig.look({ yaw: 0 }, true);
    navigator.goToActor("hero:5");
    expect(rig.want.yaw).toBe(0);
  });
});
