"use client";

import { cn } from "@/lib/utils";
import { isOwnSoundKey, type OwnSoundKey } from "@/rules/game-atmosphere";
import type { ZoneSound } from "@/rules/world3d/nodes";
import { CHIP, CHIP_OFF, CHIP_ON } from "../../../AmbientSoundChips";
import { OwnSoundsSection, useOwnSounds } from "../../../OwnSounds";

type Props = { chosen?: ZoneSound["key"]; onChoose: (key: OwnSoundKey) => void; onToggle: (key: OwnSoundKey) => void };

export default function ZoneOwnSounds({ chosen, onChoose, onToggle }: Props) {
  const library = useOwnSounds();
  const isDeleted = isOwnSoundKey(chosen) && library.sounds?.every(({ key }) => key !== chosen);
  return (
    <>
      <OwnSoundsSection
        library={library}
        emptyHint="Завантажте MP3, M4A або WAV — і він зазвучить у цій зоні."
        onUploaded={onChoose}
        renderSound={({ key, name }) => (
          <button type="button" aria-pressed={chosen === key} onClick={() => onToggle(key)} title={name} className={cn(CHIP, chosen === key ? CHIP_ON : CHIP_OFF, "flex-1")}>
            <span className="truncate">{name}</span>
          </button>
        )}
      />
      {isDeleted ? <p className="text-sm text-amber-200">Вибраного запису немає у ваших звуках. Оберіть інший.</p> : null}
    </>
  );
}
