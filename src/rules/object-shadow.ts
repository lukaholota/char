import { findDistance, isLitBy, type LitArea, type SceneLighting } from "./game-lighting";
import { CELLS_ACROSS_MAP_WITHOUT_GRID } from "./game-objects";
import { FEET_PER_CELL, findViewUnitsPerFoot, MAP_VIEW_WIDTH, toViewPoint, type MapFrame } from "./game-grid";
import { isOnMap, type TokenPosition } from "./game-map";
import type { ViewPoint } from "./map-visibility";

/// x, y і blur — у частках ширини обʼєкта; x, y — кінець найдальшої точки тіні.
export type ObjectShadow = { x: number; y: number; blur: number; opacity: number };
export type ShadowScene = { lighting: SceneLighting; lights: LitArea[]; frame: MapFrame | null; aspect: number };
export type ShadowCaster = { at: TokenPosition; widthShare: number; heightFeet: number };
export type BuildingShadow = { path: string; opacity: number };

/// length — у висотах обʼєкта. Без джерела поруч тінь коротка й падає завжди в один бік.
const SHADOW = {
  zenith: { length: 0.25, opacity: 0.7 },
  low: { length: 1.5, opacity: 0.35 },
  bright: { length: { near: 0.3, far: 1.2 }, opacity: 0.6 },
  dim: { length: { near: 0.3, far: 1.2 }, opacity: 0.22 },
  ambient: { length: 0.35, opacity: { off: 0.35, bright: 0.35, dim: 0.2, dark: 0 } },
} as const;
const AMBIENT_DIRECTION: ViewPoint = { x: Math.SQRT1_2, y: Math.SQRT1_2 };
const LONGEST_SHADOW_WIDTHS = 3;
const BUILDING_HEIGHT_FEET = 10;
const EIGHTH_TURN = Math.PI / 4;

const findPerFoot = (frame: MapFrame | null) => (frame ? findViewUnitsPerFoot(frame) : MAP_VIEW_WIDTH / (CELLS_ACROSS_MAP_WITHOUT_GRID * FEET_PER_CELL));

export function findObjectShadow({ at: position, widthShare, heightFeet }: ShadowCaster, scene: ShadowScene): ObjectShadow | null {
  if (heightFeet <= 0) return null;
  const at = toViewPoint(position, scene.aspect);
  const width = widthShare * MAP_VIEW_WIDTH;
  const light = findStrongestLight(at, width / 2, scene.lights);
  const cast = light ? castFromLight(at, light, scene.aspect) : castAmbient(scene.lighting);
  if (!cast.opacity) return null;
  const length = Math.min(LONGEST_SHADOW_WIDTHS, (heightFeet * findPerFoot(scene.frame) * cast.length) / width);
  return { x: cast.direction.x * length, y: cast.direction.y * length, blur: 0.02 + 0.03 * Math.min(1, length), opacity: cast.opacity };
}

/// Сонце сильніше за все, далі яскраве світло, далі тьмяне; серед рівних — ближче. Вогонь на самому обʼєкті його не тінить.
function findStrongestLight(at: ViewPoint, ownReach: number, lights: LitArea[]): LitArea | null {
  const findWeakness = (light: LitArea) => (light.sun ? 0 : findDistance(light.at, at) <= light.bright ? 1 : 2);
  return (
    lights
      .filter((light) => isLitBy(light, at) && (light.buildings !== null || findDistance(light.at, at) > ownReach))
      .toSorted((left, right) => findWeakness(left) - findWeakness(right) || findDistance(left.at, at) - findDistance(right.at, at))[0] ?? null
  );
}

type ShadowCast = { direction: ViewPoint; length: number; opacity: number };

function castFromLight(at: ViewPoint, light: LitArea, aspect: number): ShadowCast {
  const lightShare = { x: light.at.x / MAP_VIEW_WIDTH, y: (light.at.y * aspect) / MAP_VIEW_WIDTH };
  const direction = light.sun && !isOnMap(lightShare) ? findSunShadowDirection(lightShare) : findShadowDirection(light.at, at);
  if (light.sun) return { direction, ...SHADOW[light.sun] };
  const distance = findDistance(light.at, at);
  const { length, opacity } = distance <= light.bright ? SHADOW.bright : SHADOW.dim;
  return { direction, length: length.near + (length.far - length.near) * Math.min(1, distance / light.reach), opacity };
}

const castAmbient = (lighting: SceneLighting): ShadowCast => ({ direction: AMBIENT_DIRECTION, length: SHADOW.ambient.length, opacity: SHADOW.ambient.opacity[lighting] });

/// Вісім напрямків замість довільного кута: поки світло рухається, більшість тіней лишається на місці й не перемальовується.
export function findShadowDirection(light: ViewPoint, at: ViewPoint): ViewPoint {
  if (findDistance(light, at) < 1e-6) return AMBIENT_DIRECTION;
  const angle = Math.round(Math.atan2(at.y - light.y, at.x - light.x) / EIGHTH_TURN) * EIGHTH_TURN;
  return { x: Math.cos(angle), y: Math.sin(angle) };
}

/// Сонце за краєм мапи далеко, тож його тіні всюди падають в один бік — від тієї сторони мапи, з якої воно світить.
export const findSunShadowDirection = (sun: TokenPosition) => findShadowDirection(sun, { x: 0.5, y: 0.5 });

/// Стіни тінять одне одного самою межею світла, а просто неба світло всюди, тож тінь будівлі від денного світла малюємо окремо.
/// shortcut: усі будівлі однієї висоти; своя висота кімнати — коли попросять
export function buildBuildingShadows({ lights, frame, aspect }: ShadowScene): BuildingShadow[] {
  const daylight = lights.filter((light) => light.buildings !== null);
  return (daylight[0]?.buildings ?? []).map((outline) => {
    const middle = findMiddle(outline);
    const strongest = daylight.toSorted((left, right) => Number(!left.sun) - Number(!right.sun) || findDistance(left.at, middle) - findDistance(right.at, middle))[0];
    const { direction, length, opacity } = castFromLight(middle, strongest, aspect);
    const reach = BUILDING_HEIGHT_FEET * findPerFoot(frame) * length;
    return { path: buildSweptPath(outline, { x: direction.x * reach, y: direction.y * reach }), opacity };
  });
}

function findMiddle(outline: ViewPoint[]): ViewPoint {
  const [xs, ys] = [outline.map((point) => point.x), outline.map((point) => point.y)];
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
}

/// Слід контуру, протягнутого на shift: смуга від кожної стіни й сам контур на новому місці, усе в один бік обходу для nonzero.
function buildSweptPath(outline: ViewPoint[], shift: ViewPoint): string {
  const move = (point: ViewPoint) => ({ x: point.x + shift.x, y: point.y + shift.y });
  const strips = outline.map((from, index) => {
    const to = outline[(index + 1) % outline.length];
    return [from, to, move(to), move(from)];
  });
  return [outline.map(move), ...strips].map((polygon) => buildPolygonPath(findArea(polygon) < 0 ? polygon.toReversed() : polygon)).join("");
}

const findArea = (polygon: ViewPoint[]) => polygon.reduce((area, point, index) => {
  const next = polygon[(index + 1) % polygon.length];
  return area + point.x * next.y - next.x * point.y;
}, 0);

const round = (value: number) => Math.round(value * 1000) / 1000;
export const buildPolygonPath = (polygon: ViewPoint[]) => `M${polygon.map((point) => `${round(point.x)} ${round(point.y)}`).join("L")}Z`;

/// Усе просто неба: мапа з запасом навколо, з якої за правилом evenodd вирізано будівлі.
export const buildOpenAirPath = (buildings: ViewPoint[][]) => `M${-MAP_VIEW_WIDTH} ${-MAP_VIEW_WIDTH * 20}H${MAP_VIEW_WIDTH * 2}V${MAP_VIEW_WIDTH * 21}H${-MAP_VIEW_WIDTH}Z${buildings.map(buildPolygonPath).join("")}`;
