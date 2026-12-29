import type { HeadBase } from "./head-bases";
import SHOT from "./pictures.json";
import { readSpecies, type HeroSpecies } from "./species";

export const PICTURE_SIZE = 192;
export type PictureSet = "hair" | "beard" | "horns" | "cats" | "species-man" | "species-woman" | "outfit" | "face";
export type PictureLook = { species: HeroSpecies; femininity: number; head: HeadBase };
export type Picture = { sheet: string; column: number; row: number; columns: number; rows: number };
type Sheet = { columns: number; rows: number; cells: readonly string[] };

/// Перелік знятого пише scripts/world3d/figures/pictures/shoot.mjs разом з аркушами.
const SHEETS: Readonly<Record<PictureSet, Sheet>> = SHOT;
const MAN_ONLY: ReadonlySet<PictureSet> = new Set(["beard", "horns", "cats"]);

export function nameCell(set: PictureSet, key: string | null, { species, femininity, head }: PictureLook): string {
  const sex = femininity > 0.5 && !MAN_ONLY.has(set) ? "woman" : "man";
  if (set === "face") return `${head}/${key}-${sex}`;
  const isBornHorned = set === "horns" && readSpecies(species).features.includes("tiefling-horns");
  return `${key ?? (set === "cats" || isBornHorned ? "usual" : "none")}-${sex}`;
}

/// null — знімка ще немає, редактор показує напис.
export function findPicture(set: PictureSet, key: string | null, look: PictureLook): Picture | null {
  const { columns, rows, cells } = SHEETS[set];
  const at = cells.indexOf(nameCell(set, key, look));
  return at < 0 ? null : { sheet: `/world3d/figures/pictures/${set}.webp`, column: at % columns, row: Math.floor(at / columns), columns, rows };
}
