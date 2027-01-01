import { z } from "zod";
import type { Ruleset } from "@/rules/spell-buffs";
import type { CreatureRecipe } from "./creatures/creature-recipe";
import type { ClipActs } from "./assets/clip-acts";
import type { HiddenGroup } from "./combat/hidden-groups";
import { LIVE_BUILDS } from "./combat/live-builds";
import type { HeroAppearance } from "./appearance";
import type { WorldProblem } from "./inspect";
import type { WorldLootView } from "./loot";
import { lootAnswer, lootChange, lootDropping, lootGiving, lootPlacing, lootTaking } from "./loot-commands";
import { WEATHERS, WORLD_LIMITS, type WorldDocument, type WorldNode, type WorldRuntime, type WorldSettings } from "./nodes";
import { parseWorldNode, parseWorldSettings } from "./parse";
import { GROUP_LIMIT, WAYPOINTS_LIMIT, WORLD_MOVE_MODES, type PathFailure, type WorldMoveMode } from "./path";
import { rowNumber } from "./row-number";
import type { Vec3Mm } from "./units";
import { zoneCasting, zoneMoving, zoneRemoval, zoneShowing } from "./zone-commands";
import type { ZoneView } from "./zones";
import type { CreatureAura } from "./creatures/creature-aura";

export type WorldActorRef = { kind: "hero"; memberId: number } | { kind: "creature"; creatureId: number };
export const buildActorKey = (actor: WorldActorRef) => (actor.kind === "hero" ? `hero:${actor.memberId}` : `creature:${actor.creatureId}`);

const id = rowNumber;
const nodeId = z.string().min(1).max(40);
const reach = WORLD_LIMITS.reachMm;
const point = z.tuple([z.number().int().min(-reach).max(reach), z.number().int().min(-WORLD_LIMITS.heightMm).max(WORLD_LIMITS.heightMm), z.number().int().min(-reach).max(reach)]);
const hero = z.object({ kind: z.literal("hero"), memberId: id });
const actor = z.discriminatedUnion("kind", [hero, z.object({ kind: z.literal("creature"), creatureId: id })]);
const base = { v: z.literal(1), commandId: z.uuid() };

const command = z.discriminatedUnion("kind", [
  z.object({ ...base, kind: z.literal("move"), actor, expect: z.object({ actorRev: id, geometryKey: z.string().max(64) }), goal: point, from: point.optional(), via: z.array(point).max(WAYPOINTS_LIMIT).optional(), mode: z.enum(WORLD_MOVE_MODES) }),
  z.object({ ...base, kind: z.literal("place"), actor, goal: point }),
  z.object({ ...base, kind: z.literal("remove"), actor }),
  z.object({ ...base, kind: z.literal("enter") }),
  z.object({ ...base, kind: z.literal("opening"), key: z.string().min(1).max(81), state: z.enum(["open", "closed", "barred"]) }),
  z.object({ ...base, kind: z.literal("light"), nodeId, state: z.enum(["on", "off"]) }),
  z.object({ ...base, kind: z.literal("reveal"), key: z.string().min(1).max(81), isRevealed: z.boolean() }),
  z.object({ ...base, kind: z.literal("budget"), actor, change: z.enum(["dash", "stand"]) }),
  /// Дальність бере сервер із просторового профілю закляття, не з команди.
  z.object({ ...base, kind: z.literal("teleport"), actor, goal: point, spell: z.string().min(1).max(80) }),
  /// Одна дія створює істоту й ставить її: повтор тієї самої команди другої не дасть.
  z.object({ ...base, kind: z.literal("summon"), actor: hero, spellEngName: z.string().min(1).max(80), creatureKey: z.string().min(1).max(80), goal: point }),
  /// from — точка, від якої відштовхують.
  z.object({ ...base, kind: z.literal("push"), actor, from: point, feet: z.number().int().multipleOf(5).min(5).max(100) }),
  z.object({ ...base, kind: z.literal("gather"), actors: z.array(actor).min(2).max(GROUP_LIMIT).refine((actors) => new Set(actors.map(buildActorKey)).size === actors.length), goal: point }),
  /// Куди веде зона, знає лише сервер.
  z.object({ ...base, kind: z.literal("pass"), actor, zoneId: nodeId }),
  z.object({ ...base, kind: z.literal("pass-close"), zoneId: nodeId }),
  z.object({ ...base, kind: z.literal("pull"), nodeId }),
  z.object({ ...base, kind: z.literal("curtain"), key: z.string().min(1).max(81), state: z.enum(["open", "drawn"]) }),
  z.object({ ...base, kind: z.literal("trap"), zoneId: nodeId, answer: z.enum(["sprung", "missed", "rearm", "show"]) }),
  /// Правки світу під час гри, лише для майстра. liveId збірки виводиться з commandId команди, що її поставила.
  z.object({ ...base, kind: z.literal("live-place"), build: z.enum(LIVE_BUILDS), at: point, yaw: z.number().int().min(0).max(359) }),
  z.object({ ...base, kind: z.literal("live-passage"), at: point, to: z.union([z.object({ scene: id }), z.object({ at: point })]) }),
  z.object({ ...base, kind: z.literal("live-remove"), liveId: z.string().regex(/^live-[0-9a-f]{12}$/) }),
  /// null — повернути годину чи погоду світу.
  z.object({ ...base, kind: z.literal("hour"), hour: z.number().min(0).max(24).nullable() }),
  z.object({ ...base, kind: z.literal("weather"), weather: z.enum(WEATHERS).nullable() }),
  /// group null — вузли без групи, сховані після публікації; їх можна лише повернути.
  z.object({ ...base, kind: z.literal("group-hide"), group: z.string().min(1).max(40).nullable(), isHidden: z.boolean() }),
  z.object({ ...base, kind: z.literal("loot-place"), at: point, ...lootPlacing }),
  z.object({ ...base, kind: z.literal("loot-change"), ...lootChange }),
  z.object({ ...base, kind: z.literal("loot-remove"), lootId: id }),
  z.object({ ...base, kind: z.literal("loot-take"), actor: hero, ...lootTaking }),
  z.object({ ...base, kind: z.literal("loot-drop"), actor: hero, ...lootDropping }),
  z.object({ ...base, kind: z.literal("loot-give"), actor: hero, ...lootGiving }),
  z.object({ ...base, kind: z.literal("loot-answer"), ...lootAnswer }),
  z.object({ ...base, kind: z.literal("zone-cast"), actor, ...zoneCasting }),
  z.object({ ...base, kind: z.literal("zone-remove"), ...zoneRemoval }),
  z.object({ ...base, kind: z.literal("zone-show"), ...zoneShowing }),
  z.object({ ...base, kind: z.literal("zone-move"), goal: point, ...zoneMoving }),
]);

export type WorldCommand = z.infer<typeof command>;
export type WorldCommandKind = WorldCommand["kind"];

export function parseWorldCommand(value: unknown): WorldCommand | null {
  const result = command.safeParse(value);
  return result.success ? result.data : null;
}

export type WorldRefusal = PathFailure | "stale" | "forbidden" | "out_of_turn" | "too_far" | "locked" | "occupied" | "gone" | "archived";
export type WorldMoveResult = { points: Vec3Mm[]; costMm: number; durationMs: number; supportId: string | null; actorRev: number };
/// Шкоду від падіння кидає майстер звичайним кидком: сервер лише каже, скільки к6.
export type WorldPushResult = { movedMm: number; stoppedBy: "wall" | "actor" | null; fallMm: number; dice: number };
/// `message` в успіху — примітка: герой пройшов частину шляху й далі не може.
export type WorldReply = { ok: true; commandId: string; message?: string; move?: WorldMoveResult; push?: WorldPushResult } | { ok: false; reason: WorldRefusal; message: string };

const REFUSAL_MESSAGES: Record<WorldRefusal, string> = {
  stale: "Світ щойно змінився — спробуйте ще раз",
  blocked: "Туди не пройти",
  out_of_range: "Не вистачає руху",
  invalid: "Тут не стати",
  forbidden: "Це може зробити лише майстер або власник героя",
  out_of_turn: "Зараз не ваш хід",
  too_far: "Підійдіть ближче",
  locked: "Замкнено",
  occupied: "Місце вже зайняте",
  gone: "Цього вже немає у світі",
  archived: "Кампанію заархівовано",
};
export const refuseCommand = (reason: WorldRefusal): WorldReply => ({ ok: false, reason, message: REFUSAL_MESSAGES[reason] });

/// ageMs — давність руху за годинником сервера: старий рух не програється після перепідключення. Відʼємна, коли рух починається після попереднього.
export type WorldActorMove = { points: Vec3Mm[]; durationMs: number; ageMs: number; mode: WorldMoveMode };
export type WorldActorView = {
  key: string;
  at: Vec3Mm;
  supportId: string | null;
  facing: number;
  mode: WorldMoveMode;
  revision: number;
  size: string;
  canMove: boolean;
  isFoe: boolean;
  /// null — немає вигляду в 3D або герой у подобі: стоїть фігурка з портретом.
  look: HeroAppearance | null;
  model?: { assetId: number; version: number; acts?: ClipActs };
  /// Рецепт моделі істоти чи подоби; самого ключа істоти з бестіарію тут немає.
  creature?: CreatureRecipe;
  /// Літун, що висить над землею й без польоту за наказом.
  hoverMm?: number;
  /// Що коїться довкола епічного ворога, поки він на ногах.
  aura?: CreatureAura;
  /// Лише для тих, ким глядач керує: чужі Сила й швидкості — таємниця.
  /// budgetsMm — межа ходу для режиму зі станами й ривками, до віднімання витраченого; 0 — режим недоступний.
  ability?: { strength: number; ownSpeeds: ("climb" | "swim")[]; budgetsMm: Record<WorldMoveMode, number>; isCrawling?: boolean; ruleset?: Ruleset };
  /// Герой чекає рішення майстра; знають лише власник і майстер. Немає поля — не чекає.
  isHeld?: true;
  move: WorldActorMove | null;
};
/// Який вигляд матиме той, кого майстер ще тільки несе на сцену.
export type WorldNewcomer = Pick<WorldActorView, "size" | "look" | "model" | "creature" | "hoverMm" | "aura">;
/// spentMm — пройдене за хід, dashes — зроблені ривки; обидва бачить лише той, хто цим учасником керує.
export type WorldTurnView = { key: string; spentMm: number; dashes: number };
export type WorldSnapshot = {
  geometryKey: string;
  document: WorldDocument | null;
  runtime: WorldRuntime;
  /// Картинка мапи на землі; де вона лежить — settings.underlay.
  /// При shownTo seen гравець адреси не має: йому сервер ріже побачене шматками.
  underlayUrl: string | null;
  actors: WorldActorView[];
  turn: WorldTurnView | null;
  zones: ZoneView[];
  loot: WorldLootView;
  /// Лише майстрові: що він сховав під час гри.
  hiddenGroups?: HiddenGroup[];
};

export type DraftNode = { revision: number; doc: WorldNode };
/// settingsRevision стежить лише за налаштуваннями світу: вузли мають власні ревізії.
export type WorldDraft = { draftRevision: number; settingsRevision?: number; publishedRevision: number; settings: WorldSettings; nodes: DraftNode[]; versions: { revision: number; createdAt: string }[] };
/// baseRevision null — вузла ще не було; doc null — вузол видалено.
export type DraftEdit = { nodeId: string; baseRevision: number | null; doc: WorldNode | null };
export type DraftConflict = { nodeId: string; revision: number | null; doc: WorldNode | null };
export type DraftReply =
  | { ok: true; draftRevision: number; settingsRevision?: number }
  | { ok: false; reason: "conflict"; conflicts: DraftConflict[]; settings?: { revision: number; value: WorldSettings } }
  | { ok: false; reason: "invalid" | "forbidden" | "too_many"; message: string };
export type PublishReply = { ok: true; publishedRevision: number; problems: WorldProblem[] } | { ok: false; reason: "stale" | "problems" | "forbidden"; problems: WorldProblem[] };

export const DRAFT_EDITS_LIMIT = 1000;
const draftEdit = z.object({ nodeId, baseRevision: rowNumber.nullable(), doc: z.unknown() });
const draftSave = z.object({ edits: z.array(draftEdit).max(DRAFT_EDITS_LIMIT), settings: z.unknown().optional(), settingsRevision: rowNumber.optional() });

export function parseDraftSave(value: unknown): { edits: DraftEdit[]; settings: WorldSettings | null; settingsRevision: number | null } | null {
  const parsed = draftSave.safeParse(value);
  if (!parsed.success) return null;
  const edits = parsed.data.edits.map(({ nodeId: key, baseRevision, doc }) => ({ nodeId: key, baseRevision, doc: doc === null ? null : parseWorldNode(doc) }));
  const isWhole = edits.every((edit, index) => (parsed.data.edits[index].doc === null ? edit.baseRevision !== null : edit.doc?.id === edit.nodeId));
  const isUnique = new Set(edits.map((edit) => edit.nodeId)).size === edits.length;
  const settings = parsed.data.settings == null ? null : parseWorldSettings(parsed.data.settings);
  if (!isWhole || !isUnique || (parsed.data.settings != null && !settings)) return null;
  return { edits, settings, settingsRevision: parsed.data.settingsRevision ?? null };
}
