"use client";

import { Dices, ImagePlus, ScrollText, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { HeroRecipe } from "@/rules/world3d/appearance";
import { isSameLook, LOOK_CATEGORIES, listLookCategories, type LookCategory } from "@/rules/world3d/workshop/look-categories";
import { READY_LOOKS, rollLook } from "@/rules/world3d/workshop/roll-look";
import { ACTIVE, IconButton, TextField } from "../editor/panels/fields";
import { FieldGroup, OptionGrid } from "./look-fields";
import { readVariants, VARIANTS_LIMIT, writeVariants, type LookVariant, type UserId } from "./look-shelf";

type Props = { userId: UserId; persId: number; look: HeroRecipe; suggested: HeroRecipe; change: (look: HeroRecipe) => void; onPortrait: () => void };
const FIELD_MODELS = [{ value: "bard", label: "3D-герой" }, { value: "figurine", label: "Фігурка з портретом" }] as const;

export function QuickPanel({ userId, persId, look, suggested, change, onPortrait }: Props) {
  const take = (recipe: HeroRecipe) => change({ ...recipe, model: look.model });
  return (
    <>
      <div className="grid gap-2">
        <Button type="button" variant="outline" onClick={() => take(suggested)} className="h-11 justify-start gap-2"><ScrollText className="h-4 w-4" aria-hidden />Підібрати за аркушем</Button>
        <Button type="button" variant="outline" onClick={onPortrait} className="h-11 justify-start gap-2"><ImagePlus className="h-4 w-4" aria-hidden />Зробити з героя портрет</Button>
      </div>
      <FieldGroup title="Готові образи">
        <div className="grid grid-cols-2 gap-1.5">
          {READY_LOOKS.map(({ name, recipe }) => <button key={name} type="button" onClick={() => take(recipe)} className="min-h-11 rounded-xl px-3 py-1.5 text-left text-sm text-slate-200 ring-1 ring-inset ring-white/10 hover:bg-white/10">{name}</button>)}
        </div>
      </FieldGroup>
      <LookRoller look={look} change={change} />
      <Variants userId={userId} persId={persId} look={look} change={change} />
      <FieldGroup title="Хто стоїть на полі"><OptionGrid label="Хто стоїть на полі" value={look.model} options={FIELD_MODELS} onChange={(model) => change({ ...look, model })} /></FieldGroup>
    </>
  );
}

function LookRoller({ look, change }: Pick<Props, "look" | "change">) {
  const [locked, setLocked] = useState<ReadonlySet<LookCategory>>(new Set());
  const toggle = (category: LookCategory) => setLocked(new Set(locked.has(category) ? [...locked].filter((name) => name !== category) : [...locked, category]));
  return (
    <FieldGroup title="Випадковий вигляд" note="Раса й будова лишаються. Позначте, чого ще не чіпати.">
      <Button type="button" variant="outline" onClick={() => change(rollLook(look, locked, Math.floor(Math.random() * 2 ** 31)))} className="h-11 w-full gap-2"><Dices className="h-4 w-4" aria-hidden />Кинути</Button>
      <div role="group" aria-label="Чого не чіпати" className="flex flex-wrap gap-1">
        {listLookCategories().filter((category) => category !== "anatomy").map((category) => (
          <button key={category} type="button" aria-pressed={locked.has(category)} onClick={() => toggle(category)} className={cn("h-11 rounded-xl px-3 text-sm text-slate-300 ring-1 ring-inset ring-white/10 hover:bg-white/10", locked.has(category) && ACTIVE)}>{LOOK_CATEGORIES[category]}</button>
        ))}
      </div>
    </FieldGroup>
  );
}

function Variants({ userId, persId, look, change }: Pick<Props, "userId" | "persId" | "look" | "change">) {
  const [variants, setVariants] = useState(() => readVariants(userId, persId));
  const [name, setName] = useState("");
  const isFull = variants.length >= VARIANTS_LIMIT;
  const keep = (next: LookVariant[]) => {
    if (!writeVariants(userId, persId, next)) return void toast.error("Браузер не дав зберегти варіант. Звільніть місце або вимкніть приватний режим.");
    setVariants(next);
  };
  const add = () => {
    keep([{ name: name || `Варіант ${variants.length + 1}`, savedAt: Date.now(), look }, ...variants]);
    setName("");
  };
  const remove = (variant: LookVariant) => {
    keep(variants.filter((other) => other !== variant));
    toast(`Варіант «${variant.name}» прибрано`, { action: { label: "Скасувати", onClick: () => keep(variants) } });
  };
  return (
    <FieldGroup title="Мої варіанти" note={isFull ? `Збережено ${VARIANTS_LIMIT} варіантів. Приберіть зайвий, щоб додати новий.` : "Зберігаються на цьому пристрої."}>
      <form onSubmit={(event) => (event.preventDefault(), add())} className="flex gap-2">
        <div className="min-w-0 flex-1"><TextField label="Назва варіанта" placeholder="Назва варіанта" isLabelHidden value={name} onCommit={(next) => setName(next.slice(0, 60))} /></div>
        <Button type="submit" variant="outline" disabled={isFull} className="h-11">Зберегти</Button>
      </form>
      <ul>
        {variants.map((variant) => (
          <li key={variant.savedAt} className="flex items-center gap-1">
            <button type="button" aria-pressed={isSameLook(variant.look, look)} onClick={() => change(variant.look)} className={cn("min-h-11 min-w-0 flex-1 truncate rounded-xl px-3 text-left text-sm text-slate-200 hover:bg-white/10", isSameLook(variant.look, look) && ACTIVE)}>{variant.name}</button>
            <IconButton icon={Trash2} label={`Прибрати варіант «${variant.name}»`} onClick={() => remove(variant)} />
          </li>
        ))}
      </ul>
    </FieldGroup>
  );
}
