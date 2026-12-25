import { Box3, DirectionalLight, Group, HemisphereLight, PerspectiveCamera, Scene, Sphere, SRGBColorSpace, Vector3, type Object3D, type WebGLRenderer } from "three";
import type { AssetFit } from "@/rules/world3d/assets/fit-model";
import { openRenderer } from "../open-renderer";
import { freeFileScene, openFileScene } from "./open-file-scene";

const SIDE = 512;
const FIELD_OF_VIEW = 28;
/// Трохи збоку й згори: так читаються і силует, і глибина.
const VIEW = new Vector3(0.75, 0.45, 1).normalize();

/// Малює мініатюру з файлу, який уже пройшов checkUpload. null — браузер не зміг, модель зберігається й без неї.
export async function drawThumbnail(bytes: Uint8Array, { tilt, yaw }: Pick<AssetFit, "tilt" | "yaw">): Promise<Blob | null> {
  let renderer: WebGLRenderer | null = null;
  let model: Object3D | null = null;
  try {
    model = await openFileScene(bytes);
    const canvas = document.createElement("canvas");
    renderer = openRenderer({ canvas, antialias: true, alpha: true });
    renderer.setSize(SIDE, SIDE, false);
    renderer.outputColorSpace = SRGBColorSpace;
    const scene = lightScene(turnModel(model, tilt, yaw));
    renderer.render(scene, aimCamera(scene));
    return await new Promise((resolve) => canvas.toBlob(resolve, "image/webp", 0.85));
  } catch {
    return null;
  } finally {
    if (model) freeFileScene(model);
    renderer?.dispose();
    /// Браузер тримає лише кілька контекстів WebGL, а кімната поруч уже має свій.
    renderer?.forceContextLoss();
  }
}

function turnModel(model: Object3D, tilt: number, yaw: number): Group {
  const [tilted, turned] = [new Group().add(model), new Group()];
  tilted.rotation.x = (tilt * Math.PI) / 2;
  turned.rotation.y = (yaw * Math.PI) / 2;
  return turned.add(tilted);
}

function lightScene(model: Group): Scene {
  const key = new DirectionalLight(0xfff1de, 3.2);
  key.position.set(2, 3, 3);
  const rim = new DirectionalLight(0xc8dcff, 1.6);
  rim.position.set(-3, 2, -2);
  return new Scene().add(model, key, rim, new HemisphereLight(0xe8eefc, 0x6a5c50, 1.7));
}

function aimCamera(scene: Scene): PerspectiveCamera {
  const { center, radius } = new Box3().setFromObject(scene.children[0], true).getBoundingSphere(new Sphere());
  const distance = radius / Math.sin((FIELD_OF_VIEW * Math.PI) / 360);
  const camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, distance / 100, distance + radius * 4);
  camera.position.copy(center).addScaledVector(VIEW, distance);
  camera.lookAt(center);
  return camera;
}
