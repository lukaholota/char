import { describe, expect, it } from "vitest";
import { findActorBody } from "@/rules/world3d/actor-body";
import { findCubeFace } from "@/rules/world3d/combat/caster-cube";
import { toMm, type Vec3Mm } from "@/rules/world3d/units";
import { findDirection, isBodyInVolume, type SpellVolume } from "@/rules/world3d/volumes";

const CHEST: Vec3Mm = [0, 1296, 0];
const isHit = (casterSize: string, yaw: number, turn: number, feet: number) => {
  const volume: SpellVolume = { shape: "cube", sizeFeet: 15, origin: findCubeFace(CHEST, findActorBody(casterSize), yaw), yaw, pitch: 0 };
  const [x, , z] = findDirection(yaw + turn);
  return isBodyInVolume(volume, { at: [x * toMm(feet), 0, z * toMm(feet)], body: findActorBody("MEDIUM") }, null);
};

describe("куб від заклинача", () => {
  it.each([0, 37, 90, 215])("напрям %i°: себе, сусіда збоку й ззаду не чіпає, а трьох спереду — так", (yaw) => {
    expect([0, 5, 10, 15].map((feet) => isHit("MEDIUM", yaw, 0, feet))).toEqual([false, true, true, true]);
    expect([90, -90, 180].map((turn) => isHit("MEDIUM", yaw, turn, 5))).toEqual([false, false, false]);
    expect(isHit("MEDIUM", yaw, 0, 20)).toBe(false);
  });

  it("великий заклинач сам теж поза кубом", () => {
    const body = findActorBody("LARGE");
    const volume: SpellVolume = { shape: "cube", sizeFeet: 15, origin: findCubeFace(CHEST, body, 60), yaw: 60, pitch: 0 };
    expect(isBodyInVolume(volume, { at: [0, 0, 0], body }, null)).toBe(false);
  });
});
