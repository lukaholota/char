import { MousePointer2, type LucideIcon } from "lucide-react";
import { Fragment } from "react";
import { cn } from "@/lib/utils";
import { isDoorPreset } from "@/rules/world3d/edit/openings";
import { ACTIVE } from "./fields";
import type { ToolId } from "../editor-store";
import { MAIN_TOOLS, OTHER_TOOLS } from "./tool-list";
import { useEditor, useEditorState } from "./use-editor";

const WIDE = "[@container(min-width:40rem)]:col-span-2";
const RULE = "w-px shrink-0 self-stretch bg-white/10 [@container(min-width:40rem)]:col-span-2 [@container(min-width:40rem)]:my-1 [@container(min-width:40rem)]:h-px [@container(min-width:40rem)]:w-auto";

const PHONE_FIRST: Partial<Record<ToolId, string>> = { prop: "order-1", light: "order-2", paint: "order-3", plants: "order-4" };
const PHONE_LAST = "order-5";
const AS_LISTED = "[@container(min-width:40rem)]:order-none";

/// На телефоні «Вибір» і пʼять головних стають у ширину екрана, а за краєм видно початок решти.
export function ToolButtons({ className }: { className: string }) {
  const editor = useEditor();
  const chosen = useEditorState((state) => state.tool);
  const isDoor = useEditorState((state) => isDoorPreset(state.options.opening.preset));
  const takeOpening = (preset: "door" | "window") => {
    if (isDoor !== (preset === "door")) editor.setOptions("opening", { preset });
    editor.chooseTool("opening");
  };
  return (
    <div role="toolbar" aria-label="Інструменти" className={cn(className, "order-4 flex gap-0.5 overflow-x-auto overscroll-contain p-0.5 [scrollbar-width:none] [@container(min-width:40rem)]:order-none [@container(min-width:40rem)]:grid [@container(min-width:40rem)]:max-h-full [@container(min-width:40rem)]:w-[8.75rem] [@container(min-width:40rem)]:grid-cols-2 [@container(min-width:40rem)]:self-start [@container(min-width:40rem)]:overflow-y-auto")}>
      <ToolButton isMain label="Вибір" icon={MousePointer2} isOn={chosen === "select"} onClick={() => editor.chooseTool("select")} className={cn(WIDE, "[@container(min-width:40rem)]:h-11")} />
      <span aria-hidden className={RULE} />
      {MAIN_TOOLS.map(({ id, label, icon, preset }) => (
        <ToolButton
          key={label} isMain label={label} icon={icon} className={cn("bg-white/5", id === "room" && WIDE)}
          isOn={chosen === id && (!preset || isDoor === (preset === "door"))} onClick={() => (preset ? takeOpening(preset) : editor.chooseTool(id))}
        />
      ))}
      {OTHER_TOOLS.map(({ id, label, icon, startsGroup }) => (
        <Fragment key={id}>
          {startsGroup ? <span aria-hidden className={cn(RULE, PHONE_LAST, AS_LISTED)} /> : null}
          <ToolButton label={label} icon={icon} className={cn(PHONE_FIRST[id] ?? PHONE_LAST, AS_LISTED)} isOn={chosen === id} onClick={() => editor.chooseTool(id)} />
        </Fragment>
      ))}
    </div>
  );
}

function ToolButton({ label, icon: Icon, isOn, isMain, onClick, className }: { label: string; icon: LucideIcon; isOn: boolean; isMain?: boolean; onClick: () => void; className?: string }) {
  return (
    <button
      type="button" aria-pressed={isOn} onClick={onClick}
      className={cn(
        "flex h-[3.25rem] shrink-0 flex-col items-center justify-center gap-1 rounded-xl text-xs hover:bg-white/10 hover:text-white [@container(min-width:40rem)]:w-full",
        isMain ? "w-[3.5rem] text-slate-100 [@container(min-width:40rem)]:h-14 [@container(min-width:40rem)]:text-sm" : "w-[4.25rem] text-slate-400 [@container(min-width:40rem)]:h-11 [@container(min-width:40rem)]:gap-0.5",
        className, isOn && ACTIVE,
      )}
    >
      <Icon className={isMain ? "h-6 w-6" : "h-[1.125rem] w-[1.125rem]"} aria-hidden />
      <span className="max-w-full truncate">{label}</span>
    </button>
  );
}
