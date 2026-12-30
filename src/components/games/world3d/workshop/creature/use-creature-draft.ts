import { useEffect, useState } from "react";
import { checkRecipe, type CreatureRecipe } from "@/rules/world3d/creatures/creature-recipe";
import { isSameCreature } from "@/rules/world3d/workshop/creature-look";
import { endStroke, recordLook, redoLook, startHistory, undoLook, type LookHistory } from "@/rules/world3d/workshop/look-history";
import { readJson, writeJson, type UserId } from "../look-shelf";

const buildDraftKey = (userId: UserId, creatureId: number) => userId && `creature-look:unsaved:${userId}:${creatureId}`;

function readDraft(userId: UserId, creatureId: number): CreatureRecipe | null {
  const check = checkRecipe(readJson(buildDraftKey(userId, creatureId)));
  return check.isReady ? check.recipe : null;
}

/// Чернетка живе на пристрої майстра, доки її не застосують. base — те, що вже на полі або в бестіарії; немає ні того, ні того — тіло ще не вибране.
export function useCreatureDraft(userId: UserId, creatureId: number, base: CreatureRecipe | null) {
  const [history, setHistory] = useState(() => startHistory(readDraft(userId, creatureId) ?? base));
  const baseKey = JSON.stringify(base);
  /// Вигляд змінив інший майстер, а тут ще нічого не чіпали: показуємо новий.
  useEffect(() => {
    if (!readDraft(userId, creatureId)) setHistory((known) => (known.past.length ? known : startHistory(base)));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- base щоразу новий обʼєкт, порівнюємо за вмістом
  }, [baseKey, userId, creatureId]);
  const move = (next: LookHistory<CreatureRecipe | null>) => {
    setHistory(next);
    if (next.now !== history.now) writeJson(buildDraftKey(userId, creatureId), isSameCreature(next.now, base) ? null : next.now);
  };
  return {
    now: history.now, canUndo: history.past.length > 0, canRedo: history.future.length > 0,
    change: (look: CreatureRecipe, tag?: string) => isSameCreature(look, history.now) || move(recordLook(history, look, tag ?? null)),
    settle: () => move(endStroke(history)), undo: () => move(undoLook(history)), redo: () => move(redoLook(history)),
    forget: () => void writeJson(buildDraftKey(userId, creatureId), null),
  };
}
