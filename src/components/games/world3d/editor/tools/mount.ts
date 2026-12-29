import type { BlockNode, PropNode, SlabNode, WallNode, WorldNode } from "@/rules/world3d/nodes";
import { isRoofEnd } from "@/rules/world3d/edit/building";
import { findWallPlace, fitOpening } from "@/rules/world3d/edit/openings";
import { snapValue } from "@/rules/world3d/edit/snap";
import { cleanYaw } from "@/rules/world3d/edit/transform";
import type { NodeMarks } from "@/rules/world3d/edit/walls";
import { findPropScale, findPropSize } from "@/rules/world3d/prop-size";
import { findPropSpec, type PropModel } from "@/rules/world3d/props";
import { findDistanceMm, MM_PER_FOOT, placeLocal, rotateFlat, roundVec, toMm, type Vec3Mm } from "@/rules/world3d/units";
import type { ScreenSpot } from "../../session/world-picker";
import { JOIST, listJoists } from "../../floor-beams";
import { WOODS } from "../../surface-layers";
import { listFramePosts, POST_PROUD_MM } from "../../wall-site";
import type { WorldEditor } from "../world-editor";

export type Mount = { at: Vec3Mm; yaw: number; marks: NodeMarks };
/// back — від початку координат моделі до стіни (стіна завжди в бік +z), решта — скільки місця річ займає довкола нього.
type WallThing = { back: number; wide: number; below: number; above: number };

const WALL_BACKS: Partial<Record<PropModel, number>> = { wallShield: 50, wallTrophy: 220, lanternHook: 350, wallShelf: 91, pans: 91, toolRack: 76, dryHerbs: 76, fishingNet: 72, hangingSign: 450, tankardSign: 450 };
const WALL_LIGHTS: Partial<Record<string, WallThing>> = {
  lantern: { back: 350, wide: 240, below: 170, above: 690 },
  torch: { back: 130, wide: 160, below: 500, above: 300 },
};
/// Ці речі вішають на стійку фахверку, а не на тиньк між стійками.
const NAILED_TO_POST: readonly string[] = ["wallShield", "wallTrophy", "wallShelf", "lanternHook", "lantern"];
const POST_REACH_MM = 600;
/// Від точки підвісу до початку координат.
const LANTERN_DROP_MM = 360;
/// Ближче до торця чи верху точка лежить уже не на лиці стіни.
const FACE_SLACK_MM = 30;
const GRAB_REACH_MM = 1200;
const [HEADROOM_MM, HANG_REACH_MM, BEAM_REACH_MM, THIN_BEAM_MM] = [2000, 4600, 600, 800];

export const isWallThing = (node: WorldNode): boolean => !!findWallThing(node);

function findWallThing(node: WorldNode): WallThing | null {
  if (node.kind === "light") return WALL_LIGHTS[node.style] ?? null;
  const back = node.kind === "prop" && WALL_BACKS[node.model as PropModel];
  if (!back) return null;
  const [wide, above] = findPropSize(node);
  return { back: back * findPropScale(node)[2], wide, below: 0, above };
}

/// Полиця, вивіска чи смолоскип стають до того боку стіни, на який показали, і не затуляють вікон.
export function findWallMount(editor: WorldEditor, spot: ScreenSpot, node: WorldNode, isFree: boolean, ignored?: ReadonlySet<string>): Mount | null {
  const thing = findWallThing(node);
  const pick = thing && editor.eye.listPicks(spot, editor.shownNodes).find(({ id }) => !ignored?.has(id));
  const wall = pick && editor.findNode(pick.id);
  if (!thing || !pick || wall?.kind !== "wall") return null;
  const [, tall, thick] = wall.size;
  const { z } = rotateFlat(pick.point[0] - wall.at[0], pick.point[2] - wall.at[2], -wall.yaw);
  const high = thing.below + thing.above;
  if (Math.abs(z) < thick / 2 - FACE_SLACK_MM || high > tall) return null;
  const pointed = pick.point[1] - wall.at[1] - high / 2;
  const bottom = Math.max(0, Math.min(tall - high, isFree ? pointed : snapValue(pointed, MM_PER_FOOT / 2)));
  const place = findWallPlace(wall, pick.point);
  const findFree = (at: number) => findFreePlace(wall, thing.wide, bottom, high, at);
  const isFramed = wall.trim === "timber";
  const post = isFramed && !isFree && isNailedToPost(node) ? findNearPost(wall, place, findFree) : undefined;
  const along = post ?? findFree(isFree ? place : snapValue(place, toMm(editor.state.stepFeet) / 2));
  if (along === null) return null;
  const side = Math.sign(z);
  return {
    at: roundVec(placeLocal(wall.at, wall.yaw, [along, bottom + thing.below, side * (thick / 2 + thing.back + (isFramed ? POST_PROUD_MM : 0))])),
    yaw: cleanYaw(wall.yaw + (side > 0 ? 180 : 0)),
    marks: { ...(wall.group && { group: wall.group }), ...(wall.level && { level: wall.level }) },
  };
}

const isNailedToPost = (node: WorldNode) => NAILED_TO_POST.includes(node.kind === "prop" ? node.model : node.kind === "light" ? node.style : "");

/// Стійка коло вікна не годиться, якщо річ на ній затулить вікно.
const findNearPost = (wall: WallNode, place: number, findFree: (at: number) => number | null) =>
  listFramePosts(wall)
    .filter((post) => Math.abs(post - place) <= POST_REACH_MM && Math.abs((findFree(post) ?? Infinity) - post) < 2)
    .sort((a, b) => Math.abs(a - place) - Math.abs(b - place))[0];

/// На стіні ліхтар висить на гаку, і далі вони їздять разом.
export const buildHook = (light: WorldNode, id: string, marks: NodeMarks): PropNode[] =>
  light.kind === "light" && light.style === "lantern" ? [{ id, kind: "prop", model: "lanternHook", at: liftVec(light.at, LANTERN_DROP_MM), yaw: light.yaw, scale: 1, ...marks }] : [];

export function findHookMate(editor: WorldEditor, node: WorldNode): WorldNode | null {
  const isHook = node.kind === "prop" && node.model === "lanternHook";
  if (!isHook && !(node.kind === "light" && node.style === "lantern")) return null;
  const place = liftVec(node.at, isHook ? -LANTERN_DROP_MM : LANTERN_DROP_MM);
  return editor.document.nodes.find((other) => findDistanceMm(other.at, place) < 5 && (isHook ? other.kind === "light" : other.kind === "prop" && other.model === "lanternHook")) ?? null;
}

const liftVec = ([x, y, z]: Vec3Mm, by: number): Vec3Mm => [x, y + by, z];

/// Ліхтар на столі перед стіною на стіні не висить.
export function isOnWall(editor: WorldEditor, spot: ScreenSpot, node: WorldNode, ignored: ReadonlySet<string>): boolean {
  const mount = findWallMount(editor, spot, node, true, ignored);
  return !!mount && mount.yaw === node.yaw && findDistanceMm(mount.at, node.at) < GRAB_REACH_MM;
}

function findFreePlace(wall: WallNode, wide: number, bottom: number, high: number, at: number): number | null {
  const openings = wall.openings.filter(({ sill, height }) => sill < bottom + high && sill + height > bottom);
  const place = fitOpening({ size: wall.size, openings }, { id: "", kind: "window", at, width: wide, height: high, sill: bottom });
  return place && place.width >= Math.floor(wide) ? place.at : null;
}

/// Люстра й ліхтар висять під балкою чи стелею над тим місцем, куди показали; просто неба — null.
export function findHangingPlace(editor: WorldEditor, node: WorldNode, [x, y, z]: Vec3Mm): Vec3Mm | null {
  const drop = findHangingDrop(node);
  if (!drop) return null;
  const { space } = editor.session.stage;
  const hooks = editor.document.nodes.flatMap((holder) => {
    if (holder.kind !== "slab" && !isBeam(holder)) return [];
    const bottom = holder.kind === "slab" ? holder.at[1] - holder.size[1] : holder.at[1];
    const isPointed = y > bottom && y <= holder.at[1] + holder.size[1];
    const floor = isPointed && isBeam(holder) ? space.listSurfaces(x, z).find((surface) => surface.y < bottom - HEADROOM_MM)?.y : y;
    if (floor === undefined || bottom < floor + HEADROOM_MM || bottom > floor + HANG_REACH_MM) return [];
    const local = rotateFlat(x - holder.at[0], z - holder.at[2], -holder.yaw);
    const hook = holder.kind === "slab" ? findCeilingHook(holder, local) : findBeamHook(holder, local);
    return hook ? [placeLocal([holder.at[0], bottom, holder.at[2]], holder.yaw, hook)] : [];
  });
  const [hook] = hooks.sort((a, b) => a[1] - b[1]);
  return hook ? roundVec([hook[0], hook[1] - drop, hook[2]]) : null;
}

function findHangingDrop(node: WorldNode): number {
  if (node.kind === "light") return node.style === "lantern" ? LANTERN_DROP_MM : 0;
  return node.kind === "prop" && node.model === "chandelier" ? (findPropSpec(node.model)?.size[1] ?? 0) * node.scale : 0;
}

const isBeam = (node: WorldNode): node is BlockNode => node.kind === "block" && node.shape === "box" && !isRoofEnd(node);

/// Під деревʼяною стелею — на найближчій балці, а не між ними.
function findCeilingHook(slab: SlabNode, { x, z }: { x: number; z: number }): Vec3Mm | null {
  const hasJoists = WOODS.includes(slab.material) && !slab.isRound;
  const across = hasJoists ? listJoists(slab).reduce((best, joist) => (Math.abs(joist - z) < Math.abs(best - z) ? joist : best)) : z;
  if (Math.abs(x) > slab.size[0] / 2 || Math.abs(z) > slab.size[2] / 2) return null;
  if (slab.holes.some((hole) => Math.abs(x - hole.x) < hole.w / 2 && Math.abs(across - hole.z) < hole.d / 2)) return null;
  return [x, hasJoists ? -JOIST.high : 0, across];
}

function findBeamHook({ size: [width, , depth] }: BlockNode, { x, z }: { x: number; z: number }): Vec3Mm | null {
  const settle = (value: number, side: number) => (side < THIN_BEAM_MM ? 0 : Math.max(-side / 2 + 100, Math.min(side / 2 - 100, value)));
  const [hookX, hookZ] = [settle(x, width), settle(z, depth)];
  return Math.hypot(hookX - x, hookZ - z) <= BEAM_REACH_MM ? [hookX, 0, hookZ] : null;
}
