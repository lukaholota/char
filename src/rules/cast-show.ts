import type { AreaPlacement, AreaShape } from "@/rules/game-areas";
import { toEntitySlug } from "@/lib/slug-utils";
import { LINE_WIDTH_FEET } from "@/rules/game-areas";
import type { TokenPosition } from "@/rules/game-map";
import type { Ruleset } from "@/rules/types";
import type { Beat, BeatOutcome, BeatTarget } from "@/rules/world3d/combat/beats";
import type { EffectPresentation } from "@/rules/world3d/spells/effect-steps";
import { findFrontMs, repeatShots, scheduleEffect, type EffectSchedule } from "@/rules/world3d/spells/effect-timing";
import { findPresentation } from "@/rules/world3d/spells/find-presentation";
import { findCastShape, findSpatialProfile } from "@/rules/world3d/spells/spatial-profile";

/// Показ закляття на пласкій мапі. Усі довжини в метрах, вісь y іде вниз, як на екрані.
export type Spot = { x: number; y: number };
/// Як фігура виглядає на мапі: її двійник мусить мати те саме обличчя.
export type TokenFace = { picture: HTMLImageElement | null; isRound: boolean; name: string };
export type ShownToken = Spot & { key: string; radius: number; findFace?: () => TokenFace };
export type CastField = { shape: AreaShape; meters: number; width: number; origin: Spot; centre: Spot; angle: number };
export type CastMark = ShownToken & { outcome: BeatOutcome; impactAt: number };
export type CastShow = {
  presentation: EffectPresentation; schedule: EffectSchedule; source: ShownToken | null; aim: Spot; towards: number;
  field: CastField | null; isCarried: boolean; marks: CastMark[]; seed: number;
  /// Усі фігури, які видно глядачеві: вартові лишають їм просвіти.
  figures: readonly ShownToken[];
};

export const METERS_PER_FOOT = 0.3048;
const STANDING_NEAR_METERS = 1.2;
const MISS_BEYOND_METERS = 1.3;
const MISS_SIDE_METERS = 0.6;

export interface CastScene {
  ruleset: Ruleset;
  source: ShownToken | null;
  /// Звідки щойно вдарили по заклиначу: до нього повернеться щит.
  threat?: Spot | null;
  findToken: (key: BeatTarget["key"]) => ShownToken | null;
  figures?: readonly ShownToken[];
  toMeters: (point: TokenPosition) => Spot;
}

export function buildCastShow(beat: Beat, { ruleset, source, threat, findToken, figures = [], toMeters }: CastScene): CastShow | null {
  const { cue } = beat;
  if (!cue?.spell) return null;
  const spell = toEntitySlug(cue.spell);
  const targets = beat.targets.flatMap((target) => {
    const token = findToken(target.key);
    return token ? [{ token, outcome: target.outcome }] : [];
  });
  const placed = cue.area ? placeField(cue.area, toMeters(cue.area.origin)) : openAura(ruleset, spell, source);
  const isFromCaster = placed !== null && (cue.area ? findCastShape(ruleset, spell, cue.area).isFromCaster : true);
  const field = source || !isFromCaster ? placed : null;
  const seen = source || field ? targets : targets.slice(0, 1);
  if (!source && !field && !seen.length) return null;

  const aim = field?.centre ?? seen[0]?.token ?? source!;
  const faced = source && threat && !field && measure(source, aim) < source.radius ? threat : aim;
  const towards = field && field.shape !== "circle" ? field.angle : source ? Math.atan2(faced.y - source.y, faced.x - source.x) : 0;
  const presentation = findPresentation({
    ruleset, spell, choice: cue.choice, damageType: beat.damageType, isHidden: source === null, hasVolume: field !== null,
    hasFlight: source !== null && (cue.isShot === true || measure(source, aim) > STANDING_NEAR_METERS),
    isOwnCast: source !== null && !field && measure(source, aim) < source.radius && seen.every(({ outcome }) => outcome === null),
    isHealing: seen.length > 0 && seen.every(({ outcome }) => outcome === "healed"),
  });
  const shots = field ? seen : [...repeatShots(presentation, beat.dice, seen)];
  const landings = shots.map(({ token, outcome }, index) => ({ ...token, outcome, ...(outcome === "miss" && source && !field ? findMissSpot(source, token, index) : {}) }));
  const schedule = scheduleEffect(presentation, source ? (field ? [measure(source, field.shape === "circle" ? field.centre : field.origin)] : landings.map((spot) => measure(source, spot))) : []);
  const marks = landings.map((spot, index) => ({ ...spot, impactAt: field ? schedule.impact + findFrontMs(presentation.steps, findFieldShare(field, spot)) : schedule.impacts[index] }));
  return { presentation, schedule, source, aim: { x: aim.x, y: aim.y }, towards, field, isCarried: isFromCaster && field?.shape === "circle", marks, seed: beat.seq, figures };
}

export const measure = (from: Spot, to: Spot) => Math.hypot(to.x - from.x, to.y - from.y);

/// Промах летить повз: трохи далі й убік, щоб його не сплутали з влучанням.
function findMissSpot(source: Spot, target: ShownToken, index: number): Spot {
  const angle = Math.atan2(target.y - source.y, target.x - source.x), side = index % 2 ? -1 : 1;
  const beyond = target.radius + MISS_BEYOND_METERS, aside = target.radius * 0.6 + MISS_SIDE_METERS;
  return { x: target.x + Math.cos(angle) * beyond - Math.sin(angle) * aside * side, y: target.y + Math.sin(angle) * beyond + Math.cos(angle) * aside * side };
}

export function placeField({ shape, sizeFeet, angle }: Pick<AreaPlacement, "shape" | "sizeFeet" | "angle">, origin: Spot): CastField {
  const meters = sizeFeet * METERS_PER_FOOT, turn = angle * Math.PI / 180;
  const middle = shape === "circle" ? 0 : shape === "cone" ? meters * 0.62 : meters / 2;
  return {
    shape, meters, origin, angle: turn, width: shape === "line" ? LINE_WIDTH_FEET * METERS_PER_FOOT : meters,
    centre: { x: origin.x + Math.cos(turn) * middle, y: origin.y + Math.sin(turn) * middle },
  };
}

/// Аура, якій не обирають місця, стоїть довкола заклинача.
function openAura(ruleset: Ruleset, spell: string, source: ShownToken | null): CastField | null {
  const profile = findSpatialProfile(ruleset, spell);
  return source && profile?.shape && profile.aims === "nothing" ? placeField({ shape: "circle", sizeFeet: profile.shape.sizeFeet, angle: 0 }, { x: source.x, y: source.y }) : null;
}

/// Яку частку шляху від початку зони до її краю пройдено в цій точці: 0 — початок, 1 — край.
export function findFieldShare({ shape, meters, origin, angle }: CastField, spot: Spot): number {
  const x = spot.x - origin.x, y = spot.y - origin.y;
  const reach = shape === "line" || shape === "square" ? x * Math.cos(angle) + y * Math.sin(angle) : Math.hypot(x, y);
  return Math.min(1, Math.max(0, reach / meters));
}

/// Рівно розсипані точки зони разом із часткою шляху до краю; `rim` відсуває їх від межі, щоб великі клуби не вилазили за неї.
export function scatterField(field: CastField, count: number, random: () => number, rim = 0): (Spot & { share: number })[] {
  const golden = Math.PI * (3 - Math.sqrt(5)), reach = Math.max(0.1, field.meters - rim), half = Math.max(0, field.width / 2 - rim * (field.shape === "square" ? 1 : 0.4));
  return Array.from({ length: count }, (_, index) => {
    const even = (index + 0.5) / count, side = (index * 0.618 + (random() - 0.5) * 0.25 + 1) % 1;
    const point = field.shape === "circle" ? turnPoint(Math.sqrt(even) * reach, 0, index * golden + (random() - 0.5) * 0.5)
      : field.shape === "cone" ? spreadInCone(Math.sqrt(even) * reach, side, rim)
      : { x: even * reach + rim / 2, y: (side - 0.5) * 2 * half };
    const turned = field.shape === "circle" ? point : turnPoint(point.x, point.y, field.angle);
    const spot = { x: field.origin.x + turned.x, y: field.origin.y + turned.y };
    return { ...spot, share: findFieldShare(field, spot) };
  });
}

const spreadInCone = (along: number, side: number, rim: number): Spot => ({ x: along, y: (side - 0.5) * 2 * Math.max(along * 0.2, along * 0.47 - rim * 0.6) });
export const turnPoint = (x: number, y: number, angle: number): Spot => ({ x: x * Math.cos(angle) - y * Math.sin(angle), y: x * Math.sin(angle) + y * Math.cos(angle) });

/// Межа зони ламаною; коло — рівним багатокутником.
export function outlineField({ shape, meters, width, origin, angle }: CastField): Spot[] {
  if (shape === "circle") return Array.from({ length: 48 }, (_, index) => {
    const turn = index / 48 * Math.PI * 2;
    return { x: origin.x + Math.cos(turn) * meters, y: origin.y + Math.sin(turn) * meters };
  });
  const half = width / 2, corners = shape === "cone" ? [[0, 0], [meters, -half], [meters, half]] : [[0, -half], [meters, -half], [meters, half], [0, half]];
  return corners.map(([x, y]) => {
    const turned = turnPoint(x, y, angle);
    return { x: origin.x + turned.x, y: origin.y + turned.y };
  });
}
