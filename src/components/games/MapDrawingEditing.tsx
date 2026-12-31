"use client";

import { ArrowDownToLine, ArrowUpToLine, Copy, Trash2 } from "lucide-react";
import { useState, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { DRAWING_SIZE_RANGE, DRAWING_TEXT_SIZE, DRAWING_WIDTHS, findDrawingBounds, findDrawingHex, findShapeOutline, type DrawingLabel, type DrawingShape, type SceneDrawingView } from "@/rules/game-drawings";
import { MAP_VIEW_WIDTH } from "@/rules/game-grid";
import { buildStrokePath } from "@/rules/map-strokes";
import { turnToken } from "@/rules/token-transform";
import type { MapHistory } from "./map-history";
import { EFFECT_NAMES, EffectMovementOptions } from "./DrawingEffectOptions";
import { DrawingSizeSlider } from "./DrawingSizeSlider";
import { DrawingLookOptions, findDrawingTurn } from "./MapDrawings";
import { DrawTextOptions } from "./MapDrawingText";
import { HistoryButtons, Stepper, SwitchRow, ToolPanel } from "./MapToolbar";
import { GroupedTokenFrame, ROTATION_STEP, TokenTransformHandles } from "./TokenTransformControls";
import type { DrawingEditing } from "./use-drawing-editing";
import { buildFillFields, findFill, type DrawingLook } from "./use-map-drawings";
import { DELETE_KEYS, useMapKey } from "./use-map-key";

const SHAPE_NAMES: Record<DrawingShape, string> = { line: "Лінія", rect: "Прямокутник", circle: "Коло", polygon: "Багатокутник", text: "Текст" };
const nameDrawing = ({ shape, effect }: SceneDrawingView) => (effect ? EFFECT_NAMES[effect.kind].label : SHAPE_NAMES[shape]);
const describeDrawing = (drawing: SceneDrawingView) => (drawing.label ? `Текст «${drawing.label.text}»` : nameDrawing(drawing));
const TOUCH_WIDTH = 2;

/// Прозорі контури поверх малюнків ловлять дотики: саму лінію пальцем не вцілити.
export function MapDrawingEditingLayer({ editing, aspect, isGrouped }: { editing: DrawingEditing; aspect: number; isGrouped: (id: number) => boolean }) {
  const { chosen, transform } = editing;
  return (
    <>
      <svg viewBox={`0 0 ${MAP_VIEW_WIDTH} ${MAP_VIEW_WIDTH / aspect}`} preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
        {editing.interactive.map((drawing) => {
          const isChosen = drawing.id === chosen?.id;
          const { onActivate, onPointerDown } = editing.bindDrawing(drawing.id);
          const activateOnKey = (event: KeyboardEvent) => {
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            onActivate();
          };
          return (
            <path
              key={drawing.id}
              role="button"
              tabIndex={0}
              aria-label={describeDrawing(drawing)}
              aria-pressed={isChosen}
              data-map-control
              d={buildStrokePath(findShapeOutline(drawing, aspect), aspect)}
              transform={findDrawingTurn(drawing, aspect)}
              fill="transparent"
              stroke="transparent"
              strokeWidth={DRAWING_WIDTHS[drawing.width] * MAP_VIEW_WIDTH + TOUCH_WIDTH}
              strokeLinecap="round"
              strokeLinejoin="round"
              pointerEvents={drawing.shape === "text" || (isChosen && drawing.isFilled) ? "all" : "stroke"}
              className="cursor-move touch-none focus-visible:stroke-arcane-200/60 focus-visible:outline-none"
              onPointerDown={onPointerDown}
              onKeyDown={activateOnKey}
            />
          );
        })}
      </svg>
      {editing.interactive.filter((drawing) => drawing.id !== chosen?.id && isGrouped(drawing.id)).map((drawing) => (
        <div key={drawing.id} className="pointer-events-none absolute" style={findBox(drawing, aspect)}><GroupedTokenFrame rotation={drawing.rotation} /></div>
      ))}
      {chosen && transform ? (
        <div className="pointer-events-none absolute" style={findBox(chosen, aspect)}>
          <TokenTransformHandles token={{ transform, onPreview: editing.previewTransform, onChange: editing.changeTransform, scaleRange: DRAWING_SIZE_RANGE, describeSize: ({ scale }) => String(scale), growsWithMap: true, stretch: { onPreview: editing.previewStretch, onChange: editing.changeStretch } }} onDeselect={() => editing.choose(null)} />
        </div>
      ) : null}
    </>
  );
}

function findBox(drawing: SceneDrawingView, aspect: number) {
  const { from, to } = findDrawingBounds(drawing, aspect);
  return { left: `${from.x * 100}%`, top: `${from.y * 100}%`, width: `${(to.x - from.x) * 100}%`, height: `${(to.y - from.y) * 100}%` };
}

export function ChosenDrawingPanel({ drawing, editing, isGm, history }: { drawing: SceneDrawingView; editing: DrawingEditing; isGm: boolean; history: MapHistory }) {
  useMapKey(DELETE_KEYS, editing.remove);
  const look: DrawingLook = { fill: findFill(drawing), color: findDrawingHex(drawing.color), width: drawing.width };
  const changeLook = ({ fill, ...next }: Partial<DrawingLook>) => editing.changeChosen({ ...next, ...(fill ? buildFillFields(fill) : {}) });
  const size = editing.transform?.scale ?? 0;
  const range = drawing.label ? DRAWING_TEXT_SIZE : DRAWING_SIZE_RANGE;
  const { rotation } = drawing;
  return (
    <ToolPanel title={nameDrawing(drawing)} onClose={() => editing.choose(null)} aside={<HistoryButtons history={history} />}>
      {drawing.label ? <ChosenTextOptions label={drawing.label} onSave={(label) => editing.changeChosen({ label })} /> : null}
      <DrawingLookOptions shape={drawing.shape} look={look} effect={drawing.effect} onChange={changeLook} />
      {drawing.effect ? <EffectMovementOptions effect={drawing.effect} onPreview={(effect) => editing.previewChosen({ effect })} onChange={(effect) => editing.changeChosen({ effect })} /> : null}
      <DrawingSizeSlider size={size} min={range.min} max={range.max} onPreview={(scale) => editing.previewTransform({ scale, rotation })} onCommit={(scale) => editing.changeTransform({ scale, rotation })} />
      <Stepper label="Поворот" value={`${rotation}°`} onStep={(direction) => editing.changeChosen({ rotation: turnToken({ scale: size, rotation }, direction * ROTATION_STEP).rotation })} />
      {isGm ? <SwitchRow label="Сховати від гравців" isChecked={drawing.isHidden} onChange={(isHidden) => editing.changeChosen({ isHidden })} /> : null}
      <div className="grid grid-cols-2 gap-2 border-t border-white/10 pt-2">
        <Button type="button" variant="outline" onClick={editing.raise} className="h-11 gap-2"><ArrowUpToLine className="h-4 w-4" aria-hidden />Наперед</Button>
        <Button type="button" variant="outline" onClick={editing.lower} className="h-11 gap-2"><ArrowDownToLine className="h-4 w-4" aria-hidden />Назад</Button>
        <Button type="button" variant="outline" onClick={editing.copy} className="h-11 gap-2"><Copy className="h-4 w-4" aria-hidden />Копія</Button>
        <Button type="button" variant="outline" onClick={editing.remove} className="h-11 gap-2 text-rose-200"><Trash2 className="h-4 w-4" aria-hidden />Видалити</Button>
      </div>
      <Button type="button" variant="ghost" onClick={() => editing.choose(null)} className="h-11 w-full text-slate-300">Готово</Button>
    </ToolPanel>
  );
}

/// Текст зберігається, коли поле покинули: кожна літера окремим запитом вичерпала б ліміт змін.
function ChosenTextOptions({ label, onSave }: { label: DrawingLabel; onSave: (label: DrawingLabel) => void }) {
  const [text, setText] = useState(label.text);
  const saveText = () => {
    if (!text.trim()) setText(label.text);
    else if (text.trim() !== label.text) onSave({ ...label, text: text.trim() });
  };
  const change = ({ text: typed, ...next }: Partial<DrawingLabel>) => (typed === undefined ? onSave({ ...label, ...next }) : setText(typed));
  return <DrawTextOptions label={{ ...label, text }} onChange={change} onTextDone={saveText} />;
}
