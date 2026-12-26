import { readFileSync } from "node:fs";
import { Vector3, type BufferAttribute } from "three";
import { expect, it, vi } from "vitest";
import { findPropDraw } from "@/components/games/world3d/draw-props";
import { buildLightVolume } from "@/components/games/world3d/light-volume";
import { createDice, hashText, MeshWriter } from "@/components/games/world3d/mesh-writer";
import { EMPTY_RUNTIME, type WorldNode } from "@/rules/world3d/nodes";
import type { PropModel } from "@/rules/world3d/props";
import { openWholePack } from "./open-packs";

const packed = vi.hoisted(() => new Map<string, unknown>());
vi.mock("@/components/games/world3d/prop-models", () => ({ findPackedModel: (name: string) => packed.get(name) ?? null }));
for (const home of ["decor", "structures"])
  for (const pack of Object.keys(JSON.parse(readFileSync(`public/world3d/${home}/manifest.json`, "utf8")).packs)) openWholePack(`public/world3d/${home}`, pack).forEach((model, name) => packed.set(name, model));

/// Шейдер читає світло на стільки метрів уздовж нормалі.
const READ_AHEAD = 0.55;
const DARK_SKY = 0.35;
const AT = [220, 0, 130] as const;

/// Частка верхніх вершин намальованої речі, до яких не доходить небо.
function measureDarkTop(model: PropModel, id: string, scale: number): number {
  const volume = buildLightVolume([{ id, kind: "prop", model, at: AT, yaw: 0, scale }] satisfies WorldNode[], EMPTY_RUNTIME, { min: new Vector3(-8, 0, -8), max: new Vector3(8, 6, 8) }, { isUnderground: false, daylight: 1 });
  const writer = new MeshWriter(true);
  findPropDraw(model)(writer, createDice(hashText(id)), null, "green");
  writer.bake();
  const [spots, normals] = ["position", "normal"].map((name) => writer.build().getAttribute(name) as BufferAttribute);
  const tops = Array.from({ length: spots.count }, (_, index) => index).filter((index) => normals.getY(index) >= 0.7 && spots.getY(index) >= 0.1);
  const read = (index: number, axis: 0 | 1 | 2) => spots.getComponent(index, axis) * scale + AT[axis] / 1000 + normals.getComponent(index, axis) * READ_AHEAD;
  const dark = tops.filter((index) => volume.readSky(read(index, 0), read(index, 1), read(index, 2)) < DARK_SKY).length;
  volume.dispose();
  return tops.length ? dark / tops.length : 1;
}

it("на верх валуна надворі падає небо, хоч яка пласка брила", () => {
  const boulders = ["prop-ccb6eac32886", "prop-23138651450a", "prop-da262496d62f"].flatMap((id) => [1, 1.3, 1.4].map((scale) => measureDarkTop("boulder", id, scale)));
  expect(boulders).toEqual(boulders.map(() => 0));
});

it.each(["crystalCluster", "stalagmite", "ruin-stalagmites", "hayStack"] satisfies PropModel[])("верх речі зі скошеними боками не темний: %s", (model) => {
  expect(measureDarkTop(model, "a", 1)).toBe(0);
});
