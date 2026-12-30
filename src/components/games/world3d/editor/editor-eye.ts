import { findCaveFloorOnRay } from "@/rules/world3d/hollow";
import { Raycaster, Vector2, Vector3 } from "three";
import type { WorldNode } from "@/rules/world3d/nodes";
import { findNodeBox, type NodeBox } from "@/rules/world3d/edit/node-box";
import { rotateFlat, type Vec3Mm } from "@/rules/world3d/units";
import { toVec3Mm } from "../actors/actor-crew";
import type { WorldSession } from "../session/world-session";
import type { ScreenSpot } from "../session/world-picker";

export type NodePick = { id: string; openingId: string | null; point: Vec3Mm; share: number };
type Ray = { from: Vec3Mm; to: Vec3Mm };

const REACH_METERS = 400;
const MARK_PIXELS = 22;
const SURFACE_GAP_MM = 60;
const BIG_PLANT_MM = 2000;
/// Їхні тіла або порожні, або менші за вигляд: у них влучають коробкою.
const BOXED = new Set<WorldNode["kind"]>(["prop", "light", "ladder", "hatch", "water", "asset"]);
export const isMarked = (node: WorldNode) => node.kind === "zone" || node.kind === "cut" || node.kind === "light";

/// Погляд редактора: з точки екрана — у світ і назад. Зрізаного й схованого він, як і око, не бачить.
export class EditorEye {
  private readonly raycaster = new Raycaster();

  constructor(private readonly session: WorldSession) {}

  toScreen(point: Vec3Mm): (ScreenSpot & { depth: number }) | null {
    const { width, height } = this.session.context.readSize();
    const { camera } = this.session.stage.rig;
    const seen = new Vector3(point[0] / 1000, point[1] / 1000, point[2] / 1000).applyMatrix4(camera.matrixWorldInverse);
    if (seen.z > -0.1) return null;
    const depth = -seen.z;
    seen.applyMatrix4(camera.projectionMatrix);
    return { x: ((seen.x + 1) / 2) * width, y: ((1 - seen.y) / 2) * height, depth };
  }

  /// Чи дивиться майстер на стіну ззаду: тоді її «ліворуч» для нього праворуч.
  isSeenFromBack({ yaw }: WorldNode): boolean {
    const [rightX, , rightZ] = this.session.stage.rig.camera.matrixWorld.elements;
    const along = rotateFlat(1, 0, yaw);
    return rightX * along.x + rightZ * along.z < 0;
  }

  /// Точка на рівній площині: нею рисують план поверху, де ще нічого не стоїть.
  findOnPlane(spot: ScreenSpot, y: number): Vec3Mm | null {
    const { from, to } = this.aim(spot);
    const share = (y - from[1]) / (to[1] - from[1] || 1e-9);
    return share > 0 && share <= 1 ? cutRay({ from, to }, share, y) : null;
  }

  /// Вертикаль над точкою: нею тягнуть висоту.
  findHeight(spot: ScreenSpot, [x, , z]: Vec3Mm): number {
    const { from, to } = this.aim(spot);
    const [dx, dz] = [to[0] - from[0], to[2] - from[2]];
    const share = ((x - from[0]) * dx + (z - from[2]) * dz) / (dx * dx + dz * dz || 1);
    return from[1] + (to[1] - from[1]) * share;
  }

  findSurface(spot: ScreenSpot, ignored: ReadonlySet<string> = new Set()): Vec3Mm | null {
    const ray = this.look(spot);
    const { space, isCaveShown, world } = this.session.stage;
    /// shortcut: у відкритій печері ставиться лише на підлогу, не на речі в ній; коли забракне — кидати промінь крізь зняту кришку по самих речах.
    const caveFloor = isCaveShown ? findCaveFloorOnRay(world.land.hollowTiles, ray.from, ray.to) : null;
    if (caveFloor) return caveFloor;
    const hit = space.findRayHit(ray.from, ray.to, (id) => (ignored.has(id) ? -Infinity : this.findTop(id)));
    if (!hit) return null;
    const [x, y, z] = hit.point;
    const below = space.listSurfaces(x, z).filter((surface) => !ignored.has(surface.supportId) && surface.y <= y + SURFACE_GAP_MM).map((surface) => surface.y);
    return [Math.round(x), Math.round(below.length ? Math.max(...below) : y), Math.round(z)];
  }

  pick(spot: ScreenSpot, nodes: readonly WorldNode[]): NodePick | null {
    return this.findMark(spot, nodes) ?? this.listPicks(spot, nodes)[0] ?? null;
  }

  /// Усе вздовж променя від ближчого: Tab перебирає те, що за спиною першого.
  listPicks(spot: ScreenSpot, nodes: readonly WorldNode[]): NodePick[] {
    const ray = this.look(spot);
    const passed = new Set<string>();
    const picks: NodePick[] = [];
    for (let layer = 0; layer < 8; layer += 1) {
      const hit = this.session.stage.space.findRayHit(ray.from, ray.to, (id) => (passed.has(id) ? -Infinity : this.findTop(id)));
      if (!hit) break;
      passed.add(hit.supportId);
      picks.push({ id: hit.supportId, openingId: null, point: hit.point, share: hit.share });
    }
    for (const node of nodes) {
      if (node.kind === "wall") picks.push(...this.findOpenings(node, ray));
      if (!BOXED.has(node.kind) || this.findTop(node.id) <= node.at[1]) continue;
      const share = findBoxShare(shrinkCrown(node, findNodeBox(node)), ray);
      if (share !== null) picks.push({ id: node.id, openingId: null, point: cutRay(ray, share), share });
    }
    picks.sort((a, b) => a.share - b.share || Number(!!b.openingId) - Number(!!a.openingId));
    return picks.filter((pick, index) => picks.findIndex((other) => other.id === pick.id && other.openingId === pick.openingId) === index);
  }

  private findMark(spot: ScreenSpot, nodes: readonly WorldNode[]): NodePick | null {
    let best: NodePick | null = null;
    let bestAway = MARK_PIXELS;
    for (const node of nodes) {
      if (!isMarked(node)) continue;
      const { center } = findNodeBox(node);
      const at = this.toScreen(center);
      const away = at ? Math.hypot(at.x - spot.x, at.y - spot.y) : Infinity;
      if (away < bestAway) [best, bestAway] = [{ id: node.id, openingId: null, point: center, share: 0 }, away];
    }
    return best;
  }

  private findOpenings(wall: Extract<WorldNode, { kind: "wall" }>, ray: Ray): NodePick[] {
    const [start, end] = [ray.from, ray.to].map((point) => toLocal(point, wall.at, wall.yaw));
    const share = start[2] / (start[2] - end[2] || 1e-9);
    if (share <= 0 || share > 1) return [];
    const [x, y] = [start[0] + (end[0] - start[0]) * share, start[1] + (end[1] - start[1]) * share];
    if (y + wall.at[1] > this.findTop(wall.id)) return [];
    const reach = wall.size[2] / 2 / Math.max(1, Math.hypot(end[0] - start[0], end[1] - start[1], end[2] - start[2]));
    return wall.openings.filter((opening) => Math.abs(x - opening.at) <= opening.width / 2 && y >= opening.sill && y <= opening.sill + opening.height)
      .map(({ id }) => ({ id: wall.id, openingId: id, point: cutRay(ray, share), share: Math.max(0, share - reach * 1.5) }));
  }

  private readonly findTop = (id: string) => this.session.stage.cutaway.findTopLimit(id);

  /// Крізь зрізану породу. Площині й висоті скеля не заважає, тож вони беруть цілий промінь.
  private look(spot: ScreenSpot): Ray {
    const { from, to } = this.aim(spot);
    const { rock, world } = this.session.stage;
    return { from: rock.skip(from, to, world.ground), to };
  }

  private aim({ x, y }: ScreenSpot): Ray {
    const { width, height } = this.session.context.readSize();
    this.raycaster.setFromCamera(new Vector2((x / width) * 2 - 1, 1 - (y / height) * 2), this.session.stage.rig.camera);
    const { origin, direction } = this.raycaster.ray;
    return { from: toVec3Mm(origin), to: toVec3Mm(origin.clone().addScaledVector(direction, REACH_METERS)) };
  }
}

const cutRay = ({ from, to }: Ray, share: number, y?: number): Vec3Mm => [Math.round(from[0] + (to[0] - from[0]) * share), Math.round(y ?? from[1] + (to[1] - from[1]) * share), Math.round(from[2] + (to[2] - from[2]) * share)];

function toLocal(point: Vec3Mm, at: Vec3Mm, yaw: number): Vec3Mm {
  const flat = rotateFlat(point[0] - at[0], point[2] - at[2], -yaw);
  return [flat.x, point[1] - at[1], flat.z];
}

/// Крона широка й прозора: клік повз стовбур має діставати землю під деревом.
const shrinkCrown = (node: WorldNode, box: NodeBox): NodeBox => (node.kind === "prop" && box.size[1] > BIG_PLANT_MM ? { ...box, size: [box.size[0] * 0.55, box.size[1], box.size[2] * 0.55] } : box);

export function findBoxShare(box: NodeBox, { from, to }: Ray): number | null {
  const [start, end] = [toLocal(from, box.center, box.yaw), toLocal(to, box.center, box.yaw)];
  let [enter, leave] = [0, 1];
  for (const axis of [0, 1, 2] as const) {
    const way = end[axis] - start[axis];
    const half = Math.max(30, box.size[axis] / 2);
    if (Math.abs(way) < 1e-9) {
      if (Math.abs(start[axis]) > half) return null;
      continue;
    }
    const [one, two] = [(-half - start[axis]) / way, (half - start[axis]) / way];
    enter = Math.max(enter, Math.min(one, two));
    leave = Math.min(leave, Math.max(one, two));
  }
  return enter <= leave ? enter : null;
}
