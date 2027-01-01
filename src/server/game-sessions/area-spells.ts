import type { Ruleset } from "@/lib/prisma-enums";
import { shortenSpellName } from "@/lib/logic/spell-name";
import { toEntitySlug } from "@/lib/slug-utils";
import { getAllSpells } from "@/lib/spellsData";
import type { AreaShape } from "@/rules/game-areas";
import { findSpellArea } from "@/rules/spell-area";
import { listZoneSpells } from "@/rules/world3d/spells/zone-rules";
import { findFlatZoneForm, type ZoneKey } from "@/rules/zone-show";

export type AreaSpell = { engName: string; name: string; shape: AreaShape; sizeFeet: number; isFlatOnly?: true };

const areaSpellsByRuleset = new Map<Ruleset, AreaSpell[]>();

function buildAreaSpells(ruleset: Ruleset): AreaSpell[] {
  const areaSpells: AreaSpell[] = [];
  for (const spell of getAllSpells(ruleset)) {
    const area = findSpellArea(spell), zone = area ? null : findFlatZoneForm(ruleset, toEntitySlug(spell.engName));
    const named = { engName: spell.engName, name: shortenSpellName(spell.name) };
    if (area) areaSpells.push({ ...named, ...area });
    /// Стіна чи обплутування — лише пласкій мапі: 3D-стіл бере власну форму.
    else if (zone) areaSpells.push({ ...named, ...zone, isFlatOnly: true });
  }
  return areaSpells.sort((a, b) => a.name.localeCompare(b.name, "uk"));
}

export function listAreaSpells(ruleset: Ruleset): AreaSpell[] {
  const cached = areaSpellsByRuleset.get(ruleset);
  if (cached) return cached;
  const areaSpells = buildAreaSpells(ruleset);
  areaSpellsByRuleset.set(ruleset, areaSpells);
  return areaSpells;
}

let zoneKeys: Map<string, ZoneKey> | null = null;

/// Поставлена область памʼятає лише свій підпис: за назвою закляття видно, що це його зона.
export function findZoneKey(label: string): ZoneKey | null {
  zoneKeys ??= buildZoneKeys();
  return zoneKeys.get(label) ?? null;
}

function buildZoneKeys(): Map<string, ZoneKey> {
  const keys = new Map<string, ZoneKey>();
  for (const ruleset of ["RULES_2024", "RULES_2014"] as const) {
    const zoneSpells = new Set(listZoneSpells(ruleset));
    for (const spell of getAllSpells(ruleset)) {
      const slug = toEntitySlug(spell.engName);
      if (zoneSpells.has(slug) && findFlatZoneForm(ruleset, slug)) keys.set(shortenSpellName(spell.name), { ruleset, spell: slug });
    }
  }
  return keys;
}
