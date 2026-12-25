import type { WorldSnapshot } from "@/rules/world3d/protocol";
import type { WorldDocument } from "@/rules/world3d/nodes";
import type { GameSessionView } from "@/server/db/game-sessions";
import type { WorldRef } from "../../world-client";
import type { ActorCrew } from "../actors/actor-crew";
import type { EffectPlayer } from "../effects/effect-cue";
import type { SoundPlayer } from "../sound/sound-cue";
import type { Quality, WorldStage } from "../world-stage";
import type { WorldHudStore } from "./world-hud-store";
import type { WorldNavigator } from "./world-navigator";
import type { ScreenSpot, WorldPicker } from "./world-picker";
import type { WorldSync } from "./world-sync";

export type WorldBase = {
  stage: WorldStage; crew: ActorCrew; navigator: WorldNavigator; picker: WorldPicker; sync: WorldSync; hud: WorldHudStore;
  host: HTMLElement; overlay: HTMLElement; world: WorldRef; quality: Quality; isCalm: boolean;
  readView(): GameSessionView; readSize(): { width: number; height: number }; findOwnKey(): string | null; wake(): void;
};

export type WorldContext = WorldBase & { effects: EffectPlayer; sound: SoundPlayer };

/// Постановка бою, ефекти, звук і туман живуть поруч із сесією: вона їх оновлює й прибирає, але не знає, що вони роблять.
export interface WorldExtension {
  /// true — потрібен ще один кадр.
  update?(seconds: number): boolean;
  showPeople?(view: GameSessionView): void;
  showWorld?(snapshot: WorldSnapshot, document: WorldDocument): void;
  dispose(): void;
}

/// Інструмент редактора перехоплює вказівник раніше за гру; false віддає подію далі.
export interface PointerTool {
  tap(spot: ScreenSpot): boolean;
  menu(spot: ScreenSpot): boolean;
  hover(spot: ScreenSpot | null): boolean;
  press(code: string, event: KeyboardEvent): boolean;
  dragStart(spot: ScreenSpot): boolean;
  dragMove(spot: ScreenSpot): void;
  /// null — жест перервано.
  dragEnd(spot: ScreenSpot | null): void;
}
