import { describe, expect, it } from "vitest";
import type { LibraryMap } from "@/lib/refs/map-library";
import { GAME_SCENE_LIMITS, buildSceneListItems, filterLibraryMaps, findAutoSceneName, findLibraryMap, findQuickLibraryMaps, listLibraryPacks, findHeroSceneId, findViewedSceneId, groupScenesByFolder, isLibraryMapKey, parseSceneFolder, isRoomUploadedMapKey, parseSceneMapSource, parseSceneName } from "@/rules/game-scenes";

const catalog: LibraryMap[] = [
  { slug: "forest-road", name: "Лісова дорога", originalName: "Forest Road", pack: "dndavid", key: "library/maps/forest-road", width: 1600, height: 1000, grid: { columns: 32, rows: 20 } },
  { slug: "old-keep", name: "Стара фортеця", originalName: "Ravenloft Keep", pack: "castle-ravenloft", key: "library/maps/old-keep", width: 1200, height: 1600, grid: null },
];

describe("parseSceneName", () => {
  it("trims and collapses spaces", () => expect(parseSceneName("  Лісова   дорога ")).toBe("Лісова дорога"));
  it("rejects empty, too long and non-text names", () => {
    expect(parseSceneName("   ")).toBeNull();
    expect(parseSceneName("я".repeat(GAME_SCENE_LIMITS.name + 1))).toBeNull();
    expect(parseSceneName(42)).toBeNull();
  });
  it("accepts the longest allowed name", () => expect(parseSceneName("я".repeat(GAME_SCENE_LIMITS.name))).toHaveLength(GAME_SCENE_LIMITS.name));
});

describe("findViewedSceneId", () => {
  it("shows the separately opened scene, falling back to the active one", () => {
    expect(findViewedSceneId({ activeSceneId: 1, openSceneId: 2 })).toBe(2);
    expect(findViewedSceneId({ activeSceneId: 1, openSceneId: null })).toBe(1);
    expect(findViewedSceneId({ activeSceneId: null, openSceneId: null })).toBeNull();
  });
});

describe("findHeroSceneId", () => {
  it("puts a player's hero where the player looks, the GM's own hero on the active scene", () => {
    expect(findHeroSceneId({ role: "PLAYER", openSceneId: 2 }, 1)).toBe(2);
    expect(findHeroSceneId({ role: "PLAYER", openSceneId: null }, 1)).toBe(1);
    expect(findHeroSceneId({ role: "GM", openSceneId: 2 }, 1)).toBe(1);
  });
});

describe("buildSceneListItems", () => {
  it("marks the active scene and whether a map is set", () => {
    const items = buildSceneListItems([{ id: 1, name: "A", folder: "", mapImageKey: "k", world: null }, { id: 2, name: "B", folder: "Місто", mapImageKey: null, world: { id: 7 } }], 2);
    expect(items).toEqual([{ id: 1, name: "A", folder: "", hasMap: true, isWorld: false, isActive: false }, { id: 2, name: "B", folder: "Місто", hasMap: false, isWorld: true, isActive: true }]);
  });
  it("картинка під 3D-світом — не мапа: на ній не ставлять токени", () => {
    expect(buildSceneListItems([{ id: 1, name: "A", folder: "", mapImageKey: "k", world: { id: 7 } }], null)[0]).toMatchObject({ hasMap: false, isWorld: true });
  });
});

describe("папки сцен", () => {
  const scene = (id: number, name: string, folder: string) => ({ id, name, folder, hasMap: true, isWorld: false, isActive: false });
  const scenes = [scene(1, "Таверна", "Місто"), scene(2, "Дорога", ""), scene(3, "Ринок", "Місто"), scene(4, "Печера", "Гори")];
  const read = (query?: string) => groupScenesByFolder(scenes, query).map((folder) => [folder.name, folder.scenes.map((item) => item.id)]);

  it("сцени без папки — перші, решта за абеткою папок у своєму порядку", () => {
    expect(read()).toEqual([["", [2]], ["Гори", [4]], ["Місто", [1, 3]]]);
  });
  it("шукає за назвою сцени й папки, порожні папки ховає", () => {
    expect(read(" РИН")).toEqual([["Місто", [3]]]);
    expect(read("місто")).toEqual([["Місто", [1, 3]]]);
    expect(read("дракон")).toEqual([]);
  });
  it("зайві пробіли й довжину назви папки прибирає", () => {
    expect(parseSceneFolder("  Старе   місто ")).toBe("Старе місто");
    expect(parseSceneFolder("я".repeat(99))).toHaveLength(GAME_SCENE_LIMITS.name);
    expect(parseSceneFolder(null)).toBe("");
  });
});

describe("findLibraryMap", () => {
  it("finds an entry by slug and handles an empty catalog", () => {
    expect(findLibraryMap("forest-road", catalog)?.name).toBe("Лісова дорога");
    expect(findLibraryMap("missing", catalog)).toBeNull();
    expect(findLibraryMap("forest-road", [])).toBeNull();
    expect(findLibraryMap(5, catalog)).toBeNull();
  });
});

describe("map key guards", () => {
  it("recognises library keys", () => {
    expect(isLibraryMapKey("library/maps/forest-road")).toBe(true);
    expect(isLibraryMapKey("games/7/map/abc")).toBe(false);
  });
  it("allows deleting only this room's own uploads", () => {
    expect(isRoomUploadedMapKey(7, "games/7/map/abc")).toBe(true);
    expect(isRoomUploadedMapKey(7, "games/8/map/abc")).toBe(false);
    expect(isRoomUploadedMapKey(7, "library/maps/forest-road")).toBe(false);
    expect(isRoomUploadedMapKey(7, "games/7/map/../../library/maps/x")).toBe(false);
  });
});

describe("parseSceneMapSource", () => {
  it("prefers a library slug, then an uploaded file, otherwise none", () => {
    const file = new Blob(["x"]);
    expect(parseSceneMapSource(new Map<string, unknown>([["library", "forest-road"], ["file", file]]))).toEqual({ kind: "library", slug: "forest-road" });
    expect(parseSceneMapSource(new Map<string, unknown>([["file", file]]))).toEqual({ kind: "upload", file, isDetailed: false });
    expect(parseSceneMapSource(new Map<string, unknown>([["file", file], ["detailed", "1"]]))).toEqual({ kind: "upload", file, isDetailed: true });
    expect(parseSceneMapSource(new Map<string, unknown>([["library", ""], ["file", "text"]]))).toEqual({ kind: "none" });
  });
  it("reads the demo switches of a ready 3D world, both off unless ticked", () => {
    expect(parseSceneMapSource(new Map<string, unknown>([["world", "mill"]]))).toEqual({ kind: "world", template: "mill", isPopulated: false, isFighting: false });
    expect(parseSceneMapSource(new Map<string, unknown>([["world", "salt"], ["populated", "1"], ["fight", "1"]]))).toEqual({ kind: "world", template: "salt", isPopulated: true, isFighting: true });
  });
});

describe("filterLibraryMaps", () => {
  it("matches the Ukrainian and the original name, ignoring case", () => {
    expect(filterLibraryMaps(catalog, "ЛІСОВА", null).map((entry) => entry.slug)).toEqual(["forest-road"]);
    expect(filterLibraryMaps(catalog, "ravenloft", null).map((entry) => entry.slug)).toEqual(["old-keep"]);
  });
  it("combines the pack filter with the search and returns everything for an empty query", () => {
    expect(filterLibraryMaps(catalog, "", null)).toHaveLength(2);
    expect(filterLibraryMaps(catalog, "", "dndavid").map((entry) => entry.slug)).toEqual(["forest-road"]);
    expect(filterLibraryMaps(catalog, "ravenloft", "dndavid")).toEqual([]);
    expect(filterLibraryMaps([], "x", null)).toEqual([]);
  });
});

describe("listLibraryPacks", () => {
  it("lists each pack once in catalog order", () => {
    expect(listLibraryPacks([...catalog, ...catalog])).toEqual(["dndavid", "castle-ravenloft"]);
    expect(listLibraryPacks([])).toEqual([]);
  });
});

describe("findQuickLibraryMaps", () => {
  const buildMap = (slug: string): LibraryMap => ({ ...catalog[0], slug, key: `library/maps/${slug}` });
  it("puts the typical locations first in a fixed order and fills up to five from the catalog start", () => {
    const maps = ["a-trap", "cavern", "b-road", "a-fork-in-the-road", "c-hill", "d-lake", "e-tower"].map(buildMap);
    expect(findQuickLibraryMaps(maps).map((entry) => entry.slug)).toEqual(["a-fork-in-the-road", "cavern", "a-trap", "b-road", "c-hill"]);
  });
  it("returns what there is for a small or empty catalog", () => {
    expect(findQuickLibraryMaps(catalog)).toHaveLength(2);
    expect(findQuickLibraryMaps([])).toEqual([]);
  });
});

describe("findAutoSceneName", () => {
  it("fills an empty name and keeps replacing its own previous suggestion", () => {
    expect(findAutoSceneName("  ", null, "Велика печера")).toBe("Велика печера");
    expect(findAutoSceneName("Велика печера", "Велика печера", "Руїни замку")).toBe("Руїни замку");
  });
  it("leaves a name the GM typed and trims long map names to the scene limit", () => {
    expect(findAutoSceneName("Таверна", null, "Велика печера")).toBeNull();
    expect(findAutoSceneName("Велика печера!", "Велика печера", "Руїни замку")).toBeNull();
    expect(findAutoSceneName("", null, "я".repeat(80))).toHaveLength(GAME_SCENE_LIMITS.name);
  });
});
