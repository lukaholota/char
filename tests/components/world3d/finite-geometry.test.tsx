import { readFileSync } from "node:fs";
import { InstancedMesh, Mesh, type BufferAttribute } from "three";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { needModels } from "@/components/games/world3d/prop-models";
import { createShadowMaterials, createSharedUniforms, createWorldMaterial } from "@/components/games/world3d/world-material";
import { WorldMesh } from "@/components/games/world3d/world-mesh";
import { EMPTY_RUNTIME, type WorldNode } from "@/rules/world3d/nodes";
import { buildWorldFromTemplate } from "@/rules/world3d/templates";
import { LIBRARY_ASSEMBLIES } from "@/rules/world3d/templates/library";

type Listed = { packs: Record<string, { models: Record<string, unknown> }> };
const readPublic = (path: string) => readFileSync(`public/world3d/${path}`);
const MODELS = ["decor", "structures"].flatMap((folder) => Object.values((JSON.parse(readPublic(`${folder}/manifest.json`).toString()) as Listed).packs).flatMap(({ models }) => Object.keys(models)));
const SCENES: readonly (readonly [string, () => WorldNode[]])[] = [
  ["соляні печери", () => buildWorldFromTemplate("salt").nodes], ["млин", () => buildWorldFromTemplate("mill").nodes],
  ...LIBRARY_ASSEMBLIES.map(({ name, build }) => [name, build] as const),
];

beforeAll(async () => {
  vi.stubGlobal("fetch", async (url: string) => new Response(new Uint8Array(readPublic(url.split("?")[0].replace("/world3d/", "")))));
  await needModels(MODELS);
});
afterAll(() => { vi.unstubAllGlobals(); });

/// Одне NaN у вершині — і трикутник тягнеться через увесь кадр, а сітка лишається без меж.
function listBroken(nodes: WorldNode[], isLight: boolean) {
  const shared = createSharedUniforms();
  const world = new WorldMesh({ solid: createWorldMaterial(shared, "solid"), terrain: createWorldMaterial(shared, "terrain"), shadows: createShadowMaterials(shared) }, isLight);
  world.show(nodes, EMPTY_RUNTIME);
  const broken: string[] = [];
  let count = 0;
  world.root.traverse((part) => {
    if (!(part instanceof Mesh)) return;
    const { position, normal } = part.geometry.attributes as Record<string, BufferAttribute>;
    for (const [name, data] of Object.entries({ position, normal, place: part instanceof InstancedMesh ? part.instanceMatrix : undefined })) {
      if (!data) continue;
      count += data.count;
      const bad = Array.from(data.array).filter((value) => !Number.isFinite(value)).length;
      if (bad) broken.push(`${name}: ${bad}`);
    }
  });
  return { broken, count };
}

it.each(SCENES.flatMap(([name, build]) => (["high", "light"] as const).map((quality) => [name, quality, build] as const)))("%s, %s: у вершинах, нормалях і місцях моделей лише скінченні числа", (_name, quality, build) => {
  const { broken, count } = listBroken(build(), quality === "light");
  expect(broken).toEqual([]);
  expect(count).toBeGreaterThan(1000);
}, 60_000);
