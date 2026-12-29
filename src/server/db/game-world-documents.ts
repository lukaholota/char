import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { DEFAULT_WORLD_SETTINGS, EMPTY_RUNTIME, type WorldDocument, type WorldNode, type WorldRuntime, type WorldSettings } from "@/rules/world3d/nodes";
import { splitHidden, type PlayedWorld } from "@/rules/world3d/combat/hidden-groups";
import { projectWorldForPlayer } from "@/rules/world3d/projection";
import { buildWorldSpace, type WorldSpace } from "@/rules/world3d/space";

export type WorldRow = { id: number; publishedRevision: number; runtimeRevision: number; runtime: Prisma.JsonValue; scene: { mapImageKey: string | null } };
type PublishedWorld = Pick<WorldRow, "id" | "publishedRevision">;
export type ShownWorld = { document: WorldDocument; runtime: WorldRuntime; geometryKey: string };

// shortcut: кеш живе в процесі й тримає кілька останніх світів; blue/green-слоти гріють його окремо, зайва пам'ять обмежена розміром.
const CACHED_WORLDS = 12;
const documents = new Map<string, Promise<WorldDocument>>();
const projections = new Map<string, ShownWorld>();
const spaces = new Map<string, WorldSpace>();

/// Json у базі пише лише цей застосунок після parseWorldNode/parseWorldSettings.
export const toJson = (value: unknown) => value as Prisma.InputJsonValue;
export const readWorldNode = (doc: Prisma.JsonValue) => doc as unknown as WorldNode;
export const readWorldNodes = (docs: Prisma.JsonValue) => docs as unknown as WorldNode[];
export const readWorldSettings = (stored: Prisma.JsonValue | null) => ({ ...DEFAULT_WORLD_SETTINGS, ...(stored as object | null) }) as WorldSettings;
export const readWorldRuntime = (stored: Prisma.JsonValue) => ({ ...EMPTY_RUNTIME, ...(stored as object | null) }) as WorldRuntime;

export function loadPublishedWorld(world: PublishedWorld): Promise<WorldDocument> {
  return remember(documents, `${world.id}:${world.publishedRevision}`, () => {
    const loading = fetchPublishedWorld(world);
    loading.catch(() => documents.delete(`${world.id}:${world.publishedRevision}`));
    return loading;
  });
}

/// Опублікована версія — один незмінний рядок: налаштування й вузли завжди з тієї самої публікації.
async function fetchPublishedWorld({ id: worldId, publishedRevision }: PublishedWorld): Promise<WorldDocument> {
  const version = await prisma.gameWorldVersion.findUniqueOrThrow({ where: { worldId_publishedRevision: { worldId, publishedRevision } }, select: { settings: true, nodes: true } });
  /// Порядок вузлів входить у ключ геометрії: без нього сама публікація видала б гравцеві, що змінилося щось таємне.
  const nodes = readWorldNodes(version.nodes).sort((one, other) => (one.id < other.id ? -1 : 1));
  return { settings: readWorldSettings(version.settings), nodes };
}

/// Єдине місце, де сервер бере світ для гри: сховані майстром групи звідси виходять окремо й ні в які правила не потрапляють.
export const loadPlayedWorld = async (world: WorldRow): Promise<PlayedWorld> =>
  splitHidden(await loadPublishedWorld(world), readWorldRuntime(world.runtime));

/// Ключ геометрії рахується з того, що глядачеві дозволено бачити: зміна таємного вузла його не зрушить.
export function showWorld(world: WorldRow, { settings, nodes }: PlayedWorld, isGm: boolean): ShownWorld {
  const runtime = readWorldRuntime(world.runtime);
  const document = { settings, nodes };
  if (isGm) return { document, runtime, geometryKey: remember(projections, `${world.id}:${world.publishedRevision}:gm:${digest(runtime.hidden ?? null)}`, () => ({ document, runtime, geometryKey: digest(document) })).geometryKey };
  return remember(projections, `${world.id}:${world.publishedRevision}:${digest(runtime)}`, () => {
    const shown = projectWorldForPlayer(document, runtime);
    return { ...shown, geometryKey: digest(shown.document) };
  });
}

/// Ключ — сама показана геометрія, тож простір майстра з таємними стінами ніколи не дістанеться гравцеві.
export const loadShownSpace = ({ document, runtime, geometryKey }: ShownWorld): WorldSpace =>
  remember(spaces, `${geometryKey}:${digest([runtime.openings, runtime.curtains])}`, () => buildWorldSpace(document.nodes, runtime));

export const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("base64url").slice(0, 24);

export function remember<Value>(cache: Map<string, Value>, key: string, build: () => Value, limit = CACHED_WORLDS): Value {
  const known = cache.get(key);
  const value = known ?? build();
  cache.delete(key);
  cache.set(key, value);
  if (cache.size > limit) cache.delete(cache.keys().next().value as string);
  return value;
}
