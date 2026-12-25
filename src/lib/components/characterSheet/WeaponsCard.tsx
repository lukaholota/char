"use client";

import { describeRollState } from "@/lib/logic/state-labels";
import { useMemo, useOptimistic, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { updateWeapon } from "@/lib/actions/equipment-actions";
import { canHoldTwoHanded } from "@/rules/weapon-grip";
import { Settings2, Sword } from "lucide-react";
import { D20Icon } from "@/lib/components/icons/D20Icon";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import type { PersWeaponWithWeapon, PersWithRelations } from "@/lib/actions/pers";
import {
  calculateWeaponAttackBonus,
  calculateFinalModifier,
  calculateWeaponDamageBonus,
  calculateWeaponDamageDice,
  findWeaponDamageType,
  findWeaponRange,
} from "@/lib/logic/bonus-calculator";
import { formatModifier } from "@/lib/logic/utils";
import { formatDiceUkr } from "@/lib/logic/equipment-stats";
import { damageTypeTranslations } from "@/lib/refs/translation";
import { WeaponMasteryInfoButton } from "./WeaponMasteryInfoButton";
import { findAttacksPerAction } from "@/rules/attacks-per-action";
import { openRoomRoll } from "@/lib/components/game/open-room-roll";
import { buildWeaponRollContext } from "@/lib/components/dice/roll-contexts";
import { ExtraDiceMark } from "@/lib/components/dice/ExtraDiceMark";
import AddWeaponDialog from "./AddWeaponDialog";
import { CrimsonRiteDialog } from "./CrimsonRiteDialog";
import { findWeaponCrimsonRite } from "@/lib/logic/crimson-rite-sheet";
import { findPersWeaponName } from "@/lib/logic/weapon-name";
import { listWeaponExtraBonusParts, listWeaponExtraDice, listWeaponMagicItems } from "@/lib/logic/magic-weapon-links";
import type { AbilityKey } from "@/rules/types";
import { describeHitDamage } from "@/lib/logic/magic-item-effect-text";
import { parseExtraDamage } from "@/rules/weapon-profile";
import { findWeaponRollRange } from "@/rules/roll-range";
import { findPersWeaponAmmoKind } from "@/rules/ammunition";
import { usePersAmmo } from "./usePersAmmo";
import { AmmoAutoSpendToggle, WeaponAmmoCounter } from "./WeaponAmmoCounter";

type WeaponGrip = { isTwoHanded: boolean; isOffHand: boolean };
const NO_GRIPS: ReadonlyMap<number, WeaponGrip> = new Map();

type Props = {
  pers: PersWithRelations;
  isReadOnly?: boolean;
  /// Кнопка налаштування зброї глухне, поки слайд чекає на іншу серверну дію, — так було до виносу.
  isPending?: boolean;
  onCustomize: (persWeapon: PersWeaponWithWeapon) => void;
};

/**
 * Список зброї з атаками. Винесено з `CombatSlide` разом із бонусами й групуванням однакових
 * рядків: слайд і без цього перевалює за межу декомпозиції, а сама секція самодостатня.
 */
export function WeaponsCard({ pers, isReadOnly, isPending, onCustomize }: Props) {

  // Додаткова атака з кількох класів не складається — правило рахує максимум по виданих фічах.
  const attacksPerAction = findAttacksPerAction(
    pers.ruleset,
    (pers.features ?? []).map((entry) => entry.feature.engName),
  );

  const getAttackBonus = (pw: PersWeaponWithWeapon) => calculateWeaponAttackBonus(pers, pw);

  const getDamageBonus = (pw: PersWeaponWithWeapon) => calculateWeaponDamageBonus(pers, pw);

  const attackState = describeRollState(pers, { kind: "attack" }, "ATTACK");

  const findWeaponName = (pw: PersWeaponWithWeapon) => findPersWeaponName(pers, pw);

  const router = useRouter();
  const [, startGripTransition] = useTransition();
  const [grips, setOptimisticGrip] = useOptimistic(NO_GRIPS, (current, [id, grip]: [number, WeaponGrip]) => new Map(current).set(id, grip));
  const withGrip = (pw: PersWeaponWithWeapon): PersWeaponWithWeapon => ({ ...pw, ...grips.get(pw.persWeaponId) });
  const changeGrip = (pw: PersWeaponWithWeapon, grip: WeaponGrip) => {
    startGripTransition(async () => {
      setOptimisticGrip([pw.persWeaponId, grip]);
      const result = await updateWeapon(pw.persWeaponId, grip);
      if (!result.success) toast.error(result.error ?? "Не вдалося змінити хват");
      router.refresh();
    });
  };
  const toggleGrip = (pw: PersWeaponWithWeapon) => changeGrip(pw, pw.isTwoHanded ? { isTwoHanded: false, isOffHand: pw.isOffHand } : { isTwoHanded: true, isOffHand: false });
  const releaseOffHand = (pw: PersWeaponWithWeapon) => changeGrip(pw, { isTwoHanded: pw.isTwoHanded, isOffHand: false });

  const ammo = usePersAmmo(pers);
  const hasAmmoWeapons = pers.weapons.some((pw) => findPersWeaponAmmoKind(pw) !== null);

  const triggerWeaponRollMode = (pw: PersWeaponWithWeapon) => {
    const weaponName = findWeaponName(pw);
    const rite = findWeaponCrimsonRite(pers, pw);
    const riteDie = rite ? [{ sides: Number(rite.dice.split("d")[1]), sign: 1 as const, label: rite.rite.name, damageType: rite.damageType }] : [];
    const findModifier = (ability: AbilityKey) => calculateFinalModifier(pers, ability);
    const damageBonusParts = listWeaponExtraBonusParts(pers, pw, findModifier);
    const ammoKind = findPersWeaponAmmoKind(pw);

    openRoomRoll({
      ...buildWeaponRollContext({
        weaponName,
        attackBonus: getAttackBonus(pw),
        damageBonus: getDamageBonus(pw) + damageBonusParts.reduce((total, part) => total + part.value, 0),
        damageType: findWeaponDamageType(pers, pw),
        damageBonusParts,
        damageDice: String(calculateWeaponDamageDice(pers, pw) || "1d4"),
        attackState,
        damageExtraDice: [...describeRollState(pers, { kind: "attack" }, "WEAPON_DAMAGE").extraDice, ...riteDie, ...listWeaponExtraDice(pers, pw)],
        range: findWeaponRollRange(pw.weapon, findWeaponRange(pers, pw)),
      }),
      ...(ammoKind ? { onAttackRolled: () => ammo.spendOnAttack(ammoKind) } : {}),
    });
  };

  const masteryByWeaponId = useMemo(
    () => new Map((pers.pers_weapon_mastery ?? []).map((entry) => [entry.weapon_id, entry.weapon.mastery])),
    [pers.pers_weapon_mastery],
  );

  const weaponRows = useMemo(() => {
    const linkedWeaponIds = new Set((pers.magicItems ?? []).map((link) => link.persWeaponId));
    const isPlain = (pw: PersWeaponWithWeapon) => {
      const hasOverrideName = !!pw.overrideName && pw.overrideName.trim() !== "";
      const hasCustomDice = !!pw.customDamageDice;
      const hasCustomAbility = !!pw.customDamageAbility;
      const hasCustomBonus = typeof pw.customDamageBonus === "number" ? pw.customDamageBonus !== 0 : !!pw.customDamageBonus;
      const hasAttackBonus = typeof pw.attackBonus === "number" ? pw.attackBonus !== 0 : false;
      const hasOverrides = pw.overrideDamageType !== null || pw.overrideNormalRange !== null || pw.overrideLongRange !== null || !!pw.overrideAttackAbility || parseExtraDamage(pw.extraDamage).length > 0 || pw.isTwoHanded || pw.isOffHand || !!pw.twoHandedDamage || pw.ammoKind !== null;
      return !hasOverrideName && !hasCustomDice && !hasCustomAbility && !hasCustomBonus && !hasAttackBonus && !hasOverrides && !pw.isMagical && !pw.crimsonRiteFeatureId && !linkedWeaponIds.has(pw.persWeaponId);
    };

    const byWeaponId = new Map<number, PersWeaponWithWeapon[]>();
    for (const pw of pers.weapons) {
      if (!pw.weaponId || !isPlain(pw)) continue;
      const list = byWeaponId.get(pw.weaponId) ?? [];
      list.push(pw);
      byWeaponId.set(pw.weaponId, list);
    }

    const used = new Set<number>();
    const out: Array<
      | { kind: "single"; pw: PersWeaponWithWeapon }
      | { kind: "group"; pw: PersWeaponWithWeapon; count: number }
    > = [];

    for (const pw of pers.weapons) {
      if (used.has(pw.persWeaponId)) continue;

      const group = pw.weaponId ? byWeaponId.get(pw.weaponId) : null;
      if (group && group.length > 3) {
        for (const g of group) used.add(g.persWeaponId);
        out.push({ kind: "group", pw: group[0], count: group.length });
        continue;
      }

      used.add(pw.persWeaponId);
      out.push({ kind: "single", pw });
    }

    return out;
  }, [pers.weapons, pers.magicItems]);

  return (
    <Card className="bg-slate-900/50 border-white/10 overflow-hidden">
      <CardHeader className="p-4 flex flex-row items-center justify-between border-b border-white/5 bg-white/5">
        <CardTitle className="text-base font-bold flex items-center gap-2 text-indigo-300 uppercase tracking-wider">
          <Sword className="w-5 h-5" />
          Зброя та атаки
          {attacksPerAction !== null && attacksPerAction > 1 && (
            <span className="text-[10px] font-bold normal-case tracking-normal px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-200 border border-indigo-500/30">
              {attacksPerAction} атаки за дію
            </span>
          )}
        </CardTitle>
        {!isReadOnly && <AddWeaponDialog persId={pers.persId} ruleset={pers.ruleset} />}
      </CardHeader>
      <CardContent className="p-2 space-y-1.5">
        {pers.weapons.length > 0 ? (
          weaponRows.map((row) => {
            const pw = withGrip(row.pw);
            const qty = row.kind === "group" ? row.count : 1;
            const attackBonus = (
              <span className="text-center">
                <span className="block text-xl font-black leading-none text-slate-50">
                  {formatModifier(getAttackBonus(pw))}
                  <ExtraDiceMark dice={attackState.extraDice} className="ml-1 text-xs" />
                </span>
                <span className="mt-0.5 block text-xs text-slate-500">влучання</span>
              </span>
            );
            return (
            <div 
              key={row.kind === "group" ? `group-${pw.weaponId}` : pw.persWeaponId}
              className="flex items-center justify-between px-2.5 py-2 rounded-lg border border-white/5 bg-slate-800/40 hover:bg-slate-800/60 transition group"
            >
              <div className="flex-1 min-w-0">
                <div className="font-bold text-slate-50 flex items-center gap-2">
                  <span className="min-w-0 break-words line-clamp-2">{findWeaponName(pw)}</span>
                  {qty > 1 && (
                    <span className="text-[10px] bg-white/5 text-slate-200 px-1.5 py-0.5 rounded border border-white/10 flex-shrink-0">
                      x{qty}
                    </span>
                  )}
                  {(pw.isMagical || listWeaponMagicItems(pers, pw).some((item) => item.isMagic)) && <span className="text-xs bg-amber-500/20 text-amber-300 px-1.5 py-0.5 rounded border border-amber-500/30 flex-shrink-0">Магічна</span>}
                  {pw.weaponId && masteryByWeaponId.has(pw.weaponId) && (
                    <WeaponMasteryInfoButton
                      mastery={masteryByWeaponId.get(pw.weaponId)}
                      className="text-[10px] bg-amber-500/15 text-amber-200 px-1.5 py-0.5 rounded border border-amber-400/30 flex-shrink-0"
                    />
                  )}
                </div>
                <div className="text-xs text-slate-400 flex flex-wrap items-center gap-x-2 mt-0.5">
                  <span className="text-amber-400 font-bold text-sm">
                    {formatDiceUkr(calculateWeaponDamageDice(pers, pw))}{formatModifier(getDamageBonus(pw))}
                  </span>
                  <WeaponGripToggle pw={pw} name={findWeaponName(pw)} isReadOnly={isReadOnly} onToggle={() => toggleGrip(pw)} />
                  <OffHandMark pw={pw} name={findWeaponName(pw)} isReadOnly={isReadOnly} onRelease={() => releaseOffHand(pw)} />
                  <span className="whitespace-nowrap"><span className="mr-2 text-slate-600">•</span>{formatWeaponDamageType(pers, pw)}</span>
                  {findWeaponRange(pers, pw) && (
                    <span className="whitespace-nowrap"><span className="mr-2 text-slate-600">•</span>{formatWeaponRange(pers, pw)}</span>
                  )}
                </div>
                <WeaponExtraDamageLine pw={pw} />
                <WeaponRiteLine pers={pers} pw={pw} />
                <WeaponItemLines pers={pers} pw={pw} />
                <WeaponAmmoCounter kind={findPersWeaponAmmoKind(pw)} ammo={ammo} isReadOnly={isReadOnly} />
              </div>

              <div className="flex shrink-0 items-center gap-1.5 sm:gap-2 ml-2">
                {isReadOnly ? (
                  attackBonus
                ) : (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      triggerWeaponRollMode(pw);
                    }}
                    aria-label={`Кинути атаку: ${findWeaponName(pw)} ${formatModifier(getAttackBonus(pw))}`}
                    className="flex min-h-11 items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-2.5 text-slate-400 transition-colors hover:bg-white/10 hover:text-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-arcane-300"
                  >
                    <D20Icon className="h-4 w-4" aria-hidden />
                    {attackBonus}
                  </button>
                )}
                {!isReadOnly && <CrimsonRiteDialog pers={pers} pw={pw} weaponName={findWeaponName(pw)} />}
                {!isReadOnly && (
                  <Button 
                    variant="ghost" 
                    size="icon" 
                    className="h-10 w-10 md:h-8 md:w-8 text-slate-500 hover:text-indigo-400 transition-colors"
                    aria-label={`Налаштувати зброю: ${findWeaponName(pw)}`}
                    disabled={isPending}
                    onClick={(e) => {
                        e.stopPropagation();
                        onCustomize(pw);
                    }}
                  >
                    <Settings2 className="w-4 h-4" />
                  </Button>
                )}
              </div>
            </div>
          );
          })
        ) : (
          <div className="text-center py-6 text-slate-500 text-sm">Зброя не додана</div>
        )}
        {hasAmmoWeapons && !isReadOnly && <AmmoAutoSpendToggle ammo={ammo} />}
      </CardContent>
    </Card>
  );
}

export default WeaponsCard;

function WeaponGripToggle({ pw, name, isReadOnly, onToggle }: { pw: PersWeaponWithWeapon; name: string; isReadOnly?: boolean; onToggle: () => void }) {
  if (!canHoldTwoHanded(pw)) return null;
  const isTwoHanded = pw.isTwoHanded;
  const chip = <span className={cn("rounded border px-1.5 py-0.5", isTwoHanded ? "border-amber-400/40 bg-amber-500/20 text-amber-100" : "border-white/10 bg-white/5 text-slate-300")}>{isTwoHanded ? "2 руки" : "1 рука"}</span>;
  if (isReadOnly) return isTwoHanded ? chip : null;
  return (
    <button
      type="button"
      aria-pressed={isTwoHanded}
      aria-label={`Бити двома руками: ${name}`}
      title="Перемкнути хват: шкода однією чи двома руками"
      onClick={(event) => {
        event.stopPropagation();
        onToggle();
      }}
      className="-my-3 inline-flex min-h-11 items-center rounded-md text-xs font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-arcane-300"
    >
      {chip}
    </button>
  );
}

function OffHandMark({ pw, name, isReadOnly, onRelease }: { pw: PersWeaponWithWeapon; name: string; isReadOnly?: boolean; onRelease: () => void }) {
  if (!pw.isOffHand) return null;
  const chip = <span className="rounded border border-sky-400/40 bg-sky-500/15 px-1.5 py-0.5 text-sky-100">друга рука</span>;
  if (isReadOnly) return chip;
  return (
    <button
      type="button"
      aria-pressed
      aria-label={`Друга рука: ${name}. Натисніть, щоб зробити основною`}
      title="Друга рука: без додатного модифікатора до шкоди. Натисніть, щоб зробити основною"
      onClick={(event) => {
        event.stopPropagation();
        onRelease();
      }}
      className="-my-3 inline-flex min-h-11 items-center rounded-md text-xs font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-arcane-300"
    >
      {chip}
    </button>
  );
}

function WeaponExtraDamageLine({ pw }: { pw: PersWeaponWithWeapon }) {
  const extras = parseExtraDamage(pw.extraDamage);
  if (extras.length === 0) return null;
  return <div className="text-xs text-amber-300/90 mt-0.5">{extras.map((extra) => describeHitDamage({ ...extra, condition: null })).join(" · ")}</div>;
}

/// Активний Багряний обряд: зброя магічна й бʼє ще кубиком гемокрафту обраного типу.
function WeaponRiteLine({ pers, pw }: { pers: PersWithRelations; pw: PersWeaponWithWeapon }) {
  const rite = findWeaponCrimsonRite(pers, pw);
  if (!rite) return null;
  const damageType = (damageTypeTranslations[rite.damageType] ?? rite.damageType).toLowerCase();
  return (
    <div className="text-xs text-rose-300 mt-0.5 truncate">
      +{formatDiceUkr(rite.dice)} {damageType} · {rite.rite.name}
    </div>
  );
}

/// Привʼязаний предмет: його +N уже в числах рядка, тут — назва й кубики при влучанні; назву рядка не повторюємо.
function WeaponItemLines({ pers, pw }: { pers: PersWithRelations; pw: PersWeaponWithWeapon }) {
  const rowName = findPersWeaponName(pers, pw);
  return listWeaponMagicItems(pers, pw).flatMap((item, index) => {
    const parts = [...(item.name === rowName ? [] : [item.name]), ...(item.bonus > 0 && !item.name.includes(`+${item.bonus}`) ? [`+${item.bonus}`] : []), ...item.hits.map(describeHitDamage)];
    if (!parts.length && item.isActive) return [];
    return [
      <div key={`${item.name}-${index}`} className={`text-xs mt-0.5 ${item.isActive ? "text-violet-300" : "text-slate-500"}`}>
        {parts.join(" · ")}
        {item.isActive ? "" : `${parts.length ? " — " : ""}поки не діє`}
      </div>,
    ];
  });
}

function formatWeaponDamageType(pers: PersWithRelations, pw: PersWeaponWithWeapon): string {
  const damageType = findWeaponDamageType(pers, pw);
  return damageType ? damageTypeTranslations[damageType] ?? damageType : "";
}

function formatWeaponRange(pers: PersWithRelations, pw: PersWeaponWithWeapon): string {
  const range = findWeaponRange(pers, pw);
  if (!range) return "";
  return range.long ? `${range.normal}/${range.long} фт` : `${range.normal} фт`;
}
