"use client";

import { useEffect, useRef, type RefObject } from "react";
import type { TokenPosition } from "@/rules/game-map";
import type { GameSessionMemberView } from "@/server/db/game-sessions";
import type { SceneAura, ZoneScene, ZoneStage } from "./zone-stage";

type Props = Omit<ZoneScene, "board" | "viewport" | "auras"> & {
  members: readonly GameSessionMemberView[];
  heroes: readonly { persId?: number; position: TokenPosition }[];
  boardRef: RefObject<HTMLElement | null>;
  viewportRef: RefObject<HTMLElement | null>;
};

function findAuras(members: Props["members"], heroes: Props["heroes"]): SceneAura[] {
  return heroes.flatMap(({ persId, position }) => {
    const member = members.find((each) => each.persId === persId);
    return member?.lasting && member.lifeState.kind === "up" ? [{ ...member.lasting, position }] : [];
  });
}

/// Зони заклять і аури на пласкій мапі. Малювальник завантажується з першою з них.
export function ZoneEffectsLayer({ members, heroes, boardRef, viewportRef, ...props }: Props) {
  const scene = { ...props, auras: findAuras(members, heroes) };
  const groundRef = useRef<HTMLDivElement>(null), airRef = useRef<HTMLDivElement>(null), topRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef(scene), stageRef = useRef<ZoneStage | null>(null);
  const hasZones = scene.auras.length > 0 || scene.areas.some((area) => area.zone);

  useEffect(() => {
    sceneRef.current = scene;
    stageRef.current?.sync();
  });

  useEffect(() => {
    if (!hasZones) return;
    let isOpen = true;
    const readScene = (): ZoneScene | null => (boardRef.current && viewportRef.current ? { ...sceneRef.current, board: boardRef.current, viewport: viewportRef.current } : null);
    void import("./zone-stage").then(({ openZoneStage }) => {
      const [ground, air, top] = [groundRef.current, airRef.current, topRef.current];
      if (!isOpen || !ground || !air || !top) return;
      stageRef.current = openZoneStage({ ground, air, top }, readScene);
      stageRef.current.sync();
    }, () => undefined);
    return () => {
      isOpen = false;
      stageRef.current?.close();
      stageRef.current = null;
    };
  }, [boardRef, viewportRef, hasZones]);

  return (
    <>
      <div ref={groundRef} aria-hidden className="pointer-events-none absolute inset-0" />
      <div ref={airRef} aria-hidden className="pointer-events-none absolute inset-0 z-[19]" />
      <div ref={topRef} aria-hidden className="pointer-events-none absolute inset-0 z-[39]" />
    </>
  );
}
