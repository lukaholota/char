import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SURFACE_LAYERS } from "@/components/games/world3d/surface-layers";
import { openWholePack } from "./open-packs";

const FOLDER = "public/world3d/structures";
type PackFile = { file: string; bytes: number; sha256: string };
const manifest = JSON.parse(readFileSync(`${FOLDER}/manifest.json`, "utf8")) as { packs: Record<string, PackFile & { near: PackFile; models: Record<string, { triangles: number[]; box: number[][] }> }> };
const ALL = Object.values(manifest.packs).flatMap(({ models }) => Object.entries(models));

describe("модулі архітектури", () => {
  it("набори на диску ті самі, що в описі, і модулів вистачає на серію", () => {
    expect(readdirSync(FOLDER).filter((file) => file.endsWith(".bin")).sort()).toEqual(Object.keys(manifest.packs).flatMap((name) => [`${name}.bin`, `${name}-near.bin`]).sort());
    expect(ALL.filter(([name]) => /^(fortress|village|ruin)-/.test(name)).length).toBeGreaterThanOrEqual(35);
  });
  it.each(Object.keys(manifest.packs))("%s: сітки відповідають опису, шари відомі", (pack) => {
    for (const [name, { levels }] of openWholePack(FOLDER, pack)) {
      expect(levels.map((level) => level!.index!.count / 3), name).toEqual(manifest.packs[pack].models[name].triangles);
      for (const level of levels) {
        const { position, normal, uv, color, meta } = level!.attributes;
        expect([normal, uv, color, meta].map(({ count }) => count), name).toEqual(Array(4).fill(position.count));
        const layers = new Set(Array.from({ length: meta.count }, (_, at) => meta.getX(at)));
        expect([...layers].filter((layer) => !SURFACE_LAYERS[layer]), name).toEqual([]);
      }
    }
  });
  it("у маніфесті відбиток і розмір обох файлів набору", () => {
    for (const { near, ...far } of Object.values(manifest.packs)) for (const { file, bytes, sha256 } of [far, near]) {
      const packed = readFileSync(`${FOLDER}/${file}`);
      expect([packed.length, createHash("sha256").update(packed).digest("hex")], file).toEqual([bytes, sha256]);
    }
  });
  it("далекі рівні дешеві: сотні копій вкладаються в межу кадру", () => {
    for (const [name, { triangles: [near, middle, far] }] of ALL) {
      expect(near, name).toBeLessThanOrEqual(4000);
      expect(middle, name).toBeLessThanOrEqual(1200);
      expect(far, name).toBeLessThanOrEqual(480);
    }
  });
});
