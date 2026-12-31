"use client";

import { useEffect, useRef } from "react";
import { CreaturePortrait } from "@/components/bestiary/CreaturePortrait";
import { isDescriptionRepeatingLore } from "@/lib/logic/lore-duplication";
import type { CreatureData } from "@/lib/bestiaryData";
import { findSourceLabel } from "@/lib/refs/source-label";
import { FormattedDescription } from "@/components/ui/FormattedDescription";
import { cn } from "@/lib/utils";
import { formatCreatureXp } from "@/lib/logic/creature-xp";
import { Shield, Heart, Zap, Swords } from "lucide-react";
import { findAccentVariant } from "@/styles/edition-accent";
import { EditionAccentChip } from "@/components/ui/EditionAccent";
import { CreatureBonusChips, CreatureInitiativeChip } from "@/components/bestiary/creature-roll-chips";
import { CreatureSpellsSection } from "@/components/bestiary/CreatureSpellsSection";
import { buildCreatureD20RollContext, buildD20Action } from "@/lib/components/dice/roll-contexts";
import { useDiceUIStore } from "@/lib/stores/diceUIStore";
import { attributesUkrFull } from "@/lib/refs/translation";
import { findSaveBonus, readAbilityModifier, readSignedNumber } from "@/rules/creature-rolls";
import { D20Icon } from "@/lib/components/icons/D20Icon";
import type { StatblockCaster } from "@/lib/components/game/creature-cast";

export function CreatureStatblockCard({
  creature,
  is2024 = false,
  loreGroupDescription = null,
  rollName = creature.name,
  startsAtActions = false,
  caster,
}: {
  creature: CreatureData;
  is2024?: boolean;
  loreGroupDescription?: string | null;
  /// «Гоблін 3» на мапі: журнал має показати, котрий із однакових ворогів кидав.
  rollName?: string;
  /// В бою майстер відкриває істоту, щоб атакувати: картка одразу гортається до «Дій».
  startsAtActions?: boolean;
  /// Лише в кімнаті, коли цією істотою керує той, хто дивиться.
  caster?: StatblockCaster;
}) {
  const sourceLabel = findSourceLabel(creature.source);
  const actionTone = findAccentVariant(is2024, { prism: "text-prism-400", arcane: "text-arcane-400" });
  const xp = formatCreatureXp(creature.xp);
  const xpInLair = formatCreatureXp(creature.xpInLair);

  const abilities = [
    { label: "СИЛ", eng: "STR", val: creature.strength || "10 (+0)" },
    { label: "СПР", eng: "DEX", val: creature.dexterity || "10 (+0)" },
    { label: "СТА", eng: "CON", val: creature.constitution || "10 (+0)" },
    { label: "ІНТ", eng: "INT", val: creature.intelligence || "10 (+0)" },
    { label: "МУД", eng: "WIS", val: creature.wisdom || "10 (+0)" },
    { label: "ХАР", eng: "CHA", val: creature.charisma || "10 (+0)" },
  ] as const;
  const initiativeBonus = creature.initiative ? readSignedNumber(creature.initiative) : null;
  const rollAbility = (ability: (typeof abilities)[number], modifier: number) => {
    const save = findSaveBonus(creature.savingThrows, ability.label) ?? modifier;
    const actions = [buildD20Action("check", "Перевірка", modifier), buildD20Action("save", "Ряткидок", save)];
    useDiceUIStore.getState().openRoll(buildCreatureD20RollContext(rollName, attributesUkrFull[ability.eng], actions));
  };

  return (
    <div
      className={cn(
        "glass-card border border-white/10 bg-slate-950/70 p-4 sm:p-6 backdrop-blur-xl break-words max-w-full overflow-hidden rounded-2xl",
        findAccentVariant(is2024, { prism: "shadow-[0_0_30px_rgba(192,74,224,0.08)] ring-1 ring-prism-500/20", arcane: "shadow-[0_0_30px_rgba(45,212,191,0.08)] ring-1 ring-white/10" })
      )}
    >
      {/* Top Header */}
      <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h1
              className={cn(
                "font-rpg-display text-xl sm:text-2xl font-bold uppercase tracking-wider text-transparent bg-clip-text",
                findAccentVariant(is2024, { prism: "bg-gradient-to-r from-prism-300 via-prism-200 to-prism-500", arcane: "bg-gradient-to-r from-arcane-300 via-arcane-100 to-violet-300" })
              )}
            >
              {creature.name}
            </h1>
            {is2024 && (
              <EditionAccentChip edition="2024">2024</EditionAccentChip>
            )}
          </div>
          <div className="text-xs text-slate-400 italic mt-0.5">
            {[creature.size, creature.type, creature.alignment].filter(Boolean).join(", ")}
          </div>
          {creature.nameEng ? <div className="text-[11px] font-mono text-slate-500 mt-0.5">[{creature.nameEng}]</div> : null}
        </div>

        {/* Source Badge */}
        <div
          className={cn(
            "shrink-0 rounded-lg px-2.5 py-1 text-xs font-medium border",
            findAccentVariant(is2024, { prism: "border-prism-500/30 bg-prism-500/10 text-prism-300", arcane: "border-arcane-500/30 bg-arcane-500/10 text-arcane-300" })
          )}
        >
          {sourceLabel}
        </div>
      </div>

      <CreaturePortrait creature={creature} />

      {/* Basic Combat Stats (AC, HP, Initiative, Speed) */}
      <div
        className={cn(
          "mt-3 grid grid-cols-2 gap-1.5",
          creature.initiative ? "md:grid-cols-4" : "md:grid-cols-3"
        )}
      >
        <div className="min-w-0 rounded-lg border border-white/5 bg-slate-900/40 px-2 py-1.5 glass-panel">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs text-slate-400"><Shield aria-hidden className={cn("size-3.5 shrink-0", findAccentVariant(is2024, { prism: "text-prism-400", arcane: "text-arcane-400" }))} /> Клас обладунку</div>
            <div className="text-xs sm:text-sm font-semibold text-slate-200 break-words">{creature.ac || "10"}</div>
          </div>
        </div>

        <div className="min-w-0 rounded-lg border border-white/5 bg-slate-900/40 px-2 py-1.5 glass-panel">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs text-slate-400"><Heart aria-hidden className="size-3.5 shrink-0 text-rose-400" /> Хіт-поінти</div>
            <div className="text-xs sm:text-sm font-semibold text-slate-200 break-words">{creature.hp || "10"}</div>
          </div>
        </div>

        {creature.initiative && (
          <div className="min-w-0 rounded-lg border border-white/5 bg-slate-900/40 px-2 py-1.5 glass-panel">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs text-slate-400"><Swords aria-hidden className="size-3.5 shrink-0 text-violet-400" /> Ініціатива</div>
              <div className="text-xs sm:text-sm font-semibold text-slate-200 break-words">
                {initiativeBonus === null ? creature.initiative : <CreatureInitiativeChip creatureName={rollName} bonus={initiativeBonus}>{creature.initiative}</CreatureInitiativeChip>}
              </div>
            </div>
          </div>
        )}

        <div className="min-w-0 rounded-lg border border-white/5 bg-slate-900/40 px-2 py-1.5 glass-panel">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs text-slate-400"><Zap aria-hidden className="size-3.5 shrink-0 text-amber-400" /> Швидкість</div>
            <div className="text-xs sm:text-sm font-semibold text-slate-200 break-words">{creature.speed || "30 фт."}</div>
          </div>
        </div>
      </div>

      {/* Ability Scores Table */}
      <div className="mt-3 rounded-xl border border-white/10 bg-slate-900/50 p-2 sm:p-3 glass-panel">
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 sm:gap-2 text-center">
          {abilities.map((ab) => {
            const modifier = readAbilityModifier(ab.val);
            const cellContent = (
              <>
                <span className="text-[10px] sm:text-xs font-bold text-slate-400">{ab.label}</span>
                <span className="text-[9px] font-mono text-slate-500 hidden sm:block">[{ab.eng}]</span>
                <span
                  className={cn(
                    "mt-0.5 inline-flex items-center gap-1 text-xs sm:text-sm font-semibold",
                    findAccentVariant(is2024, { prism: "text-prism-200", arcane: "text-arcane-200" })
                  )}
                >
                  {modifier === null ? null : <D20Icon className="h-3 w-3 shrink-0 text-amber-300/80" aria-hidden />}
                  {ab.val}
                </span>
              </>
            );
            const cellClass = "flex flex-col items-center justify-center p-1 sm:p-1.5 rounded-lg bg-white/[0.02] border border-white/5";
            return modifier === null ? (
              <div key={ab.eng} className={cellClass}>{cellContent}</div>
            ) : (
              <button
                key={ab.eng}
                type="button"
                aria-label={`Кинути: ${attributesUkrFull[ab.eng]} ${ab.val}`}
                onClick={() => rollAbility(ab, modifier)}
                className={cn(cellClass, "transition hover:border-amber-400/40 hover:bg-amber-500/10 active:scale-95")}
              >
                {cellContent}
              </button>
            );
          })}
        </div>
      </div>

      {/* Detailed Meta: Saves, Skills, Senses, Languages, CR */}
      <div className="mt-3.5 border-y border-white/10 py-3 text-xs sm:text-sm text-slate-300">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5">
          {creature.savingThrows && (
            <div>
              <span className="font-semibold text-slate-400">Рятівні кидки:</span> <CreatureBonusChips creatureName={rollName} text={creature.savingThrows} kind="save" />
            </div>
          )}
          {creature.skills && (
            <div>
              <span className="font-semibold text-slate-400">Навички:</span> <CreatureBonusChips creatureName={rollName} text={creature.skills} kind="skill" />
            </div>
          )}
          {creature.gear && (
            <div>
              <span className="font-semibold text-slate-400">Спорядження:</span> {creature.gear}
            </div>
          )}
          {creature.damageVulnerability && (
            <div>
              <span className="font-semibold text-slate-400">Вразливість до ушкоджень:</span>{" "}
              {creature.damageVulnerability}
            </div>
          )}
          {creature.damageResistance && (
            <div>
              <span className="font-semibold text-slate-400">Опір до ушкоджень:</span> {creature.damageResistance}
            </div>
          )}
          {creature.damageImmunity && (
            <div>
              <span className="font-semibold text-slate-400">Імунітет до ушкоджень:</span> {creature.damageImmunity}
            </div>
          )}
          {creature.conditionImmunity && (
            <div>
              <span className="font-semibold text-slate-400">Імунітет до станів:</span> {creature.conditionImmunity}
            </div>
          )}
          {creature.senses && (
            <div>
              <span className="font-semibold text-slate-400">Чуття:</span> {creature.senses}
            </div>
          )}
          {creature.languages && (
            <div>
              <span className="font-semibold text-slate-400">Мови:</span> {creature.languages}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 mt-2.5 border-t border-white/5 font-medium">
          <div>
            <span className="text-slate-400">Показник небезпеки (ПН):</span>{" "}
            <span className={findAccentVariant(is2024, { prism: "text-prism-300 font-bold", arcane: "text-arcane-300 font-bold" })}>
              {creature.challenge || "-"}
            </span>
            {xp && (
              <span className="text-slate-500 ml-1.5">
                ({xp}
                {xpInLair ? `, ${xpInLair} у лігві` : ""})
              </span>
            )}
          </div>
          {creature.proficiencyBonus && (
            <div className="text-slate-400 text-xs sm:text-sm">
              <span>Бонус майстерності:</span> <span className="text-slate-200 font-semibold">{creature.proficiencyBonus}</span>
            </div>
          )}
        </div>
      </div>

      <ProseSection title="Особливості" content={creature.specialAbilities} rollsForCreature={rollName} />
      <ProseSection rollsForCreature={rollName} title="Дії" content={creature.actions} titleClassName={actionTone} isScrolledTo={startsAtActions} />
      <ProseSection rollsForCreature={rollName} title="Бонусні дії" content={creature.bonusActions} titleClassName={actionTone} />
      <ProseSection rollsForCreature={rollName} title="Реакції" content={creature.reactions} />
      <ProseSection
        title="Легендарні дії"
        content={creature.legendaryActions}
        rollsForCreature={rollName}
        titleClassName="text-purple-300"
      />
      {creature.spellcasting ? <CreatureSpellsSection spellcasting={creature.spellcasting} creatureName={rollName} titleClassName={actionTone} caster={caster} /> : null}
      <ProseSection title="Лігво" content={creature.lairInfo} titleClassName="text-purple-300" />
      <ProseSection
        title="Дії Лігва"
        content={creature.lairActions}
        rollsForCreature={rollName}
        titleClassName="text-purple-300"
      />
      <ProseSection
        title="Регіональні ефекти"
        content={creature.regionEffects}
        titleClassName="text-purple-300"
      />
      <ProseSection
        title="Міфічні дії"
        content={joinMythicSection(creature)}
        rollsForCreature={rollName}
        titleClassName="text-purple-300"
      />

      {creature.description && !isDescriptionRepeatingLore(creature.description, loreGroupDescription) && (
        <div className="mt-4 pt-3 border-t border-white/10 text-xs text-slate-400 italic break-words">
          <FormattedDescription content={creature.description} />
        </div>
      )}
    </div>
  );
}

/// Умова вмикання міфічних дій і самі дії — одна секція, як їх друкує книга: спершу абзац
/// «якщо риса спрацювала…», далі перелік. Тримати їх двома заголовками означало б вигадати
/// другий заголовок, якого в джерелі немає.
function joinMythicSection(creature: CreatureData): string {
  return [creature.mythicInfo, creature.mythicActions].filter(Boolean).join("");
}

/// Проза статблока — «Особливості», «Дії», лігво — малюється однією секцією, бо всі вони
/// відрізняються лише заголовком. FormattedDescription тут обовʼязковий: він же розгортає
/// маркери Р20 `термін{{English}}` у підказку, а сирий HTML цього не вміє.
function ProseSection({
  title,
  content,
  titleClassName = "text-slate-400",
  rollsForCreature,
  isScrolledTo = false,
}: {
  title: string;
  content?: string | null;
  titleClassName?: string;
  rollsForCreature?: string;
  isScrolledTo?: boolean;
}) {
  const sectionRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const section = sectionRef.current;
    if (!isScrolledTo || !section) return;
    for (let parent = section.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
      const isDialog = parent.hasAttribute("data-rpg-dialog-content");
      if ((isDialog || parent.hasAttribute("data-map-statblock-scroll")) && /^(auto|scroll)$/.test(getComputedStyle(parent).overflowY) && parent.scrollHeight > parent.clientHeight) {
        parent.scrollTop += section.getBoundingClientRect().top - parent.getBoundingClientRect().top - 8;
        break;
      }
      if (isDialog) break;
    }
  }, [isScrolledTo, content]);
  if (!content) return null;

  return (
    <div ref={sectionRef} className="mt-4 scroll-mt-2 space-y-1.5">
      <div className={cn("text-xs font-semibold uppercase tracking-wider", titleClassName)}>{title}</div>
      <div className="glass-panel rounded-xl border border-white/5 bg-white/[0.02] p-3 text-xs sm:text-sm text-slate-300 leading-relaxed space-y-2 break-words">
        <FormattedDescription content={content} rollsForCreature={rollsForCreature} />
      </div>
    </div>
  );
}
