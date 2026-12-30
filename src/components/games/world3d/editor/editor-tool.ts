import type { WorldNode } from "@/rules/world3d/nodes";
import type { ScreenSpot } from "../session/world-picker";
import type { EditorInk } from "./editor-ink";

/// Shift тримає кут чи додає до вибору, Alt тимчасово вимикає прилипання.
export type Grip = { isShift: boolean; isAlt: boolean };

/// Інструмент знає лише свій жест; спільне — вибір, історію, збереження — тримає WorldEditor.
export interface EditorTool {
  readonly hint: string;
  /// Жест уже почато: поруч із ним нічого не показуємо.
  readonly isDrawing?: boolean;
  tap?(spot: ScreenSpot, grip: Grip): void;
  /// true — звичайний клік по цій речі інструментові ні до чого, тож він її вибирає.
  yieldsClick?(spot: ScreenSpot, grip: Grip, node: WorldNode): boolean;
  hover?(spot: ScreenSpot | null, grip: Grip): void;
  /// false — віддати жест камері.
  dragStart?(spot: ScreenSpot, grip: Grip): boolean;
  dragMove?(spot: ScreenSpot, grip: Grip): void;
  dragEnd?(spot: ScreenSpot, grip: Grip): void;
  /// true — клавішу використано.
  press?(event: KeyboardEvent): boolean;
  draw?(ink: EditorInk): void;
  /// true — було що скасовувати: тоді Escape не закриває сам інструмент.
  cancel?(): boolean;
  finish?(): void;
  refresh?(): void;
}
