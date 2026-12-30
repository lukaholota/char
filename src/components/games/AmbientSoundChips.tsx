import { cn } from "@/lib/utils";
import { AMBIENT_SOUNDS, type AmbientSoundKey } from "@/rules/game-atmosphere";

export const CHIP = "flex h-11 min-w-0 items-center justify-center rounded-xl border px-2 text-sm";
export const CHIP_OFF = "border-white/10 text-slate-300 hover:bg-white/10 hover:text-slate-100";
export const CHIP_ON = "border-arcane-300/50 bg-arcane-300/15 text-slate-100";

export const AMBIENT_NAMES: Record<AmbientSoundKey, string> = { rain: "Дощ", fire: "Вогнище", tavern: "Таверна", cave: "Печера", sea: "Море", battle: "Битва" };

type Props = {
  isChosen: (key: AmbientSoundKey) => boolean;
  isFull?: boolean;
  onToggle: (key: AmbientSoundKey) => void;
};

export function AmbientSoundChips({ isChosen, isFull, onToggle }: Props) {
  return (
    <div className="grid grid-cols-2 gap-1.5">
      {AMBIENT_SOUNDS.map((key) => (
        <button key={key} type="button" aria-pressed={isChosen(key)} disabled={!isChosen(key) && isFull} onClick={() => onToggle(key)} className={cn(CHIP, isChosen(key) ? CHIP_ON : CHIP_OFF, "disabled:opacity-40")}>
          <span className="truncate">{AMBIENT_NAMES[key]}</span>
        </button>
      ))}
    </div>
  );
}
