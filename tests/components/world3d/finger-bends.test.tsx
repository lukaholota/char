import { Quaternion } from "three";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { HandShapes } from "@/components/games/world3d/motion/hand-shapes";
import { createPose, readFrame, type ClipName, type MotionClips, type Pose } from "@/components/games/world3d/motion/motion-clips";
import { loadAllClips, readFigure } from "./hero-bench";

const AUTHORED: ClipName[] = [
  "easy", "handOnHip", "post", "heavy", "study", "clasp", "nimble", "greatReady", "spearReady", "staffReady", "twinReady", "bowReady", "crossbowReady", "fistsReady",
  "cleave", "thrust", "staffStrike", "invoke", "twinSlash", "loose", "snapShot", "drawHip", "drawBack", "drawBow", "climb", "glide", "prone", "onKnee", "crawl", "drop", "getUp", "flinch", "slump",
];
/// Градусів назад: стільки жива фаланга відхиляється без болю.
const MOST_BACKWARD = 10;

beforeEach(() => vi.stubGlobal("fetch", readFigure));
afterEach(() => vi.unstubAllGlobals());

it("жоден авторський рух не гне фалангу назад", async () => {
  const motion = await loadAllClips();
  const joints = listJoints(motion);
  const pose = createPose(motion);
  expect(joints).toHaveLength(30);
  expect(findBrokenClips(motion, joints, pose)).toEqual([]);
});

it("розслаблена порожня рука не гне фалангу назад у жодному русі", async () => {
  const motion = await loadAllClips();
  const hands = new HandShapes(motion);
  expect(findBrokenClips(motion, listJoints(motion), createPose(motion), (pose) => hands.relax(pose))).toEqual([]);
});

type Joint = { name: string; bone: number; parent: number; closing: number[] };

/// Куди гнеться кожен суглоб, видно з кулака правої руки; ліва — її дзеркало.
function listJoints(motion: MotionClips): Joint[] {
  const fist = readFrame(motion, "guard", 0, createPose(motion));
  return motion.bones.flatMap((name, bone) => {
    if (!/^(index|middle|ring|pinky|thumb)_0[123]_[lr]$/.test(name)) return [];
    const right = motion.bones.indexOf(name.replace(/_l$/, "_r"));
    const [x, y, z] = findBend(fist, right, motion.parents[right]);
    const size = Math.hypot(x, y, z);
    const mirror = name.endsWith("_l") ? -1 : 1;
    return [{ name, bone, parent: motion.parents[bone], closing: [x / size, (mirror * y) / size, (mirror * z) / size] }];
  });
}

function findBrokenClips(motion: MotionClips, joints: Joint[], pose: Pose, change = (_pose: Pose) => {}) {
  return AUTHORED.flatMap((clip) => {
    let worst = { bend: 0, name: "" };
    for (let frame = 0; frame < motion.clips[clip].count; frame += 1) {
      change(readFrame(motion, clip, frame, pose));
      for (const { name, bone, parent, closing } of joints) {
        const bend = findBend(pose, bone, parent).reduce((sum, value, axis) => sum + value * closing[axis], 0);
        if (bend < worst.bend) worst = { bend, name };
      }
    }
    return worst.bend < -MOST_BACKWARD ? [`${clip}: ${worst.name} ${Math.round(worst.bend)}°`] : [];
  });
}

function findBend({ turns }: Pose, bone: number, parent: number): number[] {
  const turn = new Quaternion().fromArray(turns, parent * 4).invert().multiply(new Quaternion().fromArray(turns, bone * 4));
  const sine = Math.hypot(turn.x, turn.y, turn.z);
  const degrees = sine < 1e-6 ? 0 : ((2 * Math.atan2(sine, Math.abs(turn.w)) * 180) / Math.PI / sine) * Math.sign(turn.w || 1);
  return [turn.x * degrees, turn.y * degrees, turn.z * degrees];
}
