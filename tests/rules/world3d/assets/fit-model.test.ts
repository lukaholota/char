import { describe, expect, it } from "vitest";
import { ASSET_LEVEL_NUMBERS, buildLevelFile, buildRoomAssetUrl, isAssetFile } from "@/rules/world3d/assets/asset-address";
import { DEFAULT_FITS, findBounds, parseAssetFit, type AssetFit } from "@/rules/world3d/assets/fit-model";
import { inspectModel } from "@/rules/world3d/assets/inspect-model";
import { readImageSize } from "@/rules/world3d/assets/read-image-size";
import { buildPngHeader, draftBox, GlbDraft } from "./build-glb";

const inspect = (draft: GlbDraft | Uint8Array, fit: Partial<AssetFit> = {}) => {
  const inspected = inspectModel(draft instanceof Uint8Array ? draft : draft.build(), "prop", { ...DEFAULT_FITS.prop, ...fit });
  if (!inspected.ok) throw new Error(inspected.reason);
  return inspected;
};
const round = (values: readonly number[]) => values.map((value) => Math.round(value * 1000) / 1000 + 0);

describe("вирівнювання моделі", () => {
  it.each<[string, Partial<AssetFit>, number[], number[]]>([
    ["стоїть на підлозі", {}, [-1, 0, -0.5], [1, 1, 0.5]], ["навколо середини", { pivot: "center" }, [-1, -0.5, -0.5], [1, 0.5, 0.5]],
    ["поворот", { yaw: 1 }, [-0.5, 0, -1], [0.5, 1, 1]], ["покладено на бік", { tilt: 1, pivot: "file" }, [-1, -0.5, 0], [1, 0.5, 1]],
    ["висота", { heightMm: 3000 }, [-3, 0, -1.5], [3, 3, 1.5]],
  ])("%s", (_, fit, min, max) => {
    const { model, report } = inspect(draftBox(), fit);
    const bounds = findBounds(model.parts);
    expect([round(bounds.min), round(bounds.max)]).toEqual([min, max]);
    expect(report.sizeMm).toEqual(max.map((value, axis) => Math.round((value - min[axis]) * 1000)));
  });

  it("складені перетворення вузлів лягають у саму геометрію, дзеркало не вивертає граней", () => {
    const draft = draftBox();
    draft.gltf.nodes = [{ translation: [10, 0, 0], children: [1] }, { mesh: 0, scale: [-1, 2, 1], rotation: [0, 0, 0, 1] }];
    const { model } = inspect(draft, { pivot: "file" });
    expect(round(findBounds(model.parts).max)).toEqual([11, 2, 0.5]);
    const [{ positions, indices, normals }] = model.parts;
    const read = (index: number) => [0, 1, 2].map((axis) => positions[indices[index] * 3 + axis]);
    const [a, b, c] = [read(6), read(7), read(8)];
    expect((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])).toBeGreaterThan(0);
    expect(normals[indices[6] * 3 + 1]).toBeGreaterThan(0);
  });

  it("matrix замість окремих перетворень", () => {
    const draft = draftBox();
    draft.gltf.nodes = [{ mesh: 0, matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 5, 0, 1] }];
    expect(round(findBounds(inspect(draft, { pivot: "file" }).model.parts).min)).toEqual([-1, 5, -0.5]);
  });

  it("налаштування з чужих рук перевіряються", () => {
    expect(parseAssetFit(DEFAULT_FITS.character)).toEqual(DEFAULT_FITS.character);
    for (const bad of [null, {}, { ...DEFAULT_FITS.prop, yaw: 4 }, { ...DEFAULT_FITS.prop, heightMm: 1e9 }, { ...DEFAULT_FITS.prop, pivot: "moon" }]) expect(parseAssetFit(bad)).toBeNull();
  });
});

describe("матеріали й частини", () => {
  it("частини одного матеріалу зливаються, складні ефекти спрощено з поясненням", () => {
    const draft = draftBox();
    draft.gltf.materials[0].extensions = { KHR_materials_transmission: { transmissionFactor: 1 } };
    draft.gltf.nodes = [{ mesh: 0 }, { mesh: 0, translation: [3, 0, 0] }];
    const { model, report } = inspect(draft);
    expect(model.parts).toHaveLength(1);
    expect(report).toMatchObject({ triangles: 24, materials: 1, textures: 0, isRigged: false });
    expect(Math.max(...model.parts[0].indices)).toBe(15);
    expect(report.notes.join()).toMatch(/спрощено/);
  });

  it("колір вершин доповнюється там, де його не було", () => {
    const draft = draftBox();
    const [primitive] = draft.gltf.meshes[0].primitives as { attributes: Record<string, number> }[];
    draft.gltf.meshes.push({ primitives: [{ ...primitive, attributes: { ...primitive.attributes, COLOR_0: draft.addNumbers(new Array(24).fill(0.25), 3) } }] });
    draft.gltf.nodes.push({ mesh: 1 });
    const { colors } = inspect(draft).model.parts[0];
    expect([...colors!.subarray(0, 4), ...colors!.subarray(32, 36)]).toEqual([1, 1, 1, 1, 0.25, 0.25, 0.25, 1]);
  });

  it("лишає текстури однієї розгортки й запікає її зсув", () => {
    const draft = draftBox();
    const image = draft.addBytes(buildPngHeader(256, 128));
    const [primitive] = draft.gltf.meshes[0].primitives as { attributes: Record<string, number> }[];
    primitive.attributes.TEXCOORD_1 = draft.addNumbers(new Array(16).fill(0.5), 2);
    draft.gltf.images.push({ bufferView: image });
    draft.gltf.textures.push({ source: 0, sampler: 0 }, { extensions: { EXT_texture_webp: { source: 0 } } }, { source: 44 });
    Object.assign(draft.gltf, { samplers: [{ wrapS: 33071 }] });
    const moved = { KHR_texture_transform: { offset: [0.5, 0], scale: [2, 2], rotation: 0 } };
    draft.gltf.materials[0] = {
      pbrMetallicRoughness: { baseColorTexture: { index: 0, extensions: moved }, metallicRoughnessTexture: { index: 1, extensions: moved } },
      normalTexture: { index: 0, texCoord: 1 }, emissiveTexture: { index: 2 },
    };
    const { model, report } = inspect(draft);
    expect(model.materials[0].textures).toEqual({ base: { image: 0, wrapS: 33071, wrapT: 10497 }, rough: { image: 0, wrapS: 10497, wrapT: 10497 } });
    expect([...model.parts[0].uvs!.subarray(0, 2)]).toEqual([0.5, 0.5]);
    expect(report).toMatchObject({ textures: 1 });
    expect(report.notes.join()).toMatch(/інша розгортка/);
  });

  it("попереджає про все, що не переноситься", () => {
    const draft = draftBox();
    const [primitive] = draft.gltf.meshes[0].primitives as Record<string, unknown>[];
    draft.gltf.meshes[0].primitives = [{ ...primitive, targets: [{}] }, { ...primitive, mode: 1 }];
    Object.assign(draft.gltf, { animations: [{ name: "Idle", channels: [], samplers: [] }] });
    const notes = inspect(draft).report.notes.join(" ");
    for (const part of [/Лінії/, /shape keys/, /Рухи з файла/]) expect(notes).toMatch(part);
  });
});

describe("розмір картинки із заголовка", () => {
  const webp = (kind: string, fill: (view: DataView, bytes: Uint8Array) => void) => {
    const bytes = new Uint8Array(40);
    bytes.set(new TextEncoder().encode("RIFF    WEBP" + kind));
    fill(new DataView(bytes.buffer), bytes);
    return bytes;
  };
  const jpeg = (...segments: number[]) => Uint8Array.from([0xff, 0xd8, ...segments, ...new Array(40).fill(0)]);
  it.each<[string, Uint8Array, object | null]>([
    ["png", buildPngHeader(640, 480), { type: "png", width: 640, height: 480 }],
    ["webp із втратами", webp("VP8 ", (view) => [view.setUint16(26, 300, true), view.setUint16(28, 200, true)]), { type: "webp", width: 300, height: 200 }],
    ["webp без втрат", webp("VP8L", (view) => view.setUint32(21, 99 | (49 << 14), true)), { type: "webp", width: 100, height: 50 }],
    ["webp розширений", webp("VP8X", (_view, bytes) => bytes.set([99, 0, 0, 49, 0, 0], 24)), { type: "webp", width: 100, height: 50 }],
    ["webp невідомий", webp("ABCD", () => undefined), null],
    ["jpeg", jpeg(0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xff, 0xc0, 0, 17, 8, 0, 50, 0, 100), { type: "jpeg", width: 100, height: 50 }],
    ["jpeg без кадру", jpeg(0xff, 0xe0, 0, 4, 0, 0), null], ["порожня картинка", buildPngHeader(0, 10), null], ["закоротка", new Uint8Array(8), null],
  ])("%s", (_, bytes, size) => expect(readImageSize(bytes)).toEqual(size));
});

it("адреси моделей складаються в одному місці", () => {
  const model = { assetId: 7, version: 3 };
  expect(ASSET_LEVEL_NUMBERS.map((level) => buildRoomAssetUrl(1, 2, model, buildLevelFile(level)))[2]).toBe("/api/game-sessions/1/scenes/2/world/assets/7/3/2.glb");
  expect(["0.glb", "3.glb", "source.glb", "toString"].filter(isAssetFile)).toEqual(["0.glb"]);
});
