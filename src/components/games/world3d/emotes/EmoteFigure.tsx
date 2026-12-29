import type { EmoteId } from "@/rules/world3d/emotes";

/// limbs — тулуб, руки й ноги; fists — кулаки; marks — тонкі риски руху.
type Figure = { head: readonly [x: number, y: number]; limbs: string; fists?: readonly (readonly [x: number, y: number])[]; marks?: string };

const FIGURES: Record<EmoteId, Figure> = {
  like: { head: [19, 9], limbs: "M19 17V31M19 31L14 45M19 31L24 45M19 18L12 24L13 32M19 18L29 21L37 16M38 15V7.5", fists: [[38, 16]] },
  dance: { head: [27, 8], limbs: "M25 16L22 29M22 29L29 35L25 44M22 29L15 36L18 44M25 17L33 12L35 4M25 17L16 20L10 14", marks: "M40 22L44 19M41 28H46M6 26L2 23M7 32H2" },
  rage: { head: [24, 11], limbs: "M24 19V31M24 31L20 38V45M24 31L33 32L32 40M24 20L14 20L12 10M24 20L34 20L36 10", fists: [[12, 9], [36, 9]], marks: "M20 3L18 0M24 2V-1M28 3L30 0M5 6L2 4M43 6L46 4" },
  despair: { head: [23, 11], limbs: "M24 19L25 32M25 32L28 43H14M24 20L14 17L8 9M24 20L35 18L41 10", marks: "M3 43H9M33 43H45" },
  threat: { head: [31, 11], limbs: "M28 19L22 31M22 31L32 35L31 45M22 31L15 37L6 44M28 19L17 16L12 6M28 19L36 25L31 30", fists: [[12, 5], [31, 30]], marks: "M3 3V10M20 1L23 4" },
  bow: { head: [38, 20], limbs: "M20 25L33 18M20 25L16 34L12 44M20 25L24 34L25 44M31 19L29 31M31 19L20 14L13 9", marks: "M42 27C41 31 39 33 36 34" },
};

export function EmoteFigure({ id }: { id: EmoteId }) {
  const { head: [x, y], limbs, fists = [], marks } = FIGURES[id];
  return (
    <svg viewBox="-1 -2 50 50" aria-hidden className="h-12 w-12 fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round]" strokeWidth={3.4}>
      <circle cx={x} cy={y} r={4.6} className="fill-current" stroke="none" />
      <path d={limbs} />
      {fists.map(([cx, cy]) => <circle key={cx} cx={cx} cy={cy} r={3.2} className="fill-current" stroke="none" />)}
      {marks ? <path d={marks} strokeWidth={1.6} className="opacity-70" /> : null}
    </svg>
  );
}
