import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { drawWall, hasHewnStone } from "@/components/games/world3d/build-structures";
import { MeshWriter } from "@/components/games/world3d/mesh-writer";
import type { WallSite } from "@/components/games/world3d/wall-site";
import { createShadowMaterials, createSharedUniforms, createWorldMaterial } from "@/components/games/world3d/world-material";
import { WorldMesh } from "@/components/games/world3d/world-mesh";
import { buildOpeningKey, EMPTY_RUNTIME, WORLD_MATERIALS, type WallNode, type WallOpening, type WorldRuntime } from "@/rules/world3d/nodes";
import { buildWorldFromTemplate } from "@/rules/world3d/templates";

const asked = vi.hoisted(() => new Set<string>());
vi.mock("@/components/games/world3d/prop-models", () => ({
  findPackedModel: (name: string) => { asked.add(name); return null; },
  needModels: async () => {},
  openPropModels: () => ({ dispose() {} }),
}));

beforeEach(() => asked.clear());

const opening = (changes: Partial<WallOpening>): WallOpening => ({ id: "gap", kind: "door", at: 0, width: 1200, height: 2100, sill: 0, ...changes });
const OPENINGS: Record<string, WallOpening[]> = {
  "без отворів": [],
  двері: [opening({})],
  "відчинені двері": [opening({ isOpen: true })],
  "двері на засуві": [opening({ isBarred: true })],
  вікно: [opening({ kind: "window", height: 1200, sill: 900 })],
  арка: [opening({ kind: "arch" })],
  "потаємний хід": [opening({ isSecret: true })],
  "два різні": [opening({ at: -1500 }), opening({ id: "other", kind: "arch", at: 1500 })],
};
const TRIMS: WallNode["trim"][] = [undefined, "timber", "stone", "none"];
const TOPS: WallNode["top"][] = [undefined, "flat", "crenels", "rail", "broken"];
const SITES: WallSite[] = [
  { openSides: [1, -1], ivySides: [], ends: ["open", "open"], isBareTop: false, isFooted: false },
  { openSides: [1, -1], ivySides: [1, -1], ends: ["open", "open"], isBareTop: true, isFooted: false },
];

/// Перебір тисяч стін питає лише, яких моделей їм треба, тож самих фігур не будуємо.
class DeafWriter extends MeshWriter {
  override vertex() {}
  override triangle() {}
  override quad() {}
  override box() {}
  override beam() {}
  override tube() {}
  override lathe() {}
  override boulder() {}
}

const asksForStones = (node: WallNode, runtime: WorldRuntime) => SITES.some((site) => {
  asked.clear();
  drawWall(new DeafWriter(true), node, runtime, () => 0, site, new Map());
  return [...asked].some((name) => name.startsWith("fortress-"));
});

const buildWall = (changes: Partial<WallNode>): WallNode => ({ id: "wall", kind: "wall", at: [0, 0, 0], yaw: 0, size: [4400, 2500, 400], material: "fieldstone", openings: [], gable: 1500, ...changes });
const RUNTIMES: Record<string, WorldRuntime> = {
  "як збудовано": EMPTY_RUNTIME,
  відчинено: { ...EMPTY_RUNTIME, openings: { [buildOpeningKey("wall", "gap")]: "open" } },
  зачинено: { ...EMPTY_RUNTIME, openings: { [buildOpeningKey("wall", "gap")]: "closed" } },
};

describe("стіна, що просить тесаний камінь, перемальовується, коли він приїде", () => {
  it("просить його там, де він є", () => {
    expect(asksForStones(buildWall({ trim: "stone" }), EMPTY_RUNTIME)).toBe(true);
    expect(asksForStones(buildWall({ top: "crenels" }), EMPTY_RUNTIME)).toBe(true);
    for (const name of ["двері", "вікно", "арка"]) expect(asksForStones(buildWall({ openings: OPENINGS[name] }), EMPTY_RUNTIME), name).toBe(true);
    expect(asksForStones(buildWall({ openings: OPENINGS["потаємний хід"] }), RUNTIMES["відчинено"])).toBe(true);
  });

  it.each(Object.keys(OPENINGS))("решта стін не просить нічого: %s", (name) => {
    const missed: string[] = [];
    let plain = 0;
    for (const trim of TRIMS) for (const top of TOPS) for (const material of WORLD_MATERIALS) for (const [state, runtime] of Object.entries(RUNTIMES).slice(0, OPENINGS[name].length ? undefined : 1)) {
      const node = buildWall({ trim, top, material, openings: OPENINGS[name] });
      if (hasHewnStone(node, runtime)) continue;
      plain += 1;
      if (asksForStones(node, runtime)) missed.push(`${material} / ${trim} / ${top} / ${state}`);
    }
    expect(missed).toEqual([]);
    expect(plain).toBeGreaterThan(WORLD_MATERIALS.length);
  });
});

type Listed = { packs: Record<string, { bytes: number; models: Record<string, unknown> }> };
const PACKS = ["decor", "structures"].flatMap((folder) => Object.entries((JSON.parse(readFileSync(`public/world3d/${folder}/manifest.json`, "utf8")) as Listed).packs));

/// Скільки моделей їде до першого повного кадру: одна чужа річ у пакеті тягне його цілком.
it.each([["mill", 330], ["salt", 350]] as const)("світ «%s» тягне не більше %i КіБ моделей", (template, limit) => {
  const shared = createSharedUniforms();
  const world = new WorldMesh({ solid: createWorldMaterial(shared, "solid"), terrain: createWorldMaterial(shared, "terrain"), shadows: createShadowMaterials(shared) }, false);
  world.show(buildWorldFromTemplate(template).nodes, EMPTY_RUNTIME);
  const needed = PACKS.filter(([, { models }]) => Object.keys(models).some((name) => asked.has(name)));
  expect(needed.length).toBeGreaterThan(1);
  expect(needed.reduce((sum, [, { bytes }]) => sum + bytes / 1024, 0), needed.map(([name]) => name).join(", ")).toBeLessThanOrEqual(limit);
});
