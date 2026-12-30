import { useEffect, useMemo, useRef } from "react";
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

/// Двері, вікно й дах біля вибраної стіни.
export function WallBar({ className }: { className: string }) {
  const editor = useEditor();
  const bar = useRef<HTMLDivElement>(null);
  const isIdle = useEditorState((state) => !state.isSampling && !state.isLinking && !state.isLooking);
  const isSelecting = useEditorState((state) => state.tool === "select");
  const isOpeningChosen = useEditorState((state) => state.openingId !== null);
  const selection = useEditorState((state) => state.selection);
  const nodes = useEditorState((state) => state.document.nodes);
  const wall = useMemo(() => {
    if (!isIdle || isOpeningChosen || !isSelecting || selection.length !== 1) return null;
    return findOpenWall(nodes, selection[0]);
  }, [isIdle, isOpeningChosen, isSelecting, selection, nodes]);

  /// Камера рухається повз React, тож місце смужки звіряємо щокадру, поки її видно.
  useEffect(() => {
    if (!wall) return;
    let frame = 0;
    const follow = () => {
      frame = requestAnimationFrame(follow);
      const plate = bar.current;
      if (!plate) return;
      const { x, y } = findBarSpot(editor, wall, plate);
      plate.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [editor, wall]);

  if (!wall) return null;
  const act = (preset: "door" | "window" | undefined) => {
    if (!preset) return coverWall(editor, wall);
    if (cutOpening(editor, wall, preset, findTouched(editor, wall))) editor.store.setState({ touched: null });
  };
  return (
    <div ref={bar} role="toolbar" aria-label="Що додати до стіни" className={cn(className, "absolute left-0 top-0 z-10 flex gap-0.5 p-0.5")}>
      {ACTIONS.map(({ label, icon: Icon, preset }) => (
        <button key={label} type="button" onClick={() => act(preset)} className="flex h-[3.25rem] w-16 flex-col items-center justify-center gap-0.5 rounded-xl text-xs text-slate-100 hover:bg-white/10">
          <Icon className="h-6 w-6" aria-hidden />
          {label}
        </button>
      ))}
    </div>
  );
}

function findOpenWall(nodes: EditorState["document"]["nodes"], id: string): WallNode | null {
  return nodes.filter(isWall).find((wall) => wall.id === id && wall.top !== "rail" && !wall.isLocked) ?? null;
}

function findBarSpot(editor: WorldEditor, wall: WallNode, plate: HTMLElement) {
  const box = findNodeBox(wall);
  const corners = listBoxCorners(box).flatMap(([x, y, z]): Vec3Mm[] => [[x, y, z], [x, y + box.size[1], z]]);
  const seen = corners.flatMap((corner) => editor.eye.toScreen(corner) ?? []);
  const anchor = editor.eye.toScreen(findTouched(editor, wall) ?? box.center);
  return placeBar(seen.length === corners.length ? seen : [], anchor, { width: plate.offsetWidth, height: plate.offsetHeight }, editor.findFreeArea());
}
