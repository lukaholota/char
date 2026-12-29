import { listEntranceSpots } from "../inspect";
import { PASSAGE_USES } from "../mechanisms";
import type { BlockNode, PropNode, WorldNode, ZoneNode } from "../nodes";
import { findWorldPath } from "../path";
import { isInsideVolume, STEP_UP_MM, type Body, type WorldSpace } from "../space";
import { findFlatDistanceMm, placeLocal, roundVec, type Vec3Mm } from "../units";

export const LIVE_BUILDS = ["barricade", "table", "sacks"] as const;
export type LiveBuild = (typeof LIVE_BUILDS)[number];
export type PassageGoal = { scene: number } | { at: Vec3Mm };
/// Місце й решта — те, з чого таке саме можна поставити знову.
export type LiveThing = { liveId: string; name: string; at: Vec3Mm } & ({ build: LiveBuild; yaw: number } | { build: "passage"; to: PassageGoal });
export type StandingActor = { name: string; at: Vec3Mm; body: Body };

type Part = { at: Vec3Mm; yaw?: number } & (Pick<PropNode, "kind" | "model" | "scale"> | Pick<BlockNode, "kind" | "size" | "material" | "shape">);
/// isWhole — частини тримаються одна за одну; решта стає на землю кожна окремо.
type Build = { label: string; isWhole?: true; parts: readonly Part[] };

const buildBoard = (at: Vec3Mm, size: Vec3Mm, yaw = 0): Part => ({ at, yaw, kind: "block", size, material: "planks", shape: "box" });
const buildProp = (at: Vec3Mm, model: string, yaw = 0): Part => ({ at, yaw, kind: "prop", model, scale: 1 });
/// Дошки тримають укриття: речі самі зору не перекривають і ногам опори не дають, а через дошки можна перелізти.
const BUILDS: Record<LiveBuild, Build> = {
  barricade: { label: "Барикада", parts: [
    buildBoard([0, 0, 0], [1300, 930, 760]),
    buildBoard([-1040, 0, 30], [900, 1000, 760], 5),
    buildBoard([1050, 0, -20], [900, 1060, 780], -6),
    buildProp([0, 0, 0], "sackPile"),
    buildProp([1000, 0, 760], "barrel"),
    buildProp([-1000, 0, -820], "crate", 12),
  ] },
  table: { label: "Перекинутий стіл", isWhole: true, parts: [
    buildBoard([0, 0, 0], [1800, 900, 70]),
    ...[[-800, 40], [800, 40], [-800, 790], [800, 790]].map(([x, y]) => buildBoard([x, y, 385], [70, 70, 700])),
    buildBoard([0, 0, 535], [1300, 520, 1000]),
  ] },
  sacks: { label: "Мішки", parts: [
    buildBoard([0, 0, 0], [2500, 760, 300]),
    buildProp([-900, 0, 0], "sackPile"),
    buildProp([0, 0, 60], "sackPile", 180),
    buildProp([900, 0, 0], "sackPile", 8),
  ] },
};
export const findBuildLabel = (build: LiveThing["build"]) => (build === "passage" ? "Перехід" : BUILDS[build].label);

const LIVE_ID = /^(live-[0-9a-f]{12})-([a-z]+)-\d$/;
/// Імʼя виводиться з команди: її повтор другої збірки не дасть, а той, хто ставив, знає, що прибирати.
export const findLiveId = (commandId: string) => `live-${commandId.replaceAll("-", "").slice(0, 12)}`;
export const readLiveId = (nodeId: string) => LIVE_ID.exec(nodeId)?.[1] ?? null;
export const isLiveOf = ({ id }: Pick<WorldNode, "id">, liveId: string) => readLiveId(id) === liveId;
const nameLiveGroup = (liveId: string, label: string) => `${label} ${liveId.slice(5, 9)}`;
const addNumber = (label: string, number: number) => (number === 1 ? label : `${label} ${number}`);

/// Номер лягає у світ разом зі збіркою: нова чи прибрана сусідка чужих назв не змінює.
export function nameLive(build: LiveThing["build"], nodes: readonly WorldNode[]): string {
  const label = findBuildLabel(build);
  const taken = new Set(nodes.filter(({ id }) => readLiveId(id)).map(({ name }) => name));
  let number = 1;
  while (taken.has(addNumber(label, number))) number += 1;
  return addNumber(label, number);
}

type FindGround = (at: Vec3Mm) => number | null;
export const findGroundIn = (space: WorldSpace): FindGround => (at) => space.findSurfaceNear(at, STEP_UP_MM)?.y ?? null;

/// null — під якоюсь із частин немає опори. Назву несуть лише дошки: бочка й ящик для гравця лишаються бочкою й ящиком.
export function buildLiveNodes(liveId: string, build: LiveBuild, at: Vec3Mm, yaw: number, findGround: FindGround, name = findBuildLabel(build)): WorldNode[] | null {
  const { label, isWhole, parts } = BUILDS[build];
  const nodes = parts.map(({ at: local, yaw: turn = 0, ...look }, index): WorldNode | null => {
    const [x, , z] = placeLocal(at, yaw, local);
    const ground = findGround(isWhole ? at : [x, at[1], z]);
    return ground === null ? null : { ...look, id: `${liveId}-${build}-${index}`, at: roundVec([x, ground + local[1], z]), yaw: (yaw + turn) % 360, group: nameLiveGroup(liveId, label), ...(look.kind === "block" && { name }) };
  });
  return nodes.every((node) => node !== null) ? nodes : null;
}

/// Уздовж чого ляже збірка: це людина бачить ще до того, як поставить.
export const listBuildSpots = (build: LiveBuild, at: Vec3Mm, yaw: number): Vec3Mm[] =>
  (build === "table" ? [-600, 0, 600] : [-1000, 0, 1000]).map((x) => placeLocal(at, yaw, [x, 0, 0]));

const PASSAGE_SIZE: Vec3Mm = [2000, 2800, 2000];
/// Зона трохи втоплена в підлогу, щоб ловити й того, хто стоїть на пів сходинки нижче.
const PASSAGE_SINK_MM = 200;
export function buildLivePassage(liveId: string, at: Vec3Mm, to: PassageGoal, name = findBuildLabel("passage")): ZoneNode[] {
  const buildZone = (index: number, place: Vec3Mm, link: Pick<ZoneNode, "use" | "target">): ZoneNode =>
    ({ id: `${liveId}-passage-${index}`, kind: "zone", at: [place[0], place[1] - PASSAGE_SINK_MM, place[2]], yaw: 0, size: PASSAGE_SIZE, name, group: nameLiveGroup(liveId, findBuildLabel("passage")), ...link });
  if ("scene" in to) return [buildZone(0, at, { use: "exit", target: { scene: to.scene } })];
  return [buildZone(0, at, { use: "portal", target: { zone: `${liveId}-passage-1` } }), buildZone(1, to.at, { use: "portal" })];
}

export function listLiveThings(nodes: readonly WorldNode[]): LiveThing[] {
  const things = new Map<string, LiveThing>();
  for (const node of nodes) {
    const [, liveId, build] = LIVE_ID.exec(node.id) ?? [];
    const thing = liveId && !things.has(liveId) ? describeLive(nodes, node, liveId, build) : null;
    if (thing) things.set(liveId, thing);
  }
  return [...things.values()];
}

function describeLive(nodes: readonly WorldNode[], node: WorldNode, liveId: string, build: string): LiveThing | null {
  const known = LIVE_BUILDS.find((name) => name === build);
  const name = nodes.find((part) => part.name && isLiveOf(part, liveId))?.name ?? findBuildLabel(known ?? "passage");
  if (known) return { liveId, name, build: known, ...findBuildPlace(BUILDS[known].parts[Number(node.id.at(-1))], node) };
  if (node.kind !== "zone" || !node.target) return null;
  const { target } = node;
  const far = "zone" in target ? nodes.find(({ id }) => id === target.zone) : null;
  const to: PassageGoal | null = "scene" in target ? { scene: target.scene } : far ? { at: riseFromSink(far.at) } : null;
  return to && { liveId, name, build: "passage", at: riseFromSink(node.at), to };
}
/// Середину збірки повертає будь-яка її частина: першу майстер міг прибрати в чернетці.
function findBuildPlace(part: Part | undefined, { at, yaw }: WorldNode): { at: Vec3Mm; yaw: number } {
  const turn = (yaw - (part?.yaw ?? 0) + 360) % 360;
  const [x, y, z] = part?.at ?? [0, 0, 0];
  return { at: roundVec(placeLocal(at, turn, [-x, -y, -z])), yaw: turn };
}
const riseFromSink = ([x, y, z]: Vec3Mm): Vec3Mm => [x, y + PASSAGE_SINK_MM, z];

const FOOTING_MM = 50;
/// Кого зміна світу зачепить: на нього щось стане або з-під нього щось зникне.
export const findDisturbed = <Actor extends StandingActor>(before: WorldSpace, after: WorldSpace, actors: readonly Actor[]): Actor | null =>
  actors.find(({ at, body }) =>
    (before.isBodyClear(at, body) && !after.isBodyClear(at, body)) || (before.findSurfaceNear(at, FOOTING_MM) !== null && after.findSurfaceNear(at, FOOTING_MM) === null)) ?? null;

/// Стоїть на групі або в ній: під ногами є її підлога, хоч би й поверхом нижче, чи довкола її зона.
export function findActorOn<Actor extends StandingActor>(space: WorldSpace, group: readonly WorldNode[], actors: readonly Actor[]): Actor | null {
  const ids = new Set(group.map(({ id }) => id));
  const isOver = ({ at }: StandingActor) => space.findSurfaceNear(at, STEP_UP_MM) !== null && space.listSurfaces(at[0], at[2]).some(({ y, supportId }) => y <= at[1] + FOOTING_MM && ids.has(supportId));
  return actors.find((actor) => isOver(actor) || findActorIn(group, [actor])) ?? null;
}

export const findActorIn = <Actor extends StandingActor>(nodes: readonly WorldNode[], actors: readonly Actor[]): Actor | null =>
  actors.find(({ at }) => nodes.some((node) => node.kind === "zone" && isInsideVolume(node, at))) ?? null;

export const isPassageNear = (nodes: readonly WorldNode[], at: Vec3Mm) =>
  listPassages(nodes).some((zone) => findFlatDistanceMm(zone.at, at) < Math.max(zone.size[0], zone.size[2]) / 2 + PASSAGE_SIZE[0] / 2 && Math.abs(zone.at[1] - at[1]) < PASSAGE_SIZE[1]);
const listPassages = (nodes: readonly WorldNode[]) => nodes.filter((node): node is ZoneNode => node.kind === "zone" && PASSAGE_USES.some((use) => use === node.use));

const WAY_OUT_MM = 2_000_000;
/// Герой відрізаний, коли не дістане вже жодного входу чи переходу, хоч досі діставав. Перелізти через збірку — теж дорога.
export function findCutOff<Actor extends StandingActor>(nodes: readonly WorldNode[], before: WorldSpace, after: WorldSpace, heroes: readonly Actor[]): Actor | null {
  const ways = nodes.filter((node): node is ZoneNode => node.kind === "zone" && node.use === "entrance").concat(listPassages(nodes));
  const canLeave = (space: WorldSpace, { at, body }: Actor) => ways.some((zone) => isInsideVolume(zone, at)
    || listEntranceSpots(zone, space, 1).some((goal) => findWorldPath(space, { from: at, goal, body, mode: "climb", maxCostMm: WAY_OUT_MM }).ok));
  return heroes.find((hero) => !canLeave(after, hero) && canLeave(before, hero)) ?? null;
}

