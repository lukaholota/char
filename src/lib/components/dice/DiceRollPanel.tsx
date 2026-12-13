"use client";

import { useEffect, useState } from "react";
import { formatModifier } from "@/lib/logic/utils";
import { buildRollVerdict, clearRollVerdict, useRollVerdictStore } from "@/lib/components/game/roll-verdict";
import { useDiceUIStore, type DiceRollAction, type DiceRollContext } from "@/lib/stores/diceUIStore";
import type { D20Mode } from "@/rules/dice-roll";
import { CRITICAL_DAMAGE_LABELS } from "@/rules/game-roll";
import { cn } from "@/lib/utils";
import { describeActionDice, describeDamageByType, describeDamageType, formatExtraDice, isFlatAction, type DiceRollOutcome } from "./roll-contexts";
import { D20Icon } from "@/lib/components/icons/D20Icon";
import { findActionRollKind } from "@/lib/components/game/build-game-roll";
import { TOKEN_CONDITION_LABELS } from "@/rules/token-conditions";
import { AddedDamageDice } from "./AddedDamageDice";
import { Switch } from "@/components/ui/switch";
import { useGameSessionStore } from "@/lib/stores/gameSessionStore";
import { captureGameEvent } from "@/lib/monitoring/game-analytics";
import { buildCriticalDamageAction, findDamageAction, isAttackWithDamage, useAutoDamageAfterAttack, useCloseTrayAfterRoll } from "./useAutoDamage";
import { chooseRollPreference, readCriticalDamage, useCampaignRollPreferences, useRollPreferences } from "./useRollPreferences";
import { applyRollModifiers, DamageMultiplierPicker, describeRollModifiers, NO_ROLL_MODIFIERS, RollModifiersPanel, RollModifiersToggle, type RollModifiers } from "./RollModifiers";

type Props = {
  context: DiceRollContext;
  activeActionKey: string | null;
  isReady: boolean;
  isRolling: boolean;
  outcome: DiceRollOutcome | null;
  isSecret: boolean;
  onRoll: (action: DiceRollAction, d20Mode: D20Mode) => void;
};

const REROLL_MODES: Array<{ mode: D20Mode; label: string }> = [
  { mode: "NORMAL", label: "Ще раз" },
  { mode: "ADVANTAGE", label: "З перевагою" },
  { mode: "DISADVANTAGE", label: "З перешкодою" },
];

const ACTION_BUTTON = "min-h-11 rounded-xl border text-sm font-semibold transition active:scale-95 disabled:opacity-50 disabled:active:scale-100";
const ACTION_IDLE = "border-white/10 bg-slate-900/60 text-slate-200 hover:bg-slate-800";
const ACTION_ACTIVE = "border-amber-400/50 bg-amber-500/20 text-amber-50";

export function DiceRollPanel({ context, activeActionKey, isReady, isRolling, outcome, isSecret, onRoll }: Props) {
  const [addedAction, setAddedAction] = useState<DiceRollAction | null>(null);
  const preferences = useRollPreferences(useCampaignRollPreferences());
  const modifiers = useRollModifiers(context, preferences.isRollInstant);
  const activeAction = addedAction && addedAction.key === activeActionKey ? addedAction : findActiveAction(context, activeActionKey);
  const canRoll = isReady && !isRolling;
  const targetSave = activeAction.targetSave ?? context.targetSave;
  useEffect(() => {
    clearRollVerdict();
    setAddedAction(null);
  }, [context]);
  const rollDamage = (action: DiceRollAction) => {
    setAddedAction(action);
    onRoll(action, "NORMAL");
  };
  const criticalDamage = !isRolling && outcome?.d20Mode && outcome.baseValue === 20 && findActionRollKind(context, activeAction) === "attack" ? findDamageAction(context) : null;
  const rollAction = (action: DiceRollAction) => {
    if (action === criticalDamage) return rollDamage(buildCriticalDamageAction(modifiers.apply(action), readCriticalDamage()));
    onRoll(modifiers.apply(action), action.mode ?? "NORMAL");
  };
  const rollAutoDamage = (action: DiceRollAction) => rollDamage(applyRollModifiers(action, { ...NO_ROLL_MODIFIERS, damageMultiplier: modifiers.value.damageMultiplier }));
  useAutoDamageAfterAttack({ context, activeAction, outcome, isRolling }, rollAutoDamage, preferences.isDamageAutoRolled);
  useCloseTrayAfterRoll({ context, activeAction, outcome, isRolling }, preferences.isTrayClosedAfterRoll, preferences.isDamageAutoRolled);
  return (
    <div className="space-y-3 px-4">
      {context.actions.length > 1 ? (
        <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${context.actions.length}, minmax(0, 1fr))` }}>
          {context.actions.map((action) => (
            <button
              key={action.key}
              type="button"
              disabled={!canRoll}
              aria-pressed={action.key === activeAction.key}
              onClick={() => rollAction(action)}
              className={cn(ACTION_BUTTON, "px-2", action.key === activeAction.key ? ACTION_ACTIVE : action === criticalDamage ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-50" : ACTION_IDLE)}
            >
              {action.label} <span className="font-bold text-amber-200">{describeActionBonus(action)}</span>
              {action === criticalDamage ? <span className="block text-xs text-emerald-200">критична</span> : null}
            </button>
          ))}
        </div>
      ) : null}

      {targetSave ? <TargetSaveLine save={targetSave} /> : null}
      {activeAction.targetSave ? (
        <TargetSaveRoll disabled={!canRoll} onRoll={() => onRoll(activeAction, "NORMAL")} />
      ) : (
        <>
          <OutcomeCard action={activeAction} outcome={isSecret ? null : outcome} isRolling={isRolling} isSecret={isSecret && outcome !== null} />
          {context.check && outcome && !isRolling && !isSecret ? <CheckVerdict total={outcome.total} check={context.check} /> : null}
          {outcome && !isRolling && !isSecret ? <RollVerdictLine /> : null}
          {context.next && outcome && !isRolling ? <NextTargetButton next={context.next} /> : null}

          {modifiers.summary && !modifiers.isOpen ? <div className="text-center text-xs font-semibold text-amber-200">Ситуативно: {modifiers.summary}</div> : null}
          <div className={cn("grid gap-2", activeAction.isD20 ? "grid-cols-[1fr_1fr_1fr_auto]" : "grid-cols-[1fr_auto]")}>
            {(activeAction.isD20 ? REROLL_MODES : REROLL_MODES.slice(0, 1)).map(({ mode, label }) => {
              const isDefault = mode === (activeAction.isD20 ? activeAction.mode ?? "NORMAL" : "NORMAL");
              return (
                <button
                  key={mode}
                  type="button"
                  disabled={!canRoll}
                  onClick={() => onRoll(modifiers.apply(activeAction), mode)}
                  className={cn(ACTION_BUTTON, "flex items-center justify-center gap-1.5 px-1", isDefault ? ACTION_ACTIVE : ACTION_IDLE)}
                >
                  {isDefault ? <D20Icon className="h-4 w-4" /> : null}
                  {mode === "NORMAL" && !outcome && !isRolling ? "Кинути" : label}
                </button>
              );
            })}
            {isFlatAction(activeAction) ? null : <RollModifiersToggle isOpen={modifiers.isOpen} modifiers={modifiers.value} onToggle={modifiers.toggle} />}
          </div>
          {!isFlatAction(activeAction) && (findActionRollKind(context, activeAction) === "damage" || findDamageAction(context)) ? <DamageMultiplierPicker modifiers={modifiers.value} onChange={modifiers.change} /> : null}
          {modifiers.isOpen && !isFlatAction(activeAction) ? <RollModifiersPanel modifiers={modifiers.value} sign={modifiers.sign} onSign={modifiers.setSign} onChange={modifiers.change} /> : null}
          {!context.targetSave && findActionRollKind(context, activeAction) === "damage" ? <AddedDamageDice disabled={!canRoll} onRoll={rollDamage} /> : null}
          {isAttackWithDamage(context) ? <AutoDamageSwitch /> : null}
        </>
      )}
    </div>
  );
}

/// Модифікатори живуть, поки відкритий цей кидок: новий тап на листі починає з чистого.
function useRollModifiers(context: DiceRollContext, isInstant: boolean) {
  const [value, change] = useState<RollModifiers>(NO_ROLL_MODIFIERS);
  const [sign, setSign] = useState<1 | -1>(1);
  const [isOpen, setIsOpen] = useState(!isInstant);
  useEffect(() => {
    change(NO_ROLL_MODIFIERS);
    setSign(1);
  }, [context]);
  return { value, change, sign, setSign, isOpen, toggle: () => setIsOpen((wasOpen) => !wasOpen), summary: describeRollModifiers(value), apply: (action: DiceRollAction) => applyRollModifiers(action, value) };
}

function AutoDamageSwitch() {
  const isInRoom = useGameSessionStore((state) => state.active !== null);
  const campaign = useCampaignRollPreferences();
  const isOn = useRollPreferences(campaign).isDamageAutoRolled;
  if (!isInRoom) return null;
  const toggle = (isAuto: boolean) => {
    chooseRollPreference("isDamageAutoRolled", isAuto, campaign);
    captureGameEvent("game_damage_auto_toggled", { is_on: isAuto });
  };
  return (
    <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm text-slate-300">
      Шкода сама після влучання
      <Switch checked={isOn} onCheckedChange={toggle} />
    </label>
  );
}

/// Наступний промінь чи дротик кидається одразу по своїй цілі, обраній на мапі.
function NextTargetButton({ next }: { next: DiceRollContext }) {
  const note = next.subtitle?.split(" · ").slice(-2).join(" · ");
  return (
    <button type="button" onClick={() => useDiceUIStore.getState().openRoll(next)} className={cn(ACTION_BUTTON, ACTION_ACTIVE, "flex w-full items-center justify-center gap-1.5 px-3")}>
      <D20Icon className="h-4 w-4 shrink-0" />
      <span className="truncate">Наступний{note ? `: ${note}` : ""}</span>
    </button>
  );
}

function findActiveAction(context: DiceRollContext, activeActionKey: string | null): DiceRollAction {
  const wantedKey = activeActionKey ?? context.autoRollKey;
  return context.actions.find((action) => action.key === wantedKey) ?? context.actions[0];
}

function describeActionBonus(action: DiceRollAction): string {
  if (action.targetSave) return `СК ${action.targetSave.dc}`;
  if (isFlatAction(action)) return String(action.bonus);
  return action.isD20 ? formatModifier(action.bonus) : `${describeActionDice(action)}${action.bonus ? formatModifier(action.bonus) : ""}`;
}

function OutcomeCard({ action, outcome, isRolling, isSecret }: { action: DiceRollAction; outcome: DiceRollOutcome | null; isRolling: boolean; isSecret: boolean }) {
  const shown = !isRolling && outcome ? outcome : null;
  const isNatural20 = shown?.d20Mode !== null && shown?.baseValue === 20;
  const isNatural1 = shown?.d20Mode !== null && shown?.baseValue === 1;
  return (
    <div className="rounded-2xl border border-amber-400/25 bg-amber-500/10 px-4 py-3 text-center" aria-live="polite">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-amber-200/80">
        {action.label}{action.damageType ? ` (${describeDamageType(action.damageType)})` : null} · {isFlatAction(action) ? action.bonus : describeActionDice(action)}{!isFlatAction(action) && (action.isD20 || action.bonus) ? ` ${formatModifier(action.bonus)}` : null}
        {action.extraDice?.length ? ` ${formatExtraDice(action.extraDice)}` : null}
        {shown?.damageMultiplier === 2 ? " · ×2" : shown?.damageMultiplier === 0.5 ? " · ÷2" : null}
      </div>
      <StateLine action={action} />
      {action.critical ? <div className="mt-0.5 text-xs font-semibold text-emerald-300">{CRITICAL_DAMAGE_LABELS[action.critical]}</div> : null}
      <div
        className={cn(
          "mt-1 text-5xl font-black leading-none tabular-nums",
          isNatural20 ? "text-emerald-300" : isNatural1 ? "text-rose-300" : "text-amber-100",
          isRolling && "animate-pulse text-amber-200/60",
        )}
      >
        {isRolling ? "…" : shown ? shown.total : isSecret ? "?" : "—"}
      </div>
      <div className="mt-1.5 min-h-4 text-xs font-medium text-amber-100/80">
        {isRolling ? "Кубики летять…" : shown ? describeOutcome(shown) : isSecret ? "Результат побачить лише майстер" : "Торкніться кнопки, щоб кинути"}
      </div>
    </div>
  );
}

function TargetSaveLine({ save }: { save: NonNullable<DiceRollContext["targetSave"]> }) {
  return (
    <div className="flex flex-wrap items-baseline justify-center gap-x-2 rounded-xl border border-sky-400/25 bg-sky-500/10 px-3 py-2 text-center text-sm text-sky-100">
      Ціль кидає ряткидок {save.abilityName}
      <span className="text-base font-black text-sky-50">СК {save.dc}</span>
      {save.effect?.condition ? <span className="basis-full text-xs">При провалі — {TOKEN_CONDITION_LABELS[save.effect.condition]}</span> : null}
    </div>
  );
}

/// Кубики цілі кидає кімната, тож тут лише результат і повтор; поки кімната відповідає, другий кидок не піде.
function TargetSaveRoll({ disabled, onRoll }: { disabled: boolean; onRoll: () => void }) {
  const isWaiting = useRollVerdictStore((state) => state.key !== null && state.event === null);
  return (
    <>
      <RollVerdictLine />
      <button type="button" disabled={disabled || isWaiting} onClick={onRoll} className={cn(ACTION_BUTTON, ACTION_ACTIVE, "flex w-full items-center justify-center gap-1.5 px-3")}>
        <D20Icon className="h-4 w-4 shrink-0" />
        Кинути ряткидок
      </button>
    </>
  );
}

function CheckVerdict({ total, check }: { total: number; check: NonNullable<DiceRollContext["check"]> }) {
  const isSuccess = total >= check.dc;
  return (
    <div className={cn("rounded-xl px-3 py-2 text-center text-sm font-bold", isSuccess ? "bg-emerald-500/15 text-emerald-200" : "bg-rose-500/15 text-rose-200")}>
      {isSuccess ? `Успіх: ${total} ≥ СК ${check.dc} — ${check.successText}` : `Провал: ${total} < СК ${check.dc} — ${check.failureText}`}
    </div>
  );
}

const VERDICT_TONES = { good: "bg-emerald-500/15 text-emerald-200", bad: "bg-rose-500/15 text-rose-200", plain: "bg-white/5 text-slate-200" } as const;

/// Влучання видно одразу в лотку, а не лише в журналі: кімната відповідає за мить після кидка.
function RollVerdictLine() {
  const { key, event } = useRollVerdictStore();
  if (key === null) return null;
  const verdict = event ? buildRollVerdict(event) : null;
  if (event && !verdict) return null;
  return (
    <div role="status" className={cn("rounded-xl px-3 py-2 text-center text-sm", verdict ? cn("font-bold", VERDICT_TONES[verdict.tone]) : "text-slate-400")}>
      {verdict ? verdict.text : "Звіряємо кидок із ціллю…"}
    </div>
  );
}

/// Чому кидок пішов із перевагою — одним рядком, щоб гравець не шукав причину.
function StateLine({ action }: { action: DiceRollAction }) {
  const sources = action.modeSources ?? [];
  if (!action.isD20 || sources.length === 0) return null;
  const mode = action.mode ?? "NORMAL";
  const tone = mode === "ADVANTAGE" ? "text-emerald-300" : mode === "DISADVANTAGE" ? "text-rose-300" : "text-slate-300";
  const label = mode === "ADVANTAGE" ? "▲ Перевага" : mode === "DISADVANTAGE" ? "▼ Перешкода" : "Перевага й перешкода гасяться";
  return <div className={cn("mt-0.5 text-[11px] font-semibold", tone)}>{label} · {sources.join(", ")}</div>;
}

export function describeOutcome(outcome: DiceRollOutcome): string {
  const extras = (outcome.extraValues ?? []).map((die) => ` ${die.sign > 0 ? "+" : "−"} ${die.value} (${die.label})`).join("");
  const bonus = `${extras}${outcome.bonus ? ` ${outcome.bonus > 0 ? "+" : "−"} ${Math.abs(outcome.bonus)}` : ""}`;
  const typed = outcome.d20Mode === null ? describeDamageByType({ ...outcome, groups: [{ values: outcome.dieValues }], extra: outcome.extraValues }) : null;
  if (typed) return typed;
  if (outcome.d20Mode === null && !outcome.dieValues.length) return "Без кубиків";
  if (outcome.d20Mode === null) return outcome.critical === "TOTAL" ? `(${outcome.dieValues.join(" + ")}${bonus}) × 2` : `${outcome.dieValues.join(" + ")}${bonus}`;
  const natural = outcome.baseValue === 20 ? " · натуральна 20!" : outcome.baseValue === 1 ? " · натуральна 1" : "";
  if (outcome.d20Mode === "NORMAL") return `${outcome.baseValue}${bonus}${natural}`;
  const modeLabel = outcome.d20Mode === "ADVANTAGE" ? "перевага" : "перешкода";
  return `${modeLabel}: ${outcome.dieValues.join(" / ")} → ${outcome.baseValue}${bonus}${natural}`;
}
