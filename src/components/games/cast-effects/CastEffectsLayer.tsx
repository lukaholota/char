"use client";

import { useEffect, useRef, type RefObject } from "react";
import { useGameSessionLiveStore } from "@/lib/components/game/game-session-live-store";
import type { GameRollEventView } from "@/server/db/game-roll-events";
import type { CastStage, StageScene } from "./cast-stage";

type Props = Omit<StageScene, "board" | "viewport"> & { boardRef: RefObject<HTMLElement | null>; viewportRef: RefObject<HTMLElement | null> };

/// Після обриву звʼязку події приходять гуртом: їх видно в журналі, а не на мапі.
const MOST_AT_ONCE = 6;

/// Анімації заклять на пласкій мапі. Малювальник і реєстр заклять завантажуються з першим закляттям.
export function CastEffectsLayer({ boardRef, viewportRef, ...scene }: Props) {
  const groundRef = useRef<HTMLDivElement>(null), airRef = useRef<HTMLDivElement>(null), topRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef(scene), stageRef = useRef<CastStage | null>(null);
  const { id: sessionId, viewedSceneId } = scene.view;

  useEffect(() => {
    sceneRef.current = scene;
    stageRef.current?.noticeMoves();
  });

  useEffect(() => {
    let isOpen = true, lastSeq = findNewestSeq();
    const readScene = (): StageScene | null => (boardRef.current && viewportRef.current ? { ...sceneRef.current, board: boardRef.current, viewport: viewportRef.current } : null);
    /// Відкриваємо одразу, а не з першим кастом: інакше перше заклинання звучить глухим ударом, поки кліпи в дорозі.
    const soundsReady = import("../world3d/sound/flat-cast-sounds").then(({ openCastSounds }) => openCastSounds(), () => null);
    const openStage = async () => {
      const [{ openCastStage }, sounds] = await Promise.all([import("./cast-stage"), soundsReady]);
      const [ground, air, top] = [groundRef.current, airRef.current, topRef.current];
      if (isOpen && ground && air && top) stageRef.current ??= openCastStage({ ground, air, top }, readScene, sounds);
      return isOpen ? stageRef.current : null;
    };
    const stopListening = useGameSessionLiveStore.subscribe(({ events, liveFromSeq, sessionId: liveSessionId }, before) => {
      if (events === before.events || liveSessionId !== sessionId) return;
      const fresh = events.filter(({ seq }) => seq > lastSeq);
      lastSeq = Math.max(lastSeq, events.at(-1)?.seq ?? 0);
      fresh.forEach(({ cancelsSeq }) => cancelsSeq && stageRef.current?.cancel(cancelsSeq));
      const casts = fresh.filter((event) => isSpellHere(event, viewedSceneId));
      if (!casts.length || liveFromSeq === null || fresh.length > MOST_AT_ONCE || document.hidden) return;
      void openStage().then((stage) => casts.forEach((event) => stage?.play(event, events)), () => undefined);
    });
    return () => {
      isOpen = false;
      void soundsReady.then((sounds) => sounds?.close());
      stopListening();
      stageRef.current?.close();
      stageRef.current = null;
    };
  }, [boardRef, viewportRef, sessionId, viewedSceneId]);

  return (
    <>
      <div ref={groundRef} aria-hidden className="pointer-events-none absolute inset-0" />
      <div ref={airRef} aria-hidden className="pointer-events-none absolute inset-0 z-[19]" />
      <div ref={topRef} aria-hidden className="pointer-events-none absolute inset-0 z-[39]" />
    </>
  );
}

function findNewestSeq(): number {
  const { events, liveFromSeq } = useGameSessionLiveStore.getState();
  return Math.max(events.at(-1)?.seq ?? 0, liveFromSeq ?? 0);
}

const isSpellHere = ({ roll }: GameRollEventView, sceneId: number | null) => Boolean(roll?.worldCue?.spell) && roll?.worldCue?.sceneId === sceneId;
