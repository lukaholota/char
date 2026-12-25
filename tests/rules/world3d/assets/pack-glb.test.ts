import { expect, it } from "vitest";
import { BinChunks, packGlb } from "@/rules/world3d/assets/pack-glb";
import { openGlb } from "@/rules/world3d/assets/read-glb";

it("файл без геометрії не має порожнього шматка даних і відкривається", () => {
  const file = packGlb({ asset: { version: "2.0" }, nodes: [{ name: "Порожній вузол" }] }, new BinChunks().join());
  const view = new DataView(file.buffer);
  expect([view.getUint32(8, true), 20 + view.getUint32(12, true)]).toEqual([file.byteLength, file.byteLength]);
  expect(openGlb(file).gltf.nodes[0].name).toBe("Порожній вузол");
});
