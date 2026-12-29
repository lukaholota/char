// @vitest-environment jsdom
import { FrontSide, Group, Matrix4, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { drawRoof, findRoofSite } from "@/components/games/world3d/build-roofs";
import { drawWall } from "@/components/games/world3d/build-structures";
import { buildTerrainGeometry, readGround } from "@/components/games/world3d/build-terrain";
import { findWallSwings } from "@/components/games/world3d/door-swing";
import { findVaultColumns } from "@/components/games/world3d/draw-vault";
import { MeshWriter } from "@/components/games/world3d/mesh-writer";
import { findWallSite, listNeighbours } from "@/components/games/world3d/wall-site";
import { findActorBody, findEyePoint } from "@/rules/world3d/actor-body";
import { buildRoom } from "@/rules/world3d/edit/building";
import { cutCave, type CaveCut } from "@/rules/world3d/edit/cave";
import { applyEdits } from "@/rules/world3d/edit/document";
import { buildArc, type FlatPoint } from "@/rules/world3d/edit/outline";
import { buildRoofOver, findRoofTrouble } from "@/rules/world3d/edit/roofs";
import { findGroundHeight } from "@/rules/world3d/edit/terrain-brush";
import { EMPTY_RUNTIME, type RoofNode, type TerrainNode, type WorldDocument, type WorldNode } from "@/rules/world3d/nodes";
import { buildWorldFromTemplate } from "@/rules/world3d/templates";
import { toRadians, type Vec3Mm } from "@/rules/world3d/units";
import { createIds } from "../../rules/world3d/edit/helpers";

const stone = new MeshBasicMaterial({ side: FrontSide });
const isVault = (node: WorldNode): node is RoofNode => node.kind === "roof" && node.shape === "vault";
const isLand = (node: WorldNode): node is TerrainNode => node.kind === "terrain";

const findPlace = ({ at: [x, y, z], yaw }: WorldNode) => new Matrix4().makeRotationY(toRadians(yaw)).setPosition(x / 1000, y / 1000, z / 1000);

function drawVaultMesh(vault: RoofNode, nodes: readonly WorldNode[]) {
  const writer = new MeshWriter();
  writer.within(findPlace(vault), () => drawRoof(writer, vault, { ...findRoofSite(vault, listNeighbours(nodes)), columns: findVaultColumns(vault, nodes) }));
  return new Mesh(writer.build(), stone);
}

/// Напрямки, у яких погляд героя з цих місць не впирається в камінь. Перше влучання спиняє промінь, тож легке склепіння стоїть перед важкою землею.
function listHoles(room: Group, feet: Vec3Mm[]): string[] {
  room.updateMatrixWorld(true);
  return feet.flatMap((foot) => {
    const eye = new Vector3(...findEyePoint(foot, findActorBody("MEDIUM"))).divideScalar(1000);
    return Array.from({ length: 12 }, (_, turn) => (turn * Math.PI) / 6).flatMap((yaw) => [2, 12, 25, 45, 75].flatMap((degrees) => {
      const rise = toRadians(degrees);
      const way = new Vector3(Math.cos(yaw) * Math.cos(rise), Math.sin(rise), Math.sin(yaw) * Math.cos(rise));
      const ray = new Raycaster(eye, way);
      return room.children.some((part) => ray.intersectObject(part).length) ? [] : [`${foot[0]},${foot[2]}: ${Math.round((yaw * 180) / Math.PI)}°/${degrees}°`];
    }));
  });
}

describe("склепіння печери", () => {
  const plain = buildWorldFromTemplate("empty");
  const empty: WorldDocument = { ...plain, settings: { ...plain.settings, isUnderground: true } };
  const passage = (width: number, ...points: FlatPoint[]): CaveCut => ({ shape: { points, width }, floor: 0, paint: "gravel" });
  const PLANS: { name: string; cuts: CaveCut[]; eyes: FlatPoint[] }[] = [
    { name: "L-подібне: два рукави під прямим кутом", cuts: [passage(5000, [-12_000, 8000], [6000, 8000], [6000, -12_000])], eyes: [[-9000, 8000], [0, 8000], [6000, 8000], [4500, 6500], [6000, 0], [6000, -9000]] },
    { name: "кругла зала", cuts: [{ shape: { x: 0, z: 0, rx: 6000, rz: 6000 }, floor: 0, paint: "salt" }], eyes: [[0, 0], [4500, 0], [-4500, 0], [0, 4500], [0, -4500], [3200, 3200]] },
    { name: "вузький коридор навскоси", cuts: [passage(2400, [-14_000, -6000], [14_000, 6000])], eyes: [[-11_000, -4700], [-5000, -2150], [0, 0], [5000, 2150], [11_000, 4700]] },
    { name: "кругла зала з вузьким коридором", cuts: [{ shape: { x: -8000, z: 0, rx: 5000, rz: 5000 }, floor: 0, paint: "salt" }, passage(2400, [-8000, 0], [12_000, 0])], eyes: [[-8000, 0], [-4000, 0], [-2500, 0], [0, 0], [6000, 0]] },
  ];

  it.each(PLANS)("$name: куди б не глянув герой, він бачить камінь, а не небо", ({ cuts, eyes }) => {
    const makeId = createIds();
    const { nodes } = cuts.reduce((world, one) => {
      const edits = cutCave(world.nodes, one, makeId);
      if (typeof edits === "string") throw new Error(edits);
      return applyEdits(world, edits);
    }, empty);
    const ground = readGround(nodes);
    const land = nodes.filter(isLand);
    const cave = new Group().add(...nodes.filter(isVault).map((vault) => drawVaultMesh(vault, nodes)), ...land.map((tile) => new Mesh(buildTerrainGeometry(tile, ground), stone)));
    const holes = listHoles(cave, eyes.map(([x, z]) => [x, Math.round(findGroundHeight(land, x, z)!), z]));
    expect(holes).toEqual([]);
  }, 60_000);
});

describe("склепіння на стінах", () => {
  const raise = (outline: FlatPoint[]) => buildRoom(buildWorldFromTemplate("empty"), { outline, y: 0, walls: { height: 3000, thickness: 300, material: "rock" }, floor: "rock", name: "Зала", group: "Зала" }, createIds()).put!;
  const cover = (nodes: WorldNode[]) => buildRoofOver(nodes, "Зала", { shape: "vault", material: "rock", rise: 1200, overhang: 600 }, createIds());

  const half = buildArc([-5000, 0], [5000, 0], 5000);
  const ROOMS: { name: string; outline: FlatPoint[]; feet: Vec3Mm[] }[] = [
    { name: "вузький коридор 2 × 12 м", outline: [[-6000, -1000], [6000, -1000], [6000, 1000], [-6000, 1000]], feet: [[-5400, 0, 0], [-2500, 0, 400], [0, 0, 0], [2500, 0, -400], [5400, 0, 0]] },
    { name: "кругла зала", outline: [...half.slice(0, -1), ...buildArc([5000, 0], [-5000, 0], 5000).slice(0, -1)], feet: [[0, 0, 0], [3800, 0, 0], [-3800, 0, 0], [0, 0, 3800], [0, 0, -3800], [2600, 0, 2600]] },
  ];

  it.each(ROOMS)("$name: між стінами й склепінням немає неба", ({ outline, feet }) => {
    const walls = raise(outline);
    const nodes = applyEdits({ ...buildWorldFromTemplate("empty"), nodes: walls }, cover(walls)!).nodes;
    const writer = new MeshWriter();
    for (const wall of nodes.filter((node) => node.kind === "wall")) writer.within(findPlace(wall), () => drawWall(writer, wall, EMPTY_RUNTIME, () => 1, findWallSite(wall, null, listNeighbours(nodes)), findWallSwings(wall, nodes)));
    expect(listHoles(new Group().add(new Mesh(writer.build(), stone), drawVaultMesh(nodes.find(isVault)!, nodes)), feet)).toEqual([]);
  }, 60_000);

  it("на L-подібних стінах склепіння не буде, і майстер бачить причину", () => {
    const corner = raise([[-6000, -6000], [6000, -6000], [6000, 6000], [1000, 6000], [1000, 0], [-6000, 0]]);
    expect(findRoofTrouble(corner, "Зала", "vault")).toContain("лише на прямокутний план");
    expect(cover(corner)).toBeNull();
  });
});
