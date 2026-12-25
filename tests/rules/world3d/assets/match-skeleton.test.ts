import { describe, expect, it } from "vitest";
import { matchSkeleton } from "@/rules/world3d/assets/match-skeleton";
import { OWN_BONES } from "@/rules/world3d/assets/skeleton";

const match = (names: readonly string[]) => {
  const { own, bones } = matchSkeleton(names.map((name, at) => ({ name, parent: at - 1, at: [0, 0, 0] })));
  return { own: Object.fromEntries([...own].map(([ours, bone]) => [OWN_BONES[ours].name, names[bone]])), held: bones.map((ours) => OWN_BONES[ours].name) };
};

describe("назви кісток чужого скелета", () => {
  it("Leg — гомілка поруч зі стегном і стегно, коли гомілку названо Knee", () => {
    expect(match(["LeftUpLeg", "LeftLeg", "LeftFoot"]).own).toEqual({ thigh_l: "LeftUpLeg", calf_l: "LeftLeg", foot_l: "LeftFoot" });
    expect(match(["Leg.R", "Knee.R", "Foot.R"]).own).toEqual({ thigh_r: "Leg.R", calf_r: "Knee.R", foot_r: "Foot.R" });
  });

  it("з довгого хребта лишаються нижня, середня й верхня ланки, решта тримається за нижчу", () => {
    const { own, held } = match(["pelvis", "spine_01", "spine_02", "spine_03", "spine_04", "spine_05"]);
    expect(own).toEqual({ pelvis: "pelvis", spine_01: "spine_01", spine_02: "spine_03", spine_03: "spine_05" });
    expect(held).toEqual(["pelvis", "spine_01", "spine_01", "spine_02", "spine_02", "spine_03"]);
  });

  it("палець — три фаланги: пʼясткова кістка, четверта ланка й кінчик тримаються за сусідню", () => {
    const { own, held } = match(["hand_l", "index_metacarpal_l", "index_01_l", "index_02_l", "index_03_l", "index_04_l", "index_tip_l"]);
    expect(own).toEqual({ hand_l: "hand_l", index_01_l: "index_01_l", index_02_l: "index_02_l", index_03_l: "index_03_l" });
    expect(held).toEqual(["hand_l", "hand_l", "index_01_l", "index_02_l", "index_03_l", "index_03_l", "index_03_l"]);
  });

  const FINGERS = ["thumb", "index", "middle", "ring", "pinky"];
  const capital = (word: string) => word[0].toUpperCase() + word.slice(1);
  const LIMBS = ["clavicle", "upperarm", "lowerarm", "hand", "thigh", "calf", "foot", "ball"];
  /// Повний людський скелет: наша назва → як її пише програма.
  const listNames = (trunk: Record<string, string>, limbs: readonly string[], writeLimb: (name: string, side: "l" | "r") => string, writeFinger: (finger: string, joint: number, side: "l" | "r") => string) => ({
    ...trunk, ...Object.fromEntries((["l", "r"] as const).flatMap((side) => [
      ...LIMBS.map((limb, at) => [`${limb}_${side}`, writeLimb(limbs[at], side)]), ...FINGERS.flatMap((finger) => [1, 2, 3].map((joint) => [`${finger}_0${joint}_${side}`, writeFinger(finger, joint, side)])),
    ])),
  });
  const hand = (side: "l" | "r") => (side === "l" ? "Left" : "Right");
  const MIXAMO_LIMBS = ["Shoulder", "Arm", "ForeArm", "Hand", "UpLeg", "Leg", "Foot", "ToeBase"];
  const listMixamo = (start: string) => listNames(
    { pelvis: `${start}Hips`, spine_01: `${start}Spine`, spine_02: `${start}Spine1`, spine_03: `${start}Spine2`, neck_01: `${start}Neck`, head: `${start}Head` }, MIXAMO_LIMBS,
    (name, side) => start + hand(side) + name, (finger, joint, side) => `${start}${hand(side)}Hand${capital(finger)}${joint}`,
  );
  it.each<[string, Record<string, string>, string[]]>([
    ["Mixamo", listMixamo("mixamorig:"), ["mixamorig:HeadTop_End", ...FINGERS.map((finger) => `mixamorig:LeftHand${capital(finger)}4`), "mixamorig:LeftHandIndex4_end", "mixamorig:LeftHand_end", "mixamorig:LeftToe_End"]],
    ["Mixamo без двокрапки", listMixamo("mixamorig"), ["mixamorigRightHandRing4"]],
    ["Rigify", listNames(
      { pelvis: "DEF-spine", spine_01: "DEF-spine.001", spine_02: "DEF-spine.002", spine_03: "DEF-spine.003", neck_01: "DEF-spine.004", $neck: "DEF-spine.005", head: "DEF-spine.006" }, ["shoulder", "upper_arm", "forearm", "hand", "thigh", "shin", "foot", "toe"],
      (name, side) => `DEF-${name}.${side.toUpperCase()}`, (finger, joint, side) => `DEF-${finger === "thumb" ? "" : "f_"}${finger}.0${joint}.${side.toUpperCase()}`,
    ), ["DEF-pelvis.L", "DEF-breast.L", "DEF-upper_arm.L.001", "DEF-shin.R.001", "DEF-palm.01.L", "DEF-palm.04.R"]],
    ["Unreal", listNames({ pelvis: "pelvis", spine_01: "spine_01", spine_02: "spine_02", spine_03: "spine_03", neck_01: "neck_01", head: "head" }, LIMBS, (name, side) => `${name}_${side}`, (finger, joint, side) => `${finger}_0${joint}_${side}`), ["upperarm_twist_01_l", "ik_hand_l"]],
    ["VRM", listNames(
      { pelvis: "J_Bip_C_Hips", spine_01: "J_Bip_C_Spine", spine_02: "J_Bip_C_Chest", spine_03: "J_Bip_C_UpperChest", neck_01: "J_Bip_C_Neck", head: "J_Bip_C_Head" }, ["Shoulder", "UpperArm", "LowerArm", "Hand", "UpperLeg", "LowerLeg", "Foot", "ToeBase"],
      (name, side) => `J_Bip_${side.toUpperCase()}_${name}`, (finger, joint, side) => `J_Bip_${side.toUpperCase()}_${finger === "pinky" ? "Little" : capital(finger)}${joint}`,
    ), []],
    ...["Bip01 ", "Bip001_", "ValveBiped.Bip01_"].map((start): [string, Record<string, string>, string[]] => [`3ds Max Biped «${start}»`, listNames(
      { pelvis: `${start}Pelvis`, spine_01: `${start}Spine`, spine_02: `${start}Spine1`, spine_03: `${start}Spine2`, neck_01: `${start}Neck`, head: `${start}Head` }, ["Clavicle", "UpperArm", "Forearm", "Hand", "Thigh", "Calf", "Foot", "Toe0"],
      (name, side) => `${start}${side.toUpperCase()}${start.at(-1)}${name}`, (finger, joint, side) => `${start}${side.toUpperCase()}${start.at(-1)}Finger${FINGERS.indexOf(finger)}${joint === 1 ? "" : joint - 1}`,
    ), [`${start}HeadNub`, `${start}L${start.at(-1)}Finger0Nub`, `${start}L${start.at(-1)}Toe0Nub`]]),
  ])("повний скелет, обидві руки й усі фаланги: %s", (_, names, extra) => {
    const { $neck, ...known } = names;
    const { own } = match([...Object.values(names), ...extra]);
    expect(own).toEqual(known);
    expect(matchSkeleton(Object.values(names).map((name, at) => ({ name, parent: at - 1, at: [0, 0, 0] }))).missing).toEqual([]);
    expect(Object.values(own)).not.toContain($neck ?? "");
  });

  it("долоня, пʼясток і кінчики фалангами не стають", () => {
    expect(match(["LeftHand", "LeftHand_end", "LeftHandIndex_end", "LeftHandThumbTip", "DEF-palm.01.L", "DEF-hand.L", "LeftHandle", "LeftFin"]).own).toEqual({ hand_l: "LeftHand" });
  });

  it("цифра біля Finger — палець лише в Biped: в інших скелетів це може бути просто номер ланки", () => {
    expect(match(["finger01.L", "finger_2_L"]).own).toEqual({});
    expect(match(["Bip01 L Finger1", "Bip01 L Finger11", "Bip01 L Finger1Nub"]).own).toEqual({ index_01_l: "Bip01 L Finger1", index_02_l: "Bip01 L Finger11" });
  });

  it("мізинець буває little, а палець без сторони не вгадуємо", () => {
    expect(match(["J_Bip_R_Little1", "index_01"]).own).toEqual({ pinky_01_r: "J_Bip_R_Little1" });
  });
});
