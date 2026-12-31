"use client";

import { useEffect, useRef } from "react";
import type { SceneDrawingView } from "@/rules/game-drawings";
import { runEffectsCanvas } from "./effects-canvas";

export function MapEffectsCanvas({ drawings, aspect, isClipped }: { drawings: SceneDrawingView[]; aspect: number; isClipped: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const running = useRef<ReturnType<typeof runEffectsCanvas>>(null);
  useEffect(() => {
    running.current = canvasRef.current && runEffectsCanvas(canvasRef.current);
    return () => running.current?.stop();
  }, []);
  useEffect(() => running.current?.show(drawings, aspect, isClipped));
  return <canvas ref={canvasRef} data-map-effects className="pointer-events-none absolute max-w-none" />;
}
