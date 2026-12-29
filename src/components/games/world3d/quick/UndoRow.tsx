"use client";

import { Undo2 } from "lucide-react";
import { useStore } from "zustand";
import { listLiveThings } from "@/rules/world3d/combat/live-builds";
import type { WorldHudStore } from "../session/world-hud-store";
import type { QuickEdit } from "./quick-edit";

/// Унизу й тонким рядком: це назад до зробленого, а не дія, по яку відкрили панель.
export function UndoRow({ hud, edit }: { hud: WorldHudStore; edit: QuickEdit }) {
  const undoing = useStore(hud, (state) => state.quickUndo);
  const isBusy = useStore(hud, (state) => state.isBusy);
  const nodes = useStore(hud, (state) => state.nodes);
  const { order } = undoing ?? {};
  const placed = order?.kind === "live-remove" ? listLiveThings(nodes).find(({ liveId }) => liveId === order.liveId) : null;
  return (
    <div role="status">
      {undoing ? (
        <button type="button" disabled={isBusy} onClick={() => void edit.undo()} className="flex min-h-11 w-full items-center gap-2 border-t border-white/10 pt-1 text-left text-sm text-slate-400 outline-none hover:text-slate-200 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-arcane-300 disabled:opacity-60">
          <span className="min-w-0 flex-1">{placed ? `Поставлено: ${placed.name}` : undoing.text}</span>
          <Undo2 className="h-4 w-4 shrink-0" aria-hidden />
          <span className="shrink-0 text-arcane-200">Скасувати</span>
        </button>
      ) : null}
    </div>
  );
}
