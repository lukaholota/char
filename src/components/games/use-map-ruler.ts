"use client";

import { useEffect } from "react";
import { LIVE_RULER_REPEAT_MS } from "@/lib/components/game/live-rulers";
import { useGameSessionStore } from "@/lib/stores/gameSessionStore";
import { snapToGrid, type MapFrame } from "@/rules/game-grid";
import type { TokenPosition } from "@/rules/game-map";
import { MAX_RULER_POINTS, type MapRuler } from "@/rules/map-ruler";
import { useLiveSender } from "./use-live-sender";
import { clampShare } from "./use-map-tools";
import type { MapGesture, MapPoint } from "./use-map-viewport";

const SLOP_PX = 6;
const HOLD_FOR_NODE_MS = 500;

type RulerToolOptions = { drawn: MapRuler | null; draw: (ruler: MapRuler | null) => void; toShare: (point: MapPoint) => TokenPosition | null; frame: MapFrame | null };

export function useRulerGesture({ drawn, draw, toShare, frame }: RulerToolOptions) {
  const { isSnapped, isKept } = useGameSessionStore((state) => state.ruler);
  const toPoint = (point: MapPoint) => {
    const at = toShare(point);
    return at && frame && isSnapped ? snapToGrid(clampShare(at), frame) : at && clampShare(at);
  };
  const show = (points: TokenPosition[]) => draw(points.length > 1 ? { points, isSnapped } : null);
  return frame ? buildRulerGesture({ toPoint, show, finish: (points) => show(isKept ? points : []), restore: () => draw(drawn) }) : null;
}

type RulerGestureHandlers = { toPoint: (point: MapPoint) => TokenPosition | null; show: (points: TokenPosition[]) => void; finish: (points: TokenPosition[]) => void; restore: () => void };

/// Вузол ставить права кнопка миші, поки ліва натиснута, або палець, що затримався на місці.
/// Дотик без руху лишає саму першу точку — так лінійка зникає.
function buildRulerGesture({ toPoint, show, finish, restore }: RulerGestureHandlers): MapGesture {
  let nodes: TokenPosition[] = [];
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
