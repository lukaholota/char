import type { Ruleset } from "@prisma/client";
import type { CreatureData } from "@/lib/bestiaryData";
import { prisma } from "@/lib/prisma";

/// Власний статблок кімнати: знімок листа персонажа (persId) або істота, яку майстер виправив у грі.
export type StoredCreature = CreatureData & { linkedByUserId?: number };

const CUSTOM_KEY = /^custom-([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/u;

export function findCustomCreatureId(key: string): string | null {
  return key.match(CUSTOM_KEY)?.[1] ?? null;
}

/// Ключ — єдиний доступ до статблока: він випадковий, і кімната віддає його лише майстрові та тому, хто керує істотою.
export async function loadStoredCreatures(keys: readonly string[]): Promise<Map<string, StoredCreature>> {
  const ids = [...new Set(keys.flatMap((key) => findCustomCreatureId(key) ?? []))];
  if (!ids.length) return new Map();
  const rows = await prisma.gameCreatureStatblock.findMany({ where: { id: { in: ids } }, select: { id: true, statBlock: true } });
  return new Map(rows.map((row) => [`custom-${row.id}`, row.statBlock as unknown as StoredCreature]));
}

export async function storeCreature(creature: StoredCreature): Promise<string> {
  const { id } = await prisma.gameCreatureStatblock.create({ data: { statBlock: toStatBlockJson(creature) }, select: { id: true } });
  return `custom-${id}`;
}

export function toStatBlockJson(creature: StoredCreature) {
  return JSON.parse(JSON.stringify(creature));
}

export function toShownCreature({ linkedByUserId: _linkedByUserId, ...creature }: StoredCreature, ruleset: Ruleset): CreatureData | null {
  return creature.ruleset === ruleset ? creature : null;
}
