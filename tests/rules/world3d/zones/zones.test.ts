import { describe, expect, it } from "vitest";
import { parseWorldCommand } from "@/rules/world3d/protocol";
import { describeRemains, detachVolume, findZoneTime, moveVolume, parseSpellDuration } from "@/rules/world3d/zones";

const MINUTE = 60_000;

describe("тривалість зони", () => {
  it.each([
    ["Концентрація, до 1 хвилини", 60], ["Концентрація, до 10 хвилин", 600], ["Концентрація, до 8 годин.", 28_800], ["Концентрація, аж до 1 години", 3600], ["Концентрація. до 1 хвилини", 60],
    ["Концентрація, до 6 раундів", 36], ["1 раунд", 6], ["24 години", 86_400], ["10 днів", 864_000], ["Миттєво", 0], ["Миттєво або 1 година", 3600], ["Доки не розвіють або до спрацювання", null], [" До розвіювання.", null],
  ])("«%s» → %s с", (text, seconds) => expect(parseSpellDuration(text)).toBe(seconds));

  it("у бою рахує раунди, поза ним — годинник", () => {
    const zone = { startedRound: 2, startedAtMs: 0, durationSeconds: 60 };
    expect(findZoneTime(zone, { ms: 500 * MINUTE, round: 2 })?.remains).toEqual({ rounds: 10 });
    expect(findZoneTime(zone, { ms: 0, round: 11 })?.remains).toEqual({ rounds: 1 });
    expect(findZoneTime(zone, { ms: 0, round: 12 })).toBeNull();
    expect(findZoneTime({ ...zone, startedRound: null }, { ms: MINUTE - 1, round: null })).toEqual({ ageMs: MINUTE - 1, remains: { ms: 1 } });
    expect(findZoneTime(zone, { ms: MINUTE, round: null })).toBeNull();
    expect(findZoneTime({ ...zone, startedRound: null }, { ms: 0, round: 1 })?.remains).toEqual({ rounds: 10 });
    expect(findZoneTime({ ...zone, durationSeconds: null }, { ms: 5, round: 99 })).toEqual({ ageMs: 5, remains: null });
  });

  it("залишок словами", () => {
    expect([null, { rounds: 3 }, { ms: 61_000 }, { ms: 8 * 60 * MINUTE }].map(describeRemains)).toEqual(["доки не розвіють", "ще 3 р.", "ще 2 хв", "ще 8 год"]);
  });
});

describe("зона, що ходить за учасником", () => {
  it("зберігається відносно нього й повертається на його нове місце", () => {
    const wall = { shape: "wall" as const, origin: [100, 0, 0] as const, sizeFeet: 10, points: [[100, 0, 0], [500, 0, 0]] as [number, number, number][] };
    const stored = detachVolume(wall, [100, 0, 0]);
    expect(stored).toMatchObject({ origin: [0, 0, 0], points: [[0, 0, 0], [400, 0, 0]] });
    expect(moveVolume(stored, [0, 50, 10])).toMatchObject({ origin: [0, 50, 10], points: [[0, 50, 10], [400, 50, 10]] });
    expect(moveVolume({ shape: "sphere", origin: [0, 0, 0], sizeFeet: 5 }, [1, 2, 3])).toEqual({ shape: "sphere", origin: [1, 2, 3], sizeFeet: 5 });
  });
});

describe("команди зон", () => {
  const base = { v: 1, commandId: "7a1f3f0e-6f5a-4c0e-9d5b-0f6a3f1f2a10" };
  const cast = { ...base, kind: "zone-cast", actor: { kind: "hero", memberId: 4 }, spell: "web", rollKey: null, volume: { shape: "cube", origin: [0, 0, 0], sizeFeet: 20 } };
  it("приймає правильний обʼєм і відкидає зіпсований", () => {
    expect(parseWorldCommand(cast)).toEqual(cast);
    expect(parseWorldCommand({ ...cast, volume: { ...cast.volume, sizeFeet: -1 } })).toBeNull();
    expect(parseWorldCommand({ ...cast, rollKey: "7" })).toBeNull();
    expect(parseWorldCommand({ ...base, kind: "zone-remove", zoneId: 3 })).toMatchObject({ zoneId: 3 });
    expect(parseWorldCommand({ ...base, kind: "zone-move", zoneId: 3, goal: [1, 2, 3] })).toMatchObject({ goal: [1, 2, 3] });
    expect(parseWorldCommand({ ...base, kind: "zone-move", zoneId: 3 })).toBeNull();
    expect(parseWorldCommand({ ...base, kind: "zone-show", zoneId: 3 })).toBeNull();
  });
});
