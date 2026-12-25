import { z } from "zod";
import { parseVolume } from "./cue";
import { rowNumber } from "./row-number";
import type { SpellVolume } from "./volumes";

const volume = z.unknown().transform((value, context): SpellVolume => {
  const parsed = parseVolume(value);
  if (parsed) return parsed;
  context.addIssue({ code: "custom", message: "invalid volume" });
  return z.NEVER;
});

/// rollKey — ключ події журналу, з якої постала зона: скасований кидок прибирає і її.
export const zoneCasting = { spell: z.string().min(1).max(80), volume, rollKey: z.uuid().nullable(), choice: z.string().max(40).optional() };
export const zoneRemoval = { zoneId: rowNumber };
export const zoneMoving = { zoneId: rowNumber };
export const zoneShowing = { zoneId: rowNumber, isShown: z.boolean() };
