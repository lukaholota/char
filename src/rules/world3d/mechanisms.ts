import type { MoveZone, Obstacle } from "./movement/crowd";
import { findFreePlace, findPlaceAroundSolid, type StandingPlace } from "./movement/place";
import { buildOpeningKey, isHatchOpen, isLightOn, type TrapState, type WorldNode, type WorldRuntime, type ZoneNode } from "./nodes";
import { isInsideVolume, type Body, type WorldSpace } from "./space";
import { findDistanceMm, type Vec3Mm } from "./units";

export const TRAP_STOP = "Стійте: майстер вирішує, що сталося";
export const PASSAGE_USES = ["portal", "descent", "exit"] as const;
const isPassageUse = (use: ZoneNode["use"]) => PASSAGE_USES.some((known) => known === use);

const listZones = (nodes: readonly WorldNode[]) => nodes.filter((node): node is ZoneNode => node.kind === "zone");

/// Портал, спуск або вихід, у якому стоїть учасник.
export const findPassageAt = (nodes: readonly WorldNode[], at: Vec3Mm): ZoneNode | null => listZones(nodes).find((zone) => isPassageUse(zone.use) && isInsideVolume(zone, at)) ?? null;

/// Портали, що ведуть у цей; за сталим порядком, бо зворотна дорога йде в перший.
export const listIncomingPortals = (portal: Pick<ZoneNode, "id">, zones: readonly ZoneNode[]): ZoneNode[] =>
  zones.filter(({ id, use, target }) => use === "portal" && id !== portal.id && target && "zone" in target && target.zone === portal.id).sort((one, other) => (one.id < other.id ? -1 : 1));

/// Портал двобічний: другому з пари власна ціль не потрібна. Спуск назад не веде.
export function findPassageTarget(zone: ZoneNode, nodes: readonly WorldNode[]): ZoneNode | null {
  const zones = listZones(nodes);
  const { target } = zone;
  if (target) return "zone" in target ? (zones.find(({ id }) => id === target.zone && id !== zone.id) ?? null) : null;
  return zone.use === "portal" ? (listIncomingPortals(zone, zones)[0] ?? null) : null;
}

/// Вільне місце всередині зони виходу, від її середини до країв.
export function findPassagePlace(space: WorldSpace, exit: ZoneNode, body: Body, obstacles: readonly Obstacle[]): StandingPlace | null {
  const outside: MoveZone = { factor: 1, isSolid: true, isIn: (at) => !isInsideVolume(exit, at) };
  const taken = [...obstacles, outside];
  const reachMm = Math.hypot(exit.size[0], exit.size[2]) / 2;
  return findFreePlace(space, exit.at, body, taken, reachMm) ?? findPlaceAroundSolid(space, exit.at, body, taken, reachMm);
}

export type PulledState = Pick<WorldRuntime, "openings" | "lights"> & { barred: string[] };

/// Усі цілі дістають один стан: коли все відчинено й світить — зачиняє й гасить, інакше відчиняє й запалює.
export function findPulledState(nodes: readonly WorldNode[], runtime: WorldRuntime, pulls: readonly string[]): PulledState {
  const targets = nodes.flatMap((node) => listTargets(node, runtime)).filter(({ key }) => pulls.includes(key));
  const isOn = !targets.every((target) => target.isOn);
  const openings = targets.filter(({ kind }) => kind === "opening").map(({ key, isBarred }) => [key, isOn ? "open" : isBarred ? "barred" : "closed"] as const);
  const lights = targets.filter(({ kind }) => kind === "light").map(({ key }) => [key, isOn ? "on" : "off"] as const);
  const known = runtime.barred ?? [];
  const barred = isOn ? [...new Set([...known, ...targets.filter(({ key }) => runtime.openings[key] === "barred").map(({ key }) => key)])] : known.filter((key) => !pulls.includes(key));
  return { openings: Object.fromEntries(openings), lights: Object.fromEntries(lights), barred };
}

type Target = { key: string; kind: "opening" | "light"; isOn: boolean; isBarred?: boolean };

function listTargets(node: WorldNode, runtime: WorldRuntime): Target[] {
  if (node.kind === "light") return [{ key: node.id, kind: "light", isOn: isLightOn(node, runtime) }];
  const isBarredInPlay = (key: string) => runtime.openings[key] === "barred" || runtime.barred?.includes(key);
  if (node.kind === "hatch") return [{ key: node.id, kind: "opening", isOn: isHatchOpen(node, runtime), isBarred: node.isBarred || isBarredInPlay(node.id) }];
  if (node.kind !== "wall") return [];
  return node.openings.flatMap(({ id, kind, isOpen, isBarred }): Target[] => {
    const key = buildOpeningKey(node.id, id);
    const state = runtime.openings[key];
    return kind === "arch" ? [] : [{ key, kind: "opening", isOn: state ? state === "open" : isOpen === true, isBarred: isBarred || isBarredInPlay(key) }];
  });
}

export type TrapView = { zone: ZoneNode; state: "armed" | TrapState["state"]; actors: string[]; callId: string | null };

export const listTraps = (nodes: readonly WorldNode[], runtime: WorldRuntime): TrapView[] =>
  listZones(nodes).filter(({ use }) => use === "trap").map((zone) => {
    const { state = "armed", actors = [], callId = null } = runtime.traps?.[zone.id] ?? {};
    return { zone, state, actors, callId };
  });

/// Пастки, що ще чекають на крок. Та, де майстер саме вирішує, спиняє й решту.
export const listArmedTraps = (nodes: readonly WorldNode[], runtime: WorldRuntime): ZoneNode[] =>
  listTraps(nodes, runtime).filter(({ state }) => state === "armed" || state === "waiting").map(({ zone }) => zone);

/// Доки майстер вирішує, із пастки не виходять.
export const isInWaitingTrap = (nodes: readonly WorldNode[], runtime: WorldRuntime, at: Vec3Mm): boolean =>
  listTraps(nodes, runtime).some(({ zone, state }) => state === "waiting" && isInsideVolume(zone, at));

export const isInSprungTrap = (nodes: readonly WorldNode[], runtime: WorldRuntime, at: Vec3Mm): boolean =>
  listTraps(nodes, runtime).some(({ zone, state }) => state === "sprung" && isInsideVolume(zone, at));

export type ExitRequest = { zone: ZoneNode; scene: number; actorKeys: string[] };

/// Прохання чинне, доки той, хто просив, стоїть у виході.
export function listExitRequests(nodes: readonly WorldNode[], runtime: WorldRuntime, actors: readonly { key: string; at: Vec3Mm }[]): ExitRequest[] {
  return listZones(nodes).flatMap((zone) => {
    const actorKeys = actors.filter(({ key, at }) => runtime.requests?.[key] === zone.id && isInsideVolume(zone, at)).map(({ key }) => key);
    return actorKeys.length && zone.target && "scene" in zone.target ? [{ zone, scene: zone.target.scene, actorKeys }] : [];
  });
}

/// Прохання гасне, щойно фігура покинула вихід: повернувшись, просять знову.
export function dropLeftRequests(nodes: readonly WorldNode[], runtime: WorldRuntime, actors: readonly { key: string; at: Vec3Mm }[]): WorldRuntime {
  const asked = Object.entries(runtime.requests ?? {});
  const zones = listZones(nodes);
  const standing = asked.filter(([key, zoneId]) => {
    const actor = actors.find((known) => known.key === key);
    const zone = zones.find(({ id }) => id === zoneId);
    return actor && zone && isInsideVolume(zone, actor.at);
  });
  return standing.length === asked.length ? runtime : { ...runtime, requests: Object.fromEntries(standing) };
}

/// Перша точка дороги, що зайшла в пастку. Хто вже стояв у ній, спершу має вийти.
export function findTrapEntry(points: readonly Vec3Mm[], traps: readonly ZoneNode[]): { index: number; trap: ZoneNode } | null {
  for (let index = 1; index < points.length; index += 1) {
    const trap = traps.find((zone) => isInsideVolume(zone, points[index]) && !isInsideVolume(zone, points[index - 1]));
    if (trap) return { index, trap };
  }
  return null;
}

const SAMPLE_MM = 150;

/// Ламана з точками так часто, щоб вузьку пастку не переступити.
export const samplePath = (points: readonly Vec3Mm[]): Vec3Mm[] =>
  points.flatMap((to, index) => {
    if (!index) return [to];
    const from = points[index - 1];
    const count = Math.max(1, Math.ceil(findDistanceMm(from, to) / SAMPLE_MM));
    return Array.from({ length: count }, (_, step): Vec3Mm => {
      const share = (step + 1) / count;
      return [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share, from[2] + (to[2] - from[2]) * share];
    });
  });

/// Перший крок відкриває картку, кожен наступний, доки майстер вирішує, додає до неї учасника.
export function tripTrap(runtime: WorldRuntime, trapId: string, actorKey: string, callId: string): WorldRuntime {
  const known = runtime.traps?.[trapId];
  if (known && (known.state !== "waiting" || known.actors?.includes(actorKey))) return runtime;
  return { ...runtime, traps: { ...runtime.traps, [trapId]: { callId, ...known, state: "waiting", actors: [...(known?.actors ?? []), actorKey] } } };
}

/// Публікація ставить пастку під фігуру або фігуру в пастку без ходу. Хто стояв у цій самій пастці й раніше, спершу має вийти.
export function tripPublishedTraps(runtime: WorldRuntime, before: readonly WorldNode[], after: readonly WorldNode[], allies: readonly { key: string; from: Vec3Mm; to: Vec3Mm }[], makeCallId: () => string): WorldRuntime {
  const traps = listArmedTraps(after, runtime);
  const old = new Map(listTraps(before, runtime).map(({ zone }) => [zone.id, zone]));
  const wasInside = (id: string, at: Vec3Mm) => { const zone = old.get(id); return zone !== undefined && isInsideVolume(zone, at); };
  return allies.reduce((tripped, { key, from, to }) => {
    const trap = traps.find((zone) => isInsideVolume(zone, to) && !wasInside(zone.id, from));
    return trap ? tripTrap(tripped, trap.id, key, makeCallId()) : tripped;
  }, runtime);
}

/// Ключ один на картку й учасника: дві вкладки майстра дають той самий, і кімната приймає лише перший кидок.
export function buildTrapRollKey(callId: string, personKey: string): string {
  const [kind, id] = personKey.split(":");
  return `${callId.slice(0, 24)}${kind === "hero" ? "0" : "1"}${id.padStart(11, "0")}`;
}

export const findTrapRollKeys = (callId: string) => ({ gte: buildTrapRollKey(callId, "hero:0"), lte: buildTrapRollKey(callId, "creature:99999999999") });
