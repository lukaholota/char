import { isRecord } from "./abilities";

export type CreatureResource = { id: string; name: string; remaining: number; max: number };
export type CreatureResourceChange = { kind: "add"; id: string; name: string; max: number } | { kind: "step"; id: string; step: -1 | 1 } | { kind: "remove"; id: string };

export const CREATURE_RESOURCE_LIMITS = { count: 20, name: 60, max: 999 };

export function parseCreatureResourceChange(raw: unknown): CreatureResourceChange | null {
  if (!isRecord(raw) || typeof raw.id !== "string" || !/^[0-9a-f-]{36}$/i.test(raw.id)) return null;
  const { id } = raw;
  if (raw.kind === "remove") return { kind: "remove", id };
  if (raw.kind === "step" && (raw.step === 1 || raw.step === -1)) return { kind: "step", id, step: raw.step };
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  if (raw.kind !== "add" || !name || name.length > CREATURE_RESOURCE_LIMITS.name || typeof raw.max !== "number" || !Number.isInteger(raw.max) || raw.max < 1 || raw.max > CREATURE_RESOURCE_LIMITS.max) return null;
  return { kind: "add", id, name, max: raw.max };
}

export function readCreatureResources(raw: unknown): CreatureResource[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, CREATURE_RESOURCE_LIMITS.count).flatMap((resource) => {
    if (!isRecord(resource)) return [];
    const entry = parseCreatureResourceChange({ ...resource, kind: "add" });
    if (entry?.kind !== "add" || typeof resource.remaining !== "number" || !Number.isInteger(resource.remaining)) return [];
    return [{ id: entry.id, name: entry.name, max: entry.max, remaining: Math.max(0, Math.min(entry.max, resource.remaining)) }];
  });
}

export function changeCreatureResources(resources: CreatureResource[], change: CreatureResourceChange): CreatureResource[] {
  if (change.kind === "add") {
    if (resources.length >= CREATURE_RESOURCE_LIMITS.count || resources.some((entry) => entry.id === change.id)) return resources;
    return [...resources, { id: change.id, name: change.name, max: change.max, remaining: change.max }];
  }
  if (change.kind === "remove") return resources.filter((entry) => entry.id !== change.id);
  return resources.map((entry) => entry.id === change.id ? { ...entry, remaining: Math.max(0, Math.min(entry.max, entry.remaining + change.step)) } : entry);
}
