import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export const SOUND_BUSES = ["ambience", "steps", "combat", "magic"] as const;
export type SoundBus = (typeof SOUND_BUSES)[number];
export type SoundLevels = Record<SoundBus | "overall", number>;
type SoundLevelsState = { isOn: boolean; levels: SoundLevels; switchSound: (isOn: boolean) => void; setLevel: (name: keyof SoundLevels, percent: number) => void };

type Saved = Partial<Pick<SoundLevelsState, "isOn" | "levels">> | undefined;
/// Рівень, якого ще не було, коли гравець налаштовував звук, бере своє звичайне значення.
const keepNewLevels = (saved: unknown, now: SoundLevelsState): SoundLevelsState => ({ ...now, ...(saved as Saved), levels: { ...now.levels, ...(saved as Saved)?.levels } });

/// Гучність звуків світу на цьому пристрої, 0–100. Музику й фон майстра тримає gameSessionStore.sceneVolume.
export const useSoundLevels = create<SoundLevelsState>()(
  persist(
    (set) => ({
      isOn: true,
      levels: { overall: 80, ambience: 60, steps: 60, combat: 80, magic: 80 },
      switchSound: (isOn) => set({ isOn }),
      setLevel: (name, percent) => set(({ levels }) => ({ levels: { ...levels, [name]: percent } })),
    }),
    { name: "holota-world-sound", storage: createJSONStorage(() => localStorage), partialize: ({ isOn, levels }) => ({ isOn, levels }), merge: keepNewLevels },
  ),
);

/// Вухо чує гучність не лінійно: половина повзунка має звучати як половина.
export const findGain = (percent: number) => (percent / 100) ** 2;
