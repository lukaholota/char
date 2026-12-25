import { MeshoptDecoder } from "meshoptimizer";
import { ASSET_EXTENSIONS } from "@/rules/world3d/assets/asset-address";

type Packed = { byteOffset: number; byteLength: number; byteStride: number; count: number; mode: string; filter?: string };
type WrittenGltf = {
  accessors: { bufferView: number; componentType: number; count: number }[];
  bufferViews: { extensions?: Record<string, Packed> }[];
  meshes: { primitives: { attributes: { POSITION: number }; indices: number; targets?: Record<string, number>[] }[] }[];
  animations?: { samplers: { input: number; output: number }[] }[];
};
const [MESHOPT] = ASSET_EXTENSIONS;
const UNSIGNED_SHORT = 5123;

/// Розпаковує щойно записаний файл так само, як це зробить браузер: битий не має дійти до сховища.
export async function checkGlb(file: Uint8Array): Promise<void> {
  await MeshoptDecoder.ready;
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const jsonSize = view.getUint32(12, true);
  const gltf = JSON.parse(new TextDecoder().decode(file.subarray(20, 20 + jsonSize))) as WrittenGltf;
  const bin = file.subarray(28 + jsonSize);
  const unpack = (accessor: number) => {
    const packed = gltf.bufferViews[gltf.accessors[accessor].bufferView].extensions![MESHOPT];
    const bytes = new Uint8Array(packed.count * packed.byteStride);
    MeshoptDecoder.decodeGltfBuffer(bytes, packed.count, packed.byteStride, bin.subarray(packed.byteOffset, packed.byteOffset + packed.byteLength), packed.mode, packed.filter);
    return bytes.buffer;
  };
  for (const { attributes, indices, targets = [] } of gltf.meshes.flatMap(({ primitives }) => primitives)) {
    const positions = new Float32Array(unpack(attributes.POSITION));
    const order = new (gltf.accessors[indices].componentType === UNSIGNED_SHORT ? Uint16Array : Uint32Array)(unpack(indices));
    const vertices = positions.length / 3;
    if (!positions.every(Number.isFinite) || order.some((index: number) => index >= vertices)) throw new Error("Записана модель не читається");
    for (const accessor of [attributes, ...targets].flatMap((set) => Object.values(set))) unpack(accessor);
  }
  for (const accessor of new Set(gltf.animations?.flatMap(({ samplers }) => samplers.flatMap(({ input, output }) => [input, output])))) {
    if (!new Float32Array(unpack(accessor)).every(Number.isFinite)) throw new Error("Записаний рух не читається");
  }
}
