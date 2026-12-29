import type { PropNode, TerrainNode, WaterNode, WorldNode } from "../nodes";
import { findPropSpec } from "../props";
import { placeLocal, rotateFlat, type Vec3Mm } from "../units";
import { findGap, findNodeBox, isPointInBox } from "./node-box";
import { changeHeights, findGroundHeight, followTerrain } from "./terrain-brush";

const [THICK_MM, , ACROSS_MM] = findPropSpec("millWheel")!.size;
/// Лопаті занурені на стільки, а до дна лишається просвіт.
const [SINK_MM, DEPTH_MM] = [700, 1050];
const HIGHEST_BANK_MM = 2000;
const [FARTHEST_MM, STEP_MM, END_GAP_MM] = [5000, 500, 500];
const BANK_SLOPE = 0.9;

export type SeatedWheel = { wheel: PropNode; digRace: () => WorldNode[] };

/// Колесо біля річки стає лопатями у воду, а від русла до нього прокопується рукав. null — води поруч немає, колесо лишається де поставили.
/// shortcut: лише коли колесо ставлять; потрібно, коли пересунуте колесо теж має шукати воду.
export function seatMillWheel(nodes: readonly WorldNode[], wheel: PropNode): SeatedWheel | null {
  const [x, , z] = wheel.at;
  const tiles = nodes.filter((node): node is TerrainNode => node.kind === "terrain");
  const ground = findGroundHeight(tiles, x, z);
  if (ground === null) return null;
  const water = nodes.find((node): node is WaterNode => node.kind === "water" && node.style === "river" && isPointInBox(findNodeBox(node), x, z) && ground - node.at[1] < HIGHEST_BANK_MM);
  const reach = water && findWayToRiver(tiles, wheel, water.at[1] - SINK_MM * wheel.scale);
  if (!water || reach === undefined) return null;
  const at: Vec3Mm = [x, Math.round(water.at[1] - SINK_MM * wheel.scale), z];
  return { wheel: { ...wheel, at }, digRace: () => digRace(nodes, tiles, wheel, water.at[1], reach) };
}

/// Відстань упоперек колеса до глибокої води; знак — з якого боку. undefined — русла поруч немає.
function findWayToRiver(tiles: readonly TerrainNode[], { at, yaw }: PropNode, deepMm: number): number | undefined {
  for (let away = 0; away <= FARTHEST_MM; away += STEP_MM) {
    const found = [away, -away].find((aside) => { const [x, , z] = placeLocal(at, yaw, [aside, 0, 0]); return (findGroundHeight(tiles, x, z) ?? Infinity) < deepMm; });
    if (found !== undefined) return found;
  }
}

function digRace(nodes: readonly WorldNode[], tiles: readonly TerrainNode[], { at, yaw, scale }: PropNode, surface: number, reach: number): WorldNode[] {
  const [halfLong, halfThick, side] = [(ACROSS_MM * scale) / 2 + END_GAP_MM, (THICK_MM * scale) / 2, Math.sign(reach) || 1];
  const floor = surface - DEPTH_MM * scale;
  const buildings = nodes.filter(({ kind }) => kind === "wall" || kind === "slab" || kind === "block").map(findNodeBox);
  /// Земля під стіною й на клітину від неї лишається: інакше під стіною відкрилася б щілина.
  const isUnderBuilding = (x: number, z: number, cell: number) => buildings.some((box) => findGap({ center: [x, 0, z], size: [0, 0, 0], yaw: box.yaw }, box) < cell);
  const dug = changeHeights(tiles, at, halfLong + FARTHEST_MM, (height, x, z, _away, cell) => {
    const { x: across, z: along } = rotateFlat(x - at[0], z - at[2], -yaw);
    const aside = across * side;
    const away = Math.max(Math.abs(along) - halfLong, -aside - halfThick, aside - Math.max(Math.abs(reach), halfThick), 0);
    const next = Math.round(floor + away * BANK_SLOPE);
    return next >= height || isUnderBuilding(x, z, cell) ? height : next;
  });
  if (dug.some(({ isLocked }) => isLocked)) return [];
  const gone = new Set(dug.map(({ id }) => id));
  return [...dug, ...followTerrain(nodes.filter(({ id }) => !gone.has(id)), tiles, dug)];
}
