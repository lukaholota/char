import { describe, expect, it } from "vitest";
import { listExploredCells, mergeExplored, packExplored, parseExplorationSave, parseExplored, type Explored } from "@/rules/world3d/sight/exploration";

const SIZE: Explored["size"] = [5, 3, 4];
const pack = (cells: number[], size = SIZE) => packExplored(size, Uint8Array.from({ length: size[0] * size[1] * size[2] }, (_, at) => (cells.includes(at) ? 255 : 0)));

describe("розвідане", () => {
  it("пакується й читається без втрат, крайні клітинки включно", () => {
    const seen = pack([0, 7, 8, 59]);
    expect(listExploredCells(seen)).toEqual([0, 7, 8, 59]);
    expect(parseExplored(JSON.parse(JSON.stringify(seen)))).toEqual(seen);
  });

  it("лише додається: порядок і повтори злиттів нічого не міняють", () => {
    const [one, other] = [pack([1, 9]), pack([9, 40])];
    expect(listExploredCells(mergeExplored(one, other))).toEqual([1, 9, 40]);
    expect(mergeExplored(other, one)).toEqual(mergeExplored(one, other));
    expect(mergeExplored(mergeExplored(one, other), other)).toEqual(mergeExplored(one, other));
    expect(mergeExplored(null, one)).toEqual(one);
  });

  it("іншу решітку не змішує зі старою, навіть коли клітинок стільки ж", () => {
    expect(mergeExplored(pack([1]), pack([2], [3, 5, 4]))).toEqual(pack([2], [3, 5, 4]));
  });

  it("найбільша решітка — 98 304 байти", () => {
    const size: Explored["size"] = [128, 48, 128];
    const whole = packExplored(size, new Uint8Array(128 * 48 * 128).fill(1));
    expect(whole.bits).toHaveLength(131_072);
    expect(parseExplored(whole)).toEqual(whole);
  });

  it.each([
    ["нічого", null],
    ["не решітка", { size: "5,3,4", bits: "AAAA" }],
    ["дві осі", { size: [5, 3], bits: "AAAA" }],
    ["завелика сторона", { size: [129, 3, 4], bits: "AAAA" }],
    ["забагато рівнів", { size: [5, 49, 4], bits: "AAAA" }],
    ["завелика глибина", { size: [5, 3, 1e9], bits: "AAAA" }],
    ["дробова сторона", { size: [5.5, 3, 4], bits: "AAAA" }],
    ["без бітів", { size: SIZE }],
    ["коротші біти", { size: SIZE, bits: "AAAA" }],
    ["довші біти", { size: SIZE, bits: "A".repeat(4000) }],
    ["не base64", { size: SIZE, bits: "AAAA<!AAAAA" + "=" }],
    ["та сама довжина, але байтів менше", { size: SIZE, bits: "AAAAAAAAAA==" }],
  ])("відхиляє: %s", (_, raw) => expect(parseExplored(raw)).toBeNull());

  it("запис несе ключ геометрії", () => {
    const save = { geometry: "abc_-1", seen: pack([3]) };
    expect(parseExplorationSave({ ...save, html: "<b>" })).toEqual(save);
    for (const broken of [null, { ...save, geometry: "" }, { ...save, geometry: "x".repeat(65) }, { ...save, geometry: 5 }, { ...save, seen: null }]) expect(parseExplorationSave(broken)).toBeNull();
  });
});
