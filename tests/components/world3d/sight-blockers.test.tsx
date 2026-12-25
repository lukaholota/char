import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { buildBlockerGeometry } from "@/components/games/world3d/sight/blockers";
import { EMPTY_RUNTIME } from "@/rules/world3d/nodes";
import { BLOCKS_SIGHT } from "@/rules/world3d/solids";
import { buildWorldSpace } from "@/rules/world3d/space";
import { toMm, type Vec3Mm } from "@/rules/world3d/units";
import type { SpellVolume } from "@/rules/world3d/volumes";
import { blockRays } from "@/rules/world3d/zone-space";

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
    const mesh = new Mesh(buildBlockerGeometry([], EMPTY_RUNTIME, (() => 0) as never, [volume]), new MeshBasicMaterial({ side: DoubleSide }));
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
