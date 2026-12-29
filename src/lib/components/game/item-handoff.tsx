"use client";

import type { ReactNode } from "react";
import { create } from "zustand";
import type { Handoff, HandoffItem } from "@/lib/logic/sheet-item-handoff";

type Subject = HandoffItem & { persId: number; onDone: () => void };
/// Відкритий 3D-світ дає листу дії, яким потрібна сцена: покласти річ на землю чи передати героєві поруч. Без нього лист їх не показує.
export const useItemHandoffStore = create<{ findActions: ((subject: Subject) => ReactNode) | null }>(() => ({ findActions: null }));

export function ItemHandoff({ handoff, persId, onDone }: { handoff: Handoff | null; persId: number; onDone: () => void }) {
  const findActions = useItemHandoffStore((state) => state.findActions);
  if (!findActions || !handoff) return null;
  if ("partOf" in handoff) return <p className="text-sm text-slate-300">Передати чи покласти це можна разом із предметом «{handoff.partOf}».</p>;
  return findActions({ ...handoff, persId, onDone });
}
