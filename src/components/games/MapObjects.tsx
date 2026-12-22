"use client";

import { ArrowDownToLine, ArrowUpToLine, Copy, Trash2 } from "lucide-react";
import { useState, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { findObjectHeight, OBJECT_LIMITS, OBJECT_SCALE_RANGE, toObjectPlacement, toObjectTransform, type SceneObjectView } from "@/rules/game-objects";
import { findObjectShadow, type ShadowScene } from "@/rules/object-shadow";
import { TokenImageLibrary } from "./CreatureImageSection";
import type { MapHistory } from "./map-history";
import { HistoryButtons, Segmented, Stepper, SwitchRow, ToolPanel } from "./MapToolbar";
import { ObjectShadowImage } from "./MapShadows";
import { DELETE_KEYS, useMapKey } from "./use-map-key";
import { ObjectLibraryPicker } from "./ObjectLibraryPicker";
import { MapObjectAppearance } from "./MapObjectAppearance";
import { ObjectScatterControls } from "./ObjectScatter";
import { GroupedTokenFrame, TokenTransformHandles } from "./TokenTransformControls";
import { LoopingMediaVideo } from "./LoopingMediaVideo";
import type { MapObjects } from "./use-map-objects";

const SIZE_STEP = 0.25;
const ROTATION_STEP = 15;
const FINE_HEIGHT_FEET = 10;
/// До 10 футів крок 1, вище — 5: і скриня, і вежа за кілька дотиків.
const findNextHeight = (feet: number, direction: number) => Math.min(OBJECT_LIMITS.heightFeet.max, Math.max(OBJECT_LIMITS.heightFeet.min, feet + direction * (feet + direction > FINE_HEIGHT_FEET || (feet > FINE_HEIGHT_FEET && direction < 0) ? 5 : 1)));
const describeCells = (widthCells: number) => `${widthCells.toLocaleString("uk-UA")} кл.`;
const describeObject = (object: SceneObjectView) => object.name ?? "Обʼєкт";
const IMAGE_SOURCES = [{ value: "own", label: "Свої" }, { value: "set", label: "Набір" }] as const;
type ImageSource = (typeof IMAGE_SOURCES)[number]["value"];

/// Висоту тягнемо scaleY, а не пропорцією коробки: збережене співвідношення сторін картинки буває неточним.
const findObjectShapeStyle = ({ rotation, heightScale }: { rotation: number; heightScale: number }) => {
  const parts = [rotation ? `rotate(${rotation}deg)` : "", heightScale === 1 ? "" : `scaleY(${heightScale})`].filter(Boolean);
  return parts.length ? { transform: parts.join(" ") } : undefined;
};

const describeHeight = (heightFeet: number) => (heightFeet ? `${heightFeet} фт` : "Плаский");

/// Обʼєкт — частина мапи: росте разом із нею, без протизуму токенів. Поза інструментом він не ловить дотиків.
export function MapObjectsLayer({ objects, shadowScene, isGrouped }: { objects: MapObjects; shadowScene: ShadowScene | null; isGrouped: (id: number) => boolean }) {
  return (
    <div className={cn("absolute inset-0", !objects.isEditing && "pointer-events-none")}>
      {objects.shown.map((object) => {
        const at = objects.findShownAt(object);
        const isChosen = objects.chosen?.id === object.id;
        const isEditing = objects.isEditable(object);
        const box = { left: `${at.x * 100}%`, top: `${at.y * 100}%`, width: `${objects.findWidthShare(object) * 100}%` };
        const appearance = object.appearance;
        const shape = findObjectShapeStyle(object);
        const look = { filter: appearance ? `brightness(${appearance.brightness}%) contrast(${appearance.contrast}%) hue-rotate(${appearance.hue}deg)` : undefined, opacity: appearance ? appearance.opacity / 100 : undefined };
        const label = isEditing ? "" : (object.name ?? "");
        const shadow = shadowScene ? findObjectShadow({ at, widthShare: objects.findWidthShare(object), heightFeet: findObjectHeight(object) }, shadowScene) : null;
        const image = (
          <LoopingMediaVideo stillUrl={object.imageUrl} label={label} className="pointer-events-none absolute inset-0 h-full w-full select-none object-contain" style={look}>
            {/* eslint-disable-next-line @next/next/no-img-element -- зображення з бібліотеки вже стиснуте до webp, а розмір залежить від зуму мапи */}
            <img src={object.imageUrl} alt={label} width={512} height={Math.round(512 / object.aspect)} draggable={false} className="block h-auto w-full select-none" style={look} />
          </LoopingMediaVideo>
        );
        return (
          <div key={object.id} data-object-tap={object.id} className={cn("absolute -translate-x-1/2 -translate-y-1/2", !isEditing && "pointer-events-none", object.isHidden && "opacity-50", objects.ghostId === object.id && "opacity-80")} style={box}>
            <div className="relative [container-type:inline-size]">
              {shadow ? <ObjectShadowImage shadow={shadow} imageUrl={object.imageUrl} aspect={object.aspect} shape={shape} imageOpacity={appearance ? appearance.opacity / 100 : 1} /> : null}
              {isEditing ? (
                <button type="button" data-map-control aria-label={`${describeObject(object)}${object.isHidden ? ", схований" : ""}`} aria-pressed={isChosen} className="relative block w-full touch-none rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-arcane-200" style={shape} {...objects.bindObject(object.id)}>
                  {image}
                </button>
              ) : (
                <div className="relative" style={shape}>
                  {image}
                </div>
              )}
            </div>
            {isChosen ? (
              <TokenTransformHandles
                token={{
                  transform: toObjectTransform(object),
                  onPreview: (transform) => objects.preview(object.id, transform),
                  onChange: (transform) => objects.changeTransform(object.id, transform),
                  scaleRange: OBJECT_SCALE_RANGE,
                  describeSize: (transform) => describeCells(transform.scale / 100),
                  growsWithMap: true,
                  heightScale: object.heightScale,
                  stretch: { onPreview: (axis, factor) => objects.previewStretch(object.id, axis, factor), onChange: (axis, factor) => objects.changeStretch(object.id, axis, factor) },
                }}
                onDeselect={() => objects.choose(null)}
              />
            ) : isEditing && isGrouped(object.id) ? (
              <GroupedTokenFrame rotation={object.rotation} heightScale={object.heightScale} />
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

export function ObjectsPanel({ objects, history, onClose }: { objects: MapObjects; history: MapHistory; onClose: () => void }) {
  const [source, setSource] = useState<ImageSource>("own");
  const [folderId, setFolderId] = useState<number | null>(null);
  const chosen = objects.chosen;
  if (chosen) return <ChosenObjectPanel key={chosen.id} object={chosen} objects={objects} history={history} onClose={onClose} />;
  return (
    <ToolPanel title="Обʼєкти" onClose={onClose} aside={<HistoryButtons history={history} />}>
      <p className="text-sm leading-snug text-slate-400">Торкніться картинки — вона стане в центр видимої частини мапи, або перетягніть її одразу на місце. Торкніться обʼєкта, щоб вибрати, тягніть — щоб пересунути. Кілька — обведіть рамкою мишею або клацайте із Shift; Ctrl чи ⌘ прибирає з вибору.</p>
      {objects.isFull ? (
        <p className="text-sm text-amber-100">{`На сцені вже ${OBJECT_LIMITS.perScene} обʼєктів — видаліть зайві, щоб додати новий.`}</p>
      ) : (
        <>
          <Segmented label="Звідки картинка" value={source} options={[...IMAGE_SOURCES]} onChange={setSource} />
          {source === "own" ? (
            <TokenImageLibrary chosenKey={null} cropTitle="Зображення обʼєкта" onPick={(imageKey) => objects.placeFromLibrary(imageKey)} mapDrop={{ onDrop: (imageKey, point) => objects.placeFromLibrary(imageKey, 1, point), canDropAt: objects.canDropAt, folderId, onFolderChange: setFolderId }} />
          ) : (
            <ObjectLibraryPicker onPick={(imageKey, widthCells, dropPoint) => void objects.placeFromLibrary(imageKey, widthCells, dropPoint)} canDropAt={objects.canDropAt} />
          )}
        </>
      )}
      <ObjectScatterControls />
    </ToolPanel>
  );
}

function ChosenObjectPanel({ object, objects, history, onClose }: { object: SceneObjectView; objects: MapObjects; history: MapHistory; onClose: () => void }) {
  const placement = toObjectPlacement(object);
  const changeSize = (direction: number) => objects.change(object.id, { ...placement, widthCells: Math.min(OBJECT_LIMITS.widthCells.max, Math.max(OBJECT_LIMITS.widthCells.min, object.widthCells + direction * SIZE_STEP)) });
  const turn = (direction: number) => objects.change(object.id, { ...placement, rotation: (object.rotation + direction * ROTATION_STEP + 360) % 360 });
  const heightFeet = findObjectHeight(object);
  const changeHeight = (direction: number) => objects.change(object.id, { ...placement, heightFeet: findNextHeight(heightFeet, direction) });
  useMapKey(DELETE_KEYS, objects.remove);
  return (
    <ToolPanel title={describeObject(object)} onClose={onClose} aside={<HistoryButtons history={history} />}>
      <ObjectNameField name={object.name} onSave={(name) => objects.change(object.id, { ...placement, name })} />
      <SwitchRow label="Сховати від гравців" isChecked={object.isHidden} onChange={objects.toggleHidden} />
      <Stepper label="Розмір" value={describeCells(object.widthCells)} onStep={changeSize} canDecrease={object.widthCells > OBJECT_LIMITS.widthCells.min} canIncrease={object.widthCells < OBJECT_LIMITS.widthCells.max} />
      <Stepper label="Поворот" value={`${object.rotation}°`} onStep={turn} />
      <Stepper label="Висота" value={describeHeight(heightFeet)} onStep={changeHeight} canDecrease={heightFeet > OBJECT_LIMITS.heightFeet.min} canIncrease={heightFeet < OBJECT_LIMITS.heightFeet.max} />
      <p className="text-sm leading-snug text-slate-400">Від висоти залежить довжина тіні. Плаский обʼєкт тіні не кидає.</p>
      <MapObjectAppearance value={object.appearance} onPreview={(appearance) => objects.previewAppearance(object.id, appearance)} onCommit={(appearance) => objects.change(object.id, { ...placement, appearance })} />
      <ObjectScatterControls />
      <div className="grid grid-cols-2 gap-2 border-t border-white/10 pt-2">
        <Button type="button" variant="outline" onClick={objects.raise} className="h-11 gap-2"><ArrowUpToLine className="h-4 w-4" aria-hidden />Наперед</Button>
        <Button type="button" variant="outline" onClick={objects.lower} className="h-11 gap-2"><ArrowDownToLine className="h-4 w-4" aria-hidden />Назад</Button>
        <Button type="button" variant="outline" onClick={objects.copy} disabled={objects.isFull} className="h-11 gap-2"><Copy className="h-4 w-4" aria-hidden />Копія</Button>
        <Button type="button" variant="outline" onClick={objects.remove} className="h-11 gap-2 text-rose-200"><Trash2 className="h-4 w-4" aria-hidden />Видалити</Button>
      </div>
      <Button type="button" variant="ghost" onClick={() => objects.choose(null)} className="h-11 w-full text-slate-300">Готово — додати ще</Button>
    </ToolPanel>
  );
}

function ObjectNameField({ name, onSave }: { name: string | null; onSave: (name: string | null) => void }) {
  const [draft, setDraft] = useState(name ?? "");
  const save = () => {
    const trimmed = draft.trim() || null;
    if (trimmed !== name) onSave(trimmed);
  };
  const saveOnEnter = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") event.currentTarget.blur();
  };
  return (
    <label className="grid gap-1 text-sm text-slate-300">
      Назва
      <input value={draft} maxLength={OBJECT_LIMITS.nameLength} placeholder="Без назви — просто декор" onChange={(event) => setDraft(event.target.value)} onBlur={save} onKeyDown={saveOnEnter} className="h-11 rounded-xl border border-white/10 bg-slate-950/60 px-3 text-base text-slate-100 placeholder:text-slate-500" />
    </label>
  );
}
