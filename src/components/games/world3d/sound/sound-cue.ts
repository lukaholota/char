import type { Vector3 } from "three";

export type SoundCue = { name: string; at: Vector3 | null; gain?: number; delay?: number; isMagic?: boolean };

export interface SoundPlayer {
  /// Повертає скасування: ще не зігране не зазвучить, а те, що звучить, змовкне.
  play(cue: SoundCue): () => void;
  setListener(at: Vector3, yaw: number): void;
  dispose(): void;
}
