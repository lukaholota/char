import { describe, expect, it } from "vitest";
import { findExtremes, findStature, listBodyMorphs, listTraitMorphs, PLAIN_BUILD } from "@/rules/world3d/hero-build";
import { BUILD_RANGES } from "@/rules/world3d/heroes/species";

const readShares = (change: Partial<typeof PLAIN_BUILD> = {}) => Object.fromEntries(listBodyMorphs({ ...PLAIN_BUILD, ...change }).map(({ name, share }) => [name, share]));
const sumOf = (shares: Record<string, number>, part: RegExp) => Object.entries(shares).reduce((sum, [name, share]) => sum + (part.test(name) ? share : 0), 0);

describe("форми тіла з будови", () => {
  it("звичайна людина — лише середні форми", () => {
    expect(readShares()).toEqual({ "averagemuscle/averageweight": 1, caucasian: 1 });
  });

  it("мʼязи й вага змішуються так, що частки разом дають одиницю", () => {
    const shares = readShares({ muscle: 0.8, weight: 0.3 });
    expect(shares["maxmuscle/averageweight"]).toBeCloseTo(0.36);
    expect(sumOf(shares, /weight$/)).toBeCloseTo(1);
  });

  it("зріст ділиться між формами за силою тіла", () => {
    const tall = readShares({ tallness: 1, muscle: 0.75 });
    expect([tall["maxmuscle/maxheight"], tall["averagemuscle/maxheight"]]).toEqual([0.5, 0.5]);
    expect(readShares({ tallness: 0 })["averagemuscle/minheight"]).toBe(1);
  });

  it("старість забирає частку молодої форми, а молодість нічого не міняє", () => {
    expect(readShares({ age: 0.9 })).toMatchObject({ kinOld: expect.closeTo(0.8), caucasian: expect.closeTo(0.2) });
    expect(readShares({ age: 0 })).toEqual(readShares());
  });

  it("походження зводиться до одиниці, а порожнє не ділить на нуль", () => {
    expect(readShares({ kin: { african: 2, asian: 0, caucasian: 2 } })).toMatchObject({ african: 0.5, caucasian: 0.5 });
    expect(sumOf(readShares({ kin: { african: 0, asian: 0, caucasian: 0 } }), /african|asian|caucasian/)).toBe(0);
  });

  it("крайні пропорції й груди вмикають свої форми", () => {
    expect(readShares({ proportions: 1, bust: 0 })).toMatchObject({ idealproportions: 1, mincup: 1 });
    expect(readShares({ proportions: 0, bust: 1 })).toMatchObject({ uncommonproportions: 1, maxcup: 1 });
  });

  it("груди понад колишню межу додають форму, а колишню межу не міняють", () => {
    expect(readShares({ bust: 1.5 })).not.toHaveProperty("vastcup");
    expect(readShares({ bust: 2 })).toMatchObject({ hugecup: 1, vastcup: 0.5 });
  });

  it("сідниці ростуть плавно: низ шкали природний, кінець повний", () => {
    expect(readShares({ butt: 0.4 }).butt).toBeCloseTo(0.16);
    expect(readShares({ butt: BUILD_RANGES.butt[1] }).butt).toBe(1);
    expect(readShares()).not.toHaveProperty("butt");
  });

  it("у звичайних межах карикатурних форм немає, тож збережені герої не міняються", () => {
    const names = Object.keys(readShares({ muscle: 1, weight: 0, proportions: 1, bust: 1 }));
    expect(names.filter((name) => /bulk|stick|obese|gaunt|frail|glam|ancient|hugecup|vastcup/.test(name))).toEqual([]);
  });

  it("кінці повзунків дають свою карикатурну форму повною мірою", () => {
    const { low, high } = { low: (name: keyof typeof BUILD_RANGES) => BUILD_RANGES[name][0], high: (name: keyof typeof BUILD_RANGES) => BUILD_RANGES[name][1] };
    expect(readShares({ muscle: high("muscle"), weight: high("weight"), proportions: high("proportions"), bust: high("bust") })).toMatchObject({ bulk: 1, obese: 1, glam: 1, hugecup: 1, vastcup: 1, "maxmuscle/maxweight": 1 });
    expect(readShares({ muscle: low("muscle") })).toMatchObject({ stick: 1 });
    expect(readShares({ weight: low("weight") })).toMatchObject({ gaunt: 1 });
    expect(readShares({ proportions: low("proportions") })).toMatchObject({ frail: 1 });
    expect(readShares({ age: 1 })).toMatchObject({ ancient: 1 });
  });

  it("форми, що тонять, разом не більші за одну, а горбатий нижчий за свій зріст", () => {
    const worst = { muscle: -1.5, weight: -2, proportions: -1, age: 1 };
    const { stick, gaunt, frail, ancient } = findExtremes(worst);
    expect(stick + gaunt + frail + ancient).toBeCloseTo(1);
    expect(findStature(PLAIN_BUILD)).toBe(1);
    expect(findStature({ ...PLAIN_BUILD, proportions: -1 })).toBeCloseTo(0.82);
    expect(findStature({ ...PLAIN_BUILD, age: 1 })).toBeCloseTo(0.93);
  });

  it("точкові риси: знак іде в назву, дрібне відкидається", () => {
    expect(listTraitMorphs({ nose: -0.4, chin: 0.2, ear: 0.0005 })).toEqual([{ name: "nose-", share: 0.4 }, { name: "chin+", share: 0.2 }]);
  });
});
