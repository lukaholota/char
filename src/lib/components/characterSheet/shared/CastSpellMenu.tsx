"use client";

import { useState, type MouseEvent, type ReactNode } from "react";
import { Wand2 } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { buildCastingOptionKey, type CastingSlotOption } from "@/rules/spell-casting-slots";
import type { SpellChoice } from "@/rules/world3d/spells/spell-choices";

interface Props {
  spellName: string;
  options: readonly CastingSlotOption[];
  choices?: readonly SpellChoice[];
  disabled?: boolean;
  onCast: (option: CastingSlotOption, choice?: SpellChoice) => void;
}

const CAST_BUTTON = "flex h-7 w-7 sm:h-9 sm:w-9 items-center justify-center rounded-md border border-indigo-400/30 bg-indigo-500/10 text-indigo-200 hover:bg-indigo-500/20 disabled:opacity-50";

export default function CastSpellMenu({ spellName, options, choices, disabled, onCast }: Props) {
  if (options.length === 0) return null;

  return (
    <CastMenu spellName={spellName} title="Накласти: обрати слот" choices={choices} disabled={disabled}>
      {(choice) =>
        options.map((option) => (
          <DropdownMenuItem key={buildCastingOptionKey(option)} disabled={option.remaining <= 0} className="justify-between gap-3 [@media(pointer:coarse)]:min-h-11" onSelect={() => onCast(option, choice)}>
            <span>{describeSlot(option)}</span>
            <span className="text-xs text-slate-400">{option.remaining}</span>
          </DropdownMenuItem>
        ))
      }
    </CastMenu>
  );
}

type CastMenuProps = { spellName: string; title: string; choices?: readonly SpellChoice[]; disabled?: boolean; children: (choice?: SpellChoice) => ReactNode };

/**
 * Radix відкриває меню вже на pointerdown, тож свайп листа, що почався з палички, відкривав меню
 * й блокував прокрутку. Тут меню відкривається кліком: після свайпу Swiper клік не пропускає.
 */
function CastMenu({ spellName, title, choices = [], disabled, children }: CastMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  /// Колір «Світла» вже обрано: накласти можна без зайвого рішення.
  const initialChoice = choices.find(({ key }) => key === "amber");
  const [choice, setChoice] = useState(initialChoice);
  const changeOpen = (willOpen: boolean) => {
    setIsOpen(willOpen);
    setChoice(initialChoice);
  };

  return (
    <DropdownMenu open={isOpen} onOpenChange={changeOpen}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`Накласти «${spellName}»`}
          disabled={disabled}
          title={title}
          className={CAST_BUTTON}
          onPointerDown={(event) => event.preventDefault()}
          onClick={(event) => {
            event.stopPropagation();
            if (isKeyboardClick(event)) return;
            changeOpen(!isOpen);
          }}
        >
          <Wand2 className="h-3.5 w-3.5" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel className="px-2 py-1 text-xs text-slate-400">Накласти «{spellName}»</DropdownMenuLabel>
        {choices.length ? (
          <DropdownMenuRadioGroup
            aria-label="Варіант закляття"
            value={choice?.key ?? ""}
            onValueChange={(key) => setChoice(key === choice?.key ? undefined : choices.find((known) => known.key === key))}
            className="mb-1 grid max-w-72 grid-cols-2 border-b border-white/10 pb-1"
          >
            {choices.map(({ key, name }) => (
              <DropdownMenuRadioItem key={key} value={key} className="min-h-11" onSelect={(event) => event.preventDefault()}>
                {name}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        ) : null}
        {children(choice)}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/// Замовляння нічого не витрачає: кнопка показує чаклування у 3D-світі, а меню має лише те, де є що обрати.
export function CastCantripButton({ spellName, choices, onCast }: { spellName: string; choices: readonly SpellChoice[]; onCast: (choice?: SpellChoice) => void }) {
  if (choices.length) {
    return (
      <CastMenu spellName={spellName} title="Накласти: обрати варіант" choices={choices}>
        {(choice) => <DropdownMenuItem className="min-h-11" onSelect={() => onCast(choice)}>Накласти</DropdownMenuItem>}
      </CastMenu>
    );
  }
  return (
    <button
      type="button"
      aria-label={`Накласти «${spellName}»`}
      title="Накласти"
      className={CAST_BUTTON}
      onClick={(event) => {
        event.stopPropagation();
        onCast();
      }}
    >
      <Wand2 className="h-3.5 w-3.5" />
    </button>
  );
}

function isKeyboardClick(event: MouseEvent<HTMLButtonElement>): boolean {
  return event.detail === 0;
}

export function describeSlot(option: CastingSlotOption): string {
  if (option.kind === "FREE_USE") return `Без слоту — ${option.featureName}`;
  if (option.kind === "SPELL_POINTS") return `Очки чар: ${option.slotLevel}-й рівень, ${option.cost} оч.`;
  return option.kind === "PACT_SLOT" ? `Слот пакту ${option.slotLevel}-го рівня` : `Слот ${option.slotLevel}-го рівня`;
}
