// @vitest-environment jsdom
import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { drawRoof, findRoofSite } from "@/components/games/world3d/build-roofs";
import { MeshWriter } from "@/components/games/world3d/mesh-writer";
import { listNeighbours } from "@/components/games/world3d/wall-site";
import { buildRoom } from "@/rules/world3d/edit/building";
import { applyEdits } from "@/rules/world3d/edit/document";
import { buildRoofOver } from "@/rules/world3d/edit/roofs";
import { DEFAULT_WORLD_SETTINGS, type RoofNode, type WorldDocument } from "@/rules/world3d/nodes";
import { rotateFlat } from "@/rules/world3d/units";

type Flat = [x: number, z: number];
type Triangle = [Vector3, Vector3, Vector3];
const PLANS: Record<string, Flat[]> = {
  "Г": [[0, 0], [12_000, 0], [12_000, 11_000], [7000, 11_000], [7000, 6000], [0, 6000]],
  "Т": [[0, 0], [12_000, 0], [12_000, 6000], [8000, 6000], [8000, 11_000], [4000, 11_000], [4000, 6000], [0, 6000]],
  "П": [[0, 0], [14_000, 0], [14_000, 10_000], [10_000, 10_000], [10_000, 6000], [4000, 6000], [4000, 10_000], [0, 10_000]],
};
const turnPlan = (plan: Flat[], yaw: number) => plan.map(([x, z]): Flat => {
  const turned = rotateFlat(x, z, yaw);
  return [Math.round(turned.x), Math.round(turned.z)];
});

function buildHome(outline: Flat[], shape: "gable" | "hip", material: "thatch" | "slate"): RoofNode[] {
  let made = 0;
  const createId = (kind: string) => `${kind}-${(made += 1)}`;
  const empty: WorldDocument = { settings: DEFAULT_WORLD_SETTINGS, nodes: [] };
  const room = applyEdits(empty, buildRoom(empty, { outline, y: 0, walls: { height: 2700, thickness: 300, material: "plaster" }, floor: "planks", name: "Хата", group: "Хата" }, createId));
  const home = applyEdits(room, buildRoofOver(room.nodes, "Хата", { shape, material, rise: 2700, overhang: 600 }, createId)!);
  return home.nodes.filter((node): node is RoofNode => node.kind === "roof");
}

function listTriangles(roofs: readonly RoofNode[], node: RoofNode, isLight: boolean): Triangle[] {
  const writer = new MeshWriter(isLight);
  drawRoof(writer, node, findRoofSite(node, listNeighbours(roofs)));
  const geometry = writer.build()!;
  const [position, index] = [geometry.getAttribute("position"), geometry.getIndex()];
  const place = (at: number) => {
    const point = new Vector3().fromBufferAttribute(position, index ? index.getX(at) : at).multiplyScalar(1000);
    const flat = rotateFlat(point.x, point.z, node.yaw);
    return new Vector3(node.at[0] + flat.x, node.at[1] + point.y, node.at[2] + flat.z);
  };
  return Array.from({ length: (index?.count ?? position.count) / 3 }, (_, at): Triangle => [place(at * 3), place(at * 3 + 1), place(at * 3 + 2)]);
}

/// Квадратні метри даху, що висять у кімнаті: глибше за стріху й крокви під схилом сусіднього даху.
function measureHanging(cover: RoofNode, triangles: readonly Triangle[]): number {
  const [halfWidth, rise, run] = [cover.size[0] / 2, cover.size[1], cover.size[2] / 2];
  return triangles.reduce((sum, [a, b, c]) => {
    const middle = a.clone().add(b).add(c).divideScalar(3);
    const { x, z } = rotateFlat(middle.x - cover.at[0], middle.z - cover.at[2], -cover.yaw);
    const isIndoors = Math.abs(x) < halfWidth - 800 && Math.abs(z) < run - 900;
    const slope = cover.at[1] + rise * Math.min(1 - Math.abs(z) / run, cover.shape === "hip" ? (halfWidth - Math.abs(x)) / run : 1);
    return isIndoors && slope - middle.y > 560 ? sum + b.clone().sub(a).cross(c.clone().sub(a)).length() / 2e6 : sum;
  }, 0);
}

const STEP = 200;
const isInside = (outline: readonly Flat[], x: number, z: number) => outline.reduce((inside, [left, top], at) => {
  const [right, bottom] = outline[(at + 1) % outline.length];
  return top > z !== bottom > z && x < left + ((right - left) * (z - top)) / (bottom - top) ? !inside : inside;
}, false);

/// Точки підлоги, над якими немає даху.
function countOpenSky(outline: readonly Flat[], triangles: readonly Triangle[]): number {
  const covered = new Set<string>();
  for (const [a, b, c] of triangles) {
    const area = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z);
    if (Math.abs(area) < 1) continue;
    for (let x = Math.ceil(Math.min(a.x, b.x, c.x) / STEP); x * STEP <= Math.max(a.x, b.x, c.x); x += 1) for (let z = Math.ceil(Math.min(a.z, b.z, c.z) / STEP); z * STEP <= Math.max(a.z, b.z, c.z); z += 1) {
      const right = ((x * STEP - a.x) * (c.z - a.z) - (c.x - a.x) * (z * STEP - a.z)) / area;
      const down = ((b.x - a.x) * (z * STEP - a.z) - (x * STEP - a.x) * (b.z - a.z)) / area;
      if (right >= -1e-6 && down >= -1e-6 && right + down <= 1 + 1e-6) covered.add(`${x}:${z}`);
    }
  }
  const [xs, zs] = [outline.map(([x]) => x), outline.map(([, z]) => z)];
  let open = 0;
  for (let x = Math.ceil(Math.min(...xs) / STEP); x * STEP < Math.max(...xs); x += 1) for (let z = Math.ceil(Math.min(...zs) / STEP); z * STEP < Math.max(...zs); z += 1) {
    if (isInside(outline, x * STEP + 1, z * STEP + 1) && !covered.has(`${x}:${z}`)) open += 1;
  }
  return open;
}

describe.each([["двосхилий", "gable"], ["вальмовий", "hip"]] as const)("%s дах із крилом", (_, shape) => {
  it.each(Object.keys(PLANS))("план «%s»: жоден дах не висить у кімнаті, а над підлогою немає дірок", (name) => {
    for (const [yaw, isLight] of [[0, false], [0, true], [90, true], [180, true], [270, true]] as const) {
      const outline = turnPlan(PLANS[name], yaw);
      const roofs = buildHome(outline, shape, isLight ? "slate" : "thatch");
      const drawn = roofs.map((roof) => ({ roof, triangles: listTriangles(roofs, roof, isLight) }));
      expect(roofs.length).toBeGreaterThan(1);
      const hanging = drawn.map(({ roof, triangles }) => roofs.reduce((sum, cover) => sum + (cover === roof ? 0 : measureHanging(cover, triangles)), 0));
      expect({ yaw, isLight, hanging: hanging.map((area) => Math.round(area * 10) / 10) }).toEqual({ yaw, isLight, hanging: roofs.map(() => 0) });
      expect({ yaw, isLight, open: countOpenSky(outline, drawn.flatMap(({ triangles }) => triangles)) }).toEqual({ yaw, isLight, open: 0 });
    }
  }, 30_000);
});
