import { readLineageCode, type LineageOption } from "./lineages";
import type { SheetLook } from "./recipe-from-sheet";

/// Рівно ті поля аркуша, з яких складається типовий вигляд; один вибір полів для майстерні й для поля бою.
export const SHEET_LOOK_SELECT = {
  race: { select: { name: true } }, subrace: { select: { name: true } }, raceVariants: { select: { name: true } },
  raceChoiceOptions: { select: { choiceGroupName: true, optionName: true, optionNameEng: true } }, class: { select: { name: true } }, wearsShield: true,
  armors: { where: { equipped: true }, orderBy: { persArmorId: "asc" }, select: { armor: { select: { name: true } } } },
  weapons: { orderBy: { persWeaponId: "asc" }, select: { weapon: { select: { name: true } } } },
} as const;

type Named = { name: string };
export type SheetRow = { race: Named; subrace: Named | null; raceVariants: readonly Named[]; raceChoiceOptions: readonly LineageOption[]; class: Named; wearsShield: boolean; armors: readonly { armor: Named }[]; weapons: readonly { weapon: Named }[] };

export function readSheetLook(persId: number, { race, subrace, raceVariants, raceChoiceOptions, class: heroClass, wearsShield, armors, weapons }: SheetRow): SheetLook {
  const worn = armors.map(({ armor }) => armor.name);
  return {
    seed: persId, race: race.name, lineage: subrace?.name ?? raceVariants[0]?.name ?? raceChoiceOptions.map(readLineageCode).find((code) => code !== null) ?? null, className: heroClass.name, armor: worn.find((name) => name !== "SHIELD") ?? null,
    weapons: weapons.map(({ weapon }) => weapon.name), hasShield: wearsShield || worn.includes("SHIELD"),
  };
}
