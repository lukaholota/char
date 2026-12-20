"use client";

import { useEffect, useMemo, useState } from "react";
import { Minus, Plus, Trash2, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import type { PersWithRelations } from "@/lib/actions/pers";
import { itemRarityTranslations, magicItemTypeTranslations } from "@/lib/refs/translation";
import { fillDefaultCharges, findItemChargeRules } from "@/rules/magic-item-charge-text";
import { describeMissingSteps, findMissingActivationSteps } from "@/lib/logic/magic-item-activation";
import { hasCountedEffects } from "@/lib/logic/magic-item-effect-text";
import { findMagicItemEffects } from "@/rules/magic-item-effects";
import { findMagicWeaponTraits } from "@/rules/magic-weapons";
import { findItemSpellUse } from "@/rules/magic-item-spell-uses";
import { findItemRolls } from "@/rules/magic-item-action-rolls";
import { findMagicItemState } from "@/rules/magic-item-states";
import { MAGIC_ITEM_QUANTITY_LIMIT, isStackableMagicItem } from "@/rules/magic-item-quantity";
import { ContentImage } from "@/components/no-ai/ContentImage";
import { buildMediaImageUrl } from "@/lib/media-url";
import { MagicItemChargesControl } from "./MagicItemChargesControl";
import { STATUS_SECTION_CLASS } from "./MagicItemSheetStatus";

export type PersMagicItemLink = PersWithRelations["magicItems"][number];
export type MagicItemLinkUpdates = { isEquipped?: boolean; isAttuned?: boolean; persWeaponId?: number | null; quantity?: number };

type Props = {
  pmi: PersMagicItemLink;
  isRemoving: boolean;
  onSelect: () => void;
};

const translate = (dictionary: Record<string, string>, key: string) => dictionary[key] ?? key;

export function MagicItemRow({ pmi, isRemoving, onSelect }: Props) {
  const item = pmi.magicItem;
  const charges = useMemo(() => findLinkCharges(pmi), [pmi]);
  const inactiveHint = useMemo(() => findInactiveHint(pmi), [pmi]);

  return (
    <div className={`w-full overflow-hidden transition-[opacity,translate,max-height,padding,margin] duration-300 ${isRemoving ? "opacity-0 translate-x-2 max-h-0 py-0" : "opacity-100 translate-x-0 max-h-96 mb-1.5"}`}>
      <button type="button" className="flex w-full min-h-11 items-start gap-3 rounded-lg border border-white/5 bg-slate-800/40 px-3 py-2 text-left hover:bg-slate-800/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring" onClick={onSelect} disabled={isRemoving}>
        {item.imageKey ? (
          <span className="relative h-10 w-10 shrink-0 overflow-hidden rounded-md border border-white/10">
            <ContentImage src={buildMediaImageUrl(item.imageKey, "thumbnail")} alt="" provenance="manual" fill sizes="40px" className="object-cover" />
          </span>
        ) : null}
        <span className="min-w-0 flex-1">
          <span className="font-bold text-slate-50 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-violet-200 break-words">{item.name}</span>
            {pmi.quantity > 1 ? <span className="text-sm font-semibold text-slate-300">×{pmi.quantity}</span> : null}
          </span>
          <span className="mt-0.5 flex flex-wrap items-baseline gap-x-1 gap-y-0.5 text-xs text-slate-400">
            <span>{translate(magicItemTypeTranslations, item.itemType)} • {translate(itemRarityTranslations, item.rarity)}</span>
            <MagicItemStatusLabels pmi={pmi} compact />
          </span>
          {charges.chargesMax !== null && <span className="mt-1 block text-xs tabular-nums text-slate-300">Заряди {charges.chargesCurrent}/{charges.chargesMax}</span>}
          {inactiveHint ? <span className="mt-1 block text-xs text-amber-300/90">{inactiveHint}</span> : null}
        </span>
      </button>
    </div>
  );
}

function MagicItemStatusLabels({ pmi, compact = false }: { pmi: PersMagicItemLink; compact?: boolean }) {
  if (!pmi.isEquipped && !pmi.isAttuned) return null;
  const hasBoth = pmi.isEquipped && pmi.isAttuned;
  return (
    <span className={compact ? `grow shrink-0 [container-type:inline-size] ${hasBoth ? "basis-[4.5rem]" : "basis-[3rem]"}` : "mt-1 block text-xs"}>
      <span className="flex flex-wrap gap-x-1 gap-y-0.5">
        {pmi.isEquipped && (
          <span className="whitespace-nowrap text-violet-300" title="Екіпіровано">
            <span className={compact ? (hasBoth ? "sr-only [@container(min-width:6.875rem)]:not-sr-only" : "sr-only [@container(min-width:4rem)]:not-sr-only") : undefined}>Екіпіровано</span>
            {compact && <span aria-hidden className={hasBoth ? "[@container(min-width:6.875rem)]:hidden" : "[@container(min-width:4rem)]:hidden"}>Екіп.</span>}
          </span>
        )}
        {pmi.isAttuned && (
          <span className="whitespace-nowrap text-amber-300" title="Налаштовано">
            <span className={compact ? (hasBoth ? "sr-only [@container(min-width:8.5rem)]:not-sr-only" : "sr-only [@container(min-width:4.5rem)]:not-sr-only") : undefined}>Налаштовано</span>
            {compact && <span aria-hidden className={hasBoth ? "[@container(min-width:8.5rem)]:hidden" : "[@container(min-width:4.5rem)]:hidden"}>Налашт.</span>}
          </span>
        )}
      </span>
    </span>
  );
}

export function findLinkCharges(pmi: PersMagicItemLink) {
  return fillDefaultCharges({ chargesMax: pmi.chargesMax, chargesCurrent: pmi.chargesCurrent }, findItemChargeRules(pmi.magicItem.description));
}

export function MagicItemLinkControls({ pmi, isReadOnly, isPending, onDelete, onUpdate, onChargesChanged }: {
  pmi: PersMagicItemLink;
  isReadOnly?: boolean;
  isPending: boolean;
  onDelete: () => void;
  onUpdate: (updates: MagicItemLinkUpdates) => void;
  onChargesChanged: () => void;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  useEffect(() => {
    if (!confirmDelete) return;
    const timeout = setTimeout(() => setConfirmDelete(false), 3000);
    return () => clearTimeout(timeout);
  }, [confirmDelete]);
  const item = pmi.magicItem;
  const chargeRules = findItemChargeRules(item.description);
  const charges = fillDefaultCharges({ chargesMax: pmi.chargesMax, chargesCurrent: pmi.chargesCurrent }, chargeRules);
  const showsCharges = charges.chargesMax !== null || /заряд/.test(item.description ?? "") || findItemSpellUse(item) !== null;

  if (isReadOnly) {
    return (
      <div className={STATUS_SECTION_CLASS}>
        <MagicItemStatusLabels pmi={pmi} />
        {!isStackableMagicItem(item) && !pmi.isEquipped && <p className="text-sm text-slate-300">Не екіпіровано</p>}
        {item.requiresAttunement && !pmi.isAttuned && <p className="text-sm text-slate-300">Не налаштовано</p>}
        {(isStackableMagicItem(item) || pmi.quantity > 1) && <p className="mt-1 text-sm text-slate-300">Кількість: {pmi.quantity}</p>}
        {charges.chargesMax !== null && <p className="mt-1 text-sm tabular-nums text-slate-300">Заряди {charges.chargesCurrent}/{charges.chargesMax}</p>}
      </div>
    );
  }

  return (
    <div className={STATUS_SECTION_CLASS}>
      <div className="flex flex-wrap items-start gap-2">
        <div className={`flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5 ${confirmDelete ? "flex-[1_1_auto]" : "flex-1"}`}>
          {isStackableMagicItem(item) && (
            <div className="flex items-center gap-2 text-sm text-slate-300">
              Кількість
              <QuantityStepper name={item.name} quantity={pmi.quantity} isPending={isPending} onChange={(quantity) => onUpdate({ quantity })} />
            </div>
          )}
          {item.requiresAttunement && (
            <Button
              variant="outline"
              size="sm"
              className={`min-h-10 gap-1 px-2 ${pmi.isAttuned ? "border-amber-500/30 text-amber-300 bg-amber-400/10" : "text-slate-300 hover:text-amber-300"}`}
              disabled={isPending}
              onClick={() => onUpdate({ isAttuned: !pmi.isAttuned })}
              aria-pressed={pmi.isAttuned}
              aria-label={pmi.isAttuned ? `Скасувати налаштування: ${item.name}` : `Налаштуватися: ${item.name}`}
            >
              <Zap className="h-4 w-4" />
              {pmi.isAttuned ? "Налаштовано" : "Налаштуватися"}
            </Button>
          )}
          {!isStackableMagicItem(item) && (
            <label className="flex min-h-10 cursor-pointer items-center gap-1.5 text-sm text-slate-300">
              <Switch checked={pmi.isEquipped} disabled={isPending} onCheckedChange={(isEquipped) => onUpdate({ isEquipped })} aria-label={`Екіпіровано: ${item.name}`} />
              Екіпіровано
            </label>
          )}
          {showsCharges && <MagicItemChargesControl persId={pmi.persId} persMagicItemId={pmi.persMagicItemId} itemName={item.name} recovery={chargeRules.recovery} charges={charges} onChanged={onChargesChanged} />}
        </div>
        <Button
          variant="ghost"
          size={confirmDelete ? "sm" : "icon"}
          className={`ml-auto min-h-10 shrink-0 gap-1.5 ${confirmDelete ? "bg-red-500/20 text-red-400" : "text-slate-400 hover:text-red-400"}`}
          disabled={isPending}
          title={confirmDelete ? "Підтвердити видалення" : "Видалити"}
          aria-label={confirmDelete ? `Підтвердити видалення: ${item.name}` : `Видалити: ${item.name}`}
          onClick={() => {
            if (!confirmDelete) return setConfirmDelete(true);
            setConfirmDelete(false);
            onDelete();
          }}
        >
          <Trash2 className="h-4 w-4" />
          {confirmDelete && "Видалити?"}
        </Button>
      </div>
    </div>
  );
}

function QuantityStepper({ name, quantity, isPending, onChange }: { name: string; quantity: number; isPending: boolean; onChange: (quantity: number) => void }) {
  return (
    <div className="flex items-center rounded-md border border-white/10" role="group" aria-label={`Кількість: ${name}`}>
      <Button variant="ghost" size="icon" className="h-10 w-10" disabled={isPending || quantity <= 1} aria-label="Менше" onClick={() => onChange(quantity - 1)}>
        <Minus className="h-4 w-4" />
      </Button>
      <output className="min-w-7 text-center text-sm font-semibold tabular-nums text-slate-100" aria-live="polite">{quantity}</output>
      <Button variant="ghost" size="icon" className="h-10 w-10" disabled={isPending || quantity >= MAGIC_ITEM_QUANTITY_LIMIT} aria-label="Більше" onClick={() => onChange(quantity + 1)}>
        <Plus className="h-4 w-4" />
      </Button>
    </div>
  );
}

export const PICK_WEAPON_HINT = "Бонус до зброї ще не діє — торкніться предмета й оберіть, яка це зброя на листі.";

function findInactiveHint(pmi: PersMagicItemLink): string | null {
  const steps = findMissingActivationSteps(pmi);
  if (steps.length === 0 && pmi.persWeaponId === null && findMagicWeaponTraits(pmi.magicItem)) return PICK_WEAPON_HINT;
  if (steps.length === 0) return null;
  if (hasCountedEffects(findMagicItemEffects(pmi.magicItem))) return `Бонуси ще не діють — ${describeMissingSteps(steps)}.`;
  return hasSheetUse(pmi.magicItem) ? `Щоб користуватися, ${describeMissingSteps(steps)}.` : null;
}

/// Предмет, яким користуються з листа (кидки з опису, панель заклинання, стан), — працює лише екіпірованим.
export function hasSheetUse(item: PersMagicItemLink["magicItem"]): boolean {
  if (isStackableMagicItem(item)) return false;
  return findMagicItemState(item) !== null || findItemSpellUse(item) !== null || findItemRolls(item.description ?? "").length > 0;
}
