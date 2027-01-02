import { createStore, type StoreApi } from "zustand/vanilla";
import type { WorldActorView, WorldTurnView } from "@/rules/world3d/protocol";
import { EMPTY_RUNTIME, type WorldNode, type WorldRuntime } from "@/rules/world3d/nodes";
import type { Slowdown } from "@/rules/world3d/path-plan";
import type { WorldLootView } from "@/rules/world3d/loot";
import type { WorldThing } from "@/rules/world3d/things";
import type { ZoneReminder } from "@/rules/world3d/zone-reminders";
import type { ZoneView } from "@/rules/world3d/zones";
import type { ActiveSide } from "./wall-draft";
import type { WorldOrder } from "./world-sync";

export const CAMERA_MODES = ["free", "follow", "level", "top", "eyes"] as const;
export type CameraMode = (typeof CAMERA_MODES)[number];
/// leftMm — рух до кінця ходу; null — поза боєм або рахунку не видно. heightMm — висота цілі над опорою; null — без крил.
/// flight — чи триматиме літун висоту далі (held), чи вже в повітрі, але сідає (landing).
export type PlanCard = { costMm: number; leftMm: number | null; riseMm: number; heightMm: number | null; slowdowns: readonly Slowdown[]; isBeyond: boolean; canStop: boolean; turns: number; /** Шлях лізе стіною без власної швидкості лазіння: лише після «Лізти». */ isHandClimb?: true; flight?: "held" | "landing" | null; pins?: number; isPinned?: boolean; risks?: readonly string[] };
/// waiting — іде бій, а хід не ваш; helpless — герой не може діяти: сервер до речі не пустить, хоч би як близько вона була.
export type ThingReach = "near" | "far" | "waiting" | "helpless";
type Member = { key: string; name: string };
type Walker = Member & { persId: number | null; creatureId: number | null };
export type GroupCard = { members: readonly Walker[]; others: readonly Member[]; hasGoal: boolean; canGo: boolean };
export type TargetCard = { name: string; facts: string[]; cover?: string | null; advantages: string[]; disadvantages: string[]; warnings: string[] };
export type Candidate = { id: string; label: string; note: string | null };
/// moveFeet — на скільки футів за раз іде зона, що вже стоїть; null — її лише ставлять. warning не заважає підтвердити: рішення за майстром.
export type AimCard = { name: string; targets: { key: string; name: string; tone: "own" | "ally" | "foe" | "neutral"; isSkipped: boolean }[]; save: string | null; canTurn: boolean; heightMm: number; distanceMm: number | null; isPlaced: boolean; obstacle: string | null; warning: string | null; wall: WallCard | null; moveFeet: number | null };
/// sides — для стіни, що палить лише з одного боку. points — скільки точок закріплено; leftMm — скільки стіни ще не простягнуто, null для кола й купола.
export type WallCard = { forms: { key: string; name: string }[]; formKey: string; isRound: boolean; points: number; leftMm: number | null; sides: { key: ActiveSide; name: string }[]; sideKey: ActiveSide };

/// Остання швидка зміна світу й наказ, що її скасовує.
export type QuickUndo = { text: string; order: WorldOrder };

export type WorldHudState = {
  phase: "loading" | "ready";
  actors: readonly WorldActorView[];
  turn: WorldTurnView | null;
  /// Світ, як його бачить ця людина: гравцеві захованого й відповідей майстра тут немає.
  nodes: readonly WorldNode[];
  runtime: WorldRuntime;
  loot: WorldLootView;
  /// Скільки своїх наказів про речі прийнято: передачу між власними героями не видно ні в речах, ні в проханнях.
  bagMoves: number;
  zones: readonly ZoneView[];
  reminders: readonly ZoneReminder[];
  selectedKey: string | null;
  /// Вибраний самим переходом поза боєм: картка не вискакує, доки не торкнутись героя.
  isCardQuiet: boolean;
  /// Кого щойно вибрали дотиком у світі: новий обʼєкт на кожен дотик. Вибір самої гри сюди не потрапляє.
  picked: { key: string } | null;
  plan: PlanCard | null;
  group: GroupCard | null;
  problem: string | null;
  /// Повторює наказ, якого не прийняв зайнятий стіл; кнопка живе, поки problem — TABLE_BUSY чи ZONE_UNSENT.
  retry: (() => void) | null;
  thing: { thing: WorldThing; reach: ThingReach } | null;
  nearby: readonly WorldThing[];
  placingKey: string | null;
  /// Чому фігуру не поставлено й що робити далі.
  placingProblem: string | null;
  /// Власної 3D-моделі нема: на поле стане фігурка з портретом.
  isPlacingBodiless: boolean;
  /// Фігуру вже відпустили, а стіл ще не відповів.
  isPlacingDropped: boolean;
  candidates: readonly Candidate[] | null;
  candidateId: string | null;
  aim: AimCard | null;
  /// Ціль, на яку зараз дивиться людина: під курсором, обрана клавішею чи останній вибір.
  focusKey: string | null;
  targetCard: TargetCard | null;
  /// Істота, чий статблок відкрито: зі світу чи зі стрічки ініціативи.
  openCardId: number | null;
  cameraMode: CameraMode;
  levelMm: number;
  /// Майстер дивиться зблизька: редактор теж відкриває кімнату.
  isLookingIn: boolean;
  trouble: string | null;
  isBusy: boolean;
  isGoing: boolean;
  isSoundOn: boolean;
  quickUndo: QuickUndo | null;
};
export const TABLE_BUSY = "Стіл зайнятий — спробуйте ще раз";
export const ZONE_UNSENT = "Зону закляття не поставлено: немає звʼязку зі столом";
export const ZONE_WAITS = "Зона стане на поле, щойно лист збереже чаклування";
export type WorldHudStore = StoreApi<WorldHudState>;

export const createWorldHudStore = (): WorldHudStore =>
  createStore<WorldHudState>(() => ({
    phase: "loading", actors: [], turn: null, nodes: [], runtime: EMPTY_RUNTIME, loot: { items: [], requests: [] }, bagMoves: 0, zones: [], reminders: [], selectedKey: null, isCardQuiet: false, picked: null, plan: null, group: null, problem: null, retry: null, thing: null, nearby: [], placingKey: null, placingProblem: null, isPlacingBodiless: false, isPlacingDropped: false, candidates: null, candidateId: null, aim: null, focusKey: null, targetCard: null, openCardId: null,
    cameraMode: "free", levelMm: 0, isLookingIn: false, trouble: null, isBusy: false, isGoing: false, isSoundOn: false, quickUndo: null,
  }));
