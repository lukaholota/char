import { buildOpeningKey, type WallNode, type WallOpening, type WorldDocument, type WorldLevel, type WorldNode, type WorldNodeKind, type WorldRuntime, type WorldSettings } from "./nodes";

type NodeOf<Kind extends WorldNodeKind> = Extract<WorldNode, { kind: Kind }>;
type FieldsByKind = { [Kind in WorldNodeKind]: readonly (keyof NodeOf<Kind>)[] };

const COMMON_FIELDS = ["id", "kind", "at", "yaw"] as const;
type GmField = "name" | "group" | "level" | "isSecret" | "isLocked" | "isBarred" | "target" | "trap";
const OPENING_FIELDS = ["id", "kind", "at", "width", "height", "sill", "isOpen", "hasCurtain", "isCurtained", "hinge", "swing", "leaves"] as const satisfies readonly (keyof WallOpening)[];

/// Що гравець дізнається про вузол. Поля поза переліком до нього не доходять, тож нове поле майстра не витече саме.
const PLAYER_FIELDS = {
  terrain: ["cell", "columns", "rows", "heights", "paint", "growth"],
  hollow: ["cell", "columns", "rows", "heights", "paint"],
  cut: ["size"],
  water: ["size", "style"],
  slab: ["size", "material", "holes", "isRound"],
  wall: ["size", "material", "openings", "trim", "top", "gable"],
  stairs: ["size", "material", "turn", "isSolid", "rail"],
  ladder: ["size", "material"],
  roof: ["size", "material", "shape"],
  bridge: ["size", "style", "rise", "drop"],
  block: ["size", "material", "shape", "picture", "pictureFrame", "isSeeThrough"],
  hatch: ["size", "material", "isOpen"],
  prop: ["model", "scale", "stretch", "tint", "tilt", "pulls"],
  light: ["style", "color", "power", "reach", "isOff"],
  zone: ["size", "use", "sound"],
  asset: ["assetId", "version", "size", "scale", "isPassable"],
} as const satisfies FieldsByKind;

type DecidedField<Kind extends WorldNodeKind> = (typeof COMMON_FIELDS)[number] | (typeof PLAYER_FIELDS)[Kind][number] | GmField;
/// Поле з nodes.ts, про яке ще не вирішено, чи бачить його гравець. Тест не компілюється, доки тут не never.
export type UndecidedPlayerField = { [Kind in WorldNodeKind]: Exclude<keyof NodeOf<Kind>, DecidedField<Kind>> }[WorldNodeKind];

const GM_ONLY_ZONES = ["danger", "note"];

/// Гравець отримує лише те, що міг би побачити: таємні вузли зникають, таємні двері стають глухою стіною, засув — просто зачиненими дверима.
export function projectWorldForPlayer(document: WorldDocument, runtime: WorldRuntime): { document: WorldDocument; runtime: WorldRuntime } {
  const nodes = document.nodes.filter((node) => isShownToPlayers(node, runtime)).map((node) => projectNode(node, runtime));
  return { document: { settings: projectSettings(document.settings, nodes), nodes }, runtime: projectRuntime(nodes, runtime) };
}

export const isRevealed = (key: string, runtime: WorldRuntime) => runtime.revealed.includes(key) || runtime.openings[key] === "open";
/// Пастка завжди таємна, доки не спрацює або майстер не покаже її сам.
const isTrapShown = (id: string, runtime: WorldRuntime) => runtime.traps?.[id]?.state === "sprung" || isRevealed(id, runtime);

export function isShownToPlayers(node: WorldNode, runtime: WorldRuntime): boolean {
  if (node.kind === "zone" && node.use === "trap") return isTrapShown(node.id, runtime);
  return (!node.isSecret || isRevealed(node.id, runtime)) && !(node.kind === "zone" && GM_ONLY_ZONES.includes(node.use));
}

function pickFields<Item extends object>(item: Item, fields: readonly string[]): Item {
  return Object.fromEntries(Object.entries(item).filter(([field]) => fields.includes(field))) as Item;
}

function projectNode(node: WorldNode, runtime: WorldRuntime): WorldNode {
  const shown = pickFields(node, [...COMMON_FIELDS, ...PLAYER_FIELDS[node.kind]]);
  if (shown.kind === "wall") return { ...shown, openings: projectOpenings(shown, runtime) };
  /// Важіль видно, а що він перемикає — ні.
  return shown.kind === "prop" && shown.pulls ? { ...shown, pulls: [] } : shown;
}

const projectOpenings = (node: WallNode, runtime: WorldRuntime): WallNode["openings"] =>
  node.openings
    .filter((opening) => !opening.isSecret || isRevealed(buildOpeningKey(node.id, opening.id), runtime))
    .map((opening) => pickFields(opening, OPENING_FIELDS));

function projectSettings({ hour, weather, windPercent, isUnderground, ground, sight, underlay, levels }: WorldSettings, nodes: readonly WorldNode[]): WorldSettings {
  return { hour, weather, windPercent, isUnderground, ground, ...(sight ? { sight } : {}), ...(underlay?.shownTo === "all" || underlay?.shownTo === "seen" ? { underlay } : {}), levels: projectLevels(levels, nodes) };
}

/// Поверх, на якому гравцеві ще нічого не видно, видав би таємний льох; назву поверху майстер писав для себе.
const projectLevels = (levels: readonly WorldLevel[], nodes: readonly WorldNode[]): WorldLevel[] =>
  levels
    .filter(({ fromMm, toMm }) => nodes.some(({ at }) => at[1] >= fromMm && at[1] < toMm))
    .sort((one, other) => one.fromMm - other.fromMm)
    .map(({ fromMm, toMm }, index) => ({ id: `level-${index + 1}`, name: `Поверх ${index + 1}`, fromMm, toMm }));

function projectRuntime(nodes: readonly WorldNode[], runtime: WorldRuntime): WorldRuntime {
  const known = new Set(nodes.flatMap((node) => (node.kind === "wall" ? node.openings.map((opening) => buildOpeningKey(node.id, opening.id)) : [node.id])));
  const pickKnown = <Value>(record: Record<string, Value>) => Object.entries(record).filter(([key]) => known.has(key));
  return {
    openings: Object.fromEntries(pickKnown(runtime.openings).map(([key, state]) => [key, state === "barred" ? "closed" : state])),
    lights: Object.fromEntries(pickKnown(runtime.lights)),
    revealed: [],
    ...(runtime.hour === undefined ? {} : { hour: runtime.hour }),
    ...(runtime.weather === undefined ? {} : { weather: runtime.weather }),
    ...(runtime.curtains ? { curtains: Object.fromEntries(pickKnown(runtime.curtains)) } : {}),
  };
}
