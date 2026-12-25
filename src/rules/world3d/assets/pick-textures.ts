import type { Gltf, GltfMaterial } from "./gltf-schema";

export const TEXTURE_SLOTS = ["base", "normal", "rough", "occlusion", "glow"] as const;
export type TextureSlot = (typeof TEXTURE_SLOTS)[number];
type Wrap = { wrapS: number; wrapT: number };
export type PickedTexture = Wrap & { image: number };
export type UvPlacement = { set: number; offset: number[]; scale: number[]; rotation: number };
export type PickedTextures = { uv: UvPlacement; slots: Partial<Record<TextureSlot, PickedTexture>>; isTrimmed: boolean };

const isPair = (value: unknown): value is number[] => Array.isArray(value) && value.length === 2 && value.every(Number.isFinite);

/// Лишаємо одну розгортку на матеріал: ту, за якою лежить колір. Текстури з іншою розгорткою лягли б криво, тож їх пропускаємо.
export function pickTextures(gltf: Gltf, material: GltfMaterial | undefined): PickedTextures {
  const pbr = material?.pbrMetallicRoughness;
  const listed = { base: pbr?.baseColorTexture, normal: material?.normalTexture, rough: pbr?.metallicRoughnessTexture, occlusion: material?.occlusionTexture, glow: material?.emissiveTexture };
  const found = TEXTURE_SLOTS.flatMap((slot) => {
    const info = listed[slot];
    const image = info && findImage(gltf, info.index);
    return info && image !== null && image !== undefined ? [{ slot, uv: readPlacement(info), picked: { image, ...findWrap(gltf, info.index) } }] : [];
  });
  const uv = found[0]?.uv ?? { set: 0, offset: [0, 0], scale: [1, 1], rotation: 0 };
  const kept = found.filter((one) => JSON.stringify(one.uv) === JSON.stringify(uv));
  return { uv, slots: Object.fromEntries(kept.map(({ slot, picked }) => [slot, picked])), isTrimmed: kept.length < Object.values(listed).filter(Boolean).length };
}

function readPlacement({ texCoord, extensions }: { texCoord: number; extensions?: Record<string, unknown> }): UvPlacement {
  const placement = (extensions?.KHR_texture_transform ?? {}) as { offset?: unknown; scale?: unknown; rotation?: unknown; texCoord?: unknown };
  return {
    set: placement.texCoord === 0 || placement.texCoord === 1 ? placement.texCoord : texCoord,
    offset: isPair(placement.offset) ? placement.offset : [0, 0], scale: isPair(placement.scale) ? placement.scale : [1, 1],
    rotation: typeof placement.rotation === "number" && Number.isFinite(placement.rotation) ? placement.rotation : 0,
  };
}

function findImage({ textures, images }: Gltf, at: number): number | null {
  const texture = textures[at];
  const webp = (texture?.extensions?.EXT_texture_webp as { source?: unknown } | undefined)?.source;
  const image = typeof webp === "number" ? webp : texture?.source;
  return image !== undefined && images[image] ? image : null;
}

const findWrap = ({ textures, samplers }: Gltf, at: number): Wrap => samplers[textures[at].sampler ?? -1] ?? { wrapS: 10497, wrapT: 10497 };

export function placeUvs(uvs: Float32Array, { offset, scale, rotation }: UvPlacement) {
  const [sin, cos] = [Math.sin(rotation), Math.cos(rotation)];
  for (let at = 0; at < uvs.length; at += 2) {
    const [u, v] = [uvs[at] * scale[0], uvs[at + 1] * scale[1]];
    uvs[at] = cos * u + sin * v + offset[0];
    uvs[at + 1] = cos * v - sin * u + offset[1];
  }
}
