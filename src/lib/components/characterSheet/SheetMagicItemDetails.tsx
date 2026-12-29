"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { PersWithRelations } from "@/lib/actions/pers";
import { deleteMagicItem, drinkPotion, stepMagicItemCharges, updateMagicItem } from "@/lib/actions/magic-item-actions";
import { openRoomRoll } from "@/lib/components/game/open-room-roll";
import { useOfflineQueue } from "@/hooks/useOfflineQueue";
import { createOperationId } from "@/lib/offline/queue";
import { MagicItemInfoModal } from "@/lib/components/levelUp/MagicItemInfoModal";
import { listManualBonusOverlaps } from "@/lib/logic/magic-item-sheet-status";
import { describeMissingSteps, findMissingActivationSteps, isMagicItemActive } from "@/lib/logic/magic-item-activation";
import { hasCountedEffects } from "@/lib/logic/magic-item-effect-text";
import { findMagicItemEffects } from "@/rules/magic-item-effects";
import { findMagicItemState } from "@/rules/magic-item-states";
import { PICK_WEAPON_HINT, MagicItemLinkControls, findLinkCharges, hasSheetUse, type MagicItemLinkUpdates, type PersMagicItemLink } from "./MagicItemRow";
import { MagicItemSheetStatus, MagicItemStateSwitch, PotionDrinkPanel } from "./MagicItemSheetStatus";
import { describePotionDrink } from "@/lib/logic/potion-drink-text";
import { isDrinkableMagicItem } from "@/rules/potions";
import { findMagicWeaponTraits } from "@/rules/magic-weapons";
import { findPersWeaponName } from "@/lib/logic/weapon-name";
import { ItemHandoff } from "@/lib/components/game/item-handoff";
import { findMagicItemHandoff } from "@/lib/logic/sheet-item-handoff";
import { MagicWeaponLinkPanel } from "./MagicWeaponLinkPanel";
import { buildSpentReturn } from "./shared/build-spent-return";
import { MagicItemSpellUsePanel } from "./MagicItemSpellUsePanel";
import { buildItemSpellRoll } from "./slides/sheet-spell-rolls";
import { pluralizeCharges } from "@/rules/magic-item-charge-text";
import { ItemRollUseContext, type ItemRollUse } from "@/lib/components/magicItems/item-roll-use";
import { describeCharges, findItemSpellUse, type ItemSpellUse } from "@/rules/magic-item-spell-uses";

export function SheetMagicItemDetails({ pers, isReadOnly, selected, open, onClose, onDeleted }: {
  pers: PersWithRelations;
  isReadOnly?: boolean;
  selected: PersMagicItemLink | null;
  open: boolean;
  onClose: (linkId: number) => void;
  onDeleted: (linkId: number) => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const { commitOperation } = useOfflineQueue();
  const isDrinkable = selected && isDrinkableMagicItem(selected.magicItem);

  const updateLink = (pmi: PersMagicItemLink, updates: MagicItemLinkUpdates) =>
    startTransition(async () => {
      const res = await updateMagicItem(pmi.persMagicItemId, updates);
      if (!res.success) return void toast.error(res.error);
      announceLinkChange(pers, pmi, updates);
      router.refresh();
    });

  const drink = (pmi: PersMagicItemLink) =>
    startTransition(async () => {
      const res = await drinkPotion(pmi.persMagicItemId);
      if (!res.success) return void toast.error(res.error);
      const text = describePotionDrink(res);
      toast.success(text.title, { description: text.description });
      onClose(pmi.persMagicItemId);
      router.refresh();
    });

  const buildChargesSpending = ({ persMagicItemId }: PersMagicItemLink, charges: number) => {
    const returnCharges = async () => {
      const outcome = await commitOperation(
        { kind: "magic-item-charges", persMagicItemId, step: charges, operationId: createOperationId(), persId: pers.persId, createdAt: new Date().toISOString() },
        (operationId) => stepMagicItemCharges(persMagicItemId, charges, operationId),
      );
      if (outcome.queued) return true;
      router.refresh();
      return outcome.result.success;
    };
    return { giveBack: buildSpentReturn(Promise.resolve(true), returnCharges, "Заряди") };
  };

  const castFromItem = (pmi: PersMagicItemLink, use: ItemSpellUse, charges: number) =>
    startTransition(async () => {
      const hasCharges = findLinkCharges(pmi).chargesMax !== null;
      if (hasCharges) {
        const res = await stepMagicItemCharges(pmi.persMagicItemId, -charges).catch(() => null);
        if (!res?.success) return void toast.error(res?.error ?? "Немає звʼязку з сервером — спробуйте ще раз");
      }
      toast.success(`${pmi.magicItem.name}: ${describeCharges(use, charges)}`);
      onClose(pmi.persMagicItemId);
      const roll = buildItemSpellRoll({ pers, itemName: pmi.magicItem.name, use, charges });
      if (roll) openRoomRoll({ ...roll, ...(hasCharges ? { spending: buildChargesSpending(pmi, charges) } : {}) });
      router.refresh();
    });

  const startItemRoll = async (pmi: PersMagicItemLink, chargeCost: number) => {
    if (chargeCost) {
      const res = await stepMagicItemCharges(pmi.persMagicItemId, -chargeCost).catch(() => null);
      if (!res?.success) {
        toast.error(res?.error ?? "Немає звʼязку з сервером — спробуйте ще раз");
        return null;
      }
      toast.success(`${pmi.magicItem.name}: −${chargeCost} ${pluralizeCharges(chargeCost)}`);
      router.refresh();
    }
    onClose(pmi.persMagicItemId);
    return chargeCost ? { spending: buildChargesSpending(pmi, chargeCost) } : {};
  };
  const itemRollUse: ItemRollUse | null = selected && hasDescriptionRolls(selected, isReadOnly) ? { chargesLeft: findLinkCharges(selected).chargesCurrent, isPending, startRoll: (cost) => startItemRoll(selected, cost) } : null;

  const removeLink = (pmi: PersMagicItemLink) =>
    startTransition(async () => {
      const res = await deleteMagicItem(pmi.persMagicItemId).catch(() => null);
      if (!res?.success) return void toast.error(res?.error ?? "Не вдалося видалити предмет");
      onDeleted(pmi.persMagicItemId);
      onClose(pmi.persMagicItemId);
      toast.success("Предмет видалено");
      router.refresh();
    });

  return (
    <ItemRollUseContext.Provider value={itemRollUse}>
      <MagicItemInfoModal
        item={selected?.magicItem}
        hasRollChips={itemRollUse !== null}
        open={open && Boolean(selected)}
        onOpenChange={(nextOpen) => { if (!nextOpen && selected) onClose(selected.persMagicItemId); }}
        sheetStatus={
          selected &&
          <>
            {isDrinkable && (
              <PotionDrinkPanel item={selected.magicItem} state={findMagicItemState(selected.magicItem)} isAtFullHp={pers.currentHp >= pers.maxHp} isReadOnly={isReadOnly} isPending={isPending} onDrink={() => drink(selected)} />
            )}
            <MagicItemLinkControls
              key={selected.persMagicItemId}
              pmi={selected}
              isReadOnly={isReadOnly}
              isPending={isPending}
              onDelete={() => removeLink(selected)}
              onUpdate={(updates) => updateLink(selected, updates)}
              onChargesChanged={() => router.refresh()}
            />
            <ItemHandoff handoff={findMagicItemHandoff(selected)} persId={pers.persId} onDone={() => onClose(selected.persMagicItemId)} />
            {!isDrinkable && (
              buildSheetStatus(pers, selected, isReadOnly, isPending, (updates) => updateLink(selected, updates), (use, charges) => castFromItem(selected, use, charges))
            )}
          </>
        }
      />
    </ItemRollUseContext.Provider>
  );
}

/// Намисто й палички кидають своєю кнопкою «Кинути», зілля — «Випити»; дублювати їх кубиками в описі — плутати.
function hasDescriptionRolls(pmi: PersMagicItemLink, isReadOnly: boolean | undefined): boolean {
  return !isReadOnly && !findItemSpellUse(pmi.magicItem) && !isDrinkableMagicItem(pmi.magicItem) && findMissingActivationSteps(pmi).length === 0;
}

function buildSheetStatus(
  pers: PersWithRelations,
  pmi: PersMagicItemLink,
  isReadOnly: boolean | undefined,
  isPending: boolean,
  onUpdate: (updates: MagicItemLinkUpdates) => void,
  onUseSpell: (use: ItemSpellUse, charges: number) => void,
) {
  const effects = findMagicItemEffects(pmi.magicItem);
  const state = findMagicItemState(pmi.magicItem);
  const weaponTraits = findMagicWeaponTraits(pmi.magicItem);
  const spellUse = findItemSpellUse(pmi.magicItem);
  const isCounted = hasCountedEffects(effects);
  const hasRollsOnly = !isCounted && !state && !weaponTraits && !spellUse && hasSheetUse(pmi.magicItem);
  if (!hasRollsOnly && !isCounted && !state && !weaponTraits && !spellUse) return null;
  const missingSteps = findMissingActivationSteps(pmi);
  return (
    <>
      <MagicItemSheetStatus
        missingSteps={missingSteps}
        manualOverlaps={listManualBonusOverlaps(pers, effects)}
        hasCountedEffects={isCounted || Boolean(weaponTraits && (pmi.persWeaponId !== null || missingSteps.length > 0))}
        activationLabel={hasRollsOnly ? "Кидати кубики з опису" : state?.activationLabel}
      />
      {weaponTraits && (
        <MagicWeaponLinkPanel
          pers={pers}
          linkedWeaponId={pmi.persWeaponId}
          isReadOnly={isReadOnly}
          isPending={isPending}
          onLink={(persWeaponId) => onUpdate(persWeaponId !== null && !pmi.isEquipped ? { persWeaponId, isEquipped: true } : { persWeaponId })}
        />
      )}
      {state && missingSteps.length === 0 ? <MagicItemStateSwitch magicItemId={pmi.magicItemId} state={state} /> : null}
      {spellUse && missingSteps.length === 0 && !isReadOnly ? <MagicItemSpellUsePanel use={spellUse} chargesLeft={findLinkCharges(pmi).chargesCurrent} isPending={isPending} onUse={(charges) => onUseSpell(spellUse, charges)} /> : null}
    </>
  );
}

function announceLinkChange(pers: PersWithRelations, pmi: PersMagicItemLink, updates: MagicItemLinkUpdates) {
  if (updates.quantity !== undefined) return;
  if (updates.persWeaponId !== undefined) return announceWeaponLink(pers, pmi, updates.persWeaponId);
  const name = pmi.magicItem.name;
  const title = `${describeLinkChange(updates)}: ${name}`;
  const isCounted = hasCountedEffects(findMagicItemEffects(pmi.magicItem));
  const wasActive = isMagicItemActive(pmi);
  const missingNow = findMissingActivationSteps({ ...pmi, ...updates });
  const becameActive = !wasActive && missingNow.length === 0;
  const state = findMagicItemState(pmi.magicItem);

  if (becameActive && state && !isCounted) return void toast.success(title, { description: `Тепер можна «${state.activationLabel}» — у картці предмета або в «Станах».` });
  if (becameActive && pmi.persWeaponId === null && findMagicWeaponTraits(pmi.magicItem)) return void toast.success(title, { description: PICK_WEAPON_HINT });
  if (!isCounted) return void toast.success(title);
  if (becameActive) return void toast.success(`${name} діє`, { description: "Лист уже враховує його бонуси." });
  if (wasActive && missingNow.length > 0) return void toast(`${name} більше не діє`, { description: "Його бонуси прибрано з чисел листа." });
  toast.success(title, { description: missingNow.length > 0 ? `Щоб предмет почав діяти, ${describeMissingSteps(missingNow)}.` : undefined });
}

function describeLinkChange(updates: MagicItemLinkUpdates): string {
  if (updates.isEquipped !== undefined) return updates.isEquipped ? "Екіпіровано" : "Знято";
  return updates.isAttuned ? "Налаштовано" : "Налаштування скасовано";
}

function announceWeaponLink(pers: PersWithRelations, pmi: PersMagicItemLink, persWeaponId: number | null) {
  const name = pmi.magicItem.name;
  const weapon = pers.weapons.find((pw) => pw.persWeaponId === persWeaponId);
  if (!weapon) return void toast(`${name} відвʼязано від зброї`, { description: "Його бонуси прибрано з атаки й шкоди." });
  const missing = findMissingActivationSteps({ ...pmi, isEquipped: true });
  toast.success(`${name} — це «${findPersWeaponName(pers, weapon)}»`, {
    description: missing.length > 0 ? "Налаштуйтеся на предмет — тоді лист додасть його бонуси до атаки й шкоди." : "Бонуси предмета вже в атаці й шкоді цієї зброї та в кидку.",
  });
}
