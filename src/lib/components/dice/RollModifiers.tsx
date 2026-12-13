"use client";

import { Minus, Plus, SlidersHorizontal, X } from "lucide-react";
import type { DiceRollAction, ExtraDie } from "@/lib/stores/diceUIStore";
import { useGameSessionStore } from "@/lib/stores/gameSessionStore";
import { Switch } from "@/components/ui/switch";
import { formatModifier } from "@/lib/logic/utils";
import { ROLL_MOODS, type DamageMultiplier, type RollMood } from "@/rules/game-roll";
import { cn } from "@/lib/utils";
import { formatExtraDice } from "./roll-contexts";
import { chooseRollPreference, ROLL_SWITCH_LABELS, useCampaignRollPreferences, useRollPreferences } from "./useRollPreferences";

export type RollModifiers = { dice: ExtraDie[]; bonus: number; damageMultiplier?: DamageMultiplier };

export const NO_ROLL_MODIFIERS: RollModifiers = { dice: [], bonus: 0 };

const SIDES = [4, 6, 8, 10, 12] as const;
const MAX_DICE = 12;
const MAX_BONUS = 99;
const LABEL = "Ситуативно";
const BUTTON = "min-h-11 rounded-xl border text-sm font-semibold transition active:scale-95 disabled:opacity-50";
const IDLE = "border-white/10 bg-slate-900/60 text-slate-200 hover:bg-slate-800";
const ACTIVE = "border-amber-400/50 bg-amber-500/20 text-amber-50";

export function hasRollModifiers(modifiers: RollModifiers): boolean {
  return modifiers.dice.length > 0 || modifiers.bonus !== 0 || modifiers.damageMultiplier !== undefined;
}

export function applyRollModifiers(action: DiceRollAction, modifiers: RollModifiers): DiceRollAction {
  if (!hasRollModifiers(modifiers)) return action;
  return { ...action, bonus: action.bonus + modifiers.bonus, extraDice: [...(action.extraDice ?? []), ...modifiers.dice], ...(!action.isD20 && modifiers.damageMultiplier ? { damageMultiplier: modifiers.damageMultiplier } : {}) };
}

export function describeRollModifiers(modifiers: RollModifiers): string {
  return [formatExtraDice(modifiers.dice), modifiers.bonus ? formatModifier(modifiers.bonus) : "", modifiers.damageMultiplier === 2 ? "×2" : modifiers.damageMultiplier === 0.5 ? "÷2" : ""].filter(Boolean).join(" ");
}

export function addSituationalDie(modifiers: RollModifiers, sides: number, sign: 1 | -1): RollModifiers {
  if (modifiers.dice.length >= MAX_DICE) return modifiers;
  return { ...modifiers, dice: [...modifiers.dice, { sides, sign, label: LABEL }] };
}

export function changeSituationalBonus(modifiers: RollModifiers, step: number): RollModifiers {
  return setSituationalBonus(modifiers, modifiers.bonus + step);
}

export function setSituationalBonus(modifiers: RollModifiers, bonus: number): RollModifiers {
  return { ...modifiers, bonus: Number.isFinite(bonus) ? Math.max(-MAX_BONUS, Math.min(MAX_BONUS, Math.trunc(bonus))) : 0 };
}

export function RollModifiersToggle({ isOpen, modifiers, onToggle }: { isOpen: boolean; modifiers: RollModifiers; onToggle: () => void }) {
  const summary = describeRollModifiers(modifiers);
  return (
    <button
      type="button"
      aria-expanded={isOpen}
      aria-label={summary ? `Модифікатори кидка: ${summary}` : "Модифікатори кидка"}
      title="Перевага, кубики й бонус до кидка"
      onClick={onToggle}
      className={cn(BUTTON, "flex w-11 items-center justify-center", isOpen || summary ? ACTIVE : IDLE)}
    >
      <SlidersHorizontal className="h-4 w-4" aria-hidden />
    </button>
  );
}

type PanelProps = { modifiers: RollModifiers; sign: 1 | -1; onSign: (sign: 1 | -1) => void; onChange: (modifiers: RollModifiers) => void };

export function RollModifiersPanel({ modifiers, sign, onSign, onChange }: PanelProps) {
  const isFull = modifiers.dice.length >= MAX_DICE;
  return (
    <div role="group" aria-label="Модифікатори кидка" className="space-y-2 rounded-xl border border-white/10 bg-slate-900/40 p-2">
      <div className="px-1 text-xs text-slate-300">Укриття, Благословення, рішення майстра — додаються до наступного кидка. Перевагу обирайте кнопкою кидка</div>
      <div className="grid grid-cols-6 gap-1.5">
        <button type="button" onClick={() => onSign(sign > 0 ? -1 : 1)} aria-label={sign > 0 ? "Кубики додаються. Перемкнути на віднімання" : "Кубики віднімаються. Перемкнути на додавання"} className={cn(BUTTON, sign > 0 ? IDLE : "border-rose-400/50 bg-rose-500/20 text-rose-50")}>
          {sign > 0 ? "+" : "−"}
        </button>
        {SIDES.map((sides) => (
          <button key={sides} type="button" disabled={isFull} onClick={() => onChange(addSituationalDie(modifiers, sides, sign))} className={cn(BUTTON, IDLE)}>
            {sign > 0 ? "+" : "−"}к{sides}
          </button>
        ))}
      </div>
      {modifiers.dice.length ? (
        <ul className="flex flex-wrap gap-1.5" aria-label="Додані кубики">
          {modifiers.dice.map((die, index) => (
            <li key={index}>
              <button type="button" onClick={() => onChange({ ...modifiers, dice: modifiers.dice.filter((_, position) => position !== index) })} aria-label={`Прибрати ${formatExtraDice([die])}`} className={cn(BUTTON, ACTIVE, "flex items-center gap-1 px-3")}>
                {formatExtraDice([die])}
                <X className="h-3.5 w-3.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex items-center gap-1.5">
        <span className="flex-1 px-1 text-sm text-slate-300">Бонус</span>
        <button type="button" onClick={() => onChange(changeSituationalBonus(modifiers, -1))} aria-label="Зменшити бонус" className={cn(BUTTON, IDLE, "flex w-11 items-center justify-center")}>
          <Minus className="h-4 w-4" aria-hidden />
        </button>
        <input
          type="number"
          inputMode="numeric"
          min={-MAX_BONUS}
          max={MAX_BONUS}
          aria-label="Бонус"
          value={modifiers.bonus || ""}
          placeholder="+0"
          onChange={(event) => onChange(setSituationalBonus(modifiers, Number(event.target.value)))}
          className="h-11 w-14 rounded-xl border border-white/10 bg-slate-950/60 text-center text-base font-bold tabular-nums text-amber-100 placeholder:text-amber-100/60"
        />
        <button type="button" onClick={() => onChange(changeSituationalBonus(modifiers, 1))} aria-label="Збільшити бонус" className={cn(BUTTON, IDLE, "flex w-11 items-center justify-center")}>
          <Plus className="h-4 w-4" aria-hidden />
        </button>
        <button type="button" disabled={!hasRollModifiers(modifiers)} onClick={() => onChange(NO_ROLL_MODIFIERS)} className={cn(BUTTON, IDLE, "px-3")}>
          Скинути
        </button>
      </div>
      <RollMoodPicker />
      <PreferenceSwitch preference="isRollInstant" />
      <PreferenceSwitch preference="isTrayClosedAfterRoll" />
    </div>
  );
}

export function DamageMultiplierPicker({ modifiers, onChange }: Pick<PanelProps, "modifiers" | "onChange">) {
  return (
    <div className="flex items-center gap-1.5" role="group" aria-label="Множник шкоди">
      <span className="flex-1 text-sm text-slate-300">Множник шкоди</span>
      {([2, 0.5] as const).map((factor) => {
        const selected = modifiers.damageMultiplier === factor;
        return <button key={factor} type="button" aria-pressed={selected} onClick={() => onChange({ ...modifiers, damageMultiplier: selected ? undefined : factor })} className={cn(BUTTON, "min-w-11 px-2", selected ? ACTIVE : IDLE)}>{factor === 2 ? "×2" : "÷2"}</button>;
      })}
    </div>
  );
}

function RollMoodPicker() {
  const isInRoom = useGameSessionStore((state) => state.active !== null);
  const mood = useGameSessionStore((state) => state.rollMood);
  if (!isInRoom) return null;
  const pick = (next: RollMood) => useGameSessionStore.getState().setViewPreferences({ rollMood: next === mood ? null : next });
  return (
    <div role="group" aria-label="Настрій кидка — бачать усі в кімнаті" className="space-y-1">
      <div className="px-1 text-xs text-slate-300">Настрій кидка — бачать усі в журналі</div>
      <div className="grid grid-cols-4 gap-1.5">
        {(Object.keys(ROLL_MOODS) as RollMood[]).map((key) => (
          <button key={key} type="button" aria-pressed={key === mood} aria-label={ROLL_MOODS[key].label} title={ROLL_MOODS[key].label} onClick={() => pick(key)} className={cn(BUTTON, "text-lg", key === mood ? ACTIVE : IDLE)}>
            {ROLL_MOODS[key].emoji}
          </button>
        ))}
      </div>
    </div>
  );
}

function PreferenceSwitch({ preference }: { preference: keyof typeof ROLL_SWITCH_LABELS }) {
  const campaign = useCampaignRollPreferences();
  const isOn = useRollPreferences(campaign)[preference];
  return (
    <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 px-1 text-sm text-slate-300">
      {ROLL_SWITCH_LABELS[preference]}
      <Switch checked={isOn} onCheckedChange={(isChecked) => chooseRollPreference(preference, isChecked, campaign)} />
    </label>
  );
}
