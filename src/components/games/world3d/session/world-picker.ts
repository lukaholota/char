import { Box3, Line3, Ray, Raycaster, Vector2, Vector3 } from "three";
import type { LadderNode } from "@/rules/world3d/nodes";
import { findThingOnRay, type WorldThing } from "@/rules/world3d/things";
import type { RayHit } from "@/rules/world3d/space";
import { BLOCKS_MOVE } from "@/rules/world3d/solids";
import { rotateFlat, type Vec3Mm } from "@/rules/world3d/units";
import { toVec3Mm, type ActorCrew, type CrewActor } from "../actors/actor-crew";
import type { WorldStage } from "../world-stage";

/// isAdditive — Shift, Ctrl чи Cmd: додати до вибраного, а не замінити.
export type ScreenSpot = { x: number; y: number; isAdditive?: boolean };
/// gapPx — як далеко від дотику на екрані стоїть вісь фігури.
export type Picked = { kind: "actor"; key: string; share: number; gapPx: number } | { kind: "thing"; thing: WorldThing; share: number } | { kind: "ground"; at: Vec3Mm; share: number; ladder?: LadderNode };

const REACH_METERS = 170;
const GROUND_REACH_MM = 500;
const GROUND_LAYERS = 6;
const SEAM_MM = 60;
const FOOT_GAP_MM = 600;
/// Точка дотику через похибку числа буває і в самій стіні, а звідти будь-який промінь «закритий».
const OFF_WALL_MM = 2;
/// Центр зони стоїть перед поверхнею, а не в ній: інакше та сама підлога закрила б усе довкола.
const POINT_GAP_MM = 40;
/// Фігурку легше влучити, ніж її тінь: палець товстіший за курсор.
const ACTOR_MARGIN = 0.12;

/// Що під курсором. Зрізаний дах і сховані поверхи променя не зупиняють: вибір збігається з кадром.
export class WorldPicker {
  private readonly raycaster = new Raycaster();

  constructor(private readonly stage: WorldStage, private readonly crew: ActorCrew, private readonly listThings: () => readonly WorldThing[]) {}

  /// Усі варіанти вздовж променя від ближчого: для «вище / нижче» й довгого дотику.
  listAll(spot: ScreenSpot, size: { width: number; height: number }): Picked[] {
    const [from, to] = this.aim(spot, size);
    const thing = findThingOnRay(this.listThings(), from, to, this.stage.cutaway.findTopLimit);
    const wall = this.stage.space.findRayHit(from, to, this.stage.cutaway.findTopLimit)?.share ?? 1;
    /// Учасник за стіною лишається доступним, лише якщо стіна його не закриває.
    const actors = this.findActors(spot, size, from, to).filter(({ share }) => share <= wall + 0.004);
    /// Скриня впирається у власну стінку, а річ лежить на підлозі: торкаються їх, а не поверхні під ними.
    const things: Picked[] = thing && thing.share <= wall + 0.006 ? [{ kind: "thing", thing: thing.thing, share: Math.min(thing.share, wall) }] : [];
    return [...actors, ...things, ...this.findLadders(from, to, wall), ...this.findGrounds(from, to)].sort((left, right) => left.share - right.share);
  }

  findGround(spot: ScreenSpot, size: { width: number; height: number }): Vec3Mm | null {
    const [from, to] = this.aim(spot, size);
    return this.findGrounds(from, to)[0]?.at ?? null;
  }

  /// Точка в повітрі чи на стіні: центр заклинання не мусить стояти на підлозі.
  findPoint(spot: ScreenSpot, size: { width: number; height: number }): Vec3Mm | null {
    const [from, to] = this.aim(spot, size);
    const hit = this.stage.space.findRayHit(from, to, this.stage.cutaway.findTopLimit);
    if (!hit) return null;
    const back = POINT_GAP_MM / Math.max(1, Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]));
    return [Math.round(hit.point[0] - (to[0] - from[0]) * back), Math.round(hit.point[1] - (to[1] - from[1]) * back), Math.round(hit.point[2] - (to[2] - from[2]) * back)];
  }

  private aim({ x, y }: ScreenSpot, { width, height }: { width: number; height: number }): [Vec3Mm, Vec3Mm] {
    this.raycaster.setFromCamera(new Vector2((x / width) * 2 - 1, 1 - (y / height) * 2), this.stage.rig.camera);
    const { origin, direction } = this.raycaster.ray;
    const [from, to] = [toVec3Mm(origin), toVec3Mm(origin.clone().addScaledVector(direction, REACH_METERS))];
    return [this.stage.rock.skip(from, to, this.stage.world.ground), to];
  }

  private findActors(spot: ScreenSpot, size: { width: number; height: number }, from: Vec3Mm, to: Vec3Mm): Extract<Picked, { kind: "actor" }>[] {
    const [start, way] = [new Vector3(...from).divideScalar(1000), new Vector3(to[0] - from[0], to[1] - from[1], to[2] - from[2]).divideScalar(1000)];
    return this.crew.list().flatMap((actor) => {
      if (!actor.place.visible) return [];
      const share = findCylinderShare(start, way, actor.spot, actor.radius + ACTOR_MARGIN, actor.figure.height + ACTOR_MARGIN);
      return share === null ? [] : [{ kind: "actor" as const, key: actor.key, share, gapPx: this.findGapPx(spot, size, actor) }];
    });
  }

  /// Драбина тонка й не твердь: без цього промінь іде крізь неї в стіну за нею.
  private findLadders(from: Vec3Mm, to: Vec3Mm, wall: number): Picked[] {
    return this.stage.space.ladders.flatMap((ladder) => {
      const share = findLadderShare(ladder, from, to);
      const isShown = share !== null && share <= wall + 0.006 && from[1] + (to[1] - from[1]) * share <= this.stage.cutaway.findTopLimit(ladder.id);
      return isShown ? [{ kind: "ground" as const, at: ladder.at, share, ladder }] : [];
    });
  }

  private findGapPx({ x, y }: ScreenSpot, { width, height }: { width: number; height: number }, { spot, figure }: CrewActor): number {
    const [foot, top] = [0, figure.height].map((lift) => {
      const seen = new Vector3(spot.x, spot.y + lift, spot.z).project(this.stage.rig.camera);
      return new Vector3(((seen.x + 1) / 2) * width, ((1 - seen.y) / 2) * height, 0);
    });
    const touch = new Vector3(x, y, 0);
    return new Line3(foot, top).closestPointToPoint(touch, true, new Vector3()).distanceTo(touch);
  }

  private findGrounds(from: Vec3Mm, to: Vec3Mm): Extract<Picked, { kind: "ground" }>[] {
    const passed = new Set<string>();
    const found: Extract<Picked, { kind: "ground" }>[] = [];
    for (let layer = 0; layer < GROUND_LAYERS; layer += 1) {
      const hit = this.stage.space.findRayHit(from, to, (id) => (passed.has(id) ? -Infinity : this.stage.cutaway.findTopLimit(id)));
      if (!hit) break;
      passed.add(hit.supportId);
      const surface = this.stage.space.findSurfaceNear(hit.point, GROUND_REACH_MM);
      const isSide = !surface || (surface.supportId === hit.supportId && Math.abs(surface.y - hit.point[1]) > SEAM_MM);
      const at = isSide ? this.findFoot(from, hit) : ([hit.point[0], surface.y, hit.point[2]] satisfies Vec3Mm);
      if (at) found.push({ kind: "ground", at: [Math.round(at[0]), Math.round(at[1]), Math.round(at[2])], share: hit.share });
    }
    return found;
  }

  /// Дотик до боку стіни означає «підійди до неї», а не «вилізь на її верх».
  private findFoot(from: Vec3Mm, { point: [x, y, z], supportId }: RayHit): Vec3Mm | null {
    const away = Math.hypot(from[0] - x, from[2] - z);
    if (away < 1) return null;
    const stepBack = (gap: number): Vec3Mm => [x + ((from[0] - x) / away) * gap, y, z + ((from[2] - z) / away) * gap];
    const [footX, , footZ] = stepBack(FOOT_GAP_MM);
    const heights = this.stage.space.listSurfaces(footX, footZ).filter((surface) => surface.supportId !== supportId && surface.y <= y + SEAM_MM).map((surface) => surface.y);
    /// Річ під стіною, торкнута з-за стіни: місце перед нею було б у самій стіні.
    if (!this.stage.space.isRayClear(stepBack(OFF_WALL_MM), [footX, y, footZ], BLOCKS_MOVE)) return null;
    return heights.length ? [footX, Math.max(...heights), footZ] : null;
  }
}

const LADDER_PAD_MM = 150;

function findLadderShare({ at, yaw, size: [width, height, depth] }: LadderNode, from: Vec3Mm, to: Vec3Mm): number | null {
  const [start, end] = [from, to].map(([x, y, z]) => {
    const flat = rotateFlat(x - at[0], z - at[2], -yaw);
    return new Vector3(flat.x, y - at[1], flat.z);
  });
  const [halfWidth, halfDepth] = [width / 2 + LADDER_PAD_MM, depth / 2 + LADDER_PAD_MM];
  const length = start.distanceTo(end);
  const hit = new Ray(start, end.clone().sub(start).normalize()).intersectBox(new Box3(new Vector3(-halfWidth, 0, -halfDepth), new Vector3(halfWidth, height, halfDepth)), new Vector3());
  return hit && start.distanceTo(hit) <= length ? start.distanceTo(hit) / length : null;
}

/// Частка променя до вертикального циліндра учасника або null, якщо промах.
export function findCylinderShare(start: Vector3, way: Vector3, foot: Vector3, radius: number, height: number): number | null {
  const [dx, dz] = [start.x - foot.x, start.z - foot.z];
  const a = way.x * way.x + way.z * way.z;
  if (a < 1e-9) return null;
  const b = dx * way.x + dz * way.z;
  const inside = b * b - a * (dx * dx + dz * dz - radius * radius);
  if (inside < 0) return null;
  const [enter, leave] = [(-b - Math.sqrt(inside)) / a, (-b + Math.sqrt(inside)) / a];
  if (leave < 0 || enter > 1) return null;
  const heights = [start.y + way.y * Math.max(0, enter), start.y + way.y * Math.min(1, leave)];
  if (Math.max(...heights) < foot.y || Math.min(...heights) > foot.y + height) return null;
  const top = foot.y + height;
  return heights[0] > top && way.y !== 0 ? (top - start.y) / way.y : Math.max(0, enter);
}
