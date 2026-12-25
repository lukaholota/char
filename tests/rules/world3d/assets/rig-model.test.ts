import { describe, expect, it } from "vitest";
import { DEFAULT_FITS } from "@/rules/world3d/assets/fit-model";
import { inspectModel, type InspectedModel } from "@/rules/world3d/assets/inspect-model";
import { matchSkeleton } from "@/rules/world3d/assets/match-skeleton";
import { normalize, subtract, type Vector } from "@/rules/world3d/assets/matrix";
import { findOwnBone, OWN_BONES } from "@/rules/world3d/assets/skeleton";
import { draftBox, draftMannequin, GlbDraft, listMixamoJoints } from "./build-glb";

const inspectHero = (draft: GlbDraft) => {
  const inspected = inspectModel(draft.build(), "character", { ...DEFAULT_FITS.character, heightMm: null });
  if (!inspected.ok) throw new Error(inspected.reason);
  return inspected;
};
type Ready = Extract<InspectedModel, { ok: true }>;
const findHead = ({ model }: Ready, name: string) => model.heads![findOwnBone(name)];
/// Вершини кубика, що тримаються за кістку з цим номером у файлі.
const findCorner = ({ model }: Ready, joint: number): Vector => [...model.parts[0].positions.subarray(joint * 12, joint * 12 + 3)] as Vector;
const aim = (one: Vector, other: Vector) => normalize(subtract(other, one));
const near = (one: readonly number[], other: readonly number[], tolerance = 0.01) => one.forEach((value, axis) => expect(Math.abs(value - other[axis])).toBeLessThan(tolerance));
const ownHead = (name: string) => OWN_BONES[findOwnBone(name)].head;

describe("скелет чужої моделі", () => {
  it("переходить у нашу позу спокою, зберігаючи власні довжини", () => {
    const joints = listMixamoJoints();
    const hero = inspectHero(draftMannequin(joints));
    expect(hero.report.isRigged).toBe(true);
    for (const side of ["l", "r"]) {
      for (const [bone, next] of [["upperarm", "lowerarm"], ["lowerarm", "hand"], ["thigh", "calf"], ["calf", "foot"], ["hand", "middle_01"], ["thumb_01", "thumb_02"]]) {
        near(aim(findHead(hero, `${bone}_${side}`), findHead(hero, `${next}_${side}`)), aim(ownHead(`${bone}_${side}`), ownHead(`${next}_${side}`)));
      }
    }
    const length = Math.hypot(...subtract(findHead(hero, "lowerarm_l"), findHead(hero, "upperarm_l")));
    expect(length).toBeCloseTo(0.27, 3);
    joints.forEach(({ name }, joint) => {
      if (name === "mixamorig:LeftHand") near(findCorner(hero, joint), findHead(hero, "hand_l"));
    });
    expect(Math.min(...hero.model.parts[0].positions.filter((_, at) => at % 3 === 1))).toBeCloseTo(0, 4);
  });

  it("долоня повертається разом із великим пальцем", () => {
    const joints = listMixamoJoints();
    /// Мітка на самій кисті там, де великий палець: власний поворот пальця її не зрушує.
    const marked = [...joints, { ...joints.find(({ name }) => name === "mixamorig:LeftHandThumb2")!, name: "PalmMark", parent: "mixamorig:LeftHand" }];
    const hero = inspectHero(draftMannequin(marked));
    const side = (thumb: Vector, hand: Vector, middle: Vector) => {
      const reach = aim(hand, middle);
      const out = subtract(thumb, hand);
      const along = out.reduce((sum, value, axis) => sum + value * reach[axis], 0);
      return normalize(subtract(out, reach.map((value) => value * along) as Vector));
    };
    const turned = side(findCorner(hero, joints.length), findHead(hero, "hand_l"), findHead(hero, "middle_01_l"));
    near(turned, side(ownHead("thumb_02_l"), ownHead("hand_l"), ownHead("middle_01_l")));
  });

  it.each<[string, (spot: Vector) => number[]]>([
    ["спиною", ([x, y, z]) => [-x, y, -z]], ["боком", ([x, y, z]) => [z, y, -x]], ["лежить (Z угору)", ([x, y, z]) => [x, -z, y]], ["у сантиметрах", ([x, y, z]) => [x * 100, y * 100, z * 100]],
  ])("ставить на ноги обличчям уперед: %s", (_, change) => {
    const [plain, turned] = [inspectHero(draftMannequin(listMixamoJoints())), inspectModel(draftMannequin(listMixamoJoints(), change).build(), "character", { ...DEFAULT_FITS.character, heightMm: 1700 })];
    if (!turned.ok) throw new Error(turned.reason);
    expect(turned.report).toMatchObject({ isRigged: true });
    expect(Math.abs(turned.report.sizeMm[1] - 1700)).toBeLessThan(2);
    const scale = findHead(turned, "head")[1] / findHead(plain, "head")[1];
    for (const name of ["hand_l", "hand_r", "foot_l", "head"]) near(findHead(turned, name).map((value) => value / scale), findHead(plain, name), 0.03);
  });

  const write = (style: (name: string, side: "l" | "r" | null) => string) => {
    const names = ["pelvis", "spine_01", "spine_02", "spine_03", "neck_01", "head", ...["clavicle", "upperarm", "lowerarm", "hand", "thigh", "calf", "foot", "ball"].flatMap((name) => [`${name}_l`, `${name}_r`])];
    return names.map((name) => ({ own: name, name: style(name.replace(/_[lr]$/, ""), (/_([lr])$/.exec(name)?.[1] as "l" | "r") ?? null), parent: -1, at: [0, 0, 0] as Vector }));
  };
  const VRM: Record<string, string> = { pelvis: "Hips", spine_01: "Spine", spine_02: "Chest", spine_03: "UpperChest", neck_01: "Neck", head: "Head", clavicle: "Shoulder", upperarm: "UpperArm", lowerarm: "LowerArm", hand: "Hand", thigh: "UpperLeg", calf: "LowerLeg", foot: "Foot", ball: "ToeBase" };
  const RIGIFY: Record<string, string> = { pelvis: "hips", spine_01: "spine.001", spine_02: "spine.002", spine_03: "spine.003", neck_01: "neck", clavicle: "shoulder", upperarm: "upper_arm", lowerarm: "forearm", thigh: "thigh", calf: "shin", ball: "toe" };
  it.each<[string, (name: string, side: "l" | "r" | null) => string]>([
    ["Unreal", (name, side) => (side ? `${name}_${side}` : name)], ["VRM", (name, side) => `J_Bip_${side ? side.toUpperCase() : "C"}_${VRM[name]}`],
    ["Rigify", (name, side) => `DEF-${RIGIFY[name] ?? name}${side ? `.${side.toUpperCase()}` : ""}`],
    ["3ds Max", (name, side) => `Bip01 ${side ? `${side.toUpperCase()} ` : ""}${{ upperarm: "UpperArm", lowerarm: "Forearm", calf: "Calf", ball: "Toe0", spine_01: "Spine", spine_02: "Spine1", spine_03: "Spine2", neck_01: "Neck" }[name] ?? name}`],
  ])("впізнає назви: %s", (_, style) => {
    const bones = write(style);
    const match = matchSkeleton(bones);
    expect(match.missing).toEqual([]);
    expect(bones.map((_bone, at) => OWN_BONES[match.bones[at]].name)).toEqual(bones.map(({ own }) => own));
  });

  it("зайві кістки тримаються за найближчу знайому", () => {
    const joints = [...listMixamoJoints(), { name: "Pouch", parent: "mixamorig:Hips", at: [0.2, 1, 0] as [number, number, number] }];
    const hero = inspectHero(draftMannequin(joints));
    expect(hero.model.parts[0].joints![(joints.length - 1) * 16]).toBe(findOwnBone("pelvis"));
  });

  it("нелюдський скелет стає нерухомою фігуркою, і про це сказано", () => {
    const wolf = inspectHero(draftMannequin(listMixamoJoints().filter(({ name }) => !/Arm|Hand/.test(name))));
    expect(wolf.report.isRigged).toBe(false);
    expect(wolf.model.heads).toBeNull();
    expect(wolf.model.parts[0].joints).toBeNull();
    expect(wolf.report.notes.join()).toMatch(/не схожий на людський.*нерухомо/);
    expect(wolf.report.missing).toEqual(["ліве плече", "праве плече", "ліве передпліччя", "праве передпліччя", "ліва кисть", "права кисть"]);
  });

  it("кістки в одній точці — теж нерухома фігурка", () => {
    const flat = inspectHero(draftMannequin(listMixamoJoints(), (spot) => (spot[1] === 1.42 ? [0, 1.42, 0] : [...spot])));
    expect(flat.report.isRigged).toBe(false);
    const point = inspectHero(draftMannequin(listMixamoJoints().map((joint, at) => ({ ...joint, at: [0, 0, at * 1e-9] as Vector }))));
    expect(point.report.isRigged).toBe(false);
  });

  it("предмет зі скелетом стає звичайним предметом", () => {
    const sword = inspectModel(draftMannequin(listMixamoJoints()).build(), "gear", DEFAULT_FITS.gear);
    expect(sword).toMatchObject({ ok: true, report: { isRigged: false, notes: ["Кістки прибрано: предмет нерухомий."] } });
    expect(sword).not.toHaveProperty("report.missing");
  });

  it("модель без скелета лишається фігуркою", () => {
    expect(inspectHero(draftBox()).report.notes.join()).toMatch(/Скелета немає/);
  });
});
