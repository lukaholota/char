import { z } from "zod";
import type { ClipActs } from "./clip-acts";

const name = z.string().min(1).max(100).nullable();
const schema = z.strictObject({ idle: name, walk: name, attack: name, cast: name });

export function parseActs(raw: unknown): ClipActs | null {
  const parsed = schema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}
