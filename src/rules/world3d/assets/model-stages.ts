/// Кроки обробки на сервері в тому порядку, в якому вони йдуть, і як назвати їх людині.
export const MODEL_STAGES = {
  wait: "Чекаємо на чергу обробки", check: "Перевіряємо файл", textures: "Стискаємо текстури",
  near: "Готуємо вигляд зблизька", middle: "Готуємо вигляд здалеку", far: "Готуємо найпростіший вигляд", save: "Зберігаємо модель",
} as const;
export type ModelStage = keyof typeof MODEL_STAGES;
export const LEVEL_STAGES = ["near", "middle", "far"] as const satisfies readonly ModelStage[];

/// share — від 0 до 1; перша половина — передавання файлу.
export type ModelProgress = { share: number; label: string };
const SENDING_SHARE = 0.5;

export const measureSending = (sentBytes: number, totalBytes: number): ModelProgress => ({ share: totalBytes > 0 ? (SENDING_SHARE * sentBytes) / totalBytes : 0, label: "Передаємо файл" });
export function measureStage(stage: ModelStage): ModelProgress {
  const stages = Object.keys(MODEL_STAGES);
  return { share: SENDING_SHARE + ((1 - SENDING_SHARE) * stages.indexOf(stage)) / stages.length, label: MODEL_STAGES[stage] };
}
