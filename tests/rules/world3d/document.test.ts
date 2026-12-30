import { describe, expect, it } from "vitest";
import { inspectWorld, listEntranceSpots } from "@/rules/world3d/inspect";
import { DEFAULT_WORLD_SETTINGS, EMPTY_RUNTIME, type WallNode, type WorldNode, type ZoneNode } from "@/rules/world3d/nodes";
import { parseWorldNode, parseWorldPoint, parseWorldSettings } from "@/rules/world3d/parse";
import { projectWorldForPlayer } from "@/rules/world3d/projection";
import { buildWorldSpace } from "@/rules/world3d/space";
import { buildMillWorld } from "@/rules/world3d/templates/mill";

const mill = buildMillWorld();
const secretWall: WallNode = {
  id: "secret-wall", kind: "wall", at: [0, 0, 0], yaw: 0, size: [6000, 3000, 300], material: "fieldstone", group: "tomb-of-the-king",
  openings: [{ id: "hidden-door", kind: "door", at: 0, width: 1000, height: 2100, sill: 0, isSecret: true, isBarred: true }],
};
const treasure: WorldNode = { id: "treasure", kind: "prop", model: "chest", at: [0, 0, 2000], yaw: 0, scale: 1, isSecret: true, name: "Скарб" };
const note: ZoneNode = { id: "ambush", kind: "zone", use: "note", at: [0, 0, 0], yaw: 0, size: [1000, 1000, 1000], name: "Засідка" };
const world = { settings: DEFAULT_WORLD_SETTINGS, nodes: [secretWall, treasure, note] };

describe("документ світу", () => {
  it("млин проходить власну перевірку й переживає збереження", () => {
    for (const node of mill.nodes) expect(parseWorldNode(JSON.parse(JSON.stringify(node))), node.id).toEqual(node);
    expect(parseWorldSettings(mill.settings)).toEqual(mill.settings);
    expect(inspectWorld(mill)).toEqual([]);
  });

  it("короб із картинкою 2D-мапи береже ключ бібліотеки чи власного зображення, чужих адрес не приймає", () => {
    const crate = { id: "crate", kind: "block", at: [0, 0, 0], yaw: 0, size: [900, 600, 900], material: "timber", shape: "box" };
    for (const picture of ["library/objects/cart-wood-a1", "token-images/7/5b0c1d2e-aa", "token-images/7/5b0c1d2e-aa.webm"]) {
      expect(parseWorldNode({ ...crate, picture }), picture).toEqual({ ...crate, picture });
    }
    for (const picture of ["https://evil.example/a.webp", "library/objects/../secret", "games/5/floors/a", "token-images/7/a.svg", ""]) {
      expect(parseWorldNode({ ...crate, picture }), picture).toBeNull();
    }
  });

  it("наскрізність брили — лише «так» або нічого", () => {
    const cage = { id: "cage", kind: "block", at: [0, 0, 0], yaw: 0, size: [900, 2400, 900], material: "timber", shape: "box" };
    expect(parseWorldNode({ ...cage, isSeeThrough: true })).toEqual({ ...cage, isSeeThrough: true });
    expect(parseWorldNode({ ...cage, isSeeThrough: "так" })).toBeNull();
  });

  it("рамка картинки лежить у межах полотна й не буває без картинки", () => {
    const crate = { id: "crate", kind: "block", at: [0, 0, 0], yaw: 0, size: [900, 600, 900], material: "timber", shape: "box", picture: "library/objects/cart-wood-a1" };
    for (const pictureFrame of [[0, 0, 1000, 1000], [300, 250, 1, 750]]) expect(parseWorldNode({ ...crate, pictureFrame })).toEqual({ ...crate, pictureFrame });
    for (const pictureFrame of [[0, 0, 0, 500], [600, 0, 401, 500], [0, 600, 500, 401], [-1, 0, 500, 500], [0.5, 0, 500, 500], [0, 0, 500]]) {
      expect(parseWorldNode({ ...crate, pictureFrame }), String(pictureFrame)).toBeNull();
    }
    expect(parseWorldNode({ ...crate, picture: undefined, pictureFrame: [0, 0, 500, 500] })).toBeNull();
  });

  it("відкидає зайві поля, чужі моделі й зламаний рельєф", () => {
    expect(parseWorldNode({ ...secretWall, script: "x" })).toBeNull();
    expect(parseWorldNode({ ...treasure, model: "constructor" })).toBeNull();
    expect(parseWorldNode({ ...secretWall, at: [0, Number.NaN, 0] })).toBeNull();
    const door = secretWall.openings[0];
    const withOpenings = (...openings: WallNode["openings"]) => parseWorldNode({ ...secretWall, openings });
    expect(withOpenings({ ...door, at: 2500 }, { ...door, id: "tall", at: -2501, height: 3001 })).not.toBeNull();
    for (const openings of [[{ ...door, at: 2502 }], [{ ...door, sill: 902 }], [door, { ...door, at: 1500 }]]) expect(withOpenings(...openings)).toBeNull();
    const terrain = mill.nodes[0];
    expect(parseWorldNode({ ...terrain, heights: [0] })).toBeNull();
    expect(parseWorldSettings({ ...DEFAULT_WORLD_SETTINGS, weather: "meteors" })).toBeNull();
    expect(parseWorldPoint([1, 2])).toBeNull();
    expect(parseWorldPoint([1, 2, 3])).toEqual([1, 2, 3]);
  });

  it("двері пам'ятають петлі, бік і стулки, а старі документи лишаються тими самими", () => {
    const [door] = secretWall.openings;
    const chosen = { ...secretWall, openings: [{ ...door, hinge: "left", swing: "in", leaves: 2 }] };
    expect(parseWorldNode(chosen)).toEqual(chosen);
    for (const wrong of [{ hinge: "top" }, { swing: "both" }, { leaves: 3 }, { leaves: 0 }, { leaves: "2" }]) expect(parseWorldNode({ ...secretWall, openings: [{ ...door, ...wrong }] }), JSON.stringify(wrong)).toBeNull();
    const walls = mill.nodes.filter((node) => node.kind === "wall" && node.openings.length);
    expect(walls.length).toBeGreaterThan(0);
    for (const wall of walls) expect(JSON.stringify(parseWorldNode(wall))).not.toMatch(/hinge|swing|leaves/);
  });

  it("петлі потаємних дверей гравцеві не видають, і стіна для нього глуха", () => {
    const wall: WallNode = { ...secretWall, openings: [{ ...secretWall.openings[0], hinge: "left", swing: "in", leaves: 1 }] };
    const shown = projectWorldForPlayer({ ...world, nodes: [wall] }, EMPTY_RUNTIME).document.nodes;
    expect(shown).toMatchObject([{ kind: "wall", openings: [] }]);
    expect(JSON.stringify(shown)).not.toMatch(/hinge|swing|leaves/);
  });

  it("зона звуку: вбудований чи свій запис, гучність до 100 і межа чутності до 30 м", () => {
    const { name: _name, ...zone } = note;
    const tavern = { ...zone, use: "sound", sound: { key: "tavern", volume: 70, reachMm: 6000 } } as const;
    expect(parseWorldNode(tavern)).toEqual(tavern);
    expect(parseWorldNode({ ...zone, use: "sound" })).toEqual({ ...zone, use: "sound" });
    expect(parseWorldNode(note)).toEqual(note);
    const own = { ...tavern, sound: { ...tavern.sound, key: "own:0b6f3c1e-8a2d-4c4e-9f00-1234567890ab" } } as const;
    expect(parseWorldNode(own)).toEqual(own);
    for (const wrong of [{ key: "own:12" }, { key: "own:0b6f3c1e-8a2d-4c4e-9f00-1234567890ab/../x" }, { key: "../secret" }, { volume: 101 }, { volume: -1 }, { volume: 1.5 }, { reachMm: 30_001 }, { reachMm: -1 }, { url: "x" }]) {
      expect(parseWorldNode({ ...tavern, sound: { ...tavern.sound, ...wrong } }), JSON.stringify(wrong)).toBeNull();
    }
  });

  it("гравець не дізнається про таємне навіть з назв і ключів", () => {
    const runtime = { ...EMPTY_RUNTIME, openings: { "secret-wall:hidden-door": "barred" as const }, revealed: ["ambush"] };
    const shown = projectWorldForPlayer(world, runtime);
    const text = JSON.stringify(shown);
    for (const word of ["hidden", "Скарб", "Засідка", "tomb", "isSecret", "barred", "ambush"]) expect(text).not.toContain(word);
    expect(shown.document.nodes).toHaveLength(1);
  });

  it("відчинені таємні двері й знайдений скарб гравець бачить", () => {
    const shown = projectWorldForPlayer(world, { openings: { "secret-wall:hidden-door": "open" }, lights: {}, revealed: ["treasure"] });
    expect(shown.document.nodes.map((node) => node.id)).toEqual(["secret-wall", "treasure"]);
    expect(shown.runtime).toEqual({ openings: { "secret-wall:hidden-door": "open" }, lights: {}, revealed: [] });
    const hatch: WorldNode = { id: "h", kind: "hatch", at: [0, 0, 0], yaw: 0, size: [1000, 80, 1000], material: "timber", isBarred: true };
    expect(projectWorldForPlayer({ ...world, nodes: [hatch] }, EMPTY_RUNTIME).document.nodes[0]).not.toHaveProperty("isBarred");
  });

  it("не дає опублікувати світ без входу чи з героєм у повітрі, попереджає про глухі сходи", () => {
    const floor: WorldNode = { id: "f", kind: "slab", at: [0, 0, 0], yaw: 0, size: [6000, 200, 6000], material: "planks", holes: [] };
    const stairs: WorldNode = { id: "s", kind: "stairs", at: [0, 0, 0], yaw: 0, size: [1000, 2000, 2500], material: "timber", turn: "none" };
    const ladder: WorldNode = { id: "l", kind: "ladder", at: [2000, 0, 0], yaw: 0, size: [600, 3000, 200], material: "timber" };
    const problems = inspectWorld({ settings: DEFAULT_WORLD_SETTINGS, nodes: [floor, stairs, ladder] }, [{ name: "Орися", at: [0, 9000, 0] }]);
    expect(problems.map(({ level, nodeId }) => [level, nodeId])).toEqual([["error", undefined], ["warning", "s"], ["warning", "l"], ["error", undefined]]);
    const nowhere: ZoneNode = { id: "z", kind: "zone", use: "entrance", at: [90_000, 0, 0], yaw: 0, size: [2000, 2000, 2000] };
    expect(inspectWorld({ settings: DEFAULT_WORLD_SETTINGS, nodes: [floor, nowhere] })[0].nodeId).toBe("z");
  });

  it("роздає загону різні місця біля входу", () => {
    const zone = mill.nodes.find((node): node is ZoneNode => node.id === "zone-entrance")!;
    const space = buildWorldSpace(mill.nodes);
    const spots = listEntranceSpots(zone, space, 6);
    expect(new Set(spots.map(String)).size).toBe(6);
    expect(listEntranceSpots(zone, space, 1, [spots[0]])[0]).not.toEqual(spots[0]);
  });
});
