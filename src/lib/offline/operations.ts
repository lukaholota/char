import { findDeathHpThreshold } from "@/rules/house-rules";
import { limitHeroicInspirationCount } from "@/rules/heroic-inspiration";
import { MAX_FEATURE_USES as MAX_CUSTOM_FEATURE_USES } from "@/rules/pers-custom-content";
import { applyChargesStep, type MagicItemCharges } from "@/rules/magic-item-charges";
import { AMMO_COUNT_MAX, isAmmoKind, type AmmoChangeMode, type AmmoKind } from "@/rules/ammunition";
import { fillDefaultCharges, findItemChargeRules } from "@/rules/magic-item-charge-text";
import { findMaxSpellPoints } from "@/rules/spell-points";

export const OFFLINE_DETAIL_FIELDS = [
  "customProficiencies",
  "customLanguagesKnown",
  "customEquipment",
  "personalityTraits",
  "ideals",
  "bonds",
  "flaws",
  "backstory",
  "notes",
  "alignment",
  "xp",
  "cp",
  "ep",
  "sp",
  "gp",
  "pp",
] as const;

export type OfflineDetailField = (typeof OFFLINE_DETAIL_FIELDS)[number];
export type OfflineDetailsPatch = {
  customProficiencies?: string;
  customLanguagesKnown?: string;
  customEquipment?: string;
  personalityTraits?: string;
  ideals?: string;
  bonds?: string;
  flaws?: string;
  backstory?: string;
  notes?: string;
  alignment?: string;
  xp?: number;
  cp?: string;
  ep?: string;
  sp?: string;
  gp?: string;
  pp?: string;
};

const COIN_FIELDS: readonly OfflineDetailField[] = ["cp", "ep", "sp", "gp", "pp"];

export function normalizePersDetails(patch: OfflineDetailsPatch): OfflineDetailsPatch {
  const normalized: OfflineDetailsPatch = {};

  for (const field of OFFLINE_DETAIL_FIELDS) {
    const value = patch[field];
    if (value === undefined) continue;

    if (field === "xp") normalized.xp = Math.max(0, Math.trunc(Number(value) || 0));
    else if (COIN_FIELDS.includes(field)) normalized[field] = String(Math.max(0, parseInt(String(value)) || 0));
    else if (field === "alignment") normalized.alignment = String(value).slice(0, 100);
    else normalized[field] = String(value);
  }

  return normalized;
}

type OfflineOperationBase = {
  operationId: string;
  persId: number;
  createdAt: string;
};

export type FeatureUseDirection = "spend" | "restore";

export type OfflineOperation =
  | (OfflineOperationBase & { kind: "details"; patch: OfflineDetailsPatch })
  | (OfflineOperationBase & { kind: "hp"; mode: HpMode; amount: number; campaignId?: number })
  | (OfflineOperationBase & { kind: "death-saves"; successes: number; failures: number; campaignId?: number })
  | (OfflineOperationBase & { kind: "spend-spell-slot"; slotLevel: number })
  | (OfflineOperationBase & { kind: "restore-spell-slot"; slotLevel: number })
  | (OfflineOperationBase & { kind: "spend-pact-slot" })
  | (OfflineOperationBase & { kind: "restore-pact-slot" })
  | (OfflineOperationBase & { kind: "spell-points"; amount: number })
  | (OfflineOperationBase & { kind: "heroic-inspiration"; heroicInspirationCount: number })
  | (OfflineOperationBase & { kind: "hit-dice"; remainingByClass: Record<string, number> })
  | (OfflineOperationBase & { kind: "feature-use"; featureId: number; direction: FeatureUseDirection; amount?: number })
  | (OfflineOperationBase & { kind: "feature-state"; featureId: number; isActive: boolean })
  | (OfflineOperationBase & { kind: "custom-feature-use"; customFeatureId: number; direction: FeatureUseDirection; amount?: number })
  | (OfflineOperationBase & { kind: "concentration"; spellId: number | null; isNewCast?: boolean; choice?: string })
  | (OfflineOperationBase & { kind: "spell-buff"; effectKey: string; isActive: boolean; spellId: number | null; endsWithConcentration: boolean })
  | (OfflineOperationBase & { kind: "exhaustion"; level: number })
  | (OfflineOperationBase & { kind: "item-state"; magicItemId: number; isActive: boolean })
  | (OfflineOperationBase & { kind: "magic-item-charges"; persMagicItemId: number; step: number })
  | (OfflineOperationBase & { kind: "ammo"; ammoKind: AmmoKind; mode: AmmoChangeMode; amount: number })
  | (OfflineOperationBase & { kind: "spell-prepared"; spellId: number; isPrepared: boolean })
  | (OfflineOperationBase & { kind: "short-rest"; hitDiceSpent: OfflineHitDiceSpend[]; restoredHitPoints: number })
  | (OfflineOperationBase & { kind: "long-rest" });

/// Кидок кубиків здоровʼя робить клієнт і кладе суму в операцію: сервер при відтворенні не кидає
/// вдруге, тож хіти в базі дорівнюють тим, що гравець уже бачив на листі.
export type OfflineHitDiceSpend = { classId: number; count: number };

export type OfflineOperationKind = OfflineOperation["kind"];

/// Поля листа, яких вистачає, щоб порахувати результат операції над `pers`. Стелі комірок —
/// теж вхід, а не обчислення: клієнт бере їх зі своєї таблиці прогресії, сервер — із графа класів.
export type OfflinePersState = OfflineDetailsPatch & {
  persId: number;
  currentHp: number;
  maxHp: number;
  tempHp: number;
  deathHpThreshold?: number | null;
  gameSessionMembers?: ReadonlyArray<{ gameSession: { id?: number; houseRules: unknown } }>;
  deathSaveSuccesses: number;
  deathSaveFailures: number;
  isDead: boolean;
  currentSpellSlots: number[];
  maxSpellSlots: number[];
  currentPactSlots: number;
  maxPactSlots: number;
  spellPointsSpent?: number;
  heroicInspirationCount: number;
  canStackHeroicInspiration: boolean;
  currentHitDice?: unknown;
};

function clampInteger(value: unknown, minimum: number, maximum = Number.MAX_SAFE_INTEGER): number {
  const number = typeof value === "number" ? value : Number(value);
  const integer = Number.isFinite(number) ? Math.trunc(number) : minimum;
  return Math.max(minimum, Math.min(maximum, integer));
}

export function normalizeSlots(slots: unknown): number[] {
  const raw = Array.isArray(slots) ? slots : [];
  return Array.from({ length: 9 }, (_, index) => clampInteger(raw[index], 0));
}

export function applyOfflineOperation<T extends OfflinePersState>(pers: T, operation: OfflineOperation): T {
  if (operation.persId !== pers.persId) return pers;

  switch (operation.kind) {
    case "details":
      return { ...pers, ...operation.patch };
    case "hp":
      return applyHpChange(pers, operation.mode, operation.amount, readDeathHpThreshold(pers, operation.campaignId));
    case "death-saves":
      return readDeathHpThreshold(pers, operation.campaignId) === null ? applyDeathSaves(pers, operation.successes, operation.failures) : pers;
    case "spend-spell-slot":
      return { ...pers, currentSpellSlots: stepSlot(pers.currentSpellSlots, operation.slotLevel, -1, pers.maxSpellSlots) };
    case "restore-spell-slot":
      return { ...pers, currentSpellSlots: stepSlot(pers.currentSpellSlots, operation.slotLevel, +1, pers.maxSpellSlots) };
    case "spend-pact-slot":
      return { ...pers, currentPactSlots: Math.max(0, clampInteger(pers.currentPactSlots, 0) - 1) };
    case "restore-pact-slot":
      return {
        ...pers,
        currentPactSlots: restoreOne(clampInteger(pers.currentPactSlots, 0), clampInteger(pers.maxPactSlots, 0)),
      };
    case "spell-points":
      return { ...pers, spellPointsSpent: clampInteger(clampInteger(pers.spellPointsSpent, 0) + clampInteger(operation.amount, -1000, 1000), 0, findMaxSpellPoints(pers.maxSpellSlots)) };
    case "heroic-inspiration":
      return {
        ...pers,
        heroicInspirationCount: limitHeroicInspirationCount({
          heroicInspirationCount: operation.heroicInspirationCount,
          canStackHeroicInspiration: pers.canStackHeroicInspiration,
        }),
      };
    case "hit-dice":
      return { ...pers, currentHitDice: normalizeHitDice(operation.remainingByClass) };
    case "feature-use":
    case "feature-state":
    case "custom-feature-use":
    case "concentration":
    case "spell-buff":
    case "exhaustion":
    case "item-state":
    case "magic-item-charges":
    case "ammo":
    case "spell-prepared":
    case "short-rest":
    case "long-rest":
      return pers;
  }
}

export type HpMode = "damage" | "heal" | "temp" | "set-current" | "set-temp";
export const HP_MODES: readonly HpMode[] = ["damage", "heal", "temp", "set-current", "set-temp"];

function readDeathHpThreshold(pers: OfflinePersState, campaignId?: number): number | null {
  if (pers.deathHpThreshold !== undefined) return pers.deathHpThreshold;
  const campaign = campaignId === undefined ? null : pers.gameSessionMembers?.find((member) => member.gameSession.id === campaignId);
  return findDeathHpThreshold(campaign ? [campaign] : pers.gameSessionMembers);
}

function applyHpChange<T extends OfflinePersState>(pers: T, mode: HpMode, rawAmount: number, deathHpThreshold: number | null): T {
  const floor = deathHpThreshold ?? 0;
  const amount = clampInteger(rawAmount, mode === "set-current" ? floor : 0);
  const maxHp = Math.max(1, clampInteger(pers.maxHp, 1));
  let currentHp = clampInteger(pers.currentHp, floor);
  let tempHp = clampInteger(pers.tempHp, 0);

  if (mode === "damage") {
    const absorbed = Math.min(tempHp, amount);
    tempHp -= absorbed;
    currentHp = Math.max(floor, currentHp - (amount - absorbed));
  } else if (mode === "heal") {
    currentHp = Math.min(maxHp, currentHp + amount);
  } else if (mode === "set-current") {
    currentHp = Math.min(maxHp, amount);
  } else if (mode === "set-temp") {
    tempHp = amount;
  } else {
    tempHp = Math.max(tempHp, amount);
  }

  return {
    ...pers,
    currentHp,
    tempHp,
    ...(deathHpThreshold !== null
      ? { deathSaveSuccesses: 0, deathSaveFailures: 0, isDead: currentHp <= deathHpThreshold || (pers.isDead && currentHp <= 0) }
      : currentHp > 0 ? { deathSaveSuccesses: 0, deathSaveFailures: 0, isDead: false } : {}),
  };
}

function applyDeathSaves<T extends OfflinePersState>(pers: T, rawSuccesses: number, rawFailures: number): T {
  const successes = clampInteger(rawSuccesses, 0, 3);
  const failures = clampInteger(rawFailures, 0, 3);
  if (pers.isDead) return { ...pers, deathSaveSuccesses: successes, deathSaveFailures: failures };
  if (successes >= 3) {
    return { ...pers, currentHp: 1, deathSaveSuccesses: 0, deathSaveFailures: 0, isDead: false };
  }
  return { ...pers, deathSaveSuccesses: successes, deathSaveFailures: failures, isDead: failures >= 3 };
}

function stepSlot(current: unknown, slotLevel: number, delta: 1 | -1, maximum: unknown): number[] {
  const index = clampInteger(slotLevel, 1, 9) - 1;
  const slots = normalizeSlots(current);
  slots[index] = delta < 0 ? Math.max(0, slots[index] - 1) : restoreOne(slots[index], normalizeSlots(maximum)[index]);
  return slots;
}

function restoreOne(current: number, ceiling: number): number {
  return current >= ceiling ? current : current + 1;
}

export function normalizeHitDice(remainingByClass: unknown): Record<string, number> {
  if (!remainingByClass || typeof remainingByClass !== "object" || Array.isArray(remainingByClass)) return {};
  const normalized: Record<string, number> = {};
  for (const [classId, remaining] of Object.entries(remainingByClass as Record<string, unknown>)) {
    if (!/^\d+$/.test(classId)) continue;
    normalized[classId] = clampInteger(remaining, 0);
  }
  return normalized;
}

export function applyQueuedOperations<T extends OfflinePersState>(
  pers: T,
  operations: OfflineOperation[],
): T {
  return operations.reduce<T>(applyOfflineOperation, pers);
}

export type OfflineFeatureUseItem = {
  featureId?: number;
  usesPoolKey?: string | null;
  usePrice?: number | null;
  usesRemaining?: number | null;
  usesPer?: number | null;
};

/// Ресурси рис на слайді живуть у згрупованому списку, а не в полях `pers`; пул (`usesPoolKey`)
/// ділять кілька рис, тож одна операція рухає всіх, хто в пулі.
export function applyQueuedFeatureUses<T extends OfflineFeatureUseItem>(
  items: T[],
  persId: number,
  operations: OfflineOperation[],
): T[] {
  let next = items;
  for (const operation of operations) {
    if (operation.kind !== "feature-use" || operation.persId !== persId) continue;

    const target = next.find((item) => item.featureId === operation.featureId);
    if (!target) continue;

    const affects = (item: T) =>
      target.usesPoolKey ? item.usesPoolKey === target.usesPoolKey : item.featureId === operation.featureId;
    const cost = operation.amount ?? Math.max(1, clampInteger(target.usePrice ?? 1, 1));
    const max = clampInteger(target.usesPer ?? 0, 0);
    const current = clampInteger(target.usesRemaining ?? target.usesPer ?? 0, 0);
    const remaining = stepFeatureUses(current, max, cost, operation.direction);
    if (remaining === current) continue;

    next = next.map((item) => (affects(item) ? { ...item, usesRemaining: remaining } : item));
  }
  return next;
}

/// «Цілющі руки» витрачають з резерву скільки завгодно очок однією дією.
export const MAX_FEATURE_USE_AMOUNT = 200;

export function isFeatureUseAmount(amount: unknown): amount is number {
  return Number.isInteger(amount) && (amount as number) >= 1 && (amount as number) <= MAX_FEATURE_USE_AMOUNT;
}

export function isCustomFeatureUseAmount(amount: unknown): amount is number {
  return Number.isInteger(amount) && (amount as number) >= 1 && (amount as number) <= MAX_CUSTOM_FEATURE_USES;
}

export function stepFeatureUses(current: number, max: number, cost: number, direction: FeatureUseDirection): number {
  if (direction === "spend") return current < cost ? current : Math.max(0, current - cost);
  return Math.min(max, current + cost);
}

export function applyQueuedCustomFeatureUses<T extends { id: number; usesMax: number | null; usesRemaining: number | null }>(
  features: T[],
  persId: number,
  operations: OfflineOperation[],
): T[] {
  return operations.reduce<T[]>((current, operation) => {
    if (operation.kind !== "custom-feature-use" || operation.persId !== persId) return current;
    return current.map((feature) =>
      feature.id === operation.customFeatureId && feature.usesMax !== null && feature.usesRemaining !== null
        ? { ...feature, usesRemaining: stepFeatureUses(feature.usesRemaining, feature.usesMax, operation.amount ?? 1, operation.direction) }
        : feature,
    );
  }, features);
}

export function applyQueuedItemCharges<T extends MagicItemCharges & { persMagicItemId: number; magicItem?: { description?: string | null } }>(
  items: T[],
  persId: number,
  operations: OfflineOperation[],
): T[] {
  return operations.reduce<T[]>((current, operation) => {
    if (operation.kind !== "magic-item-charges" || operation.persId !== persId) return current;
    return current.map((item) =>
      item.persMagicItemId === operation.persMagicItemId
        ? { ...item, ...applyChargesStep(fillDefaultCharges(item, findItemChargeRules(item.magicItem?.description)), clampInteger(operation.step, -999, 999)) }
        : item,
    );
  }, items);
}

export function applyQueuedSpellPreparation<T extends { spellId?: number | null; isPrepared?: boolean | null }>(
  rows: T[],
  persId: number,
  operations: OfflineOperation[],
  readSpellId: (row: T) => number | null = (row) => row.spellId ?? null,
): T[] {
  return operations.reduce<T[]>((current, operation) => {
    if (operation.kind !== "spell-prepared" || operation.persId !== persId) return current;
    return current.map((row) =>
      readSpellId(row) === operation.spellId ? { ...row, isPrepared: operation.isPrepared } : row,
    );
  }, rows);
}

export function isOfflineOperation(value: unknown): value is OfflineOperation {
  if (!value || typeof value !== "object") return false;
  const operation = value as Record<string, unknown>;
  const { operationId, persId, createdAt } = operation;
  if (typeof operationId !== "string" || operationId.length < 8 || operationId.length > 64) return false;
  if (!Number.isInteger(persId) || Number(persId) <= 0) return false;
  if (typeof createdAt !== "string" || Number.isNaN(Date.parse(createdAt))) return false;

  switch (operation.kind) {
    case "details":
      return Boolean(operation.patch) && typeof operation.patch === "object" && !Array.isArray(operation.patch);
    case "hp":
      return HP_MODES.includes(operation.mode as HpMode) && Number.isFinite(operation.amount) && isOptionalCampaignId(operation.campaignId);
    case "death-saves":
      return Number.isFinite(operation.successes) && Number.isFinite(operation.failures) && isOptionalCampaignId(operation.campaignId);
    case "spend-spell-slot":
    case "restore-spell-slot":
      return Number.isInteger(operation.slotLevel);
    case "spend-pact-slot":
    case "restore-pact-slot":
      return true;
    case "spell-points":
      return Number.isInteger(operation.amount);
    case "heroic-inspiration":
      return Number.isInteger(operation.heroicInspirationCount);
    case "hit-dice":
      return Boolean(operation.remainingByClass) && typeof operation.remainingByClass === "object";
    case "feature-use":
      return Number.isInteger(operation.featureId) && ["spend", "restore"].includes(String(operation.direction)) && (operation.amount === undefined || isFeatureUseAmount(operation.amount));
    case "feature-state":
      return Number.isInteger(operation.featureId) && typeof operation.isActive === "boolean";
    case "custom-feature-use":
      return Number.isInteger(operation.customFeatureId) && ["spend", "restore"].includes(String(operation.direction)) && (operation.amount === undefined || isCustomFeatureUseAmount(operation.amount));
    case "concentration":
      return (operation.spellId === null || Number.isInteger(operation.spellId)) && (operation.isNewCast === undefined || typeof operation.isNewCast === "boolean") && (operation.choice === undefined || typeof operation.choice === "string");
    case "spell-buff":
      return (
        typeof operation.effectKey === "string" &&
        typeof operation.isActive === "boolean" &&
        typeof operation.endsWithConcentration === "boolean" &&
        (operation.spellId === null || Number.isInteger(operation.spellId))
      );
    case "exhaustion":
      return Number.isInteger(operation.level);
    case "item-state":
      return Number.isInteger(operation.magicItemId) && typeof operation.isActive === "boolean";
    case "magic-item-charges":
      return Number.isInteger(operation.persMagicItemId) && Number.isInteger(operation.step);
    case "ammo":
      return isAmmoKind(operation.ammoKind) && ["step", "set"].includes(String(operation.mode)) && Number.isInteger(operation.amount) && Math.abs(Number(operation.amount)) <= AMMO_COUNT_MAX;
    case "spell-prepared":
      return Number.isInteger(operation.spellId) && typeof operation.isPrepared === "boolean";
    case "short-rest":
      return isHitDiceSpendList(operation.hitDiceSpent) && Number.isFinite(operation.restoredHitPoints);
    case "long-rest":
      return true;
    default:
      return false;
  }
}

function isHitDiceSpendList(value: unknown): value is OfflineHitDiceSpend[] {
  if (!Array.isArray(value) || value.length > 20) return false;
  return value.every(
    (spend) =>
      Boolean(spend) &&
      typeof spend === "object" &&
      Number.isInteger((spend as OfflineHitDiceSpend).classId) &&
      Number.isInteger((spend as OfflineHitDiceSpend).count) &&
      (spend as OfflineHitDiceSpend).count >= 0,
  );
}


function isOptionalCampaignId(value: unknown): boolean {
  return value === undefined || (typeof value === "number" && Number.isSafeInteger(value) && value > 0);
}
