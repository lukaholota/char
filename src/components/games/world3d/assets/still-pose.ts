import { AnimationMixer, BufferAttribute, Group, Matrix4, SkinnedMesh, Vector3, Vector4, type BufferGeometry, type Mesh, type MeshStandardMaterial, type Object3D } from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { guessActs } from "@/rules/world3d/assets/clip-acts";
import { ImportedBody } from "../motion/imported-body";
import { listMeshes, type LoadedModel } from "./model-loader";

/// isOwn — геометрію зроблено тут, і звільнити її має той, хто її взяв; решта належить коморі моделей.
export type StillPiece = { geometry: BufferGeometry; material: MeshStandardMaterial; matrix: Matrix4; isOwn: boolean };

const SETTLE_STEPS = 12;

/// Модель як предмет: стоїть нерухомо, тож скелет застигає в позі спокою, і однакові копії малюються одним викликом.
export function buildStillPieces(model: LoadedModel): StillPiece[] {
  if (!model.meshes.some((mesh) => mesh instanceof SkinnedMesh)) return model.meshes.map((mesh) => ({ geometry: mesh.geometry, material: findMaterial(mesh), matrix: mesh.matrixWorld.clone(), isOwn: false }));
  const { root, release } = model.motions ? standWithRoomMotion(model, model.motions) : standWithOwnClip(model);
  root.updateMatrixWorld(true);
  const pieces = listMeshes(root).map((mesh) => ({ geometry: mesh instanceof SkinnedMesh ? freezeSkin(mesh) : mesh.geometry.clone(), material: findMaterial(mesh), matrix: mesh.matrixWorld.clone(), isOwn: true }));
  release();
  return pieces;
}

const findMaterial = (mesh: Mesh) => mesh.material as MeshStandardMaterial;

function standWithRoomMotion({ meshes }: LoadedModel, motions: NonNullable<LoadedModel["motions"]>): { root: Object3D; release: () => void } {
  const root = new Group().add(...meshes.map((mesh) => mesh.clone()));
  const body = new ImportedBody(root, motions, () => 0);
  for (let step = 0; step < SETTLE_STEPS; step += 1) body.update({ spot: new Vector3(), yaw: 0, speed: 0 }, 1 / 30);
  return { root, release: () => body.dispose() };
}

function standWithOwnClip({ scene, clips }: LoadedModel): { root: Object3D; release: () => void } {
  const root = clone(scene);
  const idle = guessActs(clips.map(({ clip }) => clip.name)).idle;
  const clip = (clips.find((one) => one.clip.name === idle) ?? clips[0])?.clip;
  const mixer = new AnimationMixer(root);
  if (clip) mixer.clipAction(clip).play();
  mixer.update(0);
  return { root, release: () => listMeshes(root).forEach((mesh) => mesh instanceof SkinnedMesh && mesh.skeleton.dispose()) };
}

function freezeSkin(mesh: SkinnedMesh): BufferGeometry {
  const { geometry, skeleton, bindMatrix, bindMatrixInverse } = mesh;
  skeleton.update();
  const { position, normal, skinIndex, skinWeight } = geometry.attributes as Record<string, BufferAttribute>;
  const [spots, normals] = [new Float32Array(position.count * 3), new Float32Array(position.count * 3)];
  const [blend, bone, joints, weights, vector] = [new Matrix4(), new Matrix4(), new Vector4(), new Vector4(), new Vector3()];
  for (let at = 0; at < position.count; at += 1) {
    joints.fromBufferAttribute(skinIndex, at);
    weights.fromBufferAttribute(skinWeight, at);
    blend.elements.fill(0);
    for (let slot = 0; slot < 4; slot += 1) {
      const weight = weights.getComponent(slot);
      if (!weight) continue;
      bone.fromArray(skeleton.boneMatrices!, joints.getComponent(slot) * 16);
      for (let cell = 0; cell < 16; cell += 1) blend.elements[cell] += bone.elements[cell] * weight;
    }
    blend.multiply(bindMatrix).premultiply(bindMatrixInverse);
    vector.fromBufferAttribute(position, at).applyMatrix4(blend).toArray(spots, at * 3);
    vector.fromBufferAttribute(normal, at).transformDirection(blend).toArray(normals, at * 3);
  }
  const still = geometry.clone();
  for (const name of ["skinIndex", "skinWeight"]) still.deleteAttribute(name);
  still.morphAttributes = {};
  still.setAttribute("position", new BufferAttribute(spots, 3)).setAttribute("normal", new BufferAttribute(normals, 3));
  still.computeBoundingSphere();
  still.computeBoundingBox();
  return still;
}
