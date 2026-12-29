import { useEffect, useMemo, useRef, type MouseEvent } from "react";
import { cn } from "@/lib/utils";
import { isWall } from "@/rules/world3d/edit/building";
import { findNodeBox, listBoxCorners } from "@/rules/world3d/edit/node-box";
import type { WallNode } from "@/rules/world3d/nodes";
import type { Vec3Mm } from "@/rules/world3d/units";
import type { EditorState } from "../editor-store";
import { placeBar } from "../framing";
import { coverWall } from "../tools/building-tool";
import { cutOpening, findTouched } from "../tools/wall-openings";
import type { WorldEditor } from "../world-editor";
import { MAIN_TOOLS } from "./tool-list";
import { useEditor, useEditorState } from "./use-editor";

const ACTIONS = MAIN_TOOLS.filter(({ id }) => id === "opening" || id === "roof");

/// Двері, вікно й дах біля самої стіни: вибраної або щойно зведеної.
export function WallBar({ className }: { className: string }) {
  const editor = useEditor();
  const bar = useRef<HTMLDivElement>(null);
  const isIdle = useEditorState((state) => !state.isSampling && !state.isLinking && !state.isLooking);
  const isSelecting = useEditorState((state) => state.tool === "select");
  const isBuilding = useEditorState((state) => state.tool === "room" || state.tool === "wall");
  const isOpeningChosen = useEditorState((state) => state.openingId !== null);
  const selection = useEditorState((state) => state.selection);
  const placed = useEditorState((state) => state.placed);
  const nodes = useEditorState((state) => state.document.nodes);
  const wall = useMemo(() => {
    if (!isIdle || isOpeningChosen) return null;
    if (isSelecting) return selection.length === 1 ? listOpenWalls(nodes, selection)[0] ?? null : null;
    return isBuilding ? findNearestWall(editor, listOpenWalls(nodes, placed)) : null;
  }, [editor, isIdle, isOpeningChosen, isSelecting, isBuilding, selection, placed, nodes]);

  /// Камера рухається повз React, тож місце смужки звіряємо щокадру, поки її видно.
  useEffect(() => {
    if (!wall) return;
    let frame = 0;
    const follow = () => {
      frame = requestAnimationFrame(follow);
      const plate = bar.current;
      if (!plate) return;
      plate.style.visibility = editor.tool.isDrawing ? "hidden" : "visible";
      const { x, y } = findBarSpot(editor, wall, plate);
      plate.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [editor, wall]);

  if (!wall) return null;
  const act = (preset: "door" | "window" | undefined, { detail }: MouseEvent) => {
    if (!preset) return coverWall(editor, wall);
    /// Після кімнати стіну ще вказують курсором; з клавіатури навести нема чим, тож отвір стає одразу.
    if (isBuilding && detail > 0) {
      editor.setOptions("opening", { preset });
      return editor.chooseTool("opening");
    }
    if (cutOpening(editor, wall, preset, findTouched(editor, wall))) editor.store.setState({ touched: null });
  };
  return (
    <div ref={bar} role="toolbar" aria-label="Що додати до стіни" className={cn(className, "absolute left-0 top-0 z-10 flex gap-0.5 p-0.5")}>
      {ACTIONS.map(({ label, icon: Icon, preset }) => (
        <button key={label} type="button" onClick={(event) => act(preset, event)} className="flex h-[3.25rem] w-16 flex-col items-center justify-center gap-0.5 rounded-xl text-xs text-slate-100 hover:bg-white/10">
          <Icon className="h-6 w-6" aria-hidden />
          {label}
        </button>
      ))}
    </div>
  );
}

function listOpenWalls(nodes: EditorState["document"]["nodes"], ids: readonly string[]): WallNode[] {
  const wanted = new Set(ids);
  return nodes.filter(isWall).filter(({ id, top, isLocked }) => wanted.has(id) && top !== "rail" && !isLocked);
}

/// Найближча до майстра — та, що найнижче на екрані.
function findNearestWall(editor: WorldEditor, walls: readonly WallNode[]): WallNode | null {
  const measureDrop = ({ at }: WallNode) => editor.eye.toScreen(at)?.y ?? -Infinity;
  return walls.reduce<WallNode | null>((best, wall) => (best && measureDrop(best) >= measureDrop(wall) ? best : wall), null);
}

function findBarSpot(editor: WorldEditor, wall: WallNode, plate: HTMLElement) {
  const box = findNodeBox(wall);
  const corners = listBoxCorners(box).flatMap(([x, y, z]): Vec3Mm[] => [[x, y, z], [x, y + box.size[1], z]]);
  const seen = corners.flatMap((corner) => editor.eye.toScreen(corner) ?? []);
  const anchor = editor.eye.toScreen(findTouched(editor, wall) ?? box.center);
  return placeBar(seen.length === corners.length ? seen : [], anchor, { width: plate.offsetWidth, height: plate.offsetHeight }, editor.findFreeArea());
}
