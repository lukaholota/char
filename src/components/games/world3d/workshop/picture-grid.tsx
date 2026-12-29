import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { HeroRecipe } from "@/rules/world3d/appearance";
import { findHeadBase } from "@/rules/world3d/heroes/head-bases";
import { findPicture, type Picture, type PictureSet } from "@/rules/world3d/heroes/pictures";
import { ACTIVE } from "../editor/panels/fields";
import { OptionGrid } from "./look-fields";

type Props<Value> = { set: PictureSet; look: HeroRecipe; label: string; value: Value; options: readonly { value: Value; label: string }[]; onChange: (value: Value) => void };

/// Вибір очима: поки аркуш зразків не знято, лишаються звичайні кнопки з назвами.
export function PictureGrid<Value extends string | null>({ set, look, label, value, options, onChange }: Props<Value>) {
  const pictured = options.map((option) => ({ ...option, picture: findPicture(set, option.value, { species: look.body.species, femininity: look.body.femininity, head: findHeadBase(look) }) }));
  if (!pictured.some(({ picture }) => picture)) return <OptionGrid label={label} value={value} options={options} onChange={onChange} />;
  return <PictureCards label={label} value={value} options={pictured} onChange={onChange} />;
}

export function PictureCards<Value extends string | null>({ label, value, options, onChange }: Pick<Props<Value>, "label" | "value" | "onChange"> & { options: readonly { value: Value; label: string; picture: Picture | null }[] }) {
  return (
    <div role="radiogroup" aria-label={label} className={CARD_GRID}>
      {options.map((option) => <PictureCard key={option.value ?? "none"} label={option.label} isPicked={option.value === value} onPick={() => onChange(option.value)} style={option.picture ? cropSheet(option.picture) : undefined} />)}
    </div>
  );
}

const CARD_GRID = "grid grid-cols-4 gap-1.5 md:grid-cols-3";
type CardProps = { label: string; note?: string | null; isPicked: boolean; isDisabled?: boolean; onPick: () => void; style?: CSSProperties; children?: ReactNode };
export function PictureCard({ label, note, isPicked, isDisabled, onPick, style, children }: CardProps) {
  return (
    <button type="button" role="radio" aria-checked={isPicked} disabled={isDisabled} onClick={onPick} className={cn("flex min-w-0 flex-col items-stretch gap-1 rounded-xl p-1 text-center text-xs text-slate-200 ring-1 ring-inset ring-white/10 enabled:hover:bg-white/10 disabled:text-slate-400", isPicked && ACTIVE)}>
      <span aria-hidden className={cn("block aspect-square w-full overflow-hidden rounded-lg bg-slate-900", isDisabled && "opacity-50 grayscale")} style={style}>{children}</span>
      <span className="hyphens-auto [overflow-wrap:anywhere]">{label}</span>
      {note ? <span className="text-[0.6875rem] leading-tight text-slate-400">{note}</span> : null}
    </button>
  );
}

export const cropSheet = ({ sheet, column, row, columns, rows }: Picture) => ({
  backgroundImage: `url(${sheet})`, backgroundSize: `${columns * 100}% ${rows * 100}%`,
  backgroundPosition: `${(column / Math.max(1, columns - 1)) * 100}% ${(row / Math.max(1, rows - 1)) * 100}%`,
});
