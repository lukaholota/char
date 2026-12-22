import { FEET_PER_CELL, MAP_VIEW_WIDTH, findViewUnitsPerFoot, toViewPoint, type MapFrame } from "./game-grid";
import { isOnMap, OFF_MAP_REACH, type TokenPosition } from "./game-map";
import { parseHexColor } from "./map-colors";
import { buildVisibilityPolygon, isPointInPolygon, type SightSegment, type ViewPoint } from "./map-visibility";
import { isInsideOutlines } from "./wall-outlines";

export const SCENE_LIGHTINGS = ["off", "bright", "dim", "dark"] as const;
export type SceneLighting = (typeof SCENE_LIGHTINGS)[number];
export const LIGHT_EFFECTS = ["steady", "flicker", "pulse"] as const;
export type LightEffect = (typeof LIGHT_EFFECTS)[number];
/// Як темний зір малює неосвітлену темряву: сірим, притемнено-синім чи «тепловізором» (інфразір старих редакцій).
export const DARKVISION_LOOKS = ["grey", "dim", "heat"] as const;
export type DarkvisionLook = (typeof DARKVISION_LOOKS)[number];
export type TokenLight = { brightFeet: number; dimFeet: number };
/// Напрямок — градуси за годинниковою стрілкою від «праворуч»; 360° конуса — звичайне коло. Колір null — тепле світло без барви.
export type LightLook = { color: string | null; coneDegrees: number; directionDegrees: number; effect: LightEffect; flickerSpeed?: number };
/// Сонце в зеніті кидає густі короткі тіні, низьке — довгі й напівпрозорі; обидва світять на всю мапу, фути для них не важать.
export const SUN_KINDS = ["zenith", "low"] as const;
export type SunKind = (typeof SUN_KINDS)[number];
export type LightSource = TokenLight & { at: TokenPosition; look: LightLook; sun?: SunKind | null };
/// Світло сцени буває денним; смолоскип у руці того, хто стоїть за краєм мапи, — ні.
export type SightLight = LightSource & { isDaylight?: boolean };
export type SceneLightView = LightSource & { id: number; isOn: boolean };
export type Eye = { at: TokenPosition; darkvisionFeet: number };
export type SightInput = { lighting: SceneLighting; segments: SightSegment[]; outlines?: ViewPoint[][]; lights: SightLight[]; eyes: Eye[]; frame: MapFrame | null; aspect: number };
export type PointSight = "bright" | "dim" | "hidden";

/// buildings є лише в денного світла: просто неба воно всюди, а всередині будівель — тільки в polygon, крізь вікна й відчинені двері.
export type LitArea = { at: ViewPoint; polygon: ViewPoint[]; bright: number; reach: number; look: LightLook; sun: SunKind | null; buildings: ViewPoint[][] | null };
export type SeeingEye = { at: ViewPoint; polygon: ViewPoint[]; darkvision: number; ownCell: number };
export type SceneSight = { lighting: Exclude<SceneLighting, "off">; aspect: number; eyes: SeeingEye[]; lights: LitArea[] };

export const LIGHT_LIMITS = { perScene: 100, feet: 300, cone: { min: 15, max: 360, step: 15 }, directionStep: 15 } as const;
export const FLICKER_SPEED = { min: 25, max: 200, step: 25, default: 100 } as const;
export const DEFAULT_LIGHT_LOOK: LightLook = { color: null, coneDegrees: 360, directionDegrees: 0, effect: "steady" };
/// Око завжди бачить свою клітинку, щоб у темряві гравець не загубив токен.
export const OWN_CELL_FEET = FEET_PER_CELL;

/// Числа з PHB; конус задано лише «Ліхтарю-прожектору».
export const LIGHT_PRESETS: Array<TokenLight & { key: string; name: string; coneDegrees?: number; sun?: SunKind }> = [
  { key: "candle", name: "Свічка", brightFeet: 5, dimFeet: 5 },
  { key: "torch", name: "Смолоскип", brightFeet: 20, dimFeet: 20 },
  { key: "hooded-lantern", name: "Ліхтар з капюшоном", brightFeet: 30, dimFeet: 30 },
  { key: "bullseye-lantern", name: "Ліхтар-прожектор", brightFeet: 60, dimFeet: 60, coneDegrees: 60 },
  { key: "light", name: "Світло", brightFeet: 20, dimFeet: 20 },
  { key: "daylight", name: "Денне світло", brightFeet: 60, dimFeet: 60 },
  { key: "dancing-lights", name: "Мерехтливі вогники", brightFeet: 0, dimFeet: 10 },
];

export const SUN_PRESETS: typeof LIGHT_PRESETS = [
  { key: "sun-zenith", name: "Сонце в зеніті", brightFeet: 60, dimFeet: 60, sun: "zenith" },
  { key: "sun-low", name: "Низьке сонце", brightFeet: 60, dimFeet: 60, sun: "low" },
];

/// Звідки світить сонце; порядок — рядками зверху вниз, без середини мапи.
export const SUN_SIDES: Array<{ at: TokenPosition; label: string }> = [
  { at: { x: -0.25, y: -0.25 }, label: "Згори ліворуч" },
  { at: { x: 0.5, y: -0.25 }, label: "Згори" },
  { at: { x: 1.25, y: -0.25 }, label: "Згори праворуч" },
  { at: { x: -0.25, y: 0.5 }, label: "Ліворуч" },
  { at: { x: 1.25, y: 0.5 }, label: "Праворуч" },
  { at: { x: -0.25, y: 1.25 }, label: "Знизу ліворуч" },
  { at: { x: 0.5, y: 1.25 }, label: "Знизу" },
  { at: { x: 1.25, y: 1.25 }, label: "Знизу праворуч" },
];

const isFeet = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= LIGHT_LIMITS.feet;
const isShareInReach = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= -OFF_MAP_REACH && value <= 1 + OFF_MAP_REACH;
const parseSun = (raw: unknown): SunKind | null => SUN_KINDS.find((sun) => sun === raw) ?? null;
const isWhole = (value: unknown, min: number, max: number): value is number => Number.isInteger(value) && (value as number) >= min && (value as number) <= max;
const isLightEffect = (value: unknown): value is LightEffect => LIGHT_EFFECTS.some((effect) => effect === value);

export function parseSceneLighting(raw: unknown): SceneLighting | null {
  return SCENE_LIGHTINGS.find((lighting) => lighting === raw) ?? null;
}

export function parseDarkvisionLook(raw: unknown): DarkvisionLook | null {
  return DARKVISION_LOOKS.find((look) => look === raw) ?? null;
}

export function parseTokenLight(raw: unknown): TokenLight | null {
  if (!raw || typeof raw !== "object") return null;
  const { brightFeet, dimFeet } = raw as Record<string, unknown>;
  return isFeet(brightFeet) && isFeet(dimFeet) ? { brightFeet, dimFeet } : null;
}

/// Світло без вигляду (імпорт UVTT, стара вкладка) — звичайне коло.
export function parseLightLook(raw: unknown): LightLook | null {
  if (raw === undefined) return DEFAULT_LIGHT_LOOK;
  if (!raw || typeof raw !== "object") return null;
  const { color, coneDegrees, directionDegrees, effect, flickerSpeed } = raw as Record<string, unknown>;
  const hex = parseHexColor(color);
  if ((color !== null && hex === null) || !isWhole(coneDegrees, LIGHT_LIMITS.cone.min, LIGHT_LIMITS.cone.max) || !isWhole(directionDegrees, 0, 359) || !isLightEffect(effect)) return null;
  if (flickerSpeed !== undefined && !isWhole(flickerSpeed, FLICKER_SPEED.min, FLICKER_SPEED.max)) return null;
  return { color: hex, coneDegrees, directionDegrees, effect, ...(flickerSpeed !== undefined && flickerSpeed !== FLICKER_SPEED.default ? { flickerSpeed } : {}) };
}

export function parseLightSource(raw: unknown): LightSource | null {
  const light = parseTokenLight(raw);
  const { at, look: rawLook, sun: rawSun = null } = (raw ?? {}) as { at?: { x?: unknown; y?: unknown }; look?: unknown; sun?: unknown };
  const sun = parseSun(rawSun);
  if (sun !== rawSun) return null;
  const look = parseLightLook(rawLook);
  return light && look && isShareInReach(at?.x) && isShareInReach(at?.y) ? { ...light, at: { x: at.x, y: at.y }, look, ...(sun ? { sun } : {}) } : null;
}

type SceneLightRow = { id: number; x: number; y: number; brightFeet: number; dimFeet: number; isOn: boolean; color: string | null; coneDegrees: number; directionDegrees: number; effect: string; flickerSpeed?: number; sun?: string | null };

export function buildSceneLightViews(rows: SceneLightRow[], isGm: boolean): SceneLightView[] {
  return rows
    .filter((row) => isGm || row.isOn)
    .map(({ id, x, y, brightFeet, dimFeet, isOn, sun, ...look }) => ({ id, at: { x, y }, brightFeet, dimFeet, isOn, sun: parseSun(sun), look: parseLightLook(look) ?? DEFAULT_LIGHT_LOOK }));
}

export const hasLight = (light: TokenLight | null): light is TokenLight => Boolean(light && light.brightFeet + light.dimFeet > 0);

export const isDaylight = (light: LightSource) => Boolean(light.sun) || !isOnMap(light.at);

export type BuildPolygon = typeof buildVisibilityPolygon;

/// Усе, що потрібно шару й токенам: многокутники очей і світла пораховані один раз; buildPolygon клієнт кешує між кадрами.
export function buildSceneSight(input: SightInput, buildPolygon: BuildPolygon = buildVisibilityPolygon, lights = buildLitAreas(input, buildPolygon)): SceneSight | null {
  const { lighting, segments, eyes, frame, aspect } = input;
  if (lighting === "off") return null;
  const perFoot = frame ? findViewUnitsPerFoot(frame) : 0;
  return {
    lighting,
    aspect,
    eyes: eyes.map((eye) => {
      const at = toViewPoint(eye.at, aspect);
      return { at, polygon: buildPolygon(at, segments, findMapDiagonal(aspect)), darkvision: eye.darkvisionFeet * perFoot, ownCell: OWN_CELL_FEET * perFoot };
    }),
    lights,
  };
}

const findMapDiagonal = (aspect: number) => Math.hypot(MAP_VIEW_WIDTH, MAP_VIEW_WIDTH / aspect);

/// Освітлені місця потрібні й тіням, тож рахуються також із вимкненим освітленням. Денному світлу сітка не потрібна.
export function buildLitAreas({ lights, segments, outlines = [], frame, aspect }: Omit<SightInput, "lighting" | "eyes">, buildPolygon: BuildPolygon = buildVisibilityPolygon): LitArea[] {
  const perFoot = frame ? findViewUnitsPerFoot(frame) : 0;
  return lights.filter(hasLight).flatMap((light) => {
    if (light.isDaylight) return [buildDaylightArea(light, segments, outlines, aspect, buildPolygon)];
    return perFoot ? [buildLitArea(light, segments, perFoot, aspect, buildPolygon)] : [];
  });
}

function buildLitArea(light: LightSource, segments: SightSegment[], perFoot: number, aspect: number, buildPolygon: BuildPolygon): LitArea {
  const at = toViewPoint(light.at, aspect);
  const reach = (light.brightFeet + light.dimFeet) * perFoot;
  const polygon = buildPolygon(at, segments, reach);
  const { coneDegrees, directionDegrees } = light.look;
  return { at, polygon: coneDegrees < 360 ? clipPolygonToCone(at, polygon, directionDegrees, coneDegrees) : polygon, bright: light.brightFeet * perFoot, reach, look: light.look, sun: null, buildings: null };
}

/// Від найдальшого дозволеного місця до протилежного кута — півтори діагоналі; запас ховає мʼякий край кола.
const DAYLIGHT_REACH_DIAGONALS = 2;

function buildDaylightArea(light: LightSource, segments: SightSegment[], outlines: ViewPoint[][], aspect: number, buildPolygon: BuildPolygon): LitArea {
  const at = toViewPoint(light.at, aspect);
  const reach = findMapDiagonal(aspect) * DAYLIGHT_REACH_DIAGONALS;
  return { at, polygon: buildPolygon(at, segments, reach), bright: light.brightFeet > 0 ? reach : 0, reach, look: { ...light.look, coneDegrees: 360 }, sun: light.sun ?? null, buildings: outlines };
}

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
const findTurn = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

/// Многокутник видимості впорядкований за кутом навколо джерела, тож конус — це його вершини всередині кута плюс точки на двох краях.
export function clipPolygonToCone(at: ViewPoint, polygon: ViewPoint[], directionDegrees: number, coneDegrees: number): ViewPoint[] {
  if (polygon.length < 3) return polygon;
  const middle = toRadians(directionDegrees);
  const half = toRadians(coneDegrees) / 2;
  const findOffset = (point: ViewPoint) => findTurn(Math.atan2(point.y - at.y, point.x - at.x) - middle);
  const inside = polygon.filter((point) => Math.abs(findOffset(point)) < half).toSorted((left, right) => findOffset(left) - findOffset(right));
  return [at, castToPolygonEdge(at, middle - half, polygon), ...inside, castToPolygonEdge(at, middle + half, polygon)];
}

function castToPolygonEdge(at: ViewPoint, angle: number, polygon: ViewPoint[]): ViewPoint {
  const ray = { x: Math.cos(angle), y: Math.sin(angle) };
  let nearest = Infinity;
  for (let index = 0; index < polygon.length; index++) {
    const start = polygon[index];
    const end = polygon[(index + 1) % polygon.length];
    const edge = { x: end.x - start.x, y: end.y - start.y };
    const denominator = ray.x * edge.y - ray.y * edge.x;
    if (Math.abs(denominator) < 1e-12) continue;
    const gap = { x: start.x - at.x, y: start.y - at.y };
    const distance = (gap.x * edge.y - gap.y * edge.x) / denominator;
    const share = (gap.x * ray.y - gap.y * ray.x) / denominator;
    if (distance > 0 && share >= 0 && share <= 1) nearest = Math.min(nearest, distance);
  }
  return Number.isFinite(nearest) ? { x: at.x + ray.x * nearest, y: at.y + ray.y * nearest } : at;
}

export const findDistance = (from: ViewPoint, to: ViewPoint) => Math.hypot(to.x - from.x, to.y - from.y);

export function isLitBy(light: LitArea, at: ViewPoint): boolean {
  if (light.buildings && !isInsideOutlines(at, light.buildings)) return true;
  return findDistance(light.at, at) <= light.reach && isPointInPolygon(at, light.polygon);
}

/// Точку видно, якщо до неї є пряма лінія від ока і її освітлено, або вона в темнозорі того самого ока.
export function findPointSight(point: TokenPosition, sight: SceneSight): PointSight {
  const at = toViewPoint(point, sight.aspect);
  const seeing = sight.eyes.filter((eye) => isPointInPolygon(at, eye.polygon));
  if (!seeing.length) return "hidden";
  const lit = sight.lights.filter((light) => isLitBy(light, at));
  const inDarkvision = seeing.some((eye) => findDistance(eye.at, at) <= eye.darkvision);
  if (sight.lighting === "bright" || lit.some((light) => findDistance(light.at, at) <= light.bright) || (sight.lighting === "dim" && inDarkvision)) return "bright";
  if (sight.lighting === "dim" || lit.length || inDarkvision || seeing.some((eye) => findDistance(eye.at, at) <= eye.ownCell)) return "dim";
  return "hidden";
}

/// Велику істоту видно, якщо видно її центр або будь-який кут її квадрата.
export function isTokenSeen(position: TokenPosition, sizeCells: number, sight: SceneSight, frame: MapFrame | null): boolean {
  if (findPointSight(position, sight) !== "hidden") return true;
  if (!frame) return false;
  const half = { x: (sizeCells / frame.grid.columns) * 0.45, y: ((sizeCells / frame.grid.columns) * frame.aspect) * 0.45 };
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].some(([dx, dy]) => findPointSight({ x: position.x + dx * half.x, y: position.y + dy * half.y }, sight) !== "hidden");
}
