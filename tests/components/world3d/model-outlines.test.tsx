import { readFileSync } from "node:fs";
import { Box3, type BufferAttribute, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import type { PackedModel } from "@/components/games/world3d/assets/model-pack";
import { findPropDraw } from "@/components/games/world3d/draw-props";
import { createDice, MeshWriter } from "@/components/games/world3d/mesh-writer";
import { OBJECT_LIBRARY } from "@/lib/refs/object-library-catalog";
import { buildObjects } from "@/rules/world3d/flat-scene/build-objects";
import { MODEL_OUTLINES, type OutlinedModel } from "@/rules/world3d/flat-scene/model-outlines";
import type { PropNode } from "@/rules/world3d/nodes";
import { WORLD_PROPS } from "@/rules/world3d/props";
import { createIds } from "../../rules/world3d/edit/helpers";
import { placeThing } from "../../rules/world3d/flat-scene/things";
import { openWholePack } from "./open-packs";

const packed = vi.hoisted(() => new Map<string, unknown>());
vi.mock("@/components/games/world3d/prop-models", () => ({ findPackedModel: (name: string) => packed.get(name) ?? null }));
for (const home of ["decor", "structures"]) for (const pack of Object.keys(JSON.parse(readFileSync(`public/world3d/${home}/manifest.json`, "utf8")).packs))
  openWholePack(`public/world3d/${home}`, pack).forEach((model: PackedModel, name) => packed.set(name, model));

const SEEDS = 40;
function measureDrawn(model: OutlinedModel, seed: number): number[] {
  const writer = new MeshWriter(true);
  findPropDraw(model)(writer, createDice(seed), null, "green");
  const box = new Box3();
  const add = (position: BufferAttribute, place?: PlacedMatrix) => { const part = new Box3().setFromBufferAttribute(position); box.union(place ? part.applyMatrix4(place) : part); };
  if (writer.vertexCount) add(writer.build().getAttribute("position") as BufferAttribute);
  writer.models.forEach(({ model: { levels }, place }) => add(levels[0].getAttribute("position") as BufferAttribute, place));
  const { x, z } = box.getSize(new Vector3());
  return [x * 1000, z * 1000];
}
type PlacedMatrix = Parameters<Box3["applyMatrix4"]>[0];

const MODELS = Object.keys(MODEL_OUTLINES) as OutlinedModel[];

describe("розміри моделей на мапі", () => {
  it.each(MODELS)("%s намальовано саме завбільшки з таблиці", (model) => {
    const seen = Array.from({ length: SEEDS }, (_, seed) => measureDrawn(model, seed + 1));
    MODEL_OUTLINES[model].forEach((side, axis) => {
      const mean = seen.reduce((sum, sides) => sum + sides[axis], 0) / SEEDS;
      expect.soft(Math.abs(mean / side - 1), `${model}: ${Math.round(mean)} проти ${side}`).toBeLessThan(0.03);
    });
  });
});

/// Кутова річ закриває не всю рамку: внутрішній кут, 59 % на 59 %, порожній.
const CORNER_SHARE = 1 - 0.59 ** 2;
function findCornerMiss(nodes: PropNode[], area: number): number {
  const covered = nodes.reduce((sum, { model, scale, stretch: [alongX, alongZ] = [1, 1] }) => { const [x, z] = MODEL_OUTLINES[model as OutlinedModel]; return sum + x * scale * alongX * z * scale * alongZ; }, 0);
  return Math.sqrt(covered / (area * CORNER_SHARE)) - 1;
}

const LARGEST_STRETCH = 1.6;
const LARGEST_MISS = 0.08;
/// Слід моделі проти видимої рамки картинки, середнє двох сторін.
function findMiss(slug: string): { miss: number; isAtLimit: boolean } | null {
  const object = placeThing(slug, 0.5, 0.5);
  const nodes = buildObjects([object], { size: { width: 60_960, depth: 60_960 }, columns: 40, highest: 9000, walls: [] }, createIds()).nodes;
  if (nodes[0]?.kind !== "prop") return null;
  const [first, last] = [nodes[0], nodes.at(-1)!] as PropNode[];
  const { frame: [, , width, height] } = object.art!;
  const drawnWidth = object.widthCells * 1524;
  const area = (drawnWidth * width * (drawnWidth / object.aspect) * height) / 1e6;
  const [x, z] = MODEL_OUTLINES[first.model as OutlinedModel];
  const [alongX, alongZ] = first.stretch ?? [1, 1];
  const row = Math.hypot(last.at[0] - first.at[0], last.at[2] - first.at[2]);
  if (first.yaw !== last.yaw) return { miss: findCornerMiss(nodes as PropNode[], area), isAtLimit: false };
  return { miss: Math.sqrt(((x * first.scale * alongX + row) * z * first.scale * alongZ) / area) - 1, isAtLimit: Math.max(alongX, alongZ) === LARGEST_STRETCH };
}

it("кожна модель завбільшки зі своєї картинки, крім упертих у межу розтягу", () => {
  const seen = OBJECT_LIBRARY.flatMap(({ slug }) => { const found = findMiss(slug); return found ? [{ slug, ...found }] : []; });
  expect(seen.length).toBeGreaterThan(150);
  expect(seen.filter(({ miss, isAtLimit }) => Math.abs(miss) > LARGEST_MISS && !isAtLimit)).toEqual([]);
  const short = seen.filter(({ miss, isAtLimit }) => Math.abs(miss) > LARGEST_MISS && isAtLimit);
  expect(short.length).toBeLessThan(13);
  for (const { slug, miss } of short) expect(miss, slug).toBeGreaterThan(-0.22);
});

it("кругла модель лишається круглою", () => {
  const uneven = OBJECT_LIBRARY.flatMap(({ slug }) => {
    const [node] = buildObjects([placeThing(slug, 0.5, 0.5)], { size: { width: 60_960, depth: 60_960 }, columns: 40, highest: 9000, walls: [] }, createIds()).nodes;
    if (node?.kind !== "prop" || !node.stretch) return [];
    const [width, , depth] = WORLD_PROPS[node.model as OutlinedModel].size;
    return width === depth && node.stretch[0] !== node.stretch[1] ? [slug] : [];
  });
  expect(uneven).toEqual([]);
});
