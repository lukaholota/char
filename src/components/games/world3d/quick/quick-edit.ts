import { findLiveId, readLiveId, type LiveThing, type PassageGoal } from "@/rules/world3d/combat/live-builds";
import type { WorldNode } from "@/rules/world3d/nodes";
import type { Vec3Mm } from "@/rules/world3d/units";
import type { WorldHudStore } from "../session/world-hud-store";
import type { WorldHands } from "../session/world-hands";
import type { WorldOrder } from "../session/world-sync";

type Undoing = { text: string; order: WorldOrder | ((commandId: string) => WorldOrder) };
export type QuickEdit = ReturnType<typeof createQuickEdit>;

/// Наказ пам'ятає свій номер, доки не дійде: повтор після загубленої відповіді другої барикади не ставить.
export function createQuickEdit({ hands, hud }: { hands: Pick<WorldHands, "send">; hud: WorldHudStore }) {
  let sent: { body: string; commandId: string } | null = null;
  const change = async (order: WorldOrder, undoing: Undoing | null): Promise<boolean> => {
    const body = JSON.stringify(order);
    if (sent?.body !== body) sent = { body, commandId: crypto.randomUUID() };
    const { commandId } = sent;
    if (!(await hands.send(order, () => void change(order, undoing), commandId))) return false;
    sent = null;
    hud.setState({ quickUndo: undoing && { text: undoing.text, order: typeof undoing.order === "function" ? undoing.order(commandId) : undoing.order } });
    return true;
  };
  const undo = async () => {
    const { quickUndo } = hud.getState();
    if (quickUndo) await change(quickUndo.order, null);
  };
  return { change, undo };
}

export const buildRemoval = (commandId: string): WorldOrder => ({ kind: "live-remove", liveId: findLiveId(commandId) });
export const buildReturn = (thing: LiveThing): WorldOrder =>
  thing.build === "passage" ? buildPassage(thing.at, thing.to) : { kind: "live-place", build: thing.build, at: [...thing.at], yaw: thing.yaw };
export const buildPassage = (at: Vec3Mm, to: PassageGoal): WorldOrder => ({ kind: "live-passage", at: [...at], to: "scene" in to ? to : { at: [...to.at] } });

export type GroupRow = { group: string | null; count: number; isHidden: boolean };
/// Поставлене посеред гри має власні рядки; тут лише групи самого світу.
export function listGroupRows(nodes: readonly WorldNode[], hidden: readonly { group: string | null; count: number }[], live: readonly LiveThing[]): GroupRow[] {
  const own = new Set(live.map(({ liveId }) => liveId));
  const counts = new Map<string, number>();
  for (const { id, group } of nodes) if (group && !own.has(readLiveId(id) ?? "")) counts.set(group, (counts.get(group) ?? 0) + 1);
  const shown = [...counts].map(([group, count]) => ({ group, count, isHidden: false }));
  return [...hidden.map((row) => ({ ...row, isHidden: true })), ...shown.sort((one, other) => one.group.localeCompare(other.group, "uk"))];
}
