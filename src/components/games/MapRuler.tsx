"use client";

import { useLiveRulers } from "@/lib/components/game/live-rulers";
import { useGameSessionStore, type RulerPreferences } from "@/lib/stores/gameSessionStore";
import { formatGridDistance, toViewPoint, type MapFrame, type SceneGrid } from "@/rules/game-grid";
import { measureRulerCells, type MapRuler } from "@/rules/map-ruler";
import { findElevationUnit, formatElevation } from "@/rules/token-elevation";
import type { GameSessionView } from "@/server/db/game-sessions";
import { MapLabel, MapSvg } from "./MapOverlay";
import { findMapAuthorName } from "./MapPings";
import { COUNTER_ZOOM } from "./MapTokenSlot";
import { SwitchRow, ToolPanel } from "./MapToolbar";
import { Hint } from "./MapToolPanels";

export function MapRulers({ view, frame, mine }: { view: GameSessionView; frame: MapFrame; mine: MapRuler | null }) {
  const shared = useLiveRulers();
  return (
    <>
      {Object.entries(shared).map(([userId, ruler]) => <RulerPath key={userId} ruler={ruler} frame={frame} author={findMapAuthorName(view, Number(userId))} />)}
      {mine ? <RulerPath ruler={mine} frame={frame} /> : null}
    </>
  );
}

function RulerPath({ ruler, frame, author }: { ruler: MapRuler; frame: MapFrame; author?: string }) {
  const viewPoints = ruler.points.map((point) => toViewPoint(point, frame.aspect));
  const path = viewPoints.map(({ x, y }) => `${x},${y}`).join(" ");
  const [beforeEnd, end] = viewPoints.slice(-2);
  const angle = (Math.atan2(end.y - beforeEnd.y, end.x - beforeEnd.x) * 180) / Math.PI;
  const tip = ruler.points[ruler.points.length - 1];
  const totals = measureRulerCells(ruler, frame).map((cells) => formatGridDistance(cells, frame.grid));
  return (
    <>
      <MapSvg aspect={frame.aspect} className="z-40">
        <polyline points={path} fill="none" vectorEffect="non-scaling-stroke" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" className="stroke-slate-950/60" />
        <polyline points={path} fill="none" vectorEffect="non-scaling-stroke" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="stroke-amber-200" />
      </MapSvg>
      <svg aria-hidden viewBox="0 0 16 16" className="pointer-events-none absolute z-40 h-4 w-4 overflow-visible" style={{ left: `${tip.x * 100}%`, top: `${tip.y * 100}%`, transform: `translate(-100%, -50%) rotate(${angle}deg) ${COUNTER_ZOOM}`, transformOrigin: "100% 50%" }}>
        <path d="M2 2 L16 8 L2 14 Z" strokeWidth={1.5} strokeLinejoin="round" className="fill-amber-200 stroke-slate-950/60" />
      </svg>
      {totals.map((total, index) => {
        const isEnd = index === totals.length - 1;
        return (
          <MapLabel key={index} at={ruler.points[index + 1]} className={isEnd ? "font-rpg-display text-amber-100" : "text-xs tabular-nums text-slate-300"}>
            {isEnd && author ? `${author} · ${total}` : total}
          </MapLabel>
        );
      })}
    </>
  );
}

type RulerPanelProps = { frame: MapFrame | null; ruler: MapRuler | null; isGm: boolean; onClose: () => void };

export function RulerPanel({ frame, ruler, isGm, onClose }: RulerPanelProps) {
  const total = frame && ruler ? measureRulerCells(ruler, frame).at(-1) : undefined;
  const aside = frame && total !== undefined ? <output aria-live="polite" className="font-rpg-display text-lg tabular-nums text-amber-100">{formatGridDistance(total, frame.grid)}</output> : null;
  return (
    <ToolPanel title="Лінійка" onClose={onClose} aside={aside}>
      {frame ? <><RulerSettings />{ruler?.heights ? <Hint>{describeRulerHeights(ruler.heights, frame.grid)}</Hint> : null}</> : <Hint>{isGm ? "Щоб міряти відстань, задайте сітку: інструмент «Сітка»." : "Майстер ще не задав масштаб мапи — міряти поки нічим."}</Hint>}
    </ToolPanel>
  );
}

const describeRulerHeights = (heights: number[], grid: SceneGrid) => `Висота точок: ${heights.map((feet) => formatElevation(feet, grid)).join(" → ")} ${findElevationUnit(grid)}.`;

function RulerSettings() {
  const ruler = useGameSessionStore((state) => state.ruler);
  const change = (changes: Partial<RulerPreferences>) => useGameSessionStore.getState().setViewPreferences({ ruler: { ...ruler, ...changes } });
  return (
    <>
      <Hint>Ведіть від точки до точки. Поворот: права кнопка миші, не відпускаючи лівої, або затримайте палець на місці.</Hint>
      <SwitchRow label="Привʼязувати до центру клітинки" isChecked={ruler.isSnapped} onChange={(isSnapped) => change({ isSnapped })} />
      <SwitchRow label="З урахуванням висоти" isChecked={ruler.isHeightCounted ?? false} onChange={(isHeightCounted) => change({ isHeightCounted })} />
      <SwitchRow label="Показувати всім на сцені" isChecked={ruler.isShared} onChange={(isShared) => change({ isShared })} />
      <SwitchRow label="Лишати, доки не натисну на мапу" isChecked={ruler.isKept} onChange={(isKept) => change({ isKept })} />
    </>
  );
}
