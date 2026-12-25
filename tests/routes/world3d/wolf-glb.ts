import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { AnimationClip, Bone, BufferAttribute, BufferGeometry, Euler, MeshStandardMaterial, NumberKeyframeTrack, Quaternion, QuaternionKeyframeTrack, Scene, Skeleton, SkinnedMesh } from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import type { CreatureFacts } from "@/components/games/world3d/creatures/creature-pack";
import { openHeroPack } from "@/components/games/world3d/hero/hero-pack";

/// GLTFExporter пише для браузера; у Node бракує лише цього.
class NodeFileReader {
  result: ArrayBuffer | null = null;
  onloadend = () => undefined as void;
  readAsArrayBuffer(blob: Blob) {
    void blob.arrayBuffer().then((buffer) => ((this.result = buffer), this.onloadend()));
  }
}

/// Наш вовк зі справжнім скелетом, рухами й формою морди, записаний стороннім засобом, як його віддав би Blender.
export async function writeWolfGlb(clipNames: readonly string[] = ["Wolf_Idle", "Wolf_Walk", "Wolf_Bite"]): Promise<{ bytes: Uint8Array; facts: CreatureFacts; wolf: SkinnedMesh }> {
  const { buffer, byteOffset, byteLength } = gunzipSync(readFileSync("public/world3d/creatures/wolf.bin"));
  const pack = openHeroPack<CreatureFacts>(buffer.slice(byteOffset, byteOffset + byteLength) as ArrayBuffer);
  const geometry = new BufferGeometry();
  const spots = Float32Array.from(pack.read("b1.spot"), (value) => value * pack.step);
  geometry.setAttribute("position", new BufferAttribute(spots, 3));
  geometry.setAttribute("skinIndex", new BufferAttribute(Uint16Array.from(pack.read("b1.bones")), 4));
  geometry.setAttribute("skinWeight", new BufferAttribute(Float32Array.from(pack.read("b1.weights"), (value) => value / 255), 4));
  geometry.setIndex(new BufferAttribute(Uint32Array.from(pack.read("b1.index")), 1));
  geometry.computeVertexNormals();
  geometry.morphAttributes.position = [new BufferAttribute(spots.map((value, at) => (at % 3 === 1 ? 0.03 : at % 3 === 2 && value > 0.3 ? 0.05 : 0)), 3)];
  geometry.morphTargetsRelative = true;
  const bones = pack.bones.map(({ name }) => Object.assign(new Bone(), { name }));
  pack.bones.forEach(({ parent, at }, bone) => {
    bones[bone].position.fromArray(parent < 0 ? at : at.map((value, axis) => value - pack.bones[parent].at[axis]));
    if (parent >= 0) bones[parent].add(bones[bone]);
  });
  const wolf = new SkinnedMesh(geometry, new MeshStandardMaterial({ color: "#6b6660" }));
  wolf.name = "Wolf";
  wolf.morphTargetDictionary = { Snarl: 0 };
  wolf.add(...bones.filter((_, bone) => pack.bones[bone].parent < 0));
  wolf.updateMatrixWorld(true);
  wolf.bind(new Skeleton(bones));
  const turn = (x: number) => new Quaternion().setFromEuler(new Euler(x, 0, 0)).toArray();
  const clips = clipNames.map((name, at) => new AnimationClip(name, 1 + at, [
    new QuaternionKeyframeTrack(`${pack.neck[0]}.quaternion`, [0, 0.5, 1 + at], [turn(0), turn(0.3 + at * 0.2), turn(0)].flat()),
    new QuaternionKeyframeTrack(`${pack.legs[0].joints[0]}.quaternion`, [0, 0.5, 1 + at], [turn(0), turn(-0.6), turn(0)].flat()),
    new NumberKeyframeTrack("Wolf.morphTargetInfluences[Snarl]", [0, 0.5, 1 + at], [0, 1, 0]),
  ]));
  const scene = new Scene().add(wolf);
  const known = globalThis.FileReader;
  globalThis.FileReader = NodeFileReader as unknown as typeof FileReader;
  try {
    const glb = (await new GLTFExporter().parseAsync(scene, { binary: true, animations: clips })) as ArrayBuffer;
    return { bytes: new Uint8Array(glb), facts: pack, wolf };
  } finally {
    globalThis.FileReader = known;
  }
}
