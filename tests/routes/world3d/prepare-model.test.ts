import sharp from "sharp";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "meshoptimizer";
import type { Mesh, SkinnedMesh } from "three";
import { describe, expect, it } from "vitest";
import { DEFAULT_FITS } from "@/rules/world3d/assets/fit-model";
import { ASSET_LEVELS } from "@/rules/world3d/assets/limits";
import { OWN_BONES } from "@/rules/world3d/assets/skeleton";
import { draftBox, draftMannequin, GlbDraft, listMixamoJoints } from "../../rules/world3d/assets/build-glb";
import { prepareModel, type ModelUpload } from "@/server/media/world3d/prepare-model";

const prepare = (bytes: Uint8Array, change: Partial<ModelUpload> = {}) => prepareModel({ bytes, thumbnail: null, purpose: "prop", fit: DEFAULT_FITS[change.purpose ?? "prop"], ...change });
const readJson = (glb: Uint8Array) => JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + new DataView(glb.buffer, glb.byteOffset).getUint32(12, true))));
const load = (glb: Uint8Array) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(glb.slice().buffer, "");

/// Горбиста куля: rings × rings × 2 трикутників.
function draftBall(rings: number, isFaceted = false): GlbDraft {
  const draft = new GlbDraft();
  const spots: number[][] = [];
  for (let row = 0; row <= rings; row += 1) for (let column = 0; column <= rings; column += 1) {
    const [tilt, turn] = [(row / rings) * Math.PI, (column / rings) * 2 * Math.PI];
    const reach = 1 + 0.05 * Math.sin(turn * 9) * Math.sin(tilt * 7);
    spots.push([reach * Math.sin(tilt) * Math.cos(turn), reach * Math.cos(tilt), reach * Math.sin(tilt) * Math.sin(turn)]);
  }
  const indices: number[] = [];
  for (let row = 0; row < rings; row += 1) for (let column = 0; column < rings; column += 1) {
    const at = row * (rings + 1) + column;
    indices.push(at, at + 1, at + rings + 1, at + 1, at + rings + 2, at + rings + 1);
  }
  const corners = isFaceted ? indices.map((index) => spots[index]) : spots;
  const attributes = { POSITION: draft.addNumbers(corners.flat(), 3), TEXCOORD_0: draft.addNumbers(corners.flatMap(([x, y]) => [x, y]), 2) };
  draft.gltf.meshes.push({ primitives: [{ attributes, indices: draft.addNumbers(isFaceted ? indices.map((_, at) => at) : indices, 1, "int"), material: 0 }] });
  draft.gltf.materials.push({});
  draft.gltf.nodes.push({ mesh: 0 });
  return draft;
}

async function addPicture(draft: GlbDraft, side: number) {
  const picture = await sharp({ create: { width: side, height: side, channels: 3, background: "#805030", noise: { type: "gaussian", mean: 120, sigma: 20 } } }).png().withMetadata({ exif: { IFD0: { Copyright: "таємний підпис" } } }).toBuffer();
  draft.gltf.images.push({ mimeType: "image/png", bufferView: draft.addBytes(new Uint8Array(picture)) });
  draft.gltf.textures.push({ source: 0 });
  draft.gltf.materials[0] = { pbrMetallicRoughness: { baseColorTexture: { index: 0 } }, normalTexture: { index: 0 } };
}

describe("підготовка завантаженої моделі", () => {
  it("маленька модель переживає запис і читається тим самим завантажувачем, що в кімнаті", async () => {
    const { files, report } = await prepare(draftBox().build());
    expect(report).toMatchObject({ triangles: 12, sizeMm: [2000, 1000, 1000], isRigged: false });
    expect([...files.keys()]).toEqual(["0.glb", "1.glb", "2.glb"]);
    const { scene } = await load(files.get("0.glb")!);
    const box = scene.getObjectByProperty("isMesh", true) as Mesh;
    box.geometry.computeBoundingBox();
    expect(box.geometry.boundingBox!.min.toArray().map((value) => Math.round(value * 1000))).toEqual([-1000, 0, -500]);
    expect(box.geometry.index!.count).toBe(36);
    expect(box.material).toMatchObject({ isMeshStandardMaterial: true });
  });

  it.each([["гладка", false], ["рублена, де кожна грань окрема", true]])("важка модель легшає до меж кожного рівня: %s", async (_, isFaceted) => {
    const { files, report } = await prepare(draftBall(260, isFaceted).build());
    report.levels.forEach(({ triangles }, level) => {
      expect(triangles).toBeLessThanOrEqual(ASSET_LEVELS.prop[level].triangles * 1.15);
      expect(triangles).toBeGreaterThan(ASSET_LEVELS.prop[level].triangles * 0.3);
    });
    const ball = (await load(files.get("2.glb")!)).scene.getObjectByProperty("isMesh", true) as Mesh;
    ball.geometry.computeBoundingSphere();
    expect(ball.geometry.boundingSphere!.radius).toBeGreaterThan(0.95);
    expect(ball.geometry.boundingSphere!.radius).toBeLessThan(1.15);
  }, 60_000);

  it("герой виходить на нашому скелеті, з повною вагою кісток і своїм зростом", async () => {
    const { files, report } = await prepare(draftMannequin(listMixamoJoints()).build(), { purpose: "character" });
    expect(report).toMatchObject({ isRigged: true });
    expect(report.sizeMm[1]).toBe(1800);
    const body = (await load(files.get("0.glb")!)).scene.getObjectByProperty("isSkinnedMesh", true) as SkinnedMesh;
    expect(body.skeleton.bones.map(({ name }) => name)).toEqual(OWN_BONES.map(({ name }) => name));
    const weights = body.geometry.getAttribute("skinWeight");
    for (let at = 0; at < weights.count; at += 1) expect(weights.getX(at) + weights.getY(at) + weights.getZ(at) + weights.getW(at)).toBeCloseTo(1, 2);
    body.skeleton.update();
    const [x, y, z] = [0, 1, 2].map((axis) => body.geometry.getAttribute("position").getComponent(0, axis));
    expect(body.applyBoneTransform(0, body.position.clone().set(x, y, z)).toArray().map((value) => Math.round(value * 100))).toEqual([x, y, z].map((value) => Math.round(value * 100)));
  });

  it("картинки зменшені за рівнем, перекодовані у webp і без чужих підписів", async () => {
    const draft = draftBox();
    await addPicture(draft, 1500);
    const { files } = await prepare(draft.build());
    const sides = await Promise.all(["0.glb", "1.glb", "2.glb"].map(async (name) => {
      const glb = files.get(name as "0.glb")!;
      const gltf = readJson(glb);
      const view = gltf.bufferViews[gltf.images[0].bufferView];
      const start = 28 + new DataView(glb.buffer, glb.byteOffset).getUint32(12, true) + view.byteOffset;
      const { width, format, exif } = await sharp(glb.subarray(start, start + view.byteLength)).metadata();
      expect({ format, exif, count: gltf.images.length }).toEqual({ format: "webp", exif: undefined, count: 2 });
      return width;
    }));
    expect(sides).toEqual([1500, 1024, 512]);
    expect(Buffer.from(files.get("0.glb")!).includes("таємний підпис")).toBe(false);
  });

  it("битий вміст картинки — ясна відмова з її номером, а не падіння", async () => {
    const draft = draftBox();
    await addPicture(draft, 64);
    const file = draft.build();
    const start = Buffer.from(file).indexOf(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    file.fill(7, start + 60, start + 400);
    await expect(prepare(file)).rejects.toThrow("Картинку №1 не вдалося прочитати");
  });

  it("поверх черги з трьох моделей — відмова, а черга живе далі", async () => {
    const bytes = draftBox().build();
    const results = await Promise.allSettled(Array.from({ length: 5 }, () => prepare(bytes)));
    expect(results.map(({ status }) => status)).toEqual(["fulfilled", "fulfilled", "fulfilled", "rejected", "rejected"]);
    await expect(prepare(bytes)).resolves.toBeTruthy();
    await expect(prepare(new Uint8Array(40))).rejects.toThrow();
    await expect(prepare(bytes)).resolves.toBeTruthy();
  });
});

describe("перевірка Khronos", () => {
  it("несправний файл, який пройшов наші межі, відхиляється з кодом і місцем", async () => {
    const lost = draftBox().build((gltf) => Object.assign(gltf, { cameras: [{ type: "perspective" }] }));
    await expect(prepare(lost)).rejects.toThrow(/не пройшов перевірку glTF: .+\(UNDEFINED_PROPERTY, \/cameras\/0/);
  });

  it("те, що ми самі виправляємо, не відхиляє файл, а потрапляє у звіт", async () => {
    const draft = draftBox();
    const [primitive] = draft.gltf.meshes[0].primitives as { attributes: Record<string, number> }[];
    primitive.attributes.NORMAL = draft.addNumbers(Array.from({ length: 24 }, (_, at) => (at % 3 === 1 ? 3 : 0)), 3);
    const { report } = await prepare(draft.build((gltf) => Object.assign(gltf, { extras: 1, unknownThing: true })));
    expect(report.notes.join("\n")).toMatch(/Виправлено у файлі: .*нормалі не одиничної довжини.*\n.*Khronos.*UNEXPECTED_PROPERTY/);
  });
});
