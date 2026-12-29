import { findEyePoint } from "../actor-body";
import type { WorldNode } from "../nodes";
import { BLOCKS_MOVE, BLOCKS_SIGHT, type Solid } from "../solids";
import type { WorldSpace } from "../space";
import { placeLocal, toRadians, type Vec3Mm } from "../units";
import { isBodyInSight, type VolumeTarget } from "../volumes";

/// base — підлога, на якій стоїть річ, top — верх; складені одна на одну речі мають спільні base й top.
export type ThingRise = { base: number; top: number };
export type Onlooker = VolumeTarget & { isProne?: boolean };
type PlacedThing = { solid: Solid; reachX: number; reachZ: number; low: number; high: number };

const THING_KINDS: ReadonlySet<WorldNode["kind"]> = new Set(["prop", "asset", "block"]);
/// Крізь ґрати, шибеницю чи крону видно за будь-якої висоти.
const SEE_THROUGH: ThingRise = { base: -1e6, top: -1e6 };
const REST_GAP_MM = 100;
/// Довкола речі на помості лишається місце стати: тоді поміст для неї — підлога, а не нижній ящик.
const STANDING_ROOM_MM = 800;
const DROP_MM = 40_000;
const FOOT_SPOTS = [[0, 0], [-0.9, -0.9], [0.9, -0.9], [0.9, 0.9], [-0.9, 0.9]] as const;

/// Річ, нижча за очі глядача, дає укриття, але огляду не спиняє: ні землі, ні істоти за нею він не втрачає. Та сама умова в шейдері завіси (LOW_THING).
export const isBelowEyes = ({ base, top }: ThingRise, eyeLevel: number, eyeHeight: number) => top - base < eyeHeight && top < eyeLevel;

export function findPassedThings(space: Pick<WorldSpace, "findThingRise">, eye: Vec3Mm, feetY: number): (supportId: string) => boolean {
  return (id) => {
    const rise = space.findThingRise(id);
    return rise !== null && isBelowEyes(rise, eye[1], eye[1] - feetY);
  };
}

export function isBodyInView(space: Pick<WorldSpace, "isRayClear" | "findThingRise">, { at, body, isProne }: Onlooker, target: VolumeTarget): boolean {
  const eye = findEyePoint(at, body, isProne);
  return isBodyInSight(space, eye, target, BLOCKS_SIGHT, findPassedThings(space, eye, at[1]));
}

/// Висоту рахуємо лише тій речі, в яку погляд справді влучив: у великій сцені решту ніхто не спитає.
export function createRiseSearch(nodes: readonly WorldNode[], solids: readonly Solid[], space: Pick<WorldSpace, "findRayHit" | "findWaterTop">): WorldSpace["findThingRise"] {
  let things: ReadonlyMap<string, PlacedThing | "openwork"> | undefined;
  const found = new Map<string, ThingRise | null>();
  const measure = (id: string): ThingRise | null => {
    things ??= placeThings(nodes, solids);
    const thing = things.get(id);
    if (!thing) return null;
    if (thing === "openwork") return SEE_THROUGH;
    const others = [...things.values()].filter((other) => other !== "openwork");
    return { base: findBase(thing, others, (lowest) => findFloorUnder(space, lowest, things!)), top: findTop(thing, others) };
  };
  return (id) => {
    const known = found.get(id);
    if (known !== undefined) return known;
    const rise = measure(id);
    found.set(id, rise);
    return rise;
  };
}

function placeThings(nodes: readonly WorldNode[], solids: readonly Solid[]): ReadonlyMap<string, PlacedThing | "openwork"> {
  const things = new Map(nodes.filter(({ kind }) => THING_KINDS.has(kind)).map((node) => [node.id, node]));
  return new Map(solids.flatMap((solid) => {
    const node = things.get(solid.supportId);
    if (!node || !(solid.blocks & BLOCKS_SIGHT)) return [];
    return [[node.id, node.kind === "block" && node.isSeeThrough ? "openwork" : placeThing(solid)] as const];
  }));
}

function placeThing(solid: Solid): PlacedThing {
  const [cos, sin] = [Math.cos(toRadians(solid.yaw)), Math.sin(toRadians(solid.yaw))].map(Math.abs);
  const [low, high] = [Math.min(solid.bottomBack, solid.bottomFront), Math.max(solid.topBack, solid.topFront)];
  return { solid, reachX: cos * solid.halfX + sin * solid.halfZ, reachZ: sin * solid.halfX + cos * solid.halfZ, low, high };
}

/// Стіна з ящиків висока вся: крізь її нижній ряд не зазирнути.
function findBase(thing: PlacedThing, others: readonly PlacedThing[], findFloor: (thing: PlacedThing) => number): number {
  const supports = others.filter((lower) => isRestingOn(thing, lower));
  if (!supports.length) return findFloor(thing);
  return Math.min(thing.low, ...supports.filter((lower) => !isPlatformFor(thing, lower)).map((lower) => findBase(lower, others, findFloor)));
}

const findTop = (thing: PlacedThing, others: readonly PlacedThing[]): number =>
  Math.max(thing.high, ...others.filter((upper) => isRestingOn(upper, thing) && !isPlatformFor(upper, thing)).map((upper) => findTop(upper, others)));

const isRestingOn = (upper: PlacedThing, lower: PlacedThing) =>
  upper.low > lower.low && upper.low >= (lower.low + lower.high) / 2 && upper.low <= lower.high + REST_GAP_MM &&
  Math.abs(upper.solid.at[0] - lower.solid.at[0]) < upper.reachX + lower.reachX && Math.abs(upper.solid.at[2] - lower.solid.at[2]) < upper.reachZ + lower.reachZ;

const isPlatformFor = (upper: PlacedThing, lower: PlacedThing) => lower.reachX >= upper.reachX + STANDING_ROOM_MM && lower.reachZ >= upper.reachZ + STANDING_ROOM_MM;

/// Брила над порожнечею — це поверх чи місток: донизу крізь неї не видно, тож рахуємо її від підлоги під нею.
function findFloorUnder(space: Pick<WorldSpace, "findRayHit" | "findWaterTop">, { solid, low }: PlacedThing, things: ReadonlyMap<string, unknown>): number {
  const floors = FOOT_SPOTS.map(([x, z]) => {
    const [spotX, , spotZ] = placeLocal(solid.at, solid.yaw, [x * solid.halfX, 0, z * solid.halfZ]);
    if (space.findWaterTop([spotX, low - REST_GAP_MM, spotZ]) !== null) return low;
    return space.findRayHit([spotX, low + 1, spotZ], [spotX, low - DROP_MM, spotZ], (id) => (things.has(id) ? -Infinity : Infinity), BLOCKS_MOVE)?.point[1] ?? low;
  });
  return Math.min(low, ...floors);
}
