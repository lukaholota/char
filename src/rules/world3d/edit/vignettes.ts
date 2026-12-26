import type { PropNode, TerrainNode, WorldNode } from "../nodes";
import { buildPropLight } from "../prop-lights";
import { findNoise } from "../templates/terrain";
import { rotateFlat, type Vec3Mm } from "../units";
import type { MakeId } from "./document";
import { findNodeBox, isPointInBox } from "./node-box";
import { createDice, findWallGap, isBesideBuilding, listBuildings } from "./scatter";
import { findGroundHeight } from "./terrain-brush";
import { cleanYaw } from "./transform";
import { dressCells, findArea, SOFT_PAINTS } from "./trim";
import type { Vignette, VignetteVariant } from "./vignette-sets";

const ON_GROUND_MM = 300;
const BLOCKING = new Set<WorldNode["kind"]>(["wall", "water", "stairs", "block", "slab"]);

/// Сусідні seed дають різний склад, тож дві однакові сценки поспіль не стануть поруч. isExact — без випадкового розміру й повороту: шафа має стояти рівно під стіною.
export type VignettePlan = { vignette: Vignette; seed: number; at: Vec3Mm; yaw: number; nodes: readonly WorldNode[]; marks: Pick<PropNode, "group" | "level">; isExact?: true };

export function buildVignette({ vignette, seed, at, yaw, nodes, marks, isExact }: VignettePlan, makeId: MakeId): WorldNode[] {
  const roll = createDice(seed * 7919 + vignette.name.length);
  const size = isExact ? 1 : 0.88 + roll() * 0.24;
  const findFloor = readFloor(nodes, at);
  const covers = nodes.filter(({ kind, at: [, y] }) => BLOCKING.has(kind) && (kind !== "slab" || y > at[1] + ON_GROUND_MM)).map(findNodeBox);
  const buildings = listBuildings(nodes);
  return pickVariant(vignette, seed).parts.flatMap((part): WorldNode[] => {
    const turned = rotateFlat(part.at[0] * size, part.at[1] * size, yaw);
    const [x, z] = [Math.round(at[0] + turned.x), Math.round(at[2] + turned.z)];
    const y = Math.round(findFloor(x, z) + (part.above ?? 0) * size);
    const scale = Math.round((part.scale ?? 1) * size * 100) / 100;
    if (!part.above && isBesideBuilding(buildings, [x, y, z], findWallGap(part.model, scale))) return [];
    if (covers.some((box) => isPointInBox(box, x, z) && isWithinHeight(box, y))) return [];
    const prop: PropNode = { id: makeId("prop"), kind: "prop", model: part.model, at: [x, y, z], yaw: cleanYaw(part.yaw + yaw + (isExact ? 0 : Math.round((roll() - 0.5) * 12))), scale, ...marks };
    const light = buildPropLight(prop, makeId("light"));
    return light ? [prop, light] : [prop];
  });
}

/// Витоптана земля чи тріски довкола; на підлозі й на покладеному навмисно покритті сліду немає.
export function drawTrace(tiles: readonly TerrainNode[], vignette: Vignette, seed: number, at: Vec3Mm, yaw = 0): TerrainNode[] {
  const { trace } = pickVariant(vignette, seed);
  const ground = findGroundHeight(tiles, at[0], at[2]);
  if (!trace || ground === null || Math.abs(ground - at[1]) > ON_GROUND_MM) return [];
  const [trackX, trackZ] = trace.track ?? [0, 0];
  const track = rotateFlat(trackX, trackZ, yaw);
  const dressed = dressCells(tiles, findArea([[at[0], at[2]], [at[0] + track.x, at[2] + track.z]], trace.radius * 1.3), ({ x, z, paint }) =>
    findAwayFromTrack(x - at[0], z - at[2], track) < trace.radius * (1 + findNoise(x, z, 1300) * 0.3) && SOFT_PAINTS.includes(paint) ? { paint: trace.paint, density: 1 } : null);
  return dressed.filter((tile, order) => tile !== tiles[order]);
}

function findAwayFromTrack(x: number, z: number, track: { x: number; z: number }): number {
  const along = Math.min(Math.max((x * track.x + z * track.z) / (track.x ** 2 + track.z ** 2 || 1), 0), 1);
  return Math.hypot(x - track.x * along, z - track.z * along);
}

const pickVariant = ({ variants }: Vignette, seed: number): VignetteVariant => variants[seed % variants.length];

function readFloor(nodes: readonly WorldNode[], at: Vec3Mm) {
  const tiles = nodes.filter((node): node is TerrainNode => node.kind === "terrain");
  const ground = findGroundHeight(tiles, at[0], at[2]);
  const isOnFloor = nodes.some((node) => node.kind === "slab" && Math.abs(node.at[1] - at[1]) <= 20 && isPointInBox(findNodeBox(node), at[0], at[2]));
  const isOnGround = !isOnFloor && ground !== null && Math.abs(ground - at[1]) <= ON_GROUND_MM;
  return (x: number, z: number) => (isOnGround ? findGroundHeight(tiles, x, z) ?? at[1] : at[1]);
}

const isWithinHeight = ({ center, size }: ReturnType<typeof findNodeBox>, y: number) => Math.abs(y - center[1]) < size[1] / 2 + ON_GROUND_MM;
