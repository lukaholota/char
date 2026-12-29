import { prisma } from "@/lib/prisma";
import type { HeroRecipe } from "@/rules/world3d/appearance";
import { suggestHeroRecipe, type SheetLook } from "@/rules/world3d/heroes/recipe-from-sheet";
import { readSheetLook, SHEET_LOOK_SELECT } from "@/rules/world3d/heroes/sheet-look";
import { remember } from "@/server/db/game-world-documents";
import type { SheetStamps } from "@/server/db/game-world-hero-sheets";

const KEPT_LOOKS = 500;
const looks = new Map<string, HeroRecipe | null>();

export async function findSheetLook(persId: number): Promise<SheetLook> {
  return readSheetLook(persId, await prisma.pers.findUniqueOrThrow({ where: { persId }, select: SHEET_LOOK_SELECT }));
}

/// Типовий вигляд героїв, які ще не зберегли свого. Раси без анатомії в мапі немає: такий герой лишається фігуркою.
/// Світ перечитують на кожен рух, тож незмінений лист удруге не читаємо.
export async function findSuggestedLooks(persIds: readonly number[], readStamps: Promise<SheetStamps>): Promise<Map<number, HeroRecipe>> {
  if (!persIds.length) return new Map();
  try {
    const stamps = await readStamps;
    const changed = persIds.filter((persId) => !looks.has(stamps.get(persId) ?? ""));
    const recipes = new Map([...persIds.flatMap((persId) => recallLook(persId, stamps)), ...(changed.length ? await readLooks(changed, stamps) : [])]);
    return new Map([...recipes].flatMap(([persId, recipe]) => (recipe ? [[persId, recipe] as const] : [])));
  } catch (error) {
    /// Без вигляду герой постає фігуркою, а світ мусить відкритися.
    console.error("Error reading suggested looks:", error);
    return new Map();
  }
}

function recallLook(persId: number, stamps: SheetStamps): Array<readonly [number, HeroRecipe | null]> {
  const stamp = stamps.get(persId) ?? "";
  return looks.has(stamp) ? [[persId, remember(looks, stamp, () => looks.get(stamp)!, KEPT_LOOKS)]] : [];
}

async function readLooks(persIds: readonly number[], stamps: SheetStamps): Promise<Array<readonly [number, HeroRecipe | null]>> {
  const sheets = await prisma.pers.findMany({ where: { persId: { in: [...persIds] } }, select: { persId: true, ...SHEET_LOOK_SELECT } });
  return sheets.map(({ persId, ...sheet }) => {
    const recipe = suggestHeroRecipe(readSheetLook(persId, sheet));
    const stamp = stamps.get(persId);
    if (stamp) remember(looks, stamp, () => recipe, KEPT_LOOKS);
    return [persId, recipe] as const;
  });
}
