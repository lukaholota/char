"use client";

import { createContext, type ReactNode } from "react";
import { useStore } from "zustand";
import { cn } from "@/lib/utils";
import type { WorldHudStore } from "./world3d/session/world-hud-store";

/// Відкритий 3D-світ над собою має портрети: дотик вибирає учасника у світі, веде до нього камеру й показує його картку збоку.
export type WorldPortraits = { hud: WorldHudStore; canPlace: boolean; findHeroKey: (persId: number) => string; open: (actorKey: string) => void };
export const WorldPortraitsContext = createContext<WorldPortraits | null>(null);

type Props = { portraits: WorldPortraits; actorKey: string; name: string; children: ReactNode };

export function WorldPortraitButton({ portraits: { hud, canPlace, open }, actorKey, name, children }: Props) {
  const isSelected = useStore(hud, (state) => state.selectedKey === actorKey);
  const isPlaced = useStore(hud, (state) => state.actors.some(({ key }) => key === actorKey));
  const isPlacing = useStore(hud, (state) => state.placingKey === actorKey);
  const label = isPlaced ? `Вибрати «${name}»` : canPlace ? `Поставити «${name}» на сцену` : `«${name}» зараз не на сцені`;
  return (
    <button type="button" aria-pressed={isSelected || isPlacing} aria-label={label} title={label} onClick={() => open(actorKey)} className={cn("group relative block w-full rounded-xl text-left outline-none focus-visible:ring-2 focus-visible:ring-arcane-300", (isSelected || isPlacing) && "ring-2 ring-white/80 ring-offset-2 ring-offset-slate-950")}>
      <span className={cn("block", !isPlaced && !isPlacing && "opacity-50 group-hover:opacity-80")}>{children}</span>
      {!isPlaced && !isPlacing && canPlace ? <span aria-hidden className="absolute inset-x-0 top-0 rounded-md bg-slate-950/90 text-center text-xs text-slate-100">Поставити</span> : null}
    </button>
  );
}
