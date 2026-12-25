import { BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, Mesh, type Material } from "three";
import { AssetRefusal, ASSET_LIMITS, requireWithin } from "@/rules/world3d/assets/limits";
import { BinChunks, packGlb } from "@/rules/world3d/assets/pack-glb";
import type { MeshImage, MeshMaterial } from "./read-mtl";

export const MESH_UNITS = { mm: 0.001, cm: 0.01, inch: 0.0254, m: 1 } as const;
export const MESH_FINISHES = { matte: { metallicFactor: 0, roughnessFactor: 0.9 }, satin: { metallicFactor: 0, roughnessFactor: 0.45 }, metal: { metallicFactor: 1, roughnessFactor: 0.4 } } as const;
/// Чого немає у файлі .obj чи .stl, тож вирішує людина.
export type MeshLook = { unit: keyof typeof MESH_UNITS; up: "y" | "z"; color: string; finish: keyof typeof MESH_FINISHES; stand: "none" | "round" | "square" };
export const DEFAULT_MESH_LOOK: MeshLook = { unit: "mm", up: "z", color: "#8d8a84", finish: "matte", stand: "none" };

const STAND = { color: "#2b2826", margin: 1.12, thickness: 0.05 };
/// Гостріший кут лишається ребром, плавніший згладжується.
const CREASE_ANGLE = (40 * Math.PI) / 180;

/// Шматок сітки одного матеріалу; material — його назва в .mtl.
type Piece = { geometry: BufferGeometry; material: string };
type Part = { geometry: BufferGeometry; material: MeshMaterial };

/// Перетворює мініатюру для друку чи простий декор на .glb. Матеріали беремо з .mtl, коли його вибрали разом із .obj, інакше — один на все. Скелета в таких файлах не буває.
export async function convertMesh(bytes: Uint8Array, kind: "obj" | "stl", look: MeshLook, files: ReadonlyMap<string, Uint8Array> = new Map()): Promise<Uint8Array> {
  const pieces = kind === "stl" ? await readStl(bytes) : await readObj(bytes);
  const materials = kind === "obj" ? await readMaterials(pieces, files) : new Map<string, MeshMaterial>();
  const plain = buildPlain(look.color, look.finish);
  const groups = [...new Set([...materials.keys(), ""])].map((name) => ({ material: materials.get(name) ?? plain, geometries: pieces.filter(({ material }) => (materials.has(material) ? material : "") === name).map(({ geometry }) => geometry) }));
  const { figure, cut } = await smoothFigure(groups.map(({ geometries }) => geometries));
  const scale = MESH_UNITS[look.unit];
  figure.scale(scale, scale, scale);
  if (look.up === "z") figure.rotateX(-Math.PI / 2);
  const parts: Part[] = groups.flatMap(({ material }, group) => cut(group, material.image).map((geometry) => ({ geometry, material })));
  if (look.stand !== "none") parts.push({ geometry: buildStand(figure, look.stand), material: buildPlain(STAND.color, "satin") });
  return writeParts(parts);
}

const buildPlain = (color: string, finish: keyof typeof MESH_FINISHES): MeshMaterial => ({ color: [...new Color(color).toArray(), 1], pbr: MESH_FINISHES[finish] });

async function readMaterials(pieces: readonly Piece[], files: ReadonlyMap<string, Uint8Array>): Promise<Map<string, MeshMaterial>> {
  const texts = [...files].filter(([name]) => name.toLowerCase().endsWith(".mtl")).map(([, bytes]) => new TextDecoder().decode(bytes));
  if (!texts.length) return new Map();
  const { readMtl } = await import("./read-mtl");
  return readMtl(texts.join("\n"), [...new Set(pieces.map(({ material }) => material))], files);
}

async function readStl(bytes: Uint8Array): Promise<Piece[]> {
  const { STLLoader } = await import("three/examples/jsm/loaders/STLLoader.js");
  requireStlSize(bytes);
  return parseSafely(() => [{ geometry: new STLLoader().parse(bytes.slice().buffer), material: "" }]);
}

/// Кількість трикутників двійкового файлу записано в заголовку. Звіряємо її з розміром, перш ніж під неї виділять памʼять.
function requireStlSize(bytes: Uint8Array) {
  const count = bytes.byteLength >= 84 ? new DataView(bytes.buffer, bytes.byteOffset).getUint32(80, true) : 0;
  const size = 84 + count * 50;
  if (bytes.byteLength !== size && new TextDecoder().decode(bytes.subarray(0, 512)).trimStart().startsWith("solid")) return;
  if (bytes.byteLength < size) throw new AssetRefusal("Файл .stl пошкоджено: у ньому менше даних, ніж заявлено. Збережіть його ще раз.");
  requireTriangles(count);
}

async function readObj(bytes: Uint8Array): Promise<Piece[]> {
  const { OBJLoader } = await import("three/examples/jsm/loaders/OBJLoader.js");
  const pieces: Piece[] = [];
  parseSafely(() => new OBJLoader().parse(new TextDecoder().decode(bytes))).traverse((object) => {
    if (object instanceof Mesh) pieces.push(...splitByMaterial(object.geometry as BufferGeometry, object.material as Material | Material[]));
  });
  return pieces;
}

function splitByMaterial(geometry: BufferGeometry, material: Material | Material[]): Piece[] {
  if (!Array.isArray(material)) return [{ geometry, material: material.name }];
  return geometry.groups.map(({ start, count, materialIndex = 0 }) => ({ geometry: sliceGeometry(geometry, start, count), material: material[materialIndex].name }));
}

function sliceGeometry({ attributes }: BufferGeometry, start: number, count: number): BufferGeometry {
  const slice = new BufferGeometry();
  for (const [name, { array, itemSize }] of Object.entries(attributes)) slice.setAttribute(name, new BufferAttribute(array.slice(start * itemSize, (start + count) * itemSize), itemSize));
  return slice;
}

/// Чужі завантажувачі на зламаному файлі кидають що завгодно.
function parseSafely<Result>(parse: () => Result): Result {
  try {
    return parse();
  } catch {
    throw new AssetRefusal("Файл пошкоджено, і ми не змогли його прочитати. Збережіть його ще раз.");
  }
}

const requireTriangles = (count: number) => requireWithin(count, ASSET_LIMITS.triangles, "Трикутників", "Спростіть сітку (Decimate у Blender) і збережіть файл ще раз.");

/// Гладкість рахуємо на всій фігурі, щоб на межі матеріалів не було шва, а вже тоді ділимо її на групи.
async function smoothFigure(groups: readonly BufferGeometry[][]) {
  const { mergeGeometries, mergeVertices, toCreasedNormals } = await import("three/examples/jsm/utils/BufferGeometryUtils.js");
  const bare = groups.map((geometries) => geometries.filter(({ attributes }) => attributes.position?.count >= 3).map(keepShape));
  if (!bare.some(({ length }) => length)) throw new AssetRefusal("У файлі немає поверхонь. Збережіть модель як сітку з трикутників.");
  const whole = mergeGeometries(bare.flat());
  requireTriangles(whole.attributes.position.count / 3);
  whole.computeBoundingSphere();
  if (!Number.isFinite(whole.boundingSphere?.radius)) throw new AssetRefusal("Файл пошкоджено: частина координат — не числа. Збережіть його ще раз.");
  const figure = toCreasedNormals(whole, CREASE_ANGLE);
  const counts = bare.map((geometries) => geometries.reduce((sum, { attributes }) => sum + attributes.position.count, 0));
  const cut = (group: number, image: MeshImage | undefined): BufferGeometry[] => {
    if (!counts[group]) return [];
    const part = sliceGeometry(figure, counts.slice(0, group).reduce((sum, count) => sum + count, 0), counts[group]);
    if (image) stretchImage(part.attributes.uv as BufferAttribute, image);
    else part.deleteAttribute("uv");
    return [mergeVertices(part, 1e-6)];
  };
  return { figure, cut };
}

function keepShape(geometry: BufferGeometry): BufferGeometry {
  const { position, uv } = (geometry.index ? geometry.toNonIndexed() : geometry).attributes;
  return new BufferGeometry().setAttribute("position", position).setAttribute("uv", uv ?? new BufferAttribute(new Float32Array(position.count * 2), 2));
}

/// У .obj розгортка рахується знизу вгору, у glTF — згори вниз.
function stretchImage(uv: BufferAttribute, { repeat, offset }: MeshImage) {
  for (let at = 0; at < uv.count; at += 1) uv.setXY(at, uv.getX(at) * repeat.x + offset.x, 1 - (uv.getY(at) * repeat.y + offset.y));
}

/// Підставка під ногами: ширша за фігурку, верх — рівно на її найнижчій точці.
function buildStand(figure: BufferGeometry, shape: "round" | "square"): BufferGeometry {
  figure.computeBoundingBox();
  const { min, max } = figure.boundingBox!;
  const [width, depth] = [max.x - min.x, max.z - min.z];
  const thickness = Math.max(max.y - min.y, width, depth) * STAND.thickness;
  const radius = (Math.max(width, depth) / 2) * STAND.margin;
  const stand = shape === "round" ? new CylinderGeometry(radius * 0.94, radius, thickness, 48) : new BoxGeometry(radius * 2, thickness, radius * 2);
  return stand.translate((min.x + max.x) / 2, min.y - thickness / 2, (min.z + max.z) / 2);
}

function writeParts(parts: readonly Part[]): Uint8Array {
  const bin = new BinChunks();
  const [bufferViews, accessors, images]: object[][] = [[], [], []];
  const store = (bytes: Uint8Array) => bufferViews.push({ buffer: 0, byteOffset: bin.add(bytes), byteLength: bytes.byteLength }) - 1;
  const add = (values: Float32Array | Uint32Array, type: "VEC3" | "VEC2" | "SCALAR", extent: object = {}) => {
    const bufferView = store(new Uint8Array(values.buffer, values.byteOffset, values.byteLength));
    return accessors.push({ bufferView, componentType: type === "SCALAR" ? 5125 : 5126, count: values.length / { VEC3: 3, VEC2: 2, SCALAR: 1 }[type], type, ...extent }) - 1;
  };
  /// Одну картинку часто мають кілька матеріалів.
  const stored = new Map<Uint8Array, number>();
  const addImage = ({ bytes, type }: MeshImage) => {
    if (!stored.has(bytes)) stored.set(bytes, images.push({ mimeType: `image/${type}`, bufferView: store(bytes) }) - 1);
    return stored.get(bytes)!;
  };
  const primitives = parts.map(({ geometry }, material) => {
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;
    const { position, normal, uv } = geometry.attributes;
    return {
      material, indices: add(Uint32Array.from(geometry.index!.array), "SCALAR"),
      attributes: {
        POSITION: add(Float32Array.from(position.array), "VEC3", { min: min.toArray(), max: max.toArray() }), NORMAL: add(Float32Array.from(normal.array), "VEC3"),
        ...(parts[material].material.image ? { TEXCOORD_0: add(Float32Array.from(uv.array), "VEC2") } : {}),
      },
    };
  });
  const materials = parts.map(({ material: { color, pbr, rest, image } }) => ({ ...rest, pbrMetallicRoughness: { ...pbr, baseColorFactor: color, ...(image ? { baseColorTexture: { index: addImage(image) } } : {}) } }));
  const textures = images.map((_, source) => ({ source }));
  return packGlb({
    asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives }], materials, accessors, bufferViews,
    ...(images.length ? { images, textures } : {}), buffers: [{ byteLength: bin.size }],
  }, bin.join());
}
