import { OWN_CELL_FEET, type PointSight } from "@/rules/game-lighting";
import { findEyePoint } from "../actor-body";
import type { WorldDocument, WorldRuntime } from "../nodes";
import { BLOCKS_SIGHT } from "../solids";
import type { Body, WorldSpace } from "../space";
import { findDistanceMm, toMm, type Vec3Mm } from "../units";
import { findZoneRule } from "../spells/zone-rules";
import { listBodyPoints, type VolumeTarget } from "../volumes";
import { blockRays, listZoneSpots, type ZoneShape } from "../zone-space";
import { buildLightReader, findSkyLighting, listShiningLamps, type PointLight, type WorldLamp } from "./light";

export type SightEye = { at: Vec3Mm; body: Body; darkvisionFeet: number; isBlinded?: boolean };
export type SightActor = VolumeTarget & { key: string };
export type WorldSightInput = { space: WorldSpace; document: WorldDocument; runtime: WorldRuntime; eyes: readonly SightEye[]; carried?: readonly WorldLamp[]; zones?: readonly ZoneShape[] };
/// Точку на поверхні питають трохи над нею: сама поверхня теж спиняє погляд.
/// isZoneSeen — сама хмара чи стіна себе не ховає; ту, що світиться, видно й у темряві.
export type WorldSightView = { findPointSight(point: Vec3Mm): PointSight; isZoneSeen(zone: ZoneShape): boolean; isBodySeen(target: VolumeTarget): boolean };

const OWN_CELL_MM = toMm(OWN_CELL_FEET);
const EYE_LOW_MM = 100;

/// Тьмяне світло тягнеться далі за яскраве: у листі це два відтинки, а не два радіуси.
export const findCarriedLamp = ({ at, body }: VolumeTarget, { brightFeet, dimFeet }: { brightFeet: number; dimFeet: number }): WorldLamp => ({ at: findEyePoint(at, body), brightMm: toMm(brightFeet), dimMm: toMm(brightFeet + dimFeet) });

/// shortcut: зони спиняють погляд, але не світло — так само їх не враховує й світло сцени; змінити разом із ним.
/// Ті самі правила, що й на пласкій мапі (findPointSight у game-lighting), але очі, стіни, поверхи й світло мають висоту.
export function buildWorldSight({ space, document, runtime, eyes, carried = [], zones = [] }: WorldSightInput): WorldSightView {
  const things = new Set(document.nodes.filter(({ kind }) => kind === "prop" || kind === "asset").map(({ id }) => id));
  const readLight = buildLightReader(space, findSkyLighting(document.settings), [...listShiningLamps(document, runtime), ...carried], (id) => things.has(id));
  const placed = eyes.map((eye) => ({ ...eye, point: findEyePoint(eye.at, eye.body) }));
  const veiled = blockRays(space, zones);
  const isSeenBy = (eye: (typeof placed)[number], point: Vec3Mm, rays = veiled) => (!eye.isBlinded || isInOwnCell(eye.at, point)) && rays.isRayClear(eye.point, point, BLOCKS_SIGHT);

  function findPointSight(point: Vec3Mm, rays = veiled): PointSight {
    const seeing = placed.filter((eye) => isSeenBy(eye, point, rays));
    if (!seeing.length) return "hidden";
    if (seeing.every((eye) => eye.isBlinded)) return "dim";
    const inDarkvision = seeing.some((eye) => !eye.isBlinded && findDistanceMm(eye.point, point) <= toMm(eye.darkvisionFeet));
    return judgeSight(readLight(point), inDarkvision, seeing.some((eye) => isInOwnCell(eye.at, point)));
  }

  function isZoneSeen({ spell, ruleset, volume }: ZoneShape): boolean {
    const rays = blockRays(space, zones.filter((other) => other.volume !== volume));
    const isGlowing = findZoneRule(ruleset, spell)?.isGlowing;
    return listZoneSpots(volume).some((spot) => (isGlowing ? placed.some((eye) => isSeenBy(eye, spot, rays)) : findPointSight(spot, rays) !== "hidden"));
  }

  return { findPointSight: (point) => findPointSight(point), isZoneSeen, isBodySeen: (target) => placed.some((eye) => listBodyPoints(target, eye.point).some((point) => isSeenBy(eye, point) && findPointSight(point) !== "hidden")) };
}

export function judgeSight({ sky, lamp }: PointLight, inDarkvision: boolean, inOwnCell: boolean): PointSight {
  if (sky === "bright" || lamp === "bright" || (sky === "dim" && inDarkvision)) return "bright";
  return sky === "dim" || lamp === "dim" || inDarkvision || inOwnCell ? "dim" : "hidden";
}

const isInOwnCell = (at: Vec3Mm, [x, y, z]: Vec3Mm) => Math.hypot(at[0] - x, at[2] - z) <= OWN_CELL_MM && y >= at[1] - EYE_LOW_MM - OWN_CELL_MM && y <= at[1] + OWN_CELL_MM * 2;

/// Кого показати глядачеві: свої завжди при ньому. Невидимість чарами вирішує isTokenHiddenFromViewer, тут — лише очі.
export const findSeenActorKeys = (sight: WorldSightView, actors: readonly SightActor[], ownKeys: ReadonlySet<string>): Set<string> =>
  new Set(actors.filter((actor) => ownKeys.has(actor.key) || sight.isBodySeen(actor)).map(({ key }) => key));

/// Чужий шлях починається там, де його вперше видно: інакше відповідь гравцеві видала б, звідки той прийшов.
export function cutHiddenStart(points: readonly Vec3Mm[], isSeen: (point: Vec3Mm) => boolean): Vec3Mm[] {
  const first = points.findIndex(isSeen);
  return first < 0 ? points.slice(-1) : points.slice(first);
}
