import type { PointerTool } from "../session/world-extension";
import type { ScreenSpot } from "../session/world-picker";
import { copySelected, duplicateSelected, pasteCopied, removeSelected, turnSelected } from "./editor-actions";
import type { WorldEditor } from "./world-editor";

const BACKGROUND: ReadonlySet<string> = new Set(["terrain", "hollow", "slab", "water"]);

/// Камера й системні клавіші (F5, F12) живуть далі; решту клавіш гри редактор глушить.
const CAMERA_CODES = ["KeyW", "KeyA", "KeyS", "KeyD", "KeyQ", "KeyE"];
const isGameKey = (code: string) => /^(Key|Digit|Arrow|Space|Enter|Escape|Bracket|Page|Home|Delete|Backspace)/.test(code) && !CAMERA_CODES.includes(code);

/// Доки редактор відкритий, жодна подія не доходить до гри: рух фігур пішов би в опублікований світ.
export class EditorPointer implements PointerTool {
  private readonly off = new AbortController();
  private grip = { isShift: false, isAlt: false };

  constructor(private readonly editor: WorldEditor) {
    const { signal } = this.off;
    const read = ({ shiftKey, altKey }: KeyboardEvent | PointerEvent) => { this.grip = { isShift: shiftKey, isAlt: altKey }; };
    for (const type of ["keydown", "keyup", "pointerdown", "pointermove"] as const) window.addEventListener(type, read, { signal, capture: true });
  }

  tap = (spot: ScreenSpot) => {
    if (this.isClickUnused(spot)) this.editor.chooseTool("select");
    this.editor.tool.tap?.(spot, this.editor.state.tool === "select" ? this.grip : this.readGrip());
    return true;
  };

  /// Права кнопка й довгий дотик завершують те, що малюється точками.
  menu = () => {
    this.editor.tool.finish?.();
    return true;
  };

  hover = (spot: ScreenSpot | null) => {
    this.editor.tool.hover?.(spot, this.readGrip());
    this.editor.wake();
    return true;
  };

  dragStart = (spot: ScreenSpot) => this.editor.tool.dragStart?.(spot, this.readGrip()) ?? false;
  dragMove = (spot: ScreenSpot) => {
    this.editor.tool.dragMove?.(spot, this.readGrip());
    this.editor.wake();
  };
  dragEnd = (spot: ScreenSpot | null) => {
    if (spot) this.editor.tool.dragEnd?.(spot, this.readGrip());
    else this.editor.tool.cancel?.();
    this.editor.wake();
  };

  press = (code: string, event: KeyboardEvent): boolean => {
    const { editor } = this;
    if (event.ctrlKey || event.metaKey) return this.pressWithControl(code, event);
    if (editor.tool.press?.(event)) return this.consume(event);
    if (code === "Escape") return this.consume(event, () => this.stepBack());
    if (code === "Enter" && editor.tool.finish) return this.consume(event, () => editor.tool.finish?.());
    if (editor.state.isRehearsing) return isGameKey(code);
    if (code === "Delete" || code === "Backspace") return this.consume(event, () => void removeSelected(editor));
    if (code === "KeyR") return this.consume(event, () => turnSelected(editor, event.shiftKey ? -1 : 1));
    if (code === "KeyF") return this.consume(event, () => editor.focusOn(editor.listSelected()));
    if (code === "KeyH" || code === "KeyV") return this.consume(event, () => editor.chooseTool("select"));
    if (code === "KeyI") return this.consume(event, () => editor.startSampling());
    return isGameKey(code);
  };

  /// Земля, підлога й вода — тло: по них інструмент малює, а не вибирає.
  private isClickUnused(spot: ScreenSpot) {
    const { tool, eye, shownNodes } = this.editor;
    if (!tool.yieldsClick) return false;
    const pick = eye.pick(spot, shownNodes);
    const node = pick && this.editor.findNode(pick.id);
    return !!node && !BACKGROUND.has(node.kind) && tool.yieldsClick(spot, this.readGrip(), node);
  }

  /// У «Виборі» Alt із дотиком бере всю групу, тож перемикач «без прилипання» діє там лише на протягування.
  private readGrip = () => ({ ...this.grip, isAlt: this.grip.isAlt || this.editor.state.isFree });

  dispose() {
    this.off.abort();
  }

  private pressWithControl(code: string, event: KeyboardEvent): boolean {
    const { editor } = this;
    if (code === "KeyZ") return this.consume(event, event.shiftKey ? editor.redo : editor.undo);
    if (code === "KeyY") return this.consume(event, editor.redo);
    if (code === "KeyC") return this.consume(event, () => copySelected(editor));
    if (code === "KeyV") return this.consume(event, () => pasteCopied(editor));
    if (code === "KeyD") return this.consume(event, () => duplicateSelected(editor));
    return false;
  }

  private stepBack() {
    const { editor } = this;
    if (editor.tool.cancel?.()) return;
    if (editor.state.selection.length) editor.select([]);
    else if (editor.state.tool !== "select" && !editor.state.isRehearsing) editor.chooseTool("select");
    else if (editor.state.isolation && !editor.state.isRehearsing) editor.changeShown({ isolation: null });
  }

  private consume(event: KeyboardEvent, act?: () => void): true {
    event.preventDefault();
    act?.();
    return true;
  }
}
