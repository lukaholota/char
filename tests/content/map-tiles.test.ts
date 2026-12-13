import { existsSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildDefaultLook, buildTilePreviewUrl, buildTileTextureUrl, findMapTile, MAP_TILES, nameTile } from "@/lib/refs/map-tiles";
import { parseTerrainEdit } from "@/lib/zod/schemas/terrainSchema";

const ownTiles = MAP_TILES.filter((tile) => tile.key.startsWith("map-tiles/"));

describe("палітра плиток", () => {
  it("кожна своя плитка має обидва файли, і зайвих файлів немає", () => {
    const files = ownTiles.flatMap(({ key }) => [buildTileTextureUrl(key), buildTilePreviewUrl(key)]);
    expect(files.filter((file) => !existsSync(`public${file}`))).toEqual([]);
    expect(readdirSync("public/map-tiles").map((file) => `/map-tiles/${file}`).toSorted()).toEqual(files.toSorted());
  });

  it("ключі й назви не повторюються", () => {
    expect(new Set(MAP_TILES.map(({ key }) => key)).size).toBe(MAP_TILES.length);
    expect(new Set(MAP_TILES.map(({ key }) => nameTile(key))).size).toBe(MAP_TILES.length);
  });

  it("сервер приймає кожну плитку з початковими налаштуваннями", () => {
    const points = [{ x: 0, y: 0 }];
    const rejected = MAP_TILES.filter(({ key }) => !parseTerrainEdit({ removedIds: [], put: [{ id: "stroke1", z: 0, kind: "stroke", points, look: buildDefaultLook(key), size: 0.1, opacity: 1, tip: "soft", roomId: null }] }));
    expect(rejected).toEqual([]);
  });

  it("вода рухається, трава повертається, дошки лежать рівно", () => {
    expect(buildDefaultLook("map-tiles/water")).toMatchObject({ isWater: true, flow: expect.any(Object) });
    expect(buildDefaultLook("map-tiles/grass")).toMatchObject({ isShuffled: true, flow: null });
    expect(buildDefaultLook("map-tiles/planks")).toMatchObject({ isShuffled: false });
  });

  it("плитка майстра береться зі сховища через власний домен", () => {
    expect(findMapTile("token-images/7/abc")).toBeNull();
    expect(nameTile("token-images/7/abc")).toBe("Своя плитка");
    expect(buildTileTextureUrl("token-images/7/abc")).toBe("/map-media/token-images/7/abc.webp");
  });
});
