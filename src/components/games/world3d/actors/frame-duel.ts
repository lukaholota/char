import { Vector3, type PerspectiveCamera } from "three";
import type { MapTargeting } from "@/lib/components/game/map-targeting";
import { isSameTarget } from "@/rules/map-target-picks";
import type { WorldContext } from "../session/world-extension";
import { findRollerKey } from "../staging/target-cycle";
import type { CrewActor } from "./actor-crew";
import { isPointCovered } from "./label-sight";
import { findFreeArea } from "./label-walls";
import type { Rect } from "./label-slots";

const MARGIN_PX = 16;
const ATTEMPTS = 6;
const COVERED_SHARE = 0.5;
const TURNS = [30, -30, 60, -60, 90, -90].map((degrees) => (degrees * Math.PI) / 180);
/// Груди й голова: ноги за низькою стіною показові удару не вадять.
const SEEN_SHARES = [0.6, 0.92];
const UP = new Vector3(0, 1, 0);
/// Кого цей кидок уже показав: камеру, яку людина потім повернула сама, той самий вибір удруге не чіпає.
const shownTargets = new WeakMap<object, string>();

type Duel = Pick<WorldContext, "stage" | "overlay" | "crew" | "navigator" | "findOwnKey" | "wake">;

/// Щойно ціль обрано, вона й той, хто кидає, мають бути поза панелями й не закривати одне одного. Кого й так видно, заради того камера не рушає.
export function frameDuel(context: Duel, targeting: MapTargeting) {
  const { roller, target } = findDuelists(context, targeting);
  const bodies = [roller, target].flatMap((actor) => (actor ? [toBody(actor)] : []));
  if (!bodies.length || context.navigator.mode === "eyes") return;
  frameBodies(context, bodies.map(({ spot, height }) => ({ spot, height })));
  if (roller && target && noticeTarget(targeting, target.key)) stepAside(context, toBody(roller), toBody(target));
  context.wake();
}

/// `radius` дає прямокутнику ширину; без нього міряємо лише вісь фігури.
type FramedBody = { spot: Vector3; height: number; radius?: number };
type Body = Required<FramedBody>;
const toBody = ({ spot, radius, figure }: CrewActor): Body => ({ spot, radius, height: figure.height });

/// true — ціль для цього кидка нова.
function noticeTarget(targeting: MapTargeting, key: string): boolean {
  const action = "roll" in targeting ? targeting.roll : targeting.blessing;
  if (shownTargets.get(action) === key) return false;
  shownTargets.set(action, key);
  return true;
}

/// Ціль стала між камерою й тим, хто кидає: обходимо обох на найменший кут, з якого видно кожного.
/// shortcut: стіну, яку розріз опустив би вже після повороту, вважаємо глухою; переробити, коли розріз умітиме відповідати про ще не зайняту точку погляду.
function stepAside(context: Duel, roller: Body, target: Body) {
  const { stage, overlay, navigator } = context;
  const { rig } = stage;
  if (!isBehind(roller, target, aimCamera(rig), overlay)) return;
  const before = { ...rig.want, target: rig.want.target.clone() };
  const centre = navigator.mode === "follow" ? before.target : roller.spot.clone().lerp(target.spot, 0.5);
  for (const turn of TURNS) {
    rig.look({ ...before, target: before.target.clone().sub(centre).applyAxisAngle(UP, turn).add(centre), yaw: before.yaw + turn });
    frameBodies(context, [roller, target].map(({ spot, height }) => ({ spot, height })));
    const camera = aimCamera(rig);
    if (!isBehind(roller, target, camera, overlay) && [roller, target].every((body) => isInSight(stage, camera.position, body))) return;
  }
  rig.look(before);
}

function isBehind(body: Body, front: Body, camera: PerspectiveCamera, overlay: HTMLElement): boolean {
  if (front.spot.distanceTo(camera.position) >= body.spot.distanceTo(camera.position)) return false;
  const [hidden, cover] = [body, front].map((one) => findBox([one], camera, overlay));
  const width = Math.min(hidden.right, cover.right) - Math.max(hidden.left, cover.left);
  const height = Math.min(hidden.bottom, cover.bottom) - Math.max(hidden.top, cover.top);
  return Math.max(0, width) * Math.max(0, height) > COVERED_SHARE * (hidden.right - hidden.left) * (hidden.bottom - hidden.top);
}

const isInSight = (stage: Duel["stage"], eye: Vector3, { spot, height, radius }: Body) =>
  SEEN_SHARES.every((share) => !isPointCovered(stage, eye, spot.clone().setY(spot.y + height * share), radius));

/// Відсуває камеру й зсуває кадр рівно настільки, щоб кожна фігура стояла поза панелями на весь зріст.
export function frameBodies({ stage, overlay, navigator }: Pick<Duel, "stage" | "overlay" | "navigator">, bodies: readonly FramedBody[]) {
  /// Камера ще їде, а зсув рахуємо так, ніби вона вже стала: інакше після повороту «праворуч» було б старе.
  const rig: Rig = Object.assign(Object.create(stage.rig), { now: stage.rig.want });
  const free = shrink(findFreeArea(overlay));
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const box = findBox(bodies, aimCamera(rig), overlay);
    const excess = Math.max((box.right - box.left) / (free.right - free.left), (box.bottom - box.top) / (free.bottom - free.top));
    const [right, down] = [findShift(box.left, box.right, free.left, free.right), findShift(box.top, box.bottom, free.top, free.bottom)];
    if (!right && !down) break;
    if (excess > 1 || navigator.mode === "follow") rig.zoom(Math.max(1.1, excess));
    else rig.pan(right, down, overlay.clientHeight);
  }
}

function findDuelists({ crew, findOwnKey }: Duel, targeting: MapTargeting): { roller?: CrewActor; target?: CrewActor } {
  const pick = targeting.picks.at(-1);
  if (!pick) return {};
  const rollerKey = findRollerKey("roll" in targeting ? targeting.roll : null, findOwnKey());
  const actors = crew.list();
  return {
    roller: actors.find(({ key }) => key === rollerKey),
    target: actors.find(({ key, person }) => key !== rollerKey && person.target && isSameTarget(person.target, pick)),
  };
}

type Rig = Duel["stage"]["rig"];

/// Там, де камера спиниться, а не де вона зараз.
function aimCamera(rig: Rig): PerspectiveCamera {
  const camera = rig.camera.clone();
  camera.position.copy(rig.findPosition(rig.want, Math.max(rig.want.pitch, rig.clearPitch)));
  camera.lookAt(rig.want.target);
  camera.updateMatrixWorld();
  return camera;
}

function findBox(bodies: readonly FramedBody[], camera: PerspectiveCamera, { clientWidth, clientHeight }: HTMLElement): Rect {
  const right = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
  const points = bodies.flatMap(({ spot, height, radius = 0 }) => [-radius, radius].flatMap((side) => [0, height].map((up) => spot.clone().addScaledVector(right, side).addScaledVector(UP, up).project(camera))));
  const xs = points.map(({ x }) => ((x + 1) / 2) * clientWidth);
  const ys = points.map(({ y }) => ((1 - y) / 2) * clientHeight);
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
}

const shrink = ({ left, right, top, bottom }: Rect): Rect => ({ left: left + MARGIN_PX, right: right - MARGIN_PX, top: top + MARGIN_PX, bottom: bottom - MARGIN_PX });

/// 0 — відрізок і так усередині; ширший за місце стає посередині.
function findShift(from: number, to: number, min: number, max: number): number {
  if (from >= min && to <= max) return 0;
  if (to - from > max - min) return (min + max - from - to) / 2;
  return from < min ? min - from : max - to;
}
