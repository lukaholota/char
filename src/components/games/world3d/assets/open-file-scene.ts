import { Group, type BufferGeometry, type MeshStandardMaterial, type Object3D } from "three";
import { freeModel, listMeshes } from "./model-loader";
import { keepDepth } from "./model-material";

const SAMPLE_SIDE = 256;

/// Щойно вибраний файл таким, яким його покаже кімната. Лише для файлу, який пройшов checkUpload: сам завантажувач зовнішніх посилань не відсіює.
export async function openFileScene(bytes: Uint8Array): Promise<Object3D> {
  const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
  const { scene: ownScene, parser } = await new GLTFLoader().parseAsync(bytes.slice().buffer, "");
  /// Файл без жодної сцени дозволений форматом, і сервер його приймає.
  const scene = (ownScene as Group | undefined) ?? new Group().add(...((await parser.getDependencies("node")) as Object3D[]).filter(({ parent }) => !parent));
  closeSolidMeshes(scene);
  return scene;
}

export const freeFileScene = (scene: Object3D) => freeModel({ meshes: listMeshes(scene) });

/// Суцільне сервер зробить непрозорим (closeSolidMaterials), тож так само показуємо й тут.
export function closeSolidMeshes(scene: Object3D) {
  for (const { material, geometry } of listMeshes(scene)) for (const one of [material].flat() as MeshStandardMaterial[]) {
    if (one.transparent && isSolid(one, geometry)) [one.transparent, one.depthWrite] = [false, true];
    else keepDepth(one);
  }
}

/// Для перегляду вистачить зменшеної картинки.
function isSolid({ opacity, map }: MeshStandardMaterial, { attributes: { color } }: BufferGeometry): boolean {
  if (opacity < 1 || color?.itemSize === 4) return false;
  if (!map) return true;
  const canvas = Object.assign(document.createElement("canvas"), { width: SAMPLE_SIDE, height: SAMPLE_SIDE });
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  pen?.drawImage(map.image as CanvasImageSource, 0, 0, SAMPLE_SIDE, SAMPLE_SIDE);
  return pen?.getImageData(0, 0, SAMPLE_SIDE, SAMPLE_SIDE).data.every((value, at) => at % 4 !== 3 || value === 255) ?? false;
}
