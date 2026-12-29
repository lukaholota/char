"use client";

import { ItemHandoff } from "@/lib/components/game/item-handoff";
import { findArmorHandoff, findWeaponHandoff } from "@/lib/logic/sheet-item-handoff";
import { useState, useEffect, useMemo, useTransition, memo } from "react";
import { PersWithRelations, PersWeaponWithWeapon, PersArmorWithArmor } from "@/lib/actions/pers";
import { askServer } from "@/lib/offline/ask-server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatModifier } from "@/lib/logic/utils";
import { armorTypeTranslations, armorTranslations } from "@/lib/refs/translation";
import { Shield, Settings2, AlertTriangle } from "lucide-react";
import AddArmorDialog from "../AddArmorDialog";
import WeaponCustomizeModal from "../WeaponCustomizeModal";
import { findPersHouseRules } from "@/lib/logic/pers-house-rules";
import ArmorCustomizeModal from "../ArmorCustomizeModal";
import { Button } from "@/components/ui/button";
import { updateShieldStatus, updateArmor, updateRaceStaticAcBonus } from "@/lib/actions/equipment-actions";
import { ToggleRow } from "@/lib/components/characterSheet/shared/ToggleRow";
import { toast } from "sonner";
import { HoverHint } from "@/components/ui/HoverHint";
import { MagicItemsCard } from "../MagicItemsCard";
import { useRouter } from "next/navigation";
import { WildshapeCard } from "../WildshapeCard";
import type { WildshapeState } from "../useWildshapeState";
import { Ability, AbilityBonusType } from "@/lib/prisma-enums";
import { calculateFinalModifier } from "@/lib/logic/bonus-calculator";
import WeaponMasteryCard from "../WeaponMasteryCard";
import WeaponsCard from "../WeaponsCard";
import { InventoryCard } from "../InventoryCard";


type CombatSlideProps = {
  pers: PersWithRelations;
  onPersUpdate?: (next: PersWithRelations) => void;
  isReadOnly?: boolean;
  /// Слайд свідомо отримує власний лист, а не синтетичний: обладунок, зброя й предмети у формі
  /// не діють, і показувати їх із характеристиками звіра означало б брехати про спорядження.
  wildshape: WildshapeState;
};

const CombatSlide = memo(function CombatSlide({ pers, onPersUpdate: _onPersUpdate, isReadOnly, wildshape }: CombatSlideProps) {

  const [selectedWeapon, setSelectedWeapon] = useState<PersWeaponWithWeapon | null>(null);
  const [weaponOpen, setWeaponOpen] = useState(false);
  const [selectedArmor, setSelectedArmor] = useState<PersArmorWithArmor | null>(null);
  const [armorOpen, setArmorOpen] = useState(false);

  const [isPending, startTransition] = useTransition();


  const router = useRouter();

  const [wearsShield, setWearsShield] = useState(pers.wearsShield);
  const [raceStaticAcBonus, setRaceStaticAcBonus] = useState<number>((pers as any).raceStaticAcBonus ?? 0);

  const configuredRaceStaticBonus = useMemo(() => {
    const ac = (pers as any).race?.ac;
    if (ac && typeof ac === "object" && typeof (ac as any).consistentBonus === "number") {
      return Math.trunc((ac as any).consistentBonus);
    }
    return 0;
  }, [pers]);

  const showRaceStaticAcBonusToggle = useMemo(() => {
    if (configuredRaceStaticBonus !== 0) return true;
    return typeof raceStaticAcBonus === "number" && Number.isFinite(raceStaticAcBonus) && raceStaticAcBonus !== 0;
  }, [configuredRaceStaticBonus, raceStaticAcBonus]);

  // Sync state if prop changes (e.g. from other updates)
  useEffect(() => {
    setWearsShield(pers.wearsShield);
  }, [pers.wearsShield]);

  const raceStaticAcBonusValue = (pers as any).raceStaticAcBonus;

  useEffect(() => {
    setRaceStaticAcBonus(raceStaticAcBonusValue ?? 0);
  }, [raceStaticAcBonusValue]);

  const handleShieldToggle = async (val: boolean) => {
    setWearsShield(val); // Optimistic update
    const res = await updateShieldStatus(pers.persId, { wearsShield: val });
    if (res.success) {
      toast.success(val ? "Щит екіпіровано" : "Щит знято");
      router.refresh();
    } else {
      setWearsShield(!val); // Revert on failure
      toast.error(res.error);
    }
  };

  const handleRaceStaticAcBonusToggle = async (val: boolean) => {
    const next = val ? configuredRaceStaticBonus : 0;
    setRaceStaticAcBonus(next);
    const res = await updateRaceStaticAcBonus(pers.persId, next);
    if (res.success) {
      toast.success(val ? "Бонус раси до КБ увімкнено" : "Бонус раси до КБ вимкнено");
      router.refresh();
    } else {
      setRaceStaticAcBonus((pers as any).raceStaticAcBonus ?? 0);
      toast.error(res.error);
    }
  };

  const hasShieldProficiency = useMemo(() => {
    const profs = new Set<string>();
    // Base class
    if (pers.class?.armorProficiencies) {
      (pers.class.armorProficiencies as string[]).forEach(p => profs.add(p));
    }
    // Subclass (e.g., Hexblade)
    if ((pers as any).subclass?.armorProficiencies) {
      (((pers as any).subclass.armorProficiencies as string[]) || []).forEach((p: string) => profs.add(p));
    }
    // Race
    if (pers.race?.armorProficiencies) {
      (pers.race.armorProficiencies as string[]).forEach(p => profs.add(p));
    }
    // Multiclasses
    if (pers.multiclasses) {
      pers.multiclasses.forEach((mc: any) => {
        if (mc.class?.armorProficiencies) {
          (mc.class.armorProficiencies as string[]).forEach((p: string) => profs.add(p));
        }
        if (mc.subclass?.armorProficiencies) {
          (mc.subclass.armorProficiencies as string[]).forEach((p: string) => profs.add(p));
        }
      });
    }

    // Feats
    if (pers.feats) {
      pers.feats.forEach((pf: any) => {
        if (pf.feat?.grantedArmorProficiencies) {
          (pf.feat.grantedArmorProficiencies as string[]).forEach((p: string) => profs.add(p));
        }
      });
    }

    // Feature-granted armor proficiencies
    if ((pers as any).features) {
      (pers as any).features.forEach((pf: any) => {
        const armor = pf?.feature?.armorProficiencies as string[] | undefined;
        if (Array.isArray(armor)) armor.forEach((p: string) => profs.add(p));
      });
    }

    if ((pers as any).classOptionalFeatures) {
      (pers as any).classOptionalFeatures.forEach((opt: any) => {
        const armor = opt?.feature?.armorProficiencies as string[] | undefined;
        if (Array.isArray(armor)) armor.forEach((p: string) => profs.add(p));
      });
    }

    return profs.has("SHIELD");
  }, [pers]);


  const getDisplayedArmorBaseAC = (pa: PersArmorWithArmor): number => {
    const armorBase = pa.overrideBaseAC ?? pa.armor?.baseAC ?? 10;
    const misc = pa.miscACBonus ?? 0;

    const persAbilities: Ability[] = Array.isArray((pa as any).abilityBonuses) ? (((pa as any).abilityBonuses as Ability[]) ?? []) : [];
    const armorAbilities: Ability[] = Array.isArray((pa.armor as any)?.abilityBonuses)
      ? ((((pa.armor as any).abilityBonuses as Ability[]) ?? []) as Ability[])
      : [];

    const persType = (pa as any).abilityBonusType as AbilityBonusType | undefined;
    const armorType = (pa.armor as any)?.abilityBonusType as AbilityBonusType | undefined;
    let type = persType ?? armorType ?? AbilityBonusType.FULL;
    if (armorType && persType === AbilityBonusType.FULL && persAbilities.length === 0) {
      type = armorType;
    }

    const abilities: Ability[] =
      type === AbilityBonusType.NONE ? persAbilities : (persAbilities.length > 0 ? persAbilities : armorAbilities);

    const unique = Array.from(new Set(abilities));
    let bonus = 0;
    for (const ability of unique) {
      let mod = calculateFinalModifier(pers, ability);
      if (type === AbilityBonusType.MAX2 && ability === Ability.DEX) {
        mod = Math.min(mod, 2);
      }
      bonus += mod;
    }

    return armorBase + bonus + misc;
  };

  const armorRows = pers.armors
    .filter((pa) => pa.armor?.armorType !== "SHIELD")
    .sort((a, b) => Number(b.equipped) - Number(a.equipped));

  return (
    <div className="space-y-4">
      {/* Дика форма — сама себе ховає, якщо персонаж її не має */}
      <WildshapeCard
        persId={pers.persId}
        persName={pers.name}
        isReadOnly={isReadOnly}
        wildshape={wildshape}
      />

      {wildshape.active && (
        <p className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200/90">
          У звіриній формі спорядження не діє — воно злилося з новою подобою. Числа нижче
          лишаються вашими; атаки й дії звіра дивіться у статблоці.
        </p>
      )}

      <WeaponsCard pers={pers} isReadOnly={isReadOnly} isPending={isPending} onCustomize={(weapon) => { setSelectedWeapon(weapon); setWeaponOpen(true); }} />

      <WeaponMasteryCard pers={pers} isReadOnly={isReadOnly} />

      {/* Armor Section */}
      <Card className="bg-slate-900/50 border-white/10 overflow-hidden">
        <CardHeader className="p-4 flex flex-row items-center justify-between border-b border-white/5 bg-white/5">
          <CardTitle className="text-base font-bold flex items-center gap-2 text-indigo-300 uppercase tracking-wider">
            <Shield className="w-5 h-5" />
            Обладунок та захист
          </CardTitle>
          {!isReadOnly && <AddArmorDialog persId={pers.persId} ruleset={pers.ruleset} />}
        </CardHeader>
        <CardContent className="p-2 space-y-2">
          <div className="space-y-1.5">
            {armorRows.length > 0 ? (
              armorRows.map((pa) => {
                const armorName = pa.overrideName || armorTranslations[pa.armor?.name as keyof typeof armorTranslations] || pa.armor?.name || "Кастомний обладунок";
                return (
                  <div
                    key={pa.persArmorId}
                    className={`flex items-center gap-1.5 px-2.5 py-2 rounded-lg border transition-colors ${
                      !isReadOnly && !pa.equipped ? 'hover:bg-slate-800/80' : ''
                    } ${
                      pa.equipped
                        ? 'bg-indigo-500/15 border-indigo-500/40 ring-1 ring-indigo-500/20 shadow-[0_0_15px_rgba(99,102,241,0.1)]'
                        : 'bg-slate-800/40 border-white/5 opacity-70 hover:opacity-100'
                    }`}
                  >
                    <button
                      type="button"
                      aria-pressed={pa.equipped}
                      disabled={isReadOnly || isPending}
                      className="flex min-h-10 min-w-0 flex-1 items-center justify-between gap-2 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      onClick={() => {
                        if (pa.equipped || isReadOnly) return;
                        startTransition(async () => {
                          const res = await askServer(updateArmor(pa.persArmorId, { equipped: true }));
                          if (!res) return;
                          if (res.success) {
                            toast.success(`Екіпіровано: ${armorName}`);
                            router.refresh();
                          } else toast.error(res.error);
                        });
                      }}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block break-words font-bold text-slate-50">{armorName}</span>
                        <span className="block text-xs text-slate-400">
                          {armorTypeTranslations[pa.armor?.armorType as keyof typeof armorTypeTranslations] || pa.armor?.armorType}
                          {!!pa.miscACBonus && pa.miscACBonus !== 0 && ` • ${formatModifier(pa.miscACBonus)} бонус`}
                        </span>
                      </span>
                      <span className="shrink-0 text-center">
                        <span className="block text-xs uppercase font-bold text-slate-500 leading-none mb-0.5">баз. КБ</span>
                        <span className="block text-xl font-black text-slate-50 leading-none">
                          {getDisplayedArmorBaseAC(pa as PersArmorWithArmor)}
                        </span>
                      </span>
                    </button>
                    {!isReadOnly && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-10 w-10 md:h-8 md:w-8 shrink-0 text-slate-500 hover:text-indigo-400 transition-colors"
                          aria-label={`Налаштувати обладунок: ${armorName}`}
                          disabled={isPending}
                          onClick={() => { setSelectedArmor(pa as PersArmorWithArmor); setArmorOpen(true); }}
                        >
                          <Settings2 className="w-4 h-4" />
                        </Button>
                    )}
                  </div>
                );
              })
            ) : (
              <div className="text-center py-4 text-slate-500 text-sm">Обладунки не додані</div>
            )}
          </div>

            {/* Proficiency Status & Shield Toggle */ }
          <div className="space-y-2">
            <ToggleRow
              icon={Shield}
              label="Використовувати щит"
              hint={wearsShield && !hasShieldProficiency ? (
                <HoverHint text="Немає володіння щитами" tapToShow>
                  <button type="button" aria-label="Немає володіння щитами" className="relative inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-amber-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring before:absolute before:-inset-2">
                    <AlertTriangle aria-hidden className="h-4 w-4" />
                  </button>
                </HoverHint>
              ) : undefined}
              description="Додає +2 до КБ (та бонуси)"
              checked={wearsShield}
              onCheckedChange={handleShieldToggle}
              disabled={isReadOnly}
            />

            {showRaceStaticAcBonusToggle && (
              <ToggleRow
                icon={Shield}
                label="Бонус раси до КБ"
                description={`Додає ${configuredRaceStaticBonus >= 0 ? "+" : ""}${configuredRaceStaticBonus} до КБ`}
                checked={!!raceStaticAcBonus}
                onCheckedChange={handleRaceStaticAcBonusToggle}
                disabled={isReadOnly}
              />
            )}
          </div>
        </CardContent>

      </Card>

      <MagicItemsCard pers={pers} isReadOnly={isReadOnly} />

      <InventoryCard pers={pers} isReadOnly={isReadOnly} />

      {selectedWeapon && (
        <WeaponCustomizeModal 
          persWeapon={selectedWeapon}
          customDamageTypes={findPersHouseRules(pers).damageTypes}
          open={weaponOpen}
          onOpenChange={setWeaponOpen}
          itemActions={<ItemHandoff handoff={findWeaponHandoff(pers, selectedWeapon)} persId={pers.persId} onDone={() => setWeaponOpen(false)} />}
        />
      )}
      {selectedArmor && (
        <ArmorCustomizeModal 
          persArmor={selectedArmor}
          open={armorOpen}
          onOpenChange={setArmorOpen}
          itemActions={<ItemHandoff handoff={findArmorHandoff(pers, selectedArmor)} persId={pers.persId} onDone={() => setArmorOpen(false)} />}
        />
      )}
    </div>
  );
});

export default CombatSlide;

