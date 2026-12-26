// @vitest-environment jsdom
import { createHash } from "node:crypto";
import { Mesh } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Atmosphere } from "@/components/games/world3d/atmosphere";
import { drawWall, hasHewnStone } from "@/components/games/world3d/build-structures";
import { findGraphics } from "@/components/games/world3d/graphics-presets";
import { MeshWriter } from "@/components/games/world3d/mesh-writer";
import { findWallSite, listNeighbours } from "@/components/games/world3d/wall-site";
import { WorldStage } from "@/components/games/world3d/world-stage";
import { buildOpeningKey, DEFAULT_WORLD_SETTINGS, EMPTY_RUNTIME, type WallNode, type WorldRuntime } from "@/rules/world3d/nodes";
import { projectWorldForPlayer } from "@/rules/world3d/projection";
import { buildTestWall } from "../../rules/world3d/edit/helpers";

vi.mock("@/components/games/world3d/open-renderer", () => ({
  openRenderer: () => ({ shadowMap: {}, info: {}, extensions: { has: () => true, get: () => ({}) }, capabilities: {}, renderLists: { dispose() {} }, dispose() {}, forceContextLoss() {} }),
}));
beforeEach(() => {
  vi.stubGlobal("fetch", () => new Promise(() => {}));
  vi.spyOn(Atmosphere.prototype as unknown as { bakeEnvironment: () => void }, "bakeEnvironment").mockImplementation(() => {});
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const DOOR = { id: "gap", kind: "door" as const, at: 305, width: 1100, height: 2100, sill: 0, isSecret: true as const };
const OPEN: WorldRuntime = { ...EMPTY_RUNTIME, openings: { [buildOpeningKey("wall", DOOR.id)]: "open" } };
const WALLS: Record<string, Partial<WallNode>> = {
  скеля: { material: "rock", trim: "none" },
  мур: { material: "fieldstone" },
  "мур із тесаним каменем": { material: "ashlar", trim: "stone" },
  фахверк: { material: "plaster", trim: "timber" },
  дошки: { material: "planks" },
  зруб: { material: "timber" },
  "мур із фронтоном": { material: "fieldstone", gable: 1500 },
};
const buildWall = (patch: Partial<WallNode>) => buildTestWall("wall", { size: [5300, 3000, 400], openings: [DOOR], ...patch });

/// Відбиток замість масивів: на розбіжності вони друкувалися б хвилинами.
function readMesh(wall: WallNode, runtime: WorldRuntime) {
  const writer = new MeshWriter();
  drawWall(writer, wall, runtime, () => 1, findWallSite(wall, 0, listNeighbours([wall])), new Map());
  const { attributes, index } = writer.build();
  const parts = [...Object.keys(attributes).sort().map((name) => `${name}:${attributes[name].array.join()}`), index?.array.join(), writer.leaves.length];
  return createHash("sha1").update(parts.join("|")).digest("hex");
}

describe("зачинені потаємні двері", () => {
  it.each(Object.entries(WALLS))("%s: стіна та сама, що й без дверей, а відчинені видно", (_, patch) => {
    const [secret, solid] = [buildWall(patch), buildWall({ ...patch, openings: [] })];
    expect(readMesh(secret, EMPTY_RUNTIME)).toBe(readMesh(solid, EMPTY_RUNTIME));
    expect(hasHewnStone(secret, EMPTY_RUNTIME)).toBe(hasHewnStone(solid, EMPTY_RUNTIME));
    expect(readMesh(secret, OPEN)).not.toBe(readMesh(solid, OPEN));
  });

  it.each(Object.entries(WALLS))("%s: гравець дверей не отримує й бачить ту саму стіну, що й майстер", (_, patch) => {
    const secret = buildWall(patch);
    const { document: shown, runtime } = projectWorldForPlayer({ settings: DEFAULT_WORLD_SETTINGS, nodes: [secret] }, EMPTY_RUNTIME);
    const [wall] = shown.nodes as WallNode[];
    expect(wall.openings).toEqual([]);
    expect(readMesh(wall, runtime)).toBe(readMesh(secret, EMPTY_RUNTIME));
  });
});

describe("мох на стіні", () => {
  const findMostMoss = (isUnderground: boolean) => {
    const stage = new WorldStage(document.createElement("canvas"), findGraphics("light"));
    stage.show({ settings: { ...DEFAULT_WORLD_SETTINGS, isUnderground }, nodes: [buildWall(WALLS["скеля"])] }, EMPTY_RUNTIME);
    const held: number[] = [];
    stage.world.root.traverse((object) => {
      const meta = object instanceof Mesh && object.geometry.getAttribute("meta");
      if (meta) for (let index = 0; index < meta.count; index += 1) held.push(-meta.getW(index));
    });
    expect(held.length).toBeGreaterThan(100);
    return Math.max(...held);
  };

  it("росте просто неба, а в печері ні: порода довкола гола, і зелена латка видала б глуху стіну", () => {
    expect(findMostMoss(false)).toBeGreaterThan(0.05);
    expect(findMostMoss(true)).toBeLessThanOrEqual(0);
  });
});
