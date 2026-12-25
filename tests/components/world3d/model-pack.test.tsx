import { readFileSync } from "node:fs";
import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { SURFACE_LAYERS } from "@/components/games/world3d/surface-layers";
import { listPropFlames } from "@/rules/world3d/prop-lights";
import { WORLD_PROPS, isPropModel } from "@/rules/world3d/props";
import { openWholePack } from "./open-packs";

const FOLDER = "public/world3d/decor";
const openPack = (name: string) => openWholePack(FOLDER, name);
const manifest = JSON.parse(readFileSync(`${FOLDER}/manifest.json`, "utf8")) as { packs: Record<string, { models: Record<string, { triangles: number[] }> }> };
const PACKS = Object.keys(manifest.packs);

describe("пакети декору", () => {
  it.each(PACKS)("%s: сітки цілі, з атрибутами матеріалу світу", (pack) => {
    const models = openPack(pack);
    expect([...models.keys()]).toEqual(Object.keys(manifest.packs[pack].models));
    for (const [name, { size, levels, pieces }] of models) {
      const families = [levels, ...Object.values(pieces).map((piece) => piece.levels)];
      expect(levels.map((_, level) => families.reduce((sum, family) => sum + family[level]!.index!.count / 3, 0)), name).toEqual(manifest.packs[pack].models[name].triangles);
      expect(size.toArray().every((side) => side > 0 && side < 6), name).toBe(true);
      for (const geometry of families.flatMap((family) => family.map((level) => level!))) {
        const { position, normal, uv, color, meta } = geometry.attributes;
        expect([normal, uv, color, meta].map(({ count }) => count), name).toEqual(Array(4).fill(position.count));
        expect([normal.normalized, color.normalized]).toEqual([true, true]);
        expect(Math.max(...geometry.index!.array), name).toBeLessThan(position.count);
        const layers = new Set(Array.from({ length: meta.count }, (_, at) => meta.getX(at)));
        expect([...layers].filter((layer) => !SURFACE_LAYERS[layer]), name).toEqual([]);
        expect(geometry.boundingSphere!.radius, name).toBeGreaterThan(0);
      }
    }
  });

  it.each(PACKS)("%s: кожна модель є в каталозі редактора, а тіло збігається з її основою", (pack) => {
    for (const [name, { size }] of openPack(pack)) {
      if (!isPropModel(name)) throw new Error(`${name} немає в WORLD_PROPS`);
      const [width, , depth] = WORLD_PROPS[name].size;
      expect(Math.abs(size.x * 1000 - width), `${name}: ширина`).toBeLessThan(130);
      expect(Math.abs(size.z * 1000 - depth), `${name}: глибина`).toBeLessThan(170);
    }
  });

  it("полумʼя сидить на ґноті кожної свічки, а не в повітрі", () => {
    for (const pack of PACKS)
      for (const [name, { levels }] of openPack(pack)) {
        const { position } = levels[0]!.attributes;
        for (const { at } of listPropFlames(name)) {
          const flame = new Vector3(...at).divideScalar(1000);
          const gaps = Array.from({ length: position.count }, (_, index) => new Vector3().fromBufferAttribute(position, index).distanceTo(flame));
          expect(Math.min(...gaps), `${name} ${at}`).toBeLessThan(0.015);
        }
      }
  });

  it("кришка скрині відкидається вгору й назад навколо задньої крайки", () => {
    const { lid } = openPack("storage").get("chest")!.pieces;
    const middle = lid.levels[0]!.boundingBox!.getCenter(new Vector3());
    const opened = middle.clone().applyAxisAngle(new Vector3(1, 0, 0), lid.limit).add(lid.pivot);
    expect(lid.axis).toBe("x");
    expect(opened.y).toBeGreaterThan(middle.y + lid.pivot.y);
    expect(opened.z).toBeGreaterThan(lid.pivot.z);
  });
});
