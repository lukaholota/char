import { MeshoptDecoder } from "meshoptimizer";
import { AnimationMixer, Box3, LoopOnce, Vector3, type SkinnedMesh } from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { beforeAll, describe, expect, it } from "vitest";
import type { AssetFit } from "@/rules/world3d/assets/fit-model";
import { prepareModel, type PreparedModel } from "@/server/media/world3d/prepare-model";
import { writeWolfGlb } from "./wolf-glb";

const AS_IS: AssetFit = { tilt: 0, yaw: 0, heightMm: null, pivot: "file" };
const LEVELS = ["0.glb", "1.glb", "2.glb"] as const;
const load = (glb: Uint8Array): Promise<GLTF> => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(glb.slice().buffer, "");
const findSkin = ({ scene }: GLTF) => scene.getObjectByProperty("isSkinnedMesh", true) as SkinnedMesh;

/// Межі тіла в кадрі, порахованому тим самим рушієм, що й у кімнаті.
function measureAt({ scene, animations }: GLTF, clip: string | null, seconds: number): number[] {
  const mixer = new AnimationMixer(scene);
  if (clip) mixer.clipAction(animations.find(({ name }) => name === clip)!).setLoop(LoopOnce, 1).play();
  mixer.setTime(seconds);
  scene.updateMatrixWorld(true);
  const box = new Box3();
  scene.traverse((one) => {
    const mesh = one as SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    mesh.skeleton.update();
    for (let at = 0; at < mesh.geometry.attributes.position.count; at += 1) box.expandByPoint(mesh.getVertexPosition(at, new Vector3()).applyMatrix4(mesh.matrixWorld));
  });
  mixer.stopAllAction();
  return [...box.min.toArray(), ...box.max.toArray()];
}
const farthest = (one: readonly number[], other: readonly number[]) => Math.max(...one.map((value, at) => Math.abs(value - other[at])));

describe("істота з власним скелетом, рухами й формами", () => {
  let source: GLTF, ready: PreparedModel;
  let bones: number;
  beforeAll(async () => {
    const { bytes, facts } = await writeWolfGlb();
    bones = facts.bones.length;
    [source, ready] = [await load(bytes), await prepareModel({ bytes, thumbnail: null, purpose: "creature", fit: AS_IS })];
  }, 60_000);

  it("звіт називає рухи, їхню тривалість, призначення й форми", () => {
    expect(ready.report).toMatchObject({
      isRigged: true, rig: "file", bones, morphs: ["Snarl"], clips: [{ name: "Wolf_Idle", seconds: 1 }, { name: "Wolf_Walk", seconds: 2 }, { name: "Wolf_Bite", seconds: 3 }],
      acts: { idle: "Wolf_Idle", walk: "Wolf_Walk", attack: "Wolf_Bite", cast: null },
    });
  });

  it.each(LEVELS)("на рівні %s лишаються всі кістки, рухи й форми", async (level) => {
    const wolf = await load(ready.files.get(level)!);
    const body = findSkin(wolf);
    expect(body.skeleton.bones.map(({ name }) => name).sort()).toEqual(findSkin(source).skeleton.bones.map(({ name }) => name).sort());
    expect(wolf.animations.map(({ name, duration }) => [name, duration])).toEqual([["Wolf_Idle", 1], ["Wolf_Walk", 2], ["Wolf_Bite", 3]]);
    expect(body.morphTargetDictionary).toEqual({ Snarl: 0 });
    expect(new Set(body.geometry.getAttribute("skinIndex").array).size).toBeGreaterThan(bones / 2);
  });

  it.each(LEVELS)("на рівні %s тіло рухається так само, як у файлі", async (level) => {
    const wolf = await load(ready.files.get(level)!);
    const tolerance = { "0.glb": 0.004, "1.glb": 0.02, "2.glb": 0.05 }[level];
    const rest = measureAt(source, null, 0);
    for (const [clip, seconds] of [["Wolf_Walk", 0.5], ["Wolf_Bite", 0.5], ["Wolf_Bite", 1.75]] as const) {
      const expected = measureAt(source, clip, seconds);
      expect(farthest(expected, rest)).toBeGreaterThan(0.01);
      expect(farthest(measureAt(wolf, clip, seconds), expected)).toBeLessThan(tolerance);
    }
  });

  it("поворот і зріст, які задав майстер, діють і в русі", async () => {
    const { bytes } = await writeWolfGlb();
    const { files, report } = await prepareModel({ bytes, thumbnail: null, purpose: "creature", fit: { tilt: 0, yaw: 2, heightMm: 2000, pivot: "base" } });
    expect(report.sizeMm[1]).toBe(2000);
    const [before, after] = [measureAt(source, null, 0), measureAt(await load(files.get("0.glb")!), null, 0)];
    const scale = 2 / (before[4] - before[1]);
    expect(after[1]).toBeCloseTo(0, 2);
    expect(after[4]).toBeCloseTo(2, 2);
    const centre = (before[2] + before[5]) / 2;
    expect(farthest([after[2], after[5]], [(centre - before[5]) * scale, (centre - before[2]) * scale])).toBeLessThan(0.02);
  });
});
