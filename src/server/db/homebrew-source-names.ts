import { prisma } from "@/lib/prisma";
import { collectHomebrewSourceNames } from "@/lib/catalog-source-filter";

export async function listHomebrewSourceNames(): Promise<string[]> {
  const entries = await prisma.homebrewEntry.findMany({
    where: { deletedAt: null, sourceName: { not: null } },
    distinct: ["sourceName"],
    select: { sourceName: true },
  });
  return collectHomebrewSourceNames(entries.map((entry) => entry.sourceName));
}
