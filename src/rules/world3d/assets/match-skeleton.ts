import type { FlatBone } from "./flatten-model";
import { findOwnBone, NEEDED_BONES } from "./skeleton";

/// bones: кістка моделі → наша; own: наша → кістка моделі або −1, якщо такої немає.
export type SkeletonMatch = { bones: number[]; own: Map<number, number>; missing: string[] };
type Named = { side: "l" | "r" | null; core: string };

const LIMBS: readonly [own: string, pattern: RegExp][] = [
  ["clavicle", /^(clavicle|shoulder|collar(bone)?)$/], ["upperarm", /^(upper|up)?arm$/], ["lowerarm", /^((lower|lo|fore)arm|elbow)$/], ["hand", /^(hand|wrist)$/],
  ["thigh", /^(thigh|(upper|up)leg)$/], ["calf", /^(calf|shin|(lower|lo)leg|knee)$/], ["foot", /^(foot|ankle)$/], ["ball", /^(ball|toe(s|base)?)$/],
];
const FINGER = /^(thumb|index|middle|ring|pinky|little)/;
const FINGERS = ["thumb", "index", "middle", "ring", "pinky"];

/// Зіставляє чужі назви кісток (Mixamo, Unreal, Rigify, VRM, Blender) з нашими за словами, а не за точним записом.
export function matchSkeleton(source: readonly FlatBone[]): SkeletonMatch {
  const names = source.map(({ name }) => readBoneName(name));
  const own = new Map<number, number>();
  const put = (name: string, bone: number) => own.has(findOwnBone(name)) || own.set(findOwnBone(name), bone);
  const hasThigh = names.some(({ core }) => LIMBS[4][1].test(core));
  names.forEach(({ side, core }, bone) => {
    if (!side && /^(pelvis|hips?)$/.test(core)) put("pelvis", bone);
    if (/^head$/.test(core)) put("head", bone);
    if (/^neck\d*$/.test(core)) put("neck_01", bone);
    if (!side) return;
    const limb = core === "leg" ? (hasThigh ? "calf" : "thigh") : LIMBS.find(([, pattern]) => pattern.test(core))?.[0];
    if (limb) put(`${limb}_${side}`, bone);
  });
  const chain = names.flatMap(({ core }, bone) => (/^(spine|chest|upperchest|torso|abdomen)\d*$/.test(core) ? [bone] : []));
  const spine = own.has(findOwnBone("head")) || own.has(findOwnBone("pelvis")) ? chain : splitRigifyChain(chain, put);
  pickSpine(spine).forEach((bone, at) => put(["spine_01", "spine_02", "spine_03"][at], bone));
  matchFingers(names, put);
  return { bones: listNearestOwn(source, own), own, missing: Object.keys(NEEDED_BONES).filter((name) => !own.has(findOwnBone(name))).map((name) => NEEDED_BONES[name]) };
}

/// Rigify називає spine.000–006 увесь стовп: таз, три ланки хребта, дві шиї й голову.
function splitRigifyChain(chain: number[], put: (name: string, bone: number) => void): number[] {
  if (chain.length !== 7) return chain;
  put("pelvis", chain[0]);
  put("neck_01", chain[4]);
  put("head", chain[6]);
  return chain.slice(1, 4);
}

/// Хребет буває з двох чи пʼяти ланок: лишаємо нижню, середню й верхню.
const pickSpine = (spine: number[]) => (spine.length <= 3 ? spine : [spine[0], spine[Math.floor((spine.length - 1) / 2)], spine[spine.length - 1]]);

function matchFingers(names: readonly Named[], put: (name: string, bone: number) => void) {
  const joints = new Map<string, number>();
  names.forEach(({ side, core }, bone) => {
    const finger = FINGER.exec(core)?.[1].replace("little", "pinky");
    if (!finger || !side || /meta|end|tip/.test(core)) return;
    const joint = (joints.get(finger + side) ?? 0) + 1;
    joints.set(finger + side, joint);
    if (joint <= 3) put(`${finger}_0${joint}_${side}`, bone);
  });
}

function listNearestOwn(source: readonly FlatBone[], own: ReadonlyMap<number, number>): number[] {
  const ownOf = new Map([...own].map(([ours, bone]) => [bone, ours]));
  const nearest: number[] = [];
  source.forEach(({ parent }, bone) => nearest.push(ownOf.get(bone) ?? nearest[parent] ?? findOwnBone("pelvis")));
  return nearest;
}

function readBoneName(raw: string): Named {
  const parts = raw.replace(/^.*[:|]/, "").replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z0-9]+/);
  const words = parts.filter((word) => word && !/^(mixamorig\d*|def|org|bip\d*|bn|bone|j|c|jnt|joint|valve|biped|sec|adj)$/.test(word));
  const sideAt = words.findIndex((word) => /^(l|r|left|right)$/.test(word));
  const side = sideAt < 0 ? null : (words[sideAt][0] as "l" | "r");
  /// Biped із 3ds Max лічить пальці від великого, а другою цифрою — фалангу: Finger0, Finger01, Finger02, Finger1, Finger11…
  const whole = words.filter((_, at) => at !== sideAt).join("");
  const counted = parts.some((part) => /^bip\d+$/.test(part)) && /^finger([0-4])([12]?)$/.exec(whole);
  if (counted) return { side, core: `${FINGERS[Number(counted[1])]}${Number(counted[2]) + 1}` };
  /// Mixamo пише HandIndex1, Rigify — f_index.01: палець упізнаємо без цього початку.
  const core = whole.replace(/^(hand|f)(?=thumb|index|middle|ring|pinky|little)/, "").replace(/^(.*?)0*(\d*)$/, "$1$2");
  return { side, core: LIMBS.some(([, pattern]) => pattern.test(core.replace(/0*1$/, ""))) ? core.replace(/0*1$/, "") : core };
}
