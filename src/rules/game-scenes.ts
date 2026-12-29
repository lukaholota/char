import { MAP_LIBRARY_KEY_PREFIX, type LibraryMap } from "@/lib/refs/map-library";
import { isWorldTemplate, type WorldTemplate } from "@/rules/world3d/template-names";

export const GAME_SCENE_LIMITS = { perRoom: 100, name: 60 } as const;

/// hasMap — пласка мапа з токенами: картинка на землі 3D-світу нею не є.
export type GameSceneListItem = { id: number; name: string; folder: string; hasMap: boolean; isWorld: boolean; isActive: boolean };

export function parseSceneName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.replace(/\s+/g, " ").trim();
  return name && name.length <= GAME_SCENE_LIMITS.name ? name : null;
}

export function parseSceneFolder(raw: unknown): string {
  return typeof raw === "string" ? raw.replace(/\s+/g, " ").trim().slice(0, GAME_SCENE_LIMITS.name) : "";
}

export type SceneFolder = { name: string; scenes: GameSceneListItem[] };

/// Сцени без папки — перші; назва папки теж підходить для пошуку, тоді видно всі її сцени.
export function groupScenesByFolder(scenes: readonly GameSceneListItem[], query = ""): SceneFolder[] {
  const needle = query.trim().toLowerCase();
  const found = scenes.filter((scene) => `${scene.name}\n${scene.folder}`.toLowerCase().includes(needle));
  return listSceneFolders(found).map((name) => ({ name, scenes: found.filter((scene) => scene.folder === name) }));
}

export function listSceneFolders(scenes: readonly GameSceneListItem[]): string[] {
  return [...new Set(scenes.map((scene) => scene.folder))].sort((one, other) => one.localeCompare(other, "uk"));
}

/// Майстер бачить сцену, яку відкрив, гравець — ту, куди майстер поставив його героя; без окремої сцени — активну.
export function findViewedSceneId(viewer: { activeSceneId: number | null; openSceneId: number | null }): number | null {
  return viewer.openSceneId ?? viewer.activeSceneId;
}

/// Сцена героя — та, яку бачить його гравець. Майстер гортає сцени без своїх персонажів: вони там, де всі.
export function findHeroSceneId(owner: { role: string; openSceneId: number | null }, activeSceneId: number | null): number | null {
  return owner.role === "GM" ? activeSceneId : findViewedSceneId({ activeSceneId, openSceneId: owner.openSceneId });
}

export function buildSceneListItems(scenes: readonly { id: number; name: string; folder: string; mapImageKey: string | null; world: unknown }[], activeSceneId: number | null): GameSceneListItem[] {
  return scenes.map((scene) => ({ id: scene.id, name: scene.name, folder: scene.folder, hasMap: scene.mapImageKey !== null && scene.world === null, isWorld: scene.world !== null, isActive: scene.id === activeSceneId }));
}

export function findLibraryMap(slug: unknown, catalog: readonly LibraryMap[]): LibraryMap | null {
  return typeof slug === "string" ? (catalog.find((entry) => entry.slug === slug) ?? null) : null;
}

export function filterLibraryMaps(catalog: readonly LibraryMap[], query: string, pack: string | null): LibraryMap[] {
  const needle = query.trim().toLowerCase();
  return catalog.filter(
    (entry) => (pack === null || entry.pack === pack) && (needle === "" || entry.name.toLowerCase().includes(needle) || entry.originalName.toLowerCase().includes(needle)),
  );
}

const QUICK_LIBRARY_SLUGS = ["a-fork-in-the-road", "camp-and-inn", "cavern", "heart-of-the-dungeon", "castle-ruins"];
const QUICK_LIBRARY_SIZE = QUICK_LIBRARY_SLUGS.length;

/// Перші мапи в діалозі сцени — типові локації; якщо їх немає в каталозі, добираємо з початку.
export function findQuickLibraryMaps(catalog: readonly LibraryMap[]): LibraryMap[] {
  const picked = QUICK_LIBRARY_SLUGS.flatMap((slug) => catalog.find((entry) => entry.slug === slug) ?? []);
  const rest = catalog.filter((entry) => !picked.includes(entry));
  return [...picked, ...rest].slice(0, QUICK_LIBRARY_SIZE);
}

/// Назву мапи підставляємо, лише поки майстер не ввів свою.
export function findAutoSceneName(currentName: string, lastAutoName: string | null, mapName: string): string | null {
  const isUntouched = currentName.trim() === "" || currentName === lastAutoName;
  return isUntouched ? mapName.slice(0, GAME_SCENE_LIMITS.name) : null;
}

export function listLibraryPacks(catalog: readonly LibraryMap[]): string[] {
  return [...new Set(catalog.map((entry) => entry.pack))];
}

export function isLibraryMapKey(key: string): boolean {
  return key.startsWith(MAP_LIBRARY_KEY_PREFIX);
}

/// Видаляти з R2 можна лише те, що завантажили в цю кімнату: бібліотечні мапи спільні для всіх кімнат.
export function isRoomUploadedMapKey(sessionId: number, key: string): boolean {
  return key.startsWith(`games/${sessionId}/map/`) && !key.includes("..");
}

export type SceneMapSource = { kind: "none" } | { kind: "upload"; file: unknown; isDetailed?: boolean } | { kind: "library"; slug: string } | { kind: "world"; template: WorldTemplate; isPopulated?: boolean; isFighting?: boolean };

export function parseSceneMapSource(form: { get(name: string): unknown }): SceneMapSource {
  const template = form.get("world");
  if (isWorldTemplate(template)) return { kind: "world", template, isPopulated: form.get("populated") === "1", isFighting: form.get("fight") === "1" };
  const slug = form.get("library");
  if (typeof slug === "string" && slug) return { kind: "library", slug };
  const file = form.get("file");
  return file instanceof Blob ? { kind: "upload", file, isDetailed: form.get("detailed") === "1" } : { kind: "none" };
}
