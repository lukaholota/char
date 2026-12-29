import { BufferAttribute, BufferGeometry, CylinderGeometry, SphereGeometry } from "three";
import type { TerrainNode, WorldNode, WorldRuntime } from "@/rules/world3d/nodes";
import type { ThingRise } from "@/rules/world3d/sight/low-things";
import type { WorldSpace } from "@/rules/world3d/space";
import { BLOCKS_SIGHT, buildSceneSolids, type Solid } from "@/rules/world3d/solids";
import { placeLocal, toMm } from "@/rules/world3d/units";
import type { SpellVolume } from "@/rules/world3d/volumes";
import { listWallSegments } from "@/rules/world3d/wall-volume";
import { buildTerrainGeometry, type Ground } from "../build-terrain";

const ROUND_SIDES = 12;
const CLOUD_SIDES = 32;
/// Стіни, рельєф і хмари затуляють завжди.
const ALWAYS_TALL = { top: 1e6, base: 0 };

/// Те саме, що спиняє погляд у правилах, одним мешем. rise — верх і висота речі: нижчу за очі погляд минає (LOW_THING).
export function buildBlockerGeometry(nodes: readonly WorldNode[], runtime: WorldRuntime, ground: Ground, findThingRise: WorldSpace["findThingRise"], murk: readonly SpellVolume[] = []): BufferGeometry {
  const points: number[] = [];
  const faces: number[] = [];
  const heights: number[] = [];
  const noteRise = ({ top, base }: ThingRise) => {
    while (heights.length / 2 < points.length / 3) heights.push(top / 1000, (top - base) / 1000);
  };
  for (const solid of buildSceneSolids(nodes, runtime)) {
    if (!(solid.blocks & BLOCKS_SIGHT)) continue;
    addPrism(points, faces, solid);
    noteRise(findThingRise(solid.supportId) ?? ALWAYS_TALL);
  }
  for (const terrain of nodes) if (terrain.kind === "terrain") addGeometry(points, faces, buildTerrainGeometry(terrain satisfies TerrainNode, ground));
  for (const volume of murk) addMurk(points, faces, volume);
  noteRise(ALWAYS_TALL);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(points), 3));
  geometry.setAttribute("rise", new BufferAttribute(new Float32Array(heights), 2));
  geometry.setIndex(new BufferAttribute(new Uint32Array(faces), 1));
  return geometry;
}

function addMurk(points: number[], faces: number[], volume: SpellVolume) {
  const [x, y, z] = volume.origin.map((value) => value / 1000);
  const size = toMm(volume.sizeFeet) / 1000;
  const height = toMm(volume.heightFeet ?? volume.sizeFeet) / 1000;
  if (volume.shape === "cylinder") return addGeometry(points, faces, new CylinderGeometry(size, size, height, CLOUD_SIDES).translate(x, y + height / 2, z));
  if (volume.shape === "sphere" || volume.bend === "dome") return addGeometry(points, faces, new SphereGeometry(volume.bend ? size / 2 : size, CLOUD_SIDES, CLOUD_SIDES / 2).translate(x, y, z));
  /// Правило рахує перетин за серединою товщі, тож і тут стіна закляття — площина.
  for (const segment of listWallSegments(volume)) {
    const first = points.length / 3;
    for (const [footX, footY, footZ] of segment) points.push(footX / 1000, footY / 1000, footZ / 1000, footX / 1000, footY / 1000 + height, footZ / 1000);
    faces.push(first, first + 2, first + 1, first + 2, first + 3, first + 1);
  }
}

function addPrism(points: number[], faces: number[], solid: Solid) {
  const first = points.length / 3;
  const outline = listOutline(solid);
  const count = outline.length;
  for (const [x, z] of outline) {
    const share = (z / solid.halfZ + 1) / 2;
    const [bottom, top] = [solid.bottomBack + (solid.bottomFront - solid.bottomBack) * share, solid.topBack + (solid.topFront - solid.topBack) * share];
    const [worldX, , worldZ] = placeLocal(solid.at, solid.yaw, [x, 0, z]);
    points.push(worldX / 1000, bottom / 1000, worldZ / 1000, worldX / 1000, top / 1000, worldZ / 1000);
  }
  for (let side = 0; side < count; side += 1) {
    const [low, next] = [first + side * 2, first + ((side + 1) % count) * 2];
    faces.push(low, next, low + 1, next, next + 1, low + 1);
    if (side > 1) faces.push(first, low - 2, low, first + 1, low - 1, low + 1);
  }
}

const listOutline = ({ halfX, halfXFront = halfX, halfZ, isRound }: Solid): [number, number][] =>
  isRound
    ? Array.from({ length: ROUND_SIDES }, (_, side) => [Math.cos((side / ROUND_SIDES) * Math.PI * 2) * halfX, Math.sin((side / ROUND_SIDES) * Math.PI * 2) * halfZ])
    : [[-halfX, -halfZ], [halfX, -halfZ], [halfXFront, halfZ], [-halfXFront, halfZ]];

function addGeometry(points: number[], faces: number[], geometry: BufferGeometry) {
  const first = points.length / 3;
  const position = geometry.getAttribute("position");
  const index = geometry.getIndex();
  for (let at = 0; at < position.count; at += 1) points.push(position.getX(at), position.getY(at), position.getZ(at));
  for (let at = 0; at < (index?.count ?? position.count); at += 1) faces.push(first + (index ? index.getX(at) : at));
  geometry.dispose();
}
