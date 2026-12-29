import type { PropNode, TerrainNode, WorldNode } from "../nodes";
import { findFlatDistanceMm, type Vec3Mm } from "../units";
import type { MakeId } from "./document";
import type { FlatPoint } from "./outline";
import type { RiverCourse } from "./river-course";
import { findClosedTip, findFlowAxis, findRiverBanks } from "./riverbed";
import { createDice, isBesideBuilding, listBuildings } from "./scatter";
import { findGroundHeight } from "./terrain-brush";
import { readCell, SOFT_PAINTS } from "./trim";

export const RIVER_GROUP = "Річка";

/// ahead — за течією від місця, де починається вода; aside — від берега вбік, а side: 0 — просто посередині.
type Spot = { model: "boulder" | "reeds" | "stones"; ahead: number; side: -1 | 0 | 1; aside: number; scale: number; sink: number };
const ROCKS: readonly Spot[] = [
  { model: "boulder", ahead: -350, side: 0, aside: 0, scale: 0.95, sink: 400 },
  { model: "boulder", ahead: 450, side: -1, aside: 550, scale: 0.7, sink: 210 },
  { model: "boulder", ahead: 1000, side: 1, aside: 500, scale: 0.55, sink: 120 },
  { model: "stones", ahead: 1900, side: -1, aside: 250, scale: 0.8, sink: 50 },
  { model: "stones", ahead: -900, side: 1, aside: 500, scale: 0.7, sink: 40 },
];
const REEDS = [700, 1400, 2200, 3100, 4100].flatMap((ahead) => ([-1, 1] as const).map((side): Spot => ({ model: "reeds", ahead, side, aside: 50, scale: 0.85, sink: 35 })));
const JITTER_MM = 250;
const BESIDE_BUILDING_MM = 1200;
const BESIDE_PROP_MM = 900;
/// Трава навколо каже, чи ростиме тут очерет: саме русло вже вкрите рінню.
const MEADOW_AWAY_MM = 2500;
const OWN_FIELDS = new Set(["id", "kind", "model", "at", "yaw", "scale", "group", "level", "isSecret"]);

/// Замкнений початок русла ховається під валунами в очереті. Річка з води чи з-за краю світу витоку не має.
export function dressRiverSource(dug: readonly TerrainNode[], standing: readonly WorldNode[], { reaches: [first], yaw }: RiverCourse, isUnderground: boolean, makeId: MakeId, marks: Pick<PropNode, "group" | "level" | "isSecret">): PropNode[] {
  const way = yaw === 0 || yaw === 90 ? 1 : -1;
  const tip = findClosedTip(first, way === 1 ? -1 : 1);
  if (tip === null) return [];
  const axis = findFlowAxis(first);
  const roll = createDice(Math.abs(first.center[0] * 31 + first.center[1] * 17 + tip) + 1);
  const findSpot = (ahead: number, side: number, aside: number): FlatPoint => {
    const [left, right] = findRiverBanks(first, tip + way * Math.max(ahead, 300));
    const across = side === 0 ? (left + right) / 2 : side < 0 ? left - aside : right + aside;
    return axis === 0 ? [tip + way * ahead, across] : [across, tip + way * ahead];
  };
  const paint = readCell(dug, ...findSpot(-MEADOW_AWAY_MM, 0, 0))?.paint;
  const hasReeds = !isUnderground && paint !== undefined && SOFT_PAINTS.includes(paint);
  const buildings = listBuildings(standing);
  const props = standing.filter((node) => node.kind === "prop");
  return [...ROCKS, ...(hasReeds ? REEDS : [])].flatMap(({ model, ahead, side, aside, scale: size, sink }): PropNode[] => {
    const [alongAway, asideAway] = [(roll() - 0.5) * JITTER_MM, (roll() - 0.5) * JITTER_MM];
    const [x, z] = findSpot(ahead + alongAway, side, aside + asideAway);
    const ground = findGroundHeight(dug, x, z);
    if (ground === null) return [];
    const at: Vec3Mm = [Math.round(x), Math.round(ground - sink), Math.round(z)];
    if (isBesideBuilding(buildings, at, BESIDE_BUILDING_MM) || props.some((prop) => findFlatDistanceMm(prop.at, at) < BESIDE_PROP_MM)) return [];
    return [{ id: makeId("prop"), kind: "prop", model, at, ...findLook(at, size), ...marks }];
  });
}

/// Те, що інструмент сам поклав на початку цих річок і чого майстер не чіпав: його прибирають разом з останньою водою групи.
export function listOwnSource(nodes: readonly WorldNode[], goneIds: readonly string[]): PropNode[] {
  const waters = nodes.filter((node) => node.kind === "water");
  const gone = waters.filter(({ id }) => goneIds.includes(id));
  const left = new Set(waters.flatMap(({ id, group }) => (goneIds.includes(id) ? [] : [group])));
  return nodes.filter((node): node is PropNode => node.kind === "prop" && !!node.group && !left.has(node.group) && isUntouched(node) && gone.some(({ group, isSecret }) => group === node.group && (isSecret || !node.isSecret)));
}

/// Поворот і розмір виходять із самого місця, тож пересунуте, повернуте чи збільшене себе видає, а позначка у вузлі не потрібна.
function findLook([x, y, z]: Vec3Mm, size: number) {
  const roll = createDice(Math.imul(x, 73_856_093) ^ Math.imul(y, 19_349_663) ^ Math.imul(z, 83_492_791));
  return { yaw: Math.floor(roll() * 360), scale: Math.round(size * (0.9 + roll() * 0.25) * 100) / 100 };
}

const isUntouched = (prop: PropNode) => Object.keys(prop).every((key) => OWN_FIELDS.has(key)) && [...ROCKS, ...REEDS].some(({ model, scale: size }) => {
  const { yaw, scale } = findLook(prop.at, size);
  return model === prop.model && yaw === prop.yaw && scale === prop.scale;
});
