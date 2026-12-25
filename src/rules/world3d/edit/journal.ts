import type { WorldDocument } from "../nodes";
import { applyStep, isSameValue, reverseStep, type WorldStep } from "./document";
import { mergeSettings } from "./draft-settings";

export type Journal = { past: readonly WorldStep[]; future: readonly WorldStep[] };
export const EMPTY_JOURNAL: Journal = { past: [], future: [] };
export const JOURNAL_LIMIT = 200;

export const recordStep = (journal: Journal, step: WorldStep): Journal => ({ past: [...journal.past, step].slice(-JOURNAL_LIMIT), future: [] });

/// blocked — вузли чи налаштування, які після цього кроку змінив інший майстер: чужу роботу скасування не чіпає.
export type JournalMove = { journal: Journal; document: WorldDocument; step: WorldStep | null; blocked: string[] };

export const undoStep = (journal: Journal, document: WorldDocument): JournalMove => moveJournal(journal, document, "past");
export const redoStep = (journal: Journal, document: WorldDocument): JournalMove => moveJournal(journal, document, "future");

function moveJournal(journal: Journal, document: WorldDocument, from: "past" | "future"): JournalMove {
  const recorded = from === "past" ? journal.past.at(-1) : journal.future[0];
  if (!recorded) return { journal, document, step: null, blocked: [] };
  const planned = from === "past" ? reverseStep(recorded) : recorded;
  const settings = planned.settings && mergeSettings(planned.settings.before, planned.settings.after, document.settings);
  const blocked = [...listBlocked(document, planned), ...(settings?.isConflict ? ["settings"] : [])];
  if (blocked.length) return { journal, document, step: null, blocked };
  /// Повертаємо лише поля й поверхи самого кроку: решту налаштувань за цей час міг змінити інший.
  const step = settings ? { ...planned, settings: { before: document.settings, after: settings.settings } } : planned;
  const moved: Journal = from === "past" ? { past: journal.past.slice(0, -1), future: [recorded, ...journal.future] } : { past: [...journal.past, recorded], future: journal.future.slice(1) };
  return { journal: moved, document: applyStep(document, step), step, blocked };
}

function listBlocked(document: WorldDocument, step: WorldStep): string[] {
  const current = new Map(document.nodes.map((node) => [node.id, node]));
  return step.changes.filter(({ id, before }) => !isSameValue(current.get(id) ?? null, before)).map(({ id }) => id);
}

/// Крок, який уже не можна безпечно повернути, прибирають свідомо, а не мовчки.
export const dropBlockedStep = (journal: Journal, from: "past" | "future"): Journal =>
  from === "past" ? { ...journal, past: journal.past.slice(0, -1) } : { ...journal, future: journal.future.slice(1) };
