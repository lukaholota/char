import { describe, expect, test } from "vitest";
import { dealMapTokens, dropTokenImage, findCreatureLookId, listTokenImageKeys, parseTokenImages, pickTokenArt, redealMapTokens } from "@/rules/token-images";

const images = { map: ["a", "b"], portrait: "face", lying: "lie", fallen: null };

describe("token images", () => {
  test("parses a set and drops repeats", () => {
    expect(parseTokenImages({ ...images, map: ["a", "a", "b"] })).toEqual(images);
  });

  test("rejects bad input", () => {
    for (const raw of [null, "a", {}, { ...images, map: "a" }, { ...images, map: [""] }, { ...images, map: Array.from({ length: 11 }, (_, at) => `${at}`) }, { ...images, portrait: 1 }, { ...images, lying: "x".repeat(121) }, { ...images, fallen: undefined }]) {
      expect(parseTokenImages(raw)).toBeNull();
    }
  });

  test("lists and drops keys in every slot", () => {
    expect(listTokenImageKeys(images)).toEqual(["a", "b", "face", "lie"]);
    expect(dropTokenImage(images, "a")).toEqual({ ...images, map: ["b"] });
    expect(dropTokenImage(images, "face")).toEqual({ ...images, portrait: null });
  });

  test("tells creatures with own names apart", () => {
    const goblin = { creatureKey: "goblin", ruleset: "RULES_2014", customName: null };
    expect(findCreatureLookId(goblin)).toBe(findCreatureLookId({ ...goblin, customName: "" }));
    expect(findCreatureLookId(goblin)).not.toBe(findCreatureLookId({ ...goblin, customName: "Боб" }));
  });

  test("deals every token once before repeating", () => {
    const dealt = dealMapTokens(["a", "b", "c"], [], 6, () => 0.99);
    expect(dealt.slice(0, 3).toSorted()).toEqual(["a", "b", "c"]);
    expect(dealt.slice(3).toSorted()).toEqual(["a", "b", "c"]);
  });

  test("counts tokens already on the map and ignores foreign ones", () => {
    expect(dealMapTokens(["a", "b"], ["a", "old", null], 1)).toEqual(["b"]);
    expect(dealMapTokens([], ["a"], 3)).toEqual([]);
  });

  test("spreads a new set over creatures that all wear one token", () => {
    const dealt = redealMapTokens(["x", "a", "b"], ["x", "x", "x"], () => 0);
    expect(dealt[0]).toBe("x");
    expect(dealt.toSorted()).toEqual(["a", "b", "x"]);
    expect(redealMapTokens(["a", "b"], ["b", "a", null])).toContain("a");
    expect(redealMapTokens(["a", "b"], ["b", "a"])).toEqual(["b", "a"]);
    expect(redealMapTokens([], ["a", null])).toEqual([null, null]);
  });

  test("shows state art for fallen and lying tokens", () => {
    const art = { url: "base", isRound: true, lyingUrl: "lie", fallenUrl: "down" };
    expect(pickTokenArt(art, { isDown: false, conditions: [] })).toEqual({ url: "base", isRound: true, isState: false });
    expect(pickTokenArt(art, { isDown: false, conditions: ["prone"] }).url).toBe("lie");
    expect(pickTokenArt(art, { isDown: false, conditions: ["unconscious"] }).url).toBe("lie");
    expect(pickTokenArt(art, { isDown: true, conditions: ["prone"] }).url).toBe("down");
    expect(pickTokenArt({ ...art, fallenUrl: null }, { isDown: true, conditions: [] }).url).toBe("lie");
    expect(pickTokenArt({ ...art, lyingUrl: null }, { isDown: false, conditions: ["prone"] })).toEqual({ url: "base", isRound: true, isState: false });
  });
});
