import { BufferAttribute, BufferGeometry, Vector3 } from "three";
import { loadHeroPack, type HeroPack } from "../hero/hero-pack";
import type { Tint } from "../mesh-writer";
import { findLayerIndex, findTileMeters, SURFACE_LAYERS, type SurfaceLayer } from "../surface-layers";

type Axis = "x" | "y" | "z";
type ModelFacts = { layers: string[]; dye: Tint | null; box: [Triple, Triple]; pieces?: Record<string, { pivot: Triple; axis: Axis; limit: number }> };
type Triple = [number, number, number];
type NearFacts = { spotStep: number; uvStep: number; models: Record<string, Pick<ModelFacts, "layers">> };
type PackFacts = { spotStep: number; uvStep: number; models: Record<string, ModelFacts> };

/// шар, хитання, світіння, фарба, мох
const FACTS = 5;

/// Найдокладніший рівень їде окремим файлом, тож спершу його немає; слабкому екрану він і не потрібен.
export type ModelLevels = [near: BufferGeometry | null, middle: BufferGeometry, far: BufferGeometry];
/// Рухома частина: сітка починається в точці осі, limit — кут «відчинено» в радіанах.
export type ModelPiece = { pivot: Vector3; axis: Axis; limit: number; levels: ModelLevels };
export type PackedModel = { size: Vector3; middle: Vector3; dye: Tint | null; levels: ModelLevels; pieces: Readonly<Record<string, ModelPiece>> };

/// Формат описано в scripts/world3d/decor/build.py.
export const loadModelPack = async (url: string) => openModelPack(await loadHeroPack<PackFacts>(url));
export const loadNearLevels = async (url: string, models: ReadonlyMap<string, PackedModel>) => addNearLevels(await loadHeroPack<NearFacts>(url), models);

export function addNearLevels(pack: HeroPack<NearFacts>, models: ReadonlyMap<string, PackedModel>) {
  for (const [name, { layers }] of Object.entries(pack.models)) {
    const known = layers.map((layer) => findKnownLayer(name, layer));
    const { levels, pieces } = models.get(name)!;
    levels[0] = buildGeometry(pack, `${name}0`, known);
    for (const [piece, { levels: moving }] of Object.entries(pieces)) moving[0] = buildGeometry(pack, `${name}.${piece}0`, known);
  }
}

export function openModelPack(pack: HeroPack<PackFacts>): Map<string, PackedModel> {
  return new Map(Object.entries(pack.models).map(([name, facts]) => [name, unpackModel(pack, name, facts)]));
}

function unpackModel(pack: HeroPack<PackFacts>, name: string, { layers, dye, box, pieces = {} }: ModelFacts): PackedModel {
  const known = layers.map((layer) => findKnownLayer(name, layer));
  const readLevels = (key: string): ModelLevels => [null, buildGeometry(pack, `${key}1`, known), buildGeometry(pack, `${key}2`, known)];
  const [low, high] = box.map((corner) => new Vector3(...corner).multiplyScalar(0.001));
  return {
    size: high.clone().sub(low), middle: low.add(high).multiplyScalar(0.5), dye, levels: readLevels(name),
    pieces: Object.fromEntries(Object.entries(pieces).map(([piece, { pivot, axis, limit }]) => [piece, { pivot: new Vector3(...pivot), axis, limit, levels: readLevels(`${name}.${piece}`) }])),
  };
}

function findKnownLayer(model: string, layer: string): SurfaceLayer {
  const known = SURFACE_LAYERS.find((name) => name === layer);
  if (!known) throw new Error(`Модель «${model}» просить невідомий матеріал «${layer}»`);
  return known;
}

/// Ті самі пʼять атрибутів, що й у MeshWriter; meta.y — чи бере вершина барву предмета, meta.w — світіння або мох зі знаком мінус.
function buildGeometry({ read, spotStep, uvStep }: HeroPack<NearFacts>, key: string, layers: readonly SurfaceLayer[]): BufferGeometry {
  const facts = read(`${key}.facts`);
  const uvs = Float32Array.from(read(`${key}.uv`));
  const count = facts.length / FACTS;
  const meta = new Float32Array(count * 4);
  for (let vertex = 0; vertex < count; vertex += 1) {
    const [layerAt, sway, glow, isDyed, moss] = facts.subarray(vertex * FACTS, vertex * FACTS + FACTS);
    const layer = layers[layerAt];
    const scale = uvStep / findTileMeters(layer);
    uvs[vertex * 2] *= scale;
    uvs[vertex * 2 + 1] *= scale;
    meta.set([findLayerIndex(layer), isDyed, sway / 100, (moss ? -moss : glow) / 100], vertex * 4);
  }
  const index = read(`${key}.index`);
  const normals = Int8Array.from(read(`${key}.normal`));
  /// Нульова нормаль виродженої грані у шейдері стає NaN, а спалах роздуває його у світлу пляму.
  for (let at = 0; at < normals.length; at += 3) if (!normals[at] && !normals[at + 1] && !normals[at + 2]) normals[at + 1] = 127;
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(Float32Array.from(read(`${key}.spot`), (value) => value * spotStep), 3));
  geometry.setAttribute("normal", new BufferAttribute(normals, 3, true));
  geometry.setAttribute("uv", new BufferAttribute(uvs, 2));
  geometry.setAttribute("color", new BufferAttribute(Uint8Array.from(read(`${key}.color`)), 3, true));
  geometry.setAttribute("meta", new BufferAttribute(meta, 4));
  geometry.setIndex(new BufferAttribute(count > 65535 ? Uint32Array.from(index) : Uint16Array.from(index), 1));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}
