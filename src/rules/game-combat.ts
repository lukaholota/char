import type { MapCreatureView } from "@/rules/game-map-creatures";
import { parseAbilityScore } from "@/rules/wildshape";
import { countD20Dice, type D20Mode } from "@/rules/dice-roll";

export const INITIATIVE_LIMITS = { min: -99, max: 99 } as const;

/// sceneId — сцена, на якій іде бій; вона може бути не тією, яку бачать гравці. null — бій без мапи.
export type CombatState = { round: number | null; turn: number | null; currentCombatantId: number | null; sceneId: number | null };

export type CombatantRow = {
  id: number;
  persId: number | null;
  gameMapCreatureId: number | null;
  /// null — герой у бою, але ще не кинув ініціативу сам.
  initiative: number | null;
  initiativeBonus: number;
  sortTiebreak: number;
};

/// Кого майстер вибрав на мапі для бою; null — усіх, хто на сцені бою.
export type CombatPick = { persIds: readonly number[]; creatureIds: readonly number[] } | null;

export type CombatPresence = { persIds: ReadonlySet<number>; creatureIds: ReadonlySet<number> };

export type CombatHeroView = { persId: number; userId: number; name: string; avatarUrl: string | null };

/// Бонус ініціативи гравцям не віддається: за ним можна вирахувати Спритність прихованої істоти.
export type CombatantView = { id: number; initiative: number | null; hero: CombatHeroView | null; creature: MapCreatureView | null };
export type CombatView = { round: number; currentId: number | null; sceneId: number | null; combatants: CombatantView[] };

export type TurnPosition = { round: number; index: number };

export function rollD20(random: () => number = Math.random): number {
  return 1 + Math.floor(random() * 20);
}

export function rollInitiative(bonus: number, random?: () => number, mode: D20Mode = "NORMAL"): number {
  const rolls = Array.from({ length: countD20Dice(mode) }, () => rollD20(random));
  return (mode === "DISADVANTAGE" ? Math.min(...rolls) : Math.max(...rolls)) + bonus;
}

/// Бонус істоти — модифікатор Спритності зі статблока: «16 (+3)» дає +3, відсутня Спритність — 0.
export function findCreatureInitiativeBonus(dexterityText: string | undefined): number {
  const score = parseAbilityScore(dexterityText ?? "");
  return score === null ? 0 : Math.floor((score - 10) / 2);
}

export function parseInitiative(raw: unknown): number | null {
  if (!Number.isInteger(raw)) return null;
  const value = raw as number;
  return value >= INITIATIVE_LIMITS.min && value <= INITIATIVE_LIMITS.max ? value : null;
}

const MAX_PICKED = 500;
const isIdList = (value: unknown): value is number[] => Array.isArray(value) && value.length <= MAX_PICKED && value.every((id) => Number.isInteger(id) && id > 0);

/// undefined — запит зіпсований; null — вибору немає, в бій ідуть усі.
export function parseCombatPick(raw: unknown): CombatPick | undefined {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== "object") return undefined;
  const { persIds, creatureIds } = raw as Record<string, unknown>;
  if (!isIdList(persIds) || !isIdList(creatureIds) || persIds.length + creatureIds.length === 0) return undefined;
  return { persIds, creatureIds };
}

export function parseTurnStep(raw: unknown): 1 | -1 | null {
  return raw === 1 || raw === -1 ? raw : null;
}

/// Вища ініціатива, за рівності — вищий бонус, далі збережений жереб; id робить порядок стабільним. Хто ще не кинув — у кінці.
export function sortCombatants<Row extends Pick<CombatantRow, "id" | "initiative" | "initiativeBonus" | "sortTiebreak">>(rows: readonly Row[]): Row[] {
  const rank = (row: Row) => row.initiative ?? Number.NEGATIVE_INFINITY;
  return [...rows].sort((a, b) => rank(b) - rank(a) || b.initiativeBonus - a.initiativeBonus || b.sortTiebreak - a.sortTiebreak || a.id - b.id);
}

export function clampInitiative(total: number): number {
  return Math.min(INITIATIVE_LIMITS.max, Math.max(INITIATIVE_LIMITS.min, total));
}

/// Герой на сцені бою, якщо там стоїть його токен або саме її бачить його гравець.
export function isHeroAtScene(hero: { hasToken: boolean; sceneId: number | null }, sceneId: number | null): boolean {
  return hero.hasToken || hero.sceneId === sceneId;
}

/// У бою лишаються герої, чий персонаж ще у кімнаті, і істоти, що ще є на мапі.
export function findCombatOrder(rows: readonly CombatantRow[], presence: CombatPresence): CombatantRow[] {
  const isPresent = (row: CombatantRow) =>
    row.persId !== null ? presence.persIds.has(row.persId) : row.gameMapCreatureId !== null && presence.creatureIds.has(row.gameMapCreatureId);
  return sortCombatants(rows.filter(isPresent));
}

/// Поки поточний учасник у списку, хід тримається за ним. Якщо його прибрали з мапи, список зсунувся
/// і збережений номер уже вказує на наступного.
export function findTurnIndex(orderedIds: readonly number[], currentId: number | null, savedIndex: number): number {
  const index = currentId === null ? -1 : orderedIds.indexOf(currentId);
  if (index >= 0) return index;
  return savedIndex < orderedIds.length ? savedIndex : 0;
}

/// Єдина відповідь на «чий хід»: order — уся черга сцени, разом із тими, кого глядач не бачить.
export function findCurrentCombatantId(order: readonly Pick<CombatantRow, "id">[], { currentCombatantId, turn }: Pick<CombatState, "currentCombatantId" | "turn">): number | null {
  return order[findTurnIndex(order.map(({ id }) => id), currentCombatantId, turn ?? 0)]?.id ?? null;
}

export function moveTurn(position: TurnPosition, combatantCount: number, step: 1 | -1): TurnPosition {
  if (combatantCount === 0) return position;
  if (step === 1) return position.index + 1 < combatantCount ? { round: position.round, index: position.index + 1 } : { round: position.round + 1, index: 0 };
  if (position.index > 0) return { round: position.round, index: position.index - 1 };
  return position.round > 1 ? { round: position.round - 1, index: combatantCount - 1 } : position;
}

type CombatViewInput = {
  state: CombatState;
  rows: readonly CombatantRow[];
  heroesByPersId: ReadonlyMap<number, CombatHeroView>;
  creatures: readonly MapCreatureView[];
  placedCreatureIds: ReadonlySet<number>;
};

/// Істоти беруться з уже відфільтрованих для глядача видів: прихована майстром істота лишається прихованою.
/// Коли ходить саме вона, currentId — null: глядач знає лише, що хід не його.
export function buildCombatView({ state, rows, heroesByPersId, creatures, placedCreatureIds }: CombatViewInput): CombatView | null {
  if (state.round === null) return null;
  const creaturesById = new Map(creatures.map((creature) => [creature.id, creature]));
  const persIds = new Set(heroesByPersId.keys());
  const order = findCombatOrder(rows, { persIds, creatureIds: new Set(creaturesById.keys()) });
  const currentId = findCurrentCombatantId(findCombatOrder(rows, { persIds, creatureIds: placedCreatureIds }), state);
  const combatants = order.map((row) => ({
    id: row.id,
    initiative: row.initiative,
    hero: row.persId === null ? null : (heroesByPersId.get(row.persId) ?? null),
    creature: row.gameMapCreatureId === null ? null : (creaturesById.get(row.gameMapCreatureId) ?? null),
  }));
  return { round: state.round, currentId: order.some((row) => row.id === currentId) ? currentId : null, sceneId: state.sceneId, combatants };
}

type CombatCandidates = { heroes: readonly { persId: number; name: string }[]; creatures: readonly MapCreatureView[] | null };

/// Кого додасть «Додати в бій»: героїв і поставлених істот сцени бою, яких ще немає в черзі.
/// Без істот сцени бою (майстер дивиться іншу) відповідь невідома — null.
export function findCombatNewcomers(combat: CombatView, { heroes, creatures }: CombatCandidates): string[] | null {
  if (creatures === null) return null;
  const heroIds = new Set(combat.combatants.flatMap((combatant) => (combatant.hero ? [combatant.hero.persId] : [])));
  const creatureIds = new Set(combat.combatants.flatMap((combatant) => (combatant.creature ? [combatant.creature.id] : [])));
  return [
    ...heroes.filter((hero) => !heroIds.has(hero.persId)).map((hero) => hero.name),
    ...creatures.filter((creature) => creature.token !== null && !creatureIds.has(creature.id)).map((creature) => creature.label),
  ];
}
