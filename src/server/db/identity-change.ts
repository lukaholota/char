import type { Prisma, Skills } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { AbilityScores } from "@/rules/types";
import { acquirePersFeatInTransaction, type FeatAcquisitionInput } from "@/server/db/feat-acquisition";
import { grantSkillProficiencies } from "@/server/db/pers-skill-grants";

export type IdentityChangeSuccess = { success: true; notices: string[] };
export type IdentityChangeResult = IdentityChangeSuccess | { success: false; error: string };

class IdentityChangeProblem extends Error {}

/** Відмова посеред заміни має відкотити все, що вже записано. */
export async function runIdentityChange(change: (tx: Prisma.TransactionClient) => Promise<IdentityChangeSuccess | { error: string }>): Promise<IdentityChangeSuccess | { error: string }> {
  try {
    return await prisma.$transaction(change, { timeout: 20_000 });
  } catch (error) {
    if (error instanceof IdentityChangeProblem) return { error: error.message };
    throw error;
  }
}

export async function changePersSkills(tx: Prisma.TransactionClient, persId: number, input: { removedSkills: string[]; addedSkills: string[] }): Promise<void> {
  if (input.removedSkills.length) {
    await tx.persSkill.deleteMany({ where: { persId, name: { in: input.removedSkills as Skills[] }, proficiencyType: "PROFICIENT" } });
  }
  await grantSkillProficiencies(tx, persId, input.addedSkills as Skills[]);
}

export async function gainOriginFeat(tx: Prisma.TransactionClient, persId: number, feat: FeatAcquisitionInput | null): Promise<void> {
  if (!feat) return;
  const acquired = await acquirePersFeatInTransaction(tx, persId, feat);
  if ("error" in acquired) throw new IdentityChangeProblem(`Рису не додано: ${acquired.error}`);
}

export function toAbilityScores(pers: { str: number; dex: number; con: number; int: number; wis: number; cha: number }): AbilityScores {
  return { STR: pers.str, DEX: pers.dex, CON: pers.con, INT: pers.int, WIS: pers.wis, CHA: pers.cha };
}
