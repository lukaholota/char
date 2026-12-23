"use client";

import { useEffect } from "react";
import { LIVE_RULER_REPEAT_MS } from "@/lib/components/game/live-rulers";
import { useGameSessionStore } from "@/lib/stores/gameSessionStore";
import { snapToGrid, type MapFrame } from "@/rules/game-grid";
import type { TokenPosition } from "@/rules/game-map";
import { findObjectHeight } from "@/rules/game-objects";
import { findHeightAt, MAX_RULER_POINTS, type MapRuler } from "@/rules/map-ruler";
import type { PlacedToken } from "./MapTokenSlot";
import { useLiveSender } from "./use-live-sender";
import type { MapObjects } from "./use-map-objects";
import { clampShare } from "./use-map-tools";
import type { MapGesture, MapPoint } from "./use-map-viewport";

const SLOP_PX = 6;
const HOLD_FOR_NODE_MS = 500;

type RulerToolOptions = { drawn: MapRuler | null; draw: (ruler: MapRuler | null) => void; toShare: (point: MapPoint) => TokenPosition | null; frame: MapFrame | null; findHeight: (at: TokenPosition) => number };
/// Висоту беремо там, куди показали, а не в центрі клітинки, до якого точка прилипла.
type RulerNode = { at: TokenPosition; heightFeet: number };

export function useRulerGesture({ drawn, draw, toShare, frame, findHeight }: RulerToolOptions) {
  const { isSnapped, isKept, isHeightCounted } = useGameSessionStore((state) => state.ruler);
  const toPoint = (point: MapPoint): RulerNode | null => {
    const shown = toShare(point);
    if (!shown) return null;
    const at = clampShare(shown);
    return { at: frame && isSnapped ? snapToGrid(at, frame) : at, heightFeet: isHeightCounted ? findHeight(at) : 0 };
  };
  const show = (nodes: RulerNode[]) => draw(nodes.length > 1 ? { points: nodes.map(({ at }) => at), isSnapped, ...(isHeightCounted ? { heights: nodes.map(({ heightFeet }) => heightFeet) } : {}) } : null);
  return frame ? buildRulerGesture({ toPoint, show, finish: (points) => show(isKept ? points : []), restore: () => draw(drawn) }) : null;
}

type RulerGestureHandlers = { toPoint: (point: MapPoint) => RulerNode | null; show: (points: RulerNode[]) => void; finish: (points: RulerNode[]) => void; restore: () => void };

/// Вузол ставить права кнопка миші, поки ліва натиснута, або палець, що затримався на місці.
/// Дотик без руху лишає саму першу точку — так лінійка зникає.
function buildRulerGesture({ toPoint, show, finish, restore }: RulerGestureHandlers): MapGesture {
  let nodes: RulerNode[] = [];
  let lastNode: MapPoint | null = null;
  let restedAt: MapPoint | null = null;
  let holdTimer: ReturnType<typeof setTimeout> | undefined;
  const collectPoints = (point: MapPoint) => {
    const at = lastNode && isFar(lastNode, point) ? toPoint(point) : null;
    return at ? [...nodes, at] : nodes;
  };
  const addNode = (point: MapPoint) => {
    const points = collectPoints(point);
    if (points.length === nodes.length || points.length >= MAX_RULER_POINTS) return;
    nodes = points;
    lastNode = point;
  };
  const waitForHold = (point: MapPoint) => {
    if (!point.isTouch || (restedAt && !isFar(restedAt, point))) return;
    restedAt = point;
    clearTimeout(holdTimer);
    holdTimer = setTimeout(() => addNode(point), HOLD_FOR_NODE_MS);
  };
  return {
    start: (point) => {
      const at = toPoint(point);
      nodes = at ? [at] : [];
      lastNode = restedAt = point;
    },
    move: (point) => {
      show(collectPoints(point));
      waitForHold(point);
    },
    addNode,
    end: (point) => {
      clearTimeout(holdTimer);
      finish(collectPoints(point));
    },
    cancel: () => {
      clearTimeout(holdTimer);
      restore();
    },
  };
}

const isFar = (a: MapPoint, b: MapPoint) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) >= SLOP_PX;

export function useShareRuler(sessionId: number, drawn: MapRuler | null) {
  const ruler = useGameSessionStore((state) => state.ruler.isShared) ? drawn : null;
  const send = useLiveSender(`/api/game-sessions/${sessionId}/ruler`);
  const isShown = ruler !== null;
  useEffect(() => {
    if (!ruler) return;
    const body = JSON.stringify(ruler);
    send(body);
    const repeat = setInterval(() => send(body), LIVE_RULER_REPEAT_MS);
    return () => clearInterval(repeat);
  }, [ruler, send]);
  useEffect(() => (isShown ? () => send("null") : undefined), [isShown, send]);
}

export function findBoardHeight(at: TokenPosition, tokens: PlacedToken[], objects: MapObjects, frame: MapFrame): number {
  const shown = objects.shown.map((object) => ({ at: objects.findShownAt(object), widthShare: objects.findWidthShare(object), aspect: object.aspect / object.heightScale, rotation: object.rotation, heightFeet: findObjectHeight(object) }));
  return findHeightAt(at, tokens, shown, frame);
}
