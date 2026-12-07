"use client";

import { useState, type ReactNode } from "react";
import { ABILITY_FIELDS, CREATURE_PROSE_FIELDS, CREATURE_SIZES, CREATURE_TYPES, type HomebrewFieldErrors } from "@/lib/logic/homebrew-input";
import type { HomebrewCreatureFormValues } from "@/lib/logic/homebrew-form-values";
import { CHALLENGE_RATINGS } from "@/rules/challenge-rating";
import { CREATURE_ACTION_TEMPLATES, CreatureActionsCheck } from "./CreatureActionsCheck";
import { RichTextField, SelectField, TextField } from "./HomebrewFormFields";

const ABILITY_LABELS: Record<(typeof ABILITY_FIELDS)[number], string> = { strength: "СИЛ", dexterity: "СПР", constitution: "СТА", intelligence: "ІНТ", wisdom: "МУД", charisma: "ХАР" };
const PROSE_LABELS: Record<(typeof CREATURE_PROSE_FIELDS)[number], string> = {
  specialAbilities: "Риси",
  actions: "Дії",
  bonusActions: "Бонусні дії",
  reactions: "Реакції",
  legendaryActions: "Легендарні дії",
  description: "Опис",
};
const DETAIL_FIELDS = [
  { name: "savingThrows", label: "Ряткидки", placeholder: "Спр +4, Муд +3" },
  { name: "skills", label: "Навички", placeholder: "Уважність +5" },
  { name: "damageVulnerability", label: "Вразливість до шкоди", placeholder: "" },
  { name: "damageResistance", label: "Опір шкоді", placeholder: "" },
  { name: "damageImmunity", label: "Імунітет до шкоди", placeholder: "" },
  { name: "conditionImmunity", label: "Імунітет до станів", placeholder: "" },
  { name: "senses", label: "Чуття", placeholder: "Темнозір 60 фт., пасивна Уважність 13" },
  { name: "languages", label: "Мови", placeholder: "—" },
] as const;

type Props = { values: HomebrewCreatureFormValues; errors: HomebrewFieldErrors; set: (key: Exclude<keyof HomebrewCreatureFormValues, "spells">) => (value: string) => void; children?: ReactNode };

/// Поля статблока спільні для хоумбрю й правки істоти в кампанії; children стають одразу після назви.
export function CreatureStatblockFields({ values, errors, set, children }: Props) {
  const [sizes] = useState(() => listOptions(CREATURE_SIZES, values.size));
  const [challenges] = useState(() => listOptions(CHALLENGE_RATINGS, values.challenge));
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField name="name" label="Назва" value={values.name} onChange={set("name")} maxLength={120} error={errors.name} />
        {children}
        <SelectField name="size" label="Розмір" value={values.size} onChange={set("size")} options={sizes} error={errors.size} />
        <TextField name="type" label="Тип" value={values.type} onChange={set("type")} maxLength={128} list="homebrew-creature-types" placeholder="Чудовисько" error={errors.type} />
        <TextField name="alignment" label="Світогляд" value={values.alignment} onChange={set("alignment")} maxLength={64} placeholder="Хаотично-злий" />
        <TextField name="ac" label="Клас броні" value={values.ac} onChange={set("ac")} maxLength={64} placeholder="15 (природний)" error={errors.ac} />
        <TextField name="hp" label="Хіти" value={values.hp} onChange={set("hp")} maxLength={64} placeholder="45 (6к10 + 12)" error={errors.hp} />
        <TextField name="speed" label="Швидкість" value={values.speed} onChange={set("speed")} maxLength={120} placeholder="30 фт., політ 60 фт." error={errors.speed} />
        <SelectField name="challenge" label="Показник небезпеки" value={values.challenge} onChange={set("challenge")} options={challenges} error={errors.challenge} />
      </div>
      <datalist id="homebrew-creature-types">
        {CREATURE_TYPES.map((type) => (
          <option key={type} value={type} />
        ))}
      </datalist>

      <fieldset className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-400">Характеристики</legend>
        {ABILITY_FIELDS.map((field) => (
          <label key={field} className="space-y-1 text-center" htmlFor={`homebrew-${field}`}>
            <span className="text-xs font-bold text-slate-400">{ABILITY_LABELS[field]}</span>
            <input id={`homebrew-${field}`} type="number" inputMode="numeric" value={values[field]} onChange={(event) => set(field)(event.target.value)} className="h-11 w-full rounded-lg border border-white/10 bg-slate-950/50 text-center text-base text-slate-100 outline-none focus:ring-1 focus:ring-amber-400/40" />
            {errors[field] ? <span className="block text-xs text-rose-300">{errors[field]}</span> : null}
          </label>
        ))}
      </fieldset>

      <div className="grid gap-3 sm:grid-cols-2">
        {DETAIL_FIELDS.map((field) => (
          <TextField key={field.name} name={field.name} label={field.label} value={values[field.name]} onChange={set(field.name)} maxLength={300} placeholder={field.placeholder} error={errors[field.name]} rows={field.name === "skills" ? 3 : undefined} className={field.name === "skills" ? "sm:col-span-2" : undefined} />
        ))}
      </div>

      {CREATURE_PROSE_FIELDS.map((field) =>
        field === "actions" ? (
          <div key={field} className="space-y-2">
            <RichTextField name={field} label={PROSE_LABELS[field]} value={values.actions} onChange={set(field)} isTall error={errors[field]} hint="Кубики в статблоці кидаються тапом: «+5 до влучання», шкода «1к10 + 3» (або 1d10+3), а перед шкодою — «ряткидок Мудрості СК 12». Почніть із шаблону." placeholder="Укус. Рукопашна атака: +5 до влучання, досяжність 5 фт. Влучання: 8 (1к10 + 3) колючої шкоди." snippets={CREATURE_ACTION_TEMPLATES} />
            <CreatureActionsCheck markdown={values.actions} />
          </div>
        ) : (
          <RichTextField key={field} name={field} label={PROSE_LABELS[field]} value={values[field]} onChange={set(field)} error={errors[field]} />
        ),
      )}
    </>
  );
}

/// Бестіарій має значення поза списком («Малий або Середній», «-»): вони лишаються вибором, поки істоту не змінять.
function listOptions(options: readonly string[], current: string) {
  return [...new Set([current, ...options])].sort((a, b) => options.indexOf(a) - options.indexOf(b)).map((value) => ({ value, label: value }));
}
