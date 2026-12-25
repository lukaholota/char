import type { Vector } from "./matrix";

export type OwnBone = { name: string; parent: number; head: Vector };

const FINGERS = ["index", "middle", "pinky", "ring", "thumb"] as const;
/// Голови кісток нашого скелета в позі спокою, метри, людина 1,8 м обличчям до +Z. Ліва половина; права дзеркальна.
const HEADS: Record<string, readonly [parent: string | null, ...Vector]> = {
  Root: [null, 0, 0, 0], pelvis: ["Root", 0, 0.948, 0.014], spine_01: ["pelvis", 0, 1.034, -0.028], spine_02: ["spine_01", 0, 1.106, -0.011], spine_03: ["spine_02", 0, 1.188, -0.009],
  thigh_l: ["pelvis", 0.11, 0.939, 0.005], calf_l: ["thigh_l", 0.155, 0.515, 0.041], clavicle_l: ["spine_03", 0.025, 1.456, 0.023], foot_l: ["calf_l", 0.196, 0.075, 0.025],
  neck_01: ["spine_03", 0, 1.534, 0.006], upperarm_l: ["clavicle_l", 0.184, 1.432, 0.021], ball_l: ["foot_l", 0.202, 0.01, 0.151], head: ["neck_01", 0, 1.643, 0.048],
  lowerarm_l: ["upperarm_l", 0.359, 1.236, 0.022], hand_l: ["lowerarm_l", 0.492, 1.101, 0.199],
  index_01_l: ["hand_l", 0.522, 1.057, 0.301], index_02_l: ["index_01_l", 0.525, 1.041, 0.324], index_03_l: ["index_02_l", 0.525, 1.023, 0.341],
  middle_01_l: ["hand_l", 0.539, 1.045, 0.282], middle_02_l: ["middle_01_l", 0.547, 1.017, 0.304], middle_03_l: ["middle_02_l", 0.55, 0.994, 0.323],
  pinky_01_l: ["hand_l", 0.549, 1.028, 0.242], pinky_02_l: ["pinky_01_l", 0.556, 1.007, 0.25], pinky_03_l: ["pinky_02_l", 0.558, 0.991, 0.257],
  ring_01_l: ["hand_l", 0.548, 1.037, 0.263], ring_02_l: ["ring_01_l", 0.558, 1.01, 0.279], ring_03_l: ["ring_02_l", 0.562, 0.988, 0.292],
  thumb_01_l: ["hand_l", 0.493, 1.093, 0.246], thumb_02_l: ["thumb_01_l", 0.47, 1.084, 0.269], thumb_03_l: ["thumb_02_l", 0.457, 1.068, 0.303],
};
const mirrorName = (name: string) => name.replace(/_l$/, "_r");

/// Той самий порядок, що в public/world3d/figures/core.bin: номер кістки в моделі — це номер у рушії рухів.
const listNames = () => [
  "Root", "pelvis", "spine_01", "spine_02", "spine_03", ...["thigh", "calf", "clavicle", "foot"].flatMap(bothSides), "neck_01", ...["upperarm", "ball"].flatMap(bothSides), "head",
  ...["lowerarm", "hand"].flatMap(bothSides), ...FINGERS.flatMap((finger) => ["01", "02", "03"].flatMap((joint) => bothSides(`${finger}_${joint}`))),
];
function bothSides(name: string) {
  return [`${name}_l`, `${name}_r`];
}

export const OWN_BONES: readonly OwnBone[] = listNames().map((name, _, names) => {
  const isRight = name.endsWith("_r");
  const [parent, x, y, z] = HEADS[isRight ? name.replace(/_r$/, "_l") : name];
  return { name, parent: parent === null ? -1 : names.indexOf(isRight ? mirrorName(parent) : parent), head: [isRight ? -x : x, y, z] };
});
export const findOwnBone = (name: string) => OWN_BONES.findIndex((bone) => bone.name === name);

/// Без цих кісток ходьба й удари неможливі; усе інше можна дотягти від батьківської.
export const NEEDED_BONES: Readonly<Record<string, string>> = {
  pelvis: "таз", spine_01: "хребет", head: "голова", upperarm_l: "ліве плече", upperarm_r: "праве плече", lowerarm_l: "ліве передпліччя", lowerarm_r: "праве передпліччя", hand_l: "ліва кисть", hand_r: "права кисть",
  thigh_l: "ліве стегно", thigh_r: "праве стегно", calf_l: "ліва гомілка", calf_r: "права гомілка", foot_l: "ліва стопа", foot_r: "права стопа",
};
