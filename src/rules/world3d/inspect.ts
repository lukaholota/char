import { findActorBody } from "./actor-body";
import { inspectLinks } from "./links";
import { EMPTY_RUNTIME, WORLD_LIMITS, type WorldDocument, type WorldNode, type WorldRuntime, type ZoneNode } from "./nodes";
import { buildStairParts } from "./solids";
import { buildWorldSpace, type WorldSpace } from "./space";
import { placeLocal, type Vec3Mm } from "./units";

export type WorldProblem = { level: "error" | "warning"; text: string; nodeId?: string; missing?: "entrance" };
export type PlacedActor = { name: string; at: Vec3Mm };

/// Помилка не дає опублікувати світ; попередження майстер бачить і може лишити навмисно.
export function inspectWorld(document: WorldDocument, actors: readonly PlacedActor[] = [], runtime: WorldRuntime = EMPTY_RUNTIME, space: WorldSpace = buildWorldSpace(document.nodes, runtime)): WorldProblem[] {
  return [
    ...inspectSize(document.nodes),
    ...inspectEntrance(document.nodes, space),
    ...inspectLinks(document.nodes),
    ...document.nodes.flatMap((node) => inspectConnector(node, space)),
    ...actors.filter((actor) => !findFooting(space, actor.at)).map((actor): WorldProblem => ({ level: "error", text: `Під ногами «${actor.name}» немає опори` })),
  ];
}

/// Опора, на яку учасник стане після зміни підлоги; без неї він завис би в повітрі.
export const findFooting = (space: WorldSpace, at: Vec3Mm) => space.findSurfaceNear(at, 700);

const inspectSize = (nodes: readonly WorldNode[]): WorldProblem[] =>
  nodes.length > WORLD_LIMITS.nodes ? [{ level: "error", text: `Забагато частин: ${nodes.length} із ${WORLD_LIMITS.nodes}` }] : [];

function inspectEntrance(nodes: readonly WorldNode[], space: WorldSpace): WorldProblem[] {
  const entrances = nodes.filter((node): node is ZoneNode => node.kind === "zone" && node.use === "entrance");
  if (!entrances.length) return [{ level: "error", missing: "entrance", text: "Немає місця входу: поставте зону «Вхід», щоб героям було де зʼявитися" }];
  return entrances.filter((zone) => listEntranceSpots(zone, space, 1).length === 0).map((zone) => ({ level: "error", text: "На місці входу ніде стати", nodeId: zone.id }));
}

function inspectConnector(node: WorldNode, space: WorldSpace): WorldProblem[] {
  if (node.kind === "stairs") {
    const { flights } = buildStairParts(node);
    const last = flights[flights.length - 1];
    const foot = placeLocal(node.at, node.yaw, [0, 0, -400]);
    const head = placeLocal(node.at, node.yaw, placeLocal(last.from, last.yaw, [0, last.rise, last.run + 400]));
    return [foot, head].some((end) => !space.findSurfaceNear(end)) ? [{ level: "warning", text: `${node.name ?? "Сходи"}: один із кінців нікуди не веде`, nodeId: node.id }] : [];
  }
  if (node.kind !== "ladder") return [];
  const hasExit = (y: number) => [-750, 750].some((offset) => space.findSurfaceNear(placeLocal(node.at, node.yaw, [0, y, offset])));
  return hasExit(0) && hasExit(node.size[1]) ? [] : [{ level: "warning", text: `${node.name ?? "Драбина"}: один із кінців нікуди не веде`, nodeId: node.id }];
}

const SPOT_STEP_MM = 1200;

/// Вільні місця для загону в зоні входу — від середини до країв.
export function listEntranceSpots(zone: ZoneNode, space: WorldSpace, count: number, taken: readonly Vec3Mm[] = []): Vec3Mm[] {
  const body = findActorBody("MEDIUM");
  const [columns, rows] = [Math.floor(zone.size[0] / 2 / SPOT_STEP_MM), Math.floor(zone.size[2] / 2 / SPOT_STEP_MM)];
  const offsets: [number, number][] = [];
  for (let column = -columns; column <= columns; column += 1) for (let row = -rows; row <= rows; row += 1) offsets.push([column * SPOT_STEP_MM, row * SPOT_STEP_MM]);
  offsets.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
  const spots: Vec3Mm[] = [];
  for (const [dx, dz] of offsets) {
    if (spots.length >= count) break;
    const [x, , z] = placeLocal(zone.at, zone.yaw, [dx, 0, dz]);
    const surface = space.listSurfaces(x, z).filter(({ y }) => y >= zone.at[1] - 500 && y <= zone.at[1] + zone.size[1]).sort((a, b) => a.y - b.y)[0];
    if (!surface) continue;
    const spot: Vec3Mm = [Math.round(x), Math.round(surface.y), Math.round(z)];
    if (space.isBodyClear(spot, body) && !taken.some((other) => Math.hypot(other[0] - spot[0], other[2] - spot[2]) < 900 && Math.abs(other[1] - spot[1]) < 1800)) spots.push(spot);
  }
  return spots;
}
