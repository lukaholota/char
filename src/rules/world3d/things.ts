import { buildOpeningKey, isCurtainDrawn, isHatchOpen, isLightOn, type LightNode, type PropNode, type WallNode, type WallOpening, type WorldNode, type WorldRuntime } from "./nodes";
import { isRevealed } from "./projection";
import { findPropSize } from "./prop-size";
import { findFlatDistanceMm, placeLocal, rotateFlat, type Vec3Mm } from "./units";

export type ThingState = "open" | "closed" | "barred" | "on" | "off" | "ready";
/// Усе, чого можна торкнутися у світі: двері, вікна, ляди, світло та важелі.
export type WorldThing = {
  key: string; nodeId: string; kind: "door" | "window" | "hatch" | "light" | "lever"; name: string; at: Vec3Mm; yaw: number;
  width: number; height: number; depth: number; state: ThingState; /** Гравці ще не бачать. */ isSecret: boolean;
  /** Є лише у вікна зі шторою. */ isCurtained?: boolean;
};

export const THING_REACH_MM = 2600;
/// Ліхтар під стелею гасять, підскочивши; двері й вікна так не відчиняють.
const LIGHT_RISE_MM = 3200;
const LIGHT_TOUCH_MM = 320;
const HEARTH_TOUCH_MM = 650;
const OPENING_NAMES = { door: "Двері", window: "Вікно" } as const;
/// Крізь відчинене видно, куди йти, тож ловить дотик лише рамка.
const OPEN_FRAME_SHARE = 0.2;

export function listWorldThings(nodes: readonly WorldNode[], runtime: WorldRuntime): WorldThing[] {
  return nodes.flatMap((node): WorldThing[] => {
    if (node.kind === "wall") return node.openings.flatMap((opening) => (opening.kind === "arch" ? [] : [describeOpening(node, opening, opening.kind, runtime)]));
    if (node.kind === "light") return [describeLight(node, runtime)];
    if (node.kind === "prop" && node.pulls) return [describeLever(node, runtime)];
    if (node.kind !== "hatch") return [];
    const state = runtime.openings[node.id] ?? (node.isBarred ? "barred" : isHatchOpen(node, runtime) ? "open" : "closed");
    return [{ key: node.id, nodeId: node.id, kind: "hatch", name: node.name ?? "Ляда", at: node.at, yaw: node.yaw, width: node.size[0], height: node.size[1], depth: node.size[2], state, isSecret: isStillSecret(node, node.id, runtime) }];
  });
}

const isStillSecret = (thing: { isSecret?: true }, key: string, runtime: WorldRuntime) => thing.isSecret === true && !isRevealed(key, runtime);

function describeOpening(wall: WallNode, opening: WallOpening, kind: "door" | "window", runtime: WorldRuntime): WorldThing {
  const key = buildOpeningKey(wall.id, opening.id);
  const state = runtime.openings[key] ?? (opening.isBarred ? "barred" : opening.isOpen ? "open" : "closed");
  return {
    key, nodeId: wall.id, kind, name: OPENING_NAMES[kind], at: placeLocal(wall.at, wall.yaw, [opening.at, opening.sill, 0]), yaw: wall.yaw,
    width: opening.width, height: opening.height, depth: wall.size[2], state, isSecret: isStillSecret(opening, key, runtime),
    ...(kind === "window" && opening.hasCurtain ? { isCurtained: isCurtainDrawn(wall, opening, runtime) } : {}),
  };
}

export const LIGHT_STYLE_NAMES: Record<LightNode["style"], string> = { lantern: "Ліхтар", torch: "Смолоскип", candle: "Свічка", hearth: "Вогнище", crystal: "Кристал", bare: "Світло" };

function describeLight(node: LightNode, runtime: WorldRuntime): WorldThing {
  const size = (node.style === "hearth" ? HEARTH_TOUCH_MM : LIGHT_TOUCH_MM) * 2;
  return { key: node.id, nodeId: node.id, kind: "light", name: node.name ?? LIGHT_STYLE_NAMES[node.style], at: node.at, yaw: 0, width: size, height: size, depth: size, state: isLightOn(node, runtime) ? "on" : "off", isSecret: isStillSecret(node, node.id, runtime) };
}

function describeLever(node: PropNode, runtime: WorldRuntime): WorldThing {
  const [x, y, z] = node.at;
  const [width, height, depth] = findPropSize(node);
  const touch = Math.max(LIGHT_TOUCH_MM * 2, Math.min(width, height, depth));
  return { key: node.id, nodeId: node.id, kind: "lever", name: node.name ?? "Важіль", at: [x, y + height / 2, z], yaw: node.yaw, width: touch, height: touch, depth: touch, state: "ready", isSecret: isStillSecret(node, node.id, runtime) };
}

const isBall = (kind: WorldThing["kind"]) => kind === "light" || kind === "lever";

/// Та сама межа, за якою сервер відмовляє «Підійдіть ближче».
export const isThingInReach = ({ kind, at, width }: Pick<WorldThing, "kind" | "at" | "width">, from: Vec3Mm) =>
  findFlatDistanceMm(from, at) <= THING_REACH_MM + (isBall(kind) ? 0 : width / 2) && from[1] - at[1] <= THING_REACH_MM && at[1] - from[1] <= (kind === "light" ? LIGHT_RISE_MM : THING_REACH_MM);

export function findThingOnRay(things: readonly WorldThing[], from: Vec3Mm, to: Vec3Mm, findTopLimit: (key: string) => number = () => Infinity): { thing: WorldThing; share: number } | null {
  let nearest: { thing: WorldThing; share: number } | null = null;
  for (const thing of things) {
    const share = isBall(thing.kind) ? crossBall(thing, from, to) : thing.kind === "hatch" ? crossHatch(thing, from, to) : crossOpening(thing, from, to);
    if (share === null || (nearest && nearest.share <= share)) continue;
    if (from[1] + (to[1] - from[1]) * share > findTopLimit(thing.key)) continue;
    nearest = { thing, share };
  }
  return nearest;
}

function toThing(thing: WorldThing, point: Vec3Mm): Vec3Mm {
  const flat = rotateFlat(point[0] - thing.at[0], point[2] - thing.at[2], -thing.yaw);
  return [flat.x, point[1] - thing.at[1], flat.z];
}

function crossPlane(from: Vec3Mm, to: Vec3Mm, axis: 1 | 2): { share: number; at: Vec3Mm } | null {
  const run = to[axis] - from[axis];
  const share = run === 0 ? -1 : -from[axis] / run;
  return share < 0 || share > 1 ? null : { share, at: [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share, from[2] + (to[2] - from[2]) * share] };
}

function crossOpening(thing: WorldThing, from: Vec3Mm, to: Vec3Mm): number | null {
  const [start, end] = [toThing(thing, from), toThing(thing, to)];
  const front = (Math.sign(start[2]) * thing.depth) / 2;
  const cross = crossPlane([start[0], start[1], start[2] - front], [end[0], end[1], end[2] - front], 2);
  if (!cross || Math.abs(cross.at[0]) > thing.width / 2 || cross.at[1] < 0 || cross.at[1] > thing.height) return null;
  const frame = Math.min(thing.width * OPEN_FRAME_SHARE, 250);
  if (thing.state === "open" && thing.width / 2 - Math.abs(cross.at[0]) > frame && thing.height - cross.at[1] > frame) return null;
  return cross.share;
}

function crossHatch(thing: WorldThing, from: Vec3Mm, to: Vec3Mm): number | null {
  const cross = crossPlane(toThing(thing, from), toThing(thing, to), 1);
  if (!cross) return null;
  const [gapX, gapZ] = [thing.width / 2 - Math.abs(cross.at[0]), thing.depth / 2 - Math.abs(cross.at[2])];
  if (gapX < 0 || gapZ < 0) return null;
  return thing.state === "open" && Math.min(gapX, gapZ) > Math.min(thing.width, thing.depth) * OPEN_FRAME_SHARE ? null : cross.share;
}

function crossBall(thing: WorldThing, from: Vec3Mm, to: Vec3Mm): number | null {
  const way = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const gap = [thing.at[0] - from[0], thing.at[1] - from[1], thing.at[2] - from[2]];
  const length = way[0] ** 2 + way[1] ** 2 + way[2] ** 2;
  const share = length === 0 ? 0 : Math.min(1, Math.max(0, (gap[0] * way[0] + gap[1] * way[1] + gap[2] * way[2]) / length));
  return Math.hypot(gap[0] - way[0] * share, gap[1] - way[1] * share, gap[2] - way[2] * share) <= thing.width / 2 ? share : null;
}
