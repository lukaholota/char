import { Vector3, type PerspectiveCamera } from "three";
import type { LightNode } from "@/rules/world3d/nodes";

/// open — місце перед плямою, з якого її видно: саму точку на стіні сітка світла знає лише до клітинки.
/// holder — вузол, на якому лежить пляма (для полумʼя — сама лампа): схований вузол плями не показує.
export type Probe = { at: Vector3; open: Vector3; worth: number; holder: string };
/// Скільки метрів від точки до точки вільні від стін.
export type FindClear = (from: Vector3, to: Vector3) => number;
/// findClear бачить те, що гравець: зрізаний дах погляду не спиняє.
export type LampView = { camera: PerspectiveCamera; target?: Vector3; findClear: FindClear; findTopLimit?: (id: string) => number };
export type FindHolder = (from: Vector3, to: Vector3) => string | undefined;

/// Видиме полумʼя без світла довкола — перше, що помічає око.
const FLAME_WORTH = 3;
/// Ліхтар загоряється ще за краєм кадру, тож поворот камери застає його вже ввімкненим.
const EDGE = { full: 1.1, none: 1.7 };
/// Ввімкнений гасне пізніше, ніж загорівся б: хитання погляду на краю не міняє набору.
const HELD_EDGE = { full: 1.1, none: 2.1 };
/// Де починається стіна, сітка світла знає лише до клітинки.
const WALL_SLACK = 0.6;
const CUT_SLACK_MM = 100;
const STEPS = [-1, 0, 1];
const WAYS = STEPS.flatMap((x) => STEPS.flatMap((y) => STEPS.map((z) => new Vector3(x, y, z)))).filter((way) => way.lengthSq()).map((way) => way.normalize());

/// Плями, які ліхтар кладе на стіни й підлогу; перша точка — саме полумʼя.
export function probeLamp({ id, at, power, reach }: { id: string; at: Vector3; power: number; reach: number }, findClear: FindClear, findHolder?: FindHolder): Probe[] {
  const spots = WAYS.flatMap((way) => {
    const far = findClear(at, at.clone().addScaledVector(way, reach));
    if (far >= reach) return [];
    return { at: at.clone().addScaledVector(way, far), open: at.clone().addScaledVector(way, Math.max(0, far - WALL_SLACK)), holder: findHolder?.(at, at.clone().addScaledVector(way, far + WALL_SLACK)) ?? id, worth: (power / WAYS.length) * Math.max(0.5, far) ** 0.65 * (1 - (far / reach) ** 4) ** 2 };
  });
  return [{ at, open: at, holder: id, worth: (power / WAYS.length) * FLAME_WORTH }, ...spots];
}

/// Стільки ламп поруч мають власний запис про стіни: стільки ж їх світить водночас без тіней.
export const WALL_LAYERS = 3;

/// Лампам, чиє світло перетинається, даємо різні шари, а далеким — той самий. Враховуємо й погашені: шар лампи не міняється, коли поруч щось вмикають.
export function pickWallLayers(lights: readonly LightNode[]): Map<string, number> {
  const [layers, placed] = [new Map<string, number>(), [] as LightNode[]];
  for (const light of [...lights].sort((a, b) => b.power - a.power)) {
    const shared = new Array<number>(WALL_LAYERS).fill(0);
    for (const other of placed) shared[layers.get(other.id)!] += other.power * Math.max(0, 1 - Math.hypot(...light.at.map((value, axis) => value - other.at[axis])) / (light.reach + other.reach));
    layers.set(light.id, shared.indexOf(Math.min(...shared)));
    placed.push(light);
  }
  return layers;
}

/// Світло двох ламп, ближчих за цю відстань, здебільшого лягає в те саме місце.
const SHARED_METERS = 4;
export const findOwnShare = (at: Vector3, other: Vector3) => Math.min(1, at.distanceTo(other) / SHARED_METERS);

/// Найпомітніші лампи без повторів: сусідка вже обраної важить тим менше, що ближче висить.
export function pickSpread<T extends { at: Vector3 }>(lamps: readonly T[], limit: number, findClaim: (lamp: T) => number): T[] {
  const waiting = lamps.map((lamp) => ({ lamp, claim: findClaim(lamp) }));
  const chosen: T[] = [];
  while (waiting.length && chosen.length < limit) {
    const best = waiting.reduce((first, { claim }, index) => (claim > waiting[first].claim ? index : first), 0);
    const [{ lamp }] = waiting.splice(best, 1);
    chosen.push(lamp);
    for (const other of waiting) other.claim *= findOwnShare(other.lamp.at, lamp.at);
  }
  return chosen;
}

/// Розріз сховав цю точку вузла разом із поверхом.
export const isCutAway = (at: Vector3, id: string, { findTopLimit }: LampView) => findTopLimit !== undefined && at.y * 1000 > findTopLimit(id) + CUT_SLACK_MM;

/// Внесок плями в кадр: чи видно її і яка вона завбільшки на екрані.
export function rateProbe(probe: Probe, view: LampView, isHeld = false): number {
  if (isCutAway(probe.at, probe.holder, view)) return 0;
  const [{ at, open, worth }, { camera, findClear }] = [probe, view];
  const shown = findShown(at, camera, isHeld ? HELD_EDGE : EDGE);
  const far = at.distanceTo(camera.position);
  return shown && findClear(camera.position, open) >= open.distanceTo(camera.position) - 0.5 ? (worth * shown) / Math.max(1, far * far) : 0;
}

function findShown(at: Vector3, camera: PerspectiveCamera, edge: typeof EDGE): number {
  const local = at.clone().applyMatrix4(camera.matrixWorldInverse);
  if (local.z >= 0) return 0;
  const { x, y } = local.applyMatrix4(camera.projectionMatrix);
  return Math.min(1, Math.max(0, (edge.none - Math.max(Math.abs(x), Math.abs(y))) / (edge.none - edge.full)));
}
