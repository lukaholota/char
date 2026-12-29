import { describe, expect, it } from "vitest";
import { findNodeBox } from "@/rules/world3d/edit/node-box";
import { EMPTY_RUNTIME, type PropNode, type PropTilt } from "@/rules/world3d/nodes";
import { parseWorldNode } from "@/rules/world3d/parse";
import { buildPropLight, findBurning, findOwnLights } from "@/rules/world3d/prop-lights";
import { BLOCKS_MOVE, buildNodeSolids } from "@/rules/world3d/solids";
import { buildWorldSpace } from "@/rules/world3d/space";
import { findPropReach, findSlopeTilt, setTilt, tiltPoint, untiltPoint } from "@/rules/world3d/tilt";
import type { Vec3Mm } from "@/rules/world3d/units";
import { buildCrate, buildTestSlab, buildTestWall } from "./edit/helpers";

const buildProp = (model: string, patch: Partial<PropNode> = {}): PropNode => ({ id: model, kind: "prop", model, at: [0, 0, 0], yaw: 0, scale: 1, ...patch });
const expectNear = (point: Vec3Mm, wanted: Vec3Mm) => point.forEach((value, axis) => expect(value).toBeCloseTo(wanted[axis], 6));
const QUARTER: PropTilt = { pitch: 0, roll: 90 };

describe("нахил предмета", () => {
  it("тангаж підіймає перед, крен — правий бік, а зворотний хід повертає точку", () => {
    expectNear(tiltPoint({ pitch: 90, roll: 0 }, [0, 0, -100]), [0, 100, 0]);
    expectNear(tiltPoint(QUARTER, [100, 0, 0]), [0, 100, 0]);
    const tilt = { pitch: 35.5, roll: -70 };
    expectNear(untiltPoint(tilt, tiltPoint(tilt, [300, 200, -100])), [300, 200, -100]);
    expect(tiltPoint(undefined, [1, 2, 3])).toEqual([1, 2, 3]);
    expect(untiltPoint(undefined, [1, 2, 3])).toEqual([1, 2, 3]);
  });

  it("верх предмета дивиться вздовж нормалі, від якої пораховано нахил", () => {
    const normal: Vec3Mm = [-0.48, 0.8, 0.36];
    expectNear(tiltPoint(findSlopeTilt(normal), [0, 1, 0]), normal);
  });

  it("кути тримаються десятих і прямого кута, а нульовий нахил зникає з документа", () => {
    expect(setTilt(buildProp("log"), { pitch: 12.34, roll: -140 }).tilt).toEqual({ pitch: 12.3, roll: -90 });
    expect(setTilt(buildProp("log", { tilt: QUARTER }), { pitch: -0.04, roll: 0 })).toEqual(buildProp("log"));
  });

  it("сервер приймає лише справжній нахил предмета", () => {
    const parse = (tilt: unknown) => parseWorldNode({ ...buildProp("log"), tilt });
    expect(parse({ pitch: 12.3, roll: -90 })).toEqual(buildProp("log", { tilt: { pitch: 12.3, roll: -90 } }));
    for (const wrong of [{ pitch: 0, roll: 0 }, { pitch: 90.1, roll: 0 }, { pitch: 0.05, roll: 0 }, { pitch: 5 }, { pitch: 5, roll: 0, yaw: 5 }, { pitch: Number.NaN, roll: 5 }, null]) expect(parse(wrong)).toBeNull();
    for (const upright of [buildTestWall("wall"), buildTestSlab("slab")]) {
      expect(parseWorldNode(upright)).not.toBeNull();
      expect(parseWorldNode({ ...upright, tilt: QUARTER })).toBeNull();
    }
  });
});

describe("тіло нахиленого предмета", () => {
  it("поставлена сторч колода займає мало підлоги й сягає на всю довжину", () => {
    const [body] = buildNodeSolids(buildProp("log", { tilt: { pitch: 90, roll: 0 } }), EMPTY_RUNTIME);
    expect([body.halfX, body.halfZ, body.topBack - body.bottomBack].map(Math.round)).toEqual([300, 275, 2800]);
    const { size } = findNodeBox(buildProp("log", { tilt: { pitch: 90, roll: 0 } }));
    expect(size.map(Math.round)).toEqual([600, 2800, 550]);
  });

  it("скриня на ребрі зупиняє вище й ширше, ніж рівна", () => {
    const listHits = (tilt?: PropTilt) => {
      const { isRayClear } = buildWorldSpace([{ ...buildCrate("crate", [0, 600, 0]), ...(tilt && { tilt }) } as PropNode]);
      return [isRayClear([-3000, 1425, 0], [3000, 1425, 0], BLOCKS_MOVE), isRayClear([-450, 1200, -3000], [-450, 1200, 3000], BLOCKS_MOVE)];
    };
    expect(listHits()).toEqual([true, true]);
    expect(listHits({ pitch: 0, roll: 45 })).toEqual([false, false]);
  });

  it("бочка лежачи вже не кругла", () => {
    expect(buildNodeSolids(buildProp("barrel"), EMPTY_RUNTIME)[0].isRound).toBe(true);
    expect(buildNodeSolids(buildProp("barrel", { tilt: QUARTER }), EMPTY_RUNTIME)[0].isRound).toBeFalsy();
  });

  it("рівний предмет має ту саму коробку, що й до нахилів", () => {
    expect(findPropReach([600, 550, 2800])).toEqual({ x: [-300, 300], y: [0, 550], z: [-1400, 1400] });
  });
});

it("полумʼя поваленого свічника лежить збоку, і світло впізнає свій свічник", () => {
  const upright = buildPropLight(buildProp("candlestick"), "light");
  const fallen = buildProp("candlestick", { tilt: QUARTER });
  const light = buildPropLight(fallen, "light");
  if (!upright || !light) throw new Error("свічник без світла");
  expect(light.at[0]).toBe(-upright.at[1]);
  expect(findOwnLights(fallen, [light])).toEqual([light]);
  expect(findBurning([fallen, light], EMPTY_RUNTIME).props.has(fallen.id)).toBe(true);
});
