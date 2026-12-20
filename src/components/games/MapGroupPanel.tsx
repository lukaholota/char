"use client";

import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Copy, Group, Trash2, Ungroup } from "lucide-react";
import { Button } from "@/components/ui/button";
import { askToConfirm } from "@/components/ui/confirm-dialog";
import { resizeToken, turnToken, type TokenTransform } from "@/rules/token-transform";
import type { GameSessionView } from "@/server/db/game-sessions";
import { Stepper, ToolPanel } from "./MapToolbar";
import { DELETE_KEYS, GROUP_KEYS, useMapKey } from "./use-map-key";
import { addRotation, findGroupFrame, findIdInGroupKey, findPointsMean, type GroupTurn } from "@/rules/map-group";
import type { GroupShift, MapGroup, MapGrouping } from "./use-map-group";
import type { GroupTokenLook } from "./MapTokenSlot";
import { ROTATION_STEP, SpotlightPicker, TokenLookSteps, TokenTransformHandles, describeRotation, describeScale } from "./TokenTransformControls";
import { joinUndoSteps } from "./map-history";
import { isDrawingKey, type DrawingEditing } from "./use-drawing-editing";
import type { MapObjects } from "./use-map-objects";
import { useGroupSpotlight } from "./use-token-conditions";
import { hasCopyableMembers } from "./map-clipboard";


type MapGroupActionsProps = { view: GameSessionView; group: MapGroup; objects: MapObjects | null; drawings: DrawingEditing; turning: GroupTurning; moveTokenGroup: (shifts: GroupShift[]) => void; removeCreature: (id: number) => void; onCopy: () => void; grouping: MapGrouping | null };

/// shortcut: істоти групи прибираються кожна своїм запитом; для сотень істот за раз — пакетна дія на сервері.
export function MapGroupActions({ view, group, objects, drawings, turning, moveTokenGroup, removeCreature, onCopy, grouping }: MapGroupActionsProps) {
  const { members, looks } = turning;
  const findIds = (isWanted: (key: string) => boolean) => members.flatMap(({ key }) => (isWanted(key) ? [findIdInGroupKey(key)] : []));
  const removeTokens = async () => {
    const creatureIds = members.filter((item) => item.key.startsWith("creature-")).map((item) => findIdInGroupKey(item.key));
    if (creatureIds.length && !(await askToConfirm({ title: `Прибрати істот: ${creatureIds.length}?`, description: "Вони зникнуть і з мапи, і з ряду під нею.", confirmLabel: "Прибрати", isDestructive: true }))) return;
    moveTokenGroup(members.filter((item) => item.key.startsWith("hero-")).map((item) => ({ key: item.key, from: item.position, to: null })));
    creatureIds.forEach(removeCreature);
    group.clear();
  };
  const removeObjects = (shown: MapObjects) => {
    const [drawingIds, objectIds] = [findIds(isDrawingKey), findIds((key) => !isDrawingKey(key))];
    joinUndoSteps(view.viewedSceneId, () => {
      if (objectIds.length) shown.eraseMany(objectIds);
      if (drawingIds.length) drawings.eraseMany(drawingIds);
    });
    group.clear();
  };
  return (
    <MapGroupPanel count={members.length} grouping={grouping} removeLabel={objects ? "Видалити" : "Прибрати з мапи"} onRemove={objects ? () => removeObjects(objects) : () => void removeTokens()} onCopy={hasCopyableMembers(group) ? onCopy : null} onClear={group.clear}>
      {objects ? <GroupTurnSteps total={turning.total} onTurn={turning.turn} /> : null}
      {looks.length ? <GroupLookControls looks={looks} sessionId={view.id} sceneId={view.viewedSceneId} /> : null}
    </MapGroupPanel>
  );
}

const GROUP_SIZE_STEP = 1.1;

const NO_TURN: GroupTurn = { degrees: 0, factor: 1 };
const isNoTurn = (step: GroupTurn) => step.degrees === 0 && step.factor === 1;
const toGroupTurn = (transform: TokenTransform): GroupTurn => ({ degrees: transform.rotation, factor: transform.scale / 100 });
const turnTokenLook = (transform: TokenTransform, step: GroupTurn) => resizeToken(turnToken(transform, step.degrees), transform.scale * step.factor);

type GroupTurningOptions = { view: GameSessionView; group: MapGroup; objects: MapObjects | null; drawings: DrawingEditing; aspect: number; findLook: (key: string) => GroupTokenLook | null };
export type GroupTurning = ReturnType<typeof useGroupTurning>;

/// Панель і рамка на мапі крутять групу однаково: предмети й намальоване — навколо середини групи, токени — кожен на своєму місці.
/// У членів групи різні власні кути й розміри, тож панель показує, скільки вже повернули й збільшили від виділення.
export function useGroupTurning({ view, group, objects, drawings, aspect, findLook }: GroupTurningOptions) {
  const members = group.findMembers();
  const memberKeys = members.map((item) => item.key).join();
  const [turned, setTurned] = useState({ keys: "", total: NO_TURN });
  const total = turned.keys === memberKeys ? turned.total : NO_TURN;
  const looks = objects ? [] : members.flatMap((item) => findLook(item.key) ?? []);
  const lookStarts = useRef<TokenTransform[] | null>(null);
  const findLookStarts = () => (lookStarts.current ??= looks.map((look) => look.transform));

  const turnPlaces = (shown: MapObjects, step: GroupTurn) => {
    const pivot = findPointsMean(members.map((item) => item.position));
    const findIds = (isWanted: (key: string) => boolean) => members.flatMap(({ key }) => (isWanted(key) ? [findIdInGroupKey(key)] : []));
    joinUndoSteps(view.viewedSceneId, () => {
      shown.turnMany(findIds((key) => !isDrawingKey(key)), pivot, step, aspect);
      drawings.turnMany(findIds(isDrawingKey), pivot, step);
    });
    setTurned({ keys: memberKeys, total: { degrees: addRotation(total.degrees, step.degrees), factor: total.factor * step.factor } });
  };
  /// Показаний токен уже несе попередній крок перетягування, тож рахуємо від того, яким він був до ручки.
  const previewLooks = (step: GroupTurn) => {
    const starts = findLookStarts();
    looks.forEach((look, index) => look.showTransform(turnTokenLook(starts[index], step)));
    if (isNoTurn(step)) lookStarts.current = null;
  };
  const turnLooks = (step: GroupTurn) => {
    const starts = findLookStarts();
    lookStarts.current = null;
    joinUndoSteps(view.viewedSceneId, () => looks.forEach((look, index) => look.sendTransform(turnTokenLook(starts[index], step))));
  };
  return {
    members,
    looks,
    total,
    isTurningPlaces: objects !== null,
    preview: (step: GroupTurn) => (objects ? undefined : previewLooks(step)),
    turn: (step: GroupTurn) => (objects ? turnPlaces(objects, step) : turnLooks(step)),
  };
}

function GroupTurnSteps({ total, onTurn }: { total: GroupTurn; onTurn: (turn: GroupTurn) => void }) {
  return (
    <>
      <Stepper label="Поворот групи" value={`${total.degrees}°`} onStep={(direction) => onTurn({ degrees: direction * ROTATION_STEP, factor: 1 })} />
      <Stepper label="Розмір групи" value={`${Math.round(total.factor * 100)}%`} onStep={(direction) => onTurn({ degrees: 0, factor: direction > 0 ? GROUP_SIZE_STEP : 1 / GROUP_SIZE_STEP })} />
    </>
  );
}

const FRAME_PADDING = "24px / var(--map-zoom, 1)";
const NO_TRANSFORM: TokenTransform = { rotation: 0, scale: 100 };

/// Ручки групи на мапі — ті самі, що в одного предмета. Предмети показують поворот лише рамкою й стають на місце після відпускання; токени крутяться наживо, рамка стоїть.
/// shortcut: предмети й намальоване не рухаються під час перетягування ручки; якщо попросять — показ через showOptimistic, як в одного предмета.
export function MapGroupFrame({ turning, onDeselect }: { turning: GroupTurning; onDeselect: () => void }) {
  const [shown, setShown] = useState(NO_TRANSFORM);
  const frame = findGroupFrame(turning.members.map((item) => item.position));
  const transform = turning.isTurningPlaces ? shown : NO_TRANSFORM;
  const factor = transform.scale / 100;
  const [centreX, centreY] = [frame.x + frame.width / 2, frame.y + frame.height / 2];
  const place = (centre: number, size: number): [string, string] => [`calc(${(centre - (size * factor) / 2) * 100}% - ${FRAME_PADDING})`, `calc(${size * factor * 100}% + 2 * ${FRAME_PADDING})`];
  const [[left, width], [top, height]] = [place(centreX, frame.width), place(centreY, frame.height)];
  const style: CSSProperties = { left, top, width, height };
  return (
    <div role="group" aria-label="Ручки групи" className="pointer-events-none absolute z-[35]" style={style}>
      <TokenTransformHandles
        token={{
          transform,
          growsWithMap: true,
          onPreview: (next) => {
            setShown(next);
            turning.preview(toGroupTurn(next));
          },
          onChange: (next) => {
            setShown(NO_TRANSFORM);
            turning.turn(toGroupTurn(next));
          },
        }}
        onDeselect={onDeselect}
      />
    </div>
  );
}

const describeShared = (values: string[]) => (values.every((value) => value === values[0]) ? values[0] : "різні");
const isSameTransform = (left: TokenTransform, right: TokenTransform) => left.scale === right.scale && left.rotation === right.rotation;

/// shortcut: кожен токен — окремий запит, а герої діляться лімітом 30 змін за 10 с; для великих груп — пакетна дія на сервері.
function GroupLookControls({ looks, sessionId, sceneId }: { looks: GroupTokenLook[]; sessionId: number; sceneId: number | null }) {
  const spotlight = useGroupSpotlight(sessionId, sceneId, looks);
  const transformAll = (change: (transform: TokenTransform) => TokenTransform) =>
    joinUndoSteps(sceneId, () =>
      looks.forEach((look) => {
        const next = change(look.transform);
        if (!isSameTransform(next, look.transform)) look.sendTransform(next);
      }),
    );
  const resizeAll = (scale: number) => joinUndoSteps(sceneId, () => looks.forEach((look) => look.sendTransform(resizeToken(look.transform, scale))));
  return (
    <>
      <TokenLookSteps
        scale={looks[0].transform.scale}
        size={describeShared(looks.map((look) => describeScale(look.transform)))}
        rotation={describeShared(looks.map((look) => describeRotation(look.transform)))}
        onPreviewScale={(scale) => looks.forEach((look) => look.showTransform(resizeToken(look.transform, scale)))}
        onScale={resizeAll}
        onTurn={(direction) => transformAll((transform) => turnToken(transform, direction * ROTATION_STEP))}
      />
      <SpotlightPicker spotlight={spotlight} />
    </>
  );
}

const NO_KEYS: string[] = [];

type MapGroupPanelProps = { count: number; grouping: MapGrouping | null; removeLabel: string; onRemove: () => void; onCopy: (() => void) | null; onClear: () => void; children?: ReactNode };

function MapGroupPanel({ count, grouping, removeLabel, onRemove, onCopy, onClear, children }: MapGroupPanelProps) {
  useMapKey(DELETE_KEYS, onRemove);
  useMapKey(grouping ? GROUP_KEYS : NO_KEYS, () => grouping?.toggle());
  const isOneGroup = grouping?.isOneGroup ?? false;
  const move = isOneGroup ? "Тягніть будь-кого — група переїде разом. Дотик до учасника вибирає лише його." : "Перетягніть будь-кого з рамкою — решта переїде разом.";
  const buttonCount = Number(grouping !== null) + Number(onCopy !== null) + 1;
  return (
    <ToolPanel title={`${isOneGroup ? "Група" : "Вибрано"}: ${count}`} onClose={onClear}>
      <p className="text-sm text-slate-300">{`${move}${onCopy ? " Ctrl+C і Ctrl+V копіюють усю групу, Ctrl+Shift+V — з розкидом обʼєктів." : ""}`}</p>
      {children}
      <div className="grid grid-cols-2 gap-2">
        {grouping ? (
          <Button type="button" variant="outline" onClick={grouping.toggle} aria-keyshortcuts="G" className="h-11 gap-2">
            {isOneGroup ? <Ungroup className="h-4 w-4" aria-hidden /> : <Group className="h-4 w-4" aria-hidden />}
            {isOneGroup ? "Розгрупувати" : "Згрупувати"}
          </Button>
        ) : null}
        {onCopy ? <Button type="button" variant="outline" onClick={onCopy} className="h-11 gap-2"><Copy className="h-4 w-4" aria-hidden />Копіювати</Button> : null}
        <Button type="button" variant="outline" onClick={onRemove} className="h-11 gap-2 text-rose-200"><Trash2 className="h-4 w-4" aria-hidden />{removeLabel}</Button>
        <Button type="button" variant="ghost" onClick={onClear} className={buttonCount % 2 === 0 ? "col-span-2 h-11 text-slate-300" : "h-11 text-slate-300"}>Зняти вибір</Button>
      </div>
    </ToolPanel>
  );
}
