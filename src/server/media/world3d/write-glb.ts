import { MeshoptEncoder } from "meshoptimizer";
import { ASSET_EXTENSIONS } from "@/rules/world3d/assets/asset-address";
import type { FileRig } from "@/rules/world3d/assets/file-rig";
import type { ReadyMaterial, ReadyModel } from "@/rules/world3d/assets/inspect-model";
import { NO_TURN, subtract, type Vector } from "@/rules/world3d/assets/matrix";
import type { Clip, Track } from "@/rules/world3d/assets/read-clips";
import type { FlatPart, PartMorphs } from "@/rules/world3d/assets/read-part";
import { TEXTURE_SLOTS, type TextureSlot } from "@/rules/world3d/assets/pick-textures";
import { OWN_BONES } from "@/rules/world3d/assets/skeleton";
import { buildTextureKey, type LevelTextures } from "./encode-textures";

type Json = Record<string, unknown>;
type Kind = "vertices" | "indices" | "keys";
type Stream = { bytes: Uint8Array; count: number; stride: number; mode: "ATTRIBUTES" | "TRIANGLES"; filter?: "OCTAHEDRAL" | "EXPONENTIAL" };
const [MESHOPT, , WEBP] = ASSET_EXTENSIONS;
const BYTE = 5120, UNSIGNED_BYTE = 5121, UNSIGNED_SHORT = 5123, UNSIGNED_INT = 5125, FLOAT = 5126;
/// Точність дробу: 15 біт на трьохсотметровій скелі — це сантиметр, на людині — соті міліметра.
const POSITION_BITS = 15;
const UV_BITS = 12;
const NORMAL_BITS = 8;
const KEY_BITS = 15;

/// Пише файл із нуля лише з того, що ми прочитали й перевірили: нічого зі сторонньої структури в нього не потрапляє.
export async function writeGlb(parts: readonly FlatPart[], { materials, heads, rig }: ReadyModel, textures: LevelTextures): Promise<Uint8Array> {
  await MeshoptEncoder.ready;
  const file = new GlbWriter();
  const images = new Map([...textures].map(([key, bytes]) => [key, file.addImage(bytes)]));
  const skeleton = rig ?? (heads && buildRoomRig(heads));
  const skin = skeleton && addSkeleton(file, skeleton);
  /// Кожен обʼєкт із формами обличчя — окрема сітка: інакше його рухи змінювали б чужі форми.
  const bodies = [...Map.groupBy(parts, ({ morphs }) => morphs?.node ?? -1)].map(([source, group]) => {
    const primitives = group.map((part) => ({
      attributes: addAttributes(file, part), indices: addIndices(file, part), material: file.push("materials", buildMaterial(file, materials[part.material], images)), ...(part.morphs ? { targets: addTargets(file, part, part.morphs) } : {}),
    }));
    const mesh = file.push("meshes", { primitives, ...(group[0].morphs ? { weights: group[0].morphs.weights, extras: { targetNames: group[0].morphs.names } } : {}) });
    return { source, node: file.push("nodes", { mesh, ...(skin === null ? {} : { skin }) }) };
  });
  const bodyOf = new Map(bodies.map(({ source, node }) => [source, node]));
  if (rig) for (const clip of rig.clips) addClip(file, clip, bodyOf);
  return file.build([...(skeleton ? [0] : []), ...bodies.map(({ node }) => node)]);
}

class GlbWriter {
  private readonly lists: Record<string, Json[]> = {};
  private readonly chunks: Uint8Array[] = [];
  private readonly times = new Map<string, number>();
  private size = 0;
  private unpacked = 0;

  push(list: string, item: Json): number {
    return (this.lists[list] ??= []).push(item) - 1;
  }

  /// Однакові вибірки не повторюємо.
  findOrPush(list: string, item: Json): number {
    const known = (this.lists[list] ?? []).findIndex((one) => JSON.stringify(one) === JSON.stringify(item));
    return known < 0 ? this.push(list, item) : known;
  }

  addImage(bytes: Uint8Array): number {
    return this.push("images", { mimeType: "image/webp", bufferView: this.push("bufferViews", { buffer: 0, byteOffset: this.append(bytes), byteLength: bytes.byteLength }) });
  }

  /// Рухи (keys) у таблиці не позначаються як дані вершин: за стандартом їхні числа йдуть поспіль.
  addStream({ bytes, count, stride, mode, filter }: Stream, accessor: Json, kind: Kind = mode === "ATTRIBUTES" ? "vertices" : "indices"): number {
    const packed = MeshoptEncoder.encodeGltfBuffer(bytes, count, stride, mode);
    const place = { buffer: 0, byteOffset: this.append(packed), byteLength: packed.byteLength, byteStride: stride, count, mode, ...(filter ? { filter } : {}) };
    const bufferView = this.push("bufferViews", {
      buffer: 1, byteOffset: this.unpacked, byteLength: bytes.byteLength, ...(kind === "vertices" ? { byteStride: stride, target: 34962 } : kind === "indices" ? { target: 34963 } : {}), extensions: { [MESHOPT]: place },
    });
    this.unpacked += padToFour(bytes.byteLength);
    return this.push("accessors", { bufferView, count, ...accessor });
  }

  addMatrices(values: Float32Array): number {
    const bytes = new Uint8Array(values.buffer);
    return this.push("accessors", { bufferView: this.push("bufferViews", { buffer: 0, byteOffset: this.append(bytes), byteLength: bytes.byteLength }), componentType: FLOAT, count: values.length / 16, type: "MAT4" });
  }

  /// Кадри в усіх кісток зазвичай спільні: пишемо їх раз.
  addTimes(times: Float32Array): number {
    const bytes = new Uint8Array(times.buffer, times.byteOffset, times.byteLength);
    const key = Buffer.from(bytes).toString("base64");
    const known = this.times.get(key) ?? this.addStream({ bytes, count: times.length, stride: 4, mode: "ATTRIBUTES" }, { componentType: FLOAT, type: "SCALAR", min: [times[0]], max: [times[times.length - 1]] }, "keys");
    this.times.set(key, known);
    return known;
  }

  build(nodes: number[]): Uint8Array {
    const bin = Buffer.concat(this.chunks);
    const used = this.lists.images ? ASSET_EXTENSIONS : ASSET_EXTENSIONS.filter((name) => name !== WEBP);
    const json = Buffer.from(JSON.stringify({
      asset: { version: "2.0", generator: "world-asset" }, extensionsUsed: used, extensionsRequired: used, scene: 0, scenes: [{ nodes }], ...this.lists,
      buffers: [{ byteLength: bin.byteLength }, { byteLength: this.unpacked, extensions: { [MESHOPT]: { fallback: true } } }],
    }));
    const jsonSize = padToFour(json.byteLength);
    const file = Buffer.alloc(28 + jsonSize + bin.byteLength, 0x20);
    [0x46546c67, 2, file.byteLength, jsonSize, 0x4e4f534a].forEach((value, at) => file.writeUInt32LE(value, at * 4));
    file.set(json, 20);
    file.writeUInt32LE(bin.byteLength, 20 + jsonSize);
    file.writeUInt32LE(0x004e4942, 24 + jsonSize);
    file.set(bin, 28 + jsonSize);
    return new Uint8Array(file);
  }

  private append(bytes: Uint8Array): number {
    const start = this.size;
    const padded = new Uint8Array(padToFour(bytes.byteLength));
    padded.set(bytes);
    this.chunks.push(padded);
    this.size += padded.byteLength;
    return start;
  }
}

const padToFour = (size: number) => Math.ceil(size / 4) * 4;

function addAttributes(file: GlbWriter, { positions, normals, uvs, colors, joints, weights }: FlatPart): Json {
  const count = positions.length / 3;
  const addBytes = (values: ArrayLike<number>, extra: Json) => file.addStream({ bytes: Uint8Array.from(values), count, stride: 4, mode: "ATTRIBUTES" }, { componentType: UNSIGNED_BYTE, type: "VEC4", ...extra });
  return {
    POSITION: addFloats(file, positions, 3, POSITION_BITS, findRange(positions)),
    NORMAL: file.addStream({ bytes: MeshoptEncoder.encodeFilterOct(widenNormals(normals), count, 4, 8), count, stride: 4, mode: "ATTRIBUTES", filter: "OCTAHEDRAL" }, { componentType: BYTE, normalized: true, type: "VEC3" }),
    ...(uvs ? { TEXCOORD_0: addFloats(file, uvs, 2, UV_BITS) } : {}),
    ...(colors ? { COLOR_0: addBytes(colors.map((value) => Math.round(Math.min(1, Math.max(0, value)) * 255)), { normalized: true }) } : {}),
    ...(joints && weights ? { JOINTS_0: addBytes(joints, {}), WEIGHTS_0: addBytes(roundWeights(weights), { normalized: true }) } : {}),
  };
}

function addFloats(file: GlbWriter, values: Float32Array, width: 1 | 2 | 3 | 4, bits: number, extra: Json = {}, kind: Kind = "vertices"): number {
  const count = values.length / width;
  return file.addStream({ bytes: MeshoptEncoder.encodeFilterExp(values, count, width * 4, bits), count, stride: width * 4, mode: "ATTRIBUTES", filter: "EXPONENTIAL" }, { componentType: FLOAT, type: width === 1 ? "SCALAR" : `VEC${width}`, ...extra }, kind);
}

/// У файлі форма — це різниця з основою.
function addTargets(file: GlbWriter, part: FlatPart, { shapes }: PartMorphs): Json[] {
  const subtractBase = (shape: Float32Array, base: Float32Array) => shape.map((value, at) => value - base[at]);
  const deltas = shapes.map(({ positions, normals }) => ({ positions: subtractBase(positions, part.positions), normals: subtractBase(normals, part.normals) }));
  const hasNormals = deltas.some(({ normals }) => normals.some((value) => Math.abs(value) > 1e-3));
  return deltas.map(({ positions, normals }) => ({
    POSITION: addFloats(file, positions, 3, POSITION_BITS, findRange(positions)), ...(hasNormals ? { NORMAL: addFloats(file, normals, 3, NORMAL_BITS) } : {}),
  }));
}

function addIndices(file: GlbWriter, { indices, positions }: FlatPart): number {
  const isShort = positions.length / 3 <= 65_535;
  const packed = isShort ? Uint16Array.from(indices) : indices;
  return file.addStream({ bytes: new Uint8Array(packed.buffer, packed.byteOffset, packed.byteLength), count: indices.length, stride: isShort ? 2 : 4, mode: "TRIANGLES" }, { componentType: isShort ? UNSIGNED_SHORT : UNSIGNED_INT, type: "SCALAR" });
}

function widenNormals(normals: Float32Array): Float32Array {
  const wide = new Float32Array((normals.length / 3) * 4);
  for (let at = 0; at < normals.length / 3; at += 1) wide.set(normals.subarray(at * 3, at * 3 + 3), at * 4);
  return wide;
}

/// Сума ваг мусить лишитися повною: інакше вершина відходить до початку координат.
export function roundWeights(weights: Float32Array): Uint8Array {
  const rounded = Uint8Array.from(weights, (value) => Math.round(value * 255));
  for (let at = 0; at < rounded.length; at += 4) {
    const four = rounded.subarray(at, at + 4);
    const heaviest = four.indexOf(Math.max(...four));
    four[heaviest] += 255 - four.reduce((sum, value) => sum + value, 0);
  }
  return rounded;
}

function findRange(positions: Float32Array): Json {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  positions.forEach((value, at) => {
    min[at % 3] = Math.min(min[at % 3], value);
    max[at % 3] = Math.max(max[at % 3], value);
  });
  return { min, max };
}

function buildMaterial(file: GlbWriter, material: ReadyMaterial, images: ReadonlyMap<string, number>): Json {
  const addTexture = (slot: TextureSlot) => {
    const picked = material.textures[slot];
    const source = picked && images.get(buildTextureKey(slot, picked.image));
    if (source === undefined) return null;
    return file.findOrPush("textures", { sampler: file.findOrPush("samplers", { magFilter: 9729, minFilter: 9987, wrapS: picked!.wrapS, wrapT: picked!.wrapT }), extensions: { [WEBP]: { source } } });
  };
  const found = Object.fromEntries(TEXTURE_SLOTS.map((slot) => [slot, addTexture(slot)]));
  const show = (slot: TextureSlot, name: string, extra: Json = {}) => (found[slot] === null ? {} : { [name]: { index: found[slot], ...extra } });
  return {
    pbrMetallicRoughness: { baseColorFactor: material.color, metallicFactor: material.metallic, roughnessFactor: material.roughness, ...show("base", "baseColorTexture"), ...show("rough", "metallicRoughnessTexture") },
    ...show("normal", "normalTexture", { scale: material.normalScale }), ...show("occlusion", "occlusionTexture", { strength: material.occlusionStrength }), ...show("glow", "emissiveTexture"),
    emissiveFactor: material.emissiveFactor, alphaMode: material.alphaMode, ...(material.alphaMode === "MASK" ? { alphaCutoff: material.alphaCutoff } : {}), doubleSided: material.doubleSided,
  };
}

/// Той самий скелет, що в наших героїв, лише з власними довжинами кісток: рушій рухів водить обох однаково.
function buildRoomRig(heads: readonly Vector[]): Pick<FileRig, "nodes" | "joints"> {
  return {
    nodes: OWN_BONES.map(({ name, parent }, bone) => ({ name, parent, place: { move: parent < 0 ? heads[bone] : subtract(heads[bone], heads[parent]), turn: NO_TURN, scale: [1, 1, 1] } })),
    joints: heads.map(([x, y, z], node) => ({ node, inverse: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -x, -y, -z, 1] })),
  };
}

/// Вузли скелета йдуть першими, тож їхні номери у файлі ті самі, що й у скелеті.
function addSkeleton(file: GlbWriter, { nodes, joints }: Pick<FileRig, "nodes" | "joints">): number {
  const children = nodes.map((): number[] => []);
  nodes.forEach(({ parent }, at) => parent >= 0 && children[parent].push(at));
  nodes.forEach(({ name, place }, at) => file.push("nodes", {
    name, ...("matrix" in place ? { matrix: place.matrix } : { translation: place.move, rotation: place.turn, scale: place.scale }), ...(children[at].length ? { children: children[at] } : {}),
  }));
  return file.push("skins", { joints: joints.map(({ node }) => node), skeleton: 0, inverseBindMatrices: file.addMatrices(Float32Array.from(joints.flatMap(({ inverse }) => inverse))) });
}

function addClip(file: GlbWriter, { name, tracks }: Clip, bodyOf: ReadonlyMap<number, number>) {
  const samplers = tracks.map((track) => ({ input: file.addTimes(track.times), output: addKeys(file, track), interpolation: track.mode }));
  const channels = tracks.map(({ node, path }, sampler) => ({ sampler, target: { node: path === "weights" ? bodyOf.get(node)! : node, path } }));
  file.push("animations", { name, samplers, channels });
}

const addKeys = (file: GlbWriter, { path, values }: Track) => addFloats(file, values, path === "weights" ? 1 : path === "rotation" ? 4 : 3, KEY_BITS, {}, "keys");
