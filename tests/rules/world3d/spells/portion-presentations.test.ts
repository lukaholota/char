import { describe, expect, it } from "vitest";
import spells2014 from "@/lib/generated/spells.json";
import spells2024 from "../../../../data/2024/normalized/spells.json";
import { buildSpellSlug } from "@/lib/spell-link";
import type { Ruleset } from "@/rules/types";
import { ARRIVAL_CONE_SPELLS } from "@/rules/world3d/spells/arrival-cone-presentations";
import { COMMON_SPELLS } from "@/rules/world3d/spells/common-presentations";
import { findPresentation } from "@/rules/world3d/spells/find-presentation";
import { PORTION_SPELLS } from "@/rules/world3d/spells/portion-presentations";
import { PRESET_SPELLS_A_F } from "@/rules/world3d/spells/preset-presentations-a-f";
import { PRESET_SPELLS_G_W } from "@/rules/world3d/spells/preset-presentations-g-w";
import { REMOTE_SPELLS_A_I } from "@/rules/world3d/spells/remote-presentations-a-i";
import { REMOTE_SPELLS_I_W } from "@/rules/world3d/spells/remote-presentations-i-w";
import { findSpatialProfile } from "@/rules/world3d/spells/spatial-profile";
import { findSpellPresentation } from "@/rules/world3d/spells/spell-presentations";
import { ZONE_SPELLS } from "@/rules/world3d/spells/zone-presentations";

const readKeys = (data: unknown) => new Set((Array.isArray(data) ? data : Object.values(data as object).find(Array.isArray)!).map((spell: { engName: string }) => buildSpellSlug(spell.engName)));
const CATALOGS: Record<Ruleset, Set<string>> = { RULES_2014: readKeys(spells2014), RULES_2024: readKeys(spells2024) };
const EARLIER = [ARRIVAL_CONE_SPELLS, COMMON_SPELLS, ZONE_SPELLS, REMOTE_SPELLS_A_I, REMOTE_SPELLS_I_W, PRESET_SPELLS_A_F, PRESET_SPELLS_G_W];
const MODULES = Object.values(import.meta.glob<Record<string, Record<string, unknown>>>("../../../../src/rules/world3d/spells/portions/*.ts", { eager: true }));

const SHOWN = (Object.keys(CATALOGS) as Ruleset[]).flatMap((ruleset) => Object.keys(PORTION_SPELLS).filter((key) => CATALOGS[ruleset].has(key)).map((key) => ({ ruleset, key })));

describe("порції показів", () => {
  it("кожне заклинання описане лише раз", () => {
    const keys = [...MODULES.flatMap((module) => Object.values(module)), ...EARLIER].flatMap((spells) => Object.keys(spells));
    expect(keys.filter((key, index) => keys.indexOf(key) !== index)).toEqual([]);
  });

  it("усі є в каталозі й мають простір", () => {
    expect(Object.keys(PORTION_SPELLS).filter((key) => !Object.values(CATALOGS).some((catalog) => catalog.has(key)))).toEqual([]);
    expect(SHOWN.filter(({ ruleset, key }) => !findSpatialProfile(ruleset, key))).toEqual([]);
  });

  it("чари на себе лишають власний вигляд, коли ціль не обрана", () => {
    const lost = SHOWN.filter(({ ruleset, key }) => {
      const profile = findSpatialProfile(ruleset, key)!;
      if (profile.reach !== "self" || profile.shape) return false;
      const own = findPresentation({ ruleset, spell: key, damageType: null, isHealing: false, hasVolume: false, hasFlight: false, isOwnCast: true });
      const kept = findSpellPresentation(ruleset, key)!.steps.filter((step) => (!("when" in step) || step.when === undefined) && step.kind !== "beam" && step.kind !== "flight");
      return !kept.length || !kept.every((step) => own.steps.includes(step));
    });
    expect(lost).toEqual([]);
  });
});
