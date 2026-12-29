import { z } from "zod";
import { rowNumber } from "../row-number";

/// Збережена чернетка з назвою майстра: гравці її не бачать.
export type WorldSave = { id: number; label: string; createdAt: string };
export type WorldSaveList = { saves: WorldSave[]; isUnavailable?: true };
export type WorldSaveReply = { ok: true; saves: WorldSave[] } | { ok: false; reason: "conflict" | "forbidden" | "invalid"; message: string };

export const SAVE_LIMITS = { perWorld: 12, label: 60 } as const;

const saveLabel = z.string().trim().min(1).max(SAVE_LIMITS.label).regex(/^\P{Cc}+$/u);
const saveCommand = z.union([
  z.strictObject({ draftRevision: rowNumber, label: saveLabel }),
  z.strictObject({ draftRevision: rowNumber, restore: rowNumber }),
  z.strictObject({ remove: rowNumber }),
]);
export type SaveCommand = z.infer<typeof saveCommand>;
export const parseSaveCommand = (raw: unknown): SaveCommand | null => saveCommand.safeParse(raw).data ?? null;
