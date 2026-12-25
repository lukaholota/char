import { z } from "zod";

/// Лише ті частини glTF 2.0, які ми читаємо. Решта полів відпадає тут і далі не йде.
const index = z.number().int().min(0).max(100_000);
const count = z.number().int().min(0).max(0x7fffffff);
const finite = z.number().refine(Number.isFinite);
const share = z.number().min(0).max(1);
const tuple = (length: number) => z.array(finite).length(length);
const name = z.string().max(400).optional().catch(undefined);
const extensions = z.record(z.string(), z.unknown()).optional();
const texture = z.object({ index, texCoord: z.number().int().min(0).max(7).default(0), extensions }).optional();

const wrap = z.union([z.literal(33071), z.literal(33648), z.literal(10497)]).default(10497);
const accessor = z.object({
  bufferView: index.optional(), byteOffset: count.default(0), componentType: z.number().int(), normalized: z.boolean().default(false), count: count.min(1),
  type: z.enum(["SCALAR", "VEC2", "VEC3", "VEC4", "MAT2", "MAT3", "MAT4"]),
  sparse: z.object({ count: count.min(1), indices: z.object({ bufferView: index, byteOffset: count.default(0), componentType: z.number().int() }), values: z.object({ bufferView: index, byteOffset: count.default(0) }) }).optional(),
});
const material = z.object({
  name, extensions,
  pbrMetallicRoughness: z.object({ baseColorFactor: z.array(share).length(4).default([1, 1, 1, 1]), baseColorTexture: texture, metallicFactor: share.default(1), roughnessFactor: share.default(1), metallicRoughnessTexture: texture }).prefault({}),
  normalTexture: z.object({ index, texCoord: z.number().int().min(0).max(7).default(0), scale: finite.default(1), extensions }).optional(),
  occlusionTexture: z.object({ index, texCoord: z.number().int().min(0).max(7).default(0), strength: share.default(1), extensions }).optional(),
  emissiveTexture: texture, emissiveFactor: z.array(share).length(3).default([0, 0, 0]),
  alphaMode: z.enum(["OPAQUE", "MASK", "BLEND"]).default("OPAQUE"), alphaCutoff: share.default(0.5), doubleSided: z.boolean().default(false),
});
const weights = z.array(finite).max(1000).optional();
const targetNames = z.object({ targetNames: z.array(z.string().max(400)).optional().catch(undefined) }).optional().catch(undefined);
const node = z.object({
  name, mesh: index.optional(), skin: index.optional(), children: z.array(index).default([]),
  matrix: tuple(16).optional(), translation: tuple(3).default([0, 0, 0]), rotation: tuple(4).default([0, 0, 0, 1]), scale: tuple(3).default([1, 1, 1]), weights,
});
const list = <Item extends z.ZodType>(item: Item) => z.array(item).default([]);

export const GLTF_SCHEMA = z.object({
  asset: z.object({ version: z.string(), minVersion: z.string().optional() }),
  extensionsRequired: list(z.string().max(100)), extensionsUsed: list(z.string().max(100)),
  scene: index.optional(), scenes: list(z.object({ nodes: list(index) })), nodes: list(node),
  meshes: list(z.object({ name, weights, extras: targetNames, primitives: z.array(z.object({ attributes: z.record(z.string().max(60), index), indices: index.optional(), material: index.optional(), mode: z.number().int().default(4), targets: list(z.record(z.string().max(60), index)) })) })),
  accessors: list(accessor),
  bufferViews: list(z.object({ buffer: index, byteOffset: count.default(0), byteLength: count.min(1), byteStride: z.number().int().min(4).max(252).optional(), extensions })),
  buffers: list(z.object({ byteLength: count, uri: z.string().optional() })),
  materials: list(material), samplers: list(z.object({ wrapS: wrap, wrapT: wrap })),
  textures: list(z.object({ source: index.optional(), sampler: index.optional(), extensions })), images: list(z.object({ uri: z.string().optional(), bufferView: index.optional(), mimeType: z.string().max(60).optional() })),
  skins: list(z.object({ joints: z.array(index).min(1), inverseBindMatrices: index.optional() })),
  animations: list(z.object({
    name, channels: list(z.object({ sampler: index, target: z.object({ node: index.optional(), path: z.string().max(60) }) })),
    samplers: list(z.object({ input: index, output: index, interpolation: z.enum(["LINEAR", "STEP", "CUBICSPLINE"]).default("LINEAR") })),
  })),
});
export type Gltf = z.infer<typeof GLTF_SCHEMA>;
export type GltfMaterial = Gltf["materials"][number];
