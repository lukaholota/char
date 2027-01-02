import { describe, expect, it } from "vitest";

import { listCastSounds, type CastShow } from "@/rules/cast-show";

const SOURCE = { key: "caster", x: 0, y: 0, radius: 1 };
const AIM = { x: 9, y: 0 };
const mark = (x: number, outcome: "hit" | "miss", impactAt: number) => ({ key: `at-${x}`, x, y: 0, radius: 1, outcome, isHurt: outcome === "hit", impactAt });

function buildShow(marks: CastShow["marks"], { field = null, sounds }: { field?: CastShow["field"]; sounds: CastShow["presentation"]["sounds"] }): CastShow {
  return { presentation: { windupMs: 500, steps: [], sounds }, schedule: { impact: 800, impacts: [], flightAt: 500, end: 1500 }, source: SOURCE, aim: AIM, towards: 0, field, isCarried: false, isWall: false, marks, seed: 1, figures: [] } as unknown as CastShow;
}

const BOLT = [
  { name: "launch", from: "flight", at: 0, gain: 0.5, place: "source" },
  { name: "hit", from: "impact", at: 0, gain: 0.7, place: "targets", when: "hit" },
  { name: "pass", from: "impact", at: 10, gain: 0.3, place: "targets", when: "miss" },
] as CastShow["presentation"]["sounds"];

describe("listCastSounds", () => {
  it("кожна ціль звучить у свою мить, промах — без звуку влучання", () => {
    const heard = listCastSounds(buildShow([mark(4, "hit", 700), mark(6, "miss", 900)], { sounds: BOLT }));
    expect(heard.map(({ name, delayMs, spot }) => [name, delayMs, spot.x])).toEqual([["launch", 500, 0], ["hit", 700, 4], ["pass", 910, 6]]);
  });

  it("зона звучить один раз із середини", () => {
    const heard = listCastSounds(buildShow([mark(4, "hit", 700), mark(6, "hit", 900)], { field: { shape: "circle" } as CastShow["field"], sounds: [...BOLT, { name: "burst", from: "impact", at: 0, gain: 1, place: "center" }] as CastShow["presentation"]["sounds"] }));
    expect(heard.map(({ name, delayMs, spot }) => [name, delayMs, spot.x])).toEqual([["launch", 500, 0], ["hit", 800, 9], ["burst", 800, 9]]);
  });

  it("звук не про цілі мовчить, коли промахнулися всі, якщо він лише для влучання", () => {
    const sounds = [{ name: "bloom", from: "impact", at: 0, gain: 1, place: "center", when: "hit" }] as CastShow["presentation"]["sounds"];
    expect(listCastSounds(buildShow([mark(4, "miss", 700)], { sounds }))).toEqual([]);
    expect(listCastSounds(buildShow([mark(4, "hit", 700)], { sounds }))).toHaveLength(1);
  });
});
