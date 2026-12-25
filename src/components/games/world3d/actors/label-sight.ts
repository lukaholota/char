import type { Vector3 } from "three";
import { BLOCKS_SIGHT } from "@/rules/world3d/solids";
import type { Vec3Mm } from "@/rules/world3d/units";
import type { WorldStage } from "../world-stage";

export type SeenBody = { key: string; spot: Vector3; radius: number; height: number };
/// Рівень показуємо лише тоді, коли різниця більша за сходинку чи помост.
/// `feet` — видно груди чи голову, а ноги за стіною.
type Cover = "none" | "feet" | "all";
export type SeenLevel = "above" | "below" | null;
type SightStage = { space: Pick<WorldStage["space"], "findRayHit">; cutaway: Pick<WorldStage["cutaway"], "findTopLimit">; rock: Pick<WorldStage["rock"], "skip">; world: Pick<WorldStage["world"], "ground">; rig: { camera: { position: Vector3 }; now: { target: Vector3 } } };

/// Груди й голова: доки видно хоч щось одне, балка чи поруччя імʼя не ховають.
const HEIGHTS = [0.6, 0.92];
const FEET = 0.1;
const LEVEL_GAP = 1.8;
const TICK_MS = 50;
const BODIES_PER_TICK = 3;
/// Стільки перевірок поспіль мають сказати інакше, щоб табличка змінилась: на самій межі вона не блимає.
const ENOUGH = 2;

/// Кого закриває стіна чи поверх, які зараз справді видно. Перевіряємо по кілька фігур за раз і лише доки в кадрі щось міняється.
export class LabelSight {
  private readonly known = new Map<string, { cover: Cover; doubts: number }>();
  private queue: string[] = [];
  private checksLeft = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly stage: SightStage, private readonly listBodies: () => readonly SeenBody[], private readonly onChange: () => void) {}

  /// Кадр змінився: усіх треба перевірити стільки разів, щоб і сумніви встигли розвʼязатися.
  noticeFrame() {
    this.checksLeft = this.listBodies().length * (ENOUGH + 1);
    if (this.checksLeft) this.timer ??= setTimeout(this.check, TICK_MS);
  }

  isCovered(body: SeenBody): boolean {
    return this.recall(body) === "all";
  }

  hasHiddenFeet(body: SeenBody): boolean {
    return this.recall(body) !== "none";
  }

  findLevel({ spot }: SeenBody): SeenLevel {
    const gap = spot.y - this.stage.rig.now.target.y;
    return Math.abs(gap) < LEVEL_GAP ? null : gap > 0 ? "above" : "below";
  }

  dispose() {
    clearTimeout(this.timer);
  }

  private recall(body: SeenBody): Cover {
    const known = this.known.get(body.key) ?? { cover: this.findCover(body), doubts: 0 };
    this.known.set(body.key, known);
    return known.cover;
  }

  private readonly check = () => {
    const bodies = new Map(this.listBodies().map((body) => [body.key, body]));
    for (const key of this.known.keys()) if (!bodies.has(key)) this.known.delete(key);
    let isChanged = false;
    for (let count = Math.min(BODIES_PER_TICK, bodies.size); count > 0; count -= 1) {
      if (!this.queue.length) this.queue = [...bodies.keys()];
      const body = bodies.get(this.queue.shift()!);
      this.checksLeft -= 1;
      if (body && this.recheck(body)) isChanged = true;
    }
    this.timer = this.checksLeft > 0 && bodies.size ? setTimeout(this.check, TICK_MS) : undefined;
    if (isChanged) this.onChange();
  };

  private recheck(body: SeenBody): boolean {
    const known = this.known.get(body.key);
    if (!known) return false;
    const cover = this.findCover(body);
    known.doubts = cover === known.cover ? 0 : known.doubts + 1;
    if (known.doubts < ENOUGH) return false;
    Object.assign(known, { cover, doubts: 0 });
    return true;
  }

  private findCover({ spot, radius, height }: SeenBody): Cover {
    const isHidden = (share: number) => isPointCovered(this.stage, this.stage.rig.camera.position, spot.clone().setY(spot.y + height * share), radius);
    return HEIGHTS.every(isHidden) ? "all" : isHidden(FEET) ? "feet" : "none";
  }
}

/// Зрізане й напівпрозоре погляду не спиняє, як і дотику.
export function isPointCovered({ space, cutaway, rock, world }: Omit<SightStage, "rig">, eye: Vector3, point: Vector3, radius: number): boolean {
  const [from, to] = [eye, point].map(({ x, y, z }): Vec3Mm => [x * 1000, y * 1000, z * 1000]);
  const start = rock.skip(from, to, world.ground);
  /// Погляд уперся в сам зріз скелі: він непрозорий.
  if (start === to) return true;
  const hit = space.findRayHit(start, to, cutaway.findTopLimit, BLOCKS_SIGHT);
  return hit !== null && (1 - hit.share) * Math.hypot(to[0] - start[0], to[1] - start[1], to[2] - start[2]) > radius * 1000;
}
