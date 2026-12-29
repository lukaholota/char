import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3, WebGLCoordinateSystem } from "three";
import { describe, expect, it, vi } from "vitest";
import { createSharedUniforms } from "@/components/games/world3d/world-material";
import { buildBlockerGeometry } from "@/components/games/world3d/sight/blockers";
import { LOW_THING } from "@/components/games/world3d/sight/eye-map";
import { openSight } from "@/components/games/world3d/sight/open-sight";
import { findActorBody, findEyePoint } from "@/rules/world3d/actor-body";
import { DEFAULT_WORLD_SETTINGS, EMPTY_RUNTIME, type BlockNode, type WallNode, type WorldNode } from "@/rules/world3d/nodes";
import { BLOCKS_SIGHT } from "@/rules/world3d/solids";
import { buildWorldSpace } from "@/rules/world3d/space";
import { toMm, type Vec3Mm } from "@/rules/world3d/units";
import type { SpellVolume } from "@/rules/world3d/volumes";
import { blockRays } from "@/rules/world3d/zone-space";

vi.mock("@/components/games/world3d/sight/seen-keeper", () => ({ SeenKeeper: class { resume() {} noteNews() {} dispose() {} } }));

const feet = (x: number, y: number, z: number): Vec3Mm => [toMm(x), toMm(y), toMm(z)];
const EYE = feet(1, 5, -40);

describe("тінь зору на кадрі й правило бачать одну зону", () => {
  it.each<[string, SpellVolume]>([
    ["fog-cloud", { shape: "sphere", origin: feet(0, 0, 0), sizeFeet: 20 }],
    ["sleet-storm", { shape: "cylinder", origin: feet(0, 0, 0), sizeFeet: 20, heightFeet: 40 }],
    ["wall-of-fire", { shape: "wall", origin: feet(-30, 0, 0), points: [feet(-30, 0, 0), feet(0, 2, 5), feet(25, 0, 0)], sizeFeet: 60, heightFeet: 20, widthFeet: 1 }],
    ["wall-of-fire", { shape: "wall", origin: feet(0, 0, 0), sizeFeet: 20, heightFeet: 20, widthFeet: 1, bend: "ring" }],
    ["prismatic-wall", { shape: "wall", origin: feet(0, 0, 0), sizeFeet: 30, heightFeet: 15, widthFeet: 1 / 12, bend: "dome" }],
  ])("%s", (spell, volume) => {
    const rays = blockRays(buildWorldSpace([]), [{ spell, ruleset: "RULES_2014", volume }]);
    const mesh = new Mesh(buildBlockerGeometry([], EMPTY_RUNTIME, (() => 0) as never, () => null, [volume]), new MeshBasicMaterial({ side: DoubleSide }));
    const goals = [-45, -27, -12, -6, 3, 9, 17, 33, 50].flatMap((x) => [2, 11, 18, 30, 47].map((y) => feet(x, y, 40)));
    const isShaded = (goal: Vec3Mm) => {
      const [from, to] = [EYE, goal].map((point) => new Vector3(...point).divideScalar(1000));
      return new Raycaster(from, to.clone().sub(from).normalize(), 0, from.distanceTo(to)).intersectObject(mesh).length > 0;
    };
    const ruled = goals.map((goal) => !rays.isRayClear(EYE, goal, BLOCKS_SIGHT));
    expect(goals.map(isShaded)).toEqual(ruled);
    expect(new Set(ruled).size).toBe(2);
  });
});

/// Той самий текст, що й у шейдері перешкод.
const isLowThing = new Function("top", "height", "eyeLevel", "eyeHeight", `return ${LOW_THING}`) as (top: number, height: number, eyeLevel: number, eyeHeight: number) => boolean;
const buildBlock = (id: string, at: Vec3Mm, size: Vec3Mm): BlockNode => ({ id, kind: "block", at, yaw: 0, size, material: "planks", shape: "box" });
const buildThing = (height: number) => buildBlock("thing", [0, 0, 0], [3000, height, 600]);
const LOW_WALL: WallNode = { id: "wall", kind: "wall", at: [0, 0, 0], yaw: 0, size: [3000, 900, 300], material: "stone", openings: [] };
const BEHIND: Vec3Mm = [0, 160, 700];

function isVeiled(nodes: WorldNode[], size: string, hero: Vec3Mm = [0, 0, -3000], goal = BEHIND) {
  const eye = findEyePoint(hero, findActorBody(size));
  const mesh = new Mesh(buildBlockerGeometry(nodes, EMPTY_RUNTIME, (() => 0) as never, buildWorldSpace(nodes).findThingRise), new MeshBasicMaterial({ side: DoubleSide }));
  const rises = mesh.geometry.getAttribute("rise");
  const [from, to] = [eye, goal].map((point) => new Vector3(...point).divideScalar(1000));
  return new Raycaster(from, to.clone().sub(from).normalize(), 0, from.distanceTo(to)).intersectObject(mesh)
    .some(({ face }) => !isLowThing(rises.getX(face!.a), rises.getY(face!.a), eye[1] / 1000, (eye[1] - hero[1]) / 1000));
}

describe("тінь речі на кадрі залежить від очей героя", () => {
  it.each<[string, WorldNode[], string, boolean]>([
    ["човен людини не спиняє", [buildThing(600)], "MEDIUM", false],
    ["валун понад груди людини не спиняє", [buildThing(1500)], "MEDIUM", false],
    ["брила понад очі спиняє", [buildThing(1700)], "MEDIUM", true],
    ["скриня до пояса людини", [buildThing(900)], "MEDIUM", false],
    ["та сама скриня нижча й за очі гнома", [buildThing(900)], "SMALL", false],
    ["ящик, вищий за гнома", [buildThing(1200)], "SMALL", true],
    ["човен гнома не спиняє", [buildThing(600)], "SMALL", false],
    ["низька стіна лишається стіною", [LOW_WALL], "MEDIUM", true],
  ])("%s", (_, nodes, size, expected) => {
    expect(isVeiled(nodes, size)).toBe(expected);
  });

  it("стіна, складена з низьких брил, не відкриває землі за нижнім рядом", () => {
    expect(isVeiled([buildThing(1000), buildBlock("upper", [0, 1000, 0], [3000, 1000, 600])], "MEDIUM")).toBe(true);
  });

  it("з балкона шафа ховає так само, а річ, чий верх понад очима, — теж", () => {
    expect(isVeiled([buildThing(2100)], "MEDIUM", [0, 4000, -3000])).toBe(true);
    expect(isVeiled([buildThing(600)], "MEDIUM", [0, 4000, -3000])).toBe(false);
    expect(isVeiled([buildBlock("boat", [0, 1200, 0], [3000, 600, 600])], "MEDIUM", [0, 0, -3000], [0, 1300, 700])).toBe(true);
  });
});

/// Уся завіса сайту, лише без відеокарти: кого вона ховає, видно з cutaway.veil.
function listHidden(nodes: WorldNode[], sizes: Record<string, string>, heroSize = "MEDIUM", heroConditions: string[] = []) {
  const buildActor = (key: string, size: string, x: number, z: number) => ({ key, spot: new Vector3(x, 0, z), view: { size } });
  const crew = [buildActor("hero:1", heroSize, 0, -3), ...Object.entries(sizes).map(([key, size], index) => buildActor(key, size, index / 10, 0.7))];
  const member = { heroId: 1, persId: 1, userId: 1, role: "PLAYER", light: { brightFeet: 0, dimFeet: 0 }, darkvisionFeet: 0, conditions: { conditions: heroConditions } };
  const renderer = { coordinateSystem: WebGLCoordinateSystem, getRenderTarget: () => null, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0, setRenderTarget() {}, render() {}, xr: {} };
  const stage = { shared: createSharedUniforms(), scene: new Mesh(), renderer, cutaway: { veil: null as ((at: Vec3Mm) => boolean) | null }, world: { ground: () => 0 }, space: buildWorldSpace(nodes, EMPTY_RUNTIME), volume: { min: new Vector3(-4, 0, -4), size: new Vector3(8, 4, 8) } };
  const sight = openSight({ stage, quality: "high", world: { sessionId: 1, sceneId: 1 }, wake() {}, navigator: { mode: "free" }, crew: { hiddenKey: null, list: () => crew, find: (key: string) => crew.find((actor) => actor.key === key) }, readView: () => ({ myRole: "PLAYER", myUserId: 1, members: [member], creatures: [] }) } as never);
  sight.showWorld!({ runtime: EMPTY_RUNTIME, zones: [], geometryKey: "світ" } as never, { settings: { ...DEFAULT_WORLD_SETTINGS, hour: 12, sight: "heroes" }, nodes });
  sight.update!(0.05);
  return crew.filter(({ spot }) => stage.cutaway.veil!([spot.x * 1000, 0, spot.z * 1000])).map(({ key }) => key);
}

describe("істоту за річчю ховає правило, а не тінь на кадрі", () => {
  const SIZES = { rat: "TINY", ogre: "MEDIUM" };

  it("де відкрито землю за річчю, там видно й щура; шафа ховає всіх", () => {
    expect(isVeiled([buildThing(1200)], "MEDIUM")).toBe(false);
    expect(listHidden([buildThing(1200)], SIZES)).toEqual([]);
    expect(listHidden([buildThing(2000)], SIZES)).toEqual(["rat", "ogre"]);
  });

  it("гномові той самий ящик ховає щура, а людині, що лежить, — і човен", () => {
    expect(listHidden([buildThing(1200)], SIZES, "SMALL")).toContain("rat");
    expect(listHidden([buildThing(600)], SIZES)).toEqual([]);
    expect(listHidden([buildThing(600)], SIZES, "MEDIUM", ["prone"])).toEqual(["rat"]);
  });
});
