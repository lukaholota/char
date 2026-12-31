"use client";

import { memo, useEffect, useId, useState } from "react";
import { Circle, Pentagon, PencilLine, Square, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { DRAWING_TEXT_SIZE, DRAWING_WIDTHS, findDrawingCentre, findDrawingHex, findShapeOutline, type DrawingShape, type DrawingStroke, type DrawingWidth, type SceneDrawingView } from "@/rules/game-drawings";
import { MAP_VIEW_WIDTH, toViewPoint } from "@/rules/game-grid";
import type { LastingEffect } from "@/rules/lasting-effects";
import { buildStrokePath } from "@/rules/map-strokes";
import { ColorSpectrumPicker, tileLook } from "./ColorSpectrumPicker";
import { DrawnLookPicker, EFFECT_NAMES, EffectMovementOptions } from "./DrawingEffectOptions";
import { DrawingSizeSlider } from "./DrawingSizeSlider";
import { DrawingTextShape, DrawTextOptions, TextEffectFilters, type TextFilterIds } from "./MapDrawingText";
import { MapSvg } from "./MapOverlay";
import type { MapHistory } from "./map-history";
import { HistoryButtons, Segmented, SwitchRow, ToolPanel } from "./MapToolbar";
import type { DrawingFill, DrawingLook, DrawnShape, MapDrawings } from "./use-map-drawings";

const SHAPE_LOOKS: Record<DrawnShape, { label: string; icon: LucideIcon; hint: string }> = {
  line: { label: "Лінія", icon: PencilLine, hint: "Ведіть пальцем по мапі — намальоване побачать усі в кампанії." },
  rect: { label: "Прямокутник", icon: Square, hint: "Протягніть від одного кута до протилежного." },
  circle: { label: "Коло", icon: Circle, hint: "Протягніть від центру до краю кола." },
  polygon: { label: "Багатокутник", icon: Pentagon, hint: "Ставте вершини по черзі. Перша вершина або «Готово» замикає фігуру." },
};
const DRAWN_SHAPES = Object.keys(SHAPE_LOOKS) as DrawnShape[];
const FILL_OPTIONS: Array<{ value: DrawingFill; label: string }> = [{ value: "outline", label: "Контур" }, { value: "solid", label: "Заливка" }, { value: "see-through", label: "Напівпрозора" }];
const EFFECT_FILL_OPTIONS: typeof FILL_OPTIONS = [{ value: "solid", label: "Уся площа" }, { value: "outline", label: "По контуру" }];

const WIDTH_LOOKS: Record<DrawingWidth, { label: string; dot: string }> = {
  fine: { label: "Найтонша", dot: "h-1 w-1" },
  thin: { label: "Тонка", dot: "h-1.5 w-1.5" },
  medium: { label: "Середня", dot: "h-2.5 w-2.5" },
  bold: { label: "Товста", dot: "h-3.5 w-3.5" },
  heavy: { label: "Найтовща", dot: "h-5 w-5" },
};

const DRAWING_WIDTH_NAMES = Object.keys(WIDTH_LOOKS) as DrawingWidth[];

type EffectsCanvas = typeof import("./lasting-effects/MapEffectsCanvas").MapEffectsCanvas;

/// Код ефектів вантажиться з першим ефектом на мапі; доти, і якщо він не завантажився, видно звичайну фігуру.
function useEffectsCanvas(isNeeded: boolean): EffectsCanvas | null {
  const [canvas, setCanvas] = useState<{ component: EffectsCanvas } | null>(null);
  useEffect(() => {
    if (!isNeeded || canvas) return;
    let isGone = false;
    import("./lasting-effects/MapEffectsCanvas").then(({ MapEffectsCanvas }) => !isGone && setCanvas({ component: MapEffectsCanvas })).catch(() => undefined);
    return () => {
      isGone = true;
    };
  }, [isNeeded, canvas]);
  return canvas?.component ?? null;
}

/// isClipped: гравець не бачить того, що майстер намалював у чорному полі за краєм мапи.
export function MapDrawingsLayer({ drawings, aspect, isClipped = false }: { drawings: SceneDrawingView[]; aspect: number; isClipped?: boolean }) {
  const lastEffect = drawings.findLastIndex((drawing) => drawing.effect);
  const Effects = useEffectsCanvas(lastEffect >= 0);
  if (!Effects || lastEffect < 0) return <DrawingShapes drawings={drawings} aspect={aspect} isClipped={isClipped} />;
  /// Усі ефекти на одному полотні: фігури, намальовані раніше за останній з них, лежать під ним, а написи завжди зверху.
  const isAbove = (drawing: SceneDrawingView, index: number) => index > lastEffect || drawing.shape === "text";
  const shapes = drawings.map((drawing, index) => ({ drawing, isAbove: isAbove(drawing, index) })).filter(({ drawing }) => !drawing.effect);
  const pick = (above: boolean) => shapes.filter((shape) => shape.isAbove === above).map(({ drawing }) => drawing);
  return (
    <>
      <DrawingShapes drawings={pick(false)} aspect={aspect} isClipped={isClipped} />
      <Effects drawings={drawings} aspect={aspect} isClipped={isClipped} />
      <DrawingShapes drawings={pick(true)} aspect={aspect} isClipped={isClipped} />
    </>
  );
}

function DrawingShapes({ drawings, aspect, isClipped }: { drawings: SceneDrawingView[]; aspect: number; isClipped: boolean }) {
  const baseId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const filterIds = { shadow: `${baseId}-shadow`, glow: `${baseId}-glow` };
  return (
    <MapSvg aspect={aspect} className={isClipped ? "overflow-hidden" : undefined}>
      {drawings.some((drawing) => drawing.label) ? <TextEffectFilters ids={filterIds} /> : null}
      {drawings.map((drawing) => (
        <DrawingShapeView key={drawing.id} drawing={drawing} aspect={aspect} filterIds={filterIds} />
      ))}
    </MapSvg>
  );
}

export function findDrawingTurn(drawing: DrawingStroke, aspect: number): string | undefined {
  if (!drawing.rotation) return undefined;
  const centre = toViewPoint(findDrawingCentre(drawing, aspect), aspect);
  return `rotate(${drawing.rotation} ${centre.x} ${centre.y})`;
}

/// Під час малювання перемальовується лише живий штрих, а не всі збережені.
const DrawingShapeView = memo(function DrawingShapeView({ drawing, aspect, filterIds }: { drawing: SceneDrawingView; aspect: number; filterIds: TextFilterIds }) {
  const hex = findDrawingHex(drawing.color);
  return (
    <g transform={findDrawingTurn(drawing, aspect)} opacity={drawing.isHidden ? 0.5 : undefined}>
      {drawing.shape === "text" ? <DrawingTextShape drawing={drawing} aspect={aspect} filterIds={filterIds} /> : (
        <path
          d={buildStrokePath(findShapeOutline(drawing, aspect), aspect)}
          stroke={hex}
          fill={drawing.isFilled ? hex : "none"}
          fillOpacity={drawing.isFilled ? drawing.fillOpacity : undefined}
          strokeWidth={DRAWING_WIDTHS[drawing.width] * MAP_VIEW_WIDTH}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </g>
  );
});

const isFigure = (shape: DrawingShape) => shape !== "line" && shape !== "text";

export function DrawingLookOptions({ shape, look, effect, onChange }: { shape: DrawingShape; look: DrawingLook; effect?: LastingEffect | null; onChange: (next: Partial<DrawingLook>) => void }) {
  return (
    <>
      {isFigure(shape) ? <Segmented<DrawingFill> label={effect ? "Де діє ефект" : "Як малювати фігуру"} value={effect && look.fill !== "outline" ? "solid" : look.fill} onChange={(fill) => onChange({ fill })} options={effect ? EFFECT_FILL_OPTIONS : FILL_OPTIONS} /> : null}
      <ColorSpectrumPicker label={shape === "text" ? "Колір тексту" : "Колір"} value={look.color} onChange={(color) => onChange({ color })} />
      {shape === "text" ? null : (
        <div role="radiogroup" aria-label={effect ? EFFECT_NAMES[effect.kind].size : isFigure(shape) ? "Товщина контуру" : "Товщина лінії"} className="grid grid-cols-5 gap-1">
          {DRAWING_WIDTH_NAMES.map((width) => (
            <button key={width} type="button" role="radio" aria-checked={look.width === width} aria-label={WIDTH_LOOKS[width].label} title={WIDTH_LOOKS[width].label} onClick={() => onChange({ width })} className={tileLook(look.width === width)}>
              <span className={cn("rounded-full", WIDTH_LOOKS[width].dot)} style={{ backgroundColor: look.color }} />
            </button>
          ))}
        </div>
      )}
    </>
  );
}

export function DrawPanel({ drawings, isGm, history, onClose }: { drawings: MapDrawings; isGm: boolean; history: MapHistory; onClose: () => void }) {
  return (
    <ToolPanel title="Малювання" onClose={onClose}>
      {drawings.cornerCount ? (
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" onClick={drawings.finishPolygon} disabled={drawings.cornerCount < 3} className="h-11">Готово</Button>
          <Button type="button" variant="outline" onClick={drawings.dropPolygon} className="h-11">Скасувати</Button>
        </div>
      ) : null}
      {isGm ? <DrawnLookPicker value={drawings.lookKey} onChange={drawings.setLookKey} /> : null}
      <div role="radiogroup" aria-label="Фігура" className="grid grid-cols-4 gap-1">
        {DRAWN_SHAPES.map((shape) => {
          const { label, icon: Icon } = SHAPE_LOOKS[shape];
          return (
            <button key={shape} type="button" role="radio" aria-checked={drawings.shape === shape} aria-label={label} title={label} onClick={() => drawings.setShape(shape)} className={tileLook(drawings.shape === shape)}>
              <Icon className="h-5 w-5 text-slate-200" aria-hidden />
            </button>
          );
        })}
      </div>
      <DrawingLookOptions shape={drawings.shape} look={drawings.look} effect={drawings.effect} onChange={drawings.changeLook} />
      {drawings.effect ? <EffectMovementOptions effect={drawings.effect} onChange={drawings.changeEffect} /> : null}
      {isFigure(drawings.shape) && drawings.hasGrid ? <SwitchRow label="Без привʼязки до сітки" isChecked={drawings.isSnapOff} onChange={drawings.setIsSnapOff} /> : null}
      <p className="text-sm leading-snug text-slate-400">{`${SHAPE_LOOKS[drawings.shape].hint} Щоб змінити чи видалити намальоване, закрийте малювання й торкніться ${isGm ? "його" : "свого малюнка"}.`}</p>
      <div className="grid grid-cols-3 gap-2">
        <HistoryButtons history={history} />
        <Button type="button" variant="ghost" onClick={drawings.eraseAll} disabled={!drawings.hasErasable} className="h-11 px-2 text-slate-400">{isGm ? "Стерти все" : "Стерти мої"}</Button>
      </div>
    </ToolPanel>
  );
}

export function TextPanel({ drawings, isGm, history, onClose }: { drawings: MapDrawings; isGm: boolean; history: MapHistory; onClose: () => void }) {
  const canPlace = drawings.hasTextSpot && drawings.label.text.trim() !== "";
  return (
    <ToolPanel title="Текст" onClose={onClose} aside={<HistoryButtons history={history} />}>
      <DrawTextOptions label={drawings.label} onChange={drawings.changeLabel} fieldRef={drawings.textFieldRef} />
      {canPlace ? <Button type="button" onClick={drawings.placeTextAtSpot} className="h-11 w-full">Поставити</Button> : null}
      <DrawingSizeSlider size={drawings.textSize} min={DRAWING_TEXT_SIZE.min} max={DRAWING_TEXT_SIZE.max} step={DRAWING_TEXT_SIZE.step} onPreview={drawings.setTextSize} />
      <DrawingLookOptions shape="text" look={drawings.textLook} onChange={drawings.changeTextLook} />
      {isGm ? <SwitchRow label="Сховати від гравців" isChecked={drawings.isTextHidden} onChange={drawings.setIsTextHidden} /> : null}
      <p className="text-sm leading-snug text-slate-400">{`Торкніться мапи, де має стояти текст, і пишіть. ${isGm ? "Будь-який" : "Свій"} текст на мапі тягніть пальцем, а дотиком відкривайте, щоб змінити чи видалити.${isGm ? " Нотатки для себе можна ставити й у чорне поле поза мапою." : ""}`}</p>
    </ToolPanel>
  );
}
