import { describe, expect, it } from "vitest";
import { listBodyMorphs, listTraitMorphs, PLAIN_BUILD } from "@/rules/world3d/hero-build";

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

  it("за межами шкали виходи мʼязів і ваги додаються, а не множаться", () => {
    const at = (muscle: number, weight: number) => readShares({ muscle, weight });
    for (const name of Object.keys(at(2.5, 2.5)).filter((name) => name.includes("muscle/"))) {
      const change = (from: Record<string, number>, to: Record<string, number>) => (to[name] ?? 0) - (from[name] ?? 0);
      expect(change(at(1, 1), at(2.5, 2.5))).toBeCloseTo(change(at(1, 0.5), at(2.5, 0.5)) + change(at(0.5, 1), at(0.5, 2.5)));
    }
  });

  it("точкові риси: знак іде в назву, дрібне відкидається", () => {
    expect(listTraitMorphs({ nose: -0.4, chin: 0.2, ear: 0.0005 })).toEqual([{ name: "nose-", share: 0.4 }, { name: "chin+", share: 0.2 }]);
  });
});
