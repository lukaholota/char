"use server";

import type { AreaShape } from "@/rules/game-areas";
import type { Ruleset } from "@/lib/prisma-enums";
import { findMemberSpellbook } from "@/server/db/game-area-spells";
import { isId, runAsUser } from "@/server/game-sessions/game-action";
import { listAreaSpells } from "@/server/game-sessions/area-spells";
import { listNamedSummonSpells, type NamedSummonSpell } from "@/server/game-sessions/summon-spells";

export type AreaSpellOption = { name: string; engName: string; shape: AreaShape; sizeFeet: number; isKnown: boolean };
export type AreaSpellList = { ruleset: Ruleset; spells: AreaSpellOption[] };

export async function listAreaSpellsAction(sessionId: number, persId?: number) {
  return runAsUser<AreaSpellList>(async (userId) => {
    if (!isId(sessionId) || (persId !== undefined && !isId(persId))) return { ok: false, error: "not_found" };
    const spellbook = await findMemberSpellbook(sessionId, userId, persId);
    if (!spellbook) return { ok: false, error: "not_found" };
    const spells = listAreaSpells(spellbook.ruleset).map((spell) => ({ ...spell, isKnown: spellbook.knownEngNames.has(spell.engName) }));
    return { ok: true, value: { ruleset: spellbook.ruleset, spells: [...spells.filter((spell) => spell.isKnown), ...spells.filter((spell) => !spell.isKnown)] } };
  });
}

export type SummonSpellOption = NamedSummonSpell & { isKnown: boolean };

export async function listSummonSpellsAction(sessionId: number, persId?: number) {
  return runAsUser<SummonSpellOption[]>(async (userId) => {
    if (!isId(sessionId) || (persId !== undefined && !isId(persId))) return { ok: false, error: "not_found" };
    const spellbook = await findMemberSpellbook(sessionId, userId, persId);
    if (!spellbook) return { ok: false, error: "not_found" };
    const spells = listNamedSummonSpells(spellbook.ruleset).map((spell) => ({ ...spell, isKnown: spellbook.knownEngNames.has(spell.engName) }));
    return { ok: true, value: [...spells.filter((spell) => spell.isKnown), ...spells.filter((spell) => !spell.isKnown)] };
  });
}
